import { sqliteTable, text, integer, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
export const settings = sqliteTable('settings', {key:text('key').primaryKey(),value:text('value').notNull()});
export const lessons = sqliteTable('lessons', {
  id:text('id').primaryKey(),owner:text('owner').notNull(),teacher:text('teacher').notNull(),
  date:text('date').notNull(),period:text('period').notNull(),className:text('class_name').notNull(),grade:text('grade').notNull().default(''),
  experimentType:text('experiment_type').notNull().default(''),
  room:text('room').notNull(),topic:text('topic').notNull(),materials:text('materials').notNull(),
  knowledge:text('knowledge').notNull(),observations:text('observations').notNull(),conclusion:text('conclusion').notNull(),
  feedback:text('feedback').notNull(),returned:text('returned').notNull(),damage:text('damage').notNull(),
  version:integer('version').notNull().default(1),deleted:integer('deleted',{mode:'boolean'}).notNull().default(false),
  createdAt:text('created_at').notNull(),updatedAt:text('updated_at').notNull(),
},t=>[
  uniqueIndex('room_slot').on(t.date,t.period,t.room).where(sql`${t.deleted} = 0 AND ${t.room} <> '教室'`),
  uniqueIndex('teacher_slot').on(t.date,t.period,t.teacher).where(sql`${t.deleted} = 0`),
  uniqueIndex('class_slot').on(t.date,t.period,t.className).where(sql`${t.deleted} = 0`),
]);
export const plans=sqliteTable('plans',{
  id:text('id').primaryKey(),owner:text('owner').notNull(),teacher:text('teacher').notNull(),
  date:text('date').notNull(),period:text('period').notNull(),className:text('class_name').notNull(),
  room:text('room').notNull(),topic:text('topic').notNull(),createdAt:text('created_at').notNull(),
});
export const audit=sqliteTable('audit',{
  id:text('id').primaryKey(),lessonId:text('lesson_id').notNull(),actor:text('actor').notNull(),
  action:text('action').notNull(),time:text('time').notNull(),snapshot:text('snapshot').notNull(),
});
