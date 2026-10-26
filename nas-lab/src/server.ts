import { createServer,type IncomingMessage,type ServerResponse } from 'node:http';
import { readFileSync,existsSync,unlinkSync } from 'node:fs';
import { resolve,dirname,extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { z } from '../../science-lab/node_modules/zod';
import { lessonFields,today } from '../../science-lab/lib/lab';
import { validSelection,inferGrade } from '../../science-lab/lib/curriculum';
import { conflictMessage } from '../../science-lab/lib/conflicts';
import { summaryExcel,detailExcel,exportBundle } from '../../science-lab/lib/excel';
import { db,dataDir,config,records,toLesson,transaction,hashPassword,makeBackup } from './db';
import { currentUser,createSession,logout,validPassword,sameOrigin,csrfValid,loginAllowed,type User } from './auth';
import { loginPage,accountPage,usersPage,logoutPage,errorPage } from './pages';

const staticDir=resolve(dirname(fileURLToPath(import.meta.url)),'public');
class HttpError extends Error{constructor(public status:number,message:string){super(message);}}
function json(res:ServerResponse,data:unknown,status=200){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));}
function html(res:ServerResponse,value:string,status=200){res.writeHead(status,{'Content-Type':'text/html; charset=utf-8'});res.end(value);}
function redirect(res:ServerResponse,path:string){res.writeHead(303,{Location:path});res.end();}
async function body(req:IncomingMessage){let size=0;const parts:Buffer[]=[];for await(const part of req){size+=part.length;if(size>65536)throw new HttpError(413,'提交内容过长。');parts.push(part);}return Buffer.concat(parts).toString('utf8');}
async function form(req:IncomingMessage){return Object.fromEntries(new URLSearchParams(await body(req)));}
async function input(req:IncomingMessage){if(!req.headers['content-type']?.startsWith('application/json'))throw new HttpError(415,'请使用登记页面提交。');try{return JSON.parse(await body(req));}catch(e){if(e instanceof HttpError)throw e;throw new HttpError(400,'提交格式有误。');}}
function requireUser(req:IncomingMessage){const u=currentUser(req);if(!u)throw new HttpError(401,'请先登录后再操作。');if(u.must_change)throw new HttpError(403,'请先设置新密码。');return u;}
function requireAdmin(u:User){if(u.role!=='admin')throw new HttpError(403,'仅管理员可以操作。');}
const passwordOk=(v:unknown):v is string=>typeof v==='string'&&v.length>=10&&v.length<=128;
const recordInput=lessonFields.extend({id:z.string().uuid().optional(),version:z.number().int().positive().optional()});
const settingsInput=z.object({school:z.string().trim().min(1).max(60),teachers:z.array(z.string().trim().min(1).max(40)).length(5).refine(a=>new Set(a).size===5),rooms:z.array(z.string().trim().min(1).max(60)).min(1).max(10).refine(a=>new Set(a).size===a.length)});
function audit(id:string,u:User,action:string,snapshot:any){db.prepare('INSERT INTO audit VALUES(?,?,?,?,?,?)').run(randomUUID(),id,u.id,action,new Date().toISOString(),JSON.stringify(snapshot));}
function saveRecord(u:User,raw:unknown){
 const parsed=recordInput.safeParse(raw);
 if(!parsed.success){const fields:Record<string,string>={observations:'实验现象与数据记录',feedback:'实验效果与学习反馈',experimentType:'实验类型'};const issues=parsed.error.issues.filter(i=>fields[String(i.path[0])]);throw new HttpError(400,issues.length?issues.map(i=>i.code==='too_big'?`${fields[String(i.path[0])]}不能超过2400字。`:`请填写${fields[String(i.path[0])]}。`).join(''):'请完整填写日期、教师、节次、班级和课题，并检查文字长度。');}
 const {id:existingId,version,...data}=parsed.data;
 if(data.date>today())throw new HttpError(400,'请在实际完成上课后登记，上课日期不能晚于今天。');
 const c=config();if(!c.teachers.includes(data.teacher)||(data.room!=='教室'&&!c.rooms.includes(data.room)))throw new HttpError(400,'教师或实验室已变更，请刷新后重新选择。');
 return transaction(()=>{
  const id=existingId||randomUUID();const old=existingId?toLesson(db.prepare('SELECT * FROM lessons WHERE id=?').get(id)):null;
  if(existingId&&(!old||old.deleted))throw new HttpError(404,'记录已不存在，请刷新。');
  if(old&&old.owner!==u.id&&u.role!=='admin')throw new HttpError(403,'只能修改自己登记的记录。');
  if(old&&old.version!==version)throw new HttpError(409,'记录已被其他人修改。请刷新后重新编辑，避免覆盖。');
  const legacy=old&&!old.grade&&!data.grade&&old.className===data.className&&old.topic===data.topic;
  if(!legacy&&!validSelection(data.grade,data.className,data.topic))throw new HttpError(400,'请选择对应年级的班级和课本课题。');
  const conflict=toLesson(db.prepare('SELECT * FROM lessons WHERE deleted=0 AND date=? AND period=? AND id<>? AND ((room=? AND room<>?) OR teacher=? OR class_name=?) LIMIT 1').get(data.date,data.period,id,data.room,'教室',data.teacher,data.className));
  if(conflict)throw new HttpError(409,conflictMessage(data,conflict));
  const now=new Date().toISOString();const record={...data,id,owner:old?.owner||u.id,version:(old?.version||0)+1,deleted:false,createdAt:old?.createdAt||now,updatedAt:now};
  if(old){db.prepare('UPDATE lessons SET teacher=?,date=?,period=?,class_name=?,grade=?,room=?,topic=?,materials=?,knowledge=?,observations=?,conclusion=?,feedback=?,returned=?,damage=?,experiment_type=?,version=?,updated_at=? WHERE id=? AND version=?').run(data.teacher,data.date,data.period,data.className,data.grade,data.room,data.topic,data.materials,data.knowledge,data.observations,data.conclusion,data.feedback,data.returned,data.damage,data.experimentType,record.version,now,id,version!);}
  else db.prepare('INSERT INTO lessons(id,owner,teacher,date,period,class_name,grade,room,topic,materials,knowledge,observations,conclusion,feedback,returned,damage,version,deleted,created_at,updated_at,experiment_type) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id,u.id,data.teacher,data.date,data.period,data.className,data.grade,data.room,data.topic,data.materials,data.knowledge,data.observations,data.conclusion,data.feedback,data.returned,data.damage,1,0,now,now,data.experimentType);
  audit(id,u,old?'修改':'新建',old||record);return record;
 });
}
function deleteRecord(u:User,raw:unknown){const parsed=z.object({id:z.string().uuid(),version:z.number().int().positive()}).safeParse(raw);if(!parsed.success)throw new HttpError(400,'请求无效。');transaction(()=>{const old=toLesson(db.prepare('SELECT * FROM lessons WHERE id=?').get(parsed.data.id));if(!old||old.deleted)throw new HttpError(404,'记录已不存在。');if(old.owner!==u.id&&u.role!=='admin')throw new HttpError(403,'只能删除自己登记的记录。');if(old.version!==parsed.data.version)throw new HttpError(409,'记录已更新，请刷新后重试。');db.prepare('UPDATE lessons SET deleted=1,version=version+1,updated_at=? WHERE id=?').run(new Date().toISOString(),old.id);audit(old.id,u,'删除',old);});}
function exportFile(res:ServerResponse,q:URLSearchParams){
 let rows=records();const ids=q.get('ids')?.split(',');
 rows=rows.filter((r:any)=>(!ids||ids.includes(r.id))&&(!q.get('from')||r.date>=q.get('from')!)&&(!q.get('to')||r.date<=q.get('to')!)&&(!q.get('teacher')||r.teacher===q.get('teacher'))&&(!q.get('className')||r.className===q.get('className'))&&(!q.get('grade')||(r.grade||inferGrade(r.className))===q.get('grade'))&&(!q.get('q')||[r.topic,r.className,r.teacher,r.materials].join(' ').toLowerCase().includes(q.get('q')!.toLowerCase()))).sort((a:any,b:any)=>a.date.localeCompare(b.date)||a.period.localeCompare(b.period));
 if(!rows.length)throw new HttpError(400,'所选范围没有记录，请先登记或调整筛选条件。');if(rows.length>500)throw new HttpError(400,'单次最多导出500条，请缩小日期范围。');
 const type=q.get('type')||'bundle';if(!['bundle','summary','detail'].includes(type))throw new HttpError(400,'导出格式无效。');
 const data=type==='summary'?summaryExcel(rows,config().school):type==='detail'?detailExcel(rows,config().school):exportBundle(rows,config().school);
 const name=type==='summary'?'实验室使用登记表.xlsx':type==='detail'?'实验记录单.xlsx':'实验登记材料.zip';res.writeHead(200,{'Content-Type':type==='bundle'?'application/zip':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(name)}`});res.end(data);
}
export const server=createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
 const url=new URL(req.url||'/','http://localhost'),path=url.pathname,method=req.method||'GET';
 try{
  if(!['GET','HEAD','POST','DELETE'].includes(method))throw new HttpError(405,'不支持的请求方式。');
  if(path==='/healthz'){db.prepare('SELECT 1').get();return json(res,{ok:true});}
  if(method==='GET'&&['/app.js','/app.css','/account.css','/favicon.svg'].includes(path)){const data=readFileSync(resolve(staticDir,path.slice(1)));const types:Record<string,string>={'.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml'};res.writeHead(200,{'Content-Type':types[extname(path)]});return res.end(data);}
  if(path==='/signin-with-chatgpt')return redirect(res,'/login');
  if(path==='/signout-with-chatgpt')return redirect(res,'/logout');
  if(path==='/login'&&method==='GET'){const u=currentUser(req);if(u)return redirect(res,u.must_change?'/account':'/');return html(res,loginPage());}
  if(path==='/login'&&method==='POST'){
   if(!sameOrigin(req))throw new HttpError(403,'请从本网站登录。');if(!loginAllowed(req))return html(res,loginPage('尝试次数过多，请15分钟后再试。'),429);
   const data=await form(req);const user=db.prepare('SELECT * FROM users WHERE username=? AND active=1').get((data.username||'').trim()) as User|undefined;
   if(!data.password||data.password.length>128||!validPassword(user,data.password))return html(res,loginPage('账号或密码不正确。'),401);
   createSession(res,user!);return redirect(res,user!.must_change?'/account':'/');
  }
  if(path==='/account'){
   const u=currentUser(req);if(!u)return redirect(res,'/login');
   if(method==='GET')return html(res,accountPage(u,url.searchParams.get('saved')?'密码已更新。':''));
   if(method==='POST'){
    const data=await form(req);if(!csrfValid(req,u,data.csrf))throw new HttpError(403,'页面已过期，请刷新后重试。');
    if(!data.current_password||data.current_password.length>128||!validPassword(u,data.current_password))return html(res,accountPage(u,'当前密码不正确。'),400);
    if(!passwordOk(data.new_password)||data.new_password!==data.confirm_password||data.new_password===data.current_password)return html(res,accountPage(u,'新密码须至少10个字符、两次输入一致，并与当前密码不同。'),400);
    transaction(()=>{db.prepare('UPDATE users SET password=?,must_change=0 WHERE id=?').run(hashPassword(data.new_password),u.id);db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);});
    if(u.role==='admin'&&existsSync(resolve(dataDir,'首次登录信息.txt')))unlinkSync(resolve(dataDir,'首次登录信息.txt'));
    createSession(res,{...u,must_change:0});return redirect(res,'/account?saved=1');
   }
  }
  if(path==='/logout'){
   const u=currentUser(req);if(!u)return redirect(res,'/login');if(method==='GET')return html(res,logoutPage(u));
   if(method==='POST'){const data=await form(req);if(!csrfValid(req,u,data.csrf))throw new HttpError(403,'页面已过期，请刷新后重试。');logout(req,res);return redirect(res,'/login');}
  }
  if(path==='/users'){
   const u=requireUser(req);requireAdmin(u);if(method==='GET')return html(res,usersPage(u,url.searchParams.get('saved')?'账号设置已保存。':''));
   if(method==='POST'){
    const data=await form(req);if(!csrfValid(req,u,data.csrf))throw new HttpError(403,'页面已过期，请刷新后重试。');
    if(data.action==='create'){
     if(!/^[a-zA-Z0-9_.-]{3,32}$/.test(data.username||'')||!data.name?.trim()||data.name.trim().length>40||!passwordOk(data.password))return html(res,usersPage(u,'请填写有效账号、教师姓名和至少10个字符的临时密码。'),400);
     if(db.prepare('SELECT id FROM users WHERE username=?').get(data.username))return html(res,usersPage(u,'该登录账号已存在。'),400);
     db.prepare('INSERT INTO users(id,username,name,password,role) VALUES(?,?,?,?,?)').run(randomUUID(),data.username,data.name.trim(),hashPassword(data.password),'teacher');
    }else{
     const target=db.prepare('SELECT * FROM users WHERE id=?').get(data.id||'') as User|undefined;
     if(!target||target.id===u.id||target.role==='admin')throw new HttpError(400,'不能通过此处修改管理员账号。');
     if(data.action==='reset'){
      if(!passwordOk(data.password))return html(res,usersPage(u,'临时密码至少10个字符。'),400);
      db.prepare('UPDATE users SET password=?,must_change=1 WHERE id=?').run(hashPassword(data.password),target.id);
     }else if(['enable','disable'].includes(data.action)){db.prepare('UPDATE users SET active=? WHERE id=?').run(data.action==='enable'?1:0,target.id);}else throw new HttpError(400,'操作无效。');
     db.prepare('DELETE FROM sessions WHERE user_id=?').run(target.id);
    }
    return redirect(res,'/users?saved=1');
   }
  }
  if(path.startsWith('/api/')){
   const u=requireUser(req);if(['POST','DELETE'].includes(method)&&!sameOrigin(req))throw new HttpError(403,'没有操作权限。');
   if(path==='/api/lab'&&method==='GET')return json(res,{records:records(),config:config(),user:{id:u.id,name:u.name,isAdmin:u.role==='admin'}});
   if(path==='/api/records'&&method==='POST')return json(res,{record:saveRecord(u,await input(req))});
   if(path==='/api/records'&&method==='DELETE'){deleteRecord(u,await input(req));return json(res,{ok:true});}
   if(path==='/api/settings'&&method==='POST'){requireAdmin(u);const parsed=settingsInput.safeParse(await input(req));if(!parsed.success)throw new HttpError(400,'请填写学校名称、五位不重名的教师和至少一间实验室。');db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('config',JSON.stringify(parsed.data));return json(res,{ok:true});}
   if(path==='/api/export'&&method==='GET')return exportFile(res,url.searchParams);
   throw new HttpError(404,'接口不存在。');
  }
  if(path==='/'&&['GET','HEAD'].includes(method)){const u=currentUser(req);if(!u)return redirect(res,'/login');if(u.must_change)return redirect(res,'/account');res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(method==='HEAD'?undefined:readFileSync(resolve(staticDir,'index.html')));}
  throw new HttpError(404,'页面不存在。');
 }catch(e){const error=e as any;const status=error instanceof HttpError?error.status:500;const text=status===500?'操作未完成，请稍后重试。':error.message;if(status===500)console.error('Request failed:',error.code||error.name||'unknown');if(path.startsWith('/api/'))json(res,{error:text},status);else html(res,errorPage(text),status);}
});
server.requestTimeout=30000;server.headersTimeout=15000;
const port=Number(process.env.PORT||3000),host=process.env.HOST||'0.0.0.0';
server.listen(port,host,()=>console.log(`Science lab NAS listening on ${host}:${port}`));
let backupBusy=false,lastBackupDay='';
async function scheduledBackup(){const date=today();const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',hour:'2-digit',hourCycle:'h23'}).format(new Date()));if(backupBusy||lastBackupDay===date||hour<23)return;backupBusy=true;try{await makeBackup();lastBackupDay=date;}catch{console.error('Database backup failed');}finally{backupBusy=false;}}
makeBackup().catch(()=>console.error('Startup database backup failed'));
setInterval(scheduledBackup,60000).unref();
function stop(){server.close(()=>{db.exec('PRAGMA wal_checkpoint(TRUNCATE)');db.close();process.exit(0);});setTimeout(()=>process.exit(1),15000).unref();}
process.on('SIGTERM',stop);process.on('SIGINT',stop);
