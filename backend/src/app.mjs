import Fastify from 'fastify';
import {createSqliteCache} from './clips/cache.mjs';
import {createClipsService,startRefresh,REFRESH_MS} from './clips/service.mjs';
import {createThumbnailService} from './clips/thumbnails.mjs';

const METHODS = ['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS'];
export function buildApp({
  databasePath = process.env.DATABASE_PATH || '.aevio/clips.sqlite',
  cache = createSqliteCache(databasePath),
  service = createClipsService({cache}),
  thumbnails = createThumbnailService(),
  refresh = true,
  refreshMs = REFRESH_MS,
  logger = {level: process.env.LOG_LEVEL || 'info'}
} = {}) {
  const app = Fastify({logger,exposeHeadRoutes:false,requestTimeout:30000,bodyLimit:1024*1024});
  let accepting=true,stopRefresh=()=>{};
  app.addHook('onReady',async()=>{if(refresh) stopRefresh=startRefresh(service,refreshMs,app.log);});
  app.addHook('preClose',async()=>{accepting=false;stopRefresh();});
  app.addHook('onClose',async()=>{
    try { await service.idle?.(); }
    catch(err) {app.log.error({err},'Final refresh failed');}
    finally {cache.close();}
  });

  app.get('/healthz',async()=>({status:'ok'}));
  app.get('/readyz',async(request,reply)=>{
    let ready=false;
    try {ready=accepting && cache.ping();} catch(err){request.log.error({err},'SQLite readiness check failed');}
    return reply.code(ready?200:503).send({status:ready?'ready':'not_ready'});
  });

  app.route({method:METHODS,url:'/api/clips',handler:async(request,reply)=>{
    reply.header('Cache-Control','no-store');
    if(request.method!=='GET') return reply.code(405).header('Allow','GET').send({});
    try {return await service.refresh();}
    catch(err){request.log.error({err},'Clips unavailable');return reply.code(503).send({error:'Clips unavailable'});}
  }});
  app.route({method:METHODS,url:'/api/clips/thumbnail/:id',handler:async(request,reply)=>{
    if(!/^[a-f0-9]{24}$/.test(request.params.id)) return reply.code(404).send();
    if(request.method!=='GET') return reply.code(405).header('Allow','GET').send();
    try {
      const feed=await service.refresh();
      const clip=feed.clips.find(clip=>clip.id===request.params.id);
      const image=clip && await thumbnails.get(clip);
      if(!image) return reply.code(404).header('Cache-Control','no-store').send();
      return reply.type(image.type)
        .header('Cache-Control','private, max-age=3600')
        .header('X-Content-Type-Options','nosniff')
        .send(image.bytes);
    } catch(err) {request.log.error({err},'Thumbnail unavailable');return reply.code(503).header('Cache-Control','no-store').send();}
  }});
  return app;
}
