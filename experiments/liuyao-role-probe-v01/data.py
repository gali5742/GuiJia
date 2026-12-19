"""Keep all original training texts and labels. Gold predicate spans never enter the count readout."""
from pathlib import Path
from collections import Counter
import sys
import json
import gzip
import re
import hashlib

here=Path(__file__).resolve().parent
prior=here.parent/'liuyao-role-balance-v01/outputs'
sys.path.insert(0,str(here.parent/'liuyao-full-objectives-v01'))
from corpus import TOPICS, PEOPLE
from legacy import norm, near

old=json.loads(gzip.decompress((prior/'panels.json.gz').read_bytes()))
panels={'train':old['original'],'cal':old['cal'],'test':[],'control':[],'written':[],'mirror':[],
        'hist':old['hist']+old['test']+old['control']+old['written'],'phrasing':old['phrasing']}
assert len(panels['hist'])==4750 and len(panels['phrasing'])==5600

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

# True = independently requested, False = assumed, excluded or background.
# Only / families have explicit, distinct predicates and unambiguous role labels.
for r in panels['train']+panels['cal']:
    if '/' not in r['case']:
        continue
    p,q=r['case'].split('/')
    if r['rel'] in ['S03','S04','M05','M06']:
        mark(r,p,q,r['multi'],True,p)
    elif r['rel'] in ['S05','M01','M08']:
        mark(r,p,q,True,r['multi'],q)

def pair(panel,variant,s,m,first,other,predicates=None):
    for multi,text in enumerate([s,m]):
        row=dict(id=f'{family}/{variant}/{multi}',panel=panel,family=family,topic=topic,
                 variant=variant,text=text,slots=[other,first] if multi else [first],rel=variant,multi=bool(multi))
        if predicates:
            p,q=predicates
            mark(row,p,q,bool(multi),True,p)
        panels[panel].append(row)

lines=(here/'cases.txt').read_text().splitlines()
assert len(lines)==30
for i,topic in enumerate(TOPICS):
    assert lines[i*3]==topic
    names=PEOPLE[i].split()
    for j,case in enumerate(lines[i*3+1].split()):
        family=f'role-{topic}-{j}'
        p,q=case.split('/')
        a=names[j%4]
        x,y=a+p,a+q
        sep=['，','','；','，','。'][(i+j)%5]
        ask=f'{a}能不能{p}'
        result=f'{a}能{q}吗'
        pair('test','implicitFirst',f'若是{x}了'+sep+result,
             f'{x}有可能吗'+sep+'要真成了'+result,y,x,(p,q))
        pair('test','implicitLast',result+sep+f'前提是{x}',
             result+sep+f'还有{x}这一步行不行',y,x,(p,q))
        pair('test','explicitFirst',ask+'这点跳过'+sep+result,
             ask+'这点也算'+sep+result,y,x,(p,q))
        pair('test','explicitLast',result+sep+ask+'这点跳过',
             result+sep+ask+'这点也算',y,x,(p,q))
        for active in [0,1]:
            clauses=[ask,f'{a}能不能{q}']
            text=sep.join(c+('这项要答' if k==active else '这项别答') for k,c in enumerate(clauses))
            row=dict(text=text,id=family+'/mirror/'+str(active),family=family,topic=topic,
                     panel='mirror',variant='mirror',multi=False,slots=[[x,y][active]])
            mark(row,p,q,active==0,active==1,None)
            panels['mirror'].append(row)
    for j,case in enumerate(lines[i*3+2].split()):
        family=f'identity-{topic}-{j}'
        a,b=names[j],names[j+1]
        p,q=case.split('=')
        lead=f'{a}能{p}么，'
        pair('control','person',lead+f'{a}有没有希望{q}',lead+f'{b}有没有希望{q}',a+p,b+p)
        lead=f'{a}第一回能{q}吗，'
        pair('control','event',lead+f'头回能不能{p}',lead+f'下回能不能{p}',a+p,a+'下回'+p)
for j,line in enumerate((here/'written.txt').read_text().splitlines()):
    topic,p,q,s,m=line.split('|')
    assert topic==TOPICS[j//2]
    family='free-'+str(j)
    pair('written','prose',s,m,q,p)

new=[]
for panel,total in [('test',400),('control',120),('written',40),('mirror',100)]:
    rs=panels[panel]
    assert len(rs)==total and set(r['topic'] for r in rs)==set(TOPICS)
    if panel!='mirror':
        assert sum(r['multi'] for r in rs)==total//2
    new.extend(rs)
assert len({norm(r['text']) for r in new})==len(new)
known=[dict(old=True,text=r['text']) for group in old.values() for r in group]
extra=json.loads(gzip.decompress((here.parent/'liuyao-full-objectives-v01/outputs/panels.json.gz').read_bytes()))
known.extend(dict(old=True,text=r['text']) for panel in ('dev','old') for r in extra[panel])
collisions=[(a['text'],b['text']) for a,b,_ in near(known+new)
            if not b.get('old') and a.get('family')!=b.get('family')]
assert not collisions,collisions[:5]
payload=json.dumps(panels,ensure_ascii=False,separators=(',',':')).encode()
Path('out/panels.json.gz').write_bytes(gzip.compress(payload,mtime=0))
labels=Counter(r['rel'] for r in panels['train'])
assert len(panels['train'])==1200 and (labels['M08'],labels['S05'],labels['M01'])==(38,113,75)
Path('out/composition.json').write_text(json.dumps(dict(sizes={k:len(rs) for k,rs in panels.items()},
    labels=labels,roleRows=sum('roles' in r for r in panels['train']),
    supervised=Counter(span[2] for r in panels['train'] for span in r.get('roles',[])),
    digest=hashlib.sha256(payload).hexdigest())))
