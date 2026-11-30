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
function audit(){
  const fresh=freshQuestions();
  assert.equal(fresh.length,48);
  assert.equal(new Set(fresh.map(r=>r.id)).size,48);
  for(const group of ['background','excluded','restatement','related','same','mixed','joined','plain'])assert.equal(fresh.filter(r=>r.group===group).length,6);
  assert.equal(fresh.filter(r=>r.multi).length,24);
  for(const row of fresh){
    let end=0;
    for(const span of row.spans){
      assert(span.start>=end && span.end>span.start);
      assert.equal(row.text.slice(span.start,span.end),span.text);
      assert.equal(span.goal!==null,['request','restatement'].includes(span.role));
      end=span.end;
    }
    const goals=new Set(row.spans.map(s=>s.goal).filter(Boolean));
    assert.equal(row.multi,goals.size>1);
    if(row.multi) assert.equal(row.route,null);
  }
  const oldAddition=addition();
  const priorDir='experiments/liuyao-route-admission-v01/';
  const prior=[...historical(),...training(),...testing(),...newTrain(),...newTest(),...trainRows(),...testRows(),...flatten(families()),...freshEval(),...oldAddition.original,...oldAddition.diverse,...evaluation(),...members.train,...members.dev,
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


const roles=['background','excluded','mention'];
const relations=['same','independent'];
function pairFeatures(a,b){
  const features=a.map((x,i)=>Math.abs(x-b[i]));
  features[511]=a.reduce((dot,x,i)=>dot+x*b[i],0);
  return features;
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


async function spanVector(text,span,context,encode){
  if(!context) return encode(span.text);
  return encode(text.slice(0,span.start)+'【'+span.text+'】'+text.slice(span.end));
}
async function train(){
  const encode=cachedEncoder(await makeEncoder());
  const model={source:process.env.GITHUB_SHA,arms:{}};
  for(const context of [false,true]){
    const roleRows=[],pairRows=[];
    for(const row of training()){
      const mentions=[];
      for(const span of row.spans){
        const vector=await spanVector(row.text,span,context,encode);
        roleRows.push({vector,label:span.goal?'mention':span.role});
        if(span.goal){
          for(const prior of mentions){
            pairRows.push({vector:pairFeatures(vector,prior.vector),label:prior.goal===span.goal?'same':'independent'});
          }
          mentions.push({goal:span.goal,vector});
        }
      }
    }
    assert.deepEqual(roles.map(l=>roleRows.filter(r=>r.label===l).length),[11,11,82]);
    assert.deepEqual(relations.map(l=>pairRows.filter(r=>r.label===l).length),[10,26]);
    for(const balanced of [false,true]){
      const fitHead=balanced?balancedFit:fit;
      const name=context?(balanced?'both':'context'):(balanced?'balance':'original');
      model.arms[name]={context,roles:fitHead(roleRows,roles),relations:fitHead(pairRows,relations)};
    }
  }
  writeFileSync('factor-weights.json',JSON.stringify(model)+'\n');
}
function candidates(text){
  return Array.from(text.matchAll(/[^，。！？；、,!?;\s]+/gu),m=>({start:m.index,end:m.index+m[0].length,text:m[0]}));
}
// Merge mentions only when the learned relation agrees with every member of that group.
async function extract(text,model,encode){
  const spans=[],groups=[];
  let confidence=1;
  for(const span of candidates(text)){
    const vector=await spanVector(text,span,model.context,encode);
    const p=probabilities(model.roles,vector),prob=Math.max(...p),role=roles[p.indexOf(prob)];
    confidence=Math.min(confidence,prob);
    let goal=null;
    if(role==='mention'){
      let match=-1;
      for(const [i,group] of groups.entries()){
        const same=group.map(other=>probabilities(model.relations,pairFeatures(vector,other))[0]);
        for(const value of same) confidence=Math.min(confidence,Math.max(value,1-value));
        if(same.every(value=>value>=0.5)){match=i;break;}
      }
      if(match===-1){match=groups.length;groups.push([]);}
      goal=match+1;
      groups[match].push(vector);
    }
    spans.push({...span,role,goal});
  }
  return {spans,count:groups.length,available:spans.length>=2 && groups.length>0 && confidence>=0.55};
}
function select(model,v,min) {
  const p=probabilities(model,v), i=p.indexOf(Math.max(...p));
  return p[i]>=min ? model.labels[i] : null;
}



async function score(){
  const bytes=readFileSync('factor-weights.json'),candidate=JSON.parse(bytes);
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

  const rows=[];
  for(const [panel,questions] of [['fresh',freshQuestions()],['spans',testing()],['related',newTest()],['focus',testRows()]]){
    for(const row of questions){
      const whole=await encode(row.text),baseScore=probabilities(baseline.count,whole)[1];
      const baseStop=baseScore>=0.5;
      const arms={baseline:await applyGate(baseStop,row.text,whole)};
      for(const [name,head] of Object.entries(candidate.arms)){
        const goals=await extract(row.text,head,encode);
        const stop=goals.available?goals.count>1:baseStop;
        const prediction=await applyGate(stop,row.text,whole);
        if(stop) assert.equal(prediction.locatorCalls+prediction.routeCalls,0);
        arms[name]={...prediction,used:goals.available,...(row.spans?{found:goals.spans}:{})};
      }
      rows.push({panel,...row,baseScore,arms});
    }
  }
  const prior=frozen(here+'/outputs/report.json','b170922f4b5a55c99f7fc8ebea0118524b6c2b0f');
  const drift=[];
  for(const r of prior.rows){
    const panel=r.panel==='fresh'?'spans':r.panel;
    const current=rows.find(x=>x.panel===panel&&x.id===r.id);
    assert(current);
    for(const [legacy,key] of [['baseline','baseline'],['candidate','original']]){
      const a=r[legacy],b=current.arms[key];
      if(a.stop!==b.stop||a.route!==b.route)drift.push({panel,id:r.id,key,prior:a,current:b});
    }
  }
  const historicalScore=rows.find(r=>r.panel==='related'&&r.id==='E3-3').baseScore;
  const stats=summarize(rows);
  const metrics={source:candidate.source,stats,drift,historicalScore,weightDigest:hash(bytes)};
  const report={...metrics,rows};
  writeFileSync('factor-report.json',JSON.stringify(report,null,2)+'\n');
  console.log('METRICS '+JSON.stringify(metrics));
  function emit(name,blob){
    const zipped=gzipSync(blob);
    console.log(name+'_META '+JSON.stringify({length:zipped.length,blob:createHash('sha1').update('blob '+zipped.length+'\0').update(zipped).digest('hex')}));
    for(const part of zipped.toString('base64').match(/.{1,1800}/g)) console.log(name+' '+part);
  }
  emit('REPORT',readFileSync('factor-report.json'));
  emit('WEIGHT',bytes);
}
function summarize(rows){
  const stats={};
  for(const panel of ['fresh','spans','related','focus']){
    const all=rows.filter(r=>r.panel===panel), groups={all};
    if(panel==='fresh') for(const group of new Set(all.map(r=>r.group)))groups[group]=all.filter(r=>r.group===group);
    stats[panel]={};
    for(const [group,items] of Object.entries(groups)){
      const m={n:items.length,multi:items.filter(r=>r.multi).length,single:items.filter(r=>!r.multi).length,known:items.filter(r=>r.route!=null).length};
      for(const k of Object.keys(all[0].arms)){
        const v=r=>r.arms[k];
        m[k]={miss:items.filter(r=>r.multi&&!v(r).stop).length,falseStop:items.filter(r=>!r.multi&&v(r).stop).length,
          multiSelected:items.filter(r=>r.multi&&v(r).route!==null).length,correct:items.filter(r=>r.route&&r.route===v(r).route).length};
        if(k!=='baseline'){
          m[k].used=items.filter(r=>v(r).used).length;
          if(items[0].spans){
            const signature=spans=>JSON.stringify(spans.filter(s=>s.goal).map(s=>[s.start,s.end,s.goal]));
            m[k].exact=items.filter(r=>signature(r.spans)===signature(v(r).found)).length;
          }
        }
      }
      stats[panel][group]=m;
    }
  }
  return stats;
}
const phase=process.argv[2];
if(phase==='audit') audit();
else if(phase==='train') await train();
else if(phase==='score') await score();
else throw Error('Expected audit, train or score');
