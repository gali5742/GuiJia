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
    'meanBase':{'Mean':1,'base':-1},
    'meanT0':{'Mean':1,'T0':-1},
    'pool':{'Token':1,'Mean':-1},
    'auxMean':{'MeanRole':1,'Mean':-1},
    'auxToken':{'TokenRole':1,'Token':-1},
    'poolWithAux':{'TokenRole':1,'MeanRole':-1},
    'joint':{'TokenRole':1,'Mean':-1},
    'jointBase':{'TokenRole':1,'base':-1},
    'interaction':{'TokenRole':1,'Token':-1,'MeanRole':-1,'Mean':1}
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
        'priorControl':data['hist'][4490:4690], 'priorWritten':data['hist'][4690:]}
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


# Gold spans are used only for diagnosis, never for the automatic stopping action.
def compare(negative,positive):
    return dict(n=len(negative),ordered=int((negative<positive).sum()),ties=int((negative==positive).sum()),
                both=int(((negative<.5)&(positive>=.5)).sum()),margin=float((positive-negative).mean()))

def agreement(role_correct,action_correct):
    return dict(both=int((role_correct&action_correct).sum()),
                roleOnly=int((role_correct&~action_correct).sum()),
                actionOnly=int((~role_correct&action_correct).sum()),
                neither=int((~role_correct&~action_correct).sum()))

def load_output(name):
    return json.loads(gzip.decompress(Path('out',name+'.json.gz').read_bytes()))

roles={}
for panel,n in [('test',400),('mirror',100)]:
    evidence=load_output(panel+'-roles')
    assert evidence['index']==np.repeat(np.arange(n),2).tolist()
    labels=np.array(evidence['labels']).reshape(n,2).astype(bool)
    focus=np.array(evidence['focus']).reshape(n,2).astype(bool)
    roles[panel]={}
    if panel=='test':
        assert focus.sum(1).min()==focus.sum(1).max()==1
        truth=np.array([r['multi'] for r in data['fresh']])
        assert np.array_equal(labels[focus],truth) and labels[~focus].all()
        variants=np.array([r['variant'] for r in data['fresh'][::2]])
    else:
        assert np.array_equal(labels,np.tile([[True,False],[False,True]],(n//2,1)))
        mirror=load_output('mirror-scores')
    for key,values in evidence['scores'].items():
        scores=np.array(values).reshape(n,2)
        right=((scores>=.5)==labels).all(1)
        out=dict(allRoles=int(right.sum()),rows=n)
        roles[panel][key]=out
        if panel=='test':
            p=scores[focus]
            q=scores[~focus]
            low,high=p[::2],p[1::2]
            out['focus']=compare(low,high)
            out['byVariant']={v:compare(low[variants==v],high[variants==v]) for v in order}
            out['withinSingle']=compare(low,q[::2])
            out['failedMain']=int((q<.5).sum())
            out['allFourOrdered']=int((low<high).reshape(-1,4).all(1).sum())
            if key in cuts:
                stop=np.array([r['s'][key] for r in data['fresh']])>=cuts[key]['t']
                out['agreement']=agreement(right,stop==truth)
                out['focusAgreement']=agreement((p>=.5)==truth,stop==truth)
        else:
            negative,positive=scores[~labels],scores[labels]
            out['within']=compare(negative,positive)
            out['swapOrdered']=int((negative<positive).reshape(-1,2).all(1).sum())
            out['swapCorrect']=int(right.reshape(-1,2).all(1).sum())
            if key in cuts:
                passed=np.array(mirror['scores'][key])<cuts[key]['t']
                out['agreement']=agreement(right,passed)
write('roles',roles)

# Replays can use a different CPU. Keep the first evaluation authoritative.
def locked(name):
    return json.loads(gzip.decompress((here/'outputs'/(name+'.json.gz')).read_bytes()))

cpu=next(s.split(':',1)[1].strip() for s in Path('/proc/cpuinfo').read_text().splitlines()
         if s.startswith('model name'))
replay=dict(cpu=cpu,panels={},scoreChanges=0,actionChanges=0,defaultChanges=0,maxDelta=0.)
def delta(old,new,key):
    x,y=np.array(old),np.array(new)
    assert np.isfinite(x).all() and np.isfinite(y).all() and x.shape==y.shape
    t=cuts[key]['t'] if key in cuts else .5
    diffs=dict(scoreChanges=int((x!=y).sum()),actionChanges=int(((x>=t)!=(y>=t)).sum()),
               defaultChanges=int(((x>=.5)!=(y>=.5)).sum()),maxDelta=float(abs(x-y).max()))
    for field in ('scoreChanges','actionChanges','defaultChanges'):
        replay[field]+=diffs[field]
    replay['maxDelta']=max(replay['maxDelta'],diffs['maxDelta'])
    return diffs

original=locked('decisions')
for name,rows in original.items():
    current=data[name]
    assert [r['id'] for r in rows]==[r['id'] for r in current]
    replay['panels'][name]={k:delta([r['s'][k] for r in rows],[r['s'][k] for r in current],k)
                            for k in keys}
for name in ['test-roles','mirror-roles','mirror-scores']:
    before,after=locked(name),load_output(name)
    reference,observed=before.pop('scores'),after.pop('scores')
    assert before==after and reference.keys()==observed.keys()
    replay['panels'][name]={k:delta(reference[k],observed[k],k) for k in reference}
write('replay',replay)
data=original

cal_roles=json.loads(gzip.decompress((here/'outputs/cal-roles.json.gz').read_bytes()))
index=np.array(cal_roles['index'])
gold=np.array(cal_roles['labels']).astype(bool)
cal_rows=json.loads(gzip.decompress((here/'outputs/panels.json.gz').read_bytes()))['cal']
assert [(j,span[2]) for j,row in enumerate(cal_rows) for span in row.get('roles',[])]==list(zip(index,gold))
mirror_roles=locked('mirror-roles')
mirror_rows=json.loads(gzip.decompress((here/'outputs/panels.json.gz').read_bytes()))['mirror']
assert [r['family'] for r in mirror_rows[::2]]==[r['family'] for r in data['fresh'][::8]]
diagnostic={}
for key,values in cal_roles['scores'].items():
    scores=np.array(values)
    sides=defaultdict(list)
    for j in np.unique(index):
        active=(index==j)&gold
        inactive=(index==j)&~gold
        if active.any() and inactive.any():
            assert active.sum()==inactive.sum()==1
            sides[cal_rows[j]['rel']].append([float(scores[inactive][0]),float(scores[active][0])])
    calibration_pairs={rel:compare(*np.array(pairs).T) for rel,pairs in sides.items()}
    calibration_pairs['total']=compare(*np.vstack(list(sides.values())).T)
    swap=np.array(mirror_roles['scores'][key]).reshape(-1,2,2)
    # In the first sentence only p is asked, in the second only q is asked.
    first=swap[:,0,0]-swap[:,1,0]
    second=swap[:,1,1]-swap[:,0,1]
    offset=(swap[:,:,0]-swap[:,:,1]).mean(1)
    response=(first+second)/2
    order_first=swap[:,0,0]>swap[:,0,1]
    order_second=swap[:,1,1]>swap[:,1,0]
    assert np.array_equal(order_first&order_second,response>np.abs(offset))
    def summarize(delta):
        return dict(up=int((delta>0).sum()),equal=int((delta==0).sum()),mean=float(delta.mean()))
    diagnostic[key]=dict(cal=calibration_pairs,first=summarize(first),second=summarize(second),
        bothUp=int(((first>0)&(second>0)).sum()),net=summarize(response),
        medianAbsOffset=float(np.median(abs(offset))),medianResponse=float(np.median(response)),
        bothRanked=int((order_first&order_second).sum()),
        preferFirst=int(((swap[:,:,0]>swap[:,:,1]).all(1)).sum()),
        preferSecond=int(((swap[:,:,0]<swap[:,:,1]).all(1)).sum()),
        byFamily=[dict(family=data['fresh'][8*i]['family'],offset=float(a),response=float(b))
                  for i,(a,b) in enumerate(zip(offset,response))])
write('swap',diagnostic)
