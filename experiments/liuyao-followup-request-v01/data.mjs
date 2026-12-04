import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {samples,marked,split} from '../liuyao-full-question-contrast-v01/data.mjs';
import {evalGroups,freshRows,regression,trainingPairs} from '../liuyao-outcome-supervision-v01/data.mjs';
const dir='experiments/liuyao-followup-request-v01/';
function read(file,sha){
  const p=dir+file;assert.equal(execFileSync('git',['hash-object',p],{encoding:'utf8'}).trim(),sha);
  return JSON.parse(readFileSync(p,'utf8'));
}
export const training=()=>read('training.json','0b91bce5105211e4fe58d94ef22aeeb1505e6fa3');
export const evaluation=()=>read('evaluation.json','16fe0f601ca854388810a6d4bc3b5d260f2b19b7');
export const history=()=>({last:freshRows(evalGroups()),...regression()});
export function rows(fs){
  return fs.flatMap(f=>f.leads.flatMap((a,i)=>{
    const variants=[
      ['directSame',f.requests[i],'request','same'],
      ['directOutcome',f.requests[1-i],'request','outcome'],
      ['fact',f.fact,'background','context'],['excluded',f.exclude,'excluded','context'],
      [i===0?'indirectOutcome':'indirectSame',f.indirect,'request',i===0?'outcome':'same'],
      ['reported',f.reported,'background','context']
    ];
    return variants.map(([variant,b,role,rel])=>({id:f.id+'-'+i+'-'+variant,family:f.id,variant,
      parts:[a,b],text:a+'，'+b,roles:['request',role],rel,multi:rel==='outcome',route:rel==='outcome'?null:f.routes[i]}));
  }));
}
export function oldTraining(){
  const result=[];
  for(const fs of [samples('train'),marked('train')])for(const f of fs){
    const sentence=k=>typeof f[k]==='string'?f[k]:f[k].text;
    for(const k of ['same','ref','outcome','fact','excluded']){
      result.push({parts:[sentence('lead'),sentence(k)],roles:['request',k==='fact'?'background':k==='excluded'?'excluded':'request']});
    }
  }
  return result;
}
export function audit(){
  const tr=training(),te=evaluation(),old=Object.values(history()).flat();
  assert.equal(old.length,804);assert.equal(tr.length,20);assert.equal(te.length,16);
  assert.equal(rows(tr).length,240);assert.equal(rows(te).length,192);
  const clean=s=>s.normalize('NFKC').replace(/[\p{P}\p{S}\s]/gu,'');
  const grams=s=>new Set(Array.from(s).slice(2).map((_,i)=>s.slice(i,i+3)));
  const prior=[...old.map(r=>r.text),...oldTraining().map(r=>r.parts.join('，')),...trainingPairs().map(r=>r.a+'，'+r.b)];
  const clauses=new Set(prior.flatMap(split).map(clean));
  const seen=prior.map(text=>({g:grams(clean(text)),s:clean(text)}));
  for(const f of [...tr,...te]){
    const texts=[...f.leads,...f.requests,f.fact,f.exclude,f.indirect,f.reported];
    for(const t of texts){const s=clean(t);assert(!clauses.has(s),t);clauses.add(s);assert.deepEqual(split(t),[t]);}
    for(const r of rows([f])){
      const s=clean(r.text),g=grams(s);
      for(const p of seen){
        assert.notEqual(p.s,s);
        if(p.family===f.id)continue;
        let n=0;for(const k of g)if(p.g.has(k))n++;
        assert(n/(g.size+p.g.size-n)<0.82,r.id);
      }
      seen.push({s,g,family:f.id});
    }
  }
}
