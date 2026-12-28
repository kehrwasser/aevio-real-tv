import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../',import.meta.url));
const mode = process.argv[2] === 'preview' ? 'preview' : 'dev';
const vite = join(root,'node_modules','vite','bin','vite.js');
const children = [
  spawn(process.execPath, [...(mode==='dev'?['--watch']:[]),'src/index.mjs'], {
    cwd:join(root,'backend'), stdio:'inherit',
    env:{...process.env, HOST:process.env.HOST || '127.0.0.1', DATABASE_PATH:process.env.DATABASE_PATH || join(root,'.aevio','clips.sqlite')}
  }),
  spawn(process.execPath,[vite,...(mode==='preview'?['preview']:[]),...process.argv.slice(3)], {
    cwd:join(root,'frontend'),stdio:'inherit',
    env:{...process.env,AEVIO_API_ORIGIN:process.env.AEVIO_API_ORIGIN || 'http://127.0.0.1:'+(process.env.PORT || 3000)}
  })
];
let stopping=false;
function stop(code=0) {
  if(stopping) return; stopping=true; process.exitCode=code;
  for(const child of children) if(child.exitCode===null && child.signalCode===null) child.kill('SIGTERM');
}
for(const child of children) {
  child.on('error',error=>{console.error(error);stop(1);});
  child.on('exit',(code,signal)=>{if(!stopping) stop(code ?? (signal ? 1 : 0));});
}
process.on('SIGINT',()=>stop());
process.on('SIGTERM',()=>stop());
