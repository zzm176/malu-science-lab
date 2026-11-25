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
 if(printArea||sheets.some(s=>s.printArea)){const names=`<definedNames>${sheets.map((s,i)=>`<definedName name="_xlnm.Print_Area" localSheetId="${i}">'${xml(s.name.replace(/'/g,"''"))}'!${s.printArea||printArea}</definedName>`).join('')}</definedNames>`;workbook=workbook.replace('</sheets>','</sheets>'+names);}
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
function chronological(records:ExportLesson[]){
 return [...records].sort((a,b)=>a.date.localeCompare(b.date)||a.period.localeCompare(b.period,'zh-CN',{numeric:true})||a.className.localeCompare(b.className,'zh-CN',{numeric:true})||a.teacher.localeCompare(b.teacher,'zh-CN')||a.id.localeCompare(b.id));
}
function numberCell(sheet:string,address:string,value:number){
 const filled=cell(sheet,address,'');
 return filled.replace(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g,tag=>tag.match(/\br="([^"]+)"/)?.[1]===address?tag.replace(' t="inlineStr"','').replace(/<is>[\s\S]*?<\/is>/,()=>'<v>'+value+'</v>'):tag);
}
function printSheet(sheet:string,columns:string,lastRow:number,setup:string){
 const settings='<pageSetUpPr fitToPage="1"/>';
 if(/<sheetPr\s*\/>/.test(sheet))sheet=sheet.replace(/<sheetPr\s*\/>/,'<sheetPr>'+settings+'</sheetPr>');
 else if(sheet.includes('<sheetPr'))sheet=sheet.replace(/<pageSetUpPr[^>]*\/>/,'').replace('</sheetPr>',settings+'</sheetPr>');
 else sheet=sheet.replace(/(<worksheet\b[^>]*>)/,'$1<sheetPr>'+settings+'</sheetPr>');
 sheet=sheet.replace(/<dimension[^>]*\/>/,()=>'<dimension ref="A1:'+columns+lastRow+'"/>');
 if(!sheet.includes('<dimension'))sheet=sheet.replace('</sheetPr>','</sheetPr><dimension ref="A1:'+columns+lastRow+'"/>');
 sheet=sheet.replace(/<sheetViews>[\s\S]*?<\/sheetViews>/,'<sheetViews><sheetView showGridLines="0" zoomScale="100" workbookViewId="0"><selection activeCell="A1" sqref="A1"/></sheetView></sheetViews>');
 sheet=sheet.replace(/<printOptions[^>]*\/>/,'').replace(/<pageMargins[^>]*\/>/,'').replace(/<pageSetup[^>]*\/>/,'');
 return sheet.replace('</worksheet>','<printOptions horizontalCentered="1"/><pageMargins left="0.25" right="0.25" top="0.25" bottom="0.25" header="0.1" footer="0.1"/>'+setup+'</worksheet>');
}
export function summaryExcel(records:ExportLesson[],school:string){
 const sorted=chronological(records),original=base(summaryTemplate);
 const templateRows=original.match(/<sheetData>([\s\S]*?)<\/sheetData>/)![1];
 const headings=templateRows.match(/<row\b[\s\S]*?<\/row>/g)!.slice(0,3).join('');
 // The embedded template already centers every data style except the long-text
 // columns (H, I and K). Reuse the matching centered style for all body cells.
 const prototype=templateRows.match(/<row\b(?=[^>]*\br="4")[\s\S]*?<\/row>/)![0].replace(/(<c\b(?=[^>]*\br="[HIK]4")[^>]*\bs=")11("[^>]*>)/g,(_match,start,end)=>start+'10'+end);
 const widths=[4,8,12,6,7,11,9.5,23,23,10,10,7];
 const rowHeight=28;
 const sizes=[10.5,9.5,8.5,7.5,7];
 const {styles,styleBySize}=summaryTextStyles(sizes.slice(1));
 const fixedRow=prototype.replace(/\s+(?:ht|customHeight)="[^"]*"/g,'').replace('<row ','<row ht="'+rowHeight+'" customHeight="1" ');
 const fitText=(value:string,width:number)=>{
  for(const size of sizes){
   // Column widths are in default-font digits. Convert to points, including
   // cell padding, and budget for the font's line spacing.
   const lines=wrapLines(value,Math.max(1,(width*7-7)*0.75/size));
   const capacity=Math.floor((rowHeight-2)/(size*1.2));
   if(lines.length<=capacity||size===sizes.at(-1))return {size,lines,capacity};
  }
  throw new Error('缺少登记表字号。');
 };
 let rows='',rowNumber=4;
 for(const [i,r] of sorted.entries()){
  const values=[String(i+1),r.teacher,r.date,r.period,r.className,r.room,r.experimentType||'未标注',r.topic,r.materials,r.returned,r.damage,''];
  const fits=values.map((value,j)=>fitText(j===0||j===2?'':value,widths[j]));
  // Preserve exceptional long entries in continuation rows at the same height.
  const chunks=Math.max(...fits.map(({lines,capacity})=>Math.ceil(lines.length/capacity)));
  for(let part=0;part<chunks;part++){
   let block='<sheetData>'+fixedRow+'</sheetData>';
   for(let j=0;j<12;j++){
    const address=String.fromCharCode(65+j)+'4';
    if(j===0&&part===0)block=numberCell(block,address,i+1);
    else if(j===2&&part===0)block=numberCell(block,address,(Date.parse(r.date+'T00:00:00Z')-Date.UTC(1899,11,30))/86400000);
    else{
     const {size,lines,capacity}=fits[j];
     block=cell(block,address,lines.slice(part*capacity,(part+1)*capacity).join('\n'));
     const style=styleBySize.get(size);
     if(style!==undefined)block=block.replace(new RegExp('(<c r="'+address+'") s="10"'),'$1 s="'+style+'"');
    }
   }
   rows+=block.replace(/<\/?sheetData>/g,'').replace(/\br="([A-L]?)(\d+)"/g,(_m,col)=>'r="'+col+rowNumber+'"');rowNumber++;
  }
 }
 let content=original.replace(/<sheetData>[\s\S]*?<\/sheetData>/,()=>'<sheetData>'+headings+rows+'</sheetData>');
 content=cell(content,'A1',school+'科学实验室使用登记表');
 content=cell(content,'A2','日期范围：'+(sorted.length?sorted[0].date+' 至 '+sorted.at(-1)!.date:'暂无登记')+'    登记课程：'+sorted.length+'堂');
 content=printSheet(content,'L',rowNumber-1,'<pageSetup paperSize="9" fitToWidth="1" fitToHeight="1" orientation="landscape"/>');
 return book(summaryTemplate,[{name:'使用登记',content,printArea:'$A$1:$L$'+(rowNumber-1)}],styles);
}
function summaryTextStyles(sizes:readonly number[]){
 let styles=unzip(Buffer.from(summaryTemplate,'base64')).get('xl/styles.xml')!.toString();
 const styleBySize=new Map<number,number>();
 let addedFontIds:number[]=[];
 styles=styles.replace(/<fonts\b[^>]*>([\s\S]*?)<\/fonts>/,(_match,inner:string)=>{
  const fonts=inner.match(/<font>[\s\S]*?<\/font>/g)!;
  addedFontIds=sizes.map((_,index)=>fonts.length+index);
  const added=sizes.map(size=>fonts[1].replace(/val="10\.5"/,'val="'+size+'"')).join('');
  return '<fonts count="'+(fonts.length+sizes.length)+'">'+inner+added+'</fonts>';
 });
 styles=styles.replace(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/,(_match,inner:string)=>{
  const xfs=inner.match(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g)!;
  const added=sizes.map((size,index)=>{
   styleBySize.set(size,xfs.length+index);
   return xfs[10].replace(/fontId="1"/,'fontId="'+addedFontIds[index]+'"');
  }).join('');
  return '<cellXfs count="'+(xfs.length+sizes.length)+'">'+inner+added+'</cellXfs>';
 });
 return {styles,styleBySize};
}
export function detailExcel(records:ExportLesson[],school:string){
 const sorted=chronological(records),original=base(detailTemplate);
 const {styles,bodyStyle,titleStyle,headerStyle}=detailStyles();
 const templateRows=original.match(/<sheetData>([\s\S]*?)<\/sheetData>/)![1].match(/<row\b[\s\S]*?<\/row>/g)!.slice(0,14).join('');
 const merges=['A1:F1','B3:F3','E4:F4','A4:A10','A11:A14','B5:B10','C5:C10','D5:D10','E5:F10','B11:F14'];
 let rows='',allMerges='',printedPages=0;
 for(const [i,r] of sorted.entries()){
  const titleText=school+'实验记录单',title=wrapLines(titleText,32).join('\n');
  const teacher=wrapLines(r.teacher,14).join('\n'),topic=wrapLines(r.topic+'\n实验地点：'+r.room+'；实验类型：'+(r.experimentType||'未标注'),54).join('\n'),className=wrapLines(r.className,11).join('\n');
  const date=r.date+'\n'+r.period;
  const titleHeight=Math.max(34,wrapLines(titleText+'（续页999）',32).length*23+6),metaHeight=Math.max(38,Math.max(teacher.split('\n').length,className.split('\n').length)*15+8),topicHeight=Math.max(38,topic.split('\n').length*15+8);
  const remaining=520-titleHeight-metaHeight-topicHeight-32,bodyHeight=Math.floor(remaining*0.72),feedbackHeight=remaining-bodyHeight;
  const bodyLines=Math.max(3,Math.floor((bodyHeight-10)/15)),feedbackLines=Math.max(2,Math.floor((feedbackHeight-8)/15));
  const columns=[wrapLines(r.knowledge,11),wrapLines(r.materials,9),wrapLines(r.observations,14),wrapLines(r.conclusion,13),wrapLines(r.feedback,64)];
  const pages=Math.max(1,...columns.map((lines,j)=>Math.ceil(lines.length/(j===4?feedbackLines:bodyLines))));
  for(let page=0;page<pages;page++){
   const pageTitle=page?wrapLines(titleText+'（续页 '+(page+1)+'）',32).join('\n'):title;
   const values:Record<string,string>={A1:pageTitle,B2:className,D2:teacher,F2:date,B3:topic,B5:columns[0].slice(page*bodyLines,(page+1)*bodyLines).join('\n'),C5:columns[1].slice(page*bodyLines,(page+1)*bodyLines).join('\n'),D5:columns[2].slice(page*bodyLines,(page+1)*bodyLines).join('\n'),E5:columns[3].slice(page*bodyLines,(page+1)*bodyLines).join('\n'),B11:columns[4].slice(page*feedbackLines,(page+1)*feedbackLines).join('\n')};
   let block='<sheetData>'+templateRows+'</sheetData>';
   for(const [address,value] of Object.entries(values))block=cell(block,address,value);
   block=block.replace(/<c\b[^>]*>/g,tag=>{const address=tag.match(/\br="([A-F]\d+)"/)![1];const style=address==='A1'?titleStyle:['B5','C5','D5','E5','B11'].includes(address)?bodyStyle:['A2','C2','E2','A3','A4','B4','C4','D4','E4','A11'].includes(address)?headerStyle:null;return style===null?tag:tag.replace(/\bs="\d+"/,()=> 's="'+style+'"');});
   block=block.replace(/<row\b[^>]*>/g,tag=>{const row=Number(tag.match(/\br="(\d+)"/)![1]);const height=row===1?titleHeight:row===2?metaHeight:row===3?topicHeight:row===4?32:row<=10?bodyHeight/6:feedbackHeight/4;return tag.replace(/\bht="[^"]*"/,()=> 'ht="'+height+'"').replace(/\s+customHeight="[^"]*"/,'').replace('>',' customHeight="1">');});
   const offset=printedPages*14;
   rows+=block.replace(/<\/?sheetData>/g,'').replace(/\br="([A-F]?)(\d+)"/g,(_m,col,n)=>'r="'+col+(Number(n)+offset)+'"');
   allMerges+=merges.map(ref=>'<mergeCell ref="'+ref.replace(/\d+/g,n=>String(Number(n)+offset))+'"/>').join('');printedPages++;
  }
 }
 let content=original.replace(/<cols>[\s\S]*?<\/cols>/,()=>'<cols>'+[12,28,22,34,16,16].map((width,j)=>'<col min="'+(j+1)+'" max="'+(j+1)+'" width="'+width+'" customWidth="1"/>').join('')+'</cols>')
  .replace(/<sheetData>[\s\S]*?<\/sheetData>/,()=>'<sheetData>'+rows+'</sheetData>')
  .replace(/<mergeCells[^>]*>[\s\S]*?<\/mergeCells>/,()=>'<mergeCells count="'+printedPages*merges.length+'">'+allMerges+'</mergeCells>');
 content=printSheet(content,'F',Math.max(1,printedPages*14),'<pageSetup paperSize="9" fitToWidth="1" fitToHeight="0" orientation="landscape"/>');
 if(printedPages>1)content=content.replace('</worksheet>','<rowBreaks count="'+(printedPages-1)+'" manualBreakCount="'+(printedPages-1)+'">'+Array.from({length:printedPages-1},(_,j)=>'<brk id="'+((j+1)*14)+'" min="0" max="16383" man="1"/>').join('')+'</rowBreaks></worksheet>');
 return book(detailTemplate,[{name:'实验记录',content,printArea:'$A$1:$F$'+Math.max(1,printedPages*14)}],styles);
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
