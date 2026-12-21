"""Score only after the training lock. Keep matched scenarios together in all contrasts."""
import json, gzip, os, hashlib
from pathlib import Path
from collections import defaultdict
import numpy as np

root=Path(__file__).resolve().parent/'outputs'
proof=Path('proof')
def read(p):
    b=p.read_bytes()
    return json.loads(gzip.decompress(b) if p.suffix=='.gz' else b)
def write(p,x):
    raw=json.dumps(x,ensure_ascii=False,allow_nan=False,separators=(',',':')).encode()
    (proof/p).write_bytes(gzip.compress(raw,mtime=0) if p.endswith('.gz') else raw)
lock=read(root/'lock.json')
panels=read(root/'panels.json.gz')
scores=read(proof/'scores.json.gz')
route=read(proof/'routing.json.gz')
cuts=route['cut']
arms=['L--','LS-','L-I','LSI','B--','BS-','B-I','BSI']
seeds=['103','271','811']
assert all(len({lock['records'][a+'/'+s]['order'] for a in arms})==1 for s in seeds)
def mean(x):return float(np.mean(x))
def r(x):return round(float(x),6)
def average(records):
    return {k:r([z[k] for z in records][0]) if len(records)==1 else r(mean([z[k] for z in records])) for k in records[0]}
def armkey(k):return k.split('/')[0]

# The immutable role cut is a logit. Check a probability-space tie-break separately.
def sigmoid(x):
    return 1/(1+np.exp(-x))
def probability_cut(pair):
    z=sigmoid(np.array(pair).reshape(-1,3,2))
    def objective(t):
        ok=((z>=t)==np.array([[1,0],[0,1],[1,1]])).all(2)
        return (ok[:,:2].all(1).sum(),ok.all(1).sum(),-abs(t-.5),t)
    return float(max(objective(t) for t in np.unique(np.r_[z.flatten(),0.,.5,1.]))[-1])
alternate={k:probability_cut(v[1]) for k,v in read(root/'cal.json.gz')['validation'].items()}
write('sensitivity.json',alternate)
metrics={}
family_scores={}
for name,by_model in scores.items():
    rows=panels[name]
    y=np.array([bool(v['multi']) for v in rows])
    ref=route['report'][name]
    assert ref['afterStop']==0
    routes=np.array([v if v!=None else -1 for v in ref['routes']])
    prob={**ref['ref'],**{k:v[0] for k,v in by_model.items()}}
    assert set(prob)==set(cuts)
    split={'all':np.ones(len(rows),dtype=bool)}
    if name=='hist':
        for cls in ('three','M08','S05','S02'):
            split[cls]=np.array([v.get('rel')==cls for v in rows])
    if name=='control':
        for cls in ['person','event']:
            split[cls]=np.array([v['rel']==cls for v in rows])
    if name=='regression':
        for cls in ['withdraw','correct','only','reference','exclude','omit','condition','seen']:
            split[cls]=np.array([v['kind']==cls for v in rows])
    for label,mask in split.items():
        pos=y&mask
        neg=(~y)&mask
        if not mask.any():continue
        item=dict(single=int(neg.sum()),multi=int(pos.sum()),results={})
        for k,p in prob.items():
            z=np.array(p)
            assert np.isfinite(z).all() and len(z)==len(rows)
            passed=z<cuts[k]
            out={}
            if pos.any():
                out['miss']=r(mean(passed[pos]))
                if routes.size:
                    assert (routes[pos&passed]>=0).all()
                    out['selected']=int((routes[pos&passed]==1).sum())
            if neg.any():
                out['release']=r(mean(passed[neg]))
            if pos.any() and neg.any():
                t=np.sort(z[pos])[int(pos.sum())//10]
                out['risk10']=r(mean(z[neg]<t))
            item['results'][k]=out
        metrics[name+'/'+label]=item
    if name!='test': continue
    kinds=list(dict.fromkeys(x['kind'] for x in rows))
    fams=list(dict.fromkeys(x['family'] for x in rows))
    assert (len(fams),len(kinds))==(40,10)
    groups={'common':['skip','omit'],'covered':['ordinal','cancel'],
            'unseen':['exclude','front','correct','refer','repeat'],
            'unseenRef':['front','correct','refer'],'control':['condition']}
    groups.update({k:[k] for k in kinds})
    shape=(40,2,10,3)
    for idx,v in enumerate(rows):
        a,b,c,d=np.unravel_index(idx,shape)
        assert (v['family'],v['direction'],v['kind'],v['label'])==(fams[a],b,kinds[c],['10','01','11'][d])
    def scalar(p,t):
        stop=np.array(p).reshape(shape)>=t
        a,b,c=stop.transpose(3,0,1,2)
        return dict(triple=(~a)&(~b)&c,miss=~c,release=((~a)*.5+(~b)*.5),flip=a!=b,
                    selected=(~c)&(routes.reshape(shape)[:,:,:,2]==1))
    for k,p in prob.items():
        vals=scalar(p,cuts[k])
        if k in by_model:
            z=np.array(by_model[k][1]).reshape(shape+(2,))
            l,b,both=z.transpose(3,0,1,2,4)
            kept=np.stack([l[...,0],b[...,1]],-1)
            off=np.stack([b[...,0],l[...,1]],-1)
            gold=np.array([[1,0],[0,1],[1,1]],bool)
            t=lock['cuts'][k]['role']
            ok=((z>=t)==gold).all(-1)
            winners=(z[:,:,:,:2,1]>z[:,:,:,:2,0]).astype(int)
            no_ties=(z[:,:,:,:2,1]!=z[:,:,:,:2,0]).all((1,3))
            same=(winners[:,0,:,0]==winners[:,0,:,1])&(winners[:,1,:,0]==winners[:,1,:,1])&no_ties
            pred=same&(winners[:,0,:,0]!=winners[:,1,:,0])
            def twice(x):return np.repeat(x[:,None,:],2,axis=1)
            vals.update(rank=(kept>off[...,::-1]).all(-1),
                swap=ok[...,:2].all(-1),six=ok.all(-1),
                swapLogitHalf=((z[...,:2,:]>=.5)==gold[:2]).all((-2,-1)),
                swap50=((z[...,:2,:]>=0)==gold[:2]).all((-2,-1)),
                swapProb=((sigmoid(z[...,:2,:])>=alternate[k])==gold[:2]).all((-2,-1)),
                predicate=twice(pred),position=twice(same&~pred),
                keepDrift=np.abs(sigmoid(both)-sigmoid(kept)).mean(-1),keepLogitDrift=np.abs(both-kept).mean(-1),
                keepFlip=((both>=t)!=(kept>=t)).mean(-1),
                addedUp=(both>off).mean(-1),
                main=(kept>=t).mean(-1),excluded=(off>=t).mean(-1),
                roleMiss=~ok[...,2],roleRelease=(~(z[...,:2,:]>=t).all(-1)).mean(-1))
        family_scores[k]={}
        for label,included in groups.items():
            ix=[kinds.index(g) for g in included]
            family_scores[k][label]={m:v[:,:,ix].mean((1,2)).tolist() for m,v in vals.items()}
    for label in ('unseen','covered','unseenRef','common','control'):
        mask=np.array([v['kind'] in groups[label] for v in rows])
        sub={}
        for k,p in prob.items():
            v=np.array(p)
            t=np.sort(v[mask&y])[(mask&y).sum()//10]
            sub[k]={'risk10':r(mean(v[mask&~y]<t))}
        metrics['test/'+label]={'results':sub,'single':int((mask&~y).sum()),'multi':int((mask&y).sum())}

write('families.json.gz',dict(families=fams,values=family_scores))
write('metrics.json',metrics)
armsets={a:[k for k in cuts if armkey(k)==a] for a in arms+['old','original','T0','base']}
def values(a,g):
    keys=armsets[a]
    return {m:np.array([family_scores[k][g][m] for k in keys]).mean(0)
            for m in family_scores[keys[0]][g]}
summary={}
for g in groups:
    summary[g]={a:{m:r(mean(x)) for m,x in values(a,g).items()} for a in armsets}
for g,entry in metrics.items():
    summary['panel/'+g]={a:average([entry['results'][k] for k in keys]) for a,keys in armsets.items()}
contrasts={}
comparisons={
    'coverage':(arms[4:],arms[:4]),
    'locality':([a for a in arms if a[2]=='I'],[a for a in arms if a[2]=='-']),
    'BSI-L--':(['BSI'],['L--']),'BSI-B--':(['BSI'],['B--']),
    'BSI-BS-':(['BSI'],['BS-']),'BSI-B-I':(['BSI'],['B-I']),
    'BSI-old':(['BSI'],['old']),'BSI-base':(['BSI'],['base'])}
# Binding is the middle flag, independently of the last flag.
comparisons['binding']=([a for a in arms if a[1]=='S'],[a for a in arms if a[1]=='-'])
for panel,indices in [('all',np.arange(40)),('strict',np.array([i for i,f in enumerate(fams) if f not in ('0-5','3-7')]))]:
    assert len(indices)==(40 if panel=='all' else 38)
    rng=np.random.default_rng(3291)
    counts=rng.multinomial(len(indices),np.ones(len(indices))/len(indices),size=10000)/len(indices)
    for g in ['unseen','unseenRef','covered','common','control']:
        data={a:values(a,g) for a in armsets}
        if panel=='strict':
            summary['strict/'+g]={a:{m:r(mean(x[indices])) for m,x in obj.items()} for a,obj in data.items()}
        def center(aa,m):return np.mean([data[a][m][indices] for a in aa],axis=0)
        for key,(left,right) in comparisons.items():
            out={}
            for m in data[right[0]]:
                d=center(left,m)-center(right,m)
                lo,hi=np.quantile(counts@d,[.025,.975])
                out[m]=[r(mean(d)),r(lo),r(hi)]
            contrasts[panel+'/'+g+'/'+key]=out
write('means.json',summary)
write('contrasts.json',contrasts)
write('manifest.json',dict(source=os.environ['GITHUB_SHA'],run=os.environ['GITHUB_RUN_ID'],
      locked=lock['source'],hashes={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in proof.iterdir() if p.is_file()},
      routing={n:[v['stops'],v['passes'],v['afterStop']] for n,v in route['report'].items()},
      replay=[route['checks'],route['flips'],route['maxGap']]))
print(summary['unseen']['BSI'],contrasts['all/unseen/BSI-L--'])
