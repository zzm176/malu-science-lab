import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import ts from 'typescript';
const root=path.resolve(import.meta.dirname,'..'),out=path.resolve(root,'outputs/curriculum-check');await fs.mkdir(out,{recursive:true});
const source=await fs.readFile(path.join(root,'lib/curriculum.ts'),'utf8');
await fs.writeFile(path.join(out,'curriculum.mjs'),ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText);
const {grades,curriculum,classOptions,inferGrade,validSelection}=await import(path.join(out,'curriculum.mjs'));
assert.deepEqual(grades.map(g=>curriculum[g].flatMap(u=>u.topics).length),[24,24,28,28]);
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
assert.equal(inferGrade('历史测试班'),'');
console.log('PASS: 104 verified textbook topics, 25 grade-linked classes, all grade boundaries, invalid cross-grade selections.');
