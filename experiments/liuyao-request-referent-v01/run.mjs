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
function audit(){
  const train=samples('train'),test=samples('eval');
  const fresh=[...scenarios(train),...scenarios(test)];
  assert.equal(fresh.length,140);assert.equal(new Set(fresh.map(r=>r.id)).size,140);
  const normalize=s=>s.normalize('NFKC').replace(/[\p{P}\s]/gu,'');
  const before=new Set(train.flatMap(f=>['lead',...variants].map(k=>normalize(f[k]))));
  for(const [collection,count] of [[train,4],[test,3]]){
    for(const dimension of ['person','item','service','event'])assert.equal(collection.filter(f=>f.kind===dimension).length,count);
    for(const f of collection){
      const parts=['lead',...variants].map(k=>f[k]);
      assert.equal(new Set(parts.map(normalize)).size,6);
      for(const text of parts){
        assert.deepEqual(split(text),[text]);
        if(collection===test)assert(!before.has(normalize(text)));
      }
    }
  }
  const oldAddition=addition();
  const priorDir='experiments/liuyao-route-admission-v01/';
  const prior=[...historical(),...expand(pairsTrain()),...expand(pairsEval()),...freshQuestions(),...training(),...testing(),...newTrain(),...newTest(),...trainRows(),...testRows(),...flatten(families()),...freshEval(),...oldAddition.original,...oldAddition.diverse,...evaluation(),...members.train,...members.dev,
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

const roleLabels=['background','excluded','mention'];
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
async function train(){
  const encode=cachedEncoder(await makeEncoder()),roles=[],relations=[];
  for(const row of training())for(const s of row.spans) roles.push({vector:await encode(s.text),label:s.goal?'mention':s.role});
  async function pair(a,b,label){relations.push({label,vector:relationFeatures(await encode(a),await encode(b),a,b)});}
  for(const p of pairsTrain()){
    await pair(p.lead,p.same,'same');await pair(p.lead,p.extra,p.kind==='entity'?'ref':'outcome');
  }
  for(const f of samples('train')){
    for(const k of ['lead',...variants]){
      roles.push({vector:await encode(f[k]),label:k==='fact'?'background':k==='excluded'?'excluded':'mention'});
    }
    for(const k of relationLabels)await pair(f.lead,f[k],k);
  }
  assert.equal(roles.length,200);assert.equal(relations.length,96);
  const model={source:process.env.GITHUB_SHA,roles:balancedFit(roles,roleLabels),relations:balancedFit(relations,relationLabels)};
  writeFileSync('referent-weights.json',JSON.stringify(model)+'\n');
}
function select(model,v,min) {
  const p=probabilities(model,v), i=p.indexOf(Math.max(...p));
  return p[i]>=min ? model.labels[i] : null;
}



async function score(){
  const bytes=readFileSync('referent-weights.json'),candidate=JSON.parse(bytes);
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

  const rolePath='experiments/liuyao-goal-context-balance-v01/outputs/weights.json.gz';
  assert.equal(execFileSync('git',['hash-object',rolePath],{encoding:'utf8'}).trim(),'0f64dad48733b7ee0958ba4f9bdf23e8ffc5d8f2');
  const roleHead=JSON.parse(gunzipSync(readFileSync(rolePath))).arms.balance.roles;

  const priorPath=folder+'/outputs/weights.json.gz';
  assert.equal(execFileSync('git',['hash-object',priorPath],{encoding:'utf8'}).trim(),'c84ad756bb75823f6d0571f3cdfc36268b106456');
  const prior=JSON.parse(gunzipSync(readFileSync(priorPath))).paired;
  const arms=['retained','previous','control','requests','referents','combined'];
  function classify(head,vector){
    const ps=probabilities(head,vector),best=Math.max(...ps);
    return {label:head.labels[ps.indexOf(best)],confidence:best,ps};
  }
  const panels={fresh:scenarios(samples('eval')),crossed:expand(pairsEval()),factor:freshQuestions(),goals:testing(),related:newTest(),focus:testRows()};
  const all=[];
  for(const [panel,questions] of Object.entries(panels))for(const q of questions){
    const whole=await encode(q.text),rawStop=probabilities(baseline.count,whole)[1]>=0.5;
    const parts=split(q.text);
    let role=null,relation=null;
    if(parts.length===2){
      const a=await encode(parts[0]),b=await encode(parts[1]);
      role={old:[a,b].map(v=>classify(roleHead,v)),next:[a,b].map(v=>classify(candidate.roles,v))};
      relation={old:classify(prior,features(a,b)),next:classify(candidate.relations,relationFeatures(a,b,...parts))};
    }
    const states={};
    for(const arm of arms){
      let stop=rawStop,used=false;
      if(role&&arm!=='retained'){
        const rr=['requests','combined'].includes(arm)?role.next:role.old;
        const link=['referents','combined'].includes(arm)?relation.next:relation.old;
        const confident=rr.every(r=>r.confidence>=0.55),mentions=rr.filter(r=>r.label==='mention').length;
        if(confident&&mentions===2&&link.confidence>=0.55){stop=link.label!=='same';used=true;}
        else if(arm!=='previous'&&confident&&mentions===1){stop=false;used=true;}
      }
      const result=await applyGate(stop,q.text,whole);
      assert.equal(result.routeCalls+result.locatorCalls,stop?0:2);
      states[arm]={stop,route:result.route,used};
    }
    all.push({panel,id:q.id,text:q.text,variant:q.variant,dimension:q.dimension,multi:q.multi,route:q.route,
      ...(panel==='fresh'?{family:q.family,role,relation}:{}),states});
  }
  const stats={};
  for(const panel of Object.keys(panels)){
    const g=all.filter(r=>r.panel===panel);
    const groups=panel==='fresh'?{all:g,...Object.fromEntries(variants.map(v=>[v,g.filter(r=>r.variant===v)]))}:{all:g};
    stats[panel]={};
    for(const [key,items] of Object.entries(groups)){
      const o={single:items.filter(x=>!x.multi).length,multi:items.filter(x=>x.multi).length,known:items.filter(x=>x.route).length};
      for(const arm of arms){
        const v=r=>r.states[arm];o[arm]={falseStop:items.filter(r=>!r.multi&&v(r).stop).length,miss:items.filter(r=>r.multi&&!v(r).stop).length,
          multiSelected:items.filter(r=>r.multi&&v(r).route!==null).length,correct:items.filter(r=>r.route&&v(r).route===r.route).length,used:items.filter(r=>v(r).used).length};
      }
      stats[panel][key]=o;
    }
  }
  const samplesForDiag=new Map(samples('eval').map(f=>[f.id,f]));
  const diagnostics={};
  for(const source of ['old','next']){
    const roleTest=new Map(),link={};
    for(const r of all.filter(r=>r.panel==='fresh')){
      const f=panels.fresh.find(q=>q.id===r.id);
      const rev=samplesForDiag.get(f.family).reverse;
      const expected=['mention',r.variant==='fact'?'background':r.variant==='excluded'?'excluded':'mention'];
      if(rev)expected.reverse();
      split(r.text).forEach((part,i)=>roleTest.set(part,{expected:expected[i],predicted:r.role[source][i].label}));
      if(relationLabels.includes(r.variant)){
        const rec=link[r.variant]??={n:0,binaryCorrect:0,fineCorrect:0};
        rec.n++;
        const label=r.relation[source].label;
        rec.binaryCorrect+=Number((r.variant==='same')===(label==='same'));
        rec.fineCorrect+=Number(label===r.variant);
      }
    }
    diagnostics[source]={role:Object.fromEntries(roleLabels.map(l=>{const rows=[...roleTest.values()].filter(r=>r.expected===l);
      return [l,{n:rows.length,exact:rows.filter(r=>r.predicted===l).length,binaryCorrect:rows.filter(r=>(r.predicted==='mention')===(l==='mention')).length}];})),link};
  }
  const g=stats.fresh.all;
  const noRegression=m=>m.combined.falseStop<=m.retained.falseStop&&m.combined.miss<=m.retained.miss&&m.combined.multiSelected<=m.retained.multiSelected&&m.combined.correct>=m.retained.correct;
  const retain=Object.values(stats).every(panel=>noRegression(panel.all))&&g.combined.miss<g.retained.miss&&stats.fresh.ref.combined.miss<stats.fresh.ref.previous.miss;
  const metrics={source:candidate.source,weightDigest:hash(bytes),stats,diagnostics,retain};
  const report={...metrics,rows:all};
  writeFileSync('referent-report.json',JSON.stringify(report,null,2)+'\n');
  console.log('METRICS '+JSON.stringify(metrics));
  for(const row of all.filter(r=>r.panel==='fresh'))console.log('FRESH '+JSON.stringify(row));
  function emit(name,bytes){
    const zip=gzipSync(bytes);
    console.log(name+'_META '+JSON.stringify({length:zip.length,blob:createHash('sha1').update('blob '+zip.length+'\0').update(zip).digest('hex')}));
    for(const part of zip.toString('base64').match(/.{1,1800}/g))console.log(name+' '+part);
  }
  emit('REPORT',readFileSync('referent-report.json'));emit('WEIGHT',bytes);
}
const phase=process.argv[2];
if(phase==='audit') audit();
else if(phase==='train') await train();
else if(phase==='score') await score();
else throw Error('Expected audit, train or score');
