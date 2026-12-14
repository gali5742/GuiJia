"""Readout and data-size probes on revealed development cases only."""
import json
import os
from collections import defaultdict
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.nn.functional import normalize, binary_cross_entropy_with_logits
from vectors import session, encode, rows

torch.set_num_threads(2)
encoder = session()
train = [r for r in rows('train') if r.get('labels')]
dev = rows('dev')
labels = torch.tensor([r['labels'] for r in train+dev],dtype=torch.float32)
n = len(train)
vectors = defaultdict(list)
for row in train+dev:
    final, mid, _, spans = encode(encoder,row)
    ends = np.array([np.flatnonzero(m)[-1] for m in spans])
    chunks = np.stack([final[idx[0]:idx[-1]+1].mean(0) for idx in
                       (np.flatnonzero(group.sum(0)) for group in spans.reshape(2,2,-1))])
    ranges = spans@final
    pools = {'end':final[ends], 'mean':ranges,'context':ranges,'separate':ranges,
             'clause':chunks,'middle':spans@mid}
    for name,mat in pools.items():
        z = normalize(torch.from_numpy(mat)).view(2,-1)
        diff = (z[0]-z[1]).abs()
        if name=='context':
            diff = torch.cat((diff,normalize(torch.from_numpy(final.mean(0)),dim=0)))
        if name=='separate':
            diff = torch.cat((diff,10*z[0]*z[1]))
        vectors[name].append(diff)
vectors = {k:torch.stack(v) for k,v in vectors.items()}

def sharing(row):
    a,b,c,d=row['spans']
    if a==c or b==d:
        return 'shared'
    text=row['text']
    if text[slice(*a)]==text[slice(*c)]:
        return 'repeated'
    return 'differentMentions'

def summarize(pred):
    truth=labels[n:].bool()
    scores={}
    for name,idx in [('all',range(len(dev))),('prior90',range(90)),('eventDev20',range(90,110))]+[
            (k,[i for i,r in enumerate(dev) if k in (r['rel'],sharing(r))])
            for k in ('repeat','out','ref','event','shared','repeated','differentMentions')]:
        ok = pred[idx] == truth[idx]
        scores[name]=[len(idx),*ok.sum(0).tolist(),int((pred[idx,:3].all(1)==truth[idx,-1]).sum())]
    return scores

def probe(x, method, ids, seed):
    torch.manual_seed(seed)
    y = labels[ids]
    if method=='distance':
        decisions=[]
        for j in range(4):
            positive = y[:,j].bool()
            if positive.all():
                decisions.append(torch.ones(len(dev),dtype=torch.bool))
                continue
            yes=x[ids][positive].mean(0)
            no=x[ids][~positive].mean(0)
            decisions.append((x[n:]-yes).square().sum(1)<(x[n:]-no).square().sum(1))
        return summarize(torch.stack(decisions,1))
    # Other than the joint run, readouts have independent weights for each target.
    z = ((x-x[ids].mean(0))/x[ids].std(0).clamp_min(.001)).clamp(-6,6)
    width = x.shape[1]
    def head(d):
        return nn.Sequential(nn.Linear(width,48),nn.GELU(),nn.Linear(48,d))
    if method=='joint':
        model = head(4)
    elif method=='linear':
        model = nn.Linear(width,4)
    else:
        model = nn.ModuleList([head(1) for _ in range(4)])
    def predict(v):
        return torch.cat([h(v) for h in model],1) if method=='nonlinear' else model(v)
    optim = torch.optim.AdamW(model.parameters(),lr=.002)
    positive = (len(y)-y.sum(0)).clamp_min(1)/y.sum(0).clamp_min(1)
    for step in range(20):
        optim.zero_grad()
        loss = binary_cross_entropy_with_logits(predict(z[ids]),y,pos_weight=positive)
        loss.backward()
        optim.step()
    with torch.no_grad():
        pred=predict(z[n:])>=0
        pred[:,y.sum(0)==len(y)] = True
        return summarize(pred)

def order(draw):
    groups=defaultdict(list)
    for i,r in enumerate(train[88:],88):
        groups[r['family']].append(i)
    sequence=list(range(88))
    rng=np.random.default_rng(draw)
    for source in ['prose-train','controlled']:
        families=[g for g in groups.values() if train[g[0]]['panel']==source]
        rng.shuffle(families)
        for group in families:
            sequence.extend(group)
    assert len(set(sequence))==1600
    return sequence

report={'source':os.environ['GITHUB_SHA'],'matrix':{},'curve':{},'samples':{}}
for name,x in vectors.items():
    for method in ('distance','linear','nonlinear','joint'):
        seeds=[103] if method=='distance' else [103,271,811]
        report['matrix'][name+'/'+method]=[probe(x,method,list(range(n)),seed) for seed in seeds]
for draw in [41,67]:
    sequence=order(draw)
    for size in (88,160,208,400,796,1600):
        ids=sequence[:size]
        key=str(draw)+'/'+str(size)
        report['samples'][key]={'families':len(set(train[i]['family'] for i in ids)),
            'positive':labels[ids].sum(0).tolist(),
            'trainingIndices':ids}
        report['curve'][key]=[probe(vectors['separate'],'joint',ids,seed) for seed in [103,271,811]]
Path('out/probes.json').write_text(json.dumps(report))
print('Probes complete',len(report['matrix']),len(report['curve']))
