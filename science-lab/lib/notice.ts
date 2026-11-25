import { Buffer } from 'node:buffer';
import { detailExcel, summaryExcel, unzip, zip } from './excel';
import { noticeTemplate } from './notice-template';
import type { Lesson } from './lab';

// 国务院办公厅公布的2025—2027年放假安排；周末按学校要求一律跳过，调休上班周末也不计入。
// https://www.forestry.gov.cn/c/www/szxx/594663.jhtml
// https://zwfw.gansu.gov.cn/huixian/zczx/tzgg/art/2025/art_715c16a75e4d4c289c295e77772c7274.html
// https://www.dxh.gov.cn/ZWGK/zc_zwgk/ZFWJ/TZGG/202611/t20261106_2875104.shtml
const holidayRanges: readonly [string, string][] = [
  ['2025-01-01', '2025-01-01'], ['2025-01-28', '2025-02-04'],
  ['2025-04-04', '2025-04-06'], ['2025-05-01', '2025-05-05'],
  ['2025-05-31', '2025-06-02'], ['2025-10-01', '2025-10-08'],
  ['2026-01-01', '2026-01-03'], ['2026-02-15', '2026-02-23'],
  ['2026-04-04', '2026-04-06'], ['2026-05-01', '2026-05-05'],
  ['2026-06-19', '2026-06-21'], ['2026-09-25', '2026-09-27'],
  ['2026-10-01', '2026-10-07'],
  ['2027-01-01', '2027-01-03'], ['2027-02-05', '2027-02-13'],
  ['2027-04-03', '2027-04-05'], ['2027-05-01', '2027-05-05'],
  ['2027-06-09', '2027-06-09'], ['2027-09-15', '2027-09-15'],
  ['2027-10-01', '2027-10-07'],
];

type ExportLesson = Omit<Lesson, 'period' | 'returned' | 'grade' | 'experimentType'> & {
  period: string;
  returned: string;
  grade?: string;
  experimentType?: string;
};

const escapeXml = (value: string) => value.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
}[char]!)).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');

export function proposedReceiptDate(lessonDate: string) {
  const day = new Date(`${lessonDate}T00:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== lessonDate) throw new Error('实验日期无效。');
  let remaining = 3;
  while (remaining > 0) {
    day.setUTCDate(day.getUTCDate() - 1);
    const date = day.toISOString().slice(0, 10);
    const year = day.getUTCFullYear();
    if (year < 2025 || year > 2027) throw new Error(`${year} 年法定节假日尚未配置，无法计算接收日期。`);
    const weekday = day.getUTCDay();
    if (weekday !== 0 && weekday !== 6 && !holidayRanges.some(([start, end]) => date >= start && date <= end)) remaining--;
  }
  return day.toISOString().slice(0, 10);
}

function materialNames(value: string) {
  const names = value.split(/[\n,，、;；]+/).map(name => name.trim()).filter(Boolean);
  return Array.from({ length: 7 }, (_, index) => index === 6 ? names.slice(6).join('、') : (names[index] || ''));
}

function filledDocument(template: string, record: ExportLesson, school: string) {
  let body = template;
  const values: Record<string, string> = {
    SCHOOL: school,
    TEACHER: record.teacher,
    CLASS: `${record.grade || ''}${record.className}`,
    DATE: record.date,
    PERIOD: record.period,
    ROOM: record.room,
    TYPE: record.experimentType || '',
    TOPIC: record.topic,
    RECEIVED: proposedReceiptDate(record.date),
  };
  materialNames(record.materials).forEach((name, index) => { values[`MATERIAL${index + 1}`] = name; });
  for (const [key, value] of Object.entries(values)) {
    const marker = `{{${key}}}`;
    if (!body.includes(marker)) throw new Error(`实验通知单模板缺少 ${key} 字段`);
    body = body.replace(marker, escapeXml(value));
  }
  return body;
}

function chronological(records: ExportLesson[]) {
  return [...records].sort((a, b) => a.date.localeCompare(b.date) ||
    a.period.localeCompare(b.period, 'zh-CN', { numeric: true }) ||
    a.className.localeCompare(b.className, 'zh-CN', { numeric: true }) ||
    a.teacher.localeCompare(b.teacher, 'zh-CN') || a.id.localeCompare(b.id));
}

export function noticeExport(records: ExportLesson[], school: string, { historicalDraft = false } = {}) {
  if (!records.length) throw new Error('没有可导出的实验记录。');
  const files = unzip(Buffer.from(noticeTemplate, 'base64'));
  const template = files.get('word/document.xml')!.toString();
  const bodyStart = template.indexOf('<w:body>') + '<w:body>'.length;
  const sectionStart = template.lastIndexOf('<w:sectPr');
  const bodyEnd = template.indexOf('</w:body>', sectionStart);
  if (bodyStart < '<w:body>'.length || sectionStart <= bodyStart || bodyEnd < sectionStart) throw new Error('实验通知单模板结构无效。');
  const pageBreak = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
  let pageTemplate = template.slice(bodyStart, sectionStart)
    .replace(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g, row => row.includes('分组情况') ? '' : row);
  if (historicalDraft) {
    pageTemplate = pageTemplate.replace('>接收日期<', '>拟接收日期<').replace('☑ 已备齐', '□ 已备齐');
  }
  const pages = chronological(records).map(record => filledDocument(pageTemplate, record, school));
  files.set('word/document.xml', Buffer.from(template.slice(0, bodyStart) + pages.join(pageBreak) + template.slice(sectionStart)));
  return zip(files);
}

export function noticeDocx(record: ExportLesson, school: string) { return noticeExport([record], school); }

export function allExport(records: ExportLesson[], school: string, noticeRecords = records) {
  const files = new Map([
    ['实验室使用登记表.xlsx', summaryExcel(records, school)],
    ['实验记录单.xlsx', detailExcel(records, school)],
  ]);
  if (noticeRecords.length) files.set('实验通知单.docx', noticeExport(noticeRecords, school));
  return zip(files);
}
