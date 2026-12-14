"""Frozen diagnostic panels, with no transfer of response labels into the predictor."""
from collections import Counter, defaultdict
import csv
from pathlib import Path
import re
import gzip
import json
import statistics
import numpy as np
from history import curve, seeds, write, previous

decisions=json.loads(gzip.decompress(Path('out/decisions.json.gz').read_bytes()))
pool=json.loads(Path('pool.json').read_bytes())
fresh,hist=decisions['fresh'],decisions['hist']
cuts=json.loads(Path('out/calibration.json').read_bytes())['cuts']
keys=list(fresh[0]['s'])
archive=Path(__file__).resolve().parent.parent/'liuyao-structure-v01/outputs'
current=Path(__file__).resolve().parent/'outputs'
drift={}
differences=[]
for seed in seeds:
    before=json.loads(gzip.decompress((archive/f'heads-{seed}.json.gz').read_bytes()))
    after=json.loads(gzip.decompress((current/f'heads-{seed}.json.gz').read_bytes()))['heads']
    for k,p in [('D0','repeat'),('D1','varied')]:
        assert after[k]==before[f'1792-{p}/whole']
        drift[f'{k}/{seed}']={'aboveTolerance':0,'max':0,'flips':0,'calFlips':0}
for r,old in zip(hist,previous['hist']+previous['fresh'],strict=True):
    assert r['text']==old['text'] and r['multi']==old['multi']
    for seed in seeds:
        for k,p in [('D0','repeat'),('D1','varied')]:
            model=f'{k}/{seed}'
            new=r['s'][model]
            archived=old['s'][f'1792-{p}/whole/{seed}']
            gap=abs(new-archived)
            info=drift[model]
            info['max']=max(gap,info['max'])
            info['flips']+=int((new>=.5)!=(archived>=.5))
            t=cuts[model]['t']
            info['calFlips']+=int((new>=t)!=(archived>=t))
            if gap>=1e-6:
                info['aboveTolerance']+=1
                differences.append([model,r.get('id'),r['text'],archived,new])
write('replay',drift)
Path('out/drift.json.gz').write_bytes(gzip.compress(json.dumps(differences,ensure_ascii=False).encode()))
write('risk',{k:{name:curve(rows,k) for name,rows in [('old',hist[:2660]),('all',hist),('fresh',fresh)]} for k in keys})

def indexed(rows):
    return {key:[r for r in rows if r['panel']==key] for key in sorted(set(r['panel'] for r in rows))}

groups=indexed(hist)
write('migration',{k:{panel:curve(rows,k) for panel,rows in groups.items()} for k in keys})
matrix={}
maps={'条件':'condition','共同':'joint','排除':'exclude','背景':'background'}
def describe(row):
    text=row['text']
    labels=row.get('labels') or [None]*4
    spans=row.get('spans')
    shared='unknown'
    if spans:
        shared='object' if spans[0]==spans[2] else 'result' if spans[1]==spans[3] else 'neither'
    rel=maps.get(row.get('rel'),row.get('rel') or 'unknown')
    return {'topic':row.get('topic') or 'unknown','role':rel,'count':'multi' if row['multi'] else 'single',
        'object':labels[0],'result':labels[1],'event':labels[2],'equivalence':labels[3],
        'joint':rel=='joint','condition':rel=='condition','repeat':rel in ['repeat','same','equiv'],
        'shared':shared,'source':row['panel'],'length':len(text),
        'punct':len(re.findall('[，。、；？！,;?]',text)),
        'question':len(re.findall('吗|呢|么|能否|是否|会不会|能不能',text)),
        'connect':len(re.findall('和|还想知道|还有|另外|以及|跟|再看',text))}
splits={p:[pool[i] for i in ids] for p,ids in decisions['plans'].items()}
splits.update(calibration=decisions['cal'],controlled=indexed(fresh)['controlled'],free=indexed(fresh)['free'],
              probe=decisions['probe'],regression=hist)
with gzip.open('out/coverage.csv.gz','wt',encoding='utf8',newline='') as f:
    writer=csv.writer(f)
    writer.writerow(['split','id','family',*describe(fresh[0])])
    for name,rows in splits.items():
        buckets=defaultdict(list)
        for i,row in enumerate(rows):
            meta=describe(row)
            writer.writerow([name,row.get('id',i),row.get('family'),*meta.values()])
            buckets[meta['count']].append(meta)
        matrix[name]={}
        for label,items in buckets.items():
            matrix[name][label]={k:dict(Counter(str(r[k]) for r in items)) if k not in ['length','punct','question','connect']
                                 else statistics.mean(r[k] for r in items) for k in items[0]}
write('coverage',matrix)

def diagnostic(rows):
    records={}
    for seed in seeds:
        stats=defaultdict(Counter)
        for r in rows:
            d=r['diagnostics'].get(str(seed))
            if not d:
                continue
            key=f'R2/{seed}'
            errors=[int((p>=.5)!=r['multi']) for p in [r['s'][key],*d['scores']]]
            for kind in ['all','full' if d['hits']==2 else 'partial',r['rel'],
                         'full-'+str(r['multi']) if d['hits']==2 else 'partial-'+str(r['multi'])]:
                s=stats[kind]
                s['n']+=1
                for op,value in zip(['auto','givenBinding','givenIdentity','givenRole'],errors):
                    s[op]+=value
                for j,(label,p) in enumerate(zip(r['labels'],d['identity'])):
                    if label is not None:
                        s[f'id{j}-n']+=1
                        s[f'id{j}-wrong']+=int((p>=.5)!=label)
                if r.get('request'):
                    s['roleWrong']+=sum((p>=.5)!=label for p,label in zip(d['roles'],r['request']))
        records[seed]=stats
    return records

diag={name:diagnostic(rows) for name,rows in [('fresh',fresh),('probe',decisions['probe']),('history',hist)]}
write('diagnostics',diag)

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
    for arm in ['D0','D1','D2','R0','R1','R2raw','R2','R3','base']:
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
    for a,b in [('D2','D1'),('R0','D2'),('R0','D1'),('R2','R1'),('R2','R2raw'),('R3','R0'),('R2','R0'),('R0','base')]:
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

# Counterexamples where the three seeded fits agree, selected in source order.
examples=defaultdict(list)
for name,rows in [('history',hist),('new',fresh)]:
    for row in rows:
        def error(key,threshold=.5):
            return (row['s'][key]>=threshold)!=row['multi']
        base=error('base')
        for arm in ['D1','R0','R1','R2','R3']:
            for op in ['default','cal']:
                outcomes=[]
                for seed in seeds:
                    k=f'{arm}/{seed}'
                    outcomes.append(error(k,.5 if op=='default' else cuts[k]['t']))
                if all(outcomes) and not base:
                    kind='lost'
                elif not any(outcomes) and base:
                    kind='recovered'
                else:
                    continue
                group='/'.join([name,arm,op,kind,'multi' if row['multi'] else 'single'])
                if len(examples[group])<5:
                    examples[group].append({k:row.get(k) for k in ['panel','id','text','rel']})
        if row['diagnostics'] and row['diagnostics']['103']['hits']==2:
            if all(error('R2/'+str(seed)) for seed in seeds):
                group=name+'/full-but-wrong/'+('multi' if row['multi'] else 'single')
                if len(examples[group])<8:
                    examples[group].append({k:row.get(k) for k in ['panel','id','text','rel']})
write('examples',examples)
