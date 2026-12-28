import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { allowedUrl, extractPageImages, createThumbnailService, thumbnailMiddleware } from '../server/clips/thumbnails.mjs';

const id='a'.repeat(24);
const clip={id,title:'Hochwasser Hamburg Schulen',pageUrl:'https://www.zdfheute.de/video/test.html',thumbnail:''};
const image='https://www.zdfheute.de/assets/test.jpg';
const page = '<html><meta content="https://www.zdfheute.de/assets/article.jpg?a=1&amp;b=2" property="og:image">' +
  '<script type="application/ld+json">{"@type":"VideoObject","name":"Hochwasser Hamburg Schulen","thumbnailUrl":["'+image+'"]}</script></html>';
const picture=()=>new Response(new Uint8Array([0xff,0xd8,0xff,0xd9]),{headers:{'content-type':'image/jpeg'}});
const html=()=>new Response(page,{headers:{'content-type':'text/html'}});

test('Video-specific structured image precedes OpenGraph metadata; HTML entities decode',()=>{
  assert.deepEqual(extractPageImages(page,clip.pageUrl,clip.title),[image,'https://www.zdfheute.de/assets/article.jpg?a=1&b=2']);
});
test('Reject arbitrary URLs, lookalike domains, private addresses and nonstandard ports',()=>{
  for(const url of ['http://www.zdf.de/x','https://www.zdf.de.evil.test/x','https://127.0.0.1/x','https://www.zdf.de:444/x','https://evil@www.zdf.de/x']) assert.equal(allowedUrl(url),null);
  assert.ok(allowedUrl('https://images.tagesschau.de/x.jpg'));
});
test('Resolve direct images and cache concurrent requests',async()=>{
  let count=0;
  const service=createThumbnailService({fetcher:async()=>{count++;return picture();}});
  const direct={...clip,thumbnail:image};
  const results=await Promise.all([service.get(direct),service.get(direct)]);
  assert.equal(results[0].type,'image/jpeg');assert.equal(count,1);
  assert.ok(await service.get(direct));assert.equal(count,1);
});
test('Invalid provider image falls back to original video metadata',async()=>{
  const requests=[];
  const service=createThumbnailService({fetcher:async url=>{
    requests.push(url);
    if(url.endsWith('broken.jpg')) return new Response('missing',{status:404});
    if(url===clip.pageUrl) return html();
    if(url===image) return picture();
    throw Error('unexpected request');
  }});
  assert.equal((await service.get({...clip,thumbnail:'https://www.zdf.de/broken.jpg'})).bytes.length,4);
  assert.equal(requests.length,3);
});
test('Reject cross-domain redirects and nonimage responses; retry after negative TTL',async()=>{
  let count=0,now=0;
  const service=createThumbnailService({clock:()=>now,fetcher:async url=>{
    count++;
    if(url===image) return new Response(null,{status:302,headers:{location:'https://evil.test/image.jpg'}});
    if(url===clip.pageUrl) return new Response('<meta property="og:image" content="'+image+'">',{headers:{'content-type':'text/html'}});
    throw Error('unapproved redirect');
  }});
  assert.equal(await service.get(clip),null);assert.equal(count,2);
  assert.equal(await service.get(clip),null);assert.equal(count,2);
  now+=301000;assert.equal(await service.get(clip),null);assert.equal(count,4);
});
test('ARD image proxy is resolved to the broadcaster image service at 640px',async()=>{
  const inner='https://api.ardmediathek.de/image-service/images/urn:ard:image:abc?w={width}&ch=abc';
  const thumbnail='https://www.ardmediathek.de/img?imwidth=1280&url='+encodeURIComponent(inner);
  const service=createThumbnailService({fetcher:async url=>{assert.equal(url,inner.replace('{width}','640'));return picture();}});
  assert.ok(await service.get({...clip,thumbnail}));
});
test('Thumbnail endpoint accepts only feed clip ids and returns image bytes',async()=>{
  let calls=0;
  const handler=thumbnailMiddleware({refresh:async()=>({clips:[clip]})},{get:async()=>{calls++;return {bytes:Buffer.from([1,2]),type:'image/png'};}});
  const server=createServer((req,res)=>handler(req,res,()=>{res.statusCode=404;res.end();}));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try {
    const url='http://127.0.0.1:'+server.address().port+'/api/clips/thumbnail/';
    const result=await fetch(url+id);assert.equal(result.status,200);assert.equal(result.headers.get('content-type'),'image/png');
    assert.equal((await result.arrayBuffer()).byteLength,2);
    assert.equal((await fetch(url+'b'.repeat(24))).status,404);
    assert.equal((await fetch(url+id,{method:'POST'})).status,405);assert.equal(calls,1);
  } finally {await new Promise(resolve=>server.close(resolve));}
});
