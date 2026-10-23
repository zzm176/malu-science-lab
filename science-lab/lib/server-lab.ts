import { getChatGPTUser } from '@/app/chatgpt-auth';
import { getDb } from '@/db';
import { settings } from '@/db/schema';
import { defaults } from './lab';
import { eq } from 'drizzle-orm';
export async function context(request?:Request){
 if(request&&!['GET','HEAD'].includes(request.method)){const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)throw new Error('FORBIDDEN');}
 const user=await getChatGPTUser();if(!user)throw new Error('UNAUTHORIZED');
 const db=getDb();await db.insert(settings).values({key:'admin',value:user.userId}).onConflictDoNothing();
 const admin=await db.select().from(settings).where(eq(settings.key,'admin')).get();
 return {user,db,isAdmin:admin?.value===user.userId};
}
export async function getSettings(db:ReturnType<typeof getDb>){
 const row=await db.select().from(settings).where(eq(settings.key,'config')).get();
 const config=row?JSON.parse(row.value):defaults;
 // Keep saved teacher and room settings while adopting the renamed school.
 return config.school==='马路镇完小'?{...config,school:defaults.school}:config;
}
export function apiError(error:unknown){
 const message=error instanceof Error?error.message:'';
 if(message==='UNAUTHORIZED')return Response.json({error:'请先登录后再操作。'},{status:401});
 if(message==='FORBIDDEN')return Response.json({error:'没有操作权限。'},{status:403});
 console.error('Lab request failed:',message.slice(0,250));return Response.json({error:'操作未完成，请稍后重试。'},{status:500});
}
