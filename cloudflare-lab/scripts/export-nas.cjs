const {DatabaseSync}=require('node:sqlite');
const db=new DatabaseSync('/data/lab.sqlite',{readOnly:true});
const tables={};db.exec('BEGIN');
try{for(const table of ['settings','users','lessons','audit','legacy_plans'])tables[table]=db.prepare('SELECT * FROM '+table).all();db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}finally{db.close();}
process.stdout.write(JSON.stringify({version:1,exportedAt:new Date().toISOString(),tables}));
