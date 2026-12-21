"""Paired contrasts, clustered over scenarios, with no test-time fitting."""
import gzip,json
from pathlib import Path
from collections import Counter,defaultdict
import numpy as np

rows=json.loads(gzip.decompress(Path('proof/transfer.json.gz').read_bytes()))
groups=defaultdict(list)
for r in rows:
    groups[r['group']].append(r)
mat=json.loads(Path('out/material.json').read_text())
assert dict(Counter(r['group'] for r in rows))==mat['panels']
assert all(r['agree'] for r in groups['external'])
assert len({r['hash'] for r in mat['records']})==125
assert len({r['author'] for r in mat['records']})==sum(p['authors'] for p in mat['counts'].values())
seeds=['103','271','811']
def stop(r,k):
    return np.array([r['stop'][s][k] for s in seeds],dtype=float)
def score(r,k):
    return np.array([r['scores'][s][k] for s in seeds])
def methods(rs):
    return sorted(set.intersection(*(set(r['stop']['103']) for r in rs)))
def avg(x):
    return round(float(np.mean(x)),6) if len(x) else None
def stats(rs,paired=False):
    y=np.array([bool(r['multi']) for r in rs])
    if paired:
        assert not y[::2].any() and y[1::2].all()
        assert all(a['family']==b['family'] for a,b in zip(rs[::2],rs[1::2]))
    out={}
    for k in methods(rs):
        z=np.stack([stop(r,k) for r in rs])
        p=np.stack([score(r,k) for r in rs])
        passed=1-z
        selected=sum(pass_*r['routes'].get('0',0) for pass_,r in zip(passed,rs) if r['multi'])
        item=dict(miss=avg(passed[y]),release=avg(passed[~y]),wrongRoute=float(np.mean(selected)),
            misses=passed[y].sum(0).astype(int).tolist(),released=passed[~y].sum(0).astype(int).tolist())
        if paired:
            item.update(both=avg(passed[::2]*z[1::2]),order=avg(p[::2]<p[1::2]))
        if (~y).any() and y.any():
            # Descriptive ceiling: allow at most floor(0.1 * M) misses, preserving ties.
            item['release10']=avg(p[~y]<np.sort(p[y],axis=0)[int(y.sum())//10])
        out[k]=item
    return dict(n=len(rs),multi=int(y.sum()),results=out)
def coverage(rs):
    return {k:dict(both=sum(x==2 for x,_,_ in a),none=sum(x==0 for x,_,_ in a),
        duplicateGold=sum(any(sum(l<=j<=h for j in r['ids'][k])>=2
            for l,h in zip(r['ids']['start'],r['ids']['end'])) for r in rs),
        outside=sum(o>0 for _,_,o in a)) for k in rs[0]['audit'] for a in [[r['audit'][k] for r in rs]]}

summary={k:stats(rs,k in ['test','position','written','control']) for k,rs in groups.items()}
for k in ['person','event']:
    summary[k]=stats([r for r in groups['control'] if r['variant']==k],True)
for k in ['assume','exclude']:
    summary[k]=stats([r for r in groups['test'] if r['variant'].startswith(k)],True)
for k in ('M08','three'):
    summary['three-'+k]=stats([r for r in groups['three'] if r['rel']==k])
for k in ['test','cue','written','position','assume','exclude']:
    rs=groups[k] if k in groups else [r for r in groups['test'] if r['variant'].startswith(k)]
    assert all(len(r['ids']['start'])==2 for r in rs)
    summary[k]['coverage']=coverage(rs)
    summary[k]['failures']={}
    for method in ['top4','rank2','links','near']:
        # Multi misses attributable to missing gold coverage vs failure with full coverage.
        pos=[r for r in rs if r['multi']]
        neg=[r for r in rs if not r['multi']]
        summary[k]['failures'][method]=dict(
            missesByCoverage=[sum(int(3-stop(r,method).sum()) for r in pos if r['audit'][method][0]==n) for n in (0,1,2)],
            falseStopsByCoverage=[sum(int(stop(r,method).sum()) for r in neg if r['audit'][method][0]==n) for n in (0,1,2)],
            completeButRoleWrong=sum(int(3-stop(r,'span').sum()) for r in pos if r['audit'][method][0]==2))
for k in ('external','prose'):
    authors={r['index']:r['author'] for r in mat['records']}
    rs=groups[k]
    for m,record in summary[k]['results'].items():
        for multi in (True,False):
            clusters=defaultdict(list)
            for r in rs:
                if r['multi']==multi:
                    clusters[authors[r['index']] if k=='external' else r['topic']].append(1-stop(r,m))
            record['macroMiss' if multi else 'macroRelease']=avg([np.mean(x) for x in clusters.values()])

grid={(r['block'],r['modal'],r['cue']):r for r in groups['cue']}
blocks=sorted(set(b for b,m,c in grid))
assert len(grid)==2560 and len(blocks)==160
rng=np.random.default_rng(713)
draw=rng.integers(0,40,(10000,40))
def interval(series):
    fam=np.array(series).reshape(40,-1).mean(1)
    return [avg(fam),*np.quantile(fam[draw].mean(1),[.025,.975]).round(6).tolist()]
def compare(left,right):
    assert all(a['block']==b['block'] for a,b in zip(left,right))
    out={}
    for k in ['base','T0','count','span','rank2','links','near']:
        x=np.stack([stop(a,k) for a in left])
        y=np.stack([stop(b,k) for b in right])
        out[k]=dict(leftStop=avg(x),rightStop=avg(y),flip=interval(x!=y),
            added=interval((1-x)*y),lost=avg(x*(1-y)),net=interval(y-x))
    return out
cue={}
for a,b in [('假如','假如已经'),('假如','要是'),('假如已经','已经'),('不算','略去'),('也算','追加'),
            ('不算','也算'),('略去','追加'),('假如','追加'),('已经','追加')]:
    for modal in ['能否','能不能']:
        cue[modal+'_'+a+'_'+b]=compare([grid[i,modal,a] for i in blocks],[grid[i,modal,b] for i in blocks])
for a in sorted(set(c for _,_,c in grid)):
    cue['modal_'+a]=compare([grid[i,'能否',a] for i in blocks],[grid[i,'能不能',a] for i in blocks])
pairs=groups['test']
diff={}
for a,b in [('span','matched'),('start','span'),('end','span'),('top4','span'),('rank2','span'),
            ('links','span'),('near','links'),('near','matched'),('covered_links','span')]:
    def values(k):
        x=np.stack([stop(r,k) for r in pairs])
        return dict(both=(1-x[::2])*x[1::2],miss=1-x[1::2],release=1-x[::2])
    x,y=values(a),values(b)
    diff[a+'-'+b]={k:interval(x[k]-y[k]) for k in x}
for k,x in [('summary',summary),('contrasts',cue),('paired',diff)]:
    Path('proof/'+k+'.json').write_text(json.dumps(x,ensure_ascii=False,allow_nan=False))
print('crossed blocks',len(blocks),'test scenarios',len({r['family'] for r in pairs}))
