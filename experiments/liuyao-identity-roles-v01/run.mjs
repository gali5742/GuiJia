import {fitLocator,locateSpan,spanFeatures} from '../liuyao-referent-span-v01/spans.mjs';
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {gzipSync, gunzipSync} from 'node:zlib';
import {probabilities} from '../liuyao-question-routing-v01/model.mjs';
import {embedder} from '../../scripts/liuyao-semantic-v013-candidate-v05-route-sufficiency-execution-lib.mjs';

const oldDir = 'experiments/liuyao-topic-expansion-v01';
const prev = 'experiments/liuyao-question-routing-v01';
const threshold = 0.3638543865367481;
const hash = x => createHash('sha256').update(x).digest('hex');
function frozen(path, sha) {
  assert.equal(execFileSync('git', ['hash-object',path], {encoding:'utf8'}).trim(),sha,path);
  return JSON.parse(readFileSync(path,'utf8'));
}

const addition = () => frozen(oldDir+'/training.json','e7dffacb2419216dc08f32b29def978dbaec368e');
const evaluation = () => frozen(oldDir+'/evaluation.json','4b6323b1bc7f5205b11bad76a3066c2fe7281734');
const members = frozen(prev+'/members.json','26ac61b60257a96e050848c6646fa0c7754c19c6');
const base = frozen(prev+'/outputs/weights.json','6b9f3ca550e231220cd5f74f005641d7c16b9940');
const historical = () => frozen('data/liuyao-semantic-v013-candidate-v10-fallback-identity-v08-training.json','78b792a615c048b7bb804997628f8cb0e4fe703e').rows;
const makeEncoder = () => embedder({encoderExecution:frozen('data/liuyao-semantic-embedding-execution-contract-v0.1.json','f8ecd4edac2d69b1dd6519e7fd7ca041222ee0a5').encoder});

const last='experiments/liuyao-contrast-training-v01';
const families=()=>frozen(last+'/training.json','2e125f702f8174c802776d8d904c224fdee4a7a5');
const freshEval=()=>frozen(last+'/evaluation.json','2a99451484e6654a651c6fe38663a9dd0f2d2f10');
const flatten=fs=>fs.flatMap(f=>f.questions.map((q,i)=>({...q,id:f.id+'-'+i,family:f.id})));

const dir='experiments/liuyao-original-focus-expansion-v01';
const trainRows=()=>frozen(dir+'/training.json','1da11f211977f7ccbf739755590ecc415a584e0a');
const testRows=()=>frozen(dir+'/evaluation.json','5157e4fffa347c461be4d1e93ac8a5808fd3f454');
const split=text=>text.split(/[，。！？；、,!?;]+/u).map(s=>s.trim()).filter(Boolean);

const experiment='experiments/liuyao-related-questions-v01';
const newTrain=()=>frozen(experiment+'/training.json','c3e2391c791e0ffb24efcb7c49a1ce23e8981240');
const newTest=()=>frozen(experiment+'/evaluation.json','c1a0c7e35d302d09f531837712311a35d4b6429b');

const here='experiments/liuyao-independent-goals-v01';
const training=()=>frozen(here+'/training.json','5382274dda4e450f4ea862840415f52cb81b08a4');
const testing=()=>frozen(here+'/evaluation.json','3d17038b1920850e209f13c79c30800ae4074cec');

const freshQuestions=()=>frozen('experiments/liuyao-goal-context-balance-v01/evaluation.json','e093ec1983617c2487b9648f419f5acf2a1627dd');

const folder='experiments/liuyao-second-outcome-v01';
const pairsTrain=()=>frozen(folder+'/training.json','36970f73881f1bc0b9b4f7bbfe286ea03fe1467b');
const pairsEval=()=>frozen(folder+'/evaluation.json','3d90f887ce4a6e96aa93905eac77e1d38915d741');
function expand(pairs){
  return pairs.flatMap(p=>['same','extra'].map(key=>({id:p.id+'-'+key,family:p.id,block:p.block,kind:p.kind,
    text:p.lead+p.separator+p[key],multi:key==='extra',route:key==='same'?p.route:null})));
}

const samples=kind=>kind==='train'?frozen('experiments/liuyao-request-referent-v01/training.json','b0b14807b5faedd4ad5791ef791cd3626eccab95'):frozen('experiments/liuyao-request-referent-v01/evaluation.json','8d6a951520042a26461208c3af2ea7f4e82f770a');
const variants=['same','ref','outcome','fact','excluded'];
function scenarios(families){
  return families.flatMap(f=>variants.map(variant=>{
    const part=[f.lead,f[variant]];
    if(f.reverse)part.reverse();
    const multi=['ref','outcome'].includes(variant);
    return {id:f.id+'-'+variant,family:f.id,dimension:f.kind,variant,text:part.join('，'),multi,route:multi?null:f.route};
  }));
}

const marked=kind=>kind==='train'?frozen('experiments/liuyao-referent-span-v01/training.json','0079307cad6c23fe43a77a85e0ecf20f184bfbf7'):frozen('experiments/liuyao-referent-span-v01/evaluation.json','ac123421e41257df2dd71a64c12f2a4dec3ce01a');
const keys=['lead',...variants];
function examples(families){
  return families.flatMap(f=>variants.map(variant=>{
    const clauses=[f.lead,f[variant]];
    if(f.reverse)clauses.reverse();
    const multi=['ref','outcome'].includes(variant);
    return {id:f.id+'-'+variant,family:f.id,dimension:f.kind,variant,clauses,text:clauses.map(s=>s.text).join('，'),multi,route:multi?null:f.route};
  }));
}

const folderHere='experiments/liuyao-alias-contrast-v01';
const trainContrasts=()=>frozen(folderHere+'/training.json','122a751894c216defe1ddccbf7e4725cdc1dd6b4');
const evalContrasts=()=>frozen(folderHere+'/evaluation.json','00616e2b351a60e7564c2261fc054d9a0ca693a8');
// Each surface form appears on both sides of the identity decision.
const contrasts=[
  ['a','aa','alias'],['b','bb','alias'],
  ['a','bb','cross'],['b','aa','cross'],
  ['a','b','minimal'],['aa','bb','minimal']
];
function contrastQuestions(fs,repeat=false){
  return fs.flatMap(f=>[...contrasts,['a','other','outcome'],...(repeat?[['a','repeat','repeat']]:[])].map(([x,y,variant],i)=>{
    const clauses=[f[x],f[y]];
    if(f.reverse)clauses.reverse();
    const multi=!['alias','repeat'].includes(variant);
    return {id:f.id+'-'+i,family:f.id,dimension:f.kind,variant,clauses,text:clauses.map(c=>c.text).join('，'),multi,route:multi?null:f.route};
  }));
}

const rolesDir='experiments/liuyao-identity-roles-v01';
const roleTrain=()=>frozen(rolesDir+'/training.json','d9b41944ac67c6d37928adfa28cc7733a3173438');
const roleTest=()=>frozen(rolesDir+'/evaluation.json','ac2fa255731bc8b7dc9732672b887f4236f19ea7');
const surfaces=['a','aa','b','bb'];
const slots=['first','second'];
function validateTerms(t){
  for(const k of slots){const g=t[k];assert(g.start>=0&&g.end>g.start&&g.end<=t.text.length);assert.equal(g.text,t.text);assert.equal(t.text.slice(g.start,g.end),g.span);}
  assert(t.first.end<=t.second.start||t.second.end<=t.first.start);
}
function audit(){
  const train=roleTrain(),test=roleTest(),fresh=contrastQuestions(test,true);
  assert.equal(fresh.length,96);
  const used=new Set([...trainContrasts().flatMap(f=>surfaces.map(k=>f[k])),...evalContrasts().flatMap(f=>surfaces.map(k=>f[k].span)),...['train','eval'].flatMap(s=>marked(s).flatMap(f=>keys.map(k=>f[k].span)))]);
  for(const f of train)for(const k of surfaces){const t=f[k];validateTerms(t);assert(!used.has(t.text));used.add(t.text);}
  for(const f of test){
    for(const k of [...surfaces,'repeat','other']){
      const x=f[k];assert.equal(x.text.slice(x.start,x.end),x.span);assert.equal(x.span,x.terms.text);
      validateTerms(x.terms);assert.deepEqual(split(x.text),[x.text]);
      if(surfaces.includes(k)){assert(!used.has(x.span));used.add(x.span);}
      else assert.equal(x.span,f.a.span);
    }
  }
  for(const kind of ['direction','person','item','event']){
    assert.equal(train.filter(f=>f.kind===kind).length,4);
    assert.equal(test.filter(f=>f.kind===kind).length,3);
  }
  const oldAddition=addition();
  const priorDir='experiments/liuyao-route-admission-v01/';
  const prior=[...contrastQuestions(evalContrasts()),...examples(marked("train")),...examples(marked("eval")),...historical(),...scenarios(samples('train')),...scenarios(samples('eval')),...expand(pairsTrain()),...expand(pairsEval()),...freshQuestions(),...training(),...testing(),...newTrain(),...newTest(),...trainRows(),...testRows(),...flatten(families()),...freshEval(),...oldAddition.original,...oldAddition.diverse,...evaluation(),...members.train,...members.dev,
    ...frozen(priorDir+'calibration.json','69514ef148b0ca1edb0ad1246565050374fb07cb'),
    ...frozen(priorDir+'confirmation.json','7527c0a439e9177e826f99d57b23f0b3598c3984')];
  function repr(row) {
    const text = row.text.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]/gu,'');
    const chars = Array.from(text);
    assert(chars.length>=3);
    return {text,id:row.id,grams:new Set(chars.slice(2).map((_,i)=>chars.slice(i,i+3).join('')))};
  }
  const seen = prior.map(repr);
  let maximum = 0, comparisons = 0;
  for (const row of fresh.map(repr)) {
    for (const prior of seen) {
      let common = 0;
      for (const g of row.grams) if (prior.grams.has(g)) common++;
      const j = common/(row.grams.size+prior.grams.size-common);
      assert(row.text!==prior.text && j<0.82, row.id+' matches '+prior.id);
      maximum=Math.max(maximum,j);
      comparisons++;
    }
    seen.push(row);
  }
  console.log('AUDIT '+JSON.stringify({comparisons,maximum}));
}




function cachedEncoder(encode){
  const cache=new Map();
  return async text=>{
    if(!cache.has(text)) cache.set(text,await encode(text));
    return cache.get(text);
  };
}



function balancedFit(rows, labels) {
  const dimensions=512;
  const frequencies=labels.map(label=>rows.filter(row=>row.label===label).length);
  assert(frequencies.every(n=>n>0));
  const weights = labels.map(() => new Float64Array(dimensions));
  const model = {labels, weights, bias: labels.map(() => 0)};
  const order = rows.map((_, i) => i);
  const targets = rows.map(row => labels.indexOf(row.label));
  assert(targets.every(k => k >= 0));
  let seed = 7541;
  for (let epoch = 0; epoch < 100; epoch++) {
    for (let i = order.length - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const j = Math.floor((seed / 4294967296) * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const rate = 0.15 / (1 + epoch / 30);
    for (const i of order) {
      const vector = rows[i].vector;
      const p = probabilities(model, vector);
      for (let k = 0; k < labels.length; k++) {
        const sampleWeight=rows.length/(labels.length*frequencies[targets[i]]);
        const delta = sampleWeight*((k === targets[i] ? 1 : 0) - p[k]);
        model.bias[k] += rate * delta;
        for (let j = 0; j < dimensions; j++) {
          weights[k][j] += rate * (delta * vector[j] - 0.0001 * weights[k][j]);
        }
      }
    }
  }
  assert(model.bias.every(Number.isFinite) && weights.every(w => w.every(Number.isFinite)));
  return {...model, weights: weights.map(w => Array.from(w))};
}



// Rescale centered cosine to let the small linear head use it alongside coordinate differences.
function features(a,b){
  const v=a.map((x,i)=>Math.abs(x-b[i]));
  v[511]=5*(a.reduce((s,x,i)=>s+x*b[i],0)-0.7);
  return v;
}

const relationLabels=['same','ref','outcome'];
function relationFeatures(a,b,x,y){
  const vector=features(a,b);
  // Overlap is a soft feature, including for paraphrases and similar distinct entities.
  const grams=text=>new Set(Array.from(text).slice(1).map((_,i)=>text.slice(i,i+2)));
  const one=grams(x),two=grams(y);
  const common=[...one].filter(g=>two.has(g)).length;
  vector[510]=common/Math.max(1,one.size+two.size-common);
  return vector;
}

function withSpan(full,extras){
  const copy=full.slice();
  for(let i=0;i<6;i++)copy[504+i]=extras?.[i]??0;
  return copy;
}

const idLabels=['different','identical'];
async function identityVector(encode,x,y){
  const a=await encode(x),b=await encode(y);
  const tips=spanFeatures(x,y,a,b);
  const vector=features(a,b);
  for(let i=0;i<tips.length;i++)vector[506+i]=tips[i];
  return vector;
}

function makeTerms(locator){
  const cache=new Map();
  return text=>{
    if(!cache.has(text))cache.set(text,slots.map(k=>locateSpan(text,locator[k]).text));
    return cache.get(text);
  };
}
async function align(encode,vector,left,right){
  const out=vector.slice();
  async function signals(x,y){
    const v=spanFeatures(x,y,await encode(x),await encode(y));
    return [v[0],v[1],v[5]];
  }
  const first=await signals(left[0],right[0]),second=await signals(left[1],right[1]);
  const crossA=await signals(left[0],right[1]),crossB=await signals(left[1],right[0]);
  for(let i=0;i<3;i++){
    out[497+i]=first[i];out[500+i]=second[i];out[503+i]=(crossA[i]+crossB[i])/2;
  }
  return out;
}
async function train(){
  const fs=roleTrain(),names=fs.flatMap(f=>surfaces.map(k=>f[k]));
  const locator=Object.fromEntries(slots.map(k=>[k,fitLocator(names.map(t=>t[k]))]));
  const encode=cachedEncoder(await makeEncoder()),terms=makeTerms(locator),plain=[],aligned=[];
  async function add(x,y,same){
    const label=idLabels[Number(same)],vector=await identityVector(encode,x,y);
    plain.push({label,vector});
    aligned.push({label,vector:await align(encode,vector,terms(x),terms(y))});
  }
  for(const f of marked('train')){
    await add(f.lead.span,f.same.span,true);await add(f.lead.span,f.ref.span,false);
  }
  const groups=[...trainContrasts(),...fs.map(f=>Object.fromEntries(surfaces.map(k=>[k,f[k].text])))];
  for(const f of groups)for(const [x,y,kind] of contrasts)await add(f[x],f[y],kind==='alias');
  assert.equal(plain.length,272);
  const expanded=balancedFit(plain,idLabels);
  for(const f of groups)for(const k of surfaces)await add(f[k],f[k],true);
  assert.equal(plain.length,432);
  const model={source:process.env.GITHUB_SHA,locator,expanded,repeat:balancedFit(plain,idLabels),aligned:balancedFit(aligned,idLabels)};
  writeFileSync('roles-weights.json',JSON.stringify(model)+'\n');
}
function select(model,v,min) {
  const p=probabilities(model,v), i=p.indexOf(Math.max(...p));
  return p[i]>=min ? model.labels[i] : null;
}



async function score(){
  const bytes=readFileSync('roles-weights.json'),candidate=JSON.parse(bytes);
  assert.equal(hash(bytes),process.env.LOCK_DIGEST);
  assert.equal(candidate.source,process.env.GITHUB_SHA);
  const path=dir+'/outputs/weights.json.gz';
  assert.equal(execFileSync('git',['hash-object',path],{encoding:'utf8'}).trim(),'3680accd94ad4b0656ef8b45c5a0016f45e4f9f4');
  const weights=JSON.parse(gunzipSync(readFileSync(path)));
  const gz=readFileSync(last+'/outputs/weights.json.gz');
  assert.equal(hash(gunzipSync(gz)),'084a8481077635a78c27ddddafb9c18858807353233fcdd3405f5816467fff1a');
  const baseline=JSON.parse(gunzipSync(gz)), encode=cachedEncoder(await makeEncoder());
  function old(v){
    const extra=select(baseline.extension,v,0.5);
    if(extra && extra!=='other') return extra;
    const route=select(base.routes,v,threshold);
    return route==='unresolved'?null:route;
  }
  function expanded(v,whole){
    const pred=select(weights.router,v,0.5);
    return pred && pred!=='other'?pred:old(whole);
  }
  async function locate(text){
    const parts=split(text);
    let best=null,score=-Infinity;
    for(const part of parts){
      const probability=probabilities(weights.locator,await encode(part))[1];
      if(probability>score){best=part;score=probability;}
    }
    return best??text;
  }


  async function applyGate(stop,text,whole){
    if(stop) return {stop,route:null,routeCalls:0,locatorCalls:0};
    const target=await locate(text);
    return {stop,route:expanded(await encode(target),whole),routeCalls:1,locatorCalls:1};
  }


  const priorPath='experiments/liuyao-request-referent-v01/outputs/weights.json.gz';
  assert.equal(execFileSync('git',['hash-object',priorPath],{encoding:'utf8'}).trim(),'947c9dddf76c1aa306314d71191f9e58a4299253');
  const previous=JSON.parse(gunzipSync(readFileSync(priorPath)));
  function classify(head,v){const ps=probabilities(head,v),conf=Math.max(...ps);return {label:head.labels[ps.indexOf(conf)],conf};}

  const spanPath='experiments/liuyao-referent-span-v01/outputs/weights.json.gz';
  assert.equal(execFileSync('git',['hash-object',spanPath],{encoding:'utf8'}).trim(),'2d9f91ee68c484f899127e4a93a68ba57fd2c036');
  const anchor=JSON.parse(gunzipSync(readFileSync(spanPath)));

  const idPath=folderHere+'/outputs/weights.json.gz';
  assert.equal(execFileSync('git',['hash-object',idPath],{encoding:'utf8'}).trim(),'048bb8dff1f816560d27814b29b84aa5575f18c5');
  const oldID=JSON.parse(gunzipSync(readFileSync(idPath))).contrast;
  const heads={prior:oldID,expanded:candidate.expanded,repeat:candidate.repeat,aligned:candidate.aligned};
  const arms=['retained','span',...Object.keys(heads)],predictTerms=makeTerms(candidate.locator);
  async function compare(full,marks,goldTerms){
    const [x,y]=marks;
    const vector=await identityVector(encode,x,y),terms=goldTerms??marks.map(predictTerms);
    const aligned=await align(encode,vector,...terms);
    const extra=spanFeatures(x,y,await encode(x),await encode(y));
    const input=withSpan(full,extra);
    const baseProb=probabilities(anchor.span,input);
    assert.deepEqual(anchor.span.labels,relationLabels);
    const links={span:classify(anchor.span,input)},identity={};
    for(const [arm,head] of Object.entries(heads)){
      const p=probabilities(head,arm==='aligned'?aligned:vector)[1];
      identity[arm]={same:p>=0.5,prob:p};
      const outcome=baseProb[2],ps=[(1-outcome)*p,(1-outcome)*(1-p),outcome];
      const conf=Math.max(...ps);links[arm]={label:relationLabels[ps.indexOf(conf)],conf};
    }
    return {links,identity,terms};
  }
  const panels={fresh:contrastQuestions(roleTest(),true),aliases:contrastQuestions(evalContrasts()),anchor:examples(marked('eval')),previous:scenarios(samples('eval')),crossed:expand(pairsEval()),factor:freshQuestions(),goals:testing(),related:newTest(),focus:testRows()};
  const rows=[];
  for(const [panel,questions] of Object.entries(panels))for(const q of questions){
    const v=await encode(q.text),rawStop=probabilities(baseline.count,v)[1]>=0.5;
    const parts=split(q.text);
    let roles=null,actual=null,located=null,oracle=null,manual=null;
    if(parts.length===2){
      const a=await encode(parts[0]),b=await encode(parts[1]);
      roles=[a,b].map(x=>classify(previous.roles,x));
      const full=relationFeatures(a,b,...parts);
      located=parts.map(t=>locateSpan(t,anchor.locator));
      actual=await compare(full,located.map(s=>s.text));
      if(panel==='fresh'){
        const marks=q.clauses.map(c=>c.span);
        oracle=await compare(full,marks);
        manual=await compare(full,marks,q.clauses.map(c=>slots.map(k=>c.terms[k].span)));
      }
    }
    const states={};
    for(const arm of arms){
      let stop=rawStop,used=false;
      if(actual&&arm!=='retained'&&roles.every(r=>r.conf>=0.55)){
        const n=roles.filter(r=>r.label==='mention').length,link=actual.links[arm];
        if(n===2&&link.conf>=0.55){stop=link.label!=='same';used=true;}
        else if(n===1){stop=false;used=true;}
      }
      const out=await applyGate(stop,q.text,v);
      assert.equal(out.routeCalls+out.locatorCalls,stop?0:2);
      states[arm]={stop,route:out.route,used,routeCalls:out.routeCalls,locatorCalls:out.locatorCalls};
    }
    rows.push({panel,id:q.id,family:q.family,text:q.text,multi:q.multi,route:q.route,variant:q.variant,dimension:q.dimension,states,
      ...(panel==='fresh'?{gold:q.clauses,located,roles,actual,oracle,manual}:{})});
  }
  const stats={};
  for(const panel of Object.keys(panels)){
    const all=rows.filter(r=>r.panel===panel);
    const groups={all};
    if(panel==='fresh')for(const k of ['alias','cross','minimal','outcome','repeat'])groups[k]=all.filter(r=>r.variant===k);
    stats[panel]={};
    for(const [key,items] of Object.entries(groups)){
      const o={single:items.filter(r=>!r.multi).length,multi:items.filter(r=>r.multi).length,known:items.filter(r=>r.route).length};
      for(const arm of arms){
        const v=r=>r.states[arm];
        o[arm]={miss:items.filter(r=>r.multi&&!v(r).stop).length,falseStop:items.filter(r=>!r.multi&&v(r).stop).length,
          multiSelected:items.filter(r=>r.multi&&v(r).route!==null).length,correct:items.filter(r=>r.route&&v(r).route===r.route).length,used:items.filter(r=>v(r).used).length};
      }
      stats[panel][key]=o;
    }
  }

  const fresh=rows.filter(r=>r.panel==='fresh');

  const diagnostic={};
  for(const source of ['manual','oracle','actual']){
    diagnostic[source]={};
    for(const arm of Object.keys(heads)){
      const exact=r=>r[source].identity[arm].same===['alias','repeat','outcome'].includes(r.variant);
      const summary={};
      for(const k of ['alias','cross','minimal','outcome','repeat','reverse']){
        const sample=fresh.filter(r=>k==='reverse'?r.dimension==='direction'&&['minimal','cross'].includes(r.variant):r.variant===k);
        summary[k]=sample.filter(exact).length;
      }
      summary.allSix=roleTest().filter(f=>fresh.filter(r=>r.family===f.id&&['alias','cross','minimal'].includes(r.variant)).every(exact)).length;
      diagnostic[source][arm]=summary;
    }
  }
  const bounds=new Map();
  for(const r of fresh)r.gold.forEach((g,i)=>bounds.set(g.text,r.located[i].start===g.start&&r.located[i].end===g.end));
  diagnostic.spanExact=[...bounds.values()].filter(Boolean).length;
  diagnostic.spanTotal=bounds.size;
  const uniqueNames=roleTest().flatMap(f=>surfaces.map(k=>f[k].terms));
  diagnostic.terms={total:uniqueNames.length,first:0,second:0,both:0};
  for(const name of uniqueNames){
    const found=predictTerms(name.text),ok=slots.map((k,i)=>found[i]===name[k].span);
    slots.forEach((k,i)=>diagnostic.terms[k]+=Number(ok[i]));diagnostic.terms.both+=Number(ok.every(Boolean));
  }
  const gold=diagnostic.oracle;
  const goldPass=gold.aligned.repeat===12&&gold.aligned.outcome===12&&gold.aligned.reverse>gold.prior.reverse&&['alias','minimal','cross'].every(k=>gold.aligned[k]>=gold.prior[k]);
  function passes(m,arm){
    const a=m.aligned,b=m[arm];
    return a.miss<=b.miss&&a.falseStop<=b.falseStop&&a.multiSelected<=b.multiSelected&&a.correct>=b.correct;
  }
  const panelsPass=Object.values(stats).every(p=>['retained','span','prior'].every(arm=>passes(p.all,arm)));
  const retain=goldPass&&panelsPass&&stats.fresh.all.aligned.miss<stats.fresh.all.prior.miss;
  const metrics={source:candidate.source,stats,diagnostic,goldPass,panelsPass,retain,weightDigest:hash(bytes)};
  writeFileSync('roles-report.json',JSON.stringify({...metrics,rows},null,2)+'\n');
  console.log('METRICS '+JSON.stringify(metrics));
  for(const r of fresh.filter(r=>r.variant==='cross'&&r.dimension==='direction'))console.log('DIRECTION '+JSON.stringify({text:r.text,marks:r.gold.map(c=>c.span),auto:r.located.map(s=>s.text),terms:r.oracle.terms,identity:r.oracle.identity.aligned,stop:r.states.aligned.stop}));
  function emit(name,bytes){
    const zip=gzipSync(bytes);
    console.log(name+'_META '+JSON.stringify({length:zip.length,blob:createHash('sha1').update('blob '+zip.length+'\0').update(zip).digest('hex')}));
    for(const part of zip.toString('base64').match(/.{1,1800}/g))console.log(name+' '+part);
  }
  emit('REPORT',readFileSync('roles-report.json'));emit('WEIGHT',bytes);
}
const phase=process.argv[2];
if(phase==='audit') audit();
else if(phase==='train') await train();
else if(phase==='score') await score();
else throw Error('Expected audit, train or score');
