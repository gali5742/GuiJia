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
    'position':{'Balanced-Token':1,'Fixed-Token':-1},
    'positionRole':{'Balanced-TokenRole':1,'Fixed-TokenRole':-1},
    'auxFixed':{'Fixed-TokenRole':1,'Fixed-Token':-1},
    'auxBalanced':{'Balanced-TokenRole':1,'Balanced-Token':-1},
    'interaction':{'Balanced-TokenRole':1,'Fixed-TokenRole':-1,'Balanced-Token':-1,'Fixed-Token':1},
    'vsT0':{'Balanced-TokenRole':1,'T0':-1},
    'vsBase':{'Balanced-TokenRole':1,'base':-1}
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
        'priorProse':data['hist'][3910:4010], 'priorCondition':data['hist'][4010:4490],
        'priorControl':data['hist'][4490:4690], 'priorWritten':data['hist'][4690:4750],
        'lastCondition':data['hist'][4750:5150], 'lastControl':data['hist'][5150:5270],
        'lastWritten':data['hist'][5270:]}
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


# Each single asks for one of the two marked results. Score roles independently of the count.
locked=here/'outputs'
panels=json.loads(gzip.decompress((locked/'panels.json.gz').read_bytes()))
def load_scores(name):
    root=locked if name in ('cal','originalCal') else Path('out')
    return json.loads(gzip.decompress((root/(name+'-roles.json.gz')).read_bytes()))

def cross(a,b):
    return dict(both=int((a&b).sum()),roleOnly=int((a&~b).sum()),
                actionOnly=int((~a&b).sum()),neither=int((~a&~b).sum()))

def fixed_groups(scores,truth,width):
    positive=scores[truth]
    negative=scores[~truth]
    diff=positive-negative
    strict=diff>0
    accurate=(positive>=.5)&(negative<.5)
    report=dict(n=len(scores),first=int(truth[:,0].sum()),last=int(truth[:,1].sum()),
                ordered=int(strict.sum()),both=int(accurate.sum()),ties=int((diff==0).sum()),
                correctFirst=int((strict&truth[:,0]).sum()),correctLast=int((strict&truth[:,1]).sum()),
                scoreMargin=float(diff.mean()))
    if width:
        assert truth[:,0].reshape(-1,2).tolist()==[[True,False]]*(len(scores)//2)
        raw=scores[:,0]-scores[:,1]
        offset=raw.reshape(-1,2).mean(1)
        response=diff.reshape(-1,2).mean(1)
        assert np.array_equal(response>abs(offset),strict.reshape(-1,2).all(1))
        report.update(twoOrdered=int(strict.reshape(-1,2).all(1).sum()),
                      allOrdered=int(strict.reshape(-1,width).all(1).sum()),
                      allCorrect=int(accurate.reshape(-1,width).all(1).sum()),
                      medianResponse=float(np.median(response)),medianAbsOffset=float(np.median(abs(offset))))
    return report

roles={}
effects=defaultdict(dict)
for panel in ['cal','originalCal','test','mirror']:
    rows=panels[panel]
    evidence=load_scores(panel)
    labels=[(j,m[2]) for j,r in enumerate(rows) for m in r.get('roles',[])]
    assert labels==list(zip(evidence['index'],evidence['labels'],strict=True))
    candidates=[(i,j) for i,(j,y) in enumerate(labels) if i+1<len(labels) and labels[i+1][0]==j
                and len(rows[j]['roles'])==2 and not rows[j]['multi']]
    idx=np.array([i for i,j in candidates])
    selected=[rows[j] for i,j in candidates]
    truth=np.array(evidence['labels'],bool)[idx[:,None]+[0,1]]
    assert truth.sum(1).min()==truth.sum(1).max()==1
    if panel=='mirror':
        groups={'mirror':(np.arange(160),4),'priorMirror':(np.arange(160,260),2)}
    elif panel=='test':
        groups={kind:(np.array([i for i,r in enumerate(selected) if r['variant'].startswith(kind)]),4)
                for kind in ['assume','exclude']}
    else:
        groups={panel:(np.arange(len(idx)),0)}
    for key,values in evidence['scores'].items():
        scores=np.array(values)[idx[:,None]+[0,1]]
        for name,(take,width) in groups.items():
            y=truth[take]
            s=scores[take]
            subgroup=roles.setdefault(name,{})
            if 'last' not in subgroup:
                subgroup['last']=fixed_groups(np.tile([0.,1.],(len(y),1)),y,width)
            subgroup[key]=fixed_groups(s,y,width)
            if width==4:
                families=[selected[i]['family'] for i in take]
                assert all(len(set(families[i:i+4]))==1 for i in range(0,len(take),4))
                good=(s[y]>s[~y]).reshape(-1,4)
                effects[name][key]=np.stack([good.mean(1),good.reshape(-1,2,2).all(2).mean(1),
                                            good.all(1)],axis=1)
        if panel=='test' and key in cuts:
            values=np.array(values).reshape(-1,2)
            role_right=((values>=.5)==np.array(evidence['labels'],bool).reshape(-1,2)).all(1)
            actions=np.array([r['s'][key]>=cuts[key]['t'] for r in data['fresh']])
            gold=np.array([r['multi'] for r in rows])
            assert [r['id'] for r in rows]==[r['id'] for r in data['fresh']]
            roles.setdefault('agreement',{})[key]=dict(all=cross(role_right,actions==gold),
                single=cross(role_right[~gold],~actions[~gold]),multi=cross(role_right[gold],actions[gold]))
intervals={}
for name,results in effects.items():
    draws=np.random.default_rng(819).multinomial(40,[1/40]*40,size=10000)/40
    intervals[name]={}
    for arm in ('span','TokenRole'):
        delta=np.mean([results[f'Balanced-{arm}/{seed}']-results[f'Fixed-{arm}/{seed}']
                       for seed in cal['seeds']],axis=0)
        low,high=np.quantile(draws@delta,[.025,.975],axis=0)
        intervals[name][arm]=dict(zip(('ordered','twoOrdered','allOrdered'),
                                      np.stack([delta.mean(0),low,high],axis=1).tolist()))
write('roles',roles)
write('roleIntervals',intervals)

# Decompose changes in matched pair accuracy by frame, requested position and seed.
# The two role labels refer to each text's actual span order.
evidence=load_scores('test')
truth=np.array(evidence['labels'],bool).reshape(-1,2)
test=data['fresh']
labels=np.array([r['multi'] for r in test])
strata=defaultdict(list)
for i,r in enumerate(test[::2]):
    frame,order,active=r['variant'].split('-')
    assert truth[2*i,int(active)]
    for group in ('all',frame,'active'+active,frame+active):
        strata[group].append(i)
transitions={}
for group,indices in strata.items():
    part=transitions[group]={'n':len(indices)}
    for key in keys:
        t=cuts[key]['t'] if key in cuts else .5
        stop=np.array([r['s'][key]>=t for r in test])
        correct=(stop==labels).reshape(-1,2)[indices]
        pair_right=correct.all(1)
        result=dict(both=int(pair_right.sum()),release=int(correct[:,0].sum()),
                    miss=int((~correct[:,1]).sum()))
        if key in evidence['scores']:
            values=np.array(evidence['scores'][key]).reshape(-1,2)
            ordered=values[::2][truth[::2]]>values[::2][~truth[::2]]
            both_roles=((values>=.5)==truth).all(1).reshape(-1,2).all(1)
            result['singleRankVsPair']=cross(ordered[indices],pair_right)
            result['allRolesVsPair']=cross(both_roles[indices],pair_right)
        part[key]=result
write('transitions',transitions)
