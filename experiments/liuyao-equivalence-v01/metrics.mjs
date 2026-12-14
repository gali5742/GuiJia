import assert from 'node:assert/strict';

function groups(rows,key,summarize) {
  const result = {};
  for (const [name,part] of Map.groupBy(rows,key)) result[name] = summarize(part);
  return result;
}

function identity(rows) {
  const o = {n:rows.length,correct:0,both:0,bothAndCorrect:0,oneSurvivor:0,twoSurvivors:0};
  for (const r of rows) {
    const correct = (r.gold.score > 0) === !r.multi;
    o.correct += Number(correct);
    o.both += Number(r.gold.both);
    o.bothAndCorrect += Number(r.gold.both && correct);
    o.oneSurvivor += Number(r.gold.survivors === 1);
    o.twoSurvivors += Number(r.gold.survivors === 2);
  }
  return o;
}

function summary(rows,key,threshold,detail) {
  const pass = r => r.s[key] < threshold;
  const o = {miss:0,release:0,single:0,multi:0,enter:0,selected:0,afterStop:0};
  for (const r of rows) {
    const state = pass(r) ? r.released : r.stopped;
    assert.equal(state.stop,!pass(r));
    if (state.stop) o.afterStop += state.locateCalls + state.routeCalls;
    if (r.multi) {
      o.multi++;
      o.miss += Number(pass(r));
      o.enter += state.locateCalls;
      o.selected += Number(state.route != null);
    } else {
      o.single++;
      o.release += Number(pass(r));
    }
  }
  assert.equal(o.afterStop,0);
  if (detail) {
    o.bothRef = o.bothOut = o.allThree = 0;
    o.identityAction = [0,0,0,0];
    for (const family of Map.groupBy(rows,r => r.family).values()) {
      const get = rel => family.find(r => r.rel === rel);
      const repeated = pass(get('repeat')), ref = !pass(get('ref')), out = !pass(get('out'));
      o.bothRef += Number(repeated && ref);
      o.bothOut += Number(repeated && out);
      o.allThree += Number(repeated && ref && out);
    }
    for (const r of rows.filter(r => r.gold)) {
      const relationWrong = (r.gold.score > 0) === r.multi;
      const actionWrong = pass(r) === r.multi;
      o.identityAction[2*Number(relationWrong)+Number(actionWrong)]++;
    }
    const [arm,seed] = key.split('/');
    if (arm !== 'base') {
      const comparator = 'whole/'+seed;
      o.changes = {};
      for (const multi of [false,true]) {
        const deltas = rows.filter(r => r.multi === multi).map(r =>
          Number(pass(r) !== multi) - Number((r.s[comparator] < (detail[comparator]?.t ?? .5)) !== multi));
        o.changes[multi?'multi':'single'] = [deltas.filter(v=>v>0).length,deltas.filter(v=>v<0).length];
      }
    }
  }
  return o;
}

export function report(fresh,hist,cal) {
  const keys = Object.keys(fresh[0].s);
  function panels(rows,detail=false) {
    return Object.fromEntries(keys.map(k => [k,{
      default:summary(rows,k,.5,detail && {}),
      matched:summary(rows,k,cal.cuts[k]?.t ?? .5,detail && cal.cuts)
    }]));
  }
  const pairs = fresh.filter(r => r.gold);
  assert.equal(pairs.length,90);
  const past = hist.filter(r => r.panel === 'binding900' && r.gold);
  assert.equal(past.length,360);
  const byRelation = rows => groups(rows,r => r.rel,identity);
  const byCount = rows => groups(rows,r => r.rel,part =>
    groups(part,r => r.kept.length,group => group.length));
  const transfer = {};
  for (const [k,folds] of Object.entries(cal.cv)) {
    transfer[k] = folds.map(f => ({
      t:f.cut.t,validation:f.val,miss:fresh.filter(r => r.multi && r.s[k]<f.cut.t).length,
      release:fresh.filter(r => !r.multi && r.s[k]<f.cut.t).length
    }));
  }
  return {
    fresh:panels(fresh,true),hist:panels(hist),
    early:panels(hist.filter(r => !['binding900','composition120'].includes(r.panel))),
    history:groups(hist,r => r.panel,panels),
    relation:groups(fresh,r => r.rel,panels),topic:groups(fresh,r => r.topic,panels),
    shape:groups(fresh,r => r.shape,panels),repeatKind:groups(pairs.filter(r => !r.multi),r => r.kind,panels),
    identity:{fresh:byRelation(pairs),prior:byRelation(past),
      argumentSharing:groups(pairs,r => r.gold.shared,byRelation),
      kind:groups(pairs.filter(r => !r.multi),r => r.kind,identity)},
    survivorCounts:byCount(fresh),foldTransfer:transfer
  };
}
