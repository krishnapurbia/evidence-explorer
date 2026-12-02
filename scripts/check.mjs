import fs from 'node:fs';
import assert from 'node:assert/strict';
const dir=new URL('../docs/',import.meta.url);
const d=JSON.parse(fs.readFileSync(new URL('data.json',dir),'utf8'));
assert.equal(d.examples.length,6);
for(const e of d.examples){assert.equal(e.answer.toLowerCase(),e.reference.toLowerCase());assert.ok(e.steps.length);assert.ok(e.sources.length);assert.ok(e.baseline);for(const s of e.sources)assert.ok(s.url.startsWith('https://en.wikipedia.org/wiki/'));}
for(const name of ['index.html','app.js','style.css','technical-notes.html'])assert.ok(fs.statSync(new URL(name,dir)).size>100);
assert.ok(fs.readFileSync(new URL('technical-notes.html',dir),'utf8').startsWith('<!doctype html>'));
const exported=fs.readFileSync(new URL('data.json',dir),'utf8');
assert.ok(!/api_key|authorization|password|Bearer |sk-[a-zA-Z0-9]{16}/i.test(exported));
console.log('PASS: six examples, reference answers, search traces, citations, local assets, technical notes and public-data scan.');
