import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import * as old from '../liuyao-followup-request-v01/data.mjs';
import {trainingPairs} from '../liuyao-outcome-supervision-v01/data.mjs';
import {split} from '../liuyao-full-question-contrast-v01/data.mjs';
const dir='experiments/liuyao-crossed-followup-v01/';
function read(file,sha){
  const path=dir+file;
  assert.equal(execFileSync('git',['hash-object',path],{encoding:'utf8'}).trim(),sha);
  return JSON.parse(readFileSync(path,'utf8'));
}
const train=()=>read('training.json','9bc03f198901f56c606b05a7930d02340f6b4635');
const test=()=>read('evaluation.json','5e36b60b9cde1559aaa90c2dcd609fb8ac9517fd');
function expand(fs){
  return fs.flatMap(f=>f.leads.flatMap((lead,i)=>{
    const result=[];
    for(const [goal,forms] of f.tails.entries())for(const [style,tail] of forms.entries()){
      const multi=goal!==i,rel=multi?'outcome':'same';
      result.push({id:f.id+'-'+i+'-'+goal+'-'+style,family:f.id,twin:f.id+'-'+goal+'-'+style,
        style:style?'indirect':'direct',variant:rel,rel,parts:[lead,tail],text:lead+'，'+tail,multi,route:multi?null:f.routes[i]});
    }
    for(const key of ['fact','exclude'])result.push({id:f.id+'-'+i+'-'+key,family:f.id,variant:key,rel:'context',
      parts:[lead,f[key]],text:lead+'，'+f[key],multi:false,route:f.routes[i]});
    return result;
  }));
}
function oldFollowup(fs){
  return old.rows(fs).map(r=>({...r,...(r.rel!=='context'?{twin:r.family+'/'+r.parts[1]}:{})}));
}
export function sets(){return {fresh:expand(test()),followup:oldFollowup(old.evaluation()),...old.history()};}
export function trainRows(){
  return [...trainingPairs().map(r=>({parts:[r.a,r.b],rel:r.label})),
    ...oldFollowup(old.training()).filter(r=>r.twin),...expand(train()).filter(r=>r.twin)];
}
export function pairs(rows){
  const groups=new Map();
  for(const r of rows)if(r.twin){if(!groups.has(r.twin))groups.set(r.twin,{});const g=groups.get(r.twin);assert(!g[r.rel]);g[r.rel]=r;}
  for(const {same,outcome} of groups.values()){
    assert(same&&outcome);assert.equal(same.parts[1],outcome.parts[1]);assert.notEqual(same.parts[0],outcome.parts[0]);
  }
  return [...groups.values()];
}
export function audit(){
  const fs=[...train(),...test()],oldRows=[...old.rows(old.training()),...old.rows(old.evaluation()),...Object.values(old.history()).flat()];
  assert.equal(fs.length,20);assert.equal(trainRows().length,352);assert.equal(pairs(trainRows()).length,92);
  assert.equal(pairs(expand(test())).length,48);
  const norm=t=>t.normalize('NFKC').replace(/[\p{P}\p{S}\s]/gu,'');
  const grams=t=>new Set(Array.from(t).slice(2).map((_,i)=>t.slice(i,i+3)));
  const seen=[...oldRows.map(r=>r.text),...trainingPairs().map(r=>r.a+'，'+r.b),...old.oldTraining().map(r=>r.parts.join('，'))];
  const clauses=new Set(seen.flatMap(split).map(norm));
  const reps=seen.map(t=>({t:norm(t),g:grams(norm(t))}));
  for(const f of fs){
    for(const t of [...f.leads,...f.tails.flat(),f.fact,f.exclude]){
      assert(!clauses.has(norm(t)),t);clauses.add(norm(t));assert.deepEqual(split(t),[t]);
    }
    for(const r of expand([f])){
      const t=norm(r.text),g=grams(t);
      for(const p of reps){assert.notEqual(p.t,t);if(p.family===f.id)continue;let n=0;for(const k of g)if(p.g.has(k))n++;
        assert(n/(p.g.size+g.size-n)<0.82,r.id);}
      reps.push({t,g,family:f.id});
    }
  }
}
