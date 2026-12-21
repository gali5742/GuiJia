"""Read only sealed weights. Never save the text or features of external turns."""
import hashlib, gzip, json, os
from pathlib import Path
import numpy as np
import torch
import torch.nn.functional as F

here=Path(__file__).resolve().parent
old=here.parent/'liuyao-role-joint-v01'/'outputs'
root=here/'outputs'
def read(path):
    b=path.read_bytes()
    return json.loads(gzip.decompress(b) if path.suffix=='.gz' else b)
def check(path,digest):
    with path.open('rb') as f:
        assert hashlib.file_digest(f,'sha256').hexdigest()==digest, path

snap=read(root/'snapshot.json')
cfg=read(root/'inputs.json')
cal=read(old/'calibration.json')
check(old/'heads.pt',cal['weights'])
check(root/'alignment.json.gz',snap['alignment'])
check(root/'candidates.json.gz',cfg['candidates'])
check(Path('cache/cache/tokens.bin'),snap['raw'])
check(Path('cache/out/whole.bin.gz'),snap['sha256'])
assert snap['raw']==cfg['raw']
assert snap['encoder']==read(old/'snapshot.json')['encoder']
assert read(root/'material.json')==read(Path('out/material.json'))
payload=gzip.decompress(Path('out/panels.json.gz').read_bytes())
assert hashlib.sha256(payload).hexdigest()==snap['panels']
rows=json.loads(payload)['test']
align=read(root/'alignment.json.gz')
cand=read(root/'candidates.json.gz')
assert [r['id'] for r in rows]==[a[1] for a in align]==[c['id'] for c in cand]
torch.set_num_threads(1)
torch.use_deterministic_algorithms(True)
states=torch.load(old/'heads.pt',weights_only=True,map_location='cpu')
raw=np.memmap('cache/cache/tokens.bin',mode='r',dtype='<f4',shape=(snap['tokens'],512))

def predict(state):
    for i in range(0,len(rows),64):
        xs=[]
        for _,_,offset,n,_ in align[i:i+64]:
            x=raw[offset:offset+n]
            factor=np.sqrt(512)/np.linalg.norm(x.mean(0,dtype=np.float64))
            xs.append(torch.from_numpy(x*np.float32(factor)))
        padded=torch.nn.utils.rnn.pad_sequence(xs,batch_first=True)
        lens=torch.tensor([len(x) for x in xs])
        mask=(torch.arange(padded.shape[1])[None,:]<lens[:,None])/lens[:,None]
        def layer(x,name):
            return F.linear(x,state[name+'.weight'],state[name+'.bias'])
        h=layer(padded,'shared').tanh()
        count=layer(torch.bmm(mask[:,None,:],h).squeeze(1),'count').flatten().sigmoid()
        token=layer(h,'role').squeeze(-1).sigmoid()
        for j,n in enumerate(lens.tolist()):
            spans=align[i+j][-1]
            role=[layer(h[j,a:b].mean(0),'role').sigmoid().item() for a,b,*_ in spans]
            yield count[j].item(),token[j,1:n-1].tolist(),role

def second(scores):
    return sorted(scores,reverse=True)[1] if len(scores)>1 else 0.
def distinct(seq,gap):
    keep=[]
    for x in seq:
        if all(abs(x-y)>gap for y in keep):
            keep.append(x)
    return keep

# The first two retained endpoints follow binding rank, not the answer label.
# For the all/links alternatives score each unique result once, then take second max.
def describe(a,c):
    marks=[(lo-1,hi-1) for lo,hi,*_ in a[-1]]
    top=c['results']
    ranked=distinct([e[1] for e in c['all']],0)
    links=distinct([item['edge'][1] for item in c['links']],0)
    near=distinct(links,1)
    assert set(links)<=set(ranked)<=set(top)
    assert all(0<=j<a[3]-2 for j in top)
    info=dict(top2=top[:2],rank2=ranked[:2],links=links,near=near,top4=top)
    audit={}
    if len(marks)==2:
        def hit(x):
            return next((i for i,(l,r) in enumerate(marks) if l<=x<r),-1)
        for k,ids in info.items():
            hits=[hit(x) for x in ids]
            audit[k]=[len(set(hits)-{-1}),len(hits)-len(set(hits)),hits.count(-1)]
        info['start']=[l for l,r in marks]
        info['end']=[r-1 for l,r in marks]
    return info,audit

for r,a,c in zip(rows,align,cand):
    r['ids'],r['audit']=describe(a,c)
    r['scores']={}
for seed in cal['seeds']:
    key=f'TokenRole/{seed}'
    pred=list(predict(states[key]))
    assert pred==list(predict(states[key]))
    for r,a,(count,token,role) in zip(rows,align,pred,strict=True):
        s={'count':count}
        for k,ii in r['ids'].items():
            s[k]=second([token[j] for j in ii])
        if 'start' in s:
            s['span']=min(role)
            for k in ['rank2','links','near','top4']:
                # Oracle restoration of all gold spans actually reached. Missing ones stay absent.
                s['covered_'+k]=second([role[j] for j,(l,h,*_) in enumerate(a[-1])
                    if any(l<=x+1<h for x in r['ids'][k])])
            r.setdefault('rolesBySeed',{})[seed]=role
        r['scores'][seed]=s
Path('out/intermediate.json').write_text(json.dumps(rows,ensure_ascii=False))
print('Frozen replay repeated exactly',len(rows),cal['seeds'])
