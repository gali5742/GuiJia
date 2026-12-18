"""Cross frozen situations with wording. Keep comparison edges separate from scored texts."""
import gzip
import hashlib
import itertools
import json
from pathlib import Path
import sys
from collections import Counter

here = Path(__file__).resolve().parent
prior = here.parent / 'liuyao-full-objectives-v01'
sys.path.insert(0, str(prior))
from corpus import assign, PEOPLE, TOPICS
from legacy import near, norm

archive = json.loads(gzip.decompress((prior/'outputs/panels.json.gz').read_bytes()))
texts = {}
pairs = []
origins = {}
styles = ['dev','cal','test']

def register(text, slots):
    if text in texts:
        assert texts[text]['slots'] == slots, text
    else:
        texts[text] = dict(text=text, slots=slots, index=len(texts))
    return texts[text]['index']

def pair(group, single, multiple, one, two, **axes):
    left = register(single, [one])
    right = register(multiple, two)
    assert len(set(two)) == 2 and left != right
    pairs.append(dict(group=group, family=family, topic=topic, source=split,
                      left=left, right=right, **axes))

for split, items in assign().items():
    if split not in styles:
        continue
    source = {(r['case'], r['topic'], r['rel']):r for r in archive[split]}
    for item in items:
        i,j,case,k,topic = (item[key] for key in ('i','j','case','kind','topic'))
        names = PEOPLE[i].split()
        a,b = names[(i+j)%4], names[(i+j+1)%4]
        if k == 0 and (i+j)%2:
            s = source[case,topic,'S04']
            m = source[case,topic,'M06']
            family = s['family']
            p,q = case.split('/')
            sep = ['，','','；','，','。'][(i+2*j)%5]
            assumptions = [f'要是{a}可以{p}',f'算{a}已经{p}',f'就按{a}能{p}来算']
            questions = [f'{a}有没有可能{p}',f'{p}这事{a}办得到吗',f'看{a}有几成把握{p}']
            links = ['如愿后','若成了','这事若成']
            tails = [f'{a}有希望{q}么',f'{a}能否{q}',f'{q}这件事{a}办得到不']
            for u,v,w,z in itertools.product(range(3),repeat=4):
                left = assumptions[u]+sep+tails[z]
                right = questions[v]+sep+links[w]+tails[z]
                pair('condition',left,right,a+q,[a+p,a+q],assume=styles[u],
                     ask=styles[v],link=styles[w],tail=styles[z])
                if u==v==w==z==styles.index(split):
                    assert (left,right)==(s['text'],m['text'])
                    origins[left],origins[right] = s['id'],m['id']
            for order,ellipsis,punctuation in itertools.product(['first','last'],[False,True],[False,True]):
                tail = f'如果{a}能{p}，{"" if ellipsis else a}能{q}吗'
                def compose(marker):
                    role = f'{a}能不能{p}这件事{marker}'
                    text = '。'.join([role,tail] if order=='first' else [tail,role])
                    return text if punctuation else text.replace('，','').replace('。','')
                pair('scope',compose('先不问'),compose('也要问'),a+q,[a+p,a+q],
                     order=order,ellipsis=ellipsis,punctuation=punctuation)
        if split=='test' and k==1:
            family = source[case,topic,'M03']['family']
            p,q = case.split('=')
            for reverse in [False,True]:
                x,y = (q,p) if reverse else (p,q)
                lead = f'{a}这次能{x}吗，'
                pair('person',lead+f'{a}这次能{y}吗',lead+f'{b}这次能{y}吗',
                     a+p,[a+p,b+p],reverse=reverse)
                for ellipsis in [False,True]:
                    who = '' if ellipsis else a
                    pair('event',lead+f'{who}这回能{y}吗',lead+f'{who}下回能{y}吗',
                         a+p,[a+p,a+'下回'+p],reverse=reverse,ellipsis=ellipsis)

split = 'additional'
lines = (here/'additional.txt').read_text().splitlines()
assert len(lines)==20
for j,line in enumerate(lines):
    topic,first,last,single,multiple = line.split('|')
    assert topic==TOPICS[j//2]
    family = f'additional-{j}'
    pair('additional',single,multiple,last,[first,last])
old = [dict(text=r['text'],old=True) for rs in archive.values() for r in rs]
new = [dict(text=linestr) for line in lines for linestr in line.split('|')[-2:]]
assert not [(a,b) for a,b,_ in near(old+new) if 'old' not in b and 'old' in a]
assert len({norm(r['text']) for r in new})==40
assert len(origins)==160
assert Counter(p['group'] for p in pairs)==dict(condition=6480,scope=640,person=100,event=200,additional=20)
assert len({p['family'] for p in pairs})==150
records = [{**r,'original':origins.get(r['text'])} for r in texts.values()]
payload = json.dumps(dict(rows=records,pairs=pairs),ensure_ascii=False,separators=(',',':')).encode()
Path('out/grid.json.gz').write_bytes(gzip.compress(payload,mtime=0))
print(len(records),len(pairs),hashlib.sha256(payload).hexdigest())
