import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parseXmltv,parseXmltvTime,xmltvProvider} from '../src/epg/providers/xmltv.mjs';
import {createEpgService,EPG_REFRESH_MS,EPG_RETRY_MS} from '../src/epg/service.mjs';
import {channelNames} from '../src/epg/channels.mjs';
import {createSqliteCache} from '../src/clips/cache.mjs';
import {buildApp} from '../src/app.mjs';

const now=Date.parse('2026-12-28T10:00:00Z');
const fixture=`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE tv SYSTEM "xmltv.dtd">
<tv><channel id="DasErste.de"><display-name>Das Erste HD</display-name></channel>
<channel id="ZDF.de"><display-name>ZDF</display-name></channel>
<channel id="NDRFernsehen.de@Hamburg"><display-name>NDR Hamburg</display-name></channel>
<channel id="NDRFernsehen.de@Niedersachsen"><display-name>NDR Niedersachsen</display-name></channel>
<programme channel="DasErste.de" start="20261228103000 +0100" stop="20261228113000 +0100"><title lang="en">English</title><title lang="de">Aktuelles &amp; mehr</title><desc>Beschreibung</desc></programme>
<programme channel="DasErste.de" start="20261228113000 +0100" stop="20261228120000 +0100"><title>Danach</title></programme>
<programme channel="DasErste.de" start="20261228080000 +0100" stop="20261228090000 +0100"><title>Vorbei</title></programme>
<programme channel="NDRFernsehen.de@Hamburg" start="20261228103000 +0100" stop="20261228113000 +0100"><title>Hamburg</title></programme>
<programme channel="NDRFernsehen.de@Niedersachsen" start="20261228103000 +0100" stop="20261228113000 +0100"><title>Falsche Region</title></programme>
<programme channel="ZDF.de" start="20261228110000 +0100" stop="20261228113000 +0100"><title>ZDF aktuell</title></programme>
</tv>`;
test('XMLTV maps only matching regions, decodes entities and sorts upcoming programmes',()=>{
  const channels=parseXmltv(fixture,now);
  assert.equal(channels['Das Erste'][0].title,'Aktuelles & mehr');
  assert.equal(channels['Das Erste'][0].start,now-1800000);
  assert.equal(channels['Das Erste'].length,2);
  assert.equal(channels['NDR Hamburg'][0].title,'Hamburg');
  assert.equal(channels.ZDF[0].title,'ZDF aktuell');
  assert.throws(()=>parseXmltv('<!DOCTYPE tv [<!ENTITY x "x">]><tv/>',now));
  assert.throws(()=>parseXmltv('<tv/>',now));
  assert.throws(()=>parseXmltv(fixture,now+86400000));
});
test('time parser validates offsets, summer time, invalid dates',()=>{
  assert.equal(parseXmltvTime('20260701120000 +0200'),Date.parse('2026-07-01T10:00:00Z'));
  assert.equal(parseXmltvTime('20260701120000 -0330'),Date.parse('2026-07-01T15:30:00Z'));
  assert.equal(parseXmltvTime('20260701120000'),Date.parse('2026-07-01T12:00:00Z'));
  assert.ok(Number.isNaN(parseXmltvTime('20260230120000 +0100')));
});
test('gzip and plain XML are both supported',async()=>{
  for (const payload of [fixture,gzipSync(fixture)]) {
    const provider=xmltvProvider({fetcher:async()=>new Response(payload)});
    assert.equal((await provider.discover(now))['Das Erste'][0].title,'Aktuelles & mehr');
  }
});
test('catalog mapping covers every frontend channel',async()=>{
  const {channels}=await import('../../frontend/src/player/channels.ts');
  assert.deepEqual(channelNames,channels.map(c=>c.name));
});
test('refresh is deduplicated, cached in SQLite and retains future data after outage',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'aevio-epg-'));
  const file=join(dir,'clips.sqlite');let at=now,calls=0,broken=false;
  const provider={name:'fixture',async discover(){calls++;if(broken) throw Error('offline');return parseXmltv(fixture,now);}};
  let cache=createSqliteCache(file);
  try {
    let service=createEpgService({cache,providers:[provider],clock:()=>at,refreshMs:1000,retryMs:500});
    await Promise.all([service.refresh(),service.refresh()]);assert.equal(calls,1);
    assert.equal(service.status().channels.ZDF.status,'ok');
    await service.refresh();assert.equal(calls,1);
    cache.close();cache=createSqliteCache(file);
    broken=true;at+=2000;
    service=createEpgService({cache,providers:[provider],clock:()=>at,refreshMs:1000,retryMs:500});
    assert.equal(service.status().channels.ZDF.programmes[0].title,'ZDF aktuell');
    await service.refresh();assert.equal(calls,2);
    assert.equal(service.status().channels.ZDF.status,'stale');
    await service.refresh();assert.equal(calls,2);
    at+=500;await service.refresh();assert.equal(calls,3);
    at=now+86400000;assert.deepEqual(service.status().channels,{});
  } finally {cache.close();rmSync(dir,{recursive:true,force:true});}
});
test('API returns cached EPG without awaiting an external network request',async()=>{
  const cache=createSqliteCache(':memory:');
  const provider={name:'fixture',async discover(){return parseXmltv(fixture,now);}};
  const epg=createEpgService({cache,providers:[provider],clock:()=>now});
  const app=buildApp({cache,epg,refresh:false,logger:false});
  try {
    assert.deepEqual((await app.inject('/api/epg')).json().channels,{});
    await epg.refresh();
    assert.equal((await app.inject('/api/epg')).json().channels.ZDF.programmes[0].title,'ZDF aktuell');
    assert.equal((await app.inject({method:'POST',url:'/api/epg'})).statusCode,405);
    assert.equal((await app.inject('/readyz')).statusCode,200);
  } finally {await app.close();}
});

test('partial refresh does not discard an existing valid schedule; retained channel is stale',async()=>{
  let at=now, partial=false;
  const provider={name:'fixture',async discover(){
    const data=parseXmltv(fixture,now);
    if(partial) delete data.ZDF;
    return data;
  }};
  const service=createEpgService({providers:[provider],clock:()=>at,refreshMs:1000});
  await service.refresh();
  at+=2000;partial=true;
  await service.refresh();
  assert.equal(service.status().channels.ZDF.status,'stale');
  assert.equal(service.status().channels['Das Erste'].status,'ok');
});
test('successful import does not schedule another request for six hours',async()=>{
  let at=now,calls=0;
  const provider={name:'fixture',async discover(){calls++;return parseXmltv(fixture,at);}};
  const service=createEpgService({providers:[provider],clock:()=>at});
  await service.refresh();
  at+=EPG_REFRESH_MS-1;await service.refresh();assert.equal(calls,1);
  at++;await service.refresh();assert.equal(calls,2);
});

test('FreeEPG IDs verified on the German feed recognize the correct variants',()=>{
  const ids=['wdrfernsehenköln.de','brfernsehensüd.de','mdrsachsen.de','swrfernsehenbw.de','ndrhamburg.de','radiobrementv.de','hr.de','deutschewelletv.de','dweur.de'];
  const xml='<tv>'+ids.map(id=>'<channel id="'+id+'"><display-name>DE - '+id+'</display-name></channel>').join('')+
    ids.map(id=>'<programme channel="'+id+'" start="20261228103000 +0100" stop="20261228113000 +0100"><title>Fixture</title></programme>').join('')+'</tv>';
  const data=parseXmltv(xml,now);
  assert.deepEqual(Object.keys(data).sort(),['WDR','BR Süd','MDR Sachsen','SWR Baden-Württemberg','NDR Hamburg','Radio Bremen','hr'].sort());
});
test('streaming parser tolerates split UTF-8 sequences and split gzip magic bytes',async()=>{
  for(const payload of [Buffer.from(fixture.replace('Aktuelles &amp; mehr','Übung &amp; mehr')),gzipSync(fixture.replace('Aktuelles &amp; mehr','Übung &amp; mehr'))]){
    let offset=0;
    const provider=xmltvProvider({fetcher:async()=>new Response(new ReadableStream({
      pull(controller){
        if(offset===payload.length)return controller.close();
        controller.enqueue(payload.subarray(offset,++offset));
      }
    }))});
    assert.equal((await provider.discover(now))['Das Erste'][0].title,'Übung & mehr');
  }
});
