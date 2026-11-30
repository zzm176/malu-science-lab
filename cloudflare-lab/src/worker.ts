import {randomUUID} from 'node:crypto';
import {z} from '../../science-lab/node_modules/zod';
import {lessonFields,today} from '../../science-lab/lib/lab';
import {validSelection,inferGrade} from '../../science-lab/lib/curriculum';
import {conflictMessage} from '../../science-lab/lib/conflicts';
import {summaryExcel,detailExcel} from '../../science-lab/lib/excel';
import {allExport,noticeExport} from '../../science-lab/lib/notice';
import {equipmentNoticeIds} from '../../science-lab/lib/equipment-loans';
import {config,records,toLesson,statement,mutate} from './db';
import {currentUser,createSession,cookieToken,tokenHash,sessionCookie,hashPassword,validPassword,sameOrigin,csrfValid,loginAllowed,type User} from './auth';
import {renderPages} from './pages';
type Env={DB:D1Database;ASSETS:Fetcher};
class HttpError extends Error{constructor(public status:number,message:string){super(message);}}
const json=(data:unknown,status=200)=>Response.json(data,{status});
const html=(value:string,status=200)=>new Response(value,{status,headers:{'Content-Type':'text/html; charset=utf-8'}});
const redirect=(path:string,cookie?:string)=>new Response(null,{status:303,headers:{Location:path,...(cookie?{'Set-Cookie':cookie}:{})}});
const passwordOk=(v:unknown):v is string=>typeof v==='string'&&v.length>=10&&v.length<=128;
async function body(req:Request){const reader=req.body?.getReader();if(!reader)return '';const chunks:Uint8Array[]=[];let size=0;try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>65536)throw new HttpError(413,'提交内容过长。');chunks.push(value);}}finally{reader.releaseLock();}return Buffer.concat(chunks).toString('utf8');}
const form=async(req:Request)=>Object.fromEntries(new URLSearchParams(await body(req)));
async function input(req:Request){if(!req.headers.get('Content-Type')?.startsWith('application/json'))throw new HttpError(415,'请使用登记页面提交。');try{return JSON.parse(await body(req));}catch(e){if(e instanceof HttpError)throw e;throw new HttpError(400,'提交格式有误。');}}
function requireUser(u:User|null):User{if(!u)throw new HttpError(401,'请先登录后再操作。');if(u.must_change)throw new HttpError(403,'请先设置新密码。');return u;}
function requireAdmin(u:User){if(u.role!=='admin')throw new HttpError(403,'仅管理员可以操作。');}
const recordInput=lessonFields.extend({id:z.string().uuid().optional(),version:z.number().int().positive().optional()});
const settingsInput=z.object({school:z.string().trim().min(1).max(60),teachers:z.array(z.string().trim().min(1).max(40)).length(5).refine(a=>new Set(a).size===5),rooms:z.array(z.string().trim().min(1).max(60)).min(1).max(10).refine(a=>new Set(a).size===a.length)});
const audit=(db:D1Database,id:string,u:User,action:string,snapshot:unknown)=>statement(db,'INSERT INTO audit VALUES(?,?,?,?,?,?)',randomUUID(),id,u.id,action,new Date().toISOString(),JSON.stringify(snapshot));
async function saveRecord(db:D1Database,u:User,raw:unknown){
 const parsed=recordInput.safeParse(raw);
 if(!parsed.success){const fields:Record<string,{label:string;max:number}>={observations:{label:'实验现象与数据记录',max:2400},feedback:{label:'实验效果与学习反馈',max:2400},experimentType:{label:'实验类型',max:0},materials:{label:'使用仪器及器材',max:1800},knowledge:{label:'实验核心知识点',max:1800},conclusion:{label:'实验结论',max:1800}};const issues=parsed.error.issues.filter(i=>fields[String(i.path[0])]);throw new HttpError(400,issues.length?issues.map(i=>{const field=fields[String(i.path[0])];return i.code==='too_big'?`${field.label}不能超过${field.max}字。`:`请填写${field.label}。`;}).join(''):'请完整填写日期、教师、节次、班级和课题，并检查文字长度。');}
 const {id:existingId,version,equipmentSource,...fields}=parsed.data;
 if(!equipmentSource)throw new HttpError(400,'请选择实验器材来源。');
 if(equipmentSource==='仪器室'&&fields.returned==='无需归还')throw new HttpError(400,'请按实际借用情况选择仪器归还状态。');
 const data={...fields,equipmentSource};
 if(equipmentSource==='自己准备'){
  data.returned='无需归还';
  data.damage='无';
 }
 if(data.date>today())throw new HttpError(400,'请在实际完成上课后登记，上课日期不能晚于今天。');
 const c=await config(db);if(!c.teachers.includes(data.teacher)||(data.room!=='教室'&&!c.rooms.includes(data.room)))throw new HttpError(400,'教师或实验室已变更，请刷新后重新选择。');
 const id=existingId||randomUUID();const old=existingId?toLesson(await statement(db,'SELECT * FROM lessons WHERE id=?',id).first()):null;
 if(existingId&&(!old||old.deleted))throw new HttpError(404,'记录已不存在，请刷新。');
 if(old&&old.owner!==u.id&&u.role!=='admin')throw new HttpError(403,'只能修改自己登记的记录。');
 if(old&&old.version!==version)throw new HttpError(409,'记录已被其他人修改。请刷新后重新编辑，避免覆盖。');
 const legacy=old&&!old.grade&&!data.grade&&old.className===data.className&&old.topic===data.topic;
 if(!legacy&&!validSelection(data.grade,data.className,data.topic))throw new HttpError(400,'请选择对应年级的班级和课本课题。');
 const conflict=toLesson(await statement(db,'SELECT * FROM lessons WHERE deleted=0 AND date=? AND period=? AND id<>? AND ((room=? AND room<>?) OR teacher=? OR class_name=?) LIMIT 1',data.date,data.period,id,data.room,'教室',data.teacher,data.className).first());
 if(conflict)throw new HttpError(409,conflictMessage(data,conflict));
 const now=new Date().toISOString();const record={...data,id,owner:old?.owner||u.id,version:(old?.version||0)+1,deleted:false,createdAt:old?.createdAt||now,updatedAt:now};
 const write=old?statement(db,'UPDATE lessons SET teacher=?,date=?,period=?,class_name=?,grade=?,room=?,topic=?,materials=?,knowledge=?,observations=?,conclusion=?,feedback=?,returned=?,damage=?,experiment_type=?,equipment_source=?,version=?,updated_at=? WHERE id=? AND version=? AND deleted=0',data.teacher,data.date,data.period,data.className,data.grade,data.room,data.topic,data.materials,data.knowledge,data.observations,data.conclusion,data.feedback,data.returned,data.damage,data.experimentType,data.equipmentSource,record.version,now,id,version):statement(db,'INSERT INTO lessons(id,owner,teacher,date,period,class_name,grade,room,topic,materials,knowledge,observations,conclusion,feedback,returned,damage,version,deleted,created_at,updated_at,experiment_type,equipment_source) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',id,u.id,data.teacher,data.date,data.period,data.className,data.grade,data.room,data.topic,data.materials,data.knowledge,data.observations,data.conclusion,data.feedback,data.returned,data.damage,1,0,now,now,data.experimentType,data.equipmentSource);
 await mutate(db,write,audit(db,id,u,old?'修改':'新建',old||record));return record;
}
async function deleteRecord(db:D1Database,u:User,raw:unknown){const parsed=z.object({id:z.string().uuid(),version:z.number().int().positive()}).safeParse(raw);if(!parsed.success)throw new HttpError(400,'请求无效。');const old=toLesson(await statement(db,'SELECT * FROM lessons WHERE id=?',parsed.data.id).first());if(!old||old.deleted)throw new HttpError(404,'记录已不存在。');if(old.owner!==u.id&&u.role!=='admin')throw new HttpError(403,'只能删除自己登记的记录。');if(old.version!==parsed.data.version)throw new HttpError(409,'记录已更新，请刷新后重试。');await mutate(db,statement(db,'UPDATE lessons SET deleted=1,version=version+1,updated_at=? WHERE id=? AND version=? AND deleted=0',new Date().toISOString(),old.id,parsed.data.version),audit(db,old.id,u,'删除',old));}
async function exportFile(db:D1Database,q:URLSearchParams){
 const history=await records(db);let rows=history;const ids=q.get('ids')?.split(',');
 rows=rows.filter(r=>(!ids||ids.includes(r.id))&&(!q.get('from')||r.date>=q.get('from')!)&&(!q.get('to')||r.date<=q.get('to')!)&&(!q.get('teacher')||r.teacher===q.get('teacher'))&&(!q.get('className')||r.className===q.get('className'))&&(!q.get('grade')||(r.grade||inferGrade(r.className))===q.get('grade'))&&(!q.get('q')||[r.topic,r.className,r.teacher,r.materials].join(' ').toLowerCase().includes(q.get('q')!.toLowerCase()))).sort((a,b)=>a.date.localeCompare(b.date)||a.period.localeCompare(b.period));
 if(!rows.length)throw new HttpError(400,'所选范围没有记录，请先登记或调整筛选条件。');
 const type=q.get('type')||'bundle';if(!['bundle','summary','detail','notice'].includes(type))throw new HttpError(400,'导出格式无效。');
 const noticeIds=type==='notice'||type==='bundle'?equipmentNoticeIds(history):new Set<string>();
 const noticeRows=rows.filter(row=>noticeIds.has(row.id));
 if(type==='notice'&&!noticeRows.length)throw new HttpError(400,'所选范围没有首次借用器材的登记。请核对器材来源，或将首次借用的课程纳入导出范围。');
 if((type==='notice'?noticeRows:rows).length>500)throw new HttpError(400,'单次最多导出500条，请缩小日期范围。');
 const school=(await config(db)).school;const data=type==='summary'?summaryExcel(rows,school):type==='detail'?detailExcel(rows,school):type==='notice'?noticeExport(noticeRows,school):allExport(rows,school,noticeRows);
 const name=type==='summary'?'实验室使用登记表.xlsx':type==='detail'?'实验记录单.xlsx':type==='notice'?'实验通知单.docx':'实验登记材料.zip';
 const mime=type==='notice'?'application/vnd.openxmlformats-officedocument.wordprocessingml.document':type==='bundle'?'application/zip':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
 return new Response(new Uint8Array(data),{headers:{'Content-Type':mime,'Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(name)}`}});
}
async function handle(req:Request,env:Env){
 const url=new URL(req.url),path=url.pathname,method=req.method,db=env.DB;
 if(!['GET','HEAD','POST','DELETE'].includes(method))throw new HttpError(405,'不支持的请求方式。');
 if(path==='/healthz'){await db.prepare('SELECT 1').first();return json({ok:true});}
 if(['/app.js','/app.css','/account.css','/favicon.svg'].includes(path)&&['GET','HEAD'].includes(method))return env.ASSETS.fetch(req);
 if(path==='/signin-with-chatgpt')return redirect('/login');if(path==='/signout-with-chatgpt')return redirect('/logout');
 const u=await currentUser(db,req);const pages=renderPages(await config(db));
 if(path==='/login'&&method==='GET'){if(u)return redirect(u.must_change?'/account':'/');return html(pages.loginPage());}
 if(path==='/login'&&method==='POST'){
  if(!sameOrigin(req))throw new HttpError(403,'请从本网站登录。');if(!await loginAllowed(db,req))return html(pages.loginPage('尝试次数过多，请15分钟后再试。'),429);
  const data=await form(req);const user=await statement(db,'SELECT * FROM users WHERE username=? AND active=1',(data.username||'').trim()).first<User>();
  if(!data.password||data.password.length>128||!await validPassword(user,data.password))return html(pages.loginPage('账号或密码不正确。'),401);
  return redirect(user!.must_change?'/account':'/',await createSession(db,req,user!));
 }
 if(path==='/account'){
  if(!u)return redirect('/login');if(method==='GET')return html(pages.accountPage(u,url.searchParams.get('saved')?'密码已更新。':''));
  if(method==='POST'){
   const data=await form(req);if(!csrfValid(req,u,data.csrf))throw new HttpError(403,'页面已过期，请刷新后重试。');
   if(!data.current_password||data.current_password.length>128||!await validPassword(u,data.current_password))return html(pages.accountPage(u,'当前密码不正确。'),400);
   if(!passwordOk(data.new_password)||data.new_password!==data.confirm_password||data.new_password===data.current_password)return html(pages.accountPage(u,'新密码须至少10个字符、两次输入一致，并与当前密码不同。'),400);
   const changed=await statement(db,'UPDATE users SET password=?,must_change=0 WHERE id=? AND password=?',await hashPassword(data.new_password),u.id,u.password).run();if(!changed.meta.changes)throw new HttpError(409,'密码已发生变化，请重新登录。');await statement(db,'DELETE FROM sessions WHERE user_id=?',u.id).run();return redirect('/account?saved=1',await createSession(db,req,{...u,must_change:0}));
  }
 }
 if(path==='/logout'){
  if(!u)return redirect('/login');if(method==='GET')return html(pages.logoutPage(u));if(method==='POST'){const data=await form(req);if(!csrfValid(req,u,data.csrf))throw new HttpError(403,'页面已过期，请刷新后重试。');await statement(db,'DELETE FROM sessions WHERE token=?',tokenHash(cookieToken(req))).run();return redirect('/login',sessionCookie(req,'',0));}
 }
 if(path==='/users'){
  const admin=requireUser(u);requireAdmin(admin);const users=(await db.prepare('SELECT id,username,name,role,active,must_change FROM users ORDER BY role,username').all()).results;const p=renderPages(await config(db),users);
  if(method==='GET')return html(p.usersPage(admin,url.searchParams.get('saved')?'账号设置已保存。':''));
  if(method==='POST'){
   const data=await form(req);if(!csrfValid(req,admin,data.csrf))throw new HttpError(403,'页面已过期，请刷新后重试。');
   if(data.action==='create'){
    if(!/^[a-zA-Z0-9_.-]{3,32}$/.test(data.username||'')||!data.name?.trim()||data.name.trim().length>40||!passwordOk(data.password))return html(p.usersPage(admin,'请填写有效账号、教师姓名和至少10个字符的临时密码。'),400);
    if(await statement(db,'SELECT id FROM users WHERE username=?',data.username).first())return html(p.usersPage(admin,'该登录账号已存在。'),400);
    try{await statement(db,'INSERT INTO users(id,username,name,password,role) VALUES(?,?,?,?,?)',randomUUID(),data.username,data.name.trim(),await hashPassword(data.password),'teacher').run();}catch(e){if(String(e).includes('UNIQUE'))throw new HttpError(409,'该登录账号已存在。');throw e;}
   }else{
    const target=await statement(db,'SELECT * FROM users WHERE id=?',data.id||'').first<User>();if(!target||target.id===admin.id||target.role==='admin')throw new HttpError(400,'不能通过此处修改管理员账号。');
    let change:D1PreparedStatement;
    if(data.action==='reset'){if(!passwordOk(data.password))return html(p.usersPage(admin,'临时密码至少10个字符。'),400);change=statement(db,'UPDATE users SET password=?,must_change=1 WHERE id=?',await hashPassword(data.password),target.id);}
    else if(['enable','disable'].includes(data.action))change=statement(db,'UPDATE users SET active=? WHERE id=?',data.action==='enable'?1:0,target.id);else throw new HttpError(400,'操作无效。');
    await db.batch([change,statement(db,'DELETE FROM sessions WHERE user_id=?',target.id)]);
   }return redirect('/users?saved=1');
  }
 }
 if(path.startsWith('/api/')){
  const user=requireUser(u);if(['POST','DELETE'].includes(method)&&!sameOrigin(req))throw new HttpError(403,'没有操作权限。');
  if(path==='/api/lab'&&method==='GET')return json({records:await records(db),config:await config(db),equipmentLoans:true,user:{id:user.id,name:user.name,isAdmin:user.role==='admin'}});
  if(path==='/api/records'&&method==='POST')return json({record:await saveRecord(db,user,await input(req))});
  if(path==='/api/records'&&method==='DELETE'){await deleteRecord(db,user,await input(req));return json({ok:true});}
  if(path==='/api/settings'&&method==='POST'){requireAdmin(user);const parsed=settingsInput.safeParse(await input(req));if(!parsed.success)throw new HttpError(400,'请填写学校名称、五位不重名的教师和至少一间实验室。');await statement(db,'INSERT OR REPLACE INTO settings VALUES(?,?)','config',JSON.stringify(parsed.data)).run();return json({ok:true});}
  if(path==='/api/export'&&method==='GET')return exportFile(db,url.searchParams);
  throw new HttpError(404,'接口不存在。');
 }
 if((path==='/'||path==='/index.html')&&['GET','HEAD'].includes(method)){if(!u)return redirect('/login');if(u.must_change)return redirect('/account');return env.ASSETS.fetch(new Request(new URL('/',req.url),req));}
 throw new HttpError(404,'页面不存在。');
}
export default {async fetch(req:Request,env:Env){let response:Response;try{response=await handle(req,env);}catch(error){const e=error as Error&{status?:number};const status=e.status||500;const text=status===500?'操作未完成，请稍后重试。':e.message;if(status===500)console.error('Request failed',e.name);response=new URL(req.url).pathname.startsWith('/api/')?json({error:text},status):html(renderPages({school:'马路镇中心校本部',teachers:[],rooms:[]}).errorPage(text),status);}
 const result=new Response(response.body,response);result.headers.set('Cache-Control','no-store');result.headers.set('X-Content-Type-Options','nosniff');result.headers.set('Referrer-Policy','same-origin');result.headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");return result;}};
