import { createHash } from 'node:crypto';
import { xmltvProvider, HORIZON } from './providers/xmltv.mjs';
import { channelNames } from './channels.mjs';

export const EPG_REFRESH_MS = 6 * 60 * 60000;
export const EPG_RETRY_MS = 15 * 60000;
const providerKey = p => 'epg:v1:'+createHash('sha256').update(p.url ?? p.name).digest('hex');
export function createEpgService({
  cache = new Map(), clock = Date.now,
  providers = [xmltvProvider({url:process.env.EPG_XMLTV_URL || undefined})],
  refreshMs=EPG_REFRESH_MS,retryMs=EPG_RETRY_MS
}={}) {
  const states = providers.map(provider=>({
    provider,key:providerKey(provider),data:undefined,attemptedAt:-Infinity,failed:false
  }));
  let pending, controller;
  function load(state) {
    if (state.data === undefined) state.data=cache.get?.(state.key) ?? {channels:{}};
    return state.data;
  }
  function status() {
    const now=clock(), channels={};
    for (const name of channelNames) {
      const options=states.flatMap(state=>{
        const entry=load(state).channels[name];
        if (!entry) return [];
        const programmes=entry.programmes.filter(p=>p.end>now && p.start<now+HORIZON);
        return programmes.length ? [{...entry,programmes,provider:state.provider.name,
          status:state.failed || entry.updatedAt < load(state).updatedAt || now-entry.updatedAt>refreshMs ? 'stale':'ok'}] : [];
      });
      // Prefer a fresh schedule spanning the present; never pass off a future
      // item as the currently airing programme.
      const current = item=>item.programmes.some(p=>p.start<=now && now<p.end);
      options.sort((a,b)=>Number(current(b))-Number(current(a)) || Number(b.status==='ok')-Number(a.status==='ok'));
      if (options[0]) channels[name]=options[0];
    }
    const updatedAt=Math.max(0,...Object.values(channels).map(c=>c.updatedAt)) || null;
    return {updatedAt,channels,refreshing:!!pending,providers:states.map(state=>({
      name:state.provider.name,
      status:state.failed?(Object.keys(load(state).channels).length?'stale':'unavailable'):
        load(state).updatedAt?'ok':'pending',
      error:state.error
    }))};
  }
  function refresh() {
    if (pending) return pending;
    const now=clock();
    const due=states.filter(state=>{
      const data=load(state);
      const hasCurrentData=Object.values(data.channels).some(c=>c.programmes.some(p=>p.end>now));
      if (state.attemptedAt===-Infinity && hasCurrentData && now-(data.updatedAt??0)<refreshMs) {
        state.attemptedAt=data.updatedAt;
        return false;
      }
      return now-state.attemptedAt >= (state.failed?retryMs:refreshMs);
    });
    if (!due.length) return Promise.resolve(status());
    controller=new AbortController();
    pending=Promise.all(due.map(async state=>{
      state.attemptedAt=now;
      try {
        const fresh=await state.provider.discover(now,controller.signal);
        if (!Object.keys(fresh).length) throw Error('Empty EPG schedule');
        const channels={};
        for (const name of channelNames) {
          const old=load(state).channels[name];
          if (fresh[name]?.length) channels[name]={updatedAt:now,programmes:fresh[name]};
          else if (old?.programmes.some(p=>p.end>now)) channels[name]=old;
        }
        const data={updatedAt:now,channels};
        cache.set(state.key,data);
        state.data=data; state.failed=false; state.error=undefined;
      } catch(err) { state.failed=true; state.error=err instanceof Error ? err.name : 'Error'; }
    })).finally(()=>{pending=undefined;controller=undefined;}).then(status);
    return pending;
  }
  return {status,refresh,idle:()=>pending??Promise.resolve(),cancel:()=>controller?.abort()};
}

export function startEpgRefresh(service,logger) {
  function update() {
    void service.refresh().then(feed=>logger?.info({channels:Object.keys(feed.channels).length,updatedAt:feed.updatedAt,providers:feed.providers},'EPG refresh checked'))
      .catch(err=>logger?.error({err},'EPG refresh failed'));
  }
  update();
  const timer=setInterval(update,EPG_RETRY_MS);timer.unref();
  return ()=>{clearInterval(timer);service.cancel?.();};
}
