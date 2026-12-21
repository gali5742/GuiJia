import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const bytes=n=>readFileSync(new URL('outputs/'+n,import.meta.url));
const read=n=>JSON.parse(n.endsWith('.gz')?gunzipSync(bytes(n)):bytes(n));
const digest=b=>createHash('sha256').update(b).digest('hex');
const manifest=read('manifest.json'), lock=read('lock.json');
for(const [name,h] of Object.entries(manifest.hashes))assert.equal(digest(bytes(name)),h);
assert.equal(lock.weights,digest(bytes('heads.pt')));
assert.equal(lock.calibration,digest(bytes('cal.json.gz')));
assert.equal(lock.code,digest(readFileSync(new URL('model.py',import.meta.url))));
assert.equal(digest(gunzipSync(bytes('panels.json.gz'))),read('snapshot.json').panels);
const panels=read('panels.json.gz'), cal=read('cal.json.gz');
const scores=read('scores.json.gz'), route=read('routing.json.gz');
const means=read('means.json'), metrics=read('metrics.json');
const mean=a=>a.reduce((x,y)=>x+Number(y),0)/a.length;
const check=(x,y)=>assert(Math.abs(x-y)<0.000001,JSON.stringify({x,y}));
assert.equal(Object.keys(lock.records).length,24);
for(const s of ['103','271','811']){
  const entries=Object.entries(lock.records).filter(([k])=>k.endsWith('/'+s));
  assert.equal(entries.length,8);
  assert.equal(new Set(entries.map(([,r])=>r.order)).size,1);
}
for(const [k,c] of Object.entries(lock.cuts)){
  const positive=[];
  for(const name of ['cal','validation'])for(const [i,row] of panels[name].entries()){
    if(row.multi)positive.push(cal[name][k][0][i]);
  }
  assert.equal(positive.length,230);
  assert.equal(positive.sort((x,y)=>x-y)[23],c.count);
  assert.equal(positive.filter(v=>v<c.count).length,c.miss);
  assert.equal(route.cut[k],c.count);
  const z=cal.validation[k][1];
  const correct=z.map((pair,i)=>pair.every((v,j)=>(v>=c.role)===Boolean(panels.validation[i].roles[j][2])));
  let both=0,six=0;
  for(let i=0;i<correct.length;i+=3){
    if(correct[i]&&correct[i+1]){both++;six+=Number(correct[i+2]);}
  }
  assert.equal(both,c.swap);
  assert.equal(six,c.six);
}
let actions=0;
for(const [panel,all] of Object.entries(scores)){
  const rows=panels[panel], proof=route.report[panel];
  assert.equal(proof.afterStop,0);
  const actual=metrics[panel+'/all'].results;
  const methods={...proof.ref,...Object.fromEntries(Object.entries(all).map(([k,v])=>[k,v[0]]))};
  assert.deepEqual(Object.keys(methods).sort(),Object.keys(route.cut).sort());
  const masks=rows.map(()=>0);
  for(const [k,values] of Object.entries(methods)){
    assert.equal(values.length,rows.length);
    let missed=[],passed=[],selected=0;
    for(const [i,p] of values.entries()){
      assert(p>=0&&p<=1);
      const pass=p<route.cut[k];
      actions++;
      masks[i]|=pass?1:2;
      if(rows[i].multi){
        missed.push(pass);
        if(pass&&proof.routes.length)selected+=proof.routes[i];
      }else passed.push(pass);
    }
    check(mean(missed),actual[k].miss);
    check(mean(passed),actual[k].release);
    if(proof.routes.length)assert.equal(selected,actual[k].selected);
  }
  if(panel!=='regression'){
    assert.equal(proof.stops,masks.filter(m=>m&2).length);
    assert.equal(proof.passes,masks.filter(m=>m&1).length);
    masks.forEach((m,i)=>assert.equal(proof.routes[i]===null,!(m&1)));
  }
}
for(const [prefix,size] of [['',40],['strict/',38]]){
  for(const [arm,stored] of Object.entries(means[prefix+'unseen'])){
    if(stored.rank===undefined)continue;
    const checks=[];
    for(const [k,[p,z]] of Object.entries(scores.test)){
      if(!k.startsWith(arm+'/'))continue;
      for(let i=0;i<panels.test.length;i+=3){
        const row=panels.test[i];
        if(!['front','refer','correct','exclude','repeat'].includes(row.kind))continue;
        if(prefix&&['0-5','3-7'].includes(row.family))continue;
        const r=lock.cuts[k];
        const ok=[i,i+1,i+2].map(j=>z[j].every((v,b)=>(v>=r.role)===Boolean(panels.test[j].roles[b][2])));
        checks.push({rank:z[i][0]>z[i][1]&&z[i+1][1]>z[i+1][0],
          swap:ok[0]&&ok[1],six:ok.every(Boolean),miss:p[i+2]<r.count,
          triple:p[i]<r.count&&p[i+1]<r.count&&p[i+2]>=r.count});
      }
    }
    assert.equal(checks.length,3*size*2*5);
    for(const k of Object.keys(checks[0]))check(mean(checks.map(r=>r[k])),stored[k]);
  }
}
const local=read('local.json.gz');
const summary=read('local-summary.json');
for(const [k,vals] of Object.entries(local.logits)){
  const t=lock.cuts[k].role;
  const byKind={};
  for(let i=0;i<vals.length;i+=5){
    for(const [n,m,f] of [[0,3,1],[1,4,0]]){
      const a=panels.regression[local.indices[i+n]],b=panels.regression[local.indices[i+m]];
      assert.equal(a.text.split('，')[1-f],b.text.split('，')[1-f]);
      const p=vals[i+n],q=vals[i+m];
      const ok=p[f]<t&&p[1-f]>=t&&q[0]>=t&&q[1]>=t;
      (byKind[a.kind]??=[]).push([ok,(p[1-f]>=t)!==(q[1-f]>=t)]);
    }
  }
  for(const [name,v] of Object.entries(byKind)){
    assert.equal(v.length,160);
    check(mean(v.map(x=>x[0])),summary.results[k][name][4]);
    check(mean(v.map(x=>x[1])),summary.results[k][name][1]);
  }
}
assert.equal(read('form.json').results.length,14);
console.log('Confirmed independent scope metrics, calibration, gate and action checks',actions);

// Exploratory transfer check, with no test-derived thresholds fed back.
for(const arm of ['old','L--','LSI','B--','BSI']){
  const lines=[];
  for(const seed of [103,271,811]){
    const k=arm+'/'+seed;
    const subset=panels.validation.flatMap((r,i)=>r.multi?[cal.validation[k][0][i]]:[]);
    assert.equal(subset.length,80);
    const t=subset.sort((a,b)=>a-b)[8];
    const row=[];
    for(const panel of ['test','hist']){
      const positive=[],negative=[];
      for(const [i,item] of panels[panel].entries()){
        if(panel==='test'&&!['front','correct','refer','repeat','exclude'].includes(item.kind))continue;
        (item.multi?positive:negative).push(scores[panel][k][0][i]<t);
      }
      row.push(mean(positive),mean(negative));
    }
    lines.push(row);
  }
  console.log('ValidationOnly',arm,JSON.stringify(lines[0].map((_,j)=>mean(lines.map(x=>x[j])))));
}
