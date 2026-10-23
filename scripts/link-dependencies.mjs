import {lstat,symlink,realpath} from 'node:fs/promises';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..');
const dependencies=resolve(root,'science-lab/node_modules');
await realpath(dependencies);
for(const project of ['cloudflare-lab','nas-lab']){
 const link=resolve(root,project,'node_modules');
 try{
  await lstat(link);
  if(await realpath(link)!==await realpath(dependencies))throw new Error(`Inspect existing ${project}/node_modules before linking dependencies.`);
 }catch(error){
  if(error.code!=='ENOENT')throw error;
  await symlink(process.platform==='win32'?dependencies:'../science-lab/node_modules',link,process.platform==='win32'?'junction':'dir');
 }
}
console.log('Shared dependencies ready for Cloudflare and NAS builds.');
