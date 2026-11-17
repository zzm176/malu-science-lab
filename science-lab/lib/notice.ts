import { Buffer } from 'node:buffer';
import { detailExcel, summaryExcel, unzip, zip } from './excel';
import { noticeTemplate } from './notice-template';
import type { Lesson } from './lab';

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
  day.setUTCDate(day.getUTCDate() - 3);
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
    RECEIVED: `${proposedReceiptDate(record.date)}（课前三个自然日推算，待核实）`,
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
