import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import * as previous from '../liuyao-architecture-comparison-v01/data.mjs';
export const labels=['repeat','ref','out','joint','condition','background','exclude'];
export const families=s=>JSON.parse(readFileSync(new URL('./'+s+'.json',import.meta.url)));
export function panel(s){
 return families(s).flatMap(f=>expand(f));
}
function expand(f){
 const rows=[];
 for(const [n,shape] of ['无标点','二分句','三分句','自然省略'].entries())for(const rel of labels){
  const goals={repeat:['a:p'],ref:['a:p','b:p'],out:['a:p','a:r'],joint:['g:gp'],condition:['a:r'],background:['a:p'],exclude:['a:p']}[rel];
  // Every marker records a literal span and its semantic referent; links index occurrences.
  const marks=[],links=[];let text='';
  function add(k,key,value){const start=text.length;text+=value;marks.push({k,key,start,end:text.length});return marks.length-1;}
  const obj=(id,v=f[id])=>add('object',id,v),res=(id,v=f[id])=>add('result',id,v);
  function request(o,p,word=f[p],particle='吗'){const a=obj(o);text+='能';const b=res(p,word);text+=particle;links.push([a,b]);return [a,b];}
  const sep=n===0?'':n===2?'；':'，';
  if(n===2)text+=f.family+'的事；';
  if(rel==='joint'){
   obj('a');text+='和';obj('b');text+=n===3?'都算在一起':'这回一起算';text+=sep;
   if(n===3)text+='合起来呢';request('g','gp');
  }else if(rel==='condition'){
   text+=n===3?'要是':'假如';obj('a');text+='已经';res('p');text+='了'+sep;
   if(n===3){text+='那还赶得及';const b=res('r');text+='吗';links.push([0,b]);}
   else{text+='只问';request('a','r');}
  }else if(rel==='background'||rel==='exclude'){
   if(n%2===0){if(rel==='background'){text+='说起';obj('b');text+='那边的安排';}else{text+='先放下';obj('b');text+='能否';res('p');text+='这件事';}text+=sep;request('a','p');}
   else{request('a','p');text+=sep;obj('b');text+=rel==='background'?'那边是前情':'的先搁着';}
  }else{
   const [a,b]=request('a','p');text+=sep;
   if(n===3){if(rel==='ref'){links.push([obj('b'),b]);text+='呢';}
    if(rel==='out'){text+='还有';links.push([a,res('r')]);text+='呢';}
    if(rel==='repeat'){text+='说的还是';links.push([a,res('p',f.again)]);text+='这回事';}}
   else if(rel==='repeat'){request('a','p',f.again,'么');}
   else if(rel==='ref'){request('b','p',f.again,'么');}
   else{request('a','r',f.r,'么');}
  }
  const bound=[...new Set(links.map(([a,b])=>marks[a].key+':'+marks[b].key))].sort();assert.deepEqual(bound,[...goals].sort());
  rows.push({id:f.family+'/'+n+'/'+rel,family:f.family,topic:f.topic,shape,rel,text,goals,multi:goals.length>1,marks,links,pair:n});
 }
 if(f.extra){const [,rel]=f.extraGoals;
  for(const [i,text] of f.extra.entries()){
   const goals=i?f.freeResults.slice(1):f.freeResults.slice(0,1);rows.push({id:f.family+'/自由/'+i,family:f.family,topic:f.topic,shape:'独立撰写',rel:i?rel:null,goals,text,multi:!!i,pair:'自由'});
  }}
 return rows;
}
export function historical(){return [...previous.regression(),...previous.panel('evaluation').map(r=>({...r,panel:'architecture100'}))];}
export function audit(){
 const prev=[...previous.training(),...previous.panel('calibration'),...historical()].map(r=>r.text);
 const seen=new Set(prev.map(norm)),familiesSeen=new Set(),bySplit={};
 // Near-duplicate checks use trigram postings to avoid scanning disjoint vocabularies.
 const postings=new Map(),counts=[],owners=[];
 function norm(t){return t.normalize('NFKC').replace(/[\p{P}\p{S}\s]/gu,'');}
 function add(r,owner,check){const t=norm(r),grams=new Set([...t].slice(2).map((_,i)=>t.slice(i,i+3))),matches=new Map(),idx=counts.length;
  if(check){assert(!seen.has(t),r);for(const g of grams)for(const j of postings.get(g)??[]){if(owners[j]!==owner)matches.set(j,1+(matches.get(j)??0));}
   for(const [j,k] of matches)assert(k/(grams.size+counts[j]-k)<0.82,'near duplicate '+r);}
  counts.push(grams.size);owners.push(owner);for(const g of grams){if(!postings.has(g))postings.set(g,[]);postings.get(g).push(idx);}
 }
 for(const t of prev)add(t,'old',false);
 for(const s of ['training','calibration','evaluation']){
  const fs=families(s),rs=panel(s);assert.equal(new Set(fs.map(f=>f.topic)).size,10);
  for(const f of fs){assert(!familiesSeen.has(f.family));familiesSeen.add(f.family);}
  for(const r of rs)add(r.text,r.family,true);
  for(const r of rs)seen.add(norm(r.text));bySplit[s]=rs.length;
 }
 console.log(bySplit,'historical',historical().length);
}
