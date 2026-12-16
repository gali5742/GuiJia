"""Audit frozen corpora without changing original labels or training on regression."""
from collections import Counter, defaultdict
from pathlib import Path
import csv
import gzip
import re
import json
import unicodedata
import hashlib
import itertools

ROOT=Path(__file__).resolve().parent.parent/'liuyao-request-set-v01/outputs'
def norm(t):
    return ''.join(c for c in unicodedata.normalize('NFKC',t)
                   if not c.isspace() and unicodedata.category(c)[0] not in 'PS')
def grams(text):
    return set(text[i:i+3] for i in range(len(text)-2))

def near(corpus):
    bygram=defaultdict(list)
    sets=[]
    for i,row in enumerate(corpus):
        tokens=grams(norm(row['text']))
        hits=Counter()
        for g in tokens:
            hits.update(bygram[g])
            bygram[g].append(i)
        for j,n in hits.items():
            ratio=n/(len(tokens)+len(sets[j])-n)
            if ratio>=.82:
                yield corpus[j],row,ratio
        sets.append(tokens)

def audit():
    with gzip.open(ROOT/'coverage.csv.gz','rt',encoding='utf8') as f:
        rows=list(csv.DictReader(f))
    groups=defaultdict(list)
    for row in rows:
        if row['split'] in ('fresh','three','history'):
            row['split']='regression'
        groups[row['split']].append(row)
    assert len(groups['regression'])==3310
    summary={}
    for split,rs in groups.items():
        families=Counter(r['family'] for r in rs if r['family'])
        byText=defaultdict(set)
        for r in rs:
            byText[norm(r['text'])].add(r['multi'])
        summary[split]=dict(n=len(rs),multi=sum(int(r['multi']) for r in rs),familyIDs=len(families),
          missingFamily=sum(not r['family'] for r in rs),unique=len(byText),
          conflicts=[t for t,y in byText.items() if len(y)>1],dominant=families.most_common(5),
          topics=Counter(r['topic'] or 'unknown' for r in rs),
          relations=Counter(r['relation'] or 'unknown' for r in rs),
          missing={k:sum(not r[k] for r in rs) for k in ['object','result','event','equivalent','requests']})
        for y in ['0','1']:
            ys=[r for r in rs if r['multi']==y]
            if ys:
                summary[split][y]={k:round(sum(int(r[k]) for r in ys)/len(ys),3)
                                  for k in ('length','punct','questions','connectives')}
    collisions=Counter()
    pairs=[]
    for a,b,similarity in near(rows):
        if a['split']==b['split'] and a['family']==b['family'] and a['multi']==b['multi']:
            continue
        key='/'.join(sorted([a['split'],b['split']]))
        kind='identical' if norm(a['text'])==norm(b['text']) else 'similar'
        collisions[key+'/'+kind+'/'+('different' if a['multi']!=b['multi'] else 'same')]+=1
        pairs.append([a['split'],a['id'],a['text'],a['multi'],b['split'],b['id'],b['text'],b['multi'],similarity])
    report=dict(source=hashlib.sha256((ROOT/'coverage.csv.gz').read_bytes()).hexdigest(),summary=summary,collisions=collisions)
    Path('out/legacy.json').write_text(json.dumps(report,ensure_ascii=False))
    Path('out/legacy-pairs.json.gz').write_bytes(gzip.compress(json.dumps(pairs,ensure_ascii=False).encode()))
if __name__=='__main__':
    audit()
