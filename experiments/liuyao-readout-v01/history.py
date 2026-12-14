"""Retrospective curves. No operating threshold is exported to the model."""
import collections
import gzip
import hashlib
import json
import math
import os
from pathlib import Path
import re
import statistics

root=Path(__file__).resolve().parent.parent/'liuyao-structure-v01/outputs'
blob=(root/'decisions.json.gz').read_bytes()
previous=json.loads(gzip.decompress(blob))
cuts=json.loads((root/'calibration.json').read_text())['cuts']
seeds=[103,271,811]
keys=['base']+[f'1792-{plan}/whole/{seed}' for plan in ('repeat','varied') for seed in seeds]

def rates(rows,k,t):
    miss=release=selected=0
    for r in rows:
        if r['s'][k]>=t:
            continue
        if r['multi']:
            miss+=1
            selected+=int(r['gates']['false']['route'] is not None)
        else:
            release+=1
    return [miss,release,selected]

def curve(rows,k):
    # Sweep from all stopped. Integrate ties linearly, but never split ties for counts.
    m=sum(r['multi'] for r in rows)
    n=len(rows)-m
    if not min(m,n):
        return {}
    budgets=[rates(rows,'base',.5)[0],m//5,m//10,m//20]
    points=[[0,0] for _ in budgets]
    areas=[0.,0.,0.]
    x=y=0
    by_score=collections.defaultdict(list)
    for r in rows:
        by_score[r['s'][k]].append(r['multi'])
    for p,block in sorted(by_score.items()):
        dx=sum(block)
        dy=len(block)-dx
        if dx:
            for j,limit in enumerate([m,.1*m,.05*m]):
                w=max(0,min(dx,limit-x))
                areas[j]+=w*(y+.5*dy*w/dx)/(limit*n)
        x+=dx
        y+=dy
        for j,b in enumerate(budgets):
            if x<=b:
                points[j]=[x,y]
    return dict(auc=areas[0],p10=areas[1],p05=areas[2],at=points)

def groups(r):
    yield 'panel/'+r['panel']
    yield 'relation/'+str(r.get('rel') or 'unknown')
    yield 'topic/'+str(r.get('topic') or 'unknown')
    t=r['text'].rstrip('？。！?')
    yield 'breaks/'+str(min(2,len(re.findall('[，。！？、；,;?]+',t))))
    yield 'length/'+str(sum(len(t)>b for b in [12,20,30]))
    yield 'connective/'+str(bool(re.search('以及|和|并且|还有|另外|同时|又|也|跟',t)))
    yield 'particle/'+str(bool(re.search('么|吗|呢|吧',t)))
    if r['panel']=='binding900':
        yield 'bindingShape/'+r['id'].split('/')[-2]

def analyze(rows):
    summary={'m':sum(r['multi'] for r in rows),'n':sum(not r['multi'] for r in rows)}
    for k in keys:
        summary[k]={**curve(rows,k),'fixed':rates(rows,k,.5),
                    'cal':rates(rows,k,cuts[k]['t'] if k!='base' else .5)}
    return summary

def write(name,obj):
    Path('out/'+name+'.json').write_text(json.dumps(obj,ensure_ascii=False,allow_nan=False))

if __name__=='__main__':
    assert len(previous['hist'])==2660 and len(previous['fresh'])==160
    rows=previous['hist']+previous['fresh']
    by=collections.defaultdict(list)
    flips=[]
    for i,r in enumerate(rows):
        for g in groups(r):
            by[g].append(r)
        wrong=lambda k,t: int((r['s'][k]>=t)!=r['multi'])
        record={'index':i,'panel':r['panel'],'id':r.get('id'),'text':r['text'],'multi':r['multi'],
                'rel':r.get('rel'),'baseError':wrong('base',.5)}
        for op in ['fixed','cal']:
            record[op]=[wrong(k,.5 if op=='fixed' else cuts[k]['t']) for k in keys[1:]]
        flips.append(record)
    panels={k:analyze(v) for k,v in by.items()}
    both=[v for k,v in panels.items() if k.startswith('panel/') and v['m'] and v['n']]
    macro={k:{metric:statistics.mean(v[k][metric] for v in both) for metric in ['auc','p10','p05']} for k in keys}
    result=dict(source=os.environ['GITHUB_SHA'],input=hashlib.sha256(blob).hexdigest(),
                old=analyze(previous['hist']),all=analyze(rows),macro=macro,panels=panels,keys=keys)
    assert result['old']['base']['fixed']==[366,856,120]
    assert [result['old'][k]['cal'][0] for k in keys[-3:]]==[616,616,617]
    write('history',result)
    Path('out/transitions.json.gz').write_bytes(gzip.compress(json.dumps(flips,ensure_ascii=False).encode()))
