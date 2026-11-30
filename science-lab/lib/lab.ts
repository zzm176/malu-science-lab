import { z } from 'zod';
export const periods=['第1节','第2节','第3节','第4节','第5节','第6节','第7节','第8节'];
export const experimentTypes=['演示实验','小组实验'] as const;
export const equipmentSources=['仪器室','自己准备'] as const;
export const equipmentReturnStatuses=['已全部归还','暂未归还','部分未归还'] as const;
export const defaults={school:'马路镇中心校本部',teachers:['教师1','教师2','教师3','教师4','教师5'],rooms:['科学实验室']};
export const lessonFields=z.object({
  grade:z.enum(['三年级','四年级','五年级','六年级','']).default(''),
  teacher:z.string().trim().min(1).max(40),
  date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>{const d=new Date(v+'T00:00:00Z');return !isNaN(+d)&&d.toISOString().slice(0,10)===v;},'日期无效'),
  period:z.enum(['第1节','第2节','第3节','第4节','第5节','第6节','第7节','第8节']),
  className:z.string().trim().min(1).max(30),room:z.string().trim().min(1).max(60),topic:z.string().trim().min(1).max(120),
  experimentType:z.enum(['演示实验','小组实验','']).default('').refine((v):boolean=>v!=='','请选择实验类型。'),
  materials:z.string().trim().min(1,'请填写使用仪器及器材。').max(1800),knowledge:z.string().trim().min(1,'请填写实验核心知识点。').max(1800),observations:z.string().trim().min(1,'请填写实验现象与数据记录。').max(2400),
  conclusion:z.string().trim().min(1,'请填写实验结论。').max(1800),feedback:z.string().trim().min(1,'请填写实验效果与学习反馈。').max(2400),
  equipmentSource:z.enum([...equipmentSources,'']).optional(),
  returned:z.enum([...equipmentReturnStatuses,'无需归还']),damage:z.string().trim().min(1).max(800),
});
export type LessonFields=z.infer<typeof lessonFields>;
export type Lesson=LessonFields&{id:string;owner:string;version:number;createdAt:string;updatedAt:string;deleted:boolean};
export type Settings=typeof defaults;
export const isComplete=(r:LessonFields)=>[r.materials,r.knowledge,r.observations,r.conclusion,r.feedback].every(v=>v.trim());
export function today(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
