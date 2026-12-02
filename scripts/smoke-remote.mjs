import assert from 'node:assert/strict';
const base='https://evidence-explorer-api.onrender.com';
const origin='https://krishnapurbia.github.io';
const health=await fetch(base+'/api/health',{signal:AbortSignal.timeout(65000)}).then(r=>r.json());
assert.equal(health.status,'ok');assert.equal(health.enterprise_ready,true);
console.log('Health:',JSON.stringify(health));
const preflight=await fetch(base+'/api/search',{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type'}});
assert.equal(preflight.status,200);assert.equal(preflight.headers.get('access-control-allow-origin'),origin);
const search=await fetch(base+'/api/search',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({dataset:'enterprise',question:'INV-1042 purchase order goods receipt',k:5})});
assert.equal(search.status,200);assert.equal(search.headers.get('access-control-allow-origin'),origin);
const documents=(await search.json()).documents;
assert.ok(documents.some(d=>d.id==='INV-1042'));assert.ok(documents.some(d=>d.id==='PO-231'));
for(const [invoice,outcome] of [['INV-1042','quantity_mismatch'],['INV-1043','missing_evidence'],['INV-1044','no_quantity_mismatch'],['INV-1045','price_mismatch'],['INV-1046','multiple_mismatches'],['INV-1047','missing_purchase_order']]){
 const r=await fetch(base+'/api/enterprise/investigate/'+invoice,{method:'POST',headers:{Origin:origin}});
 assert.equal(r.status,200);const body=await r.json();assert.equal(body.outcome,outcome);assert.equal(body.checks.length,4);
}
console.log('PASS: deployed backend health, browser CORS, live record search and all six invoice outcomes.');
