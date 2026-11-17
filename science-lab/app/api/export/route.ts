import { lessons } from '@/db/schema';
import { eq,asc } from 'drizzle-orm';
import { context,getSettings,apiError } from '@/lib/server-lab';
import { summaryExcel,detailExcel } from '@/lib/excel';
import { allExport,noticeExport } from '@/lib/notice';
import { inferGrade } from '@/lib/curriculum';
export async function GET(req:Request){try{
 const {db}=await context();const q=new URL(req.url).searchParams;
 let records=await db.select().from(lessons).where(eq(lessons.deleted,false)).orderBy(asc(lessons.date),asc(lessons.period));
 const ids=q.get('ids')?.split(',');if(ids)records=records.filter(r=>ids.includes(r.id));
 if(q.get('from'))records=records.filter(r=>r.date>=q.get('from')!);if(q.get('to'))records=records.filter(r=>r.date<=q.get('to')!);
 if(q.get('teacher'))records=records.filter(r=>r.teacher===q.get('teacher'));if(q.get('className'))records=records.filter(r=>r.className===q.get('className'));
 if(q.get('grade'))records=records.filter(r=>(r.grade||inferGrade(r.className))===q.get('grade'));
 const keyword=q.get('q')?.toLowerCase();if(keyword)records=records.filter(r=>[r.topic,r.className,r.teacher,r.materials].join(' ').toLowerCase().includes(keyword));
 if(!records.length)return Response.json({error:'所选范围没有记录，请先登记或调整筛选条件。'},{status:400});
 if(records.length>500)return Response.json({error:'单次最多导出500条，请缩小日期范围。'},{status:400});
 const config=await getSettings(db),type=q.get('type')||'bundle';
 if(!['bundle','summary','detail','notice'].includes(type))return Response.json({error:'导出格式无效。'},{status:400});
 const content=type==='summary'?summaryExcel(records,config.school):type==='detail'?detailExcel(records,config.school):type==='notice'?noticeExport(records,config.school):allExport(records,config.school);
 const filename=type==='summary'?'实验室使用登记表.xlsx':type==='detail'?'实验记录单.xlsx':type==='notice'?(records.length===1?'实验通知单.docx':'实验通知单.zip'):'实验登记材料.zip';
 const mime=type==='notice'&&records.length===1?'application/vnd.openxmlformats-officedocument.wordprocessingml.document':type==='notice'||type==='bundle'?'application/zip':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
 return new Response(new Uint8Array(content),{headers:{'Content-Type':mime,'Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,'Cache-Control':'no-store'}});
}catch(e){return apiError(e);}}
