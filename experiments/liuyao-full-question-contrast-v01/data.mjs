import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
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
const roleTest=()=>frozen(rolesDir+'/evaluation.json','ac2fa255731bc8b7dc9732672b887f4236f19ea7');

const target='experiments/liuyao-full-question-contrast-v01';
const newFamilies=kind=>kind==='train'?frozen(target+'/training.json','a6cab6db7cc2d69f5c992e4c18aa18f701a58f5c'):frozen(target+'/evaluation.json','8b6173c8804b43b44bda5efc5ddf667c273d352b');
// Toggle one factor, pairing each cell once per label. Alternate phrasing and order independently.
function grid(fs){
  return fs.flatMap((f,fi)=>['same','ref','outcome'].flatMap((variant,vi)=>{
    const mask=vi===0?1:(vi===1?4:2)+((fi+vi)%2);
    return f.cells.flatMap((cell,i)=>{
      const j=i^mask;
      if(i>=j)return [];
      const clauses=[cell,f.cells[j]];
      if((fi+i+vi)%2)clauses.reverse();
      const multi=variant!=='same';
      return [{id:f.id+'-'+variant+'-'+i,family:f.id,variant,clauses,
        text:clauses.map(x=>x.text).join('，'),multi,route:multi?null:f.routes[cell.goal]}];
    });
  }));
}
function panels(){
  return {fresh:grid(newFamilies('eval')),roles:contrastQuestions(roleTest(),true),aliases:contrastQuestions(evalContrasts()),anchor:examples(marked('eval')),previous:scenarios(samples('eval')),crossed:expand(pairsEval()),factor:freshQuestions(),goals:testing(),related:newTest(),focus:testRows()};
}
export function audit(){
  const tr=newFamilies('train'),te=newFamilies('eval'),fresh=[...grid(tr),...grid(te)];
  const clauses=new Set(),names=new Set();
  for(const fs of [tr,te]){
    assert.equal(fs.length,10);
    for(const f of fs){
      assert.equal(f.cells.length,8);assert.equal(new Set(f.routes).size,2);
      const these=new Set();
      for(const [i,x] of f.cells.entries()){
        assert.equal(x.object,i>>2);assert.equal(x.goal,(i>>1)%2);assert.equal(x.form,i%2);
        assert.equal(x.text.slice(x.start,x.start+x.span.length),x.span);
        assert(!clauses.has(x.text));clauses.add(x.text);these.add(x.span);assert.deepEqual(split(x.text),[x.text]);
      }
      for(const name of these){assert(!names.has(name));names.add(name);}
      for(const variant of ['same','ref','outcome']){
        const rows=grid([f]).filter(r=>r.variant===variant);
        assert.equal(rows.length,4);assert.equal(new Set(rows.flatMap(r=>r.clauses.map(x=>x.text))).size,8);
        for(const {clauses:[a,b]} of rows){
          assert.equal(a.object===b.object,variant!=='ref');assert.equal(a.goal===b.goal,variant!=='outcome');
        }
      }
    }
  }
  const oldAddition=addition();
  const priorDir='experiments/liuyao-route-admission-v01/';
  const prior=[...contrastQuestions(roleTest(),true),...contrastQuestions(evalContrasts()),...examples(marked("train")),...examples(marked("eval")),...historical(),...scenarios(samples('train')),...scenarios(samples('eval')),...expand(pairsTrain()),...expand(pairsEval()),...freshQuestions(),...training(),...testing(),...newTrain(),...newTest(),...trainRows(),...testRows(),...flatten(families()),...freshEval(),...oldAddition.original,...oldAddition.diverse,...evaluation(),...members.train,...members.dev,
    ...frozen(priorDir+'calibration.json','69514ef148b0ca1edb0ad1246565050374fb07cb'),
    ...frozen(priorDir+'confirmation.json','7527c0a439e9177e826f99d57b23f0b3598c3984')];
  function repr(row) {
    const text = row.text.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]/gu,'');
    const chars = Array.from(text);
    assert(chars.length>=3);
    return {text,id:row.id,family:row.family,grams:new Set(chars.slice(2).map((_,i)=>chars.slice(i,i+3).join('')))};
  }
  const seen = prior.map(repr);
  let maximum = 0, comparisons = 0;
  for (const row of fresh.map(repr)) {
    for (const prior of seen) {
      let common = 0;
      for (const g of row.grams) if (prior.grams.has(g)) common++;
      const j = common/(row.grams.size+prior.grams.size-common);
      assert(row.text!==prior.text && (row.family===prior.family||j<0.82), row.id+' matches '+prior.id);
      maximum=Math.max(maximum,j);
      comparisons++;
    }
    seen.push(row);
  }
  console.log('AUDIT '+JSON.stringify({comparisons,maximum}));
}




export {base,dir,hash,last,makeEncoder,marked,newFamilies,grid,panels,pairsTrain,samples,split,threshold};
