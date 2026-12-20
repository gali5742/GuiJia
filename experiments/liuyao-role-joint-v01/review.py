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
    'pairedVsRotated':{'Paired':1,'Rotated':-1},
    'pairedVsRole':{'Paired':1,'TokenRole':-1},
    'rotatedVsRole':{'Rotated':1,'TokenRole':-1},
    'roleVsToken':{'TokenRole':1,'Token':-1},
    'pairedVsBase':{'Paired':1,'base':-1},
    'pairedVsT0':{'Paired':1,'T0':-1}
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

def paired(rows,seed,calibration=cal,models=arms,contrasts=comparisons):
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
        for k in rows[0]['s']:
            t=.5 if k=='base' or label=='default' else calibration['budgets'][k][label]['t']
            by_seed[k]=metrics(groups,k,t)
        fields=list(by_seed['base'])
        def mean_group(ks):
            return np.mean([[by_seed[k][f] for f in fields] for k in ks],axis=0).T
        means={arm:mean_group(ks) for arm,ks in models.items()}
        points={arm:dict(zip(fields,a.mean(0).tolist())) for arm,a in means.items()}
        output=dict(points=points,n=n,pairs=len(rows)//2)
        if label=='matched':
            output['seed']={k:{f:float(v.mean()) for f,v in values.items()} for k,values in by_seed.items()}
            diffs={}
            for name,terms in contrasts.items():
                delta=sum(coef*means[arm] for arm,coef in terms.items())
                ci=np.quantile(draws@delta,[.025,.975],axis=0)
                diffs[name]={f:[float(delta[:,j].mean()),*ci[:,j].tolist()] for j,f in enumerate(fields)}
            output['intervals']=diffs
        report[label]=output
    return report

write('paired',{name:paired(data[name],420+i) for i,name in enumerate(['fresh','control','written'])})
panels={**data,'history3310':data['hist'][:3310],'priorTest':data['hist'][3310:3910],
        'priorProse':data['hist'][3910:4010], 'priorCondition':data['hist'][4010:4490],
        'priorControl':data['hist'][4490:4690], 'priorWritten':data['hist'][4690:4750],
        'lastCondition':data['hist'][4750:5150], 'lastControl':data['hist'][5150:5270],
        'lastWritten':data['hist'][5270:5310], 'prev':data['hist'][5310:5950],
        'prevControl':data['hist'][5950:6030], 'prevWritten':data['hist'][6030:]}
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



def evidence(name,rows):
    raw=json.loads(gzip.decompress(Path('out',name+'-roles.json.gz').read_bytes()))
    assert raw['ids']==[r['id'] for r in rows]
    assert raw['index']==np.repeat(np.arange(len(rows)),2).tolist()
    assert raw['labels']==[m[2] for r in rows for m in r['roles']]
    return np.array(raw['labels'],bool).reshape(-1,2),raw['scores']

def cross(role,action):
    return dict(both=int((role&action).sum()),roleOnly=int((role&~action).sum()),
                actionOnly=int((~role&action).sum()),neither=int((~role&~action).sum()))

def intervals(results,seed,terms):
    n=len(next(iter(results.values())))
    draws=np.random.default_rng(seed).multinomial(n,np.full(n,1/n),size=10000)/n
    changes={}
    for name,(treatment,control) in terms.items():
        delta=np.mean([results[treatment+'/'+str(s)]-results[control+'/'+str(s)]
                       for s in cal['seeds']],axis=0)
        changes[name]=[float(delta.mean()),*np.quantile(draws@delta,[.025,.975]).tolist()]
    return changes

role_contrasts={'pairedVsRotated':('Paired','Rotated'),'pairedVsRole':('Paired','TokenRole'),
                'rotatedVsRole':('Rotated','TokenRole')}
def analyze(name,rows,seed):
    labels,outputs=evidence(name,rows)
    assert np.all(labels[::2].sum(1)==1) and labels[1::2].all()
    families=defaultdict(list)
    for i,r in enumerate(rows[::2]):
        families[r['family']].append(i)
    group=np.array(list(families.values()))
    augmented=[dict(r,s=dict(r['s'])) for r in rows]
    role_stats={}
    outcomes=defaultdict(dict)
    for k,values in outputs.items():
        s=np.array(values).reshape(-1,2)
        correct=((s>=.5)==labels).all(1)
        all_four=correct[::2]&correct[1::2]
        positive=s[::2][labels[::2]]
        negative=s[::2][~labels[::2]]
        multi=s[1::2].min(1)
        ranked=positive>negative
        possible=negative<np.minimum(positive,multi)
        asked=(s>=.5).sum(1)
        action=np.array([r['s'][k]>=cuts[k]['t'] for r in rows])
        right=action==labels.all(1)
        joint=right[::2]&right[1::2]
        direct=(asked[::2]<2)&(asked[1::2]==2)
        assert (direct|~all_four).all()
        role_stats[k]=dict(n=len(ranked),single=np.bincount(asked[::2],minlength=3).tolist(),
            multi=np.bincount(asked[1::2],minlength=3).tolist(),singleCorrect=int(correct[::2].sum()),
            singleWrongItem=int(((asked[::2]==1)&~correct[::2]).sum()),
            ranked=int(ranked.sum()),possible=int(possible.sum()),allFour=int(all_four.sum()),
            decisions=cross(all_four,joint),perQuestion=cross(correct,right),
            automaticVsDirect=cross(joint,direct))
        for field,arr in [('ranked',ranked),('possible',possible),('allFour',all_four),('direct',direct)]:
            outcomes[field][k]=arr[group].mean(1)
        for r,value in zip(augmented,s.min(1),strict=True):
            r['s']['direct-'+k]=float(value)
    diffs={field:intervals(v,seed,role_contrasts) for field,v in outcomes.items()}
    assert set(augmented[0]['s'])==set(cal['dual']['cuts'])|{'base'}
    both={k:list(v) for k,v in arms.items()}
    changes=dict(comparisons)
    for arm in ['TokenRole','Paired','Rotated']:
        both['direct-'+arm]=['direct-'+key for key in arms[arm]]
        changes['readout-'+arm]={'direct-'+arm:1,arm:-1}
    changes['directPairVsRotate']={'direct-Paired':1,'direct-Rotated':-1}
    result=paired(augmented,seed,cal['dual'],both,changes)
    risk={k:curve(augmented,k) for k in augmented[0]['s']}
    return dict(roles=role_stats,intervals=diffs,paired=result,risk=risk)

write('diagnosis',{panel:analyze(panel,rs,500+i) for i,(panel,rs) in enumerate([
    ('test',data['fresh']),('written',data['written']),('hist',data['hist'][5310:5950])])})

# Change only the two instruction suffixes on the same predicate order and roles.
mirror=json.loads(gzip.decompress((here/'outputs/panels.json.gz').read_bytes()))['mirror']
truth,outputs=evidence('mirror',mirror)
assert np.array_equal(truth[::2],truth[1::2])
for a,b in zip(mirror[::2],mirror[1::2],strict=True):
    assert a['text'].replace('这项要答','这项算上').replace('这项别答','这项免答')==b['text']
results={}
outcomes=defaultdict(dict)
for key,values in outputs.items():
    s=np.array(values).reshape(-1,2)
    margins=(s[truth]-s[~truth]).reshape(-1,2)
    ranked=margins>0
    correct=((s>=.5)==truth).all(1).reshape(-1,2)
    results[key]=dict(ordered=ranked.sum(0).tolist(),accurate=correct.sum(0).tolist(),
        rankChanges=int((ranked[:,0]!=ranked[:,1]).sum()),allOrdered=int(ranked.all(1).sum()),
        twoOrdered=ranked.reshape(-1,2,2).all(1).sum(0).tolist(),
        margin=margins.mean(0).tolist(),fourOrdered=ranked.reshape(-1,4,2).all(1).sum(0).tolist())
    for j,word in enumerate(['old','recent']):
        outcomes[word][key]=ranked[:,j].reshape(-1,4).mean(1)
    outcomes['both'][key]=ranked.all(1).reshape(-1,4).mean(1)
write('prompts',dict(stats=results,intervals={k:intervals(v,521,role_contrasts) for k,v in outcomes.items()}))
