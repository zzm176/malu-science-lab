import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import ts from 'typescript';
const out=path.resolve('outputs/export-check');
await fs.mkdir(out,{recursive:true});
for(const name of ['excel-templates','excel']){
 const src=await fs.readFile(`lib/${name}.ts`,'utf8');
 const js=ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText.replace("'./excel-templates'","'./excel-templates.mjs'").replace('"./excel-templates"','"./excel-templates.mjs"');
 await fs.writeFile(path.join(out,name+'.mjs'),js);
}
const {summaryExcel,detailExcel,exportBundle,unzip}=await import(path.join(out,'excel.mjs'));
const record={id:'test',owner:'local',teacher:'测试教师',date:'2026-10-22',period:'第1节',className:'四年级1班',room:'教室',experimentType:'演示实验',topic:'=2+3 & <空气>',materials:'纸巾、水槽\n透明杯',knowledge:'空气占据空间',observations:'纸巾保持干燥\n数据：1、2、3',conclusion:'空气占据空间',feedback:'测试反馈',returned:'已全部归还',damage:'无',version:1,deleted:false,createdAt:'2026-10-22T00:00:00Z',updatedAt:'2026-10-22T00:00:00Z'};
const rows=Array.from({length:33},(_,i)=>({...record,id:String(i),className:`四年级${i+1}班`}));
const summary=summaryExcel(rows,'测试学校'),detail=detailExcel(rows.slice(0,2),'测试学校'),bundle=exportBundle(rows.slice(0,2),'测试学校');
await fs.writeFile(path.join(out,'summary.xlsx'),summary);await fs.writeFile(path.join(out,'detail.xlsx'),detail);
assert.equal([...unzip(summary).keys()].filter(k=>/^xl\/worksheets\/sheet\d+.xml$/.test(k)).length,4);
const metadata=unzip(summary).get('xl/worksheets/sheet3.xml').toString();
assert.match(metadata,/实验地点/);assert.match(metadata,/实验类型/);assert.match(metadata,/演示实验/);assert.match(metadata,/教室/);
const first=unzip(summary).get('xl/worksheets/sheet1.xml').toString();
assert.match(first,/=2\+3 &amp; &lt;空气&gt;/);assert.match(first,/r="K3"[^>]*t="inlineStr"><is><t xml:space="preserve"><\/t>/);
assert.match(unzip(summary).get('xl/worksheets/sheet2.xml').toString(),/<t xml:space="preserve">32<\/t>/);
assert.equal((unzip(detail).get('xl/workbook.xml').toString().match(/name="_xlnm.Print_Area"/g)||[]).length,2);
assert.deepEqual([...unzip(bundle).keys()],['实验室使用登记表.xlsx','实验记录单.xlsx']);
const detailFiles=unzip(detail),sheet=detailFiles.get('xl/worksheets/sheet1.xml').toString();
assert.match(sheet,/实验地点：教室；实验类型：演示实验/);
assert.match(unzip(detailExcel([{...record,experimentType:''}],'测试学校')).get('xl/worksheets/sheet1.xml').toString(),/实验类型：未标注/);
// Filling a self-closing blank cell must not consume its following label/cell.
for(const address of ['A2','B2','C2','D2','E2','F2','A3','B3','A4','B4','C4','D4','E4','A11','B11'])assert.match(sheet,new RegExp(`<c r="${address}" `));
assert.equal((sheet.match(/<c\b/g)||[]).length,84);
assert.match(first,/<c r="H3"/);assert.match(first,/<c r="K3"/);
assert.match(sheet,/fitToWidth="1" fitToHeight="0" orientation="landscape"/);
assert.match(detailFiles.get('xl/styles.xml').toString(),/<sz val="11"/);
assert.doesNotMatch(detailFiles.get('xl/styles.xml').toString(),/<sz val="20"|shrinkToFit/);
for(const match of detailFiles.get('xl/styles.xml').toString().matchAll(/fontId="(\d+)"/g))assert.ok(Number(match[1])<3,'all cell and named styles reference a valid font');
assert.match(detailFiles.get('xl/styles.xml').toString(),/horizontal="left" vertical="top" wrapText="1"/);
const typical={...record,className:'108班',topic:'空气能占据空间吗',knowledge:'空气具有占据空间的性质。通过对比实验，观察空气与水的位置变化，学习用实验现象支持结论。',materials:'透明塑料杯、水槽、纸巾、清水、吸管。',observations:'将纸巾放在杯底，杯口向下竖直压入水中，纸巾没有被水浸湿。\n稍微倾斜杯子后，观察到气泡冒出，水进入杯中，纸巾变湿。',conclusion:'杯中的空气占据了空间，阻止水进入。空气排出后，水才能进入原来被空气占据的空间。',feedback:'学生能根据纸巾干湿和气泡现象作出判断，基本掌握对比观察的方法。部分小组倾斜杯子过快，重新操作后得到稳定现象。'};
await fs.writeFile(path.join(out,'readable-detail.xlsx'),detailExcel([typical],'马路小学'));
const repeat=(text,n)=>text.repeat(Math.ceil(n/text.length)).slice(0,n);
const long={...typical,teacher:repeat('科学教师',40),className:repeat('六年级108班',30),topic:repeat('空气能占据空间吗？',120),knowledge:repeat('知识点：空气具有占据空间的性质。\n',1800),materials:repeat('透明杯、水槽、纸巾、吸管；ABCD12345。\n',1800),observations:repeat('现象与数据：观察气泡，记录水位变化；第1组数据。\n',2400),conclusion:repeat('结论：排出空气后，水进入原来被空气占据的空间。\n',1800),feedback:repeat('学习反馈：学生能够完整描述实验过程，并根据观察结果作出判断。\n',2400)};
const longFile=detailExcel([long],repeat('测试小学',60)),longFiles=unzip(longFile),longSheet=longFiles.get('xl/worksheets/sheet1.xml').toString();
await fs.writeFile(path.join(out,'long-detail.xlsx'),longFile);
const pageCount=Number(longSheet.match(/<mergeCells count="(\d+)"/)[1])/10;
assert.ok(pageCount>1);assert.equal((longSheet.match(/<brk /g)||[]).length,pageCount-1);
assert.match(longFiles.get('xl/workbook.xml').toString(),new RegExp(`\\$F\\$${pageCount*14}`));
const decode=s=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&');
for(const [anchor,key] of [['B5','knowledge'],['C5','materials'],['D5','observations'],['E5','conclusion'],['B11','feedback']]){
 let recovered='';
 for(let p=0;p<pageCount;p++){const addr=anchor.replace(/\d+/,n=>Number(n)+p*14);recovered+=decode(longSheet.match(new RegExp(`<c r="${addr}"[^>]*><is><t xml:space="preserve">([\\s\\S]*?)<\\/t>`))[1]);}
 assert.equal(recovered.replace(/\n/g,''),long[key].replace(/\n/g,''),`${key} is complete across continuation pages`);
}
console.log(`PASS: intact neighboring cells and 84-cell forms; readable wrapped 11pt body; A4 landscape; ${pageCount} continuation pages with every long field preserved; summary pagination, literal text, print areas and bundle.`);
