import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
const read=p=>readFileSync(new URL(p,import.meta.url));
const text=p=>read(p).toString().trim().split(/\r?\n/);
const legacy=JSON.parse(gunzipSync(read('../liuyao-scope-learning-v01/outputs/panels.json.gz')));
const norm=x=>x.replace(/[\p{P}\s]/gu,'');
const prior=Object.values(legacy).flat().map(r=>norm(r.text));
const used=new Set(), overlap=[],terms=new Set();
const panels={train:[],test:[]};
const old=text('../liuyao-scope-learning-v01/terms.txt'),fresh=text('events.txt');
const templates={
  number:['第一问','第二问','只回答@','不回答@','两问都回答'],
  previous:['前一项','后一项','@保留','@撤回','两项都保留'],
  former:['前者','后者','只看@','跳过@','两者都看'],
  item:['第一件事','第二件事','请保留@','请删去@','请保留两件事'],
  mixA:['前一项','后一项','只回答@','不回答@','两项都回答'],
  mixB:['第一问','第二问','@保留','@撤回','两问均保留'],
  novelA:['头一个问题','末一个问题','我只想知道@','@就不用看了','这两个问题我都想知道'],
  novelB:['第一条','第二条','请单独解答@','请排除@','请一并解答两条'],
  correction:['前者','后者','改一下，问@，不问#','改一下，不问@，问#','改一下，两者都问'],
  echo:['','','只答@','不答@','两件都答']
};
const groups={number:'seen',previous:'seen',mixA:'mix',mixB:'mix',novelA:'novel',novelB:'novel',
  preA:'prefix',preB:'prefix',correction:'correction',echo:'echo'};
templates.preA=templates.novelA;
templates.preB=templates.novelB;
for(const panel of ['train','test']){
  const input=panel==='train'?old:fresh;
  const kinds=panel==='train'?['number','previous','former','item']:Object.keys(groups);
  for(const [i,line] of input.entries()){
    const [topic,actor,...items]=line.split(' ');
    assert.equal(topic,old[i].split(' ')[0]);
    for(const [j,item] of items.slice(0,4).entries()){
      const [x,y]=item.split('/');
      for(const t of [x,y]){
        assert(t&&!terms.has(t),t);
        terms.add(t);
        if(panel==='test'&&prior.some(v=>v.includes(t)))overlap.push([i,j,t]);
      }
      const scenarios=[['distinct',[actor,x],[actor,y]]];
      if(panel==='test'&&j===0)scenarios.push(['person',[i===3?'泉溪镇':'小橙',x],[i===3?'青岚镇':'小葵',x]]);
      if(panel==='test'&&j===1)scenarios.push(['occasion',[actor+'本月',y],[actor+'下月',y]]);
      for(const [mode,a,b] of scenarios)for(const order of [0,1]){
        const clauses=(order?[b,a]:[a,b]).map(([who,what])=>[who+'能否'+what,what]);
        for(const kind of kinds){
          const [one,two,yes,no,both]=templates[kind];
          const keys=kind==='echo'?clauses.map(c=>c[0]):[one,two];
          for(const [idx,act] of [[0,1],[1,1],[0,-1],[1,-1],[-1,0]]){
            const target=act===1?idx:act===-1?1-idx:-1;
            const cue=act===0?both:(act===1?yes:no).replace('@',keys[idx]).replace('#',keys[1-idx]);
            const prefix=groups[kind]==='prefix',body=clauses.map(c=>c[0]).join('，');
            const sentence=prefix?cue+'。'+body:body+'。'+cue;
            const roles=[];
            let cursor=prefix?cue.length+1:0;
            for(const [k,[c,p]] of clauses.entries()){
              const end=cursor+c.length;
              roles.push([end-p.length,end,Number(target===-1||target===k),false]);
              assert.equal(sentence.slice(end-p.length,end),p);
              cursor=end+1;
            }
            const start=prefix?0:body.length+1;
            roles.push([start,start+cue.length,0,true]);
            const family=panel+'-'+i+'-'+j;
            const id=[family,mode,order,kind,idx,act].join('/');
            assert(!used.has(norm(sentence)),id);
            used.add(norm(sentence));
            panels[panel].push({id,text:sentence,topic,family,mode,order,kind,group:groups[kind]||'train',
              idx,act,target,multi:!act,roles});
          }
        }
      }
    }
  }
}
assert.equal(panels.train.length,1600);
assert.equal(panels.test.length,6000);
assert.equal(terms.size,160);
const seen=new Set(prior);
const reusedTrain=panels.train.filter(r=>seen.has(norm(r.text)));
const duplicate=panels.test.filter(r=>seen.has(norm(r.text)));
assert(reusedTrain.every(r=>r.kind==='number'));
assert.equal(reusedTrain.length,240);
const material={train:1600,test:6000,overlap,duplicate:duplicate.length,reusedTrain:reusedTrain.length};
console.log(material);
assert.equal(duplicate.length,0);
writeFileSync('out/material.json',JSON.stringify(material));
writeFileSync('out/panels.json.gz',gzipSync(JSON.stringify(panels)));
