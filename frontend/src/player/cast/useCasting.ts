import {useEffect,useRef,useState} from 'react';
import {createChromecast,loadCastSDK} from './chromecast';
import {createAirPlay,supportsAirPlay} from './airplay';
import type {CastAdapter,CastKind,CastMedia} from './types';

type Connection={kind:CastKind; media:CastMedia|null; busy:boolean};
export function useCasting(){
  const [connection,setConnection]=useState<Connection|null>(null);
  const [message,setMessage]=useState('');
  const [castContext,setCastContext]=useState<Awaited<ReturnType<typeof loadCastSDK>>|null>(null);
  const [castAvailable,setCastAvailable]=useState<'loading'|'ready'|'unavailable'>('loading');
  const current=useRef<{adapter:CastAdapter; state:Connection}|null>(null);
  const [airplayAvailable]=useState(supportsAirPlay);
  useEffect(()=>{
    let disposed=false;
    // Cast Web Sender requires a secure context; localhost is also supported.
    if(!window.isSecureContext){setCastAvailable('unavailable');return;}
    void loadCastSDK().then(context=>{
      if(!disposed){setCastContext(context);setCastAvailable('ready');}
    },()=>{if(!disposed)setCastAvailable('unavailable');});
    return ()=>{disposed=true;};
  },[]);
  useEffect(()=>()=>{const old=current.current;current.current=null;old?.adapter.stop();},[]);
  const stop=(reason='')=>{
    const old=current.current;current.current=null;
    try{old?.adapter.stop();}catch{/* The route may already have ended. */}
    setConnection(null);setMessage(reason);
  };
  function toggle(kind:CastKind,media:CastMedia|null){
    if(current.current){
      if(current.current.state.kind===kind)stop();
      return;
    }
    if(!media){setMessage('Dieses Video unterstützt Aevio-Cast nicht.');return;}
    const disconnected=()=>{if(current.current?.adapter===adapter)stop('TV-Verbindung getrennt.');};
    let adapter:CastAdapter;
    if(kind==='chromecast'){
      if(!castContext){setMessage('Chromecast ist in diesem Browser nicht verfügbar.');return;}
      adapter=createChromecast(castContext,disconnected);
    }else{
      if(!airplayAvailable){setMessage('AirPlay ist in diesem Browser nicht verfügbar.');return;}
      adapter=createAirPlay(disconnected);
    }
    const state:Connection={kind,media:null,busy:true};
    const session={adapter,state};current.current=session;setConnection(state);setMessage('');
    // Do not await SDK initialization here: the platform's picker needs
    // the original user gesture.
    void adapter.start(media).then(()=>{
      if(current.current!==session)return;
      session.state={kind,media,busy:false};setConnection(session.state);
    },error=>{
      if(current.current===session)stop(error instanceof Error?error.message:'TV-Verbindung nicht möglich.');
    });
  }
  async function tune(media:CastMedia|null):Promise<boolean>{
    const session=current.current;
    if(!session || session.state.busy)return false;
    if(!media){setMessage('YouTube-Clips werden nicht über Aevio-Cast übertragen.');return false;}
    session.state={...session.state,busy:true};setConnection(session.state);setMessage('');
    try{
      await session.adapter.tune(media);
      if(current.current!==session)return false;
      session.state={...session.state,media,busy:false};setConnection(session.state);return true;
    }catch(error){
      if(current.current===session){
        // An unsuccessful load may already have stopped the previous video.
        // End the route rather than claiming that an old channel still plays.
        stop(error instanceof Error?error.message:'TV-Senderwechsel fehlgeschlagen.');
      }
      return false;
    }
  }
  return {connection, message, castAvailable,airplayAvailable,toggle,tune,stop};
}
