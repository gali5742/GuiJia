"""Replay sealed inputs and build within-scenario cue interventions."""
import gzip
import json
import re
from collections import Counter
from pathlib import Path

from external import here, sha, norm, select
from corpus import TOPICS, PEOPLE

prior=here.parent/'liuyao-role-joint-v01'
old=json.loads(gzip.decompress((prior/'outputs/panels.json.gz').read_bytes()))
rows=[]

def mark(row,p,q,asked_p,asked_q,focus):
    spans=[]
    for predicate,asked in ((p,asked_p),(q,asked_q)):
        if asked is None:
            continue
        hits=list(re.finditer(re.escape(predicate),row['text']))
        assert hits, row
        for hit in hits:
            spans.append([hit.start(),hit.end(),int(asked),predicate==focus])
    spans.sort()
    assert all(a[1]<=b[0] for a,b in zip(spans,spans[1:])),row
    row['roles']=spans


def append(panel,row):
    item={**row,'group':panel,'id':panel+'/'+str(len(rows))}
    rows.append(item)
    return item

for panel in ['test','written','control']:
    for row in old[panel]:
        append(panel,row)
for row in old['hist'][5310:5950]:
    append('position',row)
for row in old['hist']:
    if row['rel'] in ('M08','three'):
        assert row['multi']
        append('three',row)

# All factors are crossed with main-clause position and predicate assignment.
for i,line in enumerate((prior/'cases.txt').read_text().splitlines()):
    topic,*cases=line.split()
    assert topic==TOPICS[i]
    for j,case in enumerate(cases[:4]):
        a=PEOPLE[i].split()[j]
        p,q=case.split('/')
        for direction,(target,focus) in enumerate([(p,q),(q,p)]):
            for first in (True,False):
                family=f'joint-new-{i}-{j}'
                block=f'{family}/{direction}/{int(first)}'
                for modal in ('能否','能不能'):
                    main=a+modal+target
                    second=a+'能否'+focus
                    for cue,other in {
                        '假如':'假如'+a+focus,
                        '假如已经':'假如'+a+'已经'+focus,
                        '要是':'要是'+a+focus,
                        '已经':a+'已经'+focus,
                        '不算':second+'这项不算',
                        '略去':second+'这项略去',
                        '也算':second+'这项也算',
                        '追加':second+'这项也请回答',
                    }.items():
                        multi=cue in ('也算','追加')
                        text='，'.join([main,other] if first else [other,main])
                        row=append('cue',dict(text=text,multi=multi,family=family,topic=topic,
                            block=block,first=first,modal=modal,cue=cue))
                        mark(row,p,q,True if target==p else multi,True if target==q else multi,focus)
                        assert len(row['roles'])==2

known={norm(r['text']) for group in old.values() for r in group}
for i,line in enumerate((here/'prose.txt').read_text().splitlines()):
    topic,rel,text,slots=line.split('|')
    assert topic==TOPICS[i//2] and norm(text) not in known
    known.add(norm(text))
    multi='+' in slots
    assert multi==rel.startswith('M')
    append('prose',dict(text=text,topic=topic,family='prose-'+str(i),rel=rel,multi=multi,slots=slots.split('+')))

external=select()
labels=(here/'blind.tsv').read_text().splitlines()
records=[]
for i,(r,line) in enumerate(zip(external,labels,strict=True)):
    num,digest,label=line.split()
    assert int(num)==i and digest==sha(r['text'])[:10] and norm(r['text']) not in known
    known.add(norm(r['text']))
    original=len(r['slots'])
    reviewed=None if '?' in label else len(label.split('+'))
    same=reviewed is not None and (reviewed>1)==r['multi']
    split=r['id'].split('/')[0]
    record=dict(index=i,split=split,hash=sha(r['text']),source=r['id'],author=r['author'],
                slots=r['slots'],second=label,count=original,review=reviewed,agree=same)
    records.append(record)
    if split=='test':
        append('external',dict(family=r['family'],text=r['text'],multi=r['multi'],index=i,agree=same))
counts={}
authors=set()
for split in ('train','val','test'):
    part=[r for r in records if r['split']==split]
    people={r['author'] for r in part}
    assert authors.isdisjoint(people)
    authors.update(people)
    counts[split]=dict(rows=len(part),authors=len(people),multi=sum(r['count']>1 for r in part),
        exact=sum(r['count']==r['review'] for r in part),binary=sum(r['agree'] for r in part))
assert len({r['family'] for r in external})==len(records)==125
print(counts)
Path('out/material.json').write_text(json.dumps(dict(counts=counts,panels=Counter(r['group'] for r in rows),
    disagreements=[r['index'] for r in records if not r['agree']],records=records),ensure_ascii=False))
payload=json.dumps(dict(test=rows),ensure_ascii=False,separators=(',',':')).encode()
Path('out/panels.json.gz').write_bytes(gzip.compress(payload,mtime=0))
