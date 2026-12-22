"""Only frozen predictions and labels are used here. There is no search for thresholds."""
import json,gzip,hashlib,os
from pathlib import Path
from collections import defaultdict
import numpy as np

here=Path(__file__).resolve().parent
root=here/'outputs'
proof=Path('proof')
def read(p):
    x=p.read_bytes()
    return json.loads(gzip.decompress(x) if p.suffix=='.gz' else x)
def write(name,v):
    (proof/name).write_text(json.dumps(v,allow_nan=False,ensure_ascii=False,separators=(',',':')))
rows=read(root/'panels.json.gz')['test']
old=read(here.parent/'liuyao-scope-learning-v01'/'outputs/lock.json')
scores=read(proof/'scores.json.gz')
route=read(proof/'route.json.gz')
p={k:np.array(v) for k,v in scores['probes'].items()}
assert [r['id'] for r in rows]==scores['ids']
N=len(rows)//5
truth=np.array([[True,False],[False,True],[False,True],[True,False]])
point=np.array([1,-1,1,-1])
action=np.array([1,1,-1,-1])
target=point*action
for i in range(N):
    block=rows[5*i:5*i+5]
    assert all(len({x[k] for x in block})==1 for k in ('family','mode','kind','order'))
    assert [x['target'] for x in block]==[0,1,1,0,-1]
    assert [x['act'] for x in block]==[1,1,-1,-1,0]
    assert [x['idx'] for x in block]==[0,1,0,1,-1]
    assert np.array_equal(np.array([[a[2] for a in x['roles'][:2]] for x in block]),np.vstack([truth,[1,1]]))
    assert [x['multi'] for x in block]==[False]*4+[True]
def sign(x): return np.where(x>=0,1,-1)
def grid(x):return np.asarray(x).reshape(N,5,-1)
def single(x):return grid(x)[:,:4,:]
def per(x):return x.reshape(N,-1).mean(1)
def avg(x):return round(float(np.mean(x)),6)
def both(name):return grid(p[name+'_multi'])[:,:,0]>=0
def decode(name):
    a,b,c=sign(single(p[name])).transpose(2,0,1)
    return a,b,c
def pos(name):return sign(single(p['pos_'+name]))
def bind(what,where):return what[:,:,None]*where
def comp(name,where):
    a,b,_=decode(name)
    return bind(a*b,pos(where))

values={}
def parts(label,name):
    a,b,c=decode(name)
    for k,v in [('index',a==point),('operator',b==action),('components',(a==point)&(b==action)),
        ('cancelErrors',(a!=point)&(b!=action)),('composed',a*b==target),('direct',c==target),
        ('composedFour',(a*b==target).all(1)),('directFour',(c==target).all(1))]:
        values[label+'.'+k]=per(v)
def location(label,name):
    x=pos(name)
    values[label+'.posEach']=per(x==[1,-1])
    values[label+'.posPair']=per((x==[1,-1]).all(2))
    values[label+'.posFour']=per((x==[1,-1]).all((1,2)))
def count(label,stop):
    route_sel=np.array([v if v is not None else -1 for v in route['passes']]).reshape(N,5)
    assert (route_sel[~stop]>=0).all()
    values[label+'.release']=per(~stop[:,:4])
    values[label+'.miss']=per(~stop[:,4])
    values[label+'.countFive']=per((~stop[:,:4]).all(1)&stop[:,4])
    values[label+'.selected']=per((~stop[:,4])&(route_sel[:,4]==1))

def roles(label,z,cut=0,gate=None):
    pred=z>=cut
    ok=(pred==truth).all(2)
    ranked=np.where(truth[None,:,:],z,-np.inf).max(2)>np.where(~truth[None,:,:],z,-np.inf).max(2)
    values[label+'.exact']=per(ok)
    values[label+'.four']=per(ok.all(1))
    values[label+'.retain']=per(ok[:,:2].all(1))
    values[label+'.drop']=per(ok[:,2:].all(1))
    values[label+'.pairRank']=per(ranked.reshape(N,2,2).all(2))
    values[label+'.rank']=per(ranked)
    values[label+'.invalid']=per(pred.sum(2)!=1)
    if gate is not None:
        # False gate on a double question is always a failure, including two accidental positives.
        values[label+'.five']=per(ok.all(1)&(~gate[:,:4]).all(1)&gate[:,4])

for k in ['cue','whole']:
    parts(k,k)
    count(k,both(k))
for k in ['event','clause']:location(k,k)
count('base',grid(route['base'])[:,:,0]>=.5)
for k in ['role','add']:roles(k,single(p[k]))
# An identical linear additive cue cannot change the within-sentence margin relative
# to the event component of that same fitted model. It may still move both scores.
a,b,c=decode('cue')
sg=a*b
where=pos('event')
auto=both('cue')
roles('factor',comp('cue','event'),gate=auto)
roles('clausal',comp('cue','clause'),gate=auto)
roles('directBind',bind(c,where),gate=auto)
roles('fullBind',comp('whole','event'),gate=both('whole'))
roles('oraclePos',bind(sg,np.array([1,-1])),gate=auto)
roles('oracleCue',bind(np.broadcast_to(target,(N,4)),where),gate=auto)
roles('oracleIndex',bind(point*b,where))
roles('oracleAct',bind(a*action,where))
roles('mismatch',bind(sg[:,[1,0,3,2]],where))
assert np.array_equal(comp('cue','event')[:,:,::-1],bind(sg,where[:,:,::-1]))
heads=defaultdict(list)
for k,raw in scores['heads'].items():
    heads[k.split('/')[0]].append(k)
    cut=old['cuts'][k]
    x=grid(raw)
    parts(k,'cue_'+k)
    location(k,k)
    gate=x[:,:,2]>=cut['count']
    count(k,gate)
    roles(k,x[:,:4,:2],cut['role'],gate)
    roles(k+'-joint',comp('cue_'+k,k),gate=auto)
for arm,configs in heads.items():
    assert len(configs)==3
    for suffix in ['.','-joint.']:
        key=configs[0]+suffix
        for m in list(values):
            if m.startswith(key):
                name=m[len(key):]
                values[arm+suffix+name]=np.mean([values[q+suffix+name] for q in configs],axis=0)

sets=defaultdict(list)
for i,row in enumerate(rows[::5]):
    sets[row['mode']+'/'+row['group']].append(i)
    if row['mode']=='distinct':
        sets['kind/'+row['kind']].append(i)
    if row['group'] in ['novel','prefix']:
        sets[row['mode']+'/shift'].append(i)
def clustered(indices):
    families=defaultdict(list)
    for i in indices:families[rows[5*i]['family']].append(i)
    return [families[k] for k in sorted(families)]
summary={}
for name,ix in sets.items():
    groups=clustered(ix)
    assert len(set(map(len,groups)))==1
    summary[name]=dict(n=len(ix),families=len(groups),metrics={m:avg(v[ix]) for m,v in values.items()})
write('summary.json',summary)
def col(panel,k):return np.array([np.mean(values[k][i]) for i in clustered(sets[panel])])
tail='distinct/novel'
prefix='distinct/prefix'
rng=np.random.default_rng(229)
weight=rng.multinomial(40,np.ones(40)/40,size=10000)/40
def ci(x):
    lo,hi=np.quantile(weight@x,[.025,.975])
    return list(map(avg,[x,lo,hi]))
intervals={}
for section in [tail,prefix,'distinct/seen','distinct/mix','distinct/correction','distinct/echo']:
    block={}
    for k in ['cue.index','cue.operator','cue.composed','cue.direct','event.posPair','BSI.posPair',
        'factor.exact','factor.four','factor.five','clausal.five','BSI.four','oraclePos.four','oracleCue.four']:
        block[k]=ci(col(section,k))
    for k in ['BSI.four','LSI.four','add.four','clausal.four','directBind.four','oracleAct.four','oracleIndex.four']:
        block['factor.four minus '+k]=ci(col(section,'factor.four')-col(section,k))
    intervals[section]=block
intervals['prefix minus tail']={k:ci(col(prefix,k)-col(tail,k)) for k in intervals[tail] if ' minus ' not in k}
write('intervals.json',intervals)
write('manifest.json',dict(hashes={name:hashlib.sha256((proof/name).read_bytes()).hexdigest() for name in
    ['route.json.gz','scores.json.gz','summary.json','intervals.json','probes.json.gz','lock.json']},
    n=len(rows),stopped=sum(route['stops']),passed=sum(v is not None for v in route['passes']),afterStop=0))
print('Main novel tails',intervals[tail])
