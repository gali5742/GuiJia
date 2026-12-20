"""Blind second pass on external Chinese request turns (CrossWOZ, Apache-2.0).
The source text stays in the runner. Persist only IDs, hashes and annotations.
"""
import gzip
import hashlib
import io
import json
import re
import sys
import urllib.request
import zipfile
from collections import Counter
from pathlib import Path

here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent/'liuyao-full-objectives-v01'))
from legacy import norm
revision='df82c9fdff91b9b130f2d6b89110d3870ba6260e'
blobs={"test":"5408e20adcc61347533b5ab1fa9ca4e65f269743","train":"57eb9cbd004a2e59f301f9e1bdc5500ddf2a98ef","val":"6de13a813f308802dab90d851132a17bc5064a73"}
def sha(x):
    return hashlib.sha256(x.encode()).hexdigest()

def read(split):
    url=f'https://raw.githubusercontent.com/thu-coai/CrossWOZ/{revision}/data/crosswoz/{split}.json.zip'
    payload=urllib.request.urlopen(url,timeout=90).read()
    assert hashlib.sha1(b'blob %d\0'%len(payload)+payload).hexdigest()==blobs[split]
    with zipfile.ZipFile(io.BytesIO(payload)) as z:
        return json.loads(z.read(split+'.json'))

def candidates(split):
    data=read(split)
    sample=next(iter(data.values()))
    print('format',list(sample),str(sample.get('sys-usr'))[:45],list(sample['messages' if 'messages' in sample else 'message'][0]))
    for dialog,item in data.items():
        speaker=item['sys-usr']
        if isinstance(speaker,str):
            speaker=re.split('[-_,/ ]',speaker)
        if isinstance(speaker,dict):
            speaker=[speaker['sys'],speaker['usr']]
        assert len(speaker)==2
        writer=sha(str(speaker[1]))
        for j,turn in enumerate(item.get('messages',item.get('message'))):
            if turn['role'].lower() not in ('usr','user'):
                continue
            acts=turn['dialog_act']
            text=turn['content'].strip()
            if not (7<=len(text)<=70) or re.search(r'\d{6}|[\r\n@]',text):
                continue
            slots=set()
            for left,right,key,value in acts:
                if 'Request' not in (left,right):
                    break
                domain=right if left=='Request' else left
                slots.add((domain,key))
            else:
                if slots:
                    yield dict(id=f'{split}/{dialog}/{j}',family=split+'/'+str(dialog),author=writer,
                               text=text,slots=sorted(slots),multi=len(slots)>1)

def select():
    known=json.loads(gzip.decompress((here.parent/'liuyao-role-joint-v01/outputs/panels.json.gz').read_bytes()))
    used={norm(r['text']) for rows in known.values() for r in rows}
    chosen=[]
    held=set()
    for split,n in [('test',40),('val',10),('train',20)]:
        rows=list(candidates(split))
        writers=sorted({r['author'] for r in rows}-held)
        # Reserve writers for later splits, independent of their question labels.
        if split!='train':
            writers=writers[:max(1,len(writers)//2)]
        groups=set(writers)
        pool=sorted([r for r in rows if r['author'] in groups],key=lambda r:sha('draw/'+r['id']))
        balance=Counter()
        users=Counter()
        families=set()
        while pool and min(balance[False],balance[True])<n:
            pick=min(pool,key=lambda r:users[r['author']])
            pool.remove(pick)
            key=norm(pick['text'])
            if key in used or pick['family'] in families or balance[pick['multi']]>=n:
                continue
            chosen.append(pick)
            users[pick['author']]+=1
            balance[pick['multi']]+=1
            families.add(pick['family'])
            used.add(key)
        print('panel',split,len(users),sum(balance.values()))
        held.update(users)
    assert len(chosen)>=60
    return sorted(chosen,key=lambda r:sha('blind/'+r['id']))

if __name__=='__main__':
    rows=select()
    for i,r in enumerate(rows):
        print('BLIND',i,sha(r['text'])[:10],r['text'])
