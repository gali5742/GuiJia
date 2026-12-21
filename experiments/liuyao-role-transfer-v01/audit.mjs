import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';

function audit(rows,cuts){
  const seeds=Object.keys(cuts);
  const check=(ok)=>{if(!ok) throw Error('Inconsistent transfer evidence');};
  check(rows.length===4081 && new Set(rows.map(r=>r.id)).size===rows.length);
  let decisions=0;
  for(const r of rows) for(const seed of seeds){
    const t=cuts[seed];
    for(const [k,p] of Object.entries(r.scores[seed])){
      check(Number.isFinite(p)&&Number(p>=(t[k]??t.direct))===r.stop[seed][k]);
      decisions++;
    }
  }
  const test=rows.filter(r=>r.group==='test');
  const bounds={};
  for(const m of ['top2','rank2','top4','links','near']){
    let falseStops=0,stops=0,forcedFalse=0,forcedStop=0,onlyMain=0,onlyOther=0,onlyOne=0;
    for(const r of test){
      const ids=r.ids[m];
      const hits=r.ids.start.map((a,i)=>ids.filter(x=>a<=x&&x<=r.ids.end[i]).length);
      const unique=hits.filter(x=>x>0).length;
      check(unique===r.audit[m][0]);
      check(new Set(ids).size===ids.length);
      const one=unique===1&&Math.max(...hits)===ids.length;
      if(one) onlyOne++;
      for(const seed of seeds){
        if(!r.stop[seed][m]) continue;
        if(one) check(ids.length>=2);
        if(r.multi){
          stops++;if(one) forcedStop++;
        }else{
          falseStops++;
          if(one){
            forcedFalse++;
            if(r.roles[hits.findIndex(x=>x>0)][2]) onlyMain++;else onlyOther++;
          }
        }
      }
    }
    bounds[m]={onlyOne,falseStops,forcedFalse,onlyMain,onlyOther,stops,forcedStop};
  }
  const grid=new Map(rows.filter(r=>r.group==='cue').map(r=>[[r.block,r.modal,r.cue].join('/'),r]));
  const blocks=[...new Set(rows.filter(r=>r.group==='cue').map(r=>r.block))];
  check(blocks.length===160&&grid.size===2560);
  const crossed={};
  for(const modal of ['能否','能不能']) for(const k of ['base','T0','count','span','near']){
    const bySeed=[];
    for(const s of seeds){
      const deltas=new Map();
      const counts={flip:0,correct:0,reverse:0,allFour:0,allEight:0,ordered:0};
      for(const b of blocks){
        const get=c=>grid.get([b,modal,c].join('/'));
        const stop=c=>get(c).stop[s][k];
        const good=c=>stop(c)===Number(get(c).multi);
        counts.flip+=Number(stop('假如')!==stop('要是'));
        counts.correct+=Number(good('不算')&&good('也算'));
        counts.reverse+=Number(!good('不算')&&!good('也算'));
        counts.ordered+=Number(get('不算').scores[s][k]<get('也算').scores[s][k]);
        const lo=get('不算').scores[s][k],hi=get('也算').scores[s][k];
        if(lo<hi){
          deltas.set(lo,(deltas.get(lo)??0)+1);
          deltas.set(hi,(deltas.get(hi)??0)-1);
        }
        const four=['假如','要是','不算','也算'];
        counts.allFour+=Number(four.every(good));
        counts.allEight+=Number([...four,'假如已经','已经','略去','追加'].every(good));
      }
      let live=0;
      counts.oracle=0;
      for(const x of [...deltas.keys()].sort((x,y)=>x-y)){
        live+=deltas.get(x);
        counts.oracle=Math.max(counts.oracle,live);
      }
      check(live===0&&counts.oracle>=counts.correct);
      bySeed.push(counts);
    }
    crossed[modal+'/'+k]=bySeed;
  }
  return {decisions,bounds,crossed};
}

const read=name=>readFileSync(new URL('./outputs/'+name,import.meta.url));
const rows=JSON.parse(gunzipSync(read('transfer.json.gz')));
const output=audit(rows,JSON.parse(read('replay.json')).thresholds);
assert.deepEqual(output,JSON.parse(read('audit.json')));
console.log('Verified thresholds, duplicate bounds and cue intervals:',output.decisions);
