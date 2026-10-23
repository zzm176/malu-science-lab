import {createRequire} from 'node:module';
import{resolve}from'node:path';
import{cp,writeFile,mkdir}from'node:fs/promises';
const root=resolve(import.meta.dirname,'..'),require=createRequire(resolve(root,'../science-lab/package.json'));
await mkdir(resolve(root,'dist/pages'),{recursive:true});
await cp(resolve(root,'dist/public'),resolve(root,'dist/pages'),{recursive:true});
await require('esbuild').build({entryPoints:[resolve(root,'src/worker.ts')],outfile:resolve(root,'dist/pages/_worker.js'),bundle:true,format:'esm',platform:'neutral',mainFields:['module','main'],target:'es2022',external:['node:*','cloudflare:*']});
await writeFile(resolve(root,'dist/pages/_routes.json'),JSON.stringify({version:1,include:['/*'],exclude:['/app.js','/app.css','/account.css','/favicon.svg']},null,2));
console.log('Pages advanced-mode bundle prepared; existing D1 reused.');
