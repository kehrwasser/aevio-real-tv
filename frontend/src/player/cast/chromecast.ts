import type {CastAdapter, CastMedia} from './types';

interface Session {
  loadMedia(request:unknown):Promise<unknown>;
  endSession(stopCasting:boolean):void;
}
interface Context {
  setOptions(options:object):void;
  requestSession():Promise<unknown>;
  getCurrentSession():Session|null;
  addEventListener(event:string, listener:(event:{sessionState:string})=>void):void;
  removeEventListener(event:string, listener:(event:{sessionState:string})=>void):void;
}
type CastGlobals = Window & {
  __onGCastApiAvailable?:(available:boolean)=>void;
  cast?:{framework:{CastContext:{getInstance():Context}; CastContextEventType:{SESSION_STATE_CHANGED:string}}};
  chrome?:{cast:{AutoJoinPolicy:{PAGE_SCOPED:string};media:{
    DEFAULT_MEDIA_RECEIVER_APP_ID:string;
    MediaInfo:new(url:string,type:string)=>{streamType:string;metadata?:object};
    LoadRequest:new(info:object)=>{autoplay:boolean};
    StreamType:{LIVE:string;BUFFERED:string};
    GenericMediaMetadata:new()=>{title:string};
  }}};
};
const globals=()=>window as CastGlobals;
let sdk:Promise<Context>|undefined;
export function loadCastSDK():Promise<Context> {
  if(sdk) return sdk;
  sdk=new Promise<Context>((resolve,reject)=>{
    const w=globals();
    const initialize=()=>{
      try {
        const c=w.cast!.framework.CastContext.getInstance();
        c.setOptions({receiverApplicationId:w.chrome!.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,autoJoinPolicy:w.chrome!.cast.AutoJoinPolicy.PAGE_SCOPED});
        resolve(c);
      } catch(error){reject(error);}
    };
    if(w.cast?.framework && w.chrome?.cast?.media){initialize();return;}
    const script=document.createElement('script');
    const previous=w.__onGCastApiAvailable;
    const cleanup=()=>{clearTimeout(timeout);w.__onGCastApiAvailable=previous;};
    const fail=()=>{cleanup();script.remove();reject(Error('Google Cast ist nicht verfügbar.'));};
    const timeout=window.setTimeout(fail,15000);
    w.__onGCastApiAvailable=available=>{
      cleanup();
      if(available) initialize(); else {script.remove();reject(Error('Google Cast ist nicht verfügbar.'));}
      previous?.(available);
    };
    script.src='https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
    script.onerror=fail;
    document.head.appendChild(script);
  }).catch(error=>{sdk=undefined;throw error;});
  return sdk;
}
let requesting=false;
export function createChromecast(context:Context,onDisconnect:()=>void):CastAdapter {
  const w=globals();
  const event=w.cast!.framework.CastContextEventType.SESSION_STATE_CHANGED;
  let session:Session|null=null, stopped=false;
  const listener=({sessionState}:{sessionState:string})=>{
    if(sessionState==='SESSION_ENDED' && !stopped){session=null;context.removeEventListener(event,listener);onDisconnect();}
  };
  async function tune(media:CastMedia) {
    if(!session || stopped) throw Error('Chromecast ist nicht verbunden.');
    const api=w.chrome!.cast.media;
    const info=new api.MediaInfo(media.url,media.format==='hls'?'application/x-mpegURL':'video/mp4');
    info.streamType=media.live?api.StreamType.LIVE:api.StreamType.BUFFERED;
    const metadata=new api.GenericMediaMetadata();metadata.title=media.title;info.metadata=metadata;
    const request=new api.LoadRequest(info);request.autoplay=true;
    await session.loadMedia(request);
  }
  return {
    async start(media){
      // requestSession must run in the user's click handler (device chooser).
      if(requesting)throw Error('Die Chromecast-Geräteauswahl ist noch geöffnet.');
      requesting=true;
      try{await context.requestSession();}finally{requesting=false;}
      session=context.getCurrentSession();
      if(stopped){session?.endSession(true);session=null;throw Error('Cast abgebrochen.');}
      if(!session) throw Error('Kein Chromecast verbunden.');
      context.addEventListener(event,listener);
      await tune(media);
    },
    tune,
    stop(){
      stopped=true;context.removeEventListener(event,listener);
      session?.endSession(true);session=null;
    }
  };
}
