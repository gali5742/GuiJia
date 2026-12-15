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
    for arm in arms+['base']:
        ks=[arm+'/'+str(seed) if arm!='base' else 'base' for seed in seeds]
        scores=np.array([[r['s'][k] for r in rows] for k in ks])
        delta=scores[:,m,None]-scores[:,None,~m]
        rank=((delta>0)+.5*(delta==0)).mean(0)
        auc=((w[:,m]@rank)*w[:,~m]).sum(1)/(w[:,m].sum(1)*w[:,~m].sum(1))
        stats[arm]={'auc':(float(rank.mean()),auc)}
        for name,threshold in [('default',.5),('cal',np.array([cuts.get(k,{'t':.5})['t'] for k in ks])[:,None])]:
            passed=(scores<threshold).mean(0)
            for label,mask in [('miss',m),('release',~m)]:
                stats[arm][name+label]=(float(passed[mask].mean()),(w[:,mask]@passed[mask])/w[:,mask].sum(1))
    out={}
    for a,b in [('Fold','R2'),('Set','Fold'),('Pairs','Set'),('Variable','Pairs'),('Variable','R1'),('Variable','R0'),('R0','base')]:
        diff={}
        for k,(point,samples) in stats[a].items():
            other,d=stats[b][k]
            diff[k]=[point-other,*np.quantile(samples-d,[.025,.975]).tolist()]
        out[a+'-'+b]=diff
    return out

write('intervals',{k:compare(rows) for k,rows in {'all':fresh,**indexed(fresh)}.items()})
matches=defaultdict(list)
for r in indexed(fresh)['controlled']:
    matches[(r['family'],r['multi'])].append(r)
write('punctuation',{k:sum((a['s'][k]>=.5)!=(b['s'][k]>=.5) for a,b in matches.values()) for k in keys})


write('risk',{k:{label:curve(rows,k) for label,rows in {'fresh':fresh,'hist':hist,**indexed(fresh)}.items()} for k in keys})
write('migration',{k:{panel:curve(rs,k) for panel,rs in indexed(hist).items()} for k in keys})

def counts(rows,probs,t):
    return dict(miss=sum(int(r['multi'] and x<t) for r,x in zip(rows,probs,strict=True)),
                release=sum(int(not r['multi'] and x<t) for r,x in zip(rows,probs,strict=True)))

def perturb(rows):
    out={}
    for arm in arms[2:]:
        for seed in map(str,seeds):
            k=f'{arm}/{seed}'
            base=[r['s'][k] for r in rows]
            result={}
            for op in ['swap','reverse','top2','top3']:
                alt=[r['diagnostics'][seed][op][arm] for r in rows]
                result[op]=dict(maxDelta=max(abs(a-b) for a,b in zip(alt,base,strict=True)),
                                flips=sum((a>=.5)!=(b>=.5) for a,b in zip(alt,base,strict=True)),
                                **counts(rows,alt,.5))
            out[k]=result
    return out

def diagnose(rows):
    out={}
    for seed in map(str,seeds):
        selected=[(r,r['diagnostics'][seed]['manual']) for r in rows if 'manual' in r['diagnostics'][seed]]
        by_rel=defaultdict(list)
        for r,m in selected:
            by_rel['all'].append((r,m))
            by_rel[r['rel']].append((r,m))
        summary={}
        for rel,pairs in by_rel.items():
            record={'n':len(pairs)}
            for version in ['before','after']:
                record[version]=[]
                for i in range(4):
                    valid=[((m[version][i]>=.5),r['labels'][i]) for r,m in pairs if r['labels'][i] is not None]
                    record[version].append([sum(a!=b for a,b in valid),len(valid)])
            full=[r for r,m in pairs if m['hits']==2]
            record['complete']=[len(full),sum(r['multi'] for r in full)]
            for arm in arms:
                k=f'{arm}/{seed}'
                data={'complete':counts(full,[r['s'][k] for r in full],.5)}
                if arm in ['Set','Pairs','Variable']:
                    version='before' if arm=='Set' else 'after'
                    joint=[0]*4
                    for r,m in pairs:
                        if r['labels'][3] is None:
                            continue
                        id_error=(m[version][3]>=.5)!=r['labels'][3]
                        count_error=(r['s'][k]>=.5)!=r['multi']
                        joint[2*int(id_error)+int(count_error)]+=1
                    data['equivalenceVsAction']=joint
                    for j,condition in enumerate(['pinned','identity']):
                        data[condition]=counts([r for r,m in pairs],[m['scores'][arm][j] for r,m in pairs],.5)
                record[arm]=data
            summary[rel]=record
        out[seed]=summary
    return out

panels={'fresh':fresh,'hist':hist,**indexed(fresh)}
write('perturbations',{k:perturb(rs) for k,rs in panels.items()})
write('diagnostics',{k:diagnose(rs) for k,rs in {'controlled':indexed(fresh)['controlled'],
     'readout160':indexed(hist)['readout160'],'probe':decisions['probe']}.items()})
write('cal-transfer',{k:[{'t':f['cut']['t'],'held':f['val'],
    **{label:counts(rows,[r['s'][k] for r in rows],f['cut']['t']) for label,rows in panels.items()}}
    for f in folds] for k,folds in calibration['cv'].items()})
write('historical-labels',{k:dict(Counter(r.get('rel') or 'missing' for r in rows))
    for k,rows in indexed(hist).items()})
write('errors',{arm:[r['text'] for r in fresh if all((r['s'][f'{arm}/{s}']>=.5)!=r['multi'] for s in seeds)] for arm in arms})

# Compare each archived seed separately. Different seed jobs may run on distinct processors.
def evidence(lane):
    return json.loads(gzip.decompress((current/f'replay-ubuntu-{lane}.04-detail.json.gz').read_bytes()))

a,b=evidence(22),evidence(24)
manifest=json.loads((current/'replay-ubuntu-22.04.json').read_bytes())
assert [r['text'] for r in a]==[r['text'] for r in b]
report={}
for name,shift in [('focus',True),('control',False)]:
    group=[(u,v) for u,v in zip(a,b,strict=True) if u['shift']==shift]
    stats={}
    for op in manifest['runs']:
        same=sum(u[op]['hash']==v[op]['hash'] for u,v in group)
        out={'sameHash':same,'n':len(group)}
        for i,key in enumerate(manifest['keys']):
            result={}
            for ref in ['before','after']:
                cases=Counter()
                for u,v in group:
                    assert u[ref]==v[ref]
                    ok=[abs(r[op]['p'][i]-u[ref][i])<1e-6 for r in (u,v)]
                    cases[['neither','amd','intel','both'][int(ok[0])+2*int(ok[1])]]+=1
                result[ref]=dict(cases)
            result['crossFlips']=sum((u[op]['p'][i]>=.5)!=(v[op]['p'][i]>=.5) for u,v in group)
            out[key]=result
        stats[op]=out
    report[name]=stats
write('replay-comparison',report)

prior=json.loads(gzip.decompress((current.parent.parent/'liuyao-readout-v01/outputs/decisions.json.gz').read_bytes()))
old=prior['hist']+prior['fresh']
assert [r['text'] for r in hist]==[r['text'] for r in old]
changes={}
for k in keys:
    if k!='base' and k.split('/')[0] not in arms[:3]:
        continue
    ds=[abs(r['s'][k]-p['s'][k]) for r,p in zip(hist,old,strict=True)]
    changes[k]={'max':max(ds),'drift':sum(d>=1e-6 for d in ds),
                'flips':sum((r['s'][k]>=.5)!=(p['s'][k]>=.5) for r,p in zip(hist,old,strict=True))}
write('current-replay',changes)
