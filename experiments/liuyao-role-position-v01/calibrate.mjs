import {readFileSync,writeFileSync} from 'node:fs';
import {manifest,digest,seeds,attach} from './shared.mjs';
import {countHead} from '../liuyao-architecture-comparison-v01/features.mjs';
import {probabilities} from '../liuyao-question-routing-v01/model.mjs';
import {tune,folds} from '../liuyao-binding-reliability-v01/reliability.mjs';


const base=countHead();
const weights=readFileSync('out/heads.pt');
function calibrate(panel){
  const cuts={},cv={},budgets={};
  const rows=attach(panel,readFileSync('out/'+panel+'-scores.json.gz'),v=>probabilities(base,v)[1]);
  for(const key of Object.keys(rows[0].s).filter(k=>k!=='base')){
    const proxy=rows.map(r=>({family:r.family,multi:r.multi,n:2,reasons:{},
      s:{base:r.s.base,role:r.s[key],binding:r.s[key],reason:r.s.base,rawHead:r.s.base}}));
    budgets[key]=tune(proxy).role;
    cuts[key]=budgets[key].matched;
    cv[key]=folds(proxy).map(f=>({held:f.held,cut:f.cuts.role.matched,val:f.validation.role}));
  }
  return {cuts,cv,budgets};
}
writeFileSync('out/calibration.json',JSON.stringify({source:process.env.GITHUB_SHA,
  run:process.env.GITHUB_RUN_ID,snapshot:manifest.sha256,panels:manifest.panels,weights:digest(weights),
  seeds,steps:900,...calibrate('cal'),original:calibrate('originalCal')}));
