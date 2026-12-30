import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createChromecast,loadCastSDK} from '../src/player/cast/chromecast.ts';
import {createAirPlay,supportsAirPlay} from '../src/player/cast/airplay.ts';

const first={url:'https://example.org/one.m3u8',title:'One',live:true,format:'hls',channelIndex:0};
const second={url:'https://example.org/two.mp4',title:'Two',live:false,format:'mp4'};

test('Chromecast starts a receiver session, tunes independently and disconnects',async()=>{
  const loads=[],listeners=new Set();
  let endCount=0, options;
  const session={async loadMedia(request){loads.push(request);},endSession(stop){assert.equal(stop,true);endCount++;}};
  const context={setOptions(value){options=value;},async requestSession(){},getCurrentSession(){return session;},
    addEventListener(event,listener){listeners.add(listener);},removeEventListener(event,listener){listeners.delete(listener);}};
  globalThis.window={cast:{framework:{CastContext:{getInstance:()=>context},CastContextEventType:{SESSION_STATE_CHANGED:'session'}}},
    chrome:{cast:{AutoJoinPolicy:{PAGE_SCOPED:'page'},media:{
      DEFAULT_MEDIA_RECEIVER_APP_ID:'default',MediaInfo:class{constructor(url,type){Object.assign(this,{url,type});}},
      LoadRequest:class{constructor(info){this.media=info;}},GenericMediaMetadata:class{},StreamType:{LIVE:'LIVE',BUFFERED:'BUFFERED'}
    }}}};
  assert.equal(await loadCastSDK(),context);
  assert.deepEqual(options,{receiverApplicationId:'default',autoJoinPolicy:'page'});
  let disconnected=0;
  let adapter=createChromecast(context,()=>disconnected++);
  await adapter.start(first);await adapter.tune(second);
  assert.deepEqual(loads.map(r=>[r.media.url,r.media.type,r.media.streamType,r.media.metadata.title,r.autoplay]),[
    [first.url,'application/x-mpegURL','LIVE','One',true],[second.url,'video/mp4','BUFFERED','Two',true]]);
  adapter.stop();
  assert.equal(endCount,1);assert.equal(listeners.size,0);
  await assert.rejects(adapter.tune(first),/nicht verbunden/);
  adapter=createChromecast(context,()=>disconnected++);
  await adapter.start(first);
  for(const listener of listeners)listener({sessionState:'SESSION_ENDED'});
  assert.equal(disconnected,1);assert.equal(listeners.size,0);
  adapter.stop();assert.equal(endCount,1);
});

test('AirPlay uses its own native video, keeps wireless route across tunes and cleans up',async()=>{
  class Video extends EventTarget{
    webkitCurrentPlaybackTargetIsWireless=false;
    setAttribute(){} removeAttribute(key){if(key==='src')this.src='';}
    webkitShowPlaybackTargetPicker(){this.webkitCurrentPlaybackTargetIsWireless=true;this.dispatchEvent(new Event('webkitcurrentplaybacktargetiswirelesschanged'));}
    async play(){this.played=this.src;}
    pause(){this.paused=true;} load(){} remove(){this.removed=true;}
  }
  let transport;
  globalThis.window={setTimeout,clearTimeout};
  globalThis.document={createElement:()=>new Video(),body:{appendChild(v){transport=v;}}};
  assert.equal(supportsAirPlay(),true);
  let disconnected=0;
  const adapter=createAirPlay(()=>disconnected++);
  await adapter.start(first);assert.equal(transport.played,first.url);
  await adapter.tune(second);assert.equal(transport.played,second.url);
  transport.webkitCurrentPlaybackTargetIsWireless=false;
  transport.dispatchEvent(new Event('webkitcurrentplaybacktargetiswirelesschanged'));
  assert.equal(disconnected,1);
  await assert.rejects(adapter.tune(first),/nicht verbunden/);
  adapter.stop();assert.equal(transport.paused,true);assert.equal(transport.removed,true);assert.equal(transport.src,'');
});
