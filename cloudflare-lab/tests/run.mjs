import {mkdtemp,writeFile,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {randomUUID,scryptSync} from 'node:crypto';
const root=resolve(import.meta.dirname,'..'),wrangler=resolve(root,'../science-lab/node_modules/wrangler/bin/wrangler.js'),pages=process.env.LAB_TEST_PAGES==='1',config=resolve(root,pages?'pages/wrangler.jsonc':'wrangler.jsonc');
const temp=await mkdtemp(resolve(tmpdir(),'lab-cloudflare-test-'));
const env={...process.env,CLOUDFLARE_CF_FETCH_ENABLED:'false',WRANGLER_SEND_METRICS:'false'};
function run(args){return new Promise((done,reject)=>{const p=spawn(process.execPath,args,{cwd:root,env,stdio:['ignore','pipe','pipe']});let out='';p.stdout.on('data',b=>out+=b);p.stderr.on('data',b=>out+=b);p.on('error',reject);p.on('exit',code=>code===0?done(out):reject(Error(out)));});}
let server;
try{
 console.log((await run([resolve(root,'tests/migration.mjs')])).trim());
 const salt='qa-only-not-production-salt';const hash=salt+':'+scryptSync('Temporary-Admin-QA-2026!',salt,64).toString('hex');
 const schema=(await Promise.all((await readdir(resolve(root,'migrations'))).filter(f=>f.endsWith('.sql')).sort().map(f=>readFile(resolve(root,'migrations',f),'utf8')))).join('\n');
 const seed=resolve(temp,'seed.sql');await writeFile(seed,schema+`\nINSERT INTO users(id,username,name,password,role,must_change) VALUES('${randomUUID()}','admin','管理员','${hash}','admin',1);`,{mode:0o600});
 await run([wrangler,'d1','execute','malu-science-lab','--local','--config',config,'--persist-to',resolve(temp,'state'),'--file',seed]);
 let output='';server=spawn(process.execPath,[wrangler,...(pages?['pages','dev',resolve(root,'dist/pages')]:['dev','--local','--config',config]),'--persist-to',resolve(temp,'state'),'--ip','127.0.0.1','--port','18082','--inspector-port','0'],{cwd:pages?resolve(root,'pages'):root,env,stdio:['ignore','pipe','pipe']});
 await new Promise((done,reject)=>{const timeout=setTimeout(()=>reject(Error('Local Workers startup timeout')),20000);const onData=b=>{output+=b;if(output.includes('Ready on')){clearTimeout(timeout);done();}};server.stdout.on('data',onData);server.stderr.on('data',onData);server.on('error',reject);server.on('exit',code=>{clearTimeout(timeout);reject(Error('Local Workers stopped: '+code+'\n'+output));});});
 console.log((await run([resolve(root,'tests/integration.mjs')])).trim());
 console.log((await run([resolve(root,'tests/concurrency.mjs')])).trim());
}finally{
 if(server&&server.exitCode===null){server.kill('SIGTERM');await Promise.race([new Promise(r=>server.once('exit',r)),new Promise(r=>setTimeout(r,3000))]);if(server.exitCode===null)server.kill('SIGKILL');}
 await rm(temp,{recursive:true,force:true});
}
