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

verified(Path('cache/cache/tokens.bin'),'raw')
verified(source/'alignment.json.gz','alignment')
payload=gzip.decompress((source/'panels.json.gz').read_bytes())
assert hashlib.sha256(payload).hexdigest()==manifest['panels']
panels=json.loads(payload)
alignment=json.loads(gzip.decompress((source/'alignment.json.gz').read_bytes()))
tokens=np.memmap('cache/cache/tokens.bin',mode='r',dtype='<f4',shape=(manifest['tokens'],512))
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

from itertools import product
import os
out=Path('proof')
prior=here.parent/'liuyao-role-joint-v01'/'outputs'
def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()
assert digest(prior/'heads.pt')==json.loads((prior/'calibration.json').read_bytes())['weights']
assert manifest['encoder']==json.loads((prior/'snapshot.json').read_bytes())['encoder']
prior_weights=torch.load(prior/'heads.pt',map_location='cpu',weights_only=True)
arms=[''.join(x) for x in product('LB','-S','-I')]
def emit(name,data):
    raw=json.dumps(data,allow_nan=False,separators=(',',':')).encode()
    (out/name).write_bytes(gzip.compress(raw,mtime=0) if name.endswith('.gz') else raw)

def triplecheck(name):
    rows=panels[name]
    for j in range(0,len(rows),3):
        group=rows[j:j+3]
        assert len({(r['family'],r['direction'],r['kind']) for r in group})==1
        assert [r['label'] for r in group]==['10','01','11']
        assert [r['multi'] for r in group]==[False,False,True]
        for k,r in enumerate(group):
            assert [z[2] for z in lookup[name][j+k][2]]==list(map(int,r['label']))

def paired(z):
    # z[b, question, position] in presentation order. No pair metadata enters inference.
    left,right,both=z.unbind(1)
    kept=torch.stack([left[:,0],right[:,1]],1)
    dropped=torch.stack([right[:,0],left[:,1]],1)
    binding=(F.softplus(dropped.flip(1)-kept).mean()+F.softplus(dropped-kept).mean())/2
    drift=both-kept
    gain=both-dropped
    locality=(F.smooth_l1_loss(both,kept)+F.softplus(drift.flip(1)-gain).mean())/2
    return binding,locality

def fit():
    for name in ['local','broad','validation']:
        triplecheck(name)
    # Match the order of all existing scenarios across the eight arms.
    groups=defaultdict(list)
    for j,r in enumerate(panels['train']):
        groups[r['family']].append(j)
    old=np.array(list(groups.values()))
    assert old.shape==(300,4)
    a,w,(ri,rg,ry,_)=batch('train',range(1200),True)
    target=torch.tensor([r['multi'] for r in panels['train']],dtype=torch.float32)
    extra={}
    for name in ['local','broad']:
        x,u,(index,region,labels,_)=batch(name,range(960),True)
        assert torch.equal(index,torch.arange(960).repeat_interleave(2))
        extra[name]=(x,u,region.reshape(960,2,-1),labels.reshape(960,2))
    # Four (scenario, kind) units per step. Each includes both orders and all three answer sets.
    units=np.arange(960).reshape(40,2,4,3).transpose(0,2,1,3).reshape(160,6)
    for unit in units:
        assert all(len({(panels[p][j]['family'],panels[p][j]['kind']) for j in unit})==1 for p in extra)
    states={}
    records={}
    for seed in seeds:
        rng=np.random.default_rng(seed)
        old_order=np.concatenate([old[rng.permutation(300)].reshape(-1,40) for _ in range(30)])
        more=np.concatenate([units[rng.permutation(160)].reshape(-1,24) for _ in range(23)])[:900]
        orderhash=hashlib.sha256(old_order.tobytes()+more.tobytes()).hexdigest()
        for arm in arms:
            torch.manual_seed(seed)
            model=Readout()
            key=arm+'/'+str(seed)
            opt=torch.optim.Adam(model.parameters(),lr=.001)
            x,u,regions,targets=extra['local' if arm[0]=='L' else 'broad']
            total=torch.zeros(5)
            empty=0
            for i,j in zip(torch.from_numpy(old_order),torch.from_numpy(more),strict=True):
                scores,h=model(a[i],w[i])
                more_scores,mh=model(x[j],u[j])
                count=F.binary_cross_entropy_with_logits(torch.cat((scores,more_scores)),
                    torch.cat((target[i],targets[j].amin(1))))
                mapping=torch.full((1200,),-1,dtype=torch.long)
                mapping[i]=torch.arange(40)
                select=mapping[ri]>=0
                labels=ry[select]
                pred=model.roles(h,mapping[ri[select]],rg[select])
                ce=F.binary_cross_entropy_with_logits(pred,labels,reduction='none')
                # Some archived families have no role annotations. Keep their count supervision.
                if labels.numel()==0:
                    old_loss=scores.new_zeros(())
                    empty+=1
                else:
                    old_loss=torch.stack([ce[labels==v].mean() for v in (0,1) if (labels==v).any()]).mean()
                z=model.role(torch.bmm(regions[j],mh.tanh())).squeeze(-1)
                points=F.binary_cross_entropy_with_logits(z,targets[j])
                bind,local=paired(z.reshape(-1,3,2))
                loss=count+.15*(old_loss+points)+.15*(('S' in arm)*bind+('I' in arm)*local)
                opt.zero_grad(set_to_none=True)
                loss.backward()
                opt.step()
                total+=torch.stack([count,old_loss,points,bind,local]).detach()
            assert torch.isfinite(total).all()
            states[key]=model.state_dict()
            records[key]=dict(order=orderhash,empty=empty,mean=(total/900).tolist())
            print(key,records[key],flush=True)
    torch.save(states,out/'heads.pt')
    return records

@torch.inference_mode()
def score(path,sets):
    states=torch.load(path,map_location='cpu',weights_only=True)
    assert len(states)==24
    for s in seeds:
        states['old/'+str(s)]=prior_weights['TokenRole/'+str(s)]
    models={}
    for k,state in states.items():
        m=Readout()
        m.load_state_dict(state)
        models[k]=m.eval()
    scores={}
    for name in sets:
        n=len(panels[name])
        use=name in ('test','validation')
        if use: triplecheck(name)
        scores[name]={k:[[],[]] for k in models}
        for start in range(0,n,64):
            ids=range(start,min(n,start+64))
            x,w,marks=batch(name,ids,use)
            for k,model in models.items():
                cnt,h=model(x,w)
                assert torch.equal(cnt,model(x,w)[0])
                y,z=scores[name][k]
                y.extend(cnt.sigmoid().tolist())
                if use:
                    idx,reg=marks[:2]
                    values=model.roles(h,idx,reg)
                    assert torch.equal(values,model.roles(h,idx,reg))
                    z.extend(values.reshape(-1,2).tolist())
        print('scored',name,n,flush=True)
    return scores

def calibrate(scores):
    labels=np.array([r['multi'] for name in ['cal','validation'] for r in panels[name]],dtype=bool)
    assert labels.sum()==230
    result={}
    for k in scores['cal']:
        p=np.array(scores['cal'][k][0]+scores['validation'][k][0])
        t=np.sort(p[labels])[23]
        role=np.array(scores['validation'][k][1]).reshape(-1,3,2)
        gold=np.array([[1,0],[0,1],[1,1]])
        def measure(v):
            correct=((role>=v)==gold).all(2)
            return (int(correct[:,:2].all(1).sum()),int(correct.all(1).sum()),-abs(v-.5),v)
        # Each distinct observed score represents one tie-preserving classification.
        best=max(measure(v) for v in np.unique(np.r_[role.flatten(),0.,.5,1.]))
        result[k]=dict(count=t,role=best[3],swap=best[0],six=best[1],
            miss=int((p[labels]<t).sum()),release=int((p[~labels]<t).sum()))
    return result

if __name__=='__main__':
    if sys.argv[1]=='fit':
        records=fit()
        sc=score(out/'heads.pt',['cal','validation'])
        emit('cal.json.gz',sc)
        emit('lock.json',dict(source=os.environ['GITHUB_SHA'],run=os.environ['GITHUB_RUN_ID'],
            snapshot=manifest['raw'],weights=digest(out/'heads.pt'),code=digest(Path(__file__)),
            calibration=digest(out/'cal.json.gz'),records=records,cuts=calibrate(sc)))
    else:
        lock=json.loads((source/'lock.json').read_bytes())
        assert lock['code']==digest(Path(__file__)) and lock['weights']==digest(source/'heads.pt')
        assert lock['calibration']==digest(source/'cal.json.gz') and lock['snapshot']==manifest['raw']
        sc=json.loads(gzip.decompress((source/'cal.json.gz').read_bytes()))
        assert calibrate(sc)==lock['cuts']
        emit('scores.json.gz',score(source/'heads.pt',['test','hist','control','written','legacy','regression']))
