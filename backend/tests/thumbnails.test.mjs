import { test } from 'node:test';
import assert from 'node:assert/strict';
import {buildApp} from '../src/app.mjs';
import { allowedUrl, extractPageImages, createThumbnailService } from '../src/clips/thumbnails.mjs';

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
  const app=buildApp({service:{refresh:async()=>({clips:[clip]})},thumbnails:{get:async()=>{calls++;return {bytes:Buffer.from([1,2]),type:'image/png'};}},databasePath:':memory:',logger:false,refresh:false});
  try {
    const url='/api/clips/thumbnail/';
    const result=await app.inject(url+id);assert.equal(result.statusCode,200);assert.equal(result.headers['content-type'],'image/png');
    assert.equal(result.rawPayload.length,2);
    assert.equal((await app.inject(url+'b'.repeat(24))).statusCode,404);
    assert.equal((await app.inject({method:'POST',url:url+id})).statusCode,405);assert.equal(calls,1);
  } finally {await app.close();}
});
