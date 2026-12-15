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
    for a,b in [('Unique','Pairs'),('Cluster','Unique'),('Cluster','Full'),('Full','base')]:
        diff={}
        for k,(point,samples) in stats[a].items():
            other,d=stats[b][k]
            diff[k]=[point-other,*np.quantile(samples-d,[.025,.975]).tolist()]
        out[a+'-'+b]=diff
    return out

write('intervals',{k:compare(rows) for k,rows in {'all':fresh,**indexed(fresh)}.items()})
write('risk',{k:{label:curve(rows,k) for label,rows in {'fresh':fresh,'hist':hist,**indexed(fresh)}.items()} for k in keys})
write('migration',{k:{panel:curve(rs,k) for panel,rs in indexed(hist).items()} for k in keys})

def counts(rows,probs,t):
    return dict(miss=sum(int(r['multi'] and x<t) for r,x in zip(rows,probs,strict=True)),
                release=sum(int(not r['multi'] and x<t) for r,x in zip(rows,probs,strict=True)))


import csv
import re
from itertools import combinations

def evaluate(rows,seed,field,mode):
    # Membership maps each predicted edge to a literal mention if both endpoints fall inside.
    summary=Counter()
    for r in rows:
        diag=r['diagnostics'][str(seed)]
        audit=diag['audit']
        manual=field in ('hand','given')
        data=audit[field] if manual else diag[field]
        groups=r['groups']
        mapping=list(range(len(groups))) if manual else audit['membership']
        label={i:groups[m] if m>=0 else None for i,m in enumerate(mapping)}
        gold=set(groups)
        active=data['valid']
        represented=set(mapping[i] for i in active if mapping[i]>=0)
        matched=set(x for x in mapping if x>=0)
        clusters=data[mode]
        count=len(clusters)
        summary['n']+=1
        summary['empty']+=int(not active)
        summary['conflicts']+=int(data['conflicts']>0)
        summary['multi']+=int(r['multi'])
        summary['miss']+=int(r['multi'] and count<=1)
        summary['release']+=int(not r['multi'] and count<=1)
        summary['countCorrect']+=int(count==len(gold))
        summary['allFound']+=int(len(matched)==len(groups))
        summary['allRetained']+=int(len(represented)==len(groups))
        summary['invalidAccepted']+=sum(mapping[i]<0 for i in active)
        summary['active']+=len(active)
        summary['recordCount']+=len(mapping)
        summary['offSpan']+=sum(m<0 for m in mapping)
        summary['mentions']+=len(data['mentions'])
        summary['coveredRequests']+=len({label[i] for i in active}-{None})
        summary['requests']+=len(gold)
        partition={i:j for j,component in enumerate(clusters) for i in component}
        clean=True
        for i,j in combinations(active,2):
            if label[i] is None or label[j] is None:
                continue
            same=label[i]==label[j]
            together=partition[i]==partition[j]
            summary['samePairs' if same else 'differentPairs']+=1
            if same!=together:
                clean=False
                summary['falseSplit' if same else 'falseMerge']+=1
        exact=clean and count==len(gold) and {label[i] for i in active}==gold
        summary['setExact']+=int(exact)
        summary['partitionExact']+=int(exact and len(represented)==len(groups))
    return dict(summary)

three=decisions['three']
buckets={'events':indexed(fresh)['events'],'three':three}
for label in ['repeat3','twoOfThree','three']:
    buckets['triplet-'+label]=[r for r in three if r['rel']==label]
write('sets',{name:{seed:{field:{mode:evaluate(rs,seed,field,mode) for mode in ['complete','connected']}
                    for field in ['auto','withoutNear','hand','given']} for seed in seeds}
                    for name,rs in buckets.items()})

def probe(seed):
    outcomes=Counter()
    for r in decisions['probe']:
        d=r['diagnostics'][str(seed)]
        for gold,score in zip(r['request'],d['audit']['validRoles'],strict=True):
            outcomes['admittedBackground' if not gold else 'missedRequest']+=int((score>=.5)!=gold)
        outcomes['falseStop']+=int(d['auto']['score']>=.5)
    return dict(outcomes)
write('probe',{seed:probe(seed) for seed in seeds})

def pairResults(rows,key):
    grouped=defaultdict(list)
    for r in rows:
        grouped[r['family']].append(r)
    stats=Counter()
    for a,b in grouped.values():
        assert not a['multi'] and b['multi']
        x,y=a['s'][key],b['s'][key]
        stats['rank']+=int(x<y)
        stats['ties']+=int(x==y)
        stats['correct']+=int(x<.5<=y)
        stats['n']+=1
    return dict(stats)
write('pairing',{k:{name:pairResults(rows,k) for name,rows in indexed(fresh).items()} for k in keys})
write('cal-transfer',{k:[{'threshold':f['cut']['t'],'held':f['val'],
    **{panel:counts(rows,[r['s'][k] for r in rows],f['cut']['t']) for panel,rows in [('fresh',fresh),('hist',hist)]}}
    for f in folds] for k,folds in calibration['cv'].items()})
write('failures',{arm:[r['text'] for r in fresh if all((r['s'][f'{arm}/{s}']>=.5)!=r['multi'] for s in seeds)] for arm in arms})

def dimensions(row):
    text=row['text']
    rel=row.get('rel')
    roles=row.get('request')
    tag={'条件':'condition','排除':'exclude','背景':'background','共同':'joint'}.get(rel,rel)
    semantic=tag if tag not in ('condition','exclude','background','context','multiple','single','plain') else None
    role=tag if tag in ('condition','exclude','background','context') else None
    ids=row.get('labels') or [None]*4
    spans=row.get('spans')
    shared=None
    if spans and len(spans)>=4:
        shared='object' if spans[0]==spans[2] else 'result' if spans[1]==spans[3] else 'neither'
    return [row.get('topic'),row.get('panel'),row.get('family'),row.get('originalRelation',rel),
            row.get('annotation') or ('source' if row.get('restored') else None),rel,semantic,role,
            json.dumps(roles) if roles else None,*ids,shared,len(text),len(re.findall('[，。、；？！,;?]',text)),
            len(re.findall('吗|呢|么|能否|是否|会不会|能不能',text)),len(re.findall('和|还想知道|还有|另外|以及|跟|再看',text))]
with gzip.open('out/coverage.csv.gz','wt',encoding='utf8',newline='') as file:
    writer=csv.writer(file)
    writer.writerow(['split','id','text','multi','topic','panel','family','original','restoration','relation','semantic','role',
                     'requests','object','result','event','equivalent','shared','length','punct','questions','connectives'])
    for name,rs in {'train':json.loads(Path('train.json').read_bytes()),'aux':json.loads(Path('auxiliary.json').read_bytes()),
                    'aliases':json.loads(Path('aliases.json').read_bytes()),'cal':decisions['cal'],'fresh':fresh,'three':three,
                    'history':hist,'probe':decisions['probe']}.items():
        for r in rs:
            writer.writerow([name,r.get('id'),r['text'],int(r['multi']),*dimensions(r)])
