import {fitLocator,locateSpan,spanFeatures} from './spans.mjs';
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
function audit(){
  const train=marked('train'),test=marked('eval'),fresh=[...examples(train),...examples(test)];
  assert.equal(train.length,16);assert.equal(test.length,12);assert.equal(new Set(fresh.map(r=>r.id)).size,140);
  const earlier=new Set(train.flatMap(f=>keys.map(k=>f[k].text)));
  for(const [set,n] of [[train,4],[test,3]]){
    for(const kind of ['direction','person','item','event'])assert.equal(set.filter(f=>f.kind===kind).length,n);
    for(const f of set)for(const key of keys){
      const x=f[key];assert(x.start>=0&&x.end>x.start&&x.end<=x.text.length);
      assert.equal(x.text.slice(x.start,x.end),x.span);assert.deepEqual(split(x.text),[x.text]);
      if(set===test)assert(!earlier.has(x.text));
    }
  }
  const oldAddition=addition();
  const priorDir='experiments/liuyao-route-admission-v01/';
  const prior=[...historical(),...scenarios(samples('train')),...scenarios(samples('eval')),...expand(pairsTrain()),...expand(pairsEval()),...freshQuestions(),...training(),...testing(),...newTrain(),...newTest(),...trainRows(),...testRows(),...flatten(families()),...freshEval(),...oldAddition.original,...oldAddition.diverse,...evaluation(),...members.train,...members.dev,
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
async function train(){
  const encode=cachedEncoder(await makeEncoder()),wholeRows=[],spanRows=[];
  async function add(a,b,label,marks){
    const full=relationFeatures(await encode(a),await encode(b),a,b);
    const extras=marks?spanFeatures(...marks,await encode(marks[0]),await encode(marks[1])):null;
    wholeRows.push({label,vector:withSpan(full,null)});
    spanRows.push({label,vector:withSpan(full,extras)});
  }
  for(const f of pairsTrain()){await add(f.lead,f.same,'same');await add(f.lead,f.extra,f.kind==='entity'?'ref':'outcome');}
  for(const f of samples('train'))for(const k of relationLabels)await add(f.lead,f[k],k);
  const fs=marked('train');
  for(const f of fs)for(const k of relationLabels)await add(f.lead.text,f[k].text,k,[f.lead.span,f[k].span]);
  assert.equal(wholeRows.length,144);
  const model={source:process.env.GITHUB_SHA,locator:fitLocator(fs.flatMap(f=>keys.map(k=>f[k]))),
    full:balancedFit(wholeRows,relationLabels),span:balancedFit(spanRows,relationLabels)};
  writeFileSync('anchor-weights.json',JSON.stringify(model)+'\n');
}
function select(model,v,min) {
  const p=probabilities(model,v), i=p.indexOf(Math.max(...p));
  return p[i]>=min ? model.labels[i] : null;
}



async function score(){
  const bytes=readFileSync('anchor-weights.json'),candidate=JSON.parse(bytes);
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
  async function compare(full,marks){
    const v=spanFeatures(...marks,await encode(marks[0]),await encode(marks[1]));
    return classify(candidate.span,withSpan(full,v));
  }
  const panels={fresh:examples(marked('eval')),previous:scenarios(samples('eval')),crossed:expand(pairsEval()),factor:freshQuestions(),goals:testing(),related:newTest(),focus:testRows()};
  const rows=[];
  for(const [panel,questions] of Object.entries(panels))for(const q of questions){
    const v=await encode(q.text),rawStop=probabilities(baseline.count,v)[1]>=0.5;
    const parts=split(q.text);
    let roles=null,links=null,located=null,oracle=null;
    if(parts.length===2){
      const a=await encode(parts[0]),b=await encode(parts[1]);
      roles=[a,b].map(x=>classify(previous.roles,x));
      const full=relationFeatures(a,b,...parts);
      located=parts.map(t=>locateSpan(t,candidate.locator));
      links={previous:classify(previous.relations,full),full:classify(candidate.full,withSpan(full,null)),span:await compare(full,located.map(s=>s.text))};
      if(q.clauses)oracle=await compare(full,q.clauses.map(c=>c.span));
    }
    const states={};
    for(const arm of ['retained','previous','full','span']){
      let stop=rawStop,used=false;
      if(links&&arm!=='retained'&&roles.every(r=>r.conf>=0.55)){
        const n=roles.filter(r=>r.label==='mention').length,link=links[arm];
        if(n===2&&link.conf>=0.55){stop=link.label!=='same';used=true;}
        else if(n===1){stop=false;used=true;}
      }
      const out=await applyGate(stop,q.text,v);
      assert.equal(out.routeCalls+out.locatorCalls,stop?0:2);
      states[arm]={stop,route:out.route,used};
    }
    rows.push({panel,id:q.id,text:q.text,multi:q.multi,route:q.route,variant:q.variant,dimension:q.dimension,states,
      ...(panel==='fresh'?{gold:q.clauses,located,links,oracle}:{})});
  }
  const stats={};
  for(const panel of Object.keys(panels)){
    const all=rows.filter(r=>r.panel===panel);
    const groups={all};
    if(panel==='fresh')for(const k of variants)groups[k]=all.filter(r=>r.variant===k);
    stats[panel]={};
    for(const [key,items] of Object.entries(groups)){
      const o={single:items.filter(r=>!r.multi).length,multi:items.filter(r=>r.multi).length,known:items.filter(r=>r.route).length};
      for(const arm of ['retained','previous','full','span']){
        const v=r=>r.states[arm];
        o[arm]={miss:items.filter(r=>r.multi&&!v(r).stop).length,falseStop:items.filter(r=>!r.multi&&v(r).stop).length,
          multiSelected:items.filter(r=>r.multi&&v(r).route!==null).length,correct:items.filter(r=>r.route&&v(r).route===r.route).length,used:items.filter(r=>v(r).used).length};
      }
      stats[panel][key]=o;
    }
  }
  const diagnostic={};const fresh=rows.filter(r=>r.panel==='fresh');
  for(const dim of ['all','direction','person','item','event']){
    const sub=fresh.filter(r=>dim==='all'||r.dimension===dim);
    const unique=new Map();
    for(const r of sub)r.gold.forEach((g,i)=>unique.set(g.text,[g,r.located[i]]));
    const values=[...unique.values()];
    const o={spans:values.length,exact:values.filter(([g,x])=>g.start===x.start&&g.end===x.end).length,
      meanCharF1:values.reduce((s,[g,x])=>s+2*Math.max(0,Math.min(g.end,x.end)-Math.max(g.start,x.start))/(g.end-g.start+x.end-x.start),0)/values.length};
    for(const k of relationLabels){
      const rel=sub.filter(r=>r.variant===k);o[k]={n:rel.length};
      for(const name of ['previous','full','span','oracle']){
        const get=r=>name==='oracle'?r.oracle:r.links[name];
        o[k][name]={exact:rel.filter(r=>get(r).label===k).length,binary:rel.filter(r=>(get(r).label==='same')===(k==='same')).length};
      }
    }
    diagnostic[dim]=o;
  }
  const noRegression=m=>m.span.falseStop<=m.retained.falseStop&&m.span.miss<=m.retained.miss&&m.span.multiSelected<=m.retained.multiSelected&&m.span.correct>=m.retained.correct;
  const retain=Object.values(stats).every(panel=>noRegression(panel.all))&&stats.fresh.ref.span.miss<stats.fresh.ref.previous.miss&&diagnostic.all.ref.span.exact>diagnostic.all.ref.full.exact;
  const metrics={source:candidate.source,stats,diagnostic,retain,weightDigest:hash(bytes)};
  const report={...metrics,rows};
  writeFileSync('anchor-report.json',JSON.stringify(report,null,2)+'\n');
  console.log('METRICS '+JSON.stringify(metrics));
  for(const r of fresh.filter(r=>r.variant==='ref'))console.log('REF '+JSON.stringify(r));
  function emit(name,bytes){
    const zip=gzipSync(bytes);
    console.log(name+'_META '+JSON.stringify({length:zip.length,blob:createHash('sha1').update('blob '+zip.length+'\0').update(zip).digest('hex')}));
    for(const part of zip.toString('base64').match(/.{1,1800}/g))console.log(name+' '+part);
  }
  emit('REPORT',readFileSync('anchor-report.json'));emit('WEIGHT',bytes);
}
const phase=process.argv[2];
if(phase==='audit') audit();
else if(phase==='train') await train();
else if(phase==='score') await score();
else throw Error('Expected audit, train or score');
