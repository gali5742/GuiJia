// Offline cross-check of published aggregates against individual frozen predictions.
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

function verify(rows,prior,summary,cuts){
  const seeds=Object.keys(cuts);
  let comparisons=0;
  for(const r of rows)for(const seed of seeds){
    for(const [k,p] of Object.entries(r.scores[seed])){
      assert.equal(r.stop[seed][k],Number(p>=(cuts[seed][k]??cuts[seed].direct)));
      comparisons++;
    }
    assert.equal(Math.min(...r.rolesBySeed[seed]),r.scores[seed].span);
  }
  const at=(r,s)=>r.rolesBySeed[s];
  const correct=(r,s)=>at(r,s).every((p,i)=>Number(p>=cuts[s].direct)===r.roles[i][2]);
  const higher=(r,s)=>at(r,s)[0]===at(r,s)[1]?-1:Number(at(r,s)[1]>at(r,s)[0]);
  const rank=(r,s)=>higher(r,s)===r.roles.findIndex(role=>role[2]===1);
  const tally=(v,f)=>v.reduce((total,x)=>total+Number(f(x)),0);
  const old=prior.filter(r=>r.group==='test');
  const pairs={};
  for(const rel of ['assume','exclude']){
    const v=old.filter(r=>r.rel.startsWith(rel));
    const checks=[];
    for(let i=0;i<v.length;i+=2)for(const s of seeds){
      const a=v[i],b=v[i+1];
      assert(!a.multi&&b.multi&&a.family===b.family&&a.rel===b.rel);
      checks.push({rank:rank(a,s),decision:!a.stop[s].span&&b.stop[s].span,role:correct(a,s)&&correct(b,s)});
    }
    const stats=['rank','decision','role'].map(k=>tally(checks,x=>x[k]));
    assert.deepEqual(stats,rel==='assume'?[475,370,311]:[269,24,12]);
    pairs[rel]=stats;
  }
  const table={};
  for(const cue of ['不算','略去','假如','已经']){
    const part=prior.filter(r=>r.group==='cue'&&r.modal==='能否'&&r.cue===cue);
    let ranked=0,exact=0,predicate=0,position=0,all=0;
    for(const family of Object.values(Object.groupBy(part,r=>r.family)))for(const s of seeds){
      const byFirst=Object.groupBy(family,r=>Number(r.block.split('/')[1])^Number(!r.first));
      const wins=[],indices=[];
      for(const [first,items] of Object.entries(byFirst)){
        assert.equal(items.length,2);
        ranked+=Number(items.every(r=>rank(r,s)));
        exact+=Number(items.every(r=>correct(r,s)));
        for(const r of items){
          const j=higher(r,s);
          assert(j>=0);
          indices.push(j);
          wins.push(j^Number(first));
        }
      }
      predicate+=Number(new Set(wins).size===1);
      position+=Number(new Set(indices).size===1);
      all+=Number(family.every(r=>rank(r,s)));
    }
    table[cue]=[ranked,exact,predicate,position,all];
  }
  assert.deepEqual(table['不算'],[13,2,81,9,2]);
  assert.deepEqual(table['略去'],[126,9,36,0,42]);
  const scope=rows.filter(r=>r.group==='scope');
  assert.equal(scope.length,2400);
  for(const [kind,v] of Object.entries(Object.groupBy(scope,r=>r.kind))){
    const byOrder=Object.groupBy(v,x=>x.family+'/'+x.order);
    const expected=summary.order[kind];
    assert.equal(Object.keys(byOrder).length,80);
    for(const s of seeds){
      let ranked=0,swap=0,six=0,triples=0;
      for(const items of Object.values(byOrder)){
        const one=items.filter(r=>!r.multi),two=items.find(r=>r.label==='11');
        assert.equal(one.length,2);
        ranked+=Number(one.every(r=>rank(r,s)));
        const ok=one.every(r=>correct(r,s));
        swap+=Number(ok);
        six+=Number(ok&&correct(two,s));
        triples+=Number(one.every(r=>!r.stop[s].count)&&two.stop[s].count);
      }
      for(const [k,n] of Object.entries({rank:ranked,swap,six,countTriple:triples})){
        assert.equal(expected[k].seed[s],n/80);
      }
    }
  }
  // Post hoc signed contrast. Positive values mean that the relative margin moved toward the requested item.
  const changes={};
  for(const [kind,v] of Object.entries(Object.groupBy(scope,r=>r.kind))){
    const logit=p=>Math.log(p/(1-p));
    let positive=0,negative=0,stable=0,unchanged=0,n=0;
    for(const group of Object.values(Object.groupBy(v,r=>r.family+'/'+r.order))){
      for(const s of seeds){
        const a=group.find(x=>x.label==='10'),b=group.find(x=>x.label==='01');
        const [x,y]=at(a,s),[u,w]=at(b,s);
        const delta=logit(x)-logit(y)-logit(u)+logit(w);
        positive+=Number(delta>0);
        negative+=Number(delta<0);
        stable+=Number(higher(a,s)===higher(b,s)&&higher(a,s)>=0);
        unchanged+=Number(a.stop[s].count===b.stop[s].count);
        n++;
      }
    }
    changes[kind]={n,positive,negative,stable,unchanged};
  }
  return {comparisons,pairs,table,changes};
}

const file=p=>readFileSync(new URL(p,import.meta.url));
const bytes=file('outputs/transfer.json.gz');
const summary=JSON.parse(file('outputs/summary.json'));
assert.equal(createHash('sha256').update(bytes).digest('hex'),summary.sha256);
const prior=JSON.parse(gunzipSync(file('../liuyao-role-transfer-v01/outputs/transfer.json.gz')));
const replay=JSON.parse(file('outputs/replay.json'));
assert.deepEqual(replay.thresholds,JSON.parse(file('../liuyao-role-transfer-v01/outputs/replay.json')).thresholds);
assert(replay.flips===0&&replay.afterStop===0&&replay.n===5760);
console.log(verify(JSON.parse(gunzipSync(bytes)),prior,summary,replay.thresholds));
