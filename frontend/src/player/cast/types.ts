export type CastKind = 'chromecast' | 'airplay';
export type CastMedia = {url:string; title:string; format:'hls'|'mp4'; live:boolean; channelIndex?:number};
export interface CastAdapter {
  start(media:CastMedia):Promise<void>;
  tune(media:CastMedia):Promise<void>;
  stop():void;
}
