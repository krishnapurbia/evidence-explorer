import fs from 'node:fs';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'../..');
const out=path.resolve(import.meta.dirname,'../docs');
fs.mkdirSync(out,{recursive:true});
const read=p=>fs.readFileSync(path.join(root,p),'utf8').trim().split('\n').map(JSON.parse);
const questions=new Map(read('ass4/starter/data/dev.jsonl').map(x=>[x.id,x]));
const predictions=new Map(read('ass4/starter/runs/v69_infobox_cached/predictions.jsonl').map(x=>[x.id,x]));
const baseline=new Map(read('ass4/starter/runs/baseline_full/predictions.jsonl').map(x=>[x.id,x]));
const traces=new Map(read('ass4/starter/runs/v63_confirmation_full_cached/traces.jsonl').map(x=>[x.id,x]));
const corpus=new Map(read('ass4/starter/data/corpus.jsonl').map(x=>[x.doc_id,x]));
const selected=['2hop__775084_76347','2hop__787940_83984','2hop__108140_306274','2hop__75274_727337','2hop__750701_529125','2hop__845898_84477'];
const examples=selected.map(id=>{
 const q=questions.get(id),p=predictions.get(id),b=baseline.get(id),t=traces.get(id);
 if(!q||!p||!t)throw Error('Missing example '+id);
 return {id,question:q.question,answer:p.answer,reference:q.answer,searches:p.n_search,modelCalls:p.n_llm,baseline:{answer:b.answer,searches:b.n_search,modelCalls:b.n_llm},
 steps:t.calls.filter(c=>c.type==='search').map(c=>({query:c.query,documents:c.doc_ids.map(id=>({id,title:corpus.get(id)?.title||id}))})),
 sources:p.citations.map(id=>{const d=corpus.get(id);return{id,title:d.title,url:'https://en.wikipedia.org/wiki/'+encodeURIComponent(d.title.replaceAll(' ','_'))};})};
});
const metrics=JSON.parse(fs.readFileSync(path.join(root,'ass4/starter/runs/v69_infobox_cached/metrics.json'),'utf8'));
const bm=JSON.parse(fs.readFileSync(path.join(root,'ass4/starter/runs/baseline_full/metrics.json'),'utf8'));
fs.writeFileSync(path.join(out,'data.json'),JSON.stringify({examples,metrics,baselineMetrics:bm},null,2));
fs.copyFileSync(path.join(root,'ass4/final submisson/report.pdf'),path.join(out,'technical-report.pdf'));
console.log(`Prepared ${examples.length} recorded examples; only titles, queries and outputs exported. Corpus and prompts excluded.`);
