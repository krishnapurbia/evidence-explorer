import assert from 'node:assert/strict';
const base='http://127.0.0.1:8000';
const health=await fetch(base+'/api/health').then(r=>r.json());
assert.equal(health.course_ready,true);
assert.equal(health.enterprise_ready,true);
console.log('PASS: backend loaded original course corpus and synthetic dataset. Model configured: '+health.model_ready);
const result=await fetch(base+'/api/search',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({dataset:'course',question:'Muddy Waters Chicago blues',k:5})}).then(r=>r.json());
assert.equal(result.mode,'live_retrieval');assert.equal(result.documents.length,5);
assert.ok(result.documents.some(d=>/Muddy Waters/i.test(d.title+' '+d.text)));
console.log('PASS: live HTTP query against original fixed BM25 index returned five documents including Muddy Waters.');
for(const id of ['INV-1042','INV-1043','INV-1044']){
 const r=await fetch(base+'/api/enterprise/investigate/'+id,{method:'POST'});
 assert.equal(r.status,200);console.log(id,(await r.json()).outcome);
}
for(const p of ['/live.html','/live.js','/enterprise.json','/docs','/technical-notes.html'])assert.equal((await fetch(base+p)).status,200);
console.log('PASS: Live Lab, compiled client, synthetic fixtures, API docs and technical report served over HTTP.');
