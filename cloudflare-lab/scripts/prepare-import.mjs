import {readFile,writeFile,chmod} from 'node:fs/promises';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..');const data=JSON.parse(await readFile(resolve(root,'.private/nas-migration.json'),'utf8'));
const tables=['settings','users','lessons','audit','legacy_plans'];
if(data.version!==1||!tables.every(t=>Array.isArray(data.tables?.[t])))throw Error('Invalid migration');
if(!data.tables.users.some(u=>u.role==='admin'&&u.active===1))throw Error('An active administrator is required');
const quote=v=>v===null?'NULL':typeof v==='number'?String(v):"'"+String(v).replaceAll("'","''")+"'";
let sql='-- One-time import into a new empty database. Sessions are intentionally excluded.\n';
for(const table of tables)for(const row of data.tables[table]){const keys=Object.keys(row);if(!keys.every(k=>/^[a-z_]+$/.test(k)))throw Error('Invalid columns');sql+=`INSERT INTO ${table}(${keys.join(',')}) VALUES(${keys.map(k=>quote(row[k])).join(',')});\n`;}
sql+=`INSERT INTO settings(key,value) VALUES('nas_import',${quote(JSON.stringify({time:data.exportedAt,lessons:data.tables.lessons.length,users:data.tables.users.length}))});\n`;
const path=resolve(root,'.private/nas-import.sql');await writeFile(path,sql,{mode:0o600});await chmod(path,0o600);
console.log(JSON.stringify({records:data.tables.lessons.filter(r=>!r.deleted).length,audit:data.tables.audit.length,users:data.tables.users.length,settings:data.tables.settings.length,plans:data.tables.legacy_plans.length}));
