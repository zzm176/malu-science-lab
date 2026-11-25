import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
const db=new DatabaseSync(':memory:');
try{
 db.exec(await readFile(new URL('../migrations/0001_initial.sql',import.meta.url),'utf8'));
 db.exec("INSERT INTO lessons VALUES('legacy','owner','教师1','2026-01-01','第1节','121班','四年级','科学实验室','空气能占据空间吗','','','现象','','反馈','无需归还','无',3,0,'created','updated')");
 const before=db.prepare('SELECT * FROM lessons').get();
 db.exec(await readFile(new URL('../migrations/0002_experiment_type.sql',import.meta.url),'utf8'));
 db.exec(await readFile(new URL('../migrations/0003_equipment_source.sql',import.meta.url),'utf8'));
 const {experiment_type,equipment_source,...after}=db.prepare('SELECT * FROM lessons').get();
 assert.deepEqual(after,{...before});assert.equal(experiment_type,'');
 assert.equal(equipment_source,'');
 assert.throws(()=>db.exec("UPDATE lessons SET equipment_source='未知'"),/CHECK/);
 const index=db.prepare("SELECT sql FROM sqlite_master WHERE name='room_slot'").get().sql;
 assert.ok(index.includes("room<>'教室'"));
 console.log('PASS: additive migrations preserve legacy fields and leave equipment source unclassified.');
}finally{db.close();}
