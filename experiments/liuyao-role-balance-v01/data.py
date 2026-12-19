"""Construct paired interventions without consulting previous predictions."""
import gzip
import json
import sys
import hashlib
from collections import Counter, defaultdict
from pathlib import Path

here=Path(__file__).resolve().parent
old=here.parent/'liuyao-full-objectives-v01'
last=here.parent/'liuyao-request-phrasing-v01'
sys.path.insert(0,str(old))
from corpus import TOPICS, PEOPLE
from legacy import near, norm

def unpack(path):
    return json.loads(gzip.decompress(path.read_bytes()))

archive=unpack(old/'outputs/panels.json.gz')
panels={'original':archive['train'],'cal':archive['cal'],'skew':[],'cross':[]}
families=defaultdict(list)
for row in archive['train']:
    families[row['family']].append(row)
condition_ids=sorted((f for f,rs in families.items() if rs[0]['rel']=='S04'),
                     key=lambda f:hashlib.sha256(f.encode()).digest())
index=0
def render(name,p,q,kit,variant,multi,n):
    assumption=[f'假定{name}已经{p}',f'就按{name}能{p}来算',
                f'要是{name}可以{p}',f'如果{name}能够{p}'][kit]
    tail=[f'{name}有希望{q}吗',f'能不能{q}'][variant]
    p_question=f'{name}能否{p}'
    style=(n+variant)%4
    roles=[['这点略过','这点也问'],['暂时不用算','也帮我算算'],
           ['我不打听','我也想知道'],['这件事先放下','这件事也请看']]
    lead=p_question+roles[style][int(multi)]
    sep=['，','','。','；'][(n//2+variant)%4]
    main=assumption+sep+tail
    return lead+sep+main if (n//4+variant)%2 else main+sep+lead

for family,rows in families.items():
    assert len(rows)==4 and [r['multi'] for r in rows]==[False,True,False,True]
    if rows[0]['rel']!='S04':
        for arm in ('skew','cross'):
            panels[arm].extend(rows)
        continue
    p,q=rows[0]['case'].split('/')
    x,y=rows[1]['slots']
    name=x.removesuffix(p)
    assert x==name+p and y==name+q
    for arm in ('skew','cross'):
        for r in rows:
            variant,multi=r['variant'],r['multi']
            swap=arm=='cross' and (condition_ids.index(family)+variant)%2==1
            kit=variant*2+int(multi!=swap)
            panels[arm].append(dict(id=r['id'],panel=arm,family=family,topic=r['topic'],kit=kit,
                multi=multi,variant=variant,rel='M06' if multi else 'S04',slots=[x,y] if multi else [y],
                text=render(name,p,q,kit,variant,multi,index)))
    index+=1
assert index==75 and len(families)==300
composition={}
for arm in ('original','skew','cross'):
    rs=panels[arm]
    assert len(rs)==len({r['text'] for r in rs})==1200 and sum(r['multi'] for r in rs)==600
    composition[arm]=dict(labels=Counter(r['rel'] for r in rs),kits=Counter(
        str(r['kit'])+'/'+str(int(r['multi'])) for r in rs if 'kit' in r))
for s,c in zip(panels['skew'],panels['cross'],strict=True):
    for key in ('id','family','multi','slots','rel','variant'):
        assert s[key]==c[key]
assert sum(s['text']!=c['text'] for s,c in zip(panels['skew'],panels['cross']))==150

def pair(panel,variant,single,multi,first,other,kind='condition'):
    for is_multi,text,slots in [(False,single,[first]),(True,multi,[other,first])]:
        assert len(set(slots))==len(slots)
        panels.setdefault(panel,[]).append(dict(id=f'{family}/{variant}/{int(is_multi)}',
            family=family,topic=topic,panel=panel,variant=variant,text=text,slots=slots,
            rel=kind,multi=is_multi))

lines=(here/'cases.txt').read_text().splitlines()
assert len(lines)==30
for i,topic in enumerate(TOPICS):
    names=PEOPLE[i].split()
    assert lines[3*i]==topic
    for j,case in enumerate(lines[3*i+1].split()):
        a=names[j%4]
        family=f'new-{topic}-{j}'
        p,q=case.split('/')
        x,y=a+p,a+q
        sep=['，','','。'][(i+j)%3]
        tail=f'{a}能{q}吗'
        pair('test','implicit',f'假使{x}了'+sep+tail,
             f'{x}有戏么'+sep+'成了的话'+tail,y,x)
        tail=f'能不能{q}'
        pair('test','post',tail+sep+f'这是在说{a}能{p}的情况下',
             tail+sep+f'还有前一步{a}能不能{p}',y,x)
        body=f'倘若{x}了'+sep+f'{a}能否{q}'
        lead=f'{a}能不能{p}'
        pair('test','explicit',lead+'用不着回答'+sep+body,lead+'也得回答'+sep+body,y,x)
        body=f'就当{a}已经{p}了'+sep+f'{q}还有希望吗'
        pair('test','afterthought',body+sep+lead+'先搁一边',body+sep+lead+'一块儿说说',y,x)
    for j,case in enumerate(lines[3*i+2].split()):
        family=f'control-{topic}-{j}'
        a,b=names[j%4],names[(j+1)%4]
        p,q=case.split('=')
        lead=f'请看{a}这一回能否{p}，'
        single=lead+f'再问{a}本次能不能{q}'
        pair('control','person',single,lead+f'再问{b}本次能不能{q}',a+p,b+p,'person')
        lead=f'{a}头一回能{q}么，'
        pair('control','event',lead+f'首次能{p}不',lead+f'第二回能{p}不',a+p,a+'第二回'+p,'event')
for j,line in enumerate((here/'written.txt').read_text().splitlines()):
    topic,p,q,s,m=line.split('|')
    assert topic==TOPICS[j//3]
    family='written-'+str(j)
    pair('written','free',s,m,q,p)

# Preserve prior panels, including the 800 additional wording probes. Keep their denominators separate.
panels['hist']=archive['hist']+archive['test']+archive['prose']
seen=set()
panels['phrasing']=[]
for source in ('grid','probe-grid'):
    grid=unpack(last/f'outputs/{source}.json.gz')
    for r in grid['pairs']:
        for side in ('left','right'):
            row=grid['rows'][r[side]]
            if row['text'] in seen:
                continue
            seen.add(row['text'])
            panels['phrasing'].append(dict(text=row['text'],multi=side=='right',family=r['family'],
                id=f'{source}/{row["index"]}',panel=r['group'] if source=='grid' else 'probe',
                topic=r.get('topic'),rel=r.get('group')))
assert len(panels['hist'])==4010 and len(seen)==5600
new=[]
for key,n in [('test',480),('control',200),('written',60)]:
    rs=panels[key]
    assert len(rs)==n and sum(r['multi'] for r in rs)==n//2
    assert {r['topic'] for r in rs}==set(TOPICS)
    new.extend(rs)
assert len({norm(r['text']) for r in new})==len(new)
previous=[dict(text=r['text'],prior=True) for rs in archive.values() for r in rs]
previous.extend(dict(text=r['text'],prior=True) for panel in ('skew','cross','phrasing') for r in panels[panel])
collisions=[(a['text'],b['text']) for a,b,_ in near(previous+new)
            if not b.get('prior') and a.get('family')!=b.get('family')]
assert not collisions,collisions[:5]
held={norm(r['text']) for p in ('cal','hist','phrasing','test','control','written') for r in panels[p]}
for arm in ('original','skew','cross'):
    assert not any(norm(r['text']) in held for r in panels[arm])
payload=json.dumps(panels,ensure_ascii=False,separators=(',',':')).encode()
Path('out/panels.json.gz').write_bytes(gzip.compress(payload,mtime=0))
Path('out/composition.json').write_text(json.dumps(dict(composition=composition,
    sizes={k:len(v) for k,v in panels.items()},digest=hashlib.sha256(payload).hexdigest())))
