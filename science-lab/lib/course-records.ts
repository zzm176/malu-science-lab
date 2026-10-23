import { inferGrade } from './curriculum';
import { periods,type Lesson } from './lab';

export type CourseFilters={grade:string;className:string;teacher:string;from:string;to:string;query:string};
export const emptyCourseFilters:CourseFilters={grade:'',className:'',teacher:'',from:'',to:'',query:''};

export function findCourses(records:Lesson[],filters:CourseFilters){
 const query=filters.query.trim().toLocaleLowerCase();
 return records.filter(r=>!r.deleted&&
  (!filters.grade||(r.grade||inferGrade(r.className))===filters.grade)&&
  (!filters.className||r.className===filters.className)&&
  (!filters.teacher||r.teacher===filters.teacher)&&
  (!filters.from||r.date>=filters.from)&&(!filters.to||r.date<=filters.to)&&
  (!query||r.topic.toLocaleLowerCase().includes(query))
 ).sort((a,b)=>b.date.localeCompare(a.date)||periods.indexOf(a.period)-periods.indexOf(b.period)||a.className.localeCompare(b.className,'zh-CN',{numeric:true})||a.id.localeCompare(b.id));
}
