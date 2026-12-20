"""Freeze all BGE features. Only the two readout layers and optional role head are fitted."""
import gzip
import json
import hashlib
import sys
from pathlib import Path
from collections import defaultdict

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

torch.set_num_threads(1)
torch.use_deterministic_algorithms(True)
here=Path(__file__).resolve().parent
source=here/'outputs'
manifest=json.loads((source/'snapshot.json').read_bytes())

def verified(path,key):
    with path.open('rb') as f:
        assert hashlib.file_digest(f,'sha256').hexdigest()==manifest[key]

verified(Path('cache/tokens.bin'),'raw')
verified(source/'alignment.json.gz','alignment')
payload=gzip.decompress((source/'panels.json.gz').read_bytes())
assert hashlib.sha256(payload).hexdigest()==manifest['panels']
panels=json.loads(payload)
alignment=json.loads(gzip.decompress((source/'alignment.json.gz').read_bytes()))
tokens=np.memmap('cache/tokens.bin',mode='r',dtype='<f4',shape=(manifest['tokens'],512))
lookup=defaultdict(list)
for panel,identity,start,n,marks in alignment:
    assert panels[panel][len(lookup[panel])]['id']==identity
    lookup[panel].append((start,n,marks))
for panel,rows in panels.items():
    assert len(rows)==len(lookup[panel])

def batch(panel,indices,supervised):
    spans=[]
    vectors=[]
    for i,j in enumerate(indices):
        start,n,marks=lookup[panel][j]
        x=tokens[start:start+n]
        # One common factor per sentence, so averaging and projection commute.
        factor=np.sqrt(512)/np.linalg.norm(x.mean(0,dtype=np.float64))
        vectors.append(torch.from_numpy(x*np.float32(factor)))
        if supervised:
            for a,b,y,focus in marks:
                spans.append((i,a,b,y,focus))
    length=torch.tensor([len(x) for x in vectors])
    padded=nn.utils.rnn.pad_sequence(vectors,batch_first=True)
    positions=torch.arange(padded.shape[1])
    weights=(positions[None,:]<length[:,None])/length[:,None]
    if not supervised:
        return padded,weights,None
    i,a,b,y,focus=torch.tensor(spans,dtype=torch.int64).T
    region=((positions[None,:]>=a[:,None])&(positions[None,:]<b[:,None]))/(b-a)[:,None]
    return padded,weights,(i,region,y.float(),focus.bool())

def pool(x,weights):
    return torch.bmm(weights.unsqueeze(1),x).squeeze(1)

class Readout(nn.Module):
    def __init__(self):
        super().__init__()
        self.shared=nn.Linear(512,16)
        self.count=nn.Linear(16,1)
        self.role=nn.Linear(16,1)

    def forward(self,x,weights):
        projected=self.shared(x)
        h=pool(torch.tanh(projected),weights)
        return self.count(h).flatten(),projected

    def roles(self,projected,idx,region):
        return self.role(pool(projected[idx].tanh(),region)).flatten()

seeds=[103,271,811]
configs=['Token','TokenRole','Rotated','Paired']

def pair_index(train,ri):
    starts=defaultdict(list)
    for n,row in enumerate(ri.tolist()):
        starts[row].append(n)
    pairs=[]
    for i in range(0,len(train),2):
        assert train[i]['family']==train[i+1]['family']
        if len(starts[i])==len(starts[i+1])==2:
            pairs.append(starts[i]+starts[i+1])
    assert len(pairs)==225
    return torch.tensor(pairs)

def batch_pairs(ri,pairs,selected,arm):
    # Role rows are in original order, with each family's pairs contiguous.
    take=pairs[selected[pairs[:,0]]]
    if len(take)<2:
        return None
    assert selected[take].all()
    if len(take)>2:
        shift=2
    else:
        shift=1
    families=ri[take[:,0]]//4
    # For three pairs a rotation is possible only if all families differ.
    if torch.any(families==families.roll(shift)):
        return None
    if arm=='Rotated':
        take=torch.cat((take[:,:2],take[:,2:].roll(shift,0)),dim=1)
    local=selected.long().cumsum(0)-1
    return local[take]

def role_loss(logits,labels):
    raw=F.binary_cross_entropy_with_logits(logits,labels,reduction='none')
    return (raw[labels==1].mean()+raw[labels==0].mean())/2

def save(name,value):
    Path('out',name+'.json.gz').write_bytes(gzip.compress(json.dumps(value,allow_nan=False).encode(),mtime=0))

def fit(states,losses,counts):
    panel='train'
    train=panels[panel]
    families=defaultdict(list)
    for j,r in enumerate(train):
        families[r['family']].append(j)
    groups=np.array(list(families.values()))
    assert groups.shape==(300,4)
    x,w,marks=batch(panel,range(len(train)),True)
    ri,region,role_y,_=marks
    target=torch.tensor([r['multi'] for r in train],dtype=torch.float32)
    pairs=pair_index(train,ri)
    for seed in seeds:
        rng=np.random.default_rng(seed)
        orders=[torch.from_numpy(groups[rng.permutation(len(groups))].reshape(-1,40)) for _ in range(30)]
        for arm in configs:
            torch.manual_seed(seed)
            model=Readout()
            optimizer=torch.optim.Adam(model.parameters(),lr=.001)
            key=f'{arm}/{seed}'
            counts[key]=0
            for order in orders:
                for idx in order:
                    scores,h=model(x[idx],w[idx])
                    loss=F.binary_cross_entropy_with_logits(scores,target[idx])
                    if arm!='Token':
                        mapping=torch.full((len(train),),-1,dtype=torch.long)
                        mapping[idx]=torch.arange(len(idx))
                        selected=mapping[ri]>=0
                        y=role_y[selected]
                        if y.numel() and y.min()!=y.max():
                            pred=model.roles(h,mapping[ri[selected]],region[selected])
                            loss=loss+.3*role_loss(pred,y)
                            if arm in ('Rotated','Paired'):
                                take=batch_pairs(ri,pairs,selected,arm)
                                if take is not None:
                                    terms=F.binary_cross_entropy_with_logits(pred,y,reduction='none')
                                    loss=loss+.15*terms[take].amax(1).mean()
                                    counts[key]+=len(take)
                    optimizer.zero_grad()
                    loss.backward()
                    optimizer.step()
            states[key]=model.state_dict()
            with torch.no_grad():
                scores,_=model(x,w)
                losses[key]=F.binary_cross_entropy_with_logits(scores,target).item()
            print(key,losses[key],flush=True)

if sys.argv[1]=='fit':
    states,losses,counts={},{},{}
    fit(states,losses,counts)
    for seed in seeds:
        assert counts[f'Paired/{seed}']==counts[f'Rotated/{seed}']>0
    torch.save(states,'out/heads.pt')
    Path('out/fit.json').write_text(json.dumps(dict(seeds=seeds,losses=losses,pairCounts=counts,torch=torch.__version__,
        weights=hashlib.sha256(Path('out/heads.pt').read_bytes()).hexdigest(),raw=manifest['raw'])))
    todo=['cal']
else:
    assert sys.argv[1]=='assess'
    fit=json.loads((source/'fit.json').read_bytes())
    assert fit['raw']==manifest['raw'] and fit['torch']==torch.__version__
    assert fit['weights']==hashlib.sha256((source/'heads.pt').read_bytes()).hexdigest()
    states=torch.load(source/'heads.pt',map_location='cpu',weights_only=True)
    todo=['test','control','written','mirror','hist','phrasing']

with torch.no_grad():
    models={}
    for key,state in states.items():
        net=Readout()
        net.load_state_dict(state)
        models[key]=net.eval()
    for panel in todo:
        rows=panels[panel]
        pred={k:[] for k in models}
        for start in range(0,len(rows),64):
            idx=range(start,min(start+64,len(rows)))
            x,w,_=batch(panel,idx,False)
            for k,output in pred.items():
                s=models[k](x,w)[0]
                assert torch.equal(s,models[k](x,w)[0])
                output.extend(s.sigmoid().tolist())
        save(panel+'-scores',dict(scores=pred,ids=[r['id'] for r in rows]))
        if panel in ('cal','test','mirror','written','hist'):
            indices=range(5310,5950) if panel=='hist' else range(len(rows))
            x,w,info=batch(panel,indices,True)
            i,region,labels,focus=info
            outputs={}
            for key,model in models.items():
                if key.startswith('Token/'):
                    continue
                logits=model.roles(model.shared(x),i,region)
                outputs[key]=logits.sigmoid().tolist()
            save(panel+'-roles',dict(ids=[rows[j]['id'] for j in indices],index=i.tolist(),
                labels=labels.tolist(),focus=focus.tolist(),scores=outputs))
