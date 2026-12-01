import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {gzipSync, gunzipSync} from 'node:zlib';
import {fit, probabilities} from '../liuyao-question-routing-v01/model.mjs';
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
function audit(){
  const train=pairsTrain(),test=pairsEval(),fresh=[...expand(train),...expand(test)];
  assert.equal(train.length,24);assert.equal(test.length,24);
  assert.equal(new Set(fresh.map(r=>r.id)).size,96);
  const halves=x=>x.flatMap(p=>[p.lead,p.same,p.extra]);
  const normalize=t=>t.normalize('NFKC').replace(/[\p{P}\s]/gu,'');
  const seenTrain=new Set(halves(train).map(normalize));
  assert(halves(test).every(t=>!seenTrain.has(normalize(t))));
  for(const part of halves([...train,...test])) assert.deepEqual(split(part),[part]);
  for(const pair of [...train,...test]) assert.notEqual(pair.same,pair.extra);
  const blocks=[...new Set(test.map(p=>p.block))];
  assert.equal(blocks.length,12);
  for(const block of blocks){
    const [a,b,...rest]=test.filter(p=>p.block===block);
    assert.equal(rest.length,0);assert.notEqual(a.lead,b.lead);
    assert.equal(a.same,b.extra);assert.equal(b.same,a.extra);assert.equal(a.separator,b.separator);
  }
  const oldAddition=addition();
  const priorDir='experiments/liuyao-route-admission-v01/';
  const prior=[...historical(),...freshQuestions(),...training(),...testing(),...newTrain(),...newTest(),...trainRows(),...testRows(),...flatten(families()),...freshEval(),...oldAddition.original,...oldAddition.diverse,...evaluation(),...members.train,...members.dev,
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



const pairLabels=['same','independent'];
// Rescale centered cosine to let the small linear head use it alongside coordinate differences.
function features(a,b){
  const v=a.map((x,i)=>Math.abs(x-b[i]));
  v[511]=5*(a.reduce((s,x,i)=>s+x*b[i],0)-0.7);
  return v;
}
async function train(){
  const encode=cachedEncoder(await makeEncoder()),oldPairs=[],added=[],suffix=[];
  for(const row of training()){
    const goals=row.spans.filter(s=>s.goal);
    for(let j=1;j<goals.length;j++){
      for(let i=0;i<j;i++){
        oldPairs.push({vector:features(await encode(goals[i].text),await encode(goals[j].text)),label:goals[i].goal===goals[j].goal?'same':'independent'});
      }
    }
  }
  for(const pair of pairsTrain()){
    const first=await encode(pair.lead);
    for(const [key,label] of [['same','same'],['extra','independent']]){
      const second=await encode(pair[key]);
      added.push({vector:features(first,second),label});
      suffix.push({vector:second,label});
    }
  }
  assert.equal(oldPairs.length,36);assert.equal(added.length,48);
  const model={source:process.env.GITHUB_SHA,control:balancedFit(oldPairs,pairLabels),
    paired:balancedFit([...oldPairs,...added],pairLabels),suffix:fit(suffix,pairLabels)};
  writeFileSync('pair-weights.json',JSON.stringify(model)+'\n');
}
function select(model,v,min) {
  const p=probabilities(model,v), i=p.indexOf(Math.max(...p));
  return p[i]>=min ? model.labels[i] : null;
}



async function score(){
  const bytes=readFileSync('pair-weights.json'),candidate=JSON.parse(bytes);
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
  const rows=[];
  for(const [panel,questions] of [['fresh',expand(pairsEval())],['factor',freshQuestions()],['goals',testing()],['related',newTest()],['focus',testRows()]]){
    for(const q of questions){
      const v=await encode(q.text),baseStop=probabilities(baseline.count,v)[1]>=0.5;
      const arms={baseline:await applyGate(baseStop,q.text,v)};
      const parts=split(q.text);
      let fv=null,eligible=false,suffixVote=null;
      if(parts.length===2){
        const a=await encode(parts[0]),b=await encode(parts[1]);
        fv=features(a,b);
        const mention=roleHead.labels.indexOf('mention');assert(mention>=0);
        eligible=[a,b].every(vec=>probabilities(roleHead,vec)[mention]>=0.55);
        suffixVote=probabilities(candidate.suffix,b)[1]>=0.5;
      }
      for(const name of ['control','paired']){
        const prob=fv?probabilities(candidate[name],fv)[1]:null;
        const used=eligible&&Math.max(prob,1-prob)>=0.55;
        const pred=await applyGate(used?prob>=0.5:baseStop,q.text,v);
        arms[name]={...pred,used,prob};
      }
      for(const pred of Object.values(arms)) if(pred.stop)assert.equal(pred.locatorCalls+pred.routeCalls,0);
      rows.push({panel,id:q.id,text:q.text,family:q.family,block:q.block,kind:q.kind,multi:q.multi,route:q.route,eligible,suffixVote,arms});
    }
  }
  const stats={};
  for(const panel of ['fresh','factor','goals','related','focus']){
    const subset=rows.filter(r=>r.panel===panel);
    const groups={all:subset};
    if(panel==='fresh')for(const kind of ['aspect','entity'])groups[kind]=subset.filter(r=>r.kind===kind);
    stats[panel]={};
    for(const [group,items] of Object.entries(groups)){
      const metric={n:items.length,multi:items.filter(r=>r.multi).length,single:items.filter(r=>!r.multi).length,known:items.filter(r=>r.route!=null).length};
      for(const key of ['baseline','control','paired']){
        const pred=r=>r.arms[key];
        const m={miss:items.filter(r=>r.multi&&!pred(r).stop).length,falseStop:items.filter(r=>!r.multi&&pred(r).stop).length,
          multiSelected:items.filter(r=>r.multi&&pred(r).route!==null).length,correct:items.filter(r=>r.route&&pred(r).route===r.route).length};
        if(key!=='baseline')m.used=items.filter(r=>pred(r).used).length;
        if(panel==='fresh'){
          const families=[...new Set(items.map(r=>r.family))];
          const pairCount=fn=>families.filter(f=>items.filter(r=>r.family===f).every(fn)).length;
          m.pairs=pairCount(r=>pred(r).stop===r.multi);
          if(key!=='baseline'){
            m.rawPairs=pairCount(r=>(pred(r).prob>=0.5)===r.multi);
            m.rawCorrect=items.filter(r=>(pred(r).prob>=0.5)===r.multi).length;
          }
        }
        metric[key]=m;
      }
      if(panel==='fresh')metric.suffixOnly=items.filter(r=>r.suffixVote===r.multi).length;
      stats[panel][group]=metric;
    }
  }
  const f=stats.fresh.all;
  const retain=f.paired.pairs>f.baseline.pairs && f.paired.pairs>f.control.pairs &&
    f.paired.miss<=f.baseline.miss && f.paired.falseStop<=f.baseline.falseStop && f.paired.correct>=f.baseline.correct &&
    ['factor','goals','related','focus'].every(p=>{const {baseline:a,paired:b}=stats[p].all;
      return b.miss<=a.miss && b.falseStop<=a.falseStop && b.multiSelected<=a.multiSelected && b.correct>=a.correct;});
  const metrics={source:candidate.source,weightDigest:hash(bytes),stats,retain};
  const report={...metrics,rows};
  writeFileSync('pair-report.json',JSON.stringify(report,null,2)+'\n');
  console.log('METRICS '+JSON.stringify(metrics));
  for(const row of rows)console.log('RESULT '+JSON.stringify(row));
  const packed=gzipSync(bytes);
  console.log('WEIGHT_META '+JSON.stringify({length:packed.length,blob:createHash('sha1').update('blob '+packed.length+'\0').update(packed).digest('hex')}));
  for(const part of packed.toString('base64').match(/.{1,1800}/g))console.log('WEIGHT '+part);
}
const phase=process.argv[2];
if(phase==='audit') audit();
else if(phase==='train') await train();
else if(phase==='score') await score();
else throw Error('Expected audit, train or score');
