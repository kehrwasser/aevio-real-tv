import {buildApp} from './app.mjs';
const port=Number(process.env.PORT ?? 3000);
const host=process.env.HOST || '127.0.0.1';
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
const app=buildApp();
let stopping=false;
async function shutdown(signal) {
  if(stopping) return;
  stopping=true;
  app.log.info({signal},'Shutting down');
  try {await app.close();}
  catch(err) {app.log.error({err},'Shutdown failed');process.exitCode=1;}
}
process.once('SIGINT',()=>void shutdown('SIGINT'));
process.once('SIGTERM',()=>void shutdown('SIGTERM'));
try {await app.listen({port,host});}
catch(err) {app.log.error({err},'Startup failed');await shutdown('startup-error');process.exitCode=1;}
