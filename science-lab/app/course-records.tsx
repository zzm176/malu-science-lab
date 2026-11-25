'use client';
import { useRef,useState } from 'react';
import SelectField from './select-field';
import { CalendarDays,ClipboardPen,Search,ChevronLeft,ChevronRight,ChevronDown } from 'lucide-react';
import { grades,classOptions,inferGrade,type Grade } from '@/lib/curriculum';
import { today,type Lesson,type Settings } from '@/lib/lab';
import { findCourses,emptyCourseFilters,type CourseFilters } from '@/lib/course-records';

const pageSize=20;
function dateLabel(value:string){return new Intl.DateTimeFormat('zh-CN',{month:'long',day:'numeric',weekday:'long',timeZone:'Asia/Shanghai'}).format(new Date(value+'T00:00:00+08:00')).replace('日','日 · ');}

export default function CourseRecords({records,config,onOpen,onRegister}:{records:Lesson[];config:Settings;onOpen:(id:string)=>void;onRegister:()=>void}){
 const [filters,setFilters]=useState<CourseFilters>(emptyCourseFilters),[page,setPage]=useState(1),[filtersOpen,setFiltersOpen]=useState(false);
 const resultsRef=useRef<HTMLDivElement>(null),activeFilters=Object.values(filters).filter(Boolean).length;
 const invalidDate=!!filters.from&&!!filters.to&&filters.from>filters.to;
 const matches=findCourses(records,filters),pageCount=Math.max(1,Math.ceil(matches.length/pageSize)),currentPage=Math.min(page,pageCount);
 const visible=matches.slice((currentPage-1)*pageSize,currentPage*pageSize);
 const groups=new Map<string,Lesson[]>();
 for(const record of visible){const group=groups.get(record.date)||[];group.push(record);groups.set(record.date,group);}
 const teachers=[...new Set([...config.teachers,...records.map(r=>r.teacher)])];
 const classes=[...new Set([...(filters.grade?classOptions[filters.grade as Grade]:grades.flatMap(g=>classOptions[g])),...records.filter(r=>!filters.grade||(r.grade||inferGrade(r.className))===filters.grade).map(r=>r.className)])];
 function change(key:keyof CourseFilters,value:string){setFilters(f=>({...f,[key]:value,...(key==='grade'?{className:''}:{})}));setPage(1);}
 function reset(){setFilters(emptyCourseFilters);setPage(1);}
 function turnPage(next:number){setPage(next);resultsRef.current?.scrollIntoView({behavior:'smooth',block:'start'});}
 return <section className="card courses-card" aria-label="已登记课程列表">
  <div className="card-heading"><h2><CalendarDays size={18}/>课程记录</h2><div className="course-filter-actions"><button className="text-button course-filter-toggle" aria-expanded={filtersOpen} aria-controls="course-filter-fields" onClick={()=>setFiltersOpen(!filtersOpen)}>筛选{activeFilters?`（${activeFilters}）`:''}<ChevronDown size={14}/></button><button className="text-button" onClick={reset}>重置筛选</button></div></div>
  <div id="course-filter-fields" className={`course-filter-fields${filtersOpen?' open':''}`}>
  <div className="fields three">
   <label><span>年级</span><SelectField aria-label="查看年级" value={filters.grade} onValueChange={value=>change('grade',value)}><option value="">全部年级</option>{grades.map(g=><option key={g}>{g}</option>)}</SelectField></label>
   <label><span>班级</span><SelectField aria-label="查看班级" value={filters.className} onValueChange={value=>change('className',value)}><option value="">全部班级</option>{classes.map(c=><option key={c}>{c}</option>)}</SelectField></label>
   <label><span>教师</span><SelectField aria-label="查看教师" value={filters.teacher} onValueChange={value=>change('teacher',value)}><option value="">全部教师</option>{teachers.map(t=><option key={t}>{t}</option>)}</SelectField></label>
  </div>
  <div className="fields three course-search-fields">
   <label><span>开始日期</span><input aria-label="查看开始日期" type="date" value={filters.from} max={filters.to||undefined} onChange={e=>change('from',e.target.value)}/></label>
   <label><span>结束日期</span><input aria-label="查看结束日期" type="date" min={filters.from} value={filters.to} onChange={e=>change('to',e.target.value)}/></label>
   <label><span>实验课题</span><div className="course-search"><Search size={15}/><input aria-label="搜索实验课题" type="search" maxLength={120} placeholder="输入课题关键词" value={filters.query} onChange={e=>change('query',e.target.value)}/></div></label>
  </div>
  </div>
  {invalidDate&&<p className="alert" role="alert">开始日期不能晚于结束日期，请调整日期范围。</p>}
  <div className="course-count" ref={resultsRef} aria-live="polite"><p>共 <strong>{matches.length}</strong> 堂已登记课程</p><button className="text-button" onClick={()=>{setFilters({...emptyCourseFilters,from:today(),to:today()});setPage(1);}}>只看今天</button></div>
  {matches.length?<>
   <table className="courses-table"><caption className="sr-only">已登记实验课程，按上课日期从近到远、同日节次从早到晚排列</caption><colgroup><col className="period-col"/><col className="class-col"/><col className="topic-col"/><col className="teacher-col"/><col className="room-col"/><col className="action-col"/></colgroup><thead><tr><th scope="col">节次</th><th scope="col">班级</th><th scope="col">实验课题</th><th scope="col">教师</th><th scope="col">地点 / 类型</th><th scope="col"><span className="sr-only">操作</span></th></tr></thead>
    {[...groups].map(([date,rows])=><tbody key={date}><tr className="course-date"><th scope="rowgroup" colSpan={6}><span>{dateLabel(date)}</span><small>{date.slice(0,4)}年</small>{date===today()&&<em>今天</em>}</th></tr>{rows.map(r=><tr className="course-row" key={r.id}><td data-label="节次">{r.period}</td><td data-label="班级"><strong>{r.className}</strong><small className="course-grade">{r.grade||inferGrade(r.className)||'历史记录'}</small></td><td className="course-topic" data-label="实验课题"><button onClick={()=>onOpen(r.id)}>{r.topic}</button></td><td data-label="教师">{r.teacher}</td><td data-label="地点 / 类型">{r.room}<small className="course-grade">{r.experimentType||'类型未标注'}</small></td><td className="course-open"><button className="text-button" aria-label={`查看 ${r.date} ${r.period} ${r.className} ${r.topic}`} onClick={()=>onOpen(r.id)}>查看详情<ChevronRight size={14}/></button></td></tr>)}</tbody>)}
   </table>
   <div className="course-pagination"><span>显示 {(currentPage-1)*pageSize+1}–{Math.min(currentPage*pageSize,matches.length)} 堂</span><div><button className="icon-button" aria-label="上一页课程" disabled={currentPage===1} onClick={()=>turnPage(currentPage-1)}><ChevronLeft size={18}/></button><span>{currentPage} / {pageCount}</span><button className="icon-button" aria-label="下一页课程" disabled={currentPage===pageCount} onClick={()=>turnPage(currentPage+1)}><ChevronRight size={18}/></button></div></div>
  </>:<div className="empty course-empty"><ClipboardPen size={30}/><h3>{records.length?'没有找到符合条件的课程':'还没有登记课程'}</h3><p>{records.length?'试试调整日期、班级或课题关键词。':'保存第一堂实验课后，就能在这里查看。'}</p><button className="button secondary" onClick={records.length?reset:onRegister}>{records.length?'清除筛选':'去登记课程'}</button></div>}
 </section>;
}

export function CourseDetail({record:r}:{record:Lesson}){
 const metadata = [
  ['上课日期',r.date], ['上课节次',r.period],
  ['年级班级',`${r.grade||inferGrade(r.className)||'历史记录'} · ${r.className}`],
  ['上课教师',r.teacher], ['实验地点',r.room], ['实验类型',r.experimentType||'未标注'],
 ];
 if(r.equipmentSource!==undefined)metadata.push(['实验器材来源',r.equipmentSource||'待补填']);
 metadata.push(['仪器归还',r.returned]);
 return <div className="course-detail"><h3>{r.topic}</h3><dl className="course-meta">{metadata.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><dl className="course-content">{[['实验核心知识点',r.knowledge],['使用仪器及器材',r.materials],['实验现象与数据记录',r.observations],['实验结论',r.conclusion],['实验效果与学习反馈',r.feedback],['设备损耗情况',r.damage]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value.trim()||'未填写'}</dd></div>)}</dl></div>;
}
