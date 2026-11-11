import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import ts from 'typescript';
const root=path.resolve(import.meta.dirname,'..'),out=path.resolve(root,'outputs/print-redesign');await fs.mkdir(out,{recursive:true});
for(const name of ['excel-templates','excel']){
 const source=await fs.readFile(path.join(root,'lib',name+'.ts'),'utf8');
 const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText.replaceAll("'./excel-templates'","'./excel-templates.mjs'").replaceAll('"./excel-templates"','"./excel-templates.mjs"');
 await fs.writeFile(path.join(out,name+'.mjs'),js);
}
const {summaryExcel,detailExcel,exportBundle,unzip}=await import(path.join(out,'excel.mjs'));
const record={id:'qa',owner:'local-qa',teacher:'测试教师',date:'2026-10-26',period:'第2节',grade:'四年级',className:'121班',room:'教室',experimentType:'演示实验',topic:'空气能占据空间吗',materials:'透明杯、水槽、纸巾、吸管',knowledge:'空气具有占据空间的性质。通过对比实验，观察空气与水的位置变化，学习用实验现象支持结论。',observations:'将纸巾放在杯底，杯口向下竖直压入水中，纸巾保持干燥。\n稍微倾斜杯子后，观察到气泡冒出，水进入杯中，纸巾变湿。',conclusion:'杯中的空气占据了空间。空气排出后，水进入原来被空气占据的空间。',feedback:'学生能根据纸巾干湿和气泡现象作出判断，基本掌握对比观察的方法。部分小组重新操作后得到稳定现象。',returned:'已全部归还',damage:'无',version:1,deleted:false,createdAt:'qa',updatedAt:'qa'};
const rows=[{...record,id:'third',topic:'第三课空气能占据空间吗'},{...record,id:'first',date:'2026-10-22',period:'第3节',topic:'第一课声音是怎样产生的',experimentType:'小组实验',room:'科学实验室',className:'122班'},{...record,id:'second',period:'第1节',topic:'第二课呼吸与健康',className:'123班'}];
const summary=summaryExcel(rows,'测试学校'),detail=detailExcel(rows,'测试学校'),bundle=exportBundle(rows,'测试学校');
await fs.writeFile(path.join(out,'summary.xlsx'),summary);await fs.writeFile(path.join(out,'detail.xlsx'),detail);
const sheets=b=>[...unzip(b).keys()].filter(k=>/^xl\/worksheets\/sheet\d+\.xml$/.test(k));
assert.equal(sheets(summary).length,1);assert.equal(sheets(detail).length,1);
const sf=unzip(summary),df=unzip(detail),s=sf.get('xl/worksheets/sheet1.xml').toString(),d=df.get('xl/worksheets/sheet1.xml').toString();
assert.match(sf.get('xl/workbook.xml').toString(),/sheet name="使用登记"/);
assert.match(df.get('xl/workbook.xml').toString(),/sheet name="实验记录"/);
assert.match(s,/fitToWidth="1" fitToHeight="1" orientation="landscape"/);assert.match(s,/paperSize="9"/);
assert.match(d,/fitToWidth="1" fitToHeight="0" orientation="landscape"/);
for(const xml of [s,d])assert.ok(xml.indexOf('第一课')<xml.indexOf('第二课')&&xml.indexOf('第二课')<xml.indexOf('第三课'));
assert.match(s,/<c r="C4"[^>]*><v>\d+<\/v><\/c>/);
assert.match(s,/<c r="G4"[^>]*>.*小组实验/s);
assert.match(s,/<c r="L4"[^>]*><is><t xml:space="preserve"><\/t>/);
for(const address of ['H4','I4','K4'])assert.match(s,new RegExp('<c r="'+address+'" s="10"'));
assert.match(d,/2026-10-22\n第3节/);
assert.equal((d.match(/测试学校实验记录单（第\d+课）/g)||[]).length,0);
assert.equal((d.match(/测试学校实验记录单/g)||[]).length,3);
assert.equal((d.match(/<brk /g)||[]).length,2);
assert.equal((d.match(/<c\b/g)||[]).length,84*3);
assert.equal((d.match(/<mergeCell /g)||[]).length,10*3);
assert.match(df.get('xl/workbook.xml').toString(),/\$A\$1:\$F\$42/);
assert.equal((df.get('xl/workbook.xml').toString().match(/name="_xlnm.Print_Area"/g)||[]).length,1);
for(const f of [sf,df]){const styles=f.get('xl/styles.xml').toString();assert.doesNotMatch(styles,/shrinkToFit/);assert.match(styles,/wrapText="1"/);}
assert.match(df.get('xl/styles.xml').toString(),/<sz val="11"/);
const literalSheet=unzip(detailExcel([{...record,topic:'=2+3 & <空气> $&'}],'测试学校')).get('xl/worksheets/sheet1.xml').toString();
assert.match(literalSheet,/=2\+3 &amp; &lt;空气&gt; \$&amp;/);assert.doesNotMatch(literalSheet,/<f>/);
const repeat=(text,n)=>text.repeat(Math.ceil(n/text.length)).slice(0,n);
const long={...record,teacher:repeat('测试教师',40),className:repeat('六年级108班',30),topic:repeat('空气能占据空间吗？',120),knowledge:repeat('知识点：空气具有占据空间的性质。\n',1800),materials:repeat('透明杯、水槽、纸巾、吸管；ABCD12345。\n',1800),observations:repeat('现象与数据：观察气泡，记录水位变化；第1组数据。\n',2400),conclusion:repeat('结论：排出空气后，水进入原来被空气占据的空间。\n',1800),feedback:repeat('学习反馈：学生能够描述实验过程，并根据观察结果作出判断。\n',2400)};
const longFile=detailExcel([long],repeat('测试小学',60)),lf=unzip(longFile),ls=lf.get('xl/worksheets/sheet1.xml').toString();
await fs.writeFile(path.join(out,'long-detail.xlsx'),longFile);
const pageCount=(ls.match(/<mergeCell /g)||[]).length/10;
assert.ok(pageCount>1);assert.equal((ls.match(/<brk /g)||[]).length,pageCount-1);
assert.match(lf.get('xl/workbook.xml').toString(),new RegExp('\\$F\\$'+pageCount*14));
const decode=s=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&');
for(const [anchor,key] of [['B5','knowledge'],['C5','materials'],['D5','observations'],['E5','conclusion'],['B11','feedback']]){
 let recovered='';for(let p=0;p<pageCount;p++){const addr=anchor.replace(/\d+/,n=>Number(n)+p*14);recovered+=decode(ls.match(new RegExp('<c r="'+addr+'"[^>]*><is><t xml:space="preserve">([\\s\\S]*?)<\\/t>'))[1]);}
 assert.equal(recovered.replace(/\n/g,''),long[key].replace(/\n/g,''),key+' retained');
}
const forty=Array.from({length:40},(_,i)=>({...record,id:'batch-'+i,className:(108+i)+'班',topic:'批量课程'+(i+1)}));
for(const b of [summaryExcel(forty,'测试学校'),detailExcel(forty,'测试学校')])assert.equal(sheets(b).length,1);
const full=unzip(summaryExcel([long],'测试学校')).get('xl/worksheets/sheet1.xml').toString();
const recoveredMaterials=[...full.matchAll(/<c r="I(\d+)"[^>]*><is><t xml:space="preserve">([\s\S]*?)<\/t>/g)].filter(m=>Number(m[1])>=4).map(m=>decode(m[2])).join('');
assert.equal(recoveredMaterials.replace(/\n/g,''),long.materials.replace(/\n/g,''));
assert.deepEqual([...unzip(bundle).keys()],['实验室使用登记表.xlsx','实验记录单.xlsx']);
console.log('PASS: single-sheet summary and chronological detail, A4 single-page summary setup, '+pageCount+' long-detail continuation pages, full data, numeric dates, literal strings and bundle.');
