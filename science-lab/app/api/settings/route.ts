import { settings } from '@/db/schema';
import { context,apiError } from '@/lib/server-lab';
import { z } from 'zod';
export async function POST(req:Request){try{
 const {db,isAdmin}=await context(req);if(!isAdmin)return Response.json({error:'仅管理员可以修改基础设置。'},{status:403});
 const parsed=z.object({school:z.string().trim().min(1).max(60),teachers:z.array(z.string().trim().min(1).max(40)).length(5).refine(a=>new Set(a).size===5),rooms:z.array(z.string().trim().min(1).max(60)).min(1).max(10).refine(a=>new Set(a).size===a.length)}).safeParse(await req.json());
 if(!parsed.success)return Response.json({error:'请填写学校名称、五位不重名的教师和至少一间实验室。'},{status:400});
 await db.insert(settings).values({key:'config',value:JSON.stringify(parsed.data)}).onConflictDoUpdate({target:settings.key,set:{value:JSON.stringify(parsed.data)}});return Response.json({ok:true});
}catch(e){return apiError(e);}}
