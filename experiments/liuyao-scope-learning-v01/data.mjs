import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
const read=p=>readFileSync(new URL(p,import.meta.url));
const prior=p=>JSON.parse(gunzipSync(read('../liuyao-'+p+'-v01/outputs/panels.json.gz')));
const old=prior('role-joint');
const regression=prior('scope').test.filter(x=>x.group==='scope');
const oldTexts=[...Object.values(old).flat(),...regression].map(r=>r.text);
const norm=t=>t.replace(/[\p{P}\s]/gu,'');
const seen=new Set(oldTexts.map(norm)), terms=new Set(), shared=[];
const groups={local:[],broad:[],validation:[],test:[]};
const names=['小霁','阿珊','小秋','小卓','小青','阿青','小柳','阿樱','小蕾','阿韵'];
for(const [i,line] of read('terms.txt').toString().trim().split(/\r?\n/).entries()){
  const [topic,person,...pairs]=line.split(' ');
  assert.equal(pairs.length,9);
  for(const [j,pair] of pairs.entries()){
    const family=i+'-'+j;
    const actor=i===0||i===3?person:j<4?person:j===4?'小沐':names[i];
    const [p,q]=pair.split('/');
    for(const term of [p,q]){
      assert(term&&!terms.has(term));
      if(oldTexts.some(x=>x.includes(term)))shared.push([family,term]);
      terms.add(term);
    }
    for(const direction of [0,1]){
      const [x,y]=direction?[q,p]:[p,q];
      const a=actor+'能否'+x,b=actor+'能否'+y,stem=a+'，'+b+'。';
      const tail=(...endings)=>endings.map(t=>stem+t);
      const direct=(neg,pos)=>[a+'，'+b+neg,a+neg+'，'+b,a+pos+'，'+b+pos];
      const forms={
        skip:direct('不问','也想问'), omit:direct('这项略去','这项也请回答'),
        ignore:direct('这件先别答','这件也要答'), remove:direct('这条免答','这条请答'),
        ordinal:tail('只回答第一问','只回答第二问','两问都回答'),
        cancel:tail('后一个问题撤回','前一个问题撤回','两个问题都保留'),
        exclude:direct('这项不算','这项也算'),
        front:['只看第一件事。','只看第二件事。','两件事都要看。'].map(h=>h+stem),
        correct:tail('更正一下，我问前一项，不问后一项','更正一下，我问后一项，不问前一项','更正一下，两项都问'),
        refer:tail('前者要答，后者不用答','前者不用答，后者要答','前者后者都要答'),
        repeat:tail('我只想知道能否'+x,'我只想知道能否'+y,'两件事都想知道'),
        condition:[a+'，假如'+actor+y,'假如'+actor+x+'，'+b,a+'，'+b]
      };
      const sets=j<4?{local:['skip','omit','ignore','remove'],broad:['skip','omit','ordinal','cancel']}:
        j===4?{validation:['skip','omit','ordinal','cancel']}:
        {test:['skip','omit','ordinal','cancel','exclude','front','correct','refer','repeat','condition']};
      for(const [panel,kinds] of Object.entries(sets))for(const [slot,kind] of kinds.entries()){
        for(const [n,text] of forms[kind].entries()){
          const label=['10','01','11'][n];
          const roles=[x,y].map((term,k)=>{
            const l=text.indexOf(term);
            assert(l>=0);
            return [l,l+term.length,Number(label[k]),false];
          });
          assert(roles[0][1]<=roles[1][0]);
          if(!(panel==='broad'&&slot<2))assert(!seen.has(norm(text)),text);
          seen.add(norm(text));
          groups[panel].push({id:[panel,family,direction,slot,label].join('/'),text,family,direction,
            kind,label,topic,roles,multi:n===2});
        }
      }
    }
  }
}
assert.equal(terms.size,180);
const panels={...groups,train:old.train,cal:old.cal,hist:old.hist,control:old.control,
  written:old.written,legacy:old.test,regression};
for(const [key,rs] of Object.entries(panels)){
  if(!groups[key])for(const [i,r] of rs.entries()){
    r.id=key+'/'+i;
    if(!['train','cal'].includes(key))delete r.roles;
  }
  assert.equal(new Set(rs.map(r=>r.id)).size,rs.length);
}
const sizes=Object.fromEntries(Object.entries(panels).map(([k,v])=>[k,v.length]));
assert.deepEqual(Object.values(sizes),[960,960,240,2400,1200,300,6070,80,40,640,2400]);
console.log({sizes,shared});
writeFileSync('out/material.json',JSON.stringify({sizes,shared}));
writeFileSync('out/panels.json.gz',gzipSync(JSON.stringify(panels)));
