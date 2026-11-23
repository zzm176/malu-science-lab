import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import ts from 'typescript';
const root=path.resolve(import.meta.dirname,'..'),out=path.resolve(root,'outputs/curriculum-check');await fs.mkdir(out,{recursive:true});
const source=await fs.readFile(path.join(root,'lib/curriculum.ts'),'utf8');
await fs.writeFile(path.join(out,'curriculum.mjs'),ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText);
const {grades,curriculum,classOptions,inferGrade,suggestNextTopic,validSelection}=await import(path.join(out,'curriculum.mjs'));
assert.deepEqual(grades.map(g=>curriculum[g].flatMap(u=>u.topics).length),[24,24,28,42]);
assert.equal(curriculum['六年级'][0].name,'第一单元 · 微小世界（五年级）');
assert.equal(curriculum['六年级'][1].name,'第二单元 · 工具与技术（五年级）');
assert.equal(new Set(curriculum['六年级'].flatMap(u=>u.topics)).size,42);
assert.deepEqual(grades.map(g=>classOptions[g].length),[6,6,6,7]);
for(const g of grades){
 for(const c of classOptions[g])assert.equal(inferGrade(c),g);
 for(const u of curriculum[g])for(const t of u.topics)assert.equal(validSelection(g,classOptions[g][0],t),true);
}
assert.equal(validSelection('四年级','108班','空气能占据空间吗'),false);
assert.equal(validSelection('三年级','127班','水珠从哪里来'),true);
assert.equal(validSelection('三年级','127班','空气能占据空间吗'),false);
assert.equal(validSelection('五年级','115班','光是怎样传播的'),false);
assert.equal(validSelection('六年级','114班','光是怎样传播的'),true);
assert.equal(validSelection('六年级','114班','研究放大镜'),true);
assert.equal(inferGrade('历史测试班'),'');
const history=[
 {id:'newer-update-but-old-class',className:'122班',date:'2026-10-28',period:'第8节',topic:'保护听力',updatedAt:'2099'},
 {id:'later-period',className:'121班',date:'2026-10-27',period:'第2节',topic:'空气能占据空间吗',updatedAt:'2026-10-27T10:00:00Z'},
 {id:'earlier-period',className:'121班',date:'2026-10-27',period:'第1节',topic:'感受空气',updatedAt:'2026-10-27T11:00:00Z'},
 {id:'deleted-later',className:'121班',date:'2026-10-28',period:'第8节',topic:'保护听力',deleted:true},
];
assert.deepEqual(suggestNextTopic(history,'四年级','121班'),{status:'next',topic:'空气占据的空间会改变吗',previousTopic:'空气能占据空间吗'});
assert.deepEqual(suggestNextTopic(history,'四年级','123班'),{status:'first',topic:'感受空气',previousTopic:''});
assert.deepEqual(suggestNextTopic([{className:'121班',date:'2026-10-27',period:'第1节',topic:'自制打气筒'}],'四年级','121班'),{status:'next',topic:'我们的呼吸与消化',previousTopic:'自制打气筒'});
assert.deepEqual(suggestNextTopic([{className:'121班',date:'2026-10-27',period:'第1节',topic:'保护听力'}],'四年级','121班'),{status:'complete',topic:'',previousTopic:'保护听力'});
assert.deepEqual(suggestNextTopic([{className:'121班',date:'2026-10-27',period:'第1节',topic:'旧教材课题'}],'四年级','121班'),{status:'unmatched',topic:'',previousTopic:'旧教材课题'});
assert.equal(suggestNextTopic(history,'四年级','108班').status,'invalid');
assert.deepEqual(suggestNextTopic([],'六年级','108班'),{status:'first',topic:'研究放大镜',previousTopic:''});
assert.deepEqual(suggestNextTopic([{className:'108班',date:'2026-11-01',period:'第1节',topic:'微生物与人类'}],'六年级','108班'),{status:'next',topic:'各种各样的工具',previousTopic:'微生物与人类'});
assert.deepEqual(suggestNextTopic([{className:'108班',date:'2026-11-01',period:'第1节',topic:'社会发展与工具和技术'}],'六年级','108班'),{status:'next',topic:'生长发育的信息',previousTopic:'社会发展与工具和技术'});
assert.deepEqual(suggestNextTopic([{className:'108班',date:'2026-11-01',period:'第1节',topic:'生长发育的信息'}],'六年级','108班'),{status:'next',topic:'食物中的营养',previousTopic:'生长发育的信息'});
console.log('PASS: 118 grade-linked textbook topics, 25 classes, grade boundaries, invalid cross-grade selections and class-history next-topic suggestions.');
