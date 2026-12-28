import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playAutomatically } from '../src/player/autoplay.ts';
test('Player starts with sound without asking for a click when permitted',async()=>{
  let calls=0;
  const video={muted:false,async play(){calls++;}};
  assert.equal(await playAutomatically(video,()=>true),'playing');
  assert.equal(calls,1);assert.equal(video.muted,false);
});
test('Autoplay policy rejection immediately retries muted',async()=>{
  let calls=[];
  const video={muted:false,async play(){
    calls.push(this.muted);
    if(!this.muted) throw new DOMException('Gesture required','NotAllowedError');
  }};
  assert.equal(await playAutomatically(video,()=>true),'playing');
  assert.deepEqual(calls,[false,true]);assert.equal(video.muted,true);
});
test('A canceled playback cannot mute a newer source',async()=>{
  const video={muted:false,async play(){throw new DOMException('Gesture required','NotAllowedError');}};
  assert.equal(await playAutomatically(video,()=>false),'cancelled');
  assert.equal(video.muted,false);
});
test('Other playback failures are not hidden by muted fallback',async()=>{
  const video={muted:false,async play(){throw new DOMException('Unsupported media','NotSupportedError');}};
  assert.equal(await playAutomatically(video,()=>true),'failed');assert.equal(video.muted,false);
});
