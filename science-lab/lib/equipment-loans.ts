import type { Lesson } from './lab';

type LoanRecord = Pick<Lesson, 'id' | 'teacher' | 'topic' | 'date' | 'period' |
  'equipmentSource' | 'returned' | 'deleted'>;

// Use the full history before filtering exports so a later class never starts a
// second loan merely because the first class falls outside the export range.
export function equipmentNoticeIds(records: readonly LoanRecord[]): Set<string> {
  const borrowed = records.filter(record => !record.deleted && record.equipmentSource === '仪器室');
  borrowed.sort((a, b) => a.date.localeCompare(b.date) ||
    a.period.localeCompare(b.period, 'zh-CN', { numeric: true }) || a.id.localeCompare(b.id));

  const openLoans = new Set<string>();
  const noticeIds = new Set<string>();
  for (const record of borrowed) {
    const key = JSON.stringify([record.teacher, record.topic]);
    if (!openLoans.has(key)) noticeIds.add(record.id);
    if (record.returned === '已全部归还') openLoans.delete(key);
    else openLoans.add(key);
  }
  return noticeIds;
}
