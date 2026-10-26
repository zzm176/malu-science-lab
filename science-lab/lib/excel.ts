import { inflateRawSync,deflateRawSync } from 'node:zlib';
import { Buffer } from 'node:buffer';
import { summaryTemplate,detailTemplate } from './excel-templates';
import type { Lesson } from './lab';
type Files=Map<string,Buffer>;
type ExportLesson=Omit<Lesson,'period'|'returned'|'grade'|'experimentType'>&{period:string;returned:string;experimentType?:string};
const crcTable=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc(b:Buffer){let c=0xffffffff;for(const x of b)c=crcTable[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
export function unzip(b:Buffer):Files{
 const result:Files=new Map();let end=b.length-22;while(end>=0&&b.readUInt32LE(end)!==0x06054b50)end--;
 if(end<0)throw new Error('Invalid template ZIP');let at=b.readUInt32LE(end+16);
 for(let n=0;n<b.readUInt16LE(end+10);n++){
  const method=b.readUInt16LE(at+10),size=b.readUInt32LE(at+20),nl=b.readUInt16LE(at+28),el=b.readUInt16LE(at+30),cl=b.readUInt16LE(at+32),offset=b.readUInt32LE(at+42);
  const name=b.subarray(at+46,at+46+nl).toString('utf8');const start=offset+30+b.readUInt16LE(offset+26)+b.readUInt16LE(offset+28);const data=b.subarray(start,start+size);
  result.set(name,method===8?inflateRawSync(data):Buffer.from(data));at+=46+nl+el+cl;
 }return result;
}
export function zip(files:Files){
 const parts:Buffer[]=[],directory:Buffer[]=[];let offset=0;
 for(const [name,raw] of files){
  const filename=Buffer.from(name),data=deflateRawSync(raw),checksum=crc(raw),head=Buffer.alloc(30);
  head.writeUInt32LE(0x04034b50,0);head.writeUInt16LE(20,4);head.writeUInt16LE(0x800,6);head.writeUInt16LE(8,8);head.writeUInt16LE(33,12);head.writeUInt32LE(checksum,14);head.writeUInt32LE(data.length,18);head.writeUInt32LE(raw.length,22);head.writeUInt16LE(filename.length,26);
  const dir=Buffer.alloc(46);dir.writeUInt32LE(0x02014b50,0);dir.writeUInt16LE(20,4);dir.writeUInt16LE(20,6);dir.writeUInt16LE(0x800,8);dir.writeUInt16LE(8,10);dir.writeUInt16LE(33,14);dir.writeUInt32LE(checksum,16);dir.writeUInt32LE(data.length,20);dir.writeUInt32LE(raw.length,24);dir.writeUInt16LE(filename.length,28);dir.writeUInt32LE(offset,42);
  parts.push(head,filename,data);directory.push(dir,filename);offset+=head.length+filename.length+data.length;
 }
 const cd=Buffer.concat(directory),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(files.size,8);end.writeUInt16LE(files.size,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...parts,cd,end]);
}
const xml=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!)).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'');
function cell(sheet:string,address:string,value:string){
 const re=new RegExp('<c\\b(?=[^>]*\\br="'+address+'")([^>]*?)(?:\\/>|>[\\s\\S]*?<\\/c>)');
 const existing=sheet.match(re);const style=existing?.[1].match(/\bs="[^"]*"/)?.[0]||'';
 const content=`<c r="${address}" ${style} t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
 if(existing)return sheet.replace(re,()=>content);
 const row=address.match(/\d+$/)![0];
 const rowRe=new RegExp('(<row\\b[^>]*\\br="'+row+'"[^>]*>)([\\s\\S]*?)(<\\/row>)');
 return sheet.replace(rowRe,(_m,a,b,c)=>a+b+content+c);
}
function book(template:string,sheets:{name:string;content:string;printArea?:string}[],styles?:string){
 const files=unzip(Buffer.from(template,'base64'));
 if(styles)files.set('xl/styles.xml',Buffer.from(styles));
 for(const name of [...files.keys()])if(/^xl\/worksheets\/sheet\d+\.xml$/.test(name))files.delete(name);
 let workbook=files.get('xl/workbook.xml')!.toString();
 const printArea=workbook.match(/<definedName\b[^>]*name="_xlnm.Print_Area"[^>]*>([^<]+)<\/definedName>/)?.[1].split('!').slice(1).join('!');
 workbook=workbook.replace(/<sheets>[\s\S]*?<\/sheets>/,`<sheets>${sheets.map((s,i)=>`<sheet name="${xml(s.name)}" sheetId="${i+1}" r:id="rIdLab${i+1}"/>`).join('')}</sheets>`).replace(/<definedNames>[\s\S]*?<\/definedNames>/,'');
 if(printArea){const names=`<definedNames>${sheets.map((s,i)=>`<definedName name="_xlnm.Print_Area" localSheetId="${i}">'${xml(s.name.replace(/'/g,"''"))}'!${s.printArea||printArea}</definedName>`).join('')}</definedNames>`;workbook=workbook.replace('</sheets>','</sheets>'+names);}
 files.set('xl/workbook.xml',Buffer.from(workbook));
 let rels=files.get('xl/_rels/workbook.xml.rels')!.toString().replace(/<Relationship\b[^>]*Type="[^"]*\/worksheet"[^>]*\/>/g,'');
 rels=rels.replace('</Relationships>',sheets.map((_,i)=>`<Relationship Id="rIdLab${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')+'</Relationships>');
 files.set('xl/_rels/workbook.xml.rels',Buffer.from(rels));
 let ct=files.get('[Content_Types].xml')!.toString().replace(/<Override\b[^>]*PartName="\/xl\/worksheets\/sheet\d+\.xml"[^>]*\/>/g,'');
 ct=ct.replace('</Types>',sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')+'</Types>');files.set('[Content_Types].xml',Buffer.from(ct));
 sheets.forEach((s,i)=>files.set(`xl/worksheets/sheet${i+1}.xml`,Buffer.from(s.content)));
 return zip(files);
}
function base(template:string){return unzip(Buffer.from(template,'base64')).get('xl/worksheets/sheet1.xml')!.toString();}
export function summaryExcel(records:ExportLesson[],school:string){
 const original=base(summaryTemplate),pages=[];
 for(let start=0;start<Math.max(1,records.length);start+=31){
  let sheet=cell(original,'A1',`${school}科学实验室使用登记表`);
  records.slice(start,start+31).forEach((r,i)=>{const row=i+3;const values:Record<string,string>={A:String(start+i+1),B:r.teacher,C:r.date,D:r.period,E:r.className,F:r.topic,G:r.materials,I:r.returned,J:r.damage,K:''};for(const [col,value] of Object.entries(values))sheet=cell(sheet,`${col}${row}`,value);});
  pages.push({name:`使用登记${pages.length+1}`,content:sheet});
 }
 // Keep the school's original register intact; a matching sheet carries the
 // new metadata without squeezing extra columns into the printed template.
 for(let start=0;start<records.length;start+=31){
  let sheet=cell(original,'A1',`${school}科学实验地点与类型登记表`);
  for(const [address,value] of Object.entries({G2:'实验地点',I2:'实验类型',J2:'备注',K2:'签名'}))sheet=cell(sheet,address,value);
  records.slice(start,start+31).forEach((r,i)=>{const row=i+3;const values:Record<string,string>={A:String(start+i+1),B:r.teacher,C:r.date,D:r.period,E:r.className,F:r.topic,G:r.room,I:r.experimentType||'未标注',J:'',K:''};for(const [col,value] of Object.entries(values))sheet=cell(sheet,`${col}${row}`,value);});
  pages.push({name:`实验信息${Math.floor(start/31)+1}`,content:sheet});
 }
 return book(summaryTemplate,pages);
}
export function detailExcel(records:ExportLesson[],school:string){
 const original=base(detailTemplate);
 const {styles,bodyStyle,titleStyle,headerStyle}=detailStyles();
 // The supplied form was sized for handwriting (20pt, no wrapping). Keep its
 // merged table and borders, but give typed records a separate, printable layout.
 const templateRows=original.match(/<sheetData>([\s\S]*?)<\/sheetData>/)![1].match(/<row\b[\s\S]*?<\/row>/g)!.slice(0,14).join('');
 const merges=['A1:F1','B3:F3','E4:F4','A4:A10','A11:A14','B5:B10','C5:C10','D5:D10','E5:F10','B11:F14'];
 const sheets=records.map((r,i)=>{
  const columns=[wrapLines(r.knowledge,11),wrapLines(r.materials,9),wrapLines(r.observations,14),wrapLines(r.conclusion,13),wrapLines(r.feedback,64)];
  const pages=Math.max(1,...columns.map((lines,j)=>Math.ceil(lines.length/(j===4?5:14))));
  let rows='',allMerges='';
  for(let page=0;page<pages;page++){
   const title=wrapLines(`${school}实验记录单${page?`（续页 ${page+1}）`:''}`,32).join('\n');
   const teacher=wrapLines(r.teacher,14).join('\n'),topic=wrapLines(`${r.topic}\n实验地点：${r.room}；实验类型：${r.experimentType||'未标注'}`,54).join('\n'),className=wrapLines(r.className,11).join('\n');
   const values:Record<string,string>={A1:title,B2:className,D2:teacher,F2:r.date,B3:topic,B5:columns[0].slice(page*14,(page+1)*14).join('\n'),C5:columns[1].slice(page*14,(page+1)*14).join('\n'),D5:columns[2].slice(page*14,(page+1)*14).join('\n'),E5:columns[3].slice(page*14,(page+1)*14).join('\n'),B11:columns[4].slice(page*5,(page+1)*5).join('\n')};
   let block=`<sheetData>${templateRows}</sheetData>`;
   for(const [address,value] of Object.entries(values))block=cell(block,address,value);
   block=block.replace(/<c\b[^>]*>/g,tag=>{const address=tag.match(/\br="([A-F]\d+)"/)![1];const style=address==='A1'?titleStyle:['B5','C5','D5','E5','B11'].includes(address)?bodyStyle:['A2','C2','E2','A3','A4','B4','C4','D4','E4','A11'].includes(address)?headerStyle:null;return style===null?tag:tag.replace(/\bs="\d+"/,`s="${style}"`);});
   block=block.replace(/<row\b[^>]*>/g,tag=>{const row=Number(tag.match(/\br="(\d+)"/)![1]);const height=row===1?Math.max(34,title.split('\n').length*23+6):row===2?Math.max(26,Math.max(teacher.split('\n').length,className.split('\n').length)*15+8):row===3?Math.max(30,topic.split('\n').length*15+8):row===4?32:row<=10?40:25;return tag.replace(/\bht="[^"]*"/,`ht="${height}"`).replace(/\s+customHeight="[^"]*"/,'').replace('>',' customHeight="1">');});
   rows+=block.replace(/<\/?sheetData>/g,'').replace(/\br="([A-F]?)(\d+)"/g,(_m,col,n)=>`r="${col}${Number(n)+page*14}"`);
   allMerges+=merges.map(ref=>`<mergeCell ref="${ref.replace(/\d+/g,n=>String(Number(n)+page*14))}"/>`).join('');
  }
  let content=original.replace('<sheetPr/>','<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>')
   .replace(/<dimension[^>]*\/>/,`<dimension ref="A1:F${pages*14}"/>`)
   .replace(/<sheetViews>[\s\S]*?<\/sheetViews>/,'<sheetViews><sheetView showGridLines="0" zoomScale="100" workbookViewId="0"><selection activeCell="A1" sqref="A1"/></sheetView></sheetViews>')
   .replace(/<cols>[\s\S]*?<\/cols>/,`<cols>${[12,28,22,34,16,16].map((width,j)=>`<col min="${j+1}" max="${j+1}" width="${width}" customWidth="1"/>`).join('')}</cols>`)
   .replace(/<sheetData>[\s\S]*?<\/sheetData>/,`<sheetData>${rows}</sheetData>`)
   .replace(/<mergeCells[^>]*>[\s\S]*?<\/mergeCells>/,`<mergeCells count="${pages*merges.length}">${allMerges}</mergeCells>`)
   .replace(/<printOptions[^>]*\/>/,'<printOptions horizontalCentered="1"/>')
   .replace(/<pageMargins[^>]*\/>/,'<pageMargins left="0.25" right="0.25" top="0.25" bottom="0.25" header="0.1" footer="0.1"/>')
   .replace(/<pageSetup[^>]*\/>/,'<pageSetup paperSize="9" scale="100" fitToWidth="1" fitToHeight="0" orientation="landscape"/>');
  if(pages>1)content=content.replace('</worksheet>',`<rowBreaks count="${pages-1}" manualBreakCount="${pages-1}">${Array.from({length:pages-1},(_,j)=>`<brk id="${(j+1)*14}" min="0" max="16383" man="1"/>`).join('')}</rowBreaks></worksheet>`);
  return {name:`${i+1}-${r.className}`.replace(/[\\/?*\[\]:]/g,'').slice(0,31),content,printArea:`$A$1:$F$${pages*14}`};
 });
 return book(detailTemplate,sheets,styles);
}

// Explicit line breaks also work in spreadsheet apps that cannot auto-fit a
// merged cell. Wide CJK characters count as one unit; Latin text uses less room.
function wrapLines(value:string,width:number){
 const lines:string[]=[];
 for(const paragraph of value.replace(/\r\n?/g,'\n').split('\n')){
  let line='',used=0;
  for(const char of paragraph){const size=char==='\t'?2:/[\u0000-\u007f]/.test(char)?0.65:1;if(used+size>width&&line){lines.push(line);line='';used=0;}line+=char;used+=size;}
  lines.push(line);
 }
 return lines;
}
function detailStyles(){
 let styles=unzip(Buffer.from(detailTemplate,'base64')).get('xl/styles.xml')!.toString();
 const font=(size:number,bold=false)=>`<font>${bold?'<b/>':''}<sz val="${size}"/><color rgb="FF000000"/><name val="宋体"/><charset val="134"/></font>`;
 styles=styles.replace(/<fonts\b[^>]*>[\s\S]*?<\/fonts>/,`<fonts count="3">${font(11)}${font(18,true)}${font(11,true)}</fonts>`);
 // Named styles also reference the font table, including unused WPS styles.
 styles=styles.replace(/fontId="\d+"/g,'fontId="0"');
 let bodyStyle=0,titleStyle=0,headerStyle=0;
 styles=styles.replace(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/,(_m,inner:string)=>{
  const xfs=inner.match(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g)!.map(xf=>xf.replace(/fontId="\d+"/,'fontId="0"').replace(/<alignment\b[^>]*\/>/,'<alignment horizontal="center" vertical="center" wrapText="1"/>'));
  bodyStyle=xfs.length;titleStyle=bodyStyle+1;headerStyle=bodyStyle+2;
  const xf=(font:number,horizontal:string,vertical:string)=>`<xf numFmtId="0" fontId="${font}" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${horizontal}" vertical="${vertical}" wrapText="1"/></xf>`;
  return `<cellXfs count="${xfs.length+3}">${xfs.join('')}${xf(0,'left','top')}${xf(1,'center','center')}${xf(2,'center','center')}</cellXfs>`;
 });
 return {styles,bodyStyle,titleStyle,headerStyle};
}
export function exportBundle(records:ExportLesson[],school:string){return zip(new Map([['实验室使用登记表.xlsx',summaryExcel(records,school)],['实验记录单.xlsx',detailExcel(records,school)]]));}
