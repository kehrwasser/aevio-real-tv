import { tokens, similarity } from './events.mjs';

// Only broadcaster-owned hosts/CDNs. The HTTP route accepts clip IDs, never remote URLs.
const domains = [
  'ardmediathek.de', 'tagesschau.de', 'ard.de', 'daserste.de', 'ard-mcdn.de',
  'zdf.de', 'zdfheute.de', 'zdf-cdn.live.cellular.de', '3sat.de', 'arte.tv',
  'phoenix.de', 'orf.at', 'srf.ch', 'srgssr.ch', 'wdr.de', 'ndr.de', 'br.de',
  'swr.de', 'mdr.de', 'rbb-online.de', 'hr.de', 'radiobremen.de', 'sr.de',
  'dw.com', 'dw.de', 'kika.de', 'funk.net', 'rbb24.de'
];
const IMAGE_TYPES = new Set(['image/jpeg','image/png','image/webp','image/avif','image/gif']);
const SUCCESS_TTL = 24 * 60 * 60000;
const FAILURE_TTL = 5 * 60000;

export function allowedUrl(value, base) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value, base);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    return domains.some(domain => url.hostname === domain || url.hostname.endsWith('.'+domain)) ? url : null;
  } catch { return null; }
}

const decode = value => value.replace(/&(?:amp|quot|apos|lt|gt|#\d+|#x[0-9a-f]+);/gi, entity => {
  const name = entity.slice(1,-1).toLowerCase();
  if (name.startsWith('#')) {
    const code = name.startsWith('#x') ? parseInt(name.slice(2),16) : Number(name.slice(1));
    return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  }
  return ({amp:'&',quot:'"',apos:"'",lt:'<',gt:'>'})[name] ?? entity;
});
function attrs(tag) {
  const result = {};
  for (const match of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) result[match[1].toLowerCase()] = decode(match[2] ?? match[3] ?? match[4]);
  return result;
}
const isLogo = url => /(?:\/logo[_.-]|\/app-icon|zdf_logo|\/facebook\.(?:png|jpg))/i.test(url);

export function extractPageImages(html, pageUrl, title = '') {
  const video = [], meta = [];
  function visit(value) {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if ([value['@type']].flat().includes('VideoObject')) {
      const match = similarity(tokens(title),tokens(value.name ?? ''));
      for (const thumbnail of [value.thumbnailUrl ?? value.thumbnail].flat()) {
        const url = typeof thumbnail === 'string' ? thumbnail : thumbnail?.contentUrl ?? thumbnail?.url;
        if (url) video.push({url,match});
      }
    }
    Object.values(value).forEach(visit);
  }
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (attrs(match[1]).type === 'application/ld+json') {
      try { visit(JSON.parse(match[2])); } catch { /* malformed structured metadata */ }
    }
  }
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const {property,name,content} = attrs(match[0]);
    if (['og:image','og:image:secure_url','twitter:image','twitter:image:src'].includes(property ?? name) && content) meta.push(content);
  }
  const exact = video.sort((a,b) => b.match-a.match).filter(v=>v.match>0 || video.length===1).map(v=>v.url);
  // Some pages have multiple aspect ratios of a single video, so also accept video metadata
  // if the canonical page is a dedicated video page.
  const dedicatedVideo = /\/video(?:\/|$)/.test(new URL(pageUrl).pathname);
  return [...new Set([...exact,...(dedicatedVideo ? video.map(v=>v.url) : []),...meta]
    .map(value => allowedUrl(value,pageUrl)?.href)
    .filter(url=>url && !isLogo(url)))];
}

async function safeFetch(fetcher, value, accept, signal) {
  let url = allowedUrl(value);
  for (let redirects=0;url && redirects<=4;redirects++) {
    const response = await fetcher(url.href,{redirect:'manual',signal:AbortSignal.any([signal,AbortSignal.timeout(8000)]),headers:{accept}});
    if ([301,302,303,307,308].includes(response.status)) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location) break;
      url = allowedUrl(location,url.href);
      continue;
    }
    if (response.ok) return {response,url:url.href};
    await response.body?.cancel();
    break;
  }
  throw new Error('Thumbnail source unavailable');
}
async function boundedBody(response, limit) {
  if (Number(response.headers.get('content-length')) > limit) { await response.body?.cancel(); throw new Error('Response too large'); }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty response');
  const chunks=[]; let size=0;
  try {
    while (true) {
      const {done,value}=await reader.read();
      if (done) break;
      size+=value.length;
      if (size>limit) throw new Error('Response too large');
      chunks.push(Buffer.from(value));
    }
  } finally { await reader.cancel().catch(()=>{}); }
  return Buffer.concat(chunks,size);
}

async function pageImages(clip, fetcher, signal) {
  const page = allowedUrl(clip.pageUrl);
  if (!page) return [];
  // Phoenix pages are client-rendered; their public page-data API exposes actual video artwork.
  if (page.hostname.endsWith('phoenix.de')) {
    const id = page.pathname.match(/-a-(\d+)\.html$/)?.[1];
    if (id) {
      try {
        const {response} = await safeFetch(fetcher,'https://www.phoenix.de/response/id/'+id,'application/json',signal);
        const data = JSON.parse((await boundedBody(response,2*1024*1024)).toString());
        const candidates = (data.absaetze ?? []).filter(entry=>entry.typ?.startsWith('video') && entry.titel)
          .map(entry=>({entry,score:similarity(tokens(clip.title),tokens(entry.titel))}))
          .sort((a,b)=>b.score-a.score);
        if (candidates[0]?.score >= .3) {
          const image = candidates[0].entry.startImageNormal || candidates[0].entry.bild_l;
          const url = allowedUrl(image,page.href);
          if(url) return [url.href];
        }
      } catch { /* normal page metadata fallback */ }
    }
  }
  const {response,url} = await safeFetch(fetcher,page.href,'text/html,application/xhtml+xml',signal);
  if (!response.headers.get('content-type')?.includes('html')) { await response.body?.cancel(); return []; }
  return extractPageImages((await boundedBody(response,3*1024*1024)).toString(),url,clip.title);
}
function reduceArdImage(value) {
  const url = allowedUrl(value);
  if (url?.hostname === 'www.ardmediathek.de' && url.pathname === '/img') {
    const inner = url.searchParams.get('url');
    if (inner) {
      const image = allowedUrl(inner.replaceAll('{width}','640'));
      if (image?.hostname === 'api.ardmediathek.de' && image.pathname.startsWith('/image-service/images/')) return image.href;
    }
  }
  return value;
}
async function downloadImage(value, fetcher, signal) {
  async function download(url) {
    const {response} = await safeFetch(fetcher,url,'image/avif,image/webp,image/png,image/jpeg,image/gif',signal);
    const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (!IMAGE_TYPES.has(type)) { await response.body?.cancel(); throw new Error('Not an image'); }
    const bytes = await boundedBody(response,2*1024*1024);
    if (!bytes.length) throw new Error('Empty image');
    return {type,bytes};
  }
  const optimized=reduceArdImage(value);
  try { return await download(optimized); }
  catch (error) {
    if (optimized===value || signal.aborted) throw error;
    return download(value);
  }
}

export function createThumbnailService({fetcher=fetch,clock=Date.now,maxEntries=96,maxBytes=32*1024*1024,concurrency=6}={}) {
  const cache = new Map(), pending = new Map(), waiters=[];
  let active=0, totalBytes=0;
  async function slot() {
    if (active<concurrency) { active++; return; }
    await new Promise(resolve=>waiters.push(resolve));
  }
  function release() { if (waiters.length) waiters.shift()(); else active--; }
  function remember(key,value) {
    const size=value?.bytes.length ?? 0;
    cache.set(key,{value,size,expires:clock()+(value?SUCCESS_TTL:FAILURE_TTL)});
    totalBytes+=size;
    while(cache.size>maxEntries || totalBytes>maxBytes) {
      const oldest=cache.keys().next().value;
      totalBytes-=cache.get(oldest).size; cache.delete(oldest);
    }
  }
  async function resolve(clip) {
    await slot();
    try {
      const signal=AbortSignal.timeout(18000);
      if (allowedUrl(clip.thumbnail)) {
        try { return await downloadImage(clip.thumbnail,fetcher,signal); } catch { /* try original page */ }
      }
      const images=await pageImages(clip,fetcher,signal).catch(()=>[]);
      for (const image of images.slice(0,4)) {
        if (image===clip.thumbnail) continue;
        try { return await downloadImage(image,fetcher,signal); } catch { /* next candidate */ }
      }
      return null;
    } catch { return null; }
    finally { release(); }
  }
  function get(clip) {
    const key=clip.id+'|'+clip.thumbnail+'|'+clip.pageUrl;
    const cached=cache.get(key);
    if(cached && cached.expires>clock()) {
      cache.delete(key);cache.set(key,cached);
      return Promise.resolve(cached.value);
    }
    if(cached) {totalBytes-=cached.size;cache.delete(key);}
    if(pending.has(key)) return pending.get(key);
    const task=resolve(clip).then(value=>{remember(key,value);return value;}).finally(()=>pending.delete(key));
    pending.set(key,task);
    return task;
  }
  return {get};
}

export function thumbnailMiddleware(service, thumbnails=createThumbnailService()) {
  return async (req,res,next)=>{
    const path=req.url?.split('?')[0] ?? '';
    const match=path.match(/^\/api\/clips\/thumbnail\/([a-f0-9]{24})$/);
    if(!match) return next();
    if(req.method!=='GET') {res.statusCode=405;res.setHeader('Allow','GET');return res.end();}
    try {
      const feed=await service.refresh();
      const clip=feed.clips.find(clip=>clip.id===match[1]);
      const image=clip && await thumbnails.get(clip);
      if(!image) {res.statusCode=404;res.setHeader('Cache-Control','no-store');return res.end();}
      res.setHeader('Content-Type',image.type);
      res.setHeader('Content-Length',image.bytes.length);
      res.setHeader('Cache-Control','private, max-age=3600');
      res.setHeader('X-Content-Type-Options','nosniff');
      res.end(image.bytes);
    } catch {res.statusCode=503;res.setHeader('Cache-Control','no-store');res.end();}
  };
}
