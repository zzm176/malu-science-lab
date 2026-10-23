import assert from 'node:assert/strict';
const base='http://127.0.0.1:5173';
assert.equal((await fetch(base+'/')).status,200);
assert.equal((await fetch(base+'/api/lab')).status,401);
const login=await fetch(base+'/signin-with-chatgpt?return_to=/',{redirect:'manual'});
const cookie=login.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
assert.ok(cookie,'Development auth cookie must exist');
const headers={'Content-Type':'application/json',Cookie:cookie,Origin:base};
async function request(path,body,method='POST'){
 const r=await fetch(base+path,{method,headers,body:JSON.stringify(body)});return {status:r.status,body:await r.json()};
}
const lab=await fetch(base+'/api/lab',{headers});assert.equal(lab.status,200);
const data=await lab.json();assert.ok(data.user.isAdmin);
const teacher=data.config.teachers[0],day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai'}).format(new Date());
const record={teacher,date:day,period:'第8节',grade:'四年级',className:'121班',room:data.config.rooms[0],topic:'空气能占据空间吗',materials:'杯、水槽、纸巾',knowledge:'空气占据空间',observations:'纸巾未湿',conclusion:'空气占据空间',feedback:'学生完成探究',returned:'已全部归还',damage:'无'};
let created;
try{
 const invalid=await request('/api/records',{...record,date:'2026-02-30'});assert.equal(invalid.status,400);
 assert.equal((await request('/api/records',{...record,grade:''})).status,400);
 assert.equal((await request('/api/records',{...record,className:'108班'})).status,400);
 assert.equal((await request('/api/records',{...record,topic:'研究放大镜'})).status,400);
 for(const field of ['observations','feedback']){
  for(const value of ['', ' \n\t ', undefined]){
   const rejected=await request('/api/records',{...record,[field]:value});
   assert.equal(rejected.status,400,`${field} must be required`);
   assert.match(rejected.body.error,field==='observations'?/实验现象与数据记录/:/实验效果与学习反馈/);
  }
  assert.equal((await request('/api/records',{...record,[field]:'字'.repeat(2401)})).status,400);
 }
 const cross=await fetch(base+'/api/records',{method:'POST',headers:{...headers,Origin:'https://other.example'},body:JSON.stringify(record)});assert.equal(cross.status,403);
 const create=await request('/api/records',record);assert.equal(create.status,200,JSON.stringify(create.body));created=create.body.record;
 const duplicate=await request('/api/records',record);assert.equal(duplicate.status,409);
 for(const value of [day,record.period,teacher,record.className,record.room,record.topic,'实验室已占用'])assert.ok(duplicate.body.error.includes(value));
 const update=await request('/api/records',{...created,feedback:'更新后的真实反馈'});assert.equal(update.status,200);const current=update.body.record;
 for(const field of ['observations','feedback']){
  const rejected=await request('/api/records',{...current,[field]:'   '});assert.equal(rejected.status,400,`cannot erase required ${field} on edit`);
 }
 const stale=await request('/api/records',{...created,feedback:'过期版本'});assert.equal(stale.status,409);
 const reload=await (await fetch(base+'/api/lab',{headers})).json();assert.equal(reload.records.find(r=>r.id===created.id).feedback,'更新后的真实反馈');
 assert.equal(reload.records.find(r=>r.id===created.id).grade,'四年级');
 const download=await fetch(base+'/api/export?type=bundle&ids='+created.id,{headers});assert.equal(download.status,200);assert.equal(download.headers.get('content-type'),'application/zip');assert.ok((await download.arrayBuffer()).byteLength>1000);
 const noRows=await fetch(base+'/api/export?type=summary&ids=missing',{headers});assert.equal(noRows.status,400);
 const wrongGrade=await fetch(base+'/api/export?type=summary&grade=六年级&ids='+created.id,{headers});assert.equal(wrongGrade.status,400);
 const rightGrade=await fetch(base+'/api/export?type=summary&grade=四年级&ids='+created.id,{headers});assert.equal(rightGrade.status,200);
 assert.equal((await request('/api/records',{id:created.id,version:current.version},'DELETE')).status,200);created=null;
 console.log('PASS: required observations/feedback reject missing, blank, whitespace and oversized input on create/edit; authentication, date/grade validation, origin protection, CRUD, conflicts, stale edit rejection, persistence, export and soft delete. Local preview only.');
}finally{
 if(created){const state=await (await fetch(base+'/api/lab',{headers})).json();const current=state.records.find(r=>r.id===created.id);if(current)await request('/api/records',{id:current.id,version:current.version},'DELETE');}
}
