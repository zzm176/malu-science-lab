import assert from 'node:assert/strict';
const base='http://127.0.0.1:18082';
const r=await fetch(base+'/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({username:'admin',password:'Science-Lab-QA-2026!'}),redirect:'manual'});assert.equal(r.status,303);const cookie=r.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
const lab=await(await fetch(base+'/api/lab',{headers:{Cookie:cookie}})).json();const old=lab.records[0];assert.ok(old);
const update=feedback=>fetch(base+'/api/records',{method:'POST',headers:{Cookie:cookie,Origin:base,'Content-Type':'application/json'},body:JSON.stringify({...old,feedback})});
const results=await Promise.all([update('并发修改甲'),update('并发修改乙')]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
const after=await(await fetch(base+'/api/lab',{headers:{Cookie:cookie}})).json();assert.equal(after.records.find(x=>x.id===old.id).version,old.version+1);
console.log('PASS: simultaneous updates produce one commit and one conflict; version incremented once.');
