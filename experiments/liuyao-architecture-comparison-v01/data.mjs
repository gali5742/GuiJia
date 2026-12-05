import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {trainRows,sets} from '../liuyao-crossed-followup-v01/data.mjs';
import * as follow from '../liuyao-followup-request-v01/data.mjs';
export const relations=['same','ref','outcome','context'];
export function panel(name){
 const families=JSON.parse(readFileSync(new URL('./'+name+'.json',import.meta.url)));
 return families.flatMap(([family,topic,route,change,a,again,b,fact,single,multi])=>{
   const row=(shape,text,goals,rel,twin=null,known=null)=>({id:name+'/'+family+'/'+shape,family,topic,shape,text,goals,rel,twin,multi:goals.length>1,route:known==='~'?null:known});
   const pair=name+'/'+family;
   return [row('同结果复述',a+'，'+again,['A'],'same',pair,route),row('替换首问',b+'，'+again,['B','A'],change,pair),
    row('叙述背景',a+'，'+fact,['A'],'context',null,route),
    row('自由单问',single,['S'],null),row('自由多问',multi,['M1','M2'],null)];
 });
}
export function training(){
 const old=[...trainRows(),...follow.rows(follow.training())].map(r=>({...r,text:r.parts.join('，'),multi:['outcome','ref'].includes(r.rel)}));
 const map=new Map();
 for(const r of [...old,...panel('train')]){if(map.has(r.text))assert.equal(map.get(r.text).multi,r.multi);map.set(r.text,r);}
 return [...map.values()];
}
export function regression(){return Object.entries(sets()).flatMap(([panel,rs])=>rs.map(r=>({...r,panel,id:panel+'/'+r.id,twin:r.twin?panel+'/'+r.twin:null})));}
export function audit(){
 const tr=training(),cal=panel('calibration'),ev=panel('evaluation'),reg=regression();
 const norm=t=>t.normalize('NFKC').replace(/[\p{P}\p{S}\s]/gu,'');
 const grams=s=>new Set([...s].slice(2).map((_,i)=>s.slice(i,i+3)));
 const refs=[...tr,...reg].map(r=>({s:norm(r.text),g:grams(norm(r.text)),family:null}));
 for(const rs of [cal,ev]){
  const topics=new Set(rs.map(r=>r.topic));assert.equal(topics.size,10);
  for(const r of rs){const s=norm(r.text),g=grams(s);
   for(const p of refs){if(p.family===r.family)continue;assert.notEqual(p.s,s,r.id);let n=0;for(const k of g)if(p.g.has(k))n++;assert(n/(g.size+p.g.size-n)<0.82,r.id);}
   refs.push({s,g,family:r.family});
  }
 }
 const scenarioIds=['train','calibration','evaluation'].flatMap(n=>[...new Set(panel(n).map(r=>r.family))]);assert.equal(new Set(scenarioIds).size,scenarioIds.length);
 console.log(JSON.stringify({training:tr.length,calibration:cal.length,independent:ev.length,regression:reg.length}));
}