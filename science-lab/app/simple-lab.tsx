'use client';
import { useEffect,useMemo,useRef,useState,type FormEvent,type ReactNode } from 'react';
import SelectField from './select-field';
import { FlaskConical,ClipboardPen,Download,Cloud,Check,ChevronRight,FileSpreadsheet,RefreshCw,X,Pencil,Trash2,AlertCircle,LogOut,CalendarDays } from 'lucide-react';
import { defaults,periods,experimentTypes,equipmentSources,equipmentReturnStatuses,today,type Lesson,type LessonFields,type Settings } from '@/lib/lab';
import { equipmentNoticeIds } from '@/lib/equipment-loans';
import { grades,curriculum,classOptions,inferGrade,suggestNextTopic,type Grade,type TopicSuggestion } from '@/lib/curriculum';
import { selectTopic,fillMissingTeaching,getTeachingContent } from '@/lib/teaching-content';
import { slotConflicts } from '@/lib/conflicts';
import CourseRecords,{CourseDetail} from './course-records';
type View='register'|'courses'|'export';
type User={id:string;name:string;isAdmin:boolean};
type Data={records:Lesson[];config:Settings;user:User;equipmentLoans?:boolean};
type Filters={grade:string;className:string;teacher:string;from:string;to:string};
const emptyFilters:Filters={grade:'',className:'',teacher:'',from:'',to:''};
function blankForm(config:Settings,teacher='',grade:Grade|''=''):LessonFields{
 return {teacher,date:today(),period:'第1节',grade,className:'',room:'',experimentType:'',topic:'',materials:'',knowledge:'',observations:'',conclusion:'',feedback:'',returned:'已全部归还',damage:'无'};
}
type RequiredField={key:keyof LessonFields;label:string;select?:boolean};
const requiredFields:RequiredField[]=[
 {key:'teacher',label:'上课教师',select:true},
 {key:'date',label:'上课日期'},
 {key:'period',label:'上课节次',select:true},
 {key:'room',label:'实验地点',select:true},
 {key:'experimentType',label:'实验类型',select:true},
 {key:'grade',label:'年级',select:true},
 {key:'className',label:'授课班级',select:true},
 {key:'topic',label:'实验课题',select:true},
 {key:'knowledge',label:'实验核心知识点'},
 {key:'conclusion',label:'实验结论'},
 {key:'materials',label:'使用仪器及器材'},
 {key:'equipmentSource',label:'实验器材来源',select:true},
 {key:'returned',label:'仪器归还情况',select:true},
 {key:'damage',label:'设备损耗情况'},
 {key:'observations',label:'实验现象与数据记录'},
 {key:'feedback',label:'实验效果与学习反馈'},
];
const fieldLabels=Object.fromEntries(requiredFields.map(field=>[field.key,field.label])) as Record<keyof LessonFields,string>;
const fieldSelects=Object.fromEntries(requiredFields.map(field=>[field.key,!!field.select])) as Record<keyof LessonFields,boolean>;
function missingFields(form:LessonFields,equipmentLoans:boolean){
 return requiredFields.filter(field=>{
  if(field.key==='equipmentSource'&&!equipmentLoans)return false;
  return !String(form[field.key]??'').trim();
 }).map(field=>field.key);
}
function Modal({title,children,onClose,className=''}:{title:string;children:ReactNode;onClose:()=>void;className?:string}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{ref.current?.showModal();return()=>ref.current?.close();},[]);
 return <dialog className={`modal ${className}`} ref={ref} onCancel={e=>{e.preventDefault();onClose();}}><header><h2>{title}</h2><button type="button" className="icon-button" aria-label="关闭" onClick={onClose}><X size={20}/></button></header>{children}</dialog>;
}
async function write(path:string,body:unknown,method='POST'){
 const res=await fetch(path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const data=await res.json() as {error?:string};if(!res.ok)throw Object.assign(new Error(data.error||'操作未完成，请重试。'),{status:res.status});return data;
}
export default function SimpleLab(){
 const [data,setData]=useState<Data|null>(null),[loading,setLoading]=useState(true),[login,setLogin]=useState(false),[connectionError,setConnectionError]=useState('');
 const [view,setView]=useState<View>('register'),[toast,setToast]=useState('');
 const [form,setForm]=useState<LessonFields>(blankForm(defaults)),[editing,setEditing]=useState<Lesson|null>(null),[saving,setSaving]=useState(false),[formError,setFormError]=useState('');
 const [topicProgressNote,setTopicProgressNote]=useState('');
 const [attemptedSave,setAttemptedSave]=useState(false);
 const [filters,setFilters]=useState<Filters>(emptyFilters),[exporting,setExporting]=useState(''),[showTeachers,setShowTeachers]=useState(false),[openCourse,setOpenCourse]=useState('');
 const [draftReady,setDraftReady]=useState(false),[restored,setRestored]=useState(false),[dirty,setDirty]=useState(false);
 const formRef=useRef<HTMLFormElement>(null),firstLoad=useRef(true),restoredFor=useRef('');
 const config=data?.config||defaults,records=data?.records||[];
 const equipmentLoans=!!data?.equipmentLoans;
 const selfPrepared=form.equipmentSource==='自己准备';
 const missing=missingFields(form,equipmentLoans);
 const hasError=(key:keyof LessonFields)=>attemptedSave&&missing.includes(key);
 const mark=(key:keyof LessonFields)=>hasError(key)?'has-error':'';
 const fieldError=(key:keyof LessonFields)=>hasError(key)?<p className="field-error">请{fieldSelects[key]?'选择':'填写'}{fieldLabels[key]}。</p>:null;
 const returnOptions=equipmentLoans
  ? selfPrepared?['无需归还']:form.equipmentSource?equipmentReturnStatuses:[...equipmentReturnStatuses,'无需归还']
  : ['已全部归还','部分未归还','无需归还'];
 const noticeIds=useMemo(()=>data?.equipmentLoans?equipmentNoticeIds(data.records):null,[data]);
 const detailRecord=records.find(r=>r.id===openCourse);
 function switchView(next:View){setView(next);if(window.location.hash!==`#${next}`)window.history.pushState(null,'',`#${next}`);}
 useEffect(()=>{const readView=()=>{const hash=window.location.hash.slice(1);setView(hash==='courses'||hash==='export'?hash:'register');};readView();window.addEventListener('hashchange',readView);return()=>window.removeEventListener('hashchange',readView);},[]);
 const periodConflicts=Object.fromEntries(periods.map(period=>[period,slotConflicts(records,form,period,editing?.id)]));
 const activeConflicts=periodConflicts[form.period]||[];
 async function refresh(){
  try{const res=await fetch('/api/lab',{cache:'no-store'});if(res.status===401){setLogin(true);setData(null);return;}
   const next=await res.json() as Data&{error?:string};if(!res.ok)throw new Error(next.error||'暂时无法连接云端。');
   if(firstLoad.current){firstLoad.current=false;let teacher='',grade:Grade|''='';try{teacher=localStorage.getItem('lab-default-teacher')||'';const g=localStorage.getItem('lab-default-grade')||'';if(grades.includes(g as Grade))grade=g as Grade;}catch{}setForm(blankForm(next.config,next.config.teachers.includes(teacher)?teacher:'',grade));}
   setData(next);setLogin(false);setConnectionError('');
  }catch(e){setConnectionError((e as Error).message);}finally{setLoading(false);}
 }
 useEffect(()=>{refresh();const timer=setInterval(()=>{if(document.visibilityState==='visible')refresh();},30000);window.addEventListener('focus',refresh);return()=>{clearInterval(timer);window.removeEventListener('focus',refresh);};},[]);
 useEffect(()=>{if(!data||restoredFor.current===data.user.id)return;restoredFor.current=data.user.id;try{const saved=localStorage.getItem('lab-simple-draft-'+data.user.id);if(saved){const d=JSON.parse(saved);const restoredForm={...blankForm(data.config),...d.form};if(!d.editing&&d.locationSelectionVersion!==1&&restoredForm.room!=='教室')restoredForm.room='';setForm(d.teachingDefaultsVersion===1?restoredForm:fillMissingTeaching(restoredForm));setEditing(d.editing||null);setRestored(true);setDirty(true);}}catch{}setDraftReady(true);},[data]);
 useEffect(()=>{if(data&&!editing)setForm(f=>f.teacher&&!data.config.teachers.includes(f.teacher)?{...f,teacher:''}:f);},[data?.config.teachers.join('|'),editing?.id]);
 useEffect(()=>{if(!data||!draftReady||!dirty)return;try{localStorage.setItem('lab-simple-draft-'+data.user.id,JSON.stringify({form,editing,teachingDefaultsVersion:1,locationSelectionVersion:1}));}catch{}},[form,editing,dirty,draftReady,data?.user.id]);
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty]);
 useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(''),5000);return()=>clearTimeout(timer);},[toast]);
 const notify=(text:string)=>setToast(text);
 function update<K extends keyof LessonFields>(field:K,value:LessonFields[K]){setDirty(true);setForm(f=>({...f,[field]:value}));setFormError('');}
 function changeEquipmentSource(equipmentSource: NonNullable<LessonFields['equipmentSource']>){
  setDirty(true);
  setFormError('');
  setForm(previous=>({
   ...previous,
   equipmentSource,
   returned:equipmentSource==='自己准备'?'无需归还':previous.returned==='无需归还'?'已全部归还':previous.returned,
   damage:equipmentSource==='自己准备'?'无':previous.damage,
  }));
 }
 function changeGrade(value:string){setDirty(true);setTopicProgressNote('');setForm(f=>({...f,grade:value as Grade|'',className:'',topic:'',knowledge:'',conclusion:''}));setFormError('');}
 function progressMessage(className:string,suggestion:TopicSuggestion){
  if(suggestion.status==='first')return `${className}暂无历史登记，已自动选择本册第一课“${suggestion.topic}”。`;
  if(suggestion.status==='next')return `根据${className}最近登记的“${suggestion.previousTopic}”，已自动选择下一课“${suggestion.topic}”。`;
  if(suggestion.status==='complete')return `${className}最近登记的是本册最后一课“${suggestion.previousTopic}”，请确认是否已完成本册课程。`;
  if(suggestion.status==='unmatched')return `${className}最近登记的“${suggestion.previousTopic}”不在当前教材目录中，请手动选择本次课题。`;
  return '';
 }
 function changeClass(value:string){
  setDirty(true);setFormError('');
  if(editing){setTopicProgressNote('');setForm(f=>({...f,className:value}));return;}
  const grade=form.grade as Grade|'';
  const suggestion=grade&&value?suggestNextTopic(records,grade,value):null;
  setTopicProgressNote(suggestion?progressMessage(value,suggestion):'');
  setForm(f=>{const next={...f,className:value,topic:'',knowledge:'',conclusion:''};return suggestion?.topic?selectTopic(next,suggestion.topic):next;});
 }
 function changeTopic(value:string){setDirty(true);setTopicProgressNote('');setForm(f=>selectTopic(f,value));setFormError('');}
 function clearDraft(){try{if(data)localStorage.removeItem('lab-simple-draft-'+data.user.id);}catch{}setDirty(false);setRestored(false);}
 function resetForm(keepTeacher=true){setForm(blankForm(config,keepTeacher?form.teacher:'',form.grade as Grade|''));setEditing(null);setTopicProgressNote('');setFormError('');setAttemptedSave(false);clearDraft();}
 async function save(e:FormEvent){
  e.preventDefault();setFormError('');setAttemptedSave(true);
  if(missing.length){
   setFormError(`还有 ${missing.length} 项未填写：${missing.map(key=>fieldLabels[key]).join('、')}。已在下方用红字标出，补齐后才能保存。`);
   const first=formRef.current?.querySelector<HTMLElement>(`[aria-label="${fieldLabels[missing[0]]}"]`);
   first?.scrollIntoView({behavior:'smooth',block:'center'});
   first?.focus({preventScroll:true});
   return;
  }
  if(activeConflicts.length){setFormError('当前节次与已有登记冲突，请先核对上方提示并调整日期或节次。');return;}
  setSaving(true);
  try{await write('/api/records',{...form,...(editing?{id:editing.id,version:editing.version}:{})});
   try{localStorage.setItem('lab-default-teacher',form.teacher);localStorage.setItem('lab-default-grade',form.grade);}catch{}
   resetForm();await refresh();notify(editing?'修改已保存。':'登记已保存到云端。');
  }catch(e){setFormError((e as Error).message);if((e as Error&{status?:number}).status===409)await refresh();}finally{setSaving(false);}
 }
 function edit(r:Lesson){if(dirty&&!confirm('当前有尚未提交的内容，确认放弃并编辑这条记录？'))return;setEditing(r);setTopicProgressNote('');setForm(fillMissingTeaching<LessonFields>({...r,experimentType:r.experimentType||''}));setFormError('');setAttemptedSave(false);setRestored(false);setDirty(false);switchView('register');setTimeout(()=>formRef.current?.scrollIntoView({behavior:'smooth',block:'start'}),0);}
 async function remove(r:Lesson){if(!confirm(`确认删除 ${r.className} 的“${r.topic}”登记？`))return;try{await write('/api/records',{id:r.id,version:r.version},'DELETE');await refresh();if(editing?.id===r.id)resetForm();notify('登记已删除。');}catch(e){notify((e as Error).message);}}
 const selectedGrade=form.grade as Grade|'';
 const legacyClass=!!editing&&!!form.className&&(!selectedGrade||!classOptions[selectedGrade]?.includes(form.className));
 const legacyTopic=!!editing&&!!form.topic&&(!selectedGrade||!curriculum[selectedGrade]?.some(u=>u.topics.includes(form.topic)));
 const selectedRecords=records.filter(r=>(!filters.grade||(r.grade||inferGrade(r.className))===filters.grade)&&(!filters.className||r.className===filters.className)&&(!filters.teacher||r.teacher===filters.teacher)&&(!filters.from||r.date>=filters.from)&&(!filters.to||r.date<=filters.to));
 const selectedNoticeCount=noticeIds?selectedRecords.filter(record=>noticeIds.has(record.id)).length:selectedRecords.length;
 const unclassifiedCount=equipmentLoans?selectedRecords.filter(record=>!record.equipmentSource).length:0;
 function filter<K extends keyof Filters>(key:K,value:Filters[K]){setFilters(f=>({...f,[key]:value,...(key==='grade'?{className:''}:{})}));}
 const exportClasses=filters.grade?classOptions[filters.grade as Grade]:grades.flatMap(g=>classOptions[g]);
 const oldClasses=[...new Set(records.map(r=>r.className))].filter(c=>!grades.some(g=>classOptions[g].includes(c)));
 async function exportFile(type:'summary'|'detail'|'notice'|'bundle'){
  if(filters.from&&filters.to&&filters.from>filters.to){notify('开始日期不能晚于结束日期。');return;}
  setExporting(type);
  try{const res=await fetch('/api/export?'+new URLSearchParams({...filters,type}));if(!res.ok){const d=await res.json() as {error?:string};throw new Error(d.error||'导出失败。');}
   const url=URL.createObjectURL(await res.blob()),a=document.createElement('a');a.href=url;a.download=type==='summary'?'实验室使用登记表.xlsx':type==='detail'?'实验记录单.xlsx':type==='notice'?'实验通知单.docx':'实验登记材料.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);notify('文件已生成，正在下载。');
  }catch(e){notify((e as Error).message);}finally{setExporting('');}
 }
 return <div className="site"><header className="site-header"><div className="header-inner"><a className="brand" href="#" onClick={e=>{e.preventDefault();switchView('register');}}><span className="brand-icon"><FlaskConical size={24}/></span><div><strong>实验室使用登记</strong><small>{config.school} · 科学组</small></div></a><nav className="main-nav" aria-label="主要功能"><button className={view==='register'?'active':''} aria-current={view==='register'?'page':undefined} onClick={()=>switchView('register')}><ClipboardPen size={17}/>实验登记</button><button className={view==='courses'?'active':''} aria-current={view==='courses'?'page':undefined} onClick={()=>switchView('courses')}><CalendarDays size={17}/>已登记课程</button><button className={view==='export'?'active':''} aria-current={view==='export'?'page':undefined} onClick={()=>switchView('export')}><Download size={17}/>表格导出</button></nav><div className="header-status"><span className={connectionError?'offline':''}><Cloud size={15}/>{loading?'连接中':connectionError?'待重连':data?'云端已连接':'请先登录'}</span>{data&&<button className="icon-button" aria-label="刷新记录" onClick={refresh}><RefreshCw size={15}/></button>}</div></div></header>
 <main className="main">
  {connectionError&&<div className="alert" role="alert"><AlertCircle size={17}/><span>{connectionError}</span><button type="button" onClick={refresh}>重新连接</button></div>}
  {loading?<div className="loading"><FlaskConical size={32}/><p>正在打开登记表…</p></div>:login?<section className="login"><span className="brand-icon"><FlaskConical size={28}/></span><h1>实验室使用登记</h1><p>登录后登记课程，按学校模板导出表格。</p><a className="button primary" href="/signin-with-chatgpt?return_to=%2F" target="_top">登录并进入 <ChevronRight size={16}/></a><small>此网站目前为私密访问，需要获得访问权限。</small></section>:!data?<section className="login"><h1>暂时无法打开登记表</h1><button className="button primary" onClick={refresh}>重新连接</button></section>:<>
  <div className="page-title"><div><span className="eyebrow">{view==='register'?'课后随手记，材料自动整理':view==='courses'?'每一堂实验课，都有迹可查':'沿用学校原表格格式'}</span><h1>{view==='register'?'实验室使用登记':view==='courses'?'已登记课程':'导出登记表格'}</h1><p>{view==='register'?'选择年级、班级和课题，完成一次登记。':view==='courses'?'按日期查看课程，快速查找每一次实验登记。':'按所选记录导出登记表、记录单和实验通知单。'}</p></div><span className="semester">教科版科学</span></div>
  {view==='register'?<>
  <form className="card register-form" ref={formRef} onSubmit={save} noValidate>
   <div className="card-heading"><h2><ClipboardPen size={18}/>{editing?'修改登记':'上课信息'}</h2>{editing&&<button className="text-button" type="button" onClick={()=>{if(!dirty||confirm('确认放弃当前修改？'))resetForm();}}>取消修改</button>}</div>
   {restored&&<div className="draft-note">已恢复本机上次未提交的内容。<button type="button" onClick={()=>resetForm()}>重新填写</button></div>}
   <div className="fields three">
    <div className={`teacher-field ${mark('teacher')}`}><div className="field-label"><label htmlFor="teacher">上课教师 <em>*</em></label>{data.user.isAdmin&&<button type="button" className="text-button teacher-maintain" onClick={()=>setShowTeachers(true)}>教师姓名</button>}</div><SelectField id="teacher" aria-label="上课教师" aria-invalid={hasError('teacher')} className={mark('teacher')} value={form.teacher} onValueChange={value=>update('teacher',value)} required><option value="">请选择教师</option>{config.teachers.map(t=><option key={t}>{t}</option>)}{editing&&form.teacher&&!config.teachers.includes(form.teacher)&&<option>{form.teacher}</option>}</SelectField>{fieldError('teacher')}</div>
    <label className={mark('date')||undefined}><span>上课日期 <em>*</em></span><input className={mark('date')||undefined} aria-label="上课日期" type="date" required max={today()} value={form.date} onChange={e=>update('date',e.target.value)}/>{fieldError('date')}</label>
    <label className={`${activeConflicts.length?'has-conflict':''} ${mark('period')}`}><span>上课节次 <em>*</em></span><SelectField className={activeConflicts.length?'has-conflict':mark('period')} aria-label="上课节次" aria-invalid={activeConflicts.length>0} aria-describedby={activeConflicts.length?'slot-conflicts':undefined} value={form.period} onValueChange={value=>update('period',value as LessonFields['period'])}>{periods.map(p=><option key={p} value={p}>{p}{periodConflicts[p].length?'（冲突）':''}</option>)}</SelectField>{fieldError('period')}</label>
   </div>
   <div className="fields two">
    <label className={mark('room')||undefined}><span>实验地点 <em>*</em></span><SelectField aria-label="实验地点" aria-describedby="location-check-note" aria-invalid={hasError('room')} className={mark('room')} required disabled={!form.date||!form.period} value={form.room?(form.room==='教室'?'教室':'实验室'):''} onValueChange={value=>update('room',!value?'':value==='教室'?'教室':config.rooms[0])}><option value="">请选择上课地点</option><option value="实验室">实验室</option><option value="教室">教室</option></SelectField>{fieldError('room')}</label>
    <label className={mark('experimentType')||undefined}><span>实验类型 <em>*</em></span><SelectField aria-label="实验类型" required aria-invalid={hasError('experimentType')} className={mark('experimentType')} value={form.experimentType} onValueChange={value=>update('experimentType',value as LessonFields['experimentType'])}><option value="">请选择实验类型</option>{experimentTypes.map(type=><option key={type} value={type}>{type}</option>)}</SelectField>{fieldError('experimentType')}</label>
    {form.room&&form.room!=='教室'&&config.rooms.length>1&&<label className="span-two"><span>实验室</span><SelectField aria-label="实验室" value={form.room} onValueChange={value=>update('room',value)}>{config.rooms.map(r=><option key={r}>{r}</option>)}</SelectField></label>}
   </div>
   <p id="location-check-note" className="field-note" aria-live="polite">{!form.date||!form.period?'请先填写上课日期和节次，再选择上课地点。':!form.room?'请先选择上课地点，再检查当前时段是否冲突。':form.room==='教室'?'已按教室上课核对：不同班级可同时使用各自教室，仍需核对教师和班级节次。':'已按所选实验室核对：检查实验室占用，同时核对教师和班级节次。'}</p>
   {activeConflicts.length>0&&<div className="slot-conflicts" id="slot-conflicts" role="alert"><div><AlertCircle size={17}/><strong>{form.date} {form.period} · {form.room}存在冲突</strong></div><ul>{activeConflicts.map(({record,reasons})=><li key={record.id}><span>{record.teacher} · {record.className} · {record.room}</span><p>{record.topic}</p><small>{reasons.join('、')}</small></li>)}</ul><p>请核对上课地点、教师、班级和节次，冲突解决后才能保存。</p></div>}
   <div className="fields two">
    <label className={mark('grade')||undefined}><span>年级 <em>*</em></span><SelectField aria-label="年级" required aria-invalid={hasError('grade')} className={mark('grade')} value={form.grade} onValueChange={value=>changeGrade(value)}><option value="">请选择年级</option>{grades.map(g=><option key={g} value={g}>{g}</option>)}</SelectField>{fieldError('grade')}</label>
    <label className={mark('className')||undefined}><span>授课班级 <em>*</em></span><SelectField aria-label="授课班级" required aria-invalid={hasError('className')} className={mark('className')} disabled={!selectedGrade&&!legacyClass} value={form.className} onValueChange={value=>changeClass(value)}><option value="">{selectedGrade?'请选择班级':'请先选择年级'}</option>{selectedGrade&&classOptions[selectedGrade].map(c=><option key={c}>{c}</option>)}{legacyClass&&<option value={form.className}>{form.className}（原登记）</option>}</SelectField>{fieldError('className')}</label>
    <label className={`span-two ${mark('topic')}`}><span>实验课题 <em>*</em></span><SelectField aria-label="实验课题" aria-describedby={topicProgressNote?'topic-progress-note':undefined} required aria-invalid={hasError('topic')} className={mark('topic')} disabled={!selectedGrade&&!legacyTopic} value={form.topic} onValueChange={value=>changeTopic(value)}><option value="">{selectedGrade?'请选择本次上课课题':'请先选择年级'}</option>{selectedGrade&&curriculum[selectedGrade].map(unit=><optgroup key={unit.name} label={unit.name}>{unit.topics.map((topic,i)=><option key={topic} value={topic}>{i+1}. {topic}</option>)}</optgroup>)}{legacyTopic&&<option value={form.topic}>{form.topic}（原登记）</option>}</SelectField>{fieldError('topic')}<small className="field-note" id={topicProgressNote?'topic-progress-note':undefined} aria-live="polite">{topicProgressNote|| (selectedGrade?`${selectedGrade} · ${curriculum[selectedGrade].reduce((n,u)=>n+u.topics.length,0)}个课题，按课本单元排列`:'选择年级后，班级和课题会自动对应。')}</small></label>
    {form.topic&&<section className="teaching-content span-two"><div className="teaching-heading"><h3>课题知识点与结论</h3><span>{getTeachingContent(form.grade,form.topic)?'自动带出 · 可修改':'按实际教学填写'}</span></div><p>以下为课题参考内容，请按实际教学调整。更换课题会更新这两项内容。</p><label className={mark('knowledge')||undefined}><span>实验核心知识点 <em>*</em></span><textarea className={mark('knowledge')||undefined} aria-label="实验核心知识点" aria-invalid={hasError('knowledge')} rows={2} maxLength={1800} value={form.knowledge} placeholder="填写本次教学的核心知识点" onChange={e=>update('knowledge',e.target.value)}/>{fieldError('knowledge')}</label><label className={mark('conclusion')||undefined}><span>实验结论 <em>*</em></span><textarea className={mark('conclusion')||undefined} aria-label="实验结论" aria-invalid={hasError('conclusion')} rows={2} maxLength={1800} value={form.conclusion} placeholder="根据本次教学填写结论" onChange={e=>update('conclusion',e.target.value)}/>{fieldError('conclusion')}</label></section>}
    <label className={`span-two ${mark('materials')}`}><span>使用仪器及器材 <em>*</em></span><textarea className={mark('materials')||undefined} aria-label="使用仪器及器材" aria-invalid={hasError('materials')} maxLength={1800} rows={2} placeholder="填写本次实际使用的器材，例如：烧杯、量筒、温度计" value={form.materials} onChange={e=>update('materials',e.target.value)}/>{fieldError('materials')}</label>
    <div className={`span-two fields ${equipmentLoans?'three':'two'} equipment-fields`}>
     {equipmentLoans&&<label className={mark('equipmentSource')||undefined}><span>实验器材来源 <em>*</em></span><SelectField aria-label="实验器材来源" required aria-invalid={hasError('equipmentSource')} className={mark('equipmentSource')} value={form.equipmentSource||''} onValueChange={value=>changeEquipmentSource(value as NonNullable<LessonFields['equipmentSource']>)}><option value="">请选择器材来源</option>{equipmentSources.map(source=><option key={source}>{source}</option>)}</SelectField>{fieldError('equipmentSource')}</label>}
     <label className={mark('returned')||undefined}><span>仪器归还情况 <em>*</em></span><SelectField aria-label="仪器归还情况" aria-invalid={hasError('returned')} className={mark('returned')} disabled={equipmentLoans&&selfPrepared} value={form.returned} onValueChange={value=>update('returned',value as LessonFields['returned'])}>
      {returnOptions.map(status=><option key={status}>{status}</option>)}
     </SelectField>{fieldError('returned')}</label>
     <label className={mark('damage')||undefined}><span>设备损耗情况 <em>*</em></span><input className={mark('damage')||undefined} aria-label="设备损耗情况" aria-invalid={hasError('damage')} readOnly={equipmentLoans&&selfPrepared} maxLength={800} value={form.damage} onChange={e=>update('damage',e.target.value)} placeholder="无损耗请填“无”"/>{fieldError('damage')}</label>
     {equipmentLoans&&form.equipmentSource==='仪器室'&&<small className="field-note span-two">同一套器材还要给其他班使用时，选“暂未归还”。归还后，把最后一次使用的登记标为“已全部归还”。</small>}
    </div>
   </div>
   <section className="experiment-results" aria-labelledby="experiment-results-heading"><div className="results-heading"><h3 id="experiment-results-heading">实验数据与反馈</h3><span>两项必填</span></div><p>请按本次课堂实际情况填写。没有测量数值时，可记录观察到的实验现象。</p>{([['observations','实验现象与数据记录','本次实际观察到的现象和测量数据。'],['feedback','实验效果与学习反馈','学生的学习情况和教学反馈。']] as const).map(([key,label,placeholder])=><label key={key} htmlFor={`lesson-${key}`} className={mark(key)||undefined}><span>{label} <em>*</em></span><textarea id={`lesson-${key}`} name={key} aria-label={label} required aria-invalid={hasError(key)} aria-describedby={hasError(key)?`${key}-error`:undefined} rows={3} maxLength={2400} value={form[key]} placeholder={placeholder} onChange={e=>update(key,e.target.value)}/>{hasError(key)?<p className="field-error" id={`${key}-error`}>请{fieldSelects[key]?'选择':'填写'}{fieldLabels[key]}。</p>:null}</label>)}</section>
   {formError&&<div className="alert" role="alert"><AlertCircle size={17}/>{formError}</div>}
   <div className="form-bottom"><span><Cloud size={15}/>{missing.length?`还有 ${missing.length} 项未填写（已用红字标出），补齐后才能保存`:'填写完整，可以保存'}</span><button className="button primary" disabled={saving||activeConflicts.length>0}><Check size={17}/>{saving?'正在保存…':editing?'保存修改':'保存登记'}</button></div>
  </form>
  <div className="card courses-entry"><div><h2>已登记 {records.length} 堂课程</h2><p>按日期查看课程，查找或补充实验记录。</p></div><button className="button secondary" onClick={()=>switchView('courses')}>查看已登记课程<ChevronRight size={16}/></button></div>
  </>:view==='courses'?<CourseRecords records={records} config={config} onOpen={setOpenCourse} onRegister={()=>switchView('register')}/>:<>
   <section className="card export-card"><div className="card-heading"><h2>选择导出范围</h2><button className="text-button" onClick={()=>setFilters(emptyFilters)}>重置筛选</button></div><div className="fields three"><label><span>年级</span><SelectField aria-label="导出年级" value={filters.grade} onValueChange={value=>filter('grade',value)}><option value="">全部年级</option>{grades.map(g=><option key={g}>{g}</option>)}</SelectField></label><label><span>班级</span><SelectField aria-label="导出班级" value={filters.className} onValueChange={value=>filter('className',value)}><option value="">全部班级</option>{exportClasses.map(c=><option key={c}>{c}</option>)}{!filters.grade&&oldClasses.length>0&&<optgroup label="历史登记班级">{oldClasses.map(c=><option key={c}>{c}</option>)}</optgroup>}</SelectField></label><label><span>教师</span><SelectField aria-label="导出教师" value={filters.teacher} onValueChange={value=>filter('teacher',value)}><option value="">全部教师</option>{[...new Set([...config.teachers,...records.map(r=>r.teacher)])].map(t=><option key={t}>{t}</option>)}</SelectField></label></div><div className="fields two"><label><span>开始日期</span><input aria-label="开始日期" type="date" value={filters.from} onChange={e=>filter('from',e.target.value)}/></label><label><span>结束日期</span><input aria-label="结束日期" type="date" min={filters.from} value={filters.to} onChange={e=>filter('to',e.target.value)}/></label></div><div className="range-count">当前范围共 <strong>{selectedRecords.length}</strong> 条登记<span>不选日期即导出全部时间</span></div>
    <div className="export-files"><div className="export-file"><span className="file-icon"><FileSpreadsheet size={24}/></span><div><h3>实验室使用登记表</h3><p>教师、日期、班级、课题及器材情况</p><small>地点、类型合并 · A4横向一页</small></div><button className="button secondary" disabled={!!exporting||!selectedRecords.length} onClick={()=>exportFile('summary')}><Download size={15}/>{exporting==='summary'?'生成中…':'导出'}</button></div><div className="export-file"><span className="file-icon warm"><ClipboardPen size={24}/></span><div><h3>实验记录单</h3><p>实验知识点、现象、结论及学习反馈</p><small>所有课程同一工作表 · 按时间连续打印</small></div><button className="button secondary" disabled={!!exporting||!selectedRecords.length} onClick={()=>exportFile('detail')}><Download size={15}/>{exporting==='detail'?'生成中…':'导出'}</button></div>
     <div className="export-file"><span className="file-icon warm"><ClipboardPen size={24}/></span><div><h3>实验通知单</h3><p>{equipmentLoans?`当前范围可导出 ${selectedNoticeCount} 张借用通知单`:'每条实验记录对应一张课前器材准备通知单'}</p><small>竖版 Word · 接收日期按课前第三个工作日填写</small></div><button className="button secondary" disabled={!!exporting||!selectedNoticeCount} onClick={()=>exportFile('notice')}><Download size={15}/>{exporting==='notice'?'生成中…':'导出'}</button></div>
    </div>
    {equipmentLoans&&<p className="export-note">每次仪器室借用只在首次使用的课程出单。筛选时请纳入该课程。{unclassifiedCount>0&&`当前有 ${unclassifiedCount} 条旧登记待补器材来源，补填为仪器室后会参与出单判断。`}</p>}
    {!selectedRecords.length&&<p className="no-records">当前范围没有登记，请先登记或调整筛选条件。</p>}
    <div className="export-bottom"><p>{selectedNoticeCount?'两份 Excel 和一份合并的实验通知单一起下载。':'当前范围的两份 Excel 一起下载。'}</p><button className="button primary" disabled={!!exporting||!selectedRecords.length} onClick={()=>exportFile('bundle')}><Download size={17}/>{exporting==='bundle'?'正在打包…':'全部材料打包导出'}</button></div>
   </section><p className="export-note">实验通知单按时间顺序合并在一个 Word 文件中，每张通知单单独成页。接收日期往前数三个工作日，跳过周末和国家法定节假日。器材数量及签名留待填写。单次最多500条。</p>
  </>}
  <footer><span>{config.school} · 科学实验室</span><a href="/signout-with-chatgpt?return_to=%2F" target="_top"><LogOut size={13}/>退出登录</a></footer>
  </>}
 </main>
 {detailRecord&&data&&<Modal title="课程登记详情" className="course-detail-modal" onClose={()=>setOpenCourse('')}><CourseDetail record={detailRecord}/>{(detailRecord.owner===data.user.id||data.user.isAdmin)&&<div className="course-detail-actions"><button className="text-button delete-course" onClick={()=>remove(detailRecord)}><Trash2 size={14}/>删除登记</button><button className="button primary" onClick={()=>{setOpenCourse('');edit(detailRecord);}}><Pencil size={15}/>修改登记</button></div>}</Modal>}
 {showTeachers&&data&&<TeacherNames config={config} onClose={()=>setShowTeachers(false)} onSave={async()=>{setShowTeachers(false);await refresh();notify('教师姓名已保存。');}}/>}
 {toast&&<div role="status" className="toast"><Check size={17}/>{toast}<button aria-label="关闭提示" onClick={()=>setToast('')}><X size={14}/></button></div>}
 </div>;
}
function TeacherNames({config,onClose,onSave}:{config:Settings;onClose:()=>void;onSave:()=>void}){
 const [names,setNames]=useState([...config.teachers]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function save(e:FormEvent){e.preventDefault();setBusy(true);try{await write('/api/settings',{...config,teachers:names});onSave();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <Modal title="填写五位教师的姓名" onClose={onClose}><form className="teacher-form" onSubmit={save}><p>填写一次，之后登记时直接选择。</p>{names.map((name,i)=><label key={i}><span>教师 {i+1}</span><input aria-label={`教师${i+1}姓名`} required maxLength={40} value={name} onChange={e=>setNames(names.map((n,j)=>i===j?e.target.value:n))}/></label>)}{error&&<div className="alert" role="alert">{error}</div>}<div className="teacher-buttons"><button type="button" className="button secondary" onClick={onClose}>取消</button><button className="button primary" disabled={busy}>{busy?'保存中…':'保存姓名'}</button></div></form></Modal>;
}
