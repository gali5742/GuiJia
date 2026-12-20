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
configs={'Token':False,'TokenRole':True}
def role_loss(logits,labels):
    raw=F.binary_cross_entropy_with_logits(logits,labels,reduction='none')
    return (raw[labels==1].mean()+raw[labels==0].mean())/2

def probe_features(x,info):
    i,region,_,_=info
    return {'span':F.normalize(pool(x[i],region))*np.sqrt(512)}

def save(name,value):
    Path('out',name+'.json.gz').write_bytes(gzip.compress(json.dumps(value,allow_nan=False).encode(),mtime=0))

def train_group(panel,prefix,states,losses):
    train=panels[panel]
    families=defaultdict(list)
    for j,r in enumerate(train):
        families[r['family']].append(j)
    groups=np.array(list(families.values()))
    assert groups.shape==(300,4)
    x,w,marks=batch(panel,range(len(train)),True)
    ri,region,role_y,_=marks
    target=torch.tensor([r['multi'] for r in train],dtype=torch.float32)
    features=probe_features(x,marks)
    for seed in seeds:
        rng=np.random.default_rng(seed)
        orders=[torch.from_numpy(groups[rng.permutation(len(groups))].reshape(-1,40)) for _ in range(30)]
        for arm,aux in configs.items():
            torch.manual_seed(seed)
            model=Readout()
            optimizer=torch.optim.Adam(model.parameters(),lr=.001)
            key=f'{prefix}{arm}/{seed}'
            for order in orders:
                for idx in order:
                    scores,h=model(x[idx],w[idx])
                    loss=F.binary_cross_entropy_with_logits(scores,target[idx])
                    if aux:
                        mapping=torch.full((len(train),),-1,dtype=torch.long)
                        mapping[idx]=torch.arange(len(idx))
                        selected=mapping[ri]>=0
                        y=role_y[selected]
                        if y.numel() and y.min()!=y.max():
                            pred=model.roles(h,mapping[ri[selected]],region[selected])
                            loss=loss+.3*role_loss(pred,y)
                    optimizer.zero_grad()
                    loss.backward()
                    optimizer.step()
            states[key]=model.state_dict()
            with torch.no_grad():
                scores,_=model(x,w)
                losses[key]=F.binary_cross_entropy_with_logits(scores,target).item()
            print(key,losses[key],flush=True)
        for name,values in features.items():
            torch.manual_seed(seed)
            probe=nn.Linear(512,1)
            optimizer=torch.optim.Adam(probe.parameters(),lr=.001)
            for order in orders:
                for idx in order:
                    use=torch.isin(ri,idx)
                    labels=role_y[use]
                    if not labels.numel() or labels.min()==labels.max():
                        continue
                    optimizer.zero_grad()
                    loss=role_loss(probe(values[use]).flatten(),labels)
                    loss.backward()
                    optimizer.step()
            states[f'{prefix}{name}/{seed}']=probe.state_dict()

def method(key):
    return key.split('/')[0].split('-')[1]

if sys.argv[1]=='fit':
    states={}
    losses={}
    train_group('fixed','Fixed-',states,losses)
    train_group('train','Balanced-',states,losses)
    torch.save(states,'out/heads.pt')
    Path('out/fit.json').write_text(json.dumps(dict(seeds=seeds,losses=losses,torch=torch.__version__,
        weights=hashlib.sha256(Path('out/heads.pt').read_bytes()).hexdigest(),raw=manifest['raw'])))
    todo=['cal','originalCal']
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
        net=Readout() if method(key) in configs else nn.Linear(512,1)
        net.load_state_dict(state)
        models[key]=net.eval()
    for panel in todo:
        rows=panels[panel]
        pred={k:[] for k in models if method(k) in configs}
        for start in range(0,len(rows),64):
            idx=range(start,min(start+64,len(rows)))
            x,w,_=batch(panel,idx,False)
            for k,output in pred.items():
                s=models[k](x,w)[0]
                assert torch.equal(s,models[k](x,w)[0])
                output.extend(s.sigmoid().tolist())
        save(panel+'-scores',dict(scores=pred,ids=[r['id'] for r in rows]))
        if panel in ('cal','originalCal','test','mirror'):
            x,w,info=batch(panel,range(len(rows)),True)
            i,region,labels,focus=info
            feature=probe_features(x,info)
            outputs={}
            for key,model in models.items():
                arm=method(key)
                if arm in feature:
                    logits=model(feature[arm]).flatten()
                elif configs[arm]:
                    logits=model.roles(model.shared(x),i,region)
                else:
                    continue
                outputs[key]=logits.sigmoid().tolist()
            save(panel+'-roles',dict(index=i.tolist(),labels=labels.tolist(),focus=focus.tolist(),scores=outputs))
