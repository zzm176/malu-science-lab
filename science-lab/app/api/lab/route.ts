import { lessons } from '@/db/schema';
import { eq,desc } from 'drizzle-orm';
import { context,getSettings,apiError } from '@/lib/server-lab';
export async function GET(){try{
 const {user,db,isAdmin}=await context();
 const [records,config]=await Promise.all([db.select().from(lessons).where(eq(lessons.deleted,false)).orderBy(desc(lessons.date),desc(lessons.period)),getSettings(db)]);
 return Response.json({records,config,user:{id:user.userId,name:user.displayName,isAdmin}},{headers:{'Cache-Control':'no-store'}});
}catch(e){return apiError(e);}}
