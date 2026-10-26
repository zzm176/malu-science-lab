import { lessons,audit } from '@/db/schema';
import { and,eq,ne,or } from 'drizzle-orm';
import { context,getSettings,apiError } from '@/lib/server-lab';
import { lessonFields,today } from '@/lib/lab';
import { validSelection } from '@/lib/curriculum';
import { conflictMessage } from '@/lib/conflicts';
import { z } from 'zod';
const input=lessonFields.extend({id:z.string().optional(),version:z.number().int().positive().optional()});
export async function POST(req:Request){try{
 const {user,db,isAdmin}=await context(req);const parsed=input.safeParse(await req.json());
 if(!parsed.success){
  const fields:Record<string,string>={observations:'实验现象与数据记录',feedback:'实验效果与学习反馈',experimentType:'实验类型'};
  const requiredIssues=parsed.error.issues.filter(issue=>fields[String(issue.path[0])]);
  return Response.json({error:requiredIssues.length?requiredIssues.map(issue=>issue.code==='too_big'?`${fields[String(issue.path[0])]}不能超过2400字。`:`请填写${fields[String(issue.path[0])]}。`).join(''):'请完整填写日期、教师、节次、班级和课题，并检查文字长度。'},{status:400});
 }
 const {id:existingId,version,...data}=parsed.data;
 if(data.date>today())return Response.json({error:'请在实际完成上课后登记，上课日期不能晚于今天。'},{status:400});
 const config=await getSettings(db);
 if(!config.teachers.includes(data.teacher)||(data.room!=='教室'&&!config.rooms.includes(data.room)))return Response.json({error:'教师或实验室已变更，请刷新后重新选择。'},{status:400});
 const id=existingId||crypto.randomUUID();const old=existingId?await db.select().from(lessons).where(eq(lessons.id,id)).get():null;
 if(existingId&&(!old||old.deleted))return Response.json({error:'记录已不存在，请刷新。'},{status:404});
 if(old&&old.owner!==user.userId&&!isAdmin)return Response.json({error:'只能修改自己登记的记录。'},{status:403});
 if(old&&old.version!==version)return Response.json({error:'记录已被其他人修改。请刷新后重新编辑，避免覆盖。'},{status:409});
 const unchangedLegacy=old&&!old.grade&&data.grade===''&&data.className===old.className&&data.topic===old.topic;
 if(!unchangedLegacy&&!validSelection(data.grade,data.className,data.topic))return Response.json({error:'请选择对应年级的班级和课本课题；更换年级后，请重新选择班级和课题。'},{status:400});
 const conflict=await db.select().from(lessons).where(and(eq(lessons.deleted,false),eq(lessons.date,data.date),eq(lessons.period,data.period),ne(lessons.id,id),or(data.room==='教室'?undefined:and(ne(lessons.room,'教室'),eq(lessons.room,data.room)),eq(lessons.teacher,data.teacher),eq(lessons.className,data.className)))).get();
 if(conflict)return Response.json({error:conflictMessage(data,conflict)},{status:409});
 const now=new Date().toISOString();const record={...data,id,owner:old?.owner||user.userId,version:(old?.version||0)+1,deleted:false,createdAt:old?.createdAt||now,updatedAt:now};
 try{if(old){const result=await db.update(lessons).set(record).where(and(eq(lessons.id,id),eq(lessons.version,version!))).returning({id:lessons.id});if(!result.length)return Response.json({error:'记录刚刚被修改，请刷新后重试。'},{status:409});}else await db.insert(lessons).values(record);}
 catch(e){if(String(e).includes('UNIQUE'))return Response.json({error:'该时段已有登记，请刷新后核对。'},{status:409});throw e;}
 await db.insert(audit).values({id:crypto.randomUUID(),lessonId:id,actor:user.userId,action:old?'修改':'新建',time:now,snapshot:JSON.stringify(old||record)});
 return Response.json({record});
}catch(e){return apiError(e);}}
export async function DELETE(req:Request){try{
 const {user,db,isAdmin}=await context(req);const data=z.object({id:z.string(),version:z.number().int().positive()}).safeParse(await req.json());
 if(!data.success)return Response.json({error:'请求无效。'},{status:400});
 const old=await db.select().from(lessons).where(eq(lessons.id,data.data.id)).get();
 if(!old||old.deleted)return Response.json({error:'记录已不存在。'},{status:404});
 if(old.owner!==user.userId&&!isAdmin)return Response.json({error:'只能删除自己登记的记录。'},{status:403});
 const result=await db.update(lessons).set({deleted:true,version:old.version+1,updatedAt:new Date().toISOString()}).where(and(eq(lessons.id,old.id),eq(lessons.version,data.data.version))).returning({id:lessons.id});
 if(!result.length)return Response.json({error:'记录已更新，请刷新后重试。'},{status:409});
 await db.insert(audit).values({id:crypto.randomUUID(),lessonId:old.id,actor:user.userId,action:'删除',time:new Date().toISOString(),snapshot:JSON.stringify(old)});return Response.json({ok:true});
}catch(e){return apiError(e);}}
