export const names=['base','reason','rawHead','role','binding'];
export function stop(r,k,t){
 if((k==='reason'||k==='rawHead')&&r.n!==2)return r.s.base>=0.5;
 if(k==='reason'&&t===0.5)return ['outcome','ref'].includes(r.reasons.reason);
 return r.s[k]>=t;
}
export function rates(rows,k,t){
 const multi=rows.filter(r=>r.multi),single=rows.filter(r=>!r.multi);
 return {multi:multi.length,single:single.length,miss:multi.filter(r=>!stop(r,k,t)).length,release:single.filter(r=>!stop(r,k,t)).length};
}
function threshold(rows,k,budget){
 const ts=[...new Set([0,0.5,1+Number.EPSILON,...rows.map(r=>r.s[k])])];
 const opts=ts.map(t=>({t,...rates(rows,k,t)}));
 const within=opts.filter(x=>x.miss<=budget);
 const b=(within.length?within:opts).sort((a,b)=>within.length?b.release-a.release||a.miss-b.miss||Math.abs(a.t-0.5)-Math.abs(b.t-0.5):a.miss-b.miss||b.release-a.release)[0];
 return {...b,budget,feasible:!!within.length};
}
export function tune(rs){
 const base=rates(rs,'base',0.5);
 return Object.fromEntries(names.map(k=>[k,Object.fromEntries([['matched',base.miss],['ten',Math.floor(base.multi*.1)],['twenty',Math.floor(base.multi*.2)]].map(([op,b])=>[op,threshold(rs,k,b)]))]));
}
export function folds(rows){
 const fs=[...new Set(rows.map(r=>r.family))];return Array.from({length:5},(_,i)=>{
  const held=fs.filter((_,j)=>j%5===i),tr=rows.filter(r=>!held.includes(r.family)),val=rows.filter(r=>held.includes(r.family)),cuts=tune(tr);
  return {held,cuts,validation:Object.fromEntries(names.map(k=>[k,rates(val,k,cuts[k].matched.t)]))};
 });
}
export const group=(rows,key)=>Object.fromEntries([...new Set(rows.map(key))].map(v=>[v,rows.filter(r=>key(r)===v)]));
export function metrics(rows){
 const byArm={};
 for(const name of Object.keys(rows[0].states)){
  const key=name.split('@')[0],states=rows.map(r=>r.states[name]),single=rows.filter(r=>!r.multi).length;
  const m={single,multi:rows.length-single,miss:0,release:0,enter:0,selected:0,afterStop:0,bothRef:0,bothOut:0,pairsRef:0,pairsOut:0,relAction:[0,0,0,0],edgeHits:0,edgeTotal:0};
  for(const [i,r] of rows.entries()){
   const x=states[i],correct=x.stop===r.multi;m.miss+=Number(r.multi&&!x.stop);m.release+=Number(!r.multi&&!x.stop);
   m.enter+=Number(r.multi&&x.locateCalls>0);m.selected+=Number(r.multi&&x.route!==null);m.afterStop+=x.stop?x.locateCalls+x.routeCalls:0;
   if(r.goldEdges&&key==='binding'){m.edgeHits+=r.goldEdges.filter(e=>r.predEdges.includes(e)).length;m.edgeTotal+=r.goldEdges.length;}
   let rel=r.rel;
   if(key==='reason'||key==='rawHead')rel=({repeat:'same',ref:'ref',out:'outcome',condition:'context',background:'context',exclude:'context'})[rel];
   if(rel&&r.reasons[key])m.relAction[2*Number(r.reasons[key]!==rel)+Number(!correct)]++;
  }
  for(const g of Object.values(group(rows,r=>r.family+'/'+r.pair))){const a=g.find(r=>r.rel==='repeat');if(!a)continue;
   for(const [k,l] of [['ref','Ref'],['out','Out']]){const b=g.find(r=>r.rel===k);if(b){m['pairs'+l]++;m['both'+l]+=Number(!a.states[name].stop&&b.states[name].stop);}}}
  byArm[name]=m;
 }
 return byArm;
}