import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import ts from 'typescript';
const root=path.resolve(import.meta.dirname,'..'),out=path.resolve(root,'outputs/teaching-check');await fs.mkdir(out,{recursive:true});
for(const name of ['curriculum','teaching-content','conflicts']){
 const source=await fs.readFile(path.join(root,'lib',name+'.ts'),'utf8');
 await fs.writeFile(path.join(out,name+'.mjs'),ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText);
}
const {curriculum,grades}=await import(path.join(out,'curriculum.mjs'));
const {teachingContent,getTeachingContent,selectTopic,fillMissingTeaching}=await import(path.join(out,'teaching-content.mjs'));
const {slotConflicts,conflictReasons,conflictMessage}=await import(path.join(out,'conflicts.mjs'));
let count=0;
for(const grade of grades){
 const topics=curriculum[grade].flatMap(u=>u.topics);
 assert.deepEqual(Object.keys(teachingContent[grade]).sort(),topics.toSorted());
 for(const topic of topics){const content=getTeachingContent(grade,topic);assert.ok(content.knowledge.length>10);assert.ok(content.conclusion.length>10);count++;}
}
assert.equal(count,118);assert.equal(getTeachingContent('四年级','研究放大镜'),null);
assert.deepEqual(getTeachingContent('六年级','研究放大镜'),getTeachingContent('五年级','研究放大镜'));
assert.deepEqual(getTeachingContent('六年级','社会发展与工具和技术'),getTeachingContent('五年级','社会发展与工具和技术'));
assert.match(getTeachingContent('三年级','水珠从哪里来').conclusion,/水蒸气/);
let form={grade:'四年级',topic:'',knowledge:'',conclusion:'',observations:'实际现象，不自动改写'};
form=selectTopic(form,'空气能占据空间吗');assert.match(form.knowledge,/空气占据空间/);assert.match(form.conclusion,/空气能占据/);
const manual={...form,knowledge:'教师修改的知识点',conclusion:'教师修改的结论'};
assert.deepEqual(selectTopic(manual,manual.topic),manual);
assert.deepEqual(fillMissingTeaching(manual),manual);
assert.equal(fillMissingTeaching({...form,knowledge:'',conclusion:'手动结论'}).conclusion,'手动结论');
assert.ok(fillMissingTeaching({...form,knowledge:''}).knowledge);
const switched=selectTopic(manual,'声音的高低');assert.match(switched.knowledge,/振动快慢/);assert.equal(switched.observations,form.observations);
const sixthGrade=selectTopic({grade:'六年级',topic:'',knowledge:'',conclusion:'',observations:''},'研究放大镜');assert.match(sixthGrade.knowledge,/中间厚/);assert.match(sixthGrade.conclusion,/观察能力/);
const current={date:'2026-10-22',period:'第2节',teacher:'甲老师',className:'121班',room:'实验室一',topic:'空气能占据空间吗'};
const record={...current,id:'existing',deleted:false};
assert.deepEqual(conflictReasons(current,record),['实验室已占用','教师节次冲突','班级节次冲突']);
assert.deepEqual(slotConflicts([record],{...current,room:''}),[],'do not warn before a location is chosen, even when teacher/class match');
assert.deepEqual(slotConflicts([record],{...current,date:''}),[],'wait for a complete date');
assert.deepEqual(slotConflicts([record],{...current,period:''},'第2节'),[],'wait for the selected period before annotating period choices');
const independent={...current,teacher:'乙老师',className:'122班'};
assert.deepEqual(slotConflicts([record],{...independent,room:'教室'}),[],'a classroom can coexist with another teacher in the lab');
assert.deepEqual(slotConflicts([record],independent).map(c=>c.reasons),[['实验室已占用']]);
assert.equal(slotConflicts([record],current,'第2节','existing').length,0);
assert.equal(slotConflicts([{...record,deleted:true}],current).length,0);
assert.equal(slotConflicts([{...record,date:'2026-10-21'}],current).length,0);
assert.equal(slotConflicts([record],current,'第3节').length,0);
assert.deepEqual(conflictReasons(current,{...record,room:'实验室二',teacher:'乙老师',className:'122班'}),[]);
assert.deepEqual(conflictReasons(current,{...record,teacher:'乙老师',className:'122班'}),['实验室已占用']);
assert.deepEqual(conflictReasons(current,{...record,room:'实验室二',className:'122班'}),['教师节次冲突']);
assert.deepEqual(conflictReasons(current,{...record,room:'实验室二',teacher:'乙老师'}),['班级节次冲突']);
const msg=conflictMessage(current,record);for(const value of [current.date,current.period,current.teacher,current.className,current.room,current.topic])assert.ok(msg.includes(value));
assert.deepEqual(conflictReasons({...current,room:'教室'},{...record,room:'教室',teacher:'乙老师',className:'122班'}),[]);
assert.deepEqual(conflictReasons({...current,room:'教室'},{...record,room:'教室',className:'122班'}),['教师节次冲突']);
assert.deepEqual(conflictReasons({...current,room:'教室'},{...record,room:'教室',teacher:'乙老师'}),['班级节次冲突']);
console.log('PASS: all 118 grade-linked teaching templates, automatic population, manual edits preserved, legacy blanks, unchanged observations, date/period/resource conflicts, self-edit exclusion and detailed messages.');
