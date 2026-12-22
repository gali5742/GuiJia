// Post-hoc diagnostics on archived scores. No fit or threshold revision.
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
const read=k=>JSON.parse(gunzipSync(readFileSync(new URL('outputs/'+k+'.json.gz',import.meta.url))));
const {test}=read('panels'), {probes:p,ids}=read('scores');
const results={};
for(let i=0;i<test.length;i+=5){
  const first=test[i];
  if(!['prefix','novel'].includes(first.group))continue;
  const labels=[first.mode+'/'+first.group];
  if(first.mode==='distinct')labels.push(first.kind);
  for(const label of labels){
    const t=results[label]??={n:0,reverse:0,bothFirst:0,bothLast:0,rank:0,ties:0,clauseRank:0,rankFour:0,spanFour:0,spanFive:0};
    let ranks=0, spans=0, pass=true;
    for(let j=i;j<i+5;j++){
      const r=test[j];
      assert.equal(r.id,ids[j]);
      pass&&=(p.cue_multi[j]>=0)===r.multi;
      if(r.multi)continue;
      const [u,v]=p.pos_event[j], [a,b]=p.pos_clause[j];
      t.n++;
      t.reverse+=Number(u<0&&v>=0);
      t.bothFirst+=Number(u>=0&&v>=0);
      t.bothLast+=Number(u<0&&v<0);
      t.rank+=Number(u>v);
      t.ties+=Number(u===v);
      t.clauseRank+=Number(a>b);
      const [index,act]=p.cue[j],target=(index>=0)===(act>=0)?0:1;
      if(u!==v)ranks+=Number((u>v?target:1-target)===r.target);
      // Derive order solely from the two clauses on either side of the comma.
      const chunks=r.text.split('。').filter(s=>s.split('能否').length===3);
      assert.equal(chunks.length,1);
      const parts=chunks[0].split('，');
      assert.equal(parts.length,2);
      const start=r.text.indexOf(chunks[0]), cut=start+parts[0].length;
      for(const [j,[lo,hi]] of r.roles.slice(0,2).entries()){
        assert(lo>=start&&hi<=start+chunks[0].length);
        assert(j===0?hi<=cut:lo>cut);
      }
      spans+=Number(target===r.target);
    }
    t.rankFour+=Number(ranks===4);
    t.spanFour+=Number(spans===4);
    t.spanFive+=Number(spans===4&&pass);
  }
}
for(const [k,v] of Object.entries(results))console.log('ORDER '+k+' '+JSON.stringify(v));
