import type {CastAdapter,CastMedia} from './types';
type WirelessVideo=HTMLVideoElement & {
  webkitShowPlaybackTargetPicker?:()=>void;
  webkitCurrentPlaybackTargetIsWireless?:boolean;
};
export function supportsAirPlay():boolean {
  return typeof (document.createElement('video') as WirelessVideo).webkitShowPlaybackTargetPicker==='function';
}
export function createAirPlay(onDisconnect:()=>void):CastAdapter {
  // A second native media element owns the wireless route. The visible local
  // player is never handed to AirPlay, so its picture and source stay intact.
  const video=document.createElement('video') as WirelessVideo;
  video.className='airplay-transport';video.playsInline=true;video.preload='metadata';
  video.setAttribute('x-webkit-airplay','allow');video.setAttribute('aria-hidden','true');
  video.tabIndex=-1;
  let stopped=false,connected=false, timeout:number|undefined;
  let rejectStart:((reason:Error)=>void)|undefined;
  let resolveStart:(()=>void)|undefined;
  const clearWait=()=>{window.clearTimeout(timeout);resolveStart=undefined;rejectStart=undefined;};
  const onRoute=()=>{
    if(stopped) return;
    if(video.webkitCurrentPlaybackTargetIsWireless){
      if(connected)return;
      connected=true;
      void video.play().then(()=>{resolveStart?.();clearWait();},error=>{rejectStart?.(error);clearWait();});
    }else if(connected){connected=false;onDisconnect();}
  };
  const error=()=>{if(rejectStart){rejectStart(Error('AirPlay-Stream nicht verfügbar.'));clearWait();}else if(connected)onDisconnect();};
  video.addEventListener('webkitcurrentplaybacktargetiswirelesschanged',onRoute);
  video.addEventListener('error',error);
  document.body.appendChild(video);
  return {
    start(media) {
      return new Promise<void>((resolve,reject)=>{
        resolveStart=resolve;rejectStart=reject;
        timeout=window.setTimeout(()=>{reject(Error('Kein AirPlay-Gerät verbunden.'));clearWait();},30000);
        try {
          video.src=media.url;
          // Native picker must be invoked synchronously from a user gesture.
          if(!video.webkitShowPlaybackTargetPicker) throw Error('AirPlay ist nicht verfügbar.');
          video.webkitShowPlaybackTargetPicker();
          if(video.webkitCurrentPlaybackTargetIsWireless)onRoute();
        }catch(error){reject(error);clearWait();}
      });
    },
    async tune(media){
      if(stopped || !video.webkitCurrentPlaybackTargetIsWireless)throw Error('AirPlay ist nicht verbunden.');
      video.src=media.url;
      await video.play();
      if(!video.webkitCurrentPlaybackTargetIsWireless)throw Error('AirPlay-Verbindung wurde getrennt.');
    },
    stop(){
      if(stopped)return;
      stopped=true;
      rejectStart?.(Error('AirPlay abgebrochen.'));clearWait();
      video.removeEventListener('webkitcurrentplaybacktargetiswirelesschanged',onRoute);
      video.removeEventListener('error',error);
      video.pause();
      video.disableRemotePlayback=true;
      video.setAttribute('x-webkit-airplay','deny');
      video.removeAttribute('src');video.load();video.remove();
    }
  };
}
