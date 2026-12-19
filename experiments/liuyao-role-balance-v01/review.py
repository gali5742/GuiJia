"""Family-paired uncertainty and retrospective risk curves, without choosing a new cut."""
import gzip
import json
import sys
from pathlib import Path
from collections import defaultdict
import numpy as np

here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent/'liuyao-readout-v01'))
from history import curve, write

data=json.loads(gzip.decompress(Path('out/decisions.json.gz').read_bytes()))
cal=json.loads((here/'outputs/calibration.json').read_bytes())
cuts=cal['cuts']
arms={'base':['base']}
for key in cuts:
    arms.setdefault(key.split('/')[0],[]).append(key)
keys=list(data['fresh'][0]['s'])
comparisons={
    'crossing':{'Cross':1,'Skew':-1},
    'consCross':{'CrossCons':1,'Cross':-1},
    'consSkew':{'SkewCons':1,'Skew':-1},
    'interaction':{'CrossCons':1,'Cross':-1,'SkewCons':-1,'Skew':1},
    'vsOriginal':{'Cross':1,'Original':-1},
    'vsBase':{'Cross':1,'base':-1},
    'jointVsBase':{'CrossCons':1,'base':-1}
}
def metrics(groups,key,t):
    x=np.array([[p[0]['s'][key] for p in pairs] for pairs in groups])
    y=np.array([[p[1]['s'][key] for p in pairs] for pairs in groups])
    both=(x<t)&(y>=t)
    return dict(ordered=(y>x).mean(1),gap=(y-x).mean(1),both=both.mean(1),
        release=(x<t).mean(1),miss=(y<t).mean(1),
        allCorrect=both.all(1),allOrdered=(y>x).all(1),
        familySeparable=x.max(1)<y.min(1),
        singleFlip=(x.min(1)<t)&(x.max(1)>=t),multiFlip=(y.min(1)<t)&(y.max(1)>=t),
        singleRange=np.ptp(x,axis=1),multiRange=np.ptp(y,axis=1))

def paired(rows,seed):
    families=defaultdict(list)
    for a,b in zip(rows[::2],rows[1::2],strict=True):
        assert a['family']==b['family'] and a['variant']==b['variant']
        assert not a['multi'] and b['multi']
        families[a['family']].append((a,b))
    groups=list(families.values())
    n=len(groups)
    draws=np.random.default_rng(seed).multinomial(n,np.full(n,1/n),size=10000)/n
    report={}
    for label in ['default','matched','twenty','ten']:
        by_seed={}
        for k in keys:
            t=.5 if k=='base' or label=='default' else cal['budgets'][k][label]['t']
            by_seed[k]=metrics(groups,k,t)
        fields=list(by_seed['base'])
        def mean_group(ks):
            return np.mean([[by_seed[k][f] for f in fields] for k in ks],axis=0).T
        means={arm:mean_group(ks) for arm,ks in arms.items()}
        points={arm:dict(zip(fields,a.mean(0).tolist())) for arm,a in means.items()}
        output=dict(points=points,n=n,pairs=len(rows)//2)
        if label=='matched':
            output['seed']={k:{f:float(v.mean()) for f,v in values.items()} for k,values in by_seed.items()}
            diffs={}
            for name,terms in comparisons.items():
                delta=sum(coef*means[arm] for arm,coef in terms.items())
                ci=np.quantile(draws@delta,[.025,.975],axis=0)
                diffs[name]={f:[float(delta[:,j].mean()),*ci[:,j].tolist()] for j,f in enumerate(fields)}
            output['intervals']=diffs
        report[label]=output
    return report

write('paired',{name:paired(data[name],420+i) for i,name in enumerate(['fresh','control','written'])})
panels={**data,'history3310':data['hist'][:3310],'priorTest':data['hist'][3310:3910],
        'priorProse':data['hist'][3910:]}
write('risk',{name:{k:curve(rows,k) for k in keys} for name,rows in panels.items()})

# Keep the original three wording diagnostics paired even though the 5,600 texts are stored once.
previous=here.parent/'liuyao-request-phrasing-v01/outputs'
grid=json.loads(gzip.decompress((previous/'grid.json.gz').read_bytes()))
index={r['text']:r for r in data['phrasing']}
panels=defaultdict(list)
for pair in grid['pairs']:
    group=pair['group']
    if group=='condition':
        code=''.join(pair[k][0] for k in ('assume','ask','link','tail'))
        if code not in ('dddd','cccc','tttt','cttt'):
            continue
        group=code
    for side in ('left','right'):
        r=index[grid['rows'][pair[side]]['text']]
        panels[group].append({**r,'family':pair['family'],'variant':group})
write('oldPairs',{name:paired(rs,2026)['matched']['points'] for name,rs in panels.items()})

# After unblinding: identify which variants determine the empty within-family intervals.
earlier=here/'outputs/decisions.json.gz'
if earlier.exists():
    assert json.loads(gzip.decompress(earlier.read_bytes()))==data
families=defaultdict(dict)
for r in data['fresh']:
    families[r['family']].setdefault(r['variant'],[]).append(r)
order=list(next(iter(families.values())))
assert all(list(f)==order for f in families.values())
details={}
for key in keys:
    scores=np.array([[[r['s'][key] for r in pair] for pair in variants.values()]
                     for variants in families.values()])
    x,y=scores[:,:,0],scores[:,:,1]
    t=cuts[key]['t'] if key!='base' else .5
    def by_variant(v):
        return dict(zip(order,v.tolist()))
    def extremes(idx):
        return by_variant(np.bincount(idx,minlength=len(order)))
    def keep(mask):
        high=np.max(x[:,mask],axis=1)
        low=np.min(y[:,mask],axis=1)
        return dict(separable=int((high<low).sum()),correct=int(((high<t)&(t<=low)).sum()))
    details[key]=dict(single=by_variant(x.mean(0)),multi=by_variant(y.mean(0)),
        ordered=by_variant((x<y).sum(0)),ties=by_variant((x==y).sum(0)),
        both=by_variant(((x<t)&(t<=y)).sum(0)),
        highestSingle=extremes(x.argmax(1)),lowestMulti=extremes(y.argmin(1)),
        removed={name:keep([v!=name for v in order]) for name in order},
        margins=(y.min(1)-x.max(1)).tolist())
write('boundaries',details)
