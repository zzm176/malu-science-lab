import { randomBytes,createHash,scryptSync,timingSafeEqual } from 'node:crypto';
import type { IncomingMessage,ServerResponse } from 'node:http';
import { db } from './db';
export type User={id:string;username:string;name:string;password:string;role:'admin'|'teacher';must_change:number;active:number;csrf?:string};
const tokenHash=(token:string)=>createHash('sha256').update(token).digest('hex');
export function setCookie(res:ServerResponse,token:string,maxAge=43200){
 const mode=process.env.COOKIE_SECURE||'auto';
 const secure=mode==='true'||(mode==='auto'&&(res.req.headers.origin?.startsWith('https://')||res.req.headers['x-forwarded-proto']==='https'));
 res.setHeader('Set-Cookie',`lab_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure?'; Secure':''}`);
}
function cookie(req:IncomingMessage){return req.headers.cookie?.match(/(?:^|;\s*)lab_session=([a-zA-Z0-9_-]+)/)?.[1]||'';}
export function currentUser(req:IncomingMessage):User|null{const value=cookie(req);if(!value)return null;return db.prepare('SELECT users.*,sessions.csrf FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.token=? AND sessions.expires>? AND users.active=1').get(tokenHash(value),Date.now()) as User||null;}
export function createSession(res:ServerResponse,user:User){const token=randomBytes(32).toString('base64url');db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(tokenHash(token),user.id,randomBytes(24).toString('base64url'),Date.now()+12*60*60*1000);setCookie(res,token);}
export function logout(req:IncomingMessage,res:ServerResponse){db.prepare('DELETE FROM sessions WHERE token=?').run(tokenHash(cookie(req)));setCookie(res,'',0);}
export function validPassword(user:User|undefined,password:string){const [salt,hash]=(user?.password||'00000000000000000000000000000000:'+('0'.repeat(128))).split(':');const value=scryptSync(password,salt,64);const expected=Buffer.from(hash,'hex');return !!user&&expected.length===value.length&&timingSafeEqual(expected,value);}
export function sameOrigin(req:IncomingMessage){const origin=req.headers.origin;if(!origin)return false;try{return new URL(origin).host===req.headers.host;}catch{return false;}}
export function csrfValid(req:IncomingMessage,user:User,value:unknown){return sameOrigin(req)&&typeof value==='string'&&value===user.csrf;}
const attempts=new Map<string,{count:number;until:number}>();
export function loginAllowed(req:IncomingMessage){const key=req.socket.remoteAddress||'local';const item=attempts.get(key);if(!item||item.until<Date.now()){attempts.set(key,{count:1,until:Date.now()+15*60*1000});if(attempts.size>1000)for(const [k,v] of attempts)if(v.until<Date.now())attempts.delete(k);return true;}item.count++;return item.count<=20;}
