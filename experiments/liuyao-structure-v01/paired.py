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
modes=['whole','frozen','rank8','original','object','rank','combined','spread']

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
        for pct in ['repeat','varied']:
            group=f'{mode}{pct}'
            keys=[f'{size}-{pct}/{mode}/{seed}' for seed in seeds]
            scores=np.array([[r['s'][k] for r in rows] for k in keys])
            for op in ['default','matched']:
                ts=np.array([.5 if op=='default' else cuts[k]['t'] for k in keys])
                passed=(scores<ts[:,None]).mean(0)
                for name,mask in [('miss',multi),('release',~multi)]:
                    measures.setdefault(name+'-'+op,{})[group]=(w[:,mask]@passed[mask]/w[:,mask].sum(1),passed[mask].mean())
            contrast=scores[:,multi,None]-scores[:,None,~multi]
            rank=((contrast>0)+.5*(contrast==0)).mean(0)
            auc=((w[:,multi]@rank)*w[:,~multi]).sum(1)/(w[:,multi].sum(1)*w[:,~multi].sum(1))
            measures.setdefault('auc',{})[group]=(auc,rank.mean())
    result={}
    for metric,groups in measures.items():
        contrasts={}
        comparisons=[('structure-'+m,m+'varied',m+'repeat') for m in modes]
        for data in ('repeat','varied'):
            for new,old in [('rank8','frozen'),('combined','original'),('spread','combined'),
                            ('combined','whole'),('object','original'),('combined','object')]:
                comparisons.append((new+'-'+old+'-'+data,new+data,old+data))
        for name,a,b in comparisons:
            contrasts[name]=np.subtract(groups[a][0],groups[b][0]),groups[a][1]-groups[b][1]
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
        before=[f'{size}-repeat/{mode}/{seed}' for seed in seeds]
        after=[f'{size}-varied/{mode}/{seed}' for seed in seeds]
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
report['surface']={p:describe([pool[i] for i in decisions['plans'][p]]) for p in ['160-repeat','160-varied']}
for panel in ['paired','free','hard']:
    report['surface'][panel]=describe([r for r in fresh if r['panel']==panel])
(root/'paired.json').write_text(json.dumps(report))

# Keep extraction changes separate from decision changes on the same example.
evidence=Path(__file__).parent/'outputs'
cases=json.loads(gzip.decompress((evidence/'bindings.json.gz').read_bytes()))
joint={}
for panel,items in cases.items():
    data=decisions['fresh' if panel=='fresh' else 'hist']
    for item in items:
        assert data[item['i']]['id']==item['id']
    for plan in decisions['plans']:
        for a,b in [('original','combined'),('combined','spread')]:
            for op in ['default','matched']:
                for seed in seeds:
                    keys=[f'{plan}/{model}/{seed}' for model in (a,b)]
                    ts=[.5 if op=='default' else cuts[k]['t'] for k in keys]
                    name=f'{panel}/{plan}/{a}-{b}/{op}/{seed}'
                    totals=joint[name]={}
                    for item in items:
                        row=data[item['i']]
                        change=item['hits'][b]-item['hits'][a]
                        label='more' if change>0 else 'less' if change<0 else 'same'
                        group=label+('-multi' if row['multi'] else '-single')
                        wrong=[(row['s'][k]>=t)!=row['multi'] for k,t in zip(keys,ts)]
                        status='full' if item['hits'][b]==len(item['gold']) else 'partial'
                        for label in (group,group+'-'+status):
                            bucket=totals.setdefault(label,[0]*4)
                            bucket[2*int(wrong[0])+int(wrong[1])]+=1
(root/'joint.json').write_text(json.dumps(joint))
