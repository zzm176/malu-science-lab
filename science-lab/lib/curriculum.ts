// 课题逐项核对自用户提供的教科版三至六年级上册教材目录。
// 只保留课题目录，不发布课本原文、图片或整本PDF。
export const grades=['三年级','四年级','五年级','六年级'] as const;
export type Grade=typeof grades[number];
export type Unit={name:string;topics:string[]};
export const curriculum:Record<Grade,Unit[]>={
 '三年级':[
  {name:'第一单元 · 天气',topics:['我们关心天气','认识气温计','测量气温','测量降水量','观测风','观察云','天气预报','天气的影响']},
  {name:'第二单元 · 水',topics:['水到哪里去了','水珠从哪里来','水沸腾了','水结冰了','冰熔化了','水能溶解多少物质','加快溶解','用水分离']},
  {name:'第三单元 · 物体的运动',topics:['运动和位置','各种各样的运动','直线运动和曲线运动','相同距离比快慢','相同时间比快慢','运动和能量','设计和制作“过山车”','测试“过山车”']},
 ],
 '四年级':[
  {name:'第一单元 · 空气',topics:['感受空气','空气能占据空间吗','空气占据的空间会改变吗','空气有质量吗','空气流动有力量','我们来做“热气球”','风的成因','自制打气筒']},
  {name:'第二单元 · 呼吸与消化',topics:['我们的呼吸与消化','认识呼吸器官','呼吸的变化','测量肺活量','口腔里的消化','胃和小肠里的消化','食物在身体里的旅行','呵护我们的器官']},
  {name:'第三单元 · 声音',topics:['声音是怎样产生的','声音的强弱','声音的高低','乐器的声音变化','设计我们的乐器','改进我们的乐器','声音的传播','保护听力']},
 ],
 '五年级':[
  {name:'第一单元 · 微小世界',topics:['研究放大镜','怎样放得更大','用简易显微镜观察','用光学显微镜观察','观察细胞','观察水中的微小生物','微生物与人类']},
  {name:'第二单元 · 工具与技术',topics:['各种各样的工具','独轮车省力的秘密','制作独轮车','巧用斜面','妙用滑轮','给小车安装方向盘','社会发展与工具和技术']},
  {name:'第三单元 · 运动和力',topics:['拆解我的小车模型','用重物驱动小车','用弹力驱动小车','测量力的大小','摩擦力的比较','制作“月球小车”','评价“月球小车”']},
  {name:'第四单元 · 地球表面的变化',topics:['地球的表面','火山喷发对地表的作用','地震对地表的作用','地球表面的岩石','岩石的类别与变化','水对地表的作用','风对地表的作用']},
 ],
 '六年级':[
  {name:'第一单元 · 微小世界（五年级）',topics:['研究放大镜','怎样放得更大','用简易显微镜观察','用光学显微镜观察','观察细胞','观察水中的微小生物','微生物与人类']},
  {name:'第二单元 · 工具与技术（五年级）',topics:['各种各样的工具','独轮车省力的秘密','制作独轮车','巧用斜面','妙用滑轮','给小车安装方向盘','社会发展与工具和技术']},
  {name:'第一单元 · 健康生活',topics:['生长发育的信息','食物中的营养','营养要均衡','身体的“总指挥”','睡眠要充足','管理我们的情绪','制订健康生活计划']},
  {name:'第二单元 · 光',topics:['怎样能看到物体','光是怎样传播的','光能穿透物体吗','光的反射现象','设计潜望镜','制作潜望镜','制造彩虹']},
  {name:'第三单元 · 地球的运动',topics:['利用地球模型来研究','昼夜交替的解释','地球如何自转','哪里先迎来黎明','影长的四季变化','地球的公转','四季变化']},
  {name:'第四单元 · 计量时间',topics:['时间在流逝','用水计量时间','做个水钟','改进水钟','机械摆钟','制作钟摆','时间与变化']},
 ],
};
export const classOptions:Record<Grade,string[]>={
 '三年级':Array.from({length:6},(_,i)=>`${127+i}班`),
 '四年级':Array.from({length:6},(_,i)=>`${121+i}班`),
 '五年级':Array.from({length:6},(_,i)=>`${115+i}班`),
 '六年级':Array.from({length:7},(_,i)=>`${108+i}班`),
};
export function inferGrade(className:string):Grade|''{
 const n=Number(className.match(/^(\d{3})班$/)?.[1]);
 return n>=108&&n<=114?'六年级':n>=115&&n<=120?'五年级':n>=121&&n<=126?'四年级':n>=127&&n<=132?'三年级':'';
}
export function validSelection(grade:string,className:string,topic:string){
 if(!grades.includes(grade as Grade))return false;
 return classOptions[grade as Grade].includes(className)&&curriculum[grade as Grade].some(u=>u.topics.includes(topic));
}

export type TopicHistoryRecord={
 className:string;topic:string;date:string;period:string;deleted?:boolean;updatedAt?:string;id?:string;
};
export type TopicSuggestion={
 status:'invalid'|'first'|'next'|'complete'|'unmatched';topic:string;previousTopic:string;
};
const periodNumber=(period:string)=>Number(period.match(/\d+/)?.[0]||0);

export function suggestNextTopic(records:readonly TopicHistoryRecord[],grade:string,className:string):TopicSuggestion{
 if(!grades.includes(grade as Grade)||!classOptions[grade as Grade].includes(className))return {status:'invalid',topic:'',previousTopic:''};
 const topics=curriculum[grade as Grade].flatMap(unit=>unit.topics);
 const latest=[...records]
  .filter(record=>!record.deleted&&record.className===className)
  .sort((a,b)=>a.date.localeCompare(b.date)||periodNumber(a.period)-periodNumber(b.period)||(a.updatedAt||'').localeCompare(b.updatedAt||'')||(a.id||'').localeCompare(b.id||''))
  .at(-1);
 if(!latest)return {status:'first',topic:topics[0]||'',previousTopic:''};
 const index=topics.indexOf(latest.topic);
 if(index<0)return {status:'unmatched',topic:'',previousTopic:latest.topic};
 if(index===topics.length-1)return {status:'complete',topic:'',previousTopic:latest.topic};
 return {status:'next',topic:topics[index+1],previousTopic:latest.topic};
}
