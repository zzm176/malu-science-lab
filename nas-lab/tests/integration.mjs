import assert from 'node:assert/strict';
import { mkdtemp,readFile,readdir,access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
const root=resolve(import.meta.dirname,'..');
const data=await mkdtemp(resolve(tmpdir(),'lab-nas-test-'));
let child;
const base='http://127.0.0.1:18081';
const migration=JSON.parse(await readFile(resolve(root,'tests/fixtures/legacy-records.json'),'utf8'));
async function start(){child=spawn(process.execPath,[resolve(root,'dist/server.mjs')],{cwd:root,env:{...process.env,PORT:'18081',HOST:'127.0.0.1',DATA_DIR:data,MIGRATION_FILE:resolve(root,'tests/fixtures/legacy-records.json')},stdio:['ignore','pipe','pipe']});let ready=false;child.stdout.on('data',b=>{if(b.toString().includes('listening'))ready=true;});for(let n=0;n<80;n++){if(ready)return;if(child.exitCode!==null)throw Error('Test server failed to start');await new Promise(r=>setTimeout(r,100));}throw Error('Test server timeout');}
async function stop(){if(child&&child.exitCode===null){child.kill('SIGTERM');await once(child,'exit');}}
const cookie=res=>res.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
async function get(path,c=''){return fetch(base+path,{headers:{Cookie:c},redirect:'manual'});}
async function post(path,body,c='',json=false,origin=base,method='POST'){return fetch(base+path,{method,headers:{Cookie:c,Origin:origin,'Content-Type':json?'application/json':'application/x-www-form-urlencoded'},body:json?JSON.stringify(body):new URLSearchParams(body),redirect:'manual'});}
async function csrf(path,c){const html=await(await get(path,c)).text();const value=html.match(/name="csrf" value="([^"]+)"/)?.[1];assert.ok(value,'CSRF form field required');return value;}
async function login(username,password){return post('/login',{username,password});}
const newPassword='Science-Lab-QA-2026!';
try{
 await start();
 assert.equal((await get('/api/lab')).status,401);
 assert.equal((await get('/')).headers.get('location'),'/login');
 assert.equal((await post('/login',{username:'admin',password:'wrong'},'',false,'https://other.invalid')).status,403);
 assert.equal((await login('admin','wrong')).status,401);
 const initial=await readFile(resolve(data,'首次登录信息.txt'),'utf8');const temporary=initial.match(/临时密码：([^\n]+)/)[1];
 let logged=await login('admin',temporary),admin=cookie(logged);assert.equal(logged.status,303);assert.equal(logged.headers.get('location'),'/account');
 assert.equal((await get('/api/lab',admin)).status,403);
 const oldCookie=admin;
 assert.equal((await post('/account',{csrf:'wrong',current_password:temporary,new_password:newPassword,confirm_password:newPassword},admin)).status,403);
 const changed=await post('/account',{csrf:await csrf('/account',admin),current_password:temporary,new_password:newPassword,confirm_password:newPassword},admin);assert.equal(changed.status,303);admin=cookie(changed);
 assert.equal((await get('/api/lab',oldCookie)).status,401);
 let initialRemoved=false;try{await access(resolve(data,'首次登录信息.txt'));}catch{initialRemoved=true;}assert.ok(initialRemoved);
 const lab=await(await get('/api/lab',admin)).json();
 assert.equal(lab.records.length,migration.tables.lessons.filter(x=>!x.deleted).length);
 assert.equal(lab.config.school,'马路镇中心校本部');
 for(const source of migration.tables.lessons){const r=lab.records.find(r=>r.id===source.id);if(!source.deleted){assert.ok(r);for(const k of ['teacher','topic','knowledge','observations','feedback','conclusion','version'])assert.equal(r[k],source[k]);}}
 const userData={action:'create',username:'qa_teacher',name:'教师1',password:'Temporary-QA-2026!',csrf:await csrf('/users',admin)};
 assert.equal((await post('/users',userData,admin)).status,303);
 let teacherLogin=await login(userData.username,userData.password),teacher=cookie(teacherLogin);
 const tChange=await post('/account',{csrf:await csrf('/account',teacher),current_password:userData.password,new_password:newPassword,confirm_password:newPassword},teacher);teacher=cookie(tChange);assert.equal(tChange.status,303);
 assert.equal((await get('/users',teacher)).status,403);
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai'}).format(new Date());
 const record={teacher:lab.config.teachers[0],date:day,period:'第8节',grade:'四年级',className:'121班',room:lab.config.rooms[0],experimentType:'小组实验',topic:'空气能占据空间吗',materials:'杯、水槽、纸巾',knowledge:'空气占据空间',observations:'纸巾未湿',conclusion:'空气占据空间',feedback:'学生完成探究',returned:'已全部归还',damage:'无'};
 for(const field of ['observations','feedback'])for(const value of ['',undefined,' \n\t ','字'.repeat(2401)])assert.equal((await post('/api/records',{...record,[field]:value},teacher,true)).status,400);
 assert.equal((await post('/api/records',{...record,className:'108班'},teacher,true)).status,400);
 assert.equal((await post('/api/records',record,teacher,true,'https://other.invalid')).status,403);
 assert.equal((await post('/api/settings',lab.config,teacher,true)).status,403);
 let createdResponse=await post('/api/records',record,teacher,true);assert.equal(createdResponse.status,200);
 let created=(await createdResponse.json()).record;
 assert.equal((await post('/api/records',record,admin,true)).status,409);
 const updated=await post('/api/records',{...created,feedback:'更新后的课堂反馈'},teacher,true);assert.equal(updated.status,200);const current=(await updated.json()).record;
 assert.equal((await post('/api/records',{...created,feedback:'过期修改'},teacher,true)).status,409);
 assert.equal((await post('/api/records',{...current,feedback:' '},teacher,true)).status,400);
 const adminOwned=await post('/api/records',{...record,date:'2026-01-01'},admin,true);assert.equal(adminOwned.status,200);const protectedRecord=(await adminOwned.json()).record;
 assert.equal((await post('/api/records',{...protectedRecord,feedback:'越权修改'},teacher,true)).status,403);
 assert.equal((await post('/api/records',{id:protectedRecord.id,version:protectedRecord.version},teacher,true,base,'DELETE')).status,403);
 for(const type of ['summary','detail','bundle']){const exported=await get('/api/export?type='+type+'&ids='+created.id,teacher);assert.equal(exported.status,200);const bytes=new Uint8Array(await exported.arrayBuffer());assert.ok(bytes.length>1000);assert.equal(bytes[0],80);assert.equal(bytes[1],75);}
 assert.equal((await post('/api/records',{id:created.id,version:current.version},teacher,true,base,'DELETE')).status,200);
 const sessions=await get('/api/lab',teacher);assert.equal(sessions.status,200);
 await stop();await start();
 const fresh=await login('admin',newPassword);admin=cookie(fresh);
 const after=await(await get('/api/lab',admin)).json();assert.ok(after.records.some(r=>r.id===protectedRecord.id));assert.ok(!after.records.some(r=>r.id===created.id));
 assert.equal(after.records.length,lab.records.length+1);
 const usersHtml=await(await get('/users',admin)).text();const tid=usersHtml.match(/name="id" value="([^"]+)"/)[1];
 assert.equal((await post('/users',{csrf:await csrf('/users',admin),action:'disable',id:tid},admin)).status,303);
 assert.equal((await get('/api/lab',teacher)).status,401);
 const files=(await readdir(resolve(data,'backups'))).filter(f=>f.endsWith('.sqlite'));assert.ok(files.length>0);
 const backupDb=new DatabaseSync(resolve(data,'backups',files.at(-1)),{readOnly:true});assert.ok(backupDb.prepare('SELECT count(*) AS n FROM lessons').get().n>=lab.records.length);backupDb.close();
 console.log('PASS: migration, password change, sessions, CSRF, teacher roles, CRUD, conflict/version checks, required fields, all exports, restart persistence and readable backup.');
}finally{await stop();}
