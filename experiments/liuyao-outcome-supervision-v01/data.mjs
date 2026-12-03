import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {grid,newFamilies,panels,samples,marked,pairsTrain,split} from '../liuyao-full-question-contrast-v01/data.mjs';

const here='experiments/liuyao-outcome-supervision-v01/';
function frozen(name,sha){
  const path=here+name;
  assert.equal(execFileSync('git',['hash-object',path],{encoding:'utf8'}).trim(),sha);
  return JSON.parse(readFileSync(path,'utf8'));
}
export const trainGroups=()=>frozen('training.json','1c863aea63dcc67115ef290b78c3361db66e6e25');
export const evalGroups=()=>frozen('evaluation.json','8859892a5516cb4bb68da3bbbc926547da92070e');
export function phraseTraining(){
  const fs=newFamilies('train'),labels=frozen('outcome-spans.json','ee02adc33c001ad6890e285f659faf15f558cd1e');
  return fs.flatMap((f,i)=>{
    assert.equal(labels[i].id,f.id);
    return f.cells.map((c,j)=>({...c,marks:labels[i].marks[j]}));
  });
}
export function freshRows(fs){
  const tailNames=['ellipsisSame','ellipsisOutcome','background','excluded'];
  return [...grid(fs),...fs.flatMap((f,i)=>f.tail.map((tail,j)=>{
    const parts=[f.cells[0].text,tail];
    if(j>=2&&i%2)parts.reverse();
    const multi=j===1;
    return {id:f.id+'-'+tailNames[j],family:f.id,variant:tailNames[j],text:parts.join('，'),multi,route:multi?null:f.routes[0]};
  }))];
}
export function regression(){
  const {fresh,...old}=panels();
  return {grid:fresh,...old};
}
export function trainingPairs(){
  const rows=grid(trainGroups()).map(r=>({a:r.clauses[0].text,b:r.clauses[1].text,label:r.variant}));
  for(const f of samples('train'))for(const k of ['same','ref','outcome'])rows.push({a:f.lead,b:f[k],label:k});
  for(const f of marked('train'))for(const k of ['same','ref','outcome'])rows.push({a:f.lead.text,b:f[k].text,label:k});
  return rows;
}
export function audit(){
  const tr=trainGroups(),te=evalGroups(),fresh=freshRows(te),train=grid(tr);
  assert.equal(tr.length,6);assert.equal(te.length,8);assert.equal(fresh.length,128);
  const norm=s=>s.normalize('NFKC').replace(/[\p{P}\p{S}\s]/gu,'');
  const used=new Set(phraseTraining().map(c=>norm(c.text)));
  for(const f of [...tr,...te]){
    assert.equal(f.cells.length,8);
    for(const [i,c] of f.cells.entries()){
      assert.equal(c.object,i>>2);assert.equal(c.goal,(i>>1)%2);assert.equal(c.form,i%2);
      assert(!used.has(norm(c.text)));used.add(norm(c.text));
      assert.deepEqual(split(c.text),[c.text]);
    }
  }
  for(const c of [...phraseTraining(),...tr.flatMap(f=>f.cells),...te.flatMap(f=>f.cells)]){
    assert(c.marks.length);let last=0;for(const [a,b] of c.marks){assert(a>=last&&b>a&&b<=c.text.length);last=b;}
  }
  const prior=[...Object.values(regression()).flat(),...grid(newFamilies('train')),
    ...trainingPairs().slice(train.length).map(r=>({text:r.a+'，'+r.b})),
    ...pairsTrain().flatMap(f=>[f.same,f.extra].map(x=>({text:f.lead+'，'+x})))];
  function grams(s){return new Set(Array.from(s).slice(2).map((_,i)=>s.slice(i,i+3)));}
  const seen=prior.map(r=>({s:norm(r.text),g:grams(norm(r.text)),family:null}));
  let maximum=0;
  for(const r of [...train,...fresh]){
    const s=norm(r.text),g=grams(s);assert.equal(split(r.text).length,2);
    for(const p of seen){
      assert.notEqual(s,p.s);
      if(r.family===p.family)continue;
      let n=0;for(const v of g)if(p.g.has(v))n++;
      const j=n/(g.size+p.g.size-n);maximum=Math.max(maximum,j);assert(j<0.82,r.id);
    }
    seen.push({s,g,family:r.family});
  }
  assert.equal(trainingPairs().length,168);
  console.log('AUDIT '+JSON.stringify({maximum,trainingQuestions:train.length,evalQuestions:fresh.length,historical:Object.values(regression()).flat().length}));
}
