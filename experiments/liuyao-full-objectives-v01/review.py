"""Predefined comparisons and retrospective diagnosis. No intervention feeds the gate."""
from collections import defaultdict, Counter
from pathlib import Path
import sys
import gzip
import json
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parent.parent/'liuyao-readout-v01'))
from history import curve, seeds, write

current=Path(__file__).resolve().parent/'outputs'
decisions=json.loads(gzip.decompress(Path('out/decisions.json.gz').read_bytes()))
fresh,hist=decisions['fresh'],decisions['hist']
calibration=json.loads(Path('out/calibration.json').read_bytes())
cuts=calibration['cuts']
prose=decisions['prose']
arms=json.loads((current/'train-103.json').read_bytes())['arms']
keys=list(fresh[0]['s'])

def indexed(rows):
    return {key:[r for r in rows if r['panel']==key] for key in sorted(set(r['panel'] for r in rows))}

def compare(rows):
    families=sorted({r['family'] for r in rows})
    by_family={r['family']:r['panel'] for r in rows}
    rng=np.random.default_rng(613)
    draws=[]
    for panel in sorted(set(by_family.values())):
        idx=[j for j,f in enumerate(families) if by_family[f]==panel]
        draws.append(rng.choice(idx,(10000,len(idx))))
    weights=np.zeros((10000,len(families)),np.int32)
    np.add.at(weights,(np.arange(10000)[:,None],np.concatenate(draws,axis=1)),1)
    w=weights[:,[families.index(r['family']) for r in rows]].astype(float)
    m=np.array([r['multi'] for r in rows])
    stats={}
    if rows is fresh:
        single_idx=np.flatnonzero(~m)
        for i in single_idx:
            assert rows[i]['family']==rows[i+1]['family']
            assert rows[i]['variant']==rows[i+1]['variant'] and m[i+1]
    for arm in arms+['base']:
        ks=[arm+'/'+str(seed) if arm!='base' else 'base' for seed in seeds]
        scores=np.array([[r['s'][k] for r in rows] for k in ks])
        delta=scores[:,m,None]-scores[:,None,~m]
        rank=((delta>0)+.5*(delta==0)).mean(0)
        auc=((w[:,m]@rank)*w[:,~m]).sum(1)/(w[:,m].sum(1)*w[:,~m].sum(1))
        stats[arm]={'auc':(float(rank.mean()),auc)}
        for name,threshold in [('default',.5),('cal',np.array([cuts.get(k,{'t':.5})['t'] for k in ks])[:,None])]:
            decisions_pass=scores<threshold
            if rows is fresh:
                correct=(decisions_pass[:,single_idx]&~decisions_pass[:,single_idx+1]).mean(0)
                stats[arm][name+'both']=(float(correct.mean()),(w[:,single_idx]@correct)/len(correct))
            passed=decisions_pass.mean(0)
            for label,mask in [('miss',m),('release',~m)]:
                stats[arm][name+label]=(float(passed[mask].mean()),(w[:,mask]@passed[mask])/w[:,mask].sum(1))
    out={}
    comparisons=[('Mix','Old'),('T0','Old'),('T0','Mix'),('T1','T0'),('T2','T0'),('T3','T2')]
    for a,b in comparisons+[(arm,'base') for arm in arms]:
        diff={}
        for k,(point,samples) in stats[a].items():
            other,d=stats[b][k]
            diff[k]=[point-other,*np.quantile(samples-d,[.025,.975]).tolist()]
        out[a+'-'+b]=diff
    return out

write('intervals',{k:compare(rows) for k,rows in {'test':fresh,'prose':prose}.items()})
write('risk',{k:{label:curve(rows,k) for label,rows in {'test':fresh,'prose':prose,'hist':hist}.items()} for k in keys})
write('migration',{k:{panel:curve(rs,k) for panel,rs in indexed(hist).items()} for k in keys})

# A punctuation variant keeps its own score and decision. Combined weight per normalized text = 1.
frequency=Counter(r['norm'] for r in hist)
assert len(frequency)==2980
def weighted(k):
    blocks=defaultdict(lambda:[0.,0.])
    totals=[0.,0.]
    passes={op:[0.,0.] for op in ('default','cal')}
    for r in hist:
        w=1/frequency[r['norm']]
        y=int(r['multi'])
        p=r['s'][k]
        totals[y]+=w
        blocks[p][y]+=w
        for op,t in [('default',.5),('cal',cuts.get(k,{'t':.5})['t'])]:
            if p<t:
                passes[op][y]+=w
    wins=neg=0.
    for p,(a,b) in sorted(blocks.items()):
        wins+=b*(neg+.5*a)
        neg+=a
    return dict(auc=wins/(totals[0]*totals[1]),totals=totals,
                **{op:dict(miss=b/totals[1],release=a/totals[0]) for op,(a,b) in passes.items()})
write('normalized',{k:weighted(k) for k in keys})

# Matched controls with no gross surface differences, reported separately from overall accuracy.
import re
def surface(t):
    return (len(t),len(re.findall('[，。！？、；]',t)),len(re.findall('么|吗|呢|能否|能不能|有望',t)))
pairs=list(zip(fresh[::2],fresh[1::2],strict=True))
same=[(a,b) for a,b in pairs if surface(a['text'])==surface(b['text'])]
def diagnostic(rs,k):
    t=cuts.get(k,{'t':.5})['t']
    return dict(n=len(rs),ordered=sum(a['s'][k]<b['s'][k] for a,b in rs),
                default=sum(a['s'][k]<.5<=b['s'][k] for a,b in rs),
                cal=sum(a['s'][k]<t<=b['s'][k] for a,b in rs))
write('surface',{k:{'all':diagnostic(pairs,k),'matched':diagnostic(same,k)} for k in keys})

# Post-unblinding diagnostic. Sweep score boundaries for counts only, never export an oracle cut.
def ceiling(k):
    marks=defaultdict(lambda:[0,0])
    for single,multi in pairs:
        a,b=single['s'][k],multi['s'][k]
        if a<b:
            marks[a][0]+=1
            marks[b][0]-=1
        marks[b][1]+=1
    hits=miss=best=limited=0
    for score,(change,missed) in sorted(marks.items()):
        hits+=change
        miss+=missed
        best=max(best,hits)
        if miss<=len(pairs)//5:
            limited=max(limited,hits)
    assert hits==0 and miss==len(pairs)
    return dict(best=best,at20=limited)

def condition(rows,k):
    groups=defaultdict(dict)
    for r in rows:
        if r['rel'] in ('S04','M06'):
            groups[r['family']][r['rel']]=r['s'][k]
    t=cuts.get(k,{'t':.5})['t']
    diffs=[g['M06']-g['S04'] for g in groups.values()]
    return dict(n=len(groups),ordered=sum(d>0 for d in diffs),ties=diffs.count(0),
                median=float(np.median(diffs)),both=sum(g['S04']<t<=g['M06'] for g in groups.values()))
diagnostics={k:dict(ceiling=ceiling(k),conditions={p:condition(decisions[p],k)
             for p in ['dev','cal','fresh']}) for k in keys}
prior=current/'decisions.json.gz'
if prior.exists():
    assert json.loads(gzip.decompress(prior.read_bytes()))==decisions
write('posthoc',diagnostics)
