"""Counterbalance the two original clauses without rewriting their contents."""
from pathlib import Path
from copy import deepcopy
from collections import Counter
import sys
import json
import gzip
import re
import hashlib

here=Path(__file__).resolve().parent
prior=here.parent/'liuyao-role-probe-v01/outputs'
sys.path.insert(0,str(here.parent/'liuyao-full-objectives-v01'))
from corpus import TOPICS, PEOPLE
from legacy import norm, near

old=json.loads(gzip.decompress((prior/'panels.json.gz').read_bytes()))

panels={'fixed':old['train'],'train':deepcopy(old['train']),'originalCal':old['cal'],'cal':deepcopy(old['cal']),
        'test':[],'mirror':[],'control':[],'written':[],
        'hist':old['hist']+old['test']+old['control']+old['written'],'phrasing':old['phrasing']}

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

def pattern(row):
    return ''.join(str(s[2]) for s in row.get('roles',[]))

def flip(row,split):
    text=row['text']
    p,q=row['case'].split('/')
    first,second=row['roles']
    assert pattern(row)=='01'
    # Reconstruct the boundary even when the original text had no punctuation.
    tail=text[first[1]:second[0]]
    if row['rel']=='S05':
        endings=['这事先别看','不问'] if split=='train' else ['这件暂缓','略过']
        suffix=next(s for s in endings if s in tail)
        stop=first[1]+tail.index(suffix)+len(suffix)
    else:
        stop=first[1]+int(split=='cal' and row['rel']=='S03')
    sep=text[stop] if text[stop] in '，。；' else ''
    left,right=text[:stop],text[stop+len(sep):]
    assert left and right and second[0]>=stop+len(sep)
    row['text']=right+sep+left
    mark(row,p,q,row['rel']=='S05',row['rel']!='S05',q if row['rel']=='S05' else p)
    assert pattern(row)=='10' and sorted(row['text'])==sorted(text)
    assert row['text'][row['roles'][0][0]:row['roles'][0][1]]==text[second[0]:second[1]]

report={}
for split,quotas in [('train',[38,37,56]),('cal',[12,13,8])]:
    rows=panels[split]
    for rel,n in zip(['S03','S04','S05'],quotas):
        # Round-robin over topics, randomize within each topic by a fixed digest.
        groups=[]
        for topic in TOPICS:
            eligible=[r for r in rows if r['rel']==rel and r['topic']==topic]
            groups.append(sorted(eligible,key=lambda r:hashlib.sha256(r['id'].encode()).digest()))
        selected=[]
        while len(selected)<n:
            for g in groups:
                if g and len(selected)<n:
                    selected.append(g.pop())
            assert any(groups) or len(selected)==n
        for row in selected:
            flip(row,split)
    assert len(set(norm(r['text']) for r in rows))==len(rows)
    assert all(a['id']==b['id'] and a['slots']==b['slots'] and a['rel']==b['rel']
               for a,b in zip(rows,old[split],strict=True))
    report[split]=dict(original=Counter(map(pattern,old[split])),balanced=Counter(map(pattern,rows)),
                       quotas=Counter(r['rel'] for r in rows),
                       flipped=[r['id'] for r in rows if pattern(r)=='10'])
    assert len(report[split]['flipped'])==sum(quotas)

def add(panel,variant,text,multi,slots,marked=False):
    row=dict(text=text,id=f'pos/{panel}/{len(panels[panel])}',family=family,topic=topic,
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
        family=f'new-{i}-{j}'
        a=names[j]
        sep=['，','；','','。'][(i+j)%4]
        for order in range(2):
            pair=[p,q] if order==0 else [q,p]
            for active in range(2):
                target,focus=pair[active],pair[1-active]
                def render(main,other):
                    return sep.join([main,other] if active==0 else [other,main])
                side=f'{order}-{active}'
                main=f'{a}能否{target}'
                marker=f'{a}能否{focus}'
                add('mirror',side,render(main+'这项算上',marker+'这项免答'),False,[target],True)
                for kind,low,high in [
                    ('assume',f'以{a}能{focus}为前提',f'{a}有把握{focus}吗'),
                    ('exclude',marker+'这事略去',marker+'这事也问')]:
                    variant=kind+'-'+side
                    add('test',variant,render(main,low),False,[target],True)
                    add('test',variant,render(main,high),True,[target,focus],True)
    for j,case in enumerate(cases[4:]):
        p,q=case.split('=')
        a,b=names[j:j+2]
        family=f'identity-{i}-{j}'
        for kind,left,right in [('person',a,b),('event',a+'这次',a+'下次')]:
            lead=(a if kind=='person' else a+'这次')+f'有希望{p}吗，'
            add('control',kind,lead+left+f'能不能{q}',False,[left+p])
            add('control',kind,lead+right+f'能不能{q}',True,[left+p,right+p])

for j,line in enumerate((here/'written.txt').read_text().splitlines()):
    topic,s,m=line.split('|')
    assert topic==TOPICS[j//2]
    family=f'prose-{j}'
    add('written','prose',s,False,['main'])
    add('written','prose',m,True,['main','other'])

new=[]
for panel,total in [('test',640),('mirror',160),('control',80),('written',40)]:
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
panels['mirror'].extend(old['mirror'])
assert len(panels['hist'])==5310
payload=json.dumps(panels,ensure_ascii=False,separators=(',',':')).encode()
Path('out/panels.json.gz').write_bytes(gzip.compress(payload,mtime=0))
Path('out/composition.json').write_text(json.dumps(dict(sizes={k:len(rs) for k,rs in panels.items()},
    splits=report,digest=hashlib.sha256(payload).hexdigest()),ensure_ascii=False))
