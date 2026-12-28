import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildApp} from '../src/app.mjs';
import {createSqliteCache} from '../src/clips/cache.mjs';
import {createClipsService} from '../src/clips/service.mjs';

test('Liveness remains available when readiness detects an unavailable database',async()=>{
  let closed=false;
  const cache={ping:()=>false,close:()=>{closed=true;}};
  const app=buildApp({cache,service:{},refresh:false,logger:false});
  assert.equal((await app.inject('/healthz')).statusCode,200);
  assert.equal((await app.inject('/readyz')).statusCode,503);
  await app.close();assert.ok(closed);
});
test('Readiness is independent of broadcaster availability and HTTP contract is preserved',async()=>{
  const cache=createSqliteCache(':memory:');
  const service=createClipsService({cache,newsProviders:[],clipProviders:[{name:'offline',discover:async()=>{throw Error('offline');}}]});
  const app=buildApp({cache,service,refresh:false,logger:false});
  try {
    assert.equal((await app.inject('/readyz')).statusCode,200);
    const feed=(await app.inject('/api/clips')).json();
    assert.equal(feed.providers[0].status,'unavailable');
    assert.equal((await app.inject('/readyz')).statusCode,200);
  } finally {await app.close();}
});
test('SQLite fallback survives replacing the backend instance',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'aevio-db-'));
  const path=join(dir,'clips.sqlite');
  const now=Date.now();
  const clip={id:'a'.repeat(24),title:'Cache test',source:'ARD',url:'https://example.org/a.mp4',publishedAt:now,duration:20,format:'mp4',description:'',topic:'',thumbnail:'',pageUrl:''};
  try {
    for(const broken of [false,true]) {
      const cache=createSqliteCache(path);
      const service=createClipsService({cache,clock:()=>now,newsProviders:[],clipProviders:[{name:'test',discover:async()=>{if(broken) throw Error('offline');return [clip];}}]});
      const app=buildApp({cache,service,logger:false,refresh:false});
      try {
        const feed=(await app.inject('/api/clips')).json();
        assert.equal(feed.clips[0].id,clip.id);assert.equal(feed.providers[0].status,broken?'stale':'ok');
      } finally {await app.close();}
    }
  } finally {rmSync(dir,{recursive:true,force:true});}
});
test('Close stops polling and drains an in-flight refresh before closing SQLite',async()=>{
  let started=false,finish,closed=false;
  const cache={ping:()=>true,close:()=>{closed=true;}};
  const pending=new Promise(resolve=>{finish=resolve;});
  const service={refresh:()=>{started=true;return pending;},idle:()=>pending};
  const app=buildApp({cache,service,logger:false,epgRefresh:false});
  await app.ready();assert.ok(started);
  const closing=app.close();
  assert.equal(closed,false);
  finish({clips:[],providers:[],updatedAt:Date.now()});
  await closing;assert.equal(closed,true);
});
