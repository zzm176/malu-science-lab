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

export function noticeDocx(record: ExportLesson, school: string) {
  const files = unzip(Buffer.from(noticeTemplate, 'base64'));
  let body = files.get('word/document.xml')!.toString();
  const values: Record<string, string> = {
    SCHOOL: school,
    TEACHER: record.teacher,
    CLASS: `${record.grade || ''}${record.className}`,
    DATE: record.date,
    PERIOD: record.period,
    ROOM: record.room,
    TYPE: record.experimentType || '原记录未标注',
    TOPIC: record.topic,
    RECEIVED: proposedReceiptDate(record.date),
  };
  materialNames(record.materials).forEach((name, index) => { values[`MATERIAL${index + 1}`] = name; });
  for (const [key, value] of Object.entries(values)) {
    const marker = `{{${key}}}`;
    if (!body.includes(marker)) throw new Error(`实验通知单模板缺少 ${key} 字段`);
    body = body.replace(marker, escapeXml(value));
  }
  files.set('word/document.xml', Buffer.from(body));
  return zip(files);
}

function safeName(value: string) {
  return value.replace(/[\\/:*?"<>|\x00-\x1F]/g, '_').slice(0, 40);
}

export function noticeFilename(record: ExportLesson) {
  return `实验通知单_${safeName(record.date)}_${safeName(record.period)}_${safeName(record.className)}_${safeName(record.topic)}_${safeName(record.id.slice(0, 8))}.docx`;
}

export function noticeFiles(records: ExportLesson[], school: string) {
  const files = new Map<string, Buffer>();
  for (const record of records) files.set(`实验通知单/${noticeFilename(record)}`, noticeDocx(record, school));
  return files;
}

export function noticeExport(records: ExportLesson[], school: string) {
  return records.length === 1 ? noticeDocx(records[0], school) : zip(noticeFiles(records, school));
}

export function allExport(records: ExportLesson[], school: string) {
  return zip(new Map([
    ['实验室使用登记表.xlsx', summaryExcel(records, school)],
    ['实验记录单.xlsx', detailExcel(records, school)],
    ...noticeFiles(records, school),
  ]));
}
