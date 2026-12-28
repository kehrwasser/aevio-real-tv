import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRss, rssProvider } from '../src/clips/providers/news.mjs';
import { parseMediathek, mediathekProvider } from '../src/clips/providers/mediathek.mjs';
import { parseTagesschau } from '../src/clips/providers/tagesschau.mjs';
import { normalizeClip, HOUR } from '../src/clips/model.mjs';
import { clusterEvents, tokens } from '../src/clips/events.mjs';
import { matchClip, rankClips } from '../src/clips/ranking.mjs';
import { createClipsService } from '../src/clips/service.mjs';
import { createSqliteCache } from '../src/clips/cache.mjs';
import { buildApp } from '../src/app.mjs';

const now = Date.parse('2026-12-28T12:00:00Z');
const iso = new Date(now - HOUR).toISOString();
const article = (title,source) => ({ id: source+title, title, source, publishedAt: now-HOUR, url:'https://example.org/article' });
const clip = (title, id, fields={}) => normalizeClip({ title, source:'ZDF', url:'https://example.org/'+id+'.mp4',
  duration:120, publishedAt:now-HOUR, ...fields },now);

test('Google RSS strips publisher suffix, keeps publisher identity and decodes entities', () => {
  const xml = `<rss><channel><item><title>Flut &amp; Schäden in Hamburg - Zeitung</title><link>https://example.org/a</link><source url="https://example.org">Zeitung</source><pubDate>${iso}</pubDate></item><item><title>Zu alt</title><link>https://example.org/b</link><pubDate>2020-01-01</pubDate></item></channel></rss>`;
  const result = parseRss(xml,{name:'Google News'},now);
  assert.equal(result.length,1); assert.equal(result[0].title,'Flut & Schäden in Hamburg'); assert.equal(result[0].source,'Zeitung');
  assert.throws(() => parseRss('<!DOCTYPE rss><rss/>',{name:'X'},now));
});
test('RSS provider rejects HTTP failures', async () => {
  const provider = rssProvider({name:'Test',url:'https://example.org'},async()=>new Response('',{status:503}));
  await assert.rejects(provider.discover(now), /503/);
});
test('Mediathek duration, epoch seconds and HTTPS are normalized', () => {
  const item = { title:'Beitrag', channel:'ARTE', topic:'Kultur', timestamp:(now-HOUR)/1000, duration:90,
    url_video:'https://example.org/clip.mp4',url_website:'https://example.org/page' };
  const results = parseMediathek({result:{results:[item,{...item,duration:601},{...item,url_video:'javascript:alert(1)'},{...item,timestamp:(now+HOUR)/1000}]}},now);
  assert.equal(results.length,1); assert.equal(results[0].publishedAt,now-HOUR); assert.equal(results[0].format,'mp4');
  assert.throws(()=>parseMediathek({}, now));
});
test('Mediathek provider sends bounded newest-first query', async () => {
  const provider = mediathekProvider(async (url,options) => {
    const body = JSON.parse(options.body); assert.equal(options.method,'POST'); assert.equal(body.duration_max,600);
    assert.equal(body.future,false); assert.equal(body.sortOrder,'desc');
    return Response.json({result:{results:[]}});
  });
  assert.deepEqual(await provider.discover(now),[]);
});
test('Tagesschau nested videos, tracking duration, thumbnail and HLS fallback', () => {
  const video = {title:'Flut in Hamburg',date:iso,tracking:[{length:'98'}],streams:{adaptivestreaming:'https://example.org/master.m3u8'},
    teaserImage:{imageVariants:{'16x9-640':'https://example.org/preview.jpg'}}};
  const results = parseTagesschau({news:[{title:'Flut',content:[{type:'video',video},{type:'video',video}],video}]},now);
  assert.equal(results.length,1); assert.equal(results[0].duration,98); assert.equal(results[0].format,'hls'); assert.ok(results[0].thumbnail);
});
test('Cluster by event, count distinct publishers, not repeated articles', () => {
  const events = clusterEvents([article('Hochwasser Hamburg Schulen geschlossen','A'),article('Hochwasser Hamburg Schulen geschlossen','A'),
    article('Hochwasser in Hamburg: Schulen geschlossen','B'),article('Bahn Streik in München','C')],now);
  assert.equal(events.length,2); assert.equal(events[0].sourceCount,2); assert.ok(tokens('HAMBURG und München').has('muenchen'));
});
test('Matching uses titles and descriptions, rejects isolated keyword', () => {
  const events = clusterEvents([article('Hochwasser Hamburg Schulen geschlossen','A')],now);
  assert.ok(matchClip(clip('Schulen in Hamburg geschlossen','a'),events));
  assert.ok(matchClip(clip('Lage vor Ort','b',{description:'Hochwasser Hamburg Schulen geschlossen'}),events));
  assert.equal(matchClip(clip('Sommer in Hamburg','c'),events),null);
});
test('Ranking gives one clip per event first, caps duplicates and leaves unrelated clips unlabelled', () => {
  const events = clusterEvents([article('Hochwasser Hamburg Schulen geschlossen','A'),article('Hochwasser Hamburg Schulen geschlossen','B'),article('Bahn München Streik','C')],now);
  const items = [clip('Hochwasser Hamburg Schulen geschlossen','1'),clip('Hamburg Hochwasser: Schulen bleiben geschlossen','2'),
    clip('Hamburg Hochwasser Schäden Schulen geschlossen','3'),clip('Bahn München Streik','4'),clip('Kochrezept Nudeln','5')];
  const ranked = rankClips([...items,items[0]],events,now);
  assert.notEqual(ranked[0].eventId,ranked[1].eventId);
  assert.equal(ranked.filter(c=>c.eventId===ranked[0].eventId).length,2);
  assert.equal(ranked.at(-1).eventId,null);
});
test('Concurrent refresh is shared and provider failure serves recent cached data', async () => {
  let time=now,calls=0,broken=false;
  const provider={name:'media',async discover(){calls++; if(broken) throw Error('offline');return [clip('Kochrezept','one')];}};
  const service=createClipsService({newsProviders:[],clipProviders:[provider],clock:()=>time,refreshMs:100});
  await Promise.all([service.refresh(),service.refresh()]); assert.equal(calls,1);
  await service.refresh(); assert.equal(calls,1);
  time+=101; broken=true;
  const result=await service.refresh(); assert.equal(result.providers[0].status,'stale'); assert.equal(result.clips.length,1);
  time+=49*HOUR; const expired=await service.refresh(); assert.equal(expired.clips.length,0); assert.equal(expired.providers[0].status,'unavailable');
});
test('SQLite cache upserts provider data', () => {
  const cache=createSqliteCache(':memory:');
  assert.equal(cache.get('A'),undefined); cache.set('A',[1]); cache.set('A',[2]); assert.deepEqual(cache.get('A'),[2]); cache.close();
});
test('Fastify clips endpoint responds and rejects non-GET', async () => {
  const service=createClipsService({newsProviders:[],clipProviders:[],clock:()=>now});
  const app=buildApp({service,databasePath:':memory:',logger:false,refresh:false});
  try {
    const result=await app.inject('/api/clips'); assert.equal(result.statusCode,200); assert.deepEqual(result.json().clips,[]);
    assert.equal((await app.inject({method:'POST',url:'/api/clips'})).statusCode,405);
    assert.equal((await app.inject('/other')).statusCode,404);
  } finally {await app.close();}
});
