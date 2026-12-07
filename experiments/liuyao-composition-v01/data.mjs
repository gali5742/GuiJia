import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {panel,historical} from '../liuyao-binding-reliability-v01/data.mjs';
import * as earlier from '../liuyao-architecture-comparison-v01/data.mjs';
export const seeds=[103,271,811],ratios=[0,25,50,75,100];
export const natural=s=>JSON.parse(readFileSync(new URL('./'+s+'.json',import.meta.url)));
const norm=t=>t.normalize('NFKC').replace(/[\p{P}\p{S}\s]/gu,'');
const digest=s=>createHash('sha256').update(s).digest('hex');
export function history(){return [...historical(),...panel('evaluation').map(r=>({...r,panel:'binding900'}))];}
export function pools(){
 const sorted=(rs,source)=>[...new Map(rs.map(r=>[norm(r.text),r])).values()].map(r=>({...r,source,key:digest('mixture-v1/'+r.text)})).sort((a,b)=>a.key.localeCompare(b.key));
 return {old:sorted(earlier.training(),'old'),controlled:sorted(panel('training'),'controlled'),free:natural('training').map(r=>({...r,source:'authored'}))};
}
export function draw(p,pct){const rs=[...p.free];for(const y of [false,true])for(const [key,n] of [['old',pct],['controlled',100-pct]]){
 const eligible=p[key].filter(r=>r.multi===y);assert(eligible.length>=n);rs.push(...eligible.slice(0,n));}
 assert.equal(rs.length,240);assert.equal(new Set(rs.map(r=>norm(r.text))).size,240);
 assert.equal(rs.filter(r=>r.multi).length,120);return rs;
}
export function audit(){
 const p=pools(),old=history(),protectedRows=[...old,...panel('calibration'),...earlier.panel('calibration')];
 const used=[...new Map(ratios.flatMap(r=>draw(p,r)).map(r=>[r.text,r])).values()];
 const forbidden=new Set(protectedRows.map(r=>norm(r.text)));
 for(const r of used)assert(!forbidden.has(norm(r.text)),'revealed row in training '+r.text);
 const fam=new Set(),seen=new Set([...used,...protectedRows,...p.controlled,...p.old].map(r=>norm(r.text)));
 const grams=s=>new Set(Array.from(s).slice(2).map((_,i)=>s.slice(i,i+3)));
 const prior=[...seen].map(s=>({g:grams(s),family:null}));
 for(const s of ['training','calibration','evaluation']){
  const rr=natural(s),fs=[...new Set(rr.map(r=>r.family))];for(const f of fs){assert(!fam.has(f));fam.add(f);}
  assert.equal(new Set(rr.map(r=>r.topic)).size,10);
  for(const r of rr){const n=norm(r.text);if(s!=='training')assert(!seen.has(n),r.text);
   const g=grams(n);for(const q of prior){if(q.family===r.family)continue;let c=0;for(const t of g)if(q.g.has(t))c++;const v=c/(g.size+q.g.size-c);if(s!=='training')assert(v<.82,r.text);}
   seen.add(n);prior.push({g,family:r.family});
  }
 }
 console.log('Counts',old.length,used.length,p.old.length,p.controlled.length);
}
