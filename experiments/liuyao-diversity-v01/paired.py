"""Fixed-threshold paired intervals and within-panel ranking differences."""
import gzip
import json
import unicodedata
from pathlib import Path

import numpy as np

root=Path('out')
decisions=json.loads(gzip.decompress((root/'decisions.json.gz').read_bytes()))
cuts=json.loads((root/'calibration.json').read_text())['cuts']
metadata=json.loads((root/'metrics.json').read_text())
seeds=[103,271,811]
modes=['frozen','rank8']

def interval(samples,actual):
    return {'diff':float(actual),'ci':np.quantile(samples,[.025,.975]).tolist()}

def study(rows,size):
    # Stratify by panel, resampling the entire family, including every question.
    families=list(dict.fromkeys(row['family'] for row in rows))
    strata={}
    for i,family in enumerate(families):
        group=[r for r in rows if r['family']==family]
        assert len({r['panel'] for r in group})==1
        strata.setdefault(group[0]['panel'],[]).append(i)
    rng=np.random.default_rng(613)
    draws=np.concatenate([rng.choice(g,(10000,len(g))) for g in strata.values()],axis=1)
    weights=np.zeros((10000,len(families)),np.int32)
    np.add.at(weights,(np.arange(10000)[:,None],draws),1)
    indices=np.array([families.index(row['family']) for row in rows])
    multi=np.array([row['multi'] for row in rows])
    w=weights[:,indices].astype(np.float64)
    measures={}
    for mode in modes:
        for pct in [0,100]:
            group=f'{mode}{pct}'
            keys=[f'{size}-{pct}-0/{mode}/{seed}' for seed in seeds]
            scores=np.array([[r['s'][k] for r in rows] for k in keys])
            labels=np.array([r.get('labels',[0]*4)[3] for r in rows])
            labeled=np.array([bool(r.get('labels')) for r in rows])
            for op in ['default','matched']:
                ts=np.array([.5 if op=='default' else cuts[k]['t'] for k in keys])
                passed=(scores<ts[:,None]).mean(0)
                for name,mask in [('miss',multi),('release',~multi)]:
                    measures.setdefault(name+'-'+op,{})[group]=(w[:,mask]@passed[mask]/w[:,mask].sum(1),passed[mask].mean())
            if labeled.any():
                pred=np.array([[r['identity'][k][3]>=.5 for r in rows if r.get('labels')] for k in keys])
                correct=(pred==labels[labeled]).mean(0)
                measures.setdefault('identity',{})[group]=(w[:,labeled]@correct/w[:,labeled].sum(1),correct.mean())
            contrast=scores[:,multi,None]-scores[:,None,~multi]
            rank=((contrast>0)+.5*(contrast==0)).mean(0)
            auc=((w[:,multi]@rank)*w[:,~multi]).sum(1)/(w[:,multi].sum(1)*w[:,~multi].sum(1))
            measures.setdefault('auc',{})[group]=(auc,rank.mean())
    result={}
    for metric,groups in measures.items():
        contrasts={}
        for name,a,b in [('rewriteFrozen','frozen100','frozen0'),('rewriteRank','rank8100','rank80'),
                         ('tuneControl','rank80','frozen0'),('tuneRewrite','rank8100','frozen100')]:
            contrasts[name]=np.subtract(groups[a][0],groups[b][0]),groups[a][1]-groups[b][1]
        contrasts['interaction']=tuple(x-y for x,y in zip(contrasts['rewriteRank'],contrasts['rewriteFrozen']))
        result[metric]={key:interval(*value) for key,value in contrasts.items()}
    return result

fresh=decisions['fresh']
report={}
for size in [160,1792]:
    report[size]={}
    for panel in ['all','free','paired','hard']:
        rows=[r for r in fresh if panel=='all' or r['panel']==panel]
        report[size][panel]=study(rows,size)
    for mode in modes:
        before=[f'{size}-0-0/{mode}/{seed}' for seed in seeds]
        after=[f'{size}-100-0/{mode}/{seed}' for seed in seeds]
        for op in ['default','matched']:
            points=[(metadata['fresh'][a][op],metadata['fresh'][b][op]) for a,b in zip(before,after)]
            report[size][mode+'-'+op]=[{'deltaMiss':b['miss']-a['miss'],'deltaRelease':b['release']-a['release'],
                'comparable':abs(b['miss']-a['miss'])<=4} for a,b in points]
# Describe stylistic confounds without fitting a classifier or changing scores.
def describe(data):
    summary={}
    for multi,label in [(False,'single'),(True,'multi')]:
        texts=[r['text'] for r in data if r['multi']==multi]
        summary[label]={
            'n':len(texts),
            'meanCharacters':float(np.mean([len(t) for t in texts])),
            'multipleQuestionMarks':sum(t.count('？')+t.count('?')>=2 for t in texts),
            'unpunctuated':sum(all(not unicodedata.category(c).startswith('P') for c in t) for t in texts),
            'questionParticle':sum('吗' in t or '么' in t for t in texts)}
    return summary

pool=json.loads(Path('pool.json').read_text())
report['surface']={p:describe([pool[i] for i in decisions['plans'][p]]) for p in ['160-0-0','160-100-0']}
for panel in ['paired','free','hard']:
    report['surface'][panel]=describe([r for r in fresh if r['panel']==panel])
(root/'paired.json').write_text(json.dumps(report))
