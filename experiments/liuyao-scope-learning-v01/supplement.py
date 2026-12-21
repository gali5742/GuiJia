"""Secondary single-clause interventions on the previously revealed scope panel."""
from model import (source,here,torch,Readout,batch,panels,lookup,prior_weights,emit,json,gzip,np,defaultdict)
root=here.parent/'liuyao-scope-v01'/'outputs'
def read(name):
    return json.loads(gzip.decompress((root/name).read_bytes()))
old=read('panels.json.gz')['test']
alignment=read('alignment.json.gz')
lock=json.loads((source/'lock.json').read_bytes())
states=torch.load(source/'heads.pt',map_location='cpu',weights_only=True)
for s in (103,271,811):
    states['old/'+str(s)]=prior_weights['TokenRole/'+str(s)]
which=[]
blocks=defaultdict(dict)
original=panels['regression']
for i,r in enumerate(original):
    if r['kind'] not in ('exclude','omit','seen'):continue
    v=old[i+640]
    _,identity,_,length,marks=alignment[i+640]
    off,n,_=lookup['regression'][i]
    assert v['text']==r['text'] and identity==v['id'] and length==n and len(marks)==2
    assert all(v[k]==r[k] for k in ('family','kind','label','order'))
    lookup['regression'][i]=(off,n,marks)
    blocks[r['kind'],r['family'],r['order']][r['label']]=len(which)
    which.append(i)
assert len(blocks)==240 and len(which)==1200
records={}
stats={}
with torch.inference_mode():
    for k,state in states.items():
        m=Readout()
        m.load_state_dict(state)
        m.eval()
        scores=[]
        for i in range(0,len(which),64):
            x,w,(idx,region,_,_)=batch('regression',which[i:i+64],True)
            scores.extend(m.roles(m.shared(x),idx,region).reshape(-1,2).tolist())
        records[k]=scores
        cut=lock['cuts'][k]['role']
        data=defaultdict(list)
        for (kind,family,order),g in blocks.items():
            for before,after,f in [('10','1+',1),('01','+1',0)]:
                a,b=g[before],g[after]
                texts=[original[which[j]]['text'].split('，') for j in [a,b]]
                assert texts[0][1-f]==texts[1][1-f] and texts[0][f]!=texts[1][f]
                u,v=scores[a],scores[b]
                change=v[f]-u[f]
                drift=v[1-f]-u[1-f]
                p,q=1/(1+np.exp(-np.array([u,v])))
                ok=(p[f]<cut and p[1-f]>=cut and q.min()>=cut)
                data[kind].append([abs(p[1-f]-q[1-f]),(p[1-f]>=cut)!=(q[1-f]>=cut),
                                   change>drift,change>0,ok])
        stats[k]={name:np.mean(rows,axis=0).tolist() for name,rows in data.items()}
emit('local.json.gz',dict(indices=which,logits=records))
emit('local-summary.json',dict(columns=['drift','flip','relative','up','exact'],results=stats))
