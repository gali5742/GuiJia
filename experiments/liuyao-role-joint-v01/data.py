"""Seal new scenarios, paired slot supervision, and previously unblinded regressions."""
from pathlib import Path
from collections import Counter
import sys
import json
import gzip
import re
import hashlib

here=Path(__file__).resolve().parent
prior=here.parent/'liuyao-role-position-v01/outputs'
sys.path.insert(0,str(here.parent/'liuyao-full-objectives-v01'))
from corpus import TOPICS, PEOPLE
from legacy import norm, near

old=json.loads(gzip.decompress((prior/'panels.json.gz').read_bytes()))


panels={k:old[k] for k in ('train','cal','phrasing')}
panels.update(test=[],control=[],written=[],mirror=[],
              hist=old['hist']+old['test']+old['control']+old['written'])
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

def add(panel,variant,text,multi,slots,marked=False):
    row=dict(text=text,id=f'joint/{panel}/{len(panels[panel])}',family=family,topic=topic,
             panel=panel,variant=variant,rel=variant,multi=multi,slots=slots)
    if marked:
        mark(row,p,q,p in slots,q in slots,focus)
        row['slots']=[a+t for t in slots]
        assert len(row['roles'])==2 and sum(s[2] for s in row['roles'])==1+int(multi)
    if panel=='written':
        del row['slots']
    panels[panel].append(row)

for i,line in enumerate((here/'cases.txt').read_text().splitlines()):
    topic,*cases=line.split()
    assert topic==TOPICS[i] and len(cases)==6
    names=PEOPLE[i].split()
    for j,case in enumerate(cases[:4]):
        p,q=case.split('/')
        family=f'joint-new-{i}-{j}'
        a=names[j]
        sep=['，','；','','。'][(i+j)%4]
        for order in range(2):
            pair=[p,q] if order==0 else [q,p]
            for active in range(2):
                target,focus=pair[active],pair[1-active]
                def render(main,other):
                    return sep.join([main,other] if active==0 else [other,main])
                side=f'{order}-{active}'
                main=f'{a}能不能{target}'
                marker=f'{a}能不能{focus}'
                for cue,yes,no in [('old','这项要答','这项别答'),('recent','这项算上','这项免答')]:
                    add('mirror',cue+'-'+side,render(main+yes,marker+no),False,[target],True)
                for kind,low,high in [
                    ('assume',f'姑且当{a}已经{focus}',f'{a}究竟能不能{focus}'),
                    ('exclude',marker+'这条不算',marker+'这条也算')]:
                    variant=kind+'-'+side
                    add('test',variant,render(main,low),False,[target],True)
                    add('test',variant,render(main,high),True,[target,focus],True)
    for j,case in enumerate(cases[4:]):
        p,q=case.split('=')
        a,b=names[j:j+2]
        family=f'joint-identity-{i}-{j}'
        for kind,left,right in [('person',a,b),('event',a+'这次',a+'下次')]:
            lead=(a if kind=='person' else a+'这次')+f'有没有可能{p}，'
            add('control',kind,lead+left+f'能不能{q}',False,[left+p])
            add('control',kind,lead+right+f'能不能{q}',True,[left+p,right+p])


for j,line in enumerate((here/'written.txt').read_text().splitlines()):
    topic,s,m=line.split('|')
    assert topic==TOPICS[j//2]
    family=f'joint-prose-{j}'
    for multi,annotated in enumerate([s,m]):
        text=annotated.translate(str.maketrans('','','[]{}'))
        p=re.search(r'\[(.+?)\]',annotated).group(1)
        q=re.search(r'\{(.+?)\}',annotated).group(1)
        add('written','prose',text,bool(multi),[])
        mark(panels['written'][-1],p,q,True,bool(multi),q)
        assert len(panels['written'][-1]['roles'])==2

new=[]
for panel,total in [('test',640),('mirror',320),('control',80),('written',40)]:
    rows=panels[panel]
    assert len(rows)==total and set(r['topic'] for r in rows)==set(TOPICS)
    new.extend(rows)
assert len({norm(r['text']) for r in new})==len(new)
known=[dict(old=True,text=r['text']) for group in old.values() for r in group]
extra=json.loads(gzip.decompress((here.parent/'liuyao-full-objectives-v01/outputs/panels.json.gz').read_bytes()))
known.extend(dict(old=True,text=r['text']) for panel in ('dev','old') for r in extra[panel])
collisions=[(a['text'],b['text']) for a,b,_ in near(known+new)
            if not b.get('old') and a.get('family')!=b.get('family')]
assert not collisions,collisions[:5]

assert len(panels['hist'])==6070
def paired(rows):
    total=0
    for s,m in zip(rows[::2],rows[1::2],strict=True):
        assert s['family']==m['family'] and not s['multi'] and m['multi']
        if len(s.get('roles',[]))==len(m.get('roles',[]))==2:
            assert sum(r[2] for r in s['roles'])==1 and sum(r[2] for r in m['roles'])==2
            if s['panel'] in ('train','cal'):
                def phrases(row):
                    return sorted(row['text'][a:b] for a,b,_,_ in row['roles'])
                assert phrases(s)==phrases(m)
            total+=1
    return total
pairs={p:paired(panels[p]) for p in ['train','test','written']}
# Calibration has three rows per family. Only the first two form a complete pair.
cal=panels['cal']
assert len(cal)==300 and all(len({r['family'] for r in cal[i:i+3]})==1 for i in range(0,300,3))
pairs['cal']=paired([r for i,r in enumerate(cal) if i%3!=2])
assert pairs==dict(train=225,cal=50,test=320,written=20)
assert all(len({r['family'] for r in panels[p]} & {r['family'] for r in panels[q]})==0
           for p,q in [('train','cal'),('train','test'),('cal','test')])
payload=json.dumps(panels,ensure_ascii=False,separators=(',',':')).encode()
Path('out/panels.json.gz').write_bytes(gzip.compress(payload,mtime=0))
Path('out/composition.json').write_text(json.dumps(dict(sizes={k:len(rs) for k,rs in panels.items()},
    pairs=pairs,labels=Counter(r['rel'] for r in panels['train']),digest=hashlib.sha256(payload).hexdigest())))
