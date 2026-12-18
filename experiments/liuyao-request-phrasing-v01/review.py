"""Read-only analysis. A family, not a rendering or seed, is the bootstrap unit."""
from collections import defaultdict
import gzip
import hashlib
import json
from pathlib import Path
import numpy as np

study = Path(__file__).resolve().parent
evidence = study/'outputs'
snapshot = json.loads((evidence/'snapshot.json').read_bytes())

def verify(blob, key):
    assert hashlib.sha256(blob).hexdigest()==snapshot[key]
    return blob

payload = verify(gzip.decompress((evidence/'grid.json.gz').read_bytes()),'grid')
grid = json.loads(payload)
records = json.loads(gzip.decompress(verify((evidence/'scores.json.gz').read_bytes(),'scores')))
cal = study.parent/'liuyao-full-objectives-v01/outputs/calibration.json'
cuts = json.loads(verify(cal.read_bytes(),'calibration'))['cuts']
assert len(grid['rows'])==len(records)==snapshot['questions']
keys = ['base',*cuts]
arms = {'base':['base']}
for key in cuts:
    arms.setdefault(key.split('/')[0],[]).append(key)
assert len(keys)==19
for i,r in enumerate(records):
    assert r['index']==i==grid['rows'][i]['index']
    for action,g in r['gates'].items():
        assert g['locateCalls']==g['routeCalls']==int(action=='false')

def write(name,data):
    Path('out',name+'.json').write_text(json.dumps(data,ensure_ascii=False,allow_nan=False))

# The four letters denote the single's assumption, the multi's first question,
# its conditional link, and the common tail. Only D,C,T are used for origins.
axes = ['assume','ask','link','tail']
groups = defaultdict(list)
slices = defaultdict(list)
for r in grid['pairs']:
    assert len(grid['rows'][r['left']]['slots'])==1
    assert len(grid['rows'][r['right']]['slots'])==2
    group = r['group']
    if group=='condition':
        code = ''.join(r[k][0].upper() for k in axes)
        groups[code].append(r)
        if len(set(code))==1:
            slices[code+'/'+r['source']].append(r)
            slices[code+'/topic/'+r['topic']].append(r)
        for k in axes:
            slices['marginal/'+k+'/'+r[k]].append(r)
    elif group=='scope':
        code = 'scope/'+r['order']+('/drop' if r['ellipsis'] else '/full')+('/punct' if r['punctuation'] else '/bare')
        groups[code].append(r)
    elif group in ('person','event'):
        code = group+('/reverse' if r['reverse'] else '/forward')
        if group=='event':
            code += '/drop' if r['ellipsis'] else '/full'
        groups[code].append(r)
    else:
        assert group=='additional'
        groups[group].append(r)
assert len(groups)==96
for name,rows in groups.items():
    assert len({r['family'] for r in rows})==len(rows)
    rows.sort(key=lambda r:r['family'])

def threshold(k):
    return cuts[k]['t'] if k!='base' else .5

def values(rows,k):
    return np.array([[records[r[side]]['s'][k] for side in ('left','right')] for r in rows])

def overlap(x,y):
    # For stop >= t, the admissible set is (single, multiple]. Process ties together.
    boundaries = defaultdict(int)
    for a,b in zip(x,y):
        if b>a:
            boundaries[a]+=1
            boundaries[b]-=1
    live=peak=0
    for _,n in sorted(boundaries.items()):
        live+=n
        peak=max(live,peak)
    assert live==0
    return peak

def stats(rows,k,full):
    x,y = values(rows,k).T
    d = y-x
    def actions(t):
        miss = y<t
        passed = x<t
        selected = sum(records[r['right']]['gates']['false']['route'] is not None
                       for r,ok in zip(rows,miss) if ok)
        return dict(miss=int(miss.sum()),release=int(passed.sum()),both=int((passed&~miss).sum()),
                    reversedBoth=int((~passed&miss).sum()),enter=int(miss.sum()),selected=selected)
    result = dict(n=len(rows),ordered=int((d>0).sum()),ties=int((d==0).sum()),
                  gap=float(d.mean()),median=float(np.median(d)),single=float(x.mean()),multi=float(y.mean()),
                  **actions(threshold(k)))
    if full:
        result['peak']=overlap(x,y)
        assert result['both']<=result['peak']<=result['ordered']
        result['default']=actions(.5)
    return result

main = {name:{k:stats(rows,k,True) for k in keys} for name,rows in groups.items()}
write('contrasts',main)
write('slices',{name:{k:stats(rows,k,False) for k in keys} for name,rows in slices.items()})

def averaged(name,arm):
    return {key:float(np.mean([main[name][k][key] for k in arms[arm]]))
            for key in main[name]['base'] if key!='default'}

focus = ['DDDD','CCCC','TTTT','CTTT','TCTT','TTCT','TTTC','additional']
focus.extend(name for name in groups if '/' in name)
write('summary',{name:{arm:averaged(name,arm) for arm in arms} for name in focus})

# Each contrast has identical ordered family lists. Reuse the same draw for all seeds.
comparisons = [('CCCC','TTTT'),('DDDD','TTTT')]
comparisons += [(name,'TTTT') for name in ('CTTT','TCTT','TTCT','TTTC')]
comparisons += [('person/reverse','person/forward')]
for name in groups:
    for old,new in (('/last','/first'),('/drop','/full'),('/bare','/punct'),('event/reverse','event/forward')):
        if old in name:
            comparisons.append((name,name.replace(old,new)))

def compare(a,b,ks):
    def matrix(name):
        scores = np.stack([values(groups[name],k) for k in ks])
        passed = scores<np.array([threshold(k) for k in ks])[:,None,None]
        gap = scores[:,:,1]-scores[:,:,0]
        return gap,passed
    x,p=matrix(a)
    y,q=matrix(b)
    signals = dict(gap=x-y,improved=(x>0)&(y<=0),lost=(x<=0)&(y>0),
                   net=(x>0).astype(float)-(y>0),flipSingle=p[:,:,0]!=q[:,:,0],
                   flipMulti=p[:,:,1]!=q[:,:,1],
                   both=(p[:,:,0]&~p[:,:,1]).astype(float)-(q[:,:,0]&~q[:,:,1]))
    means=np.stack([v.mean(axis=0) for v in signals.values()],axis=1)
    boot=weights[len(means)]@means
    ci=np.quantile(boot,[.025,.975],axis=0)
    return {key:[float(means[:,i].mean()),*ci[:,i].tolist()] for i,key in enumerate(signals)}

rng=np.random.default_rng(1812)
weights={n:rng.multinomial(n,np.full(n,1/n),size=10000)/n for n in (50,80)}
diffs={}
for a,b in comparisons:
    assert [r['family'] for r in groups[a]]==[r['family'] for r in groups[b]]
    diffs[a+' vs '+b]={arm:compare(a,b,ks) for arm,ks in arms.items()}
write('differences',diffs)

# Count families stable across equivalent phrasings, separately by gold label.
def stability(names,k):
    assert len({tuple(r['family'] for r in groups[n]) for n in names})==1
    x,y = np.stack([values(groups[n],k) for n in names],axis=1).transpose(2,0,1)
    t = threshold(k)
    def flip(z):
        return int(((z.min(1)<t)&(z.max(1)>=t)).sum())
    return dict(n=len(x),singleFlips=flip(x),multiFlips=flip(y),
                alwaysOrdered=int((y>x).all(1).sum()),alwaysCorrect=int(((x<t)&(t<=y)).all(1).sum()),
                separableWithinFamily=int((x.max(1)<y.min(1)).sum()),
                commonPeak=overlap(x.max(1),y.min(1)))
sets={'originalStyles':['DDDD','CCCC','TTTT'],'factorial':[n for n in groups if len(n)==4]}
for prefix in ('scope','event','person'):
    sets[prefix]=[n for n in groups if n.startswith(prefix+'/')]
write('stability',{label:{k:stability(names,k) for k in keys} for label,names in sets.items()})
