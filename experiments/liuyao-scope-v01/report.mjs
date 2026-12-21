import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';

function analyze(rows,cuts,previous){
  const seeds=Object.keys(cuts);
  assert.deepEqual(seeds,['103','271','811']);
  const old=rows.filter(r=>r.group==='test'), fresh=rows.filter(r=>r.group==='scope');
  assert.equal(old.length,640);
  assert.equal(fresh.length,2400);
  const replay={checks:0,flips:0,idChanges:0,maxGap:0};
  for(const [i,r] of old.entries()){
    const p=previous[i];
    assert.equal(r.id,p.id);
    if(JSON.stringify(r.ids)!==JSON.stringify(p.ids))replay.idChanges++;
    for(const s of seeds)for(const [k,v] of Object.entries(p.scores[s])){
      replay.checks++;
      replay.flips+=Number(p.stop[s][k]!==r.stop[s][k]);
      replay.maxGap=Math.max(replay.maxGap,Math.abs(v-r.scores[s][k]));
    }
  }
  const avg=v=>v.reduce((a,b)=>a+Number(b),0)/v.length;
  const ratio=x=>Number(x.toFixed(6));
  const maps=(obj,f)=>Object.fromEntries(Object.entries(obj).map(([k,v])=>[k,f(v,k)]));
  function summarize(data){
    const groups=Object.values(Object.groupBy(data,x=>x.family));
    assert.equal(groups.length,40);
    const bySeed=Object.groupBy(data,x=>x.seed);
    return maps(data[0].m,(_,k)=>{
      const point=xs=>avg(xs.map(x=>x.m[k]));
      const cluster=groups.map(point);
      let rng=37185;
      const draw=Array.from({length:10000},()=>{
        let sum=0;
        for(let j=0;j<40;j++){
          rng=(Math.imul(rng,1664525)+1013904223)>>>0;
          sum+=cluster[Math.floor(rng/4294967296*40)];
        }
        return sum/40;
      }).sort((a,b)=>a-b);
      const mean=avg(cluster);
      assert(Number.isFinite(mean)&&Math.abs(mean-point(data))<1e-9);
      return {n:data.length,mean:ratio(mean),ci:[ratio(draw[249]),ratio(draw[9750])],
        seed:maps(bySeed,v=>ratio(point(v)))};
    });
  }
  function duplicate(panel){
    const out={};
    for(const method of ['links','near','rank2','top4']){
      const side=()=>({stop:0,singleRange:0,both:0,other:0,hidden:0,removed:0,removedSingleRange:0});
      const stats=out[method]={single:side(),multi:side()};
      for(const r of panel)for(const s of seeds){
        const ids=r.ids[method], z=stats[r.multi?'multi':'single'];
        const active=ids.filter(i=>r.tokenScores[s][i]>=cuts[s].direct);
        assert.equal(Number(active.length>=2),r.stop[s][method]);
        if(active.length<2)continue;
        z.stop++;
        const ranges=new Set(active.map(i=>r.ids.start.findIndex((l,j)=>l<=i&&i<=r.ids.end[j])));
        const one=ranges.size===1&&!ranges.has(-1);
        if(one){z.singleRange++;if(r.audit[method][0]===2)z.hidden++;}
        else if(ranges.has(0)&&ranges.has(1))z.both++;
        else z.other++;
        if(method==='links'&&!r.stop[s].near){z.removed++;z.removedSingleRange+=Number(one);}
      }
    }
    return out;
  }
  const order={},full={},local={},differences=[];
  const logit=x=>Math.log(x/(1-x));
  const add=(obj,k,v)=>(obj[k]??=[]).push(v);
  const groups=Object.groupBy(fresh,r=>r.family);
  for(const [family,items] of Object.entries(groups)){
    assert.equal(items.length,60);
    for(const seed of seeds){
      const tc=cuts[seed].direct;
      const score=r=>r.rolesBySeed[seed];
      const exact=r=>score(r).every((v,i)=>Number(v>=tc)===r.roles[i][2]);
      for(const [kind,part] of Object.entries(Object.groupBy(items,r=>r.kind))){
        const winners=[];
        for(const direction of [0,1]){
          const set=part.filter(r=>r.order===direction);
          const get=label=>set.find(x=>x.label===label);
          const a=get('10'),b=get('01'),c=get('11');
          for(const r of set){
            assert.equal(r.multi,!r.label.includes('0'));
            assert.deepEqual(r.roles.map(x=>x[2]),[...r.label].map(x=>Number(x!=='0')));
            assert(score(r).every(p=>p>0&&p<1));
          }
          const [x,y]=score(a),[v,w]=score(b);
          const m={rank:x>y&&w>v,possible:Math.min(x,w)>Math.max(y,v),
            swap:exact(a)&&exact(b),six:exact(a)&&exact(b)&&exact(c),
            respond:x>v&&w>y,main:avg([x>=tc,w>=tc]),excluded:avg([y>=tc,v>=tc])};
          for(const k of ['base','T0','count','near','span']){
            const stop=r=>r.stop[seed][k];
            m[k+'Triple']=!stop(a)&&!stop(b)&&!!stop(c);
            m[k+'Miss']=!stop(c);
            m[k+'Release']=1-(stop(a)+stop(b))/2;
            m[k+'WrongRoute']=!stop(c)&&!!c.routes[0];
          }
          add(order,kind,{family,seed,direction,m});
          for(const [i,j] of [[x,y],[v,w]])winners.push(i===j?-1:Number(i<j));
          if(get('1+'))for(const [r,q,f] of [[a,get('1+'),1],[b,get('+1'),0]]){
            const u=score(r)[f],p=score(q)[f],h=score(r)[1-f],l=score(q)[1-f];
            add(local,kind,{family,seed,m:{focusUp:p>u,mainUp:l>h,
              focusGreater:logit(p)-logit(u)>logit(l)-logit(h),
              countUp:q.scores[seed].count>r.scores[seed].count,
              countPair:!r.stop[seed].count&&!!q.stop[seed].count,all:exact(r)&&exact(q)}});
          }
        }
        const [a,b,c,d]=winners;
        add(full,kind,{family,seed,m:{predicate:a===b&&c===d&&a+c===1,
          position:a>=0&&winners.every(v=>v===a),rankAll:a===0&&b===1&&c===0&&d===1}});
      }
    }
  }
  for(const [i,x] of order.omit.entries()){
    const y=order.exclude[i];
    assert(x.family===y.family&&x.seed===y.seed&&x.direction===y.direction);
    differences.push({...x,m:{rank:x.m.rank-y.m.rank,swap:x.m.swap-y.m.swap}});
  }
  return {replay,duplicate:duplicate(old),order:maps(order,summarize),full:maps(full,summarize),
    local:maps(local,summarize),omitMinusExclude:summarize(differences)};
}

const read=p=>JSON.parse(gunzipSync(readFileSync(p)));
const previous=read('experiments/liuyao-role-transfer-v01/outputs/transfer.json.gz').filter(r=>r.group==='test');
const result=analyze(read('proof/transfer.json.gz'),JSON.parse(readFileSync('proof/replay.json')).thresholds,previous);
result.sha256=createHash('sha256').update(readFileSync('proof/transfer.json.gz')).digest('hex');
writeFileSync('proof/summary.json',JSON.stringify(result,null,2)+'\n');
console.log(result.replay,result.duplicate.near,result.omitMinusExclude);
