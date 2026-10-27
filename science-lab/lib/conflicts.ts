export type Slot={id?:string;date:string;period:string;teacher:string;className:string;room:string;topic?:string;deleted?:boolean};
export function conflictReasons(form:Slot,record:Slot):string[]{
 if(record.deleted||form.date!==record.date||form.period!==record.period)return [];
 const reasons:string[]=[];
 if(form.room&&form.room!=='教室'&&form.room===record.room)reasons.push('实验室已占用');
 if(form.teacher&&form.teacher===record.teacher)reasons.push('教师节次冲突');
 if(form.className&&form.className===record.className)reasons.push('班级节次冲突');
 return reasons;
}
export function slotConflicts<T extends Slot>(records:T[],form:Slot,period=form.period,excludeId?:string):{record:T;reasons:string[]}[]{
 if(!form.date||!form.period||!form.room||!period)return [];
 return records.filter(r=>!excludeId||r.id!==excludeId).map(record=>({record,reasons:conflictReasons({...form,period},record)})).filter(c=>c.reasons.length>0);
}
export function conflictMessage(form:Slot,record:Slot){
 return `${form.date} ${form.period}与已有登记冲突：${record.teacher} · ${record.className} · ${record.room} · ${record.topic||'实验课'}（${conflictReasons(form,record).join('、')}）。请核对日期、节次或其他上课信息。`;
}
