import { DatabaseSync,backup } from 'node:sqlite';
import { mkdirSync,readFileSync,existsSync,writeFileSync,chmodSync,readdirSync,unlinkSync,renameSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomBytes,randomUUID,scryptSync } from 'node:crypto';
import { defaults } from '../../science-lab/lib/lab';
export const dataDir=resolve(process.env.DATA_DIR||'.data');
mkdirSync(dataDir,{recursive:true,mode:0o700});
export const db=new DatabaseSync(resolve(dataDir,'lab.sqlite'));
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,username TEXT NOT NULL UNIQUE,name TEXT NOT NULL,password TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('admin','teacher')),must_change INTEGER NOT NULL DEFAULT 1,active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,csrf TEXT NOT NULL,expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS lessons(id TEXT PRIMARY KEY,owner TEXT NOT NULL,teacher TEXT NOT NULL,date TEXT NOT NULL,period TEXT NOT NULL,class_name TEXT NOT NULL,grade TEXT NOT NULL DEFAULT '',room TEXT NOT NULL,topic TEXT NOT NULL,materials TEXT NOT NULL,knowledge TEXT NOT NULL,observations TEXT NOT NULL,conclusion TEXT NOT NULL,feedback TEXT NOT NULL,returned TEXT NOT NULL,damage TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1,deleted INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);

CREATE UNIQUE INDEX IF NOT EXISTS teacher_slot ON lessons(date,period,teacher) WHERE deleted=0;
CREATE UNIQUE INDEX IF NOT EXISTS class_slot ON lessons(date,period,class_name) WHERE deleted=0;
CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY,lesson_id TEXT NOT NULL,actor TEXT NOT NULL,action TEXT NOT NULL,time TEXT NOT NULL,snapshot TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS legacy_plans(id TEXT PRIMARY KEY,payload TEXT NOT NULL);
`);
transaction(()=>{
 if(!(db.prepare('PRAGMA table_info(lessons)').all() as any[]).some(c=>c.name==='experiment_type'))db.exec("ALTER TABLE lessons ADD COLUMN experiment_type TEXT NOT NULL DEFAULT '' CHECK(experiment_type IN ('','演示实验','小组实验'))");
 db.exec("DROP INDEX IF EXISTS room_slot; CREATE UNIQUE INDEX room_slot ON lessons(date,period,room) WHERE deleted=0 AND room<>'教室'");
});
chmodSync(resolve(dataDir,'lab.sqlite'),0o600);
export function hashPassword(password:string){const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(password,salt,64).toString('hex');}
const existing=db.prepare('SELECT id FROM users LIMIT 1').get();
if(!existing){
 const password=randomBytes(18).toString('base64url');
 db.prepare('INSERT INTO users(id,username,name,password,role,must_change) VALUES(?,?,?,?,?,1)').run(randomUUID(),'admin','管理员',hashPassword(password),'admin');
 writeFileSync(resolve(dataDir,'首次登录信息.txt'),`实验室使用登记\n管理账号：admin\n临时密码：${password}\n首次登录必须修改密码。修改成功后此文件会自动删除。\n`,{mode:0o600});
}
export function config(){const row=db.prepare("SELECT value FROM settings WHERE key='config'").get() as any;const c=row?JSON.parse(row.value):structuredClone(defaults);if(c.school==='马路镇完小')c.school=defaults.school;return c;}
export function records(){return (db.prepare('SELECT * FROM lessons WHERE deleted=0 ORDER BY date DESC,period DESC').all() as any[]).map(toLesson);}
export function toLesson(row:any){if(!row)return null;const {class_name,created_at,updated_at,experiment_type,...rest}=row;return {...rest,experimentType:experiment_type||'',className:class_name,createdAt:created_at,updatedAt:updated_at,deleted:!!row.deleted};}
export function transaction<T>(run:()=>T):T{db.exec('BEGIN IMMEDIATE');try{const value=run();db.exec('COMMIT');return value;}catch(e){db.exec('ROLLBACK');throw e;}}
const migrationFile=process.env.MIGRATION_FILE||resolve(dataDir,'cloud-migration.json');
if(existsSync(migrationFile)&&!db.prepare("SELECT key FROM settings WHERE key='cloud_import'").get()){
 const imported=JSON.parse(readFileSync(migrationFile,'utf8'));
 const t=imported.tables;
 if(!t||!['settings','lessons','audit','plans'].every(k=>Array.isArray(t[k])))throw Error('Invalid migration data');
 const admin=(db.prepare("SELECT id FROM users WHERE role='admin' LIMIT 1").get() as any).id;
 const oldAdmin=t.settings.find((r:any)=>r.key==='admin')?.value;
 const owner=(id:string)=>id===oldAdmin?admin:id;
 transaction(()=>{
  const setting=t.settings.find((r:any)=>r.key==='config');
  if(setting){const c=JSON.parse(setting.value);if(c.school==='马路镇完小')c.school=defaults.school;db.prepare('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)').run('config',JSON.stringify(c));}
  for(const r of t.lessons){db.prepare('INSERT INTO lessons(id,owner,teacher,date,period,class_name,grade,room,topic,materials,knowledge,observations,conclusion,feedback,returned,damage,version,deleted,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(r.id,owner(r.owner),r.teacher,r.date,r.period,r.class_name,r.grade||'',r.room,r.topic,r.materials,r.knowledge,r.observations,r.conclusion,r.feedback,r.returned,r.damage,r.version,r.deleted?1:0,r.created_at,r.updated_at);}
  for(const r of t.audit)db.prepare('INSERT INTO audit VALUES(?,?,?,?,?,?)').run(r.id,r.lesson_id,owner(r.actor),r.action,r.time,r.snapshot);
  for(const r of t.plans)db.prepare('INSERT INTO legacy_plans VALUES(?,?)').run(r.id,JSON.stringify(r));
  db.prepare('INSERT INTO settings VALUES(?,?)').run('cloud_import',JSON.stringify({time:new Date().toISOString(),lessons:t.lessons.length,audit:t.audit.length,plans:t.plans.length}));
 });
 console.log(`Imported ${t.lessons.length} cloud records.`);
}
export async function makeBackup(){
 const dir=resolve(dataDir,'backups');mkdirSync(dir,{recursive:true,mode:0o700});
 const name='lab-'+new Date().toISOString().replace(/[:.]/g,'-')+'.sqlite';
 const temporary=resolve(dir,name+'.tmp');
 try{await backup(db,temporary);chmodSync(temporary,0o600);renameSync(temporary,resolve(dir,name));}
 finally{if(existsSync(temporary))unlinkSync(temporary);}
 const old=readdirSync(dir).filter(n=>/^lab-.*\.sqlite$/.test(n)).sort().slice(0,-14);
 for(const file of old)unlinkSync(resolve(dir,file));
 return name;
}
