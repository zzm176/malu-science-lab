import assert from 'node:assert/strict';
const base='http://127.0.0.1:18082';
const cookie=res=>res.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
async function get(path,c=''){return fetch(base+path,{headers:{Cookie:c},redirect:'manual'});}
async function post(path,body,c='',json=false,origin=base,method='POST'){return fetch(base+path,{method,headers:{Cookie:c,Origin:origin,'Content-Type':json?'application/json':'application/x-www-form-urlencoded'},body:json?JSON.stringify(body):new URLSearchParams(body),redirect:'manual'});}
async function csrf(path,c){const html=await(await get(path,c)).text();const value=html.match(/name="csrf" value="([^"]+)"/)?.[1];assert.ok(value,'CSRF form field required');return value;}
async function login(username,password){return post('/login',{username,password});}
const newPassword='Science-Lab-QA-2026!';
try{

 assert.equal((await get('/api/lab')).status,401);
 assert.equal((await get('/')).headers.get('location'),'/login');
 assert.equal((await post('/login',{username:'admin',password:'wrong'},'',false,'https://other.invalid')).status,403);
 assert.equal((await login('admin','wrong')).status,401);
 const temporary='Temporary-Admin-QA-2026!';
 let logged=await login('admin',temporary),admin=cookie(logged);assert.equal(logged.status,303);assert.equal(logged.headers.get('location'),'/account');
 assert.equal((await get('/api/lab',admin)).status,403);
 const oldCookie=admin;
 assert.equal((await post('/account',{csrf:'wrong',current_password:temporary,new_password:newPassword,confirm_password:newPassword},admin)).status,403);
 const changed=await post('/account',{csrf:await csrf('/account',admin),current_password:temporary,new_password:newPassword,confirm_password:newPassword},admin);assert.equal(changed.status,303);admin=cookie(changed);
 assert.equal((await get('/api/lab',oldCookie)).status,401);

 const home=await get('/',admin);assert.equal(home.status,200);assert.ok((await home.text()).includes('/app.js'));
 assert.equal((await get('/index.html')).status,303);
 const lab=await(await get('/api/lab',admin)).json();
 assert.equal(lab.records.length,0);
 assert.equal(lab.config.school,'马路镇中心校本部');
 const userData={action:'create',username:'qa_teacher',name:'教师1',password:'Temporary-QA-2026!',csrf:await csrf('/users',admin)};
 assert.equal((await post('/users',userData,admin)).status,303);
 let teacherLogin=await login(userData.username,userData.password),teacher=cookie(teacherLogin);
 const tChange=await post('/account',{csrf:await csrf('/account',teacher),current_password:userData.password,new_password:newPassword,confirm_password:newPassword},teacher);teacher=cookie(tChange);assert.equal(tChange.status,303);
 assert.equal((await get('/users',teacher)).status,403);
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai'}).format(new Date());
 const record={teacher:lab.config.teachers[0],date:day,period:'第8节',grade:'四年级',className:'121班',room:lab.config.rooms[0],experimentType:'小组实验',topic:'空气能占据空间吗',materials:'杯、水槽、纸巾',knowledge:'空气占据空间',observations:'纸巾未湿',conclusion:'空气占据空间',feedback:'学生完成探究',returned:'已全部归还',damage:'无'};
 for(const experimentType of [undefined,'','其他实验'])assert.equal((await post('/api/records',{...record,experimentType},teacher,true)).status,400);
 assert.equal((await post('/api/records',{...record,room:'操场'},teacher,true)).status,400);
 for(const field of ['observations','feedback'])for(const value of ['',undefined,' \n\t ','字'.repeat(2401)])assert.equal((await post('/api/records',{...record,[field]:value},teacher,true)).status,400);
 assert.equal((await post('/api/records',{...record,className:'108班'},teacher,true)).status,400);
 assert.equal((await post('/api/records',record,teacher,true,'https://other.invalid')).status,403);
 assert.equal((await post('/api/settings',lab.config,teacher,true)).status,403);
 let createdResponse=await post('/api/records',record,teacher,true);assert.equal(createdResponse.status,200);
 let created=(await createdResponse.json()).record;
 assert.equal((await post('/api/records',record,admin,true)).status,409);
 assert.equal(created.experimentType,'小组实验');
 const updated=await post('/api/records',{...created,room:'教室',experimentType:'演示实验',feedback:'更新后的课堂反馈'},teacher,true);assert.equal(updated.status,200);const current=(await updated.json()).record;
 assert.equal(current.room,'教室');assert.equal(current.experimentType,'演示实验');
 const refreshed=await(await get('/api/lab',teacher)).json();assert.equal(refreshed.records.find(r=>r.id===current.id).experimentType,'演示实验');
 const extra=[];
 async function saveExtra(fields){const response=await post('/api/records',{...record,...fields},admin,true);assert.equal(response.status,200);const item=(await response.json()).record;extra.push(item);return item;}
 await saveExtra({teacher:lab.config.teachers[1],className:'122班'});
 assert.equal((await post('/api/records',{...record,teacher:lab.config.teachers[2],className:'123班'},admin,true)).status,409,'same physical lab remains occupied');
 assert.equal((await post('/api/records',{...record,teacher:lab.config.teachers[1],className:'123班',room:'教室'},admin,true)).status,409,'teacher conflicts across classroom and lab');
 await saveExtra({teacher:lab.config.teachers[2],className:'123班',room:'教室'});
 await saveExtra({teacher:lab.config.teachers[3],className:'124班',room:'教室'});
 assert.equal((await post('/api/records',{...record,teacher:lab.config.teachers[4],className:'124班',room:'教室'},admin,true)).status,409,'same class remains unavailable');
 for(const item of extra)assert.equal((await post('/api/records',{id:item.id,version:item.version},admin,true,base,'DELETE')).status,200);
 assert.equal((await post('/api/records',{...created,feedback:'过期修改'},teacher,true)).status,409);
 assert.equal((await post('/api/records',{...current,feedback:' '},teacher,true)).status,400);
 const adminOwned=await post('/api/records',{...record,date:'2026-01-01'},admin,true);assert.equal(adminOwned.status,200);const protectedRecord=(await adminOwned.json()).record;
 const gradeThreeResponse=await post('/api/records',{...record,date:'2026-01-02',period:'第2节',grade:'三年级',className:'127班',topic:'水珠从哪里来',knowledge:'空气中的水蒸气遇冷形成小水珠',conclusion:'冷杯外壁水珠来自空气中的水蒸气'},admin,true);assert.equal(gradeThreeResponse.status,200);const gradeThree=(await gradeThreeResponse.json()).record;
 assert.equal(gradeThree.grade,'三年级');assert.equal(gradeThree.className,'127班');assert.equal(gradeThree.topic,'水珠从哪里来');
 assert.equal((await post('/api/records',{...protectedRecord,feedback:'越权修改'},teacher,true)).status,403);
 assert.equal((await post('/api/records',{id:protectedRecord.id,version:protectedRecord.version},teacher,true,base,'DELETE')).status,403);
 for(const type of ['summary','detail','notice','bundle']){const exported=await get('/api/export?type='+type+'&ids='+created.id,teacher);assert.equal(exported.status,200);if(type==='notice')assert.match(exported.headers.get('Content-Type'),/wordprocessingml\.document/);const bytes=new Uint8Array(await exported.arrayBuffer());assert.ok(bytes.length>1000);assert.equal(bytes[0],80);assert.equal(bytes[1],75);}
 const manyNotices=await get('/api/export?type=notice&ids='+created.id+','+protectedRecord.id,teacher);assert.equal(manyNotices.status,200);assert.match(manyNotices.headers.get('Content-Type'),/wordprocessingml\.document/);assert.ok((await manyNotices.arrayBuffer()).byteLength>1000);
 assert.equal((await post('/api/records',{id:created.id,version:current.version},teacher,true,base,'DELETE')).status,200);
 assert.equal((await post('/api/records',{id:gradeThree.id,version:gradeThree.version},admin,true,base,'DELETE')).status,200);
 const sessions=await get('/api/lab',teacher);assert.equal(sessions.status,200);

 const fresh=await login('admin',newPassword);admin=cookie(fresh);
 const after=await(await get('/api/lab',admin)).json();assert.ok(after.records.some(r=>r.id===protectedRecord.id));assert.ok(!after.records.some(r=>r.id===created.id));
 assert.equal(after.records.length,lab.records.length+1);
 const usersHtml=await(await get('/users',admin)).text();const tid=usersHtml.match(/name="id" value="([^"]+)"/)[1];
 assert.equal((await post('/users',{csrf:await csrf('/users',admin),action:'disable',id:tid},admin)).status,303);
 assert.equal((await get('/api/lab',teacher)).status,401);
 console.log('PASS: Cloudflare runtime scrypt, first password change, sessions, CSRF, roles, CRUD, conflicts, versions, required fields, Excel and notice exports, and disabling accounts.');
}finally{}
