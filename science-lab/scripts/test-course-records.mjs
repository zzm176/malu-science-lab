import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import ts from 'typescript';
const out=path.resolve('outputs/course-records-check');
await fs.mkdir(out,{recursive:true});
for(const name of ['curriculum','lab','course-records']){
 const source=await fs.readFile(`lib/${name}.ts`,'utf8');
 const result=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText.replace(/from '(.\/[^']+)'/g,"from '$1.mjs'");
 await fs.writeFile(path.join(out,name+'.mjs'),result);
}
const {findCourses,emptyCourseFilters}=await import(path.join(out,'course-records.mjs'));
const row={teacher:'王老师',grade:'六年级',className:'108班',topic:'光是怎样传播的',date:'2026-10-22',period:'第3节',deleted:false};
const records=[{...row,id:'late',period:'第8节'},{...row,id:'early',period:'第1节'},
 {...row,id:'old',date:'2026-10-21'}, {...row,id:'four',grade:'四年级',className:'121班',teacher:'李老师',topic:'空气能占据空间吗',date:'2026-10-20'},
 {...row,id:'legacy',grade:'',className:'109班',topic:'ABC测量'}, {...row,id:'deleted',deleted:true}];
const snapshot=JSON.stringify(records);
const ids=filters=>findCourses(records,{...emptyCourseFilters,...filters}).map(r=>r.id);
assert.deepEqual(ids({}),['early','legacy','late','old','four']);
assert.deepEqual(ids({grade:'四年级',className:'121班',teacher:'李老师',query:'空气',from:'2026-10-20',to:'2026-10-20'}),['four']);
assert.ok(ids({grade:'六年级'}).includes('legacy'),'legacy class grade is inferred');
assert.deepEqual(ids({grade:'四年级',teacher:'王老师'}),[]);
assert.deepEqual(ids({query:' abc '}),['legacy']);
assert.deepEqual(ids({from:'2026-10-21',to:'2026-10-21'}),['old']);
assert.deepEqual(ids({from:'2026-10-22',to:'2026-10-20'}),[]);
assert.deepEqual(findCourses([],emptyCourseFilters),[]);
assert.equal(JSON.stringify(records),snapshot,'sorting does not mutate cloud state');
console.log('PASS: newest date first, same-day periods ascending, combined grade/class/teacher/date/topic filters, inclusive dates, legacy grade, deleted exclusion, empty state, case-insensitive search and immutable input.');
