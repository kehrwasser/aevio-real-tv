import {test} from 'node:test';
import assert from 'node:assert/strict';
import {futureProgrammes,isCurrent,programmeProgress,programmeTime,nowAndNext} from '../src/epg/model.ts';
test('only active and future entries remain; progress and boundary are accurate',()=>{
  const past={start:0,end:10}, current={start:10,end:30}, future={start:30,end:50};
  assert.deepEqual(futureProgrammes([past,current,future],20),[current,future]);
  assert.equal(isCurrent(current,20),true);
  assert.equal(isCurrent(current,30),false);
  assert.equal(isCurrent(future,20),false);
  assert.equal(programmeProgress(current,20),50);
  assert.equal(programmeProgress(current,99),100);
});
test('programme times use Berlin time with dates for upcoming days',()=>{
  const now=Date.parse('2026-03-29T08:00:00Z');
  assert.equal(programmeTime(now,now),'10:00');
  assert.match(programmeTime(now+86400000,now),/30\.03\..*10:00/);
});

test('now and next show only two programme slots without labelling future entries as current',()=>{
  const past={start:0,end:10}, current={start:10,end:30}, next={start:30,end:50}, later={start:50,end:70};
  assert.deepEqual(nowAndNext([later,past,next,current],20),{current,next});
  assert.deepEqual(nowAndNext([past,next,later],20),{current:undefined,next});
  assert.deepEqual(nowAndNext([past],20),{current:undefined,next:undefined});
  assert.deepEqual(nowAndNext([current,next,later],30),{current:next,next:later});
});
