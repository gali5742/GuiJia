"""Retrospective only. Report maxima, never return an operating threshold."""
from pathlib import Path
from collections import Counter
import gzip
import json

base=Path(__file__).resolve().parent/'outputs'
def read(name):
    return json.loads(gzip.decompress((base/(name+'.json.gz')).read_bytes()))
events=read('event-detail')
decisions=read('decisions')
rows=[r for r in decisions['fresh'] if r['panel']=='events']
assert [r['id'] for r in rows]==[r['id'] for r in events['rows']]

def audit(scores):
    pairs=list(zip(scores[::2],scores[1::2],strict=True))
    assert len(pairs)==30
    points=[]
    for t in sorted(set(scores+[0,.5,2])):
        single=sum(x<t for x,y in pairs)
        multi=sum(y>=t for x,y in pairs)
        points.append((single+multi,sum(x<t<=y for x,y in pairs)))
    def rank(x,y):
        return int(x<y)+.5*int(x==y)
    return dict(rank=sum(x<y for x,y in pairs),ties=sum(x==y for x,y in pairs),
                auc=sum(rank(x,y) for x,_ in pairs for _,y in pairs)/900,
                default=sum(x<.5<=y for x,y in pairs),accuracyMax=max(a for a,b in points),
                pairedMax=max(b for a,b in points),flippedPairs=sum(x>y for x,y in pairs))

scores=events['scores']
for name in ['Full','Pairs','Cluster']:
    for seed in [103,271,811]:
        key=name+'/'+str(seed)
        scores[key]=[r['s'][key] for r in rows]
scores['literal']=[]
scores['characterDistance']=[]
for r in rows:
    left,right=[r['text'][i:j] for i,j in r['events']]
    scores['literal'].append(int(left!=right))
    a,b=set(left),set(right)
    scores['characterDistance'].append(1-len(a&b)/len(a|b))

# Attribute count-only successes, including coincidental compensating errors.
def causes(seed,mode):
    totals=Counter()
    for r in decisions['three']:
        d=r['diagnostics'][str(seed)]
        assignment=d['audit']['membership']
        system=d['auto']
        components=system[mode]
        if len(components)!=r['count']:
            totals['wrongCount']+=1
            continue
        active=[assignment[i] for i in system['valid']]
        if -1 in active:
            totals['rightCountOffSpan']+=1
            continue
        partition=[{r['groups'][assignment[i]] for i in group} for group in components]
        if any(len(x)>1 for x in partition) or set.union(*partition)!=set(r['groups']):
            totals['rightCountWrongGroups']+=1
        elif len(set(active))<3:
            totals['rightSetMissingMention']+=1
        else:
            totals['complete']+=1
    assert sum(totals.values())==30
    return totals

out={'events':{k:audit(v) for k,v in scores.items()},
     'triple':{mode:{seed:causes(seed,mode) for seed in [103,271,811]} for mode in ['complete','connected']}}
Path('out/audit.json').write_text(json.dumps(out))
