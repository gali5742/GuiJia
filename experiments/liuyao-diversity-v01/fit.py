"""Run paired text substitutions using the previous FP32 projection and optimizer."""
import gzip
import hashlib
import json
import os
from pathlib import Path
import sys

import torch

sys.path.insert(0,str(Path(__file__).resolve().parent.parent/'liuyao-encoder-study-v01'))
from adapt import Readout, SEED, SOURCE, features, predict, rows, train

def save(name,obj):
    path=Path(f'out/{name}-{SEED}.json.gz')
    data=gzip.compress(json.dumps(obj,allow_nan=False).encode())
    path.write_bytes(data)
    return hashlib.sha256(data).hexdigest()

pool=rows('pool')
plans=rows('treatments')
vectors,error=features(pool)
meta={'source':os.environ['GITHUB_SHA'],'seed':SEED,'model':SOURCE['sha'],'parity':{'pool':error},'loss':{}}
torch.manual_seed(SEED)
models={}
state={}
for plan,ids in plans.items():
    inputs=[pool[i] for i in ids]
    cache=[vectors[i] for i in ids]
    size=int(plan.split('-')[0])
    assert len(set(ids))==size and sum(r['multi'] for r in inputs)*2==size
    assert sum('labels' in r for r in inputs)==(1600 if size==1792 else size)
    for mode in ['frozen','rank8']:
        for task in ['count','identity']:
            key=f'{task}/{plan}/{mode}'
            model,meta['loss'][key]=train(inputs,cache,task,mode)
            state[key]={n:p.detach() for n,p in model.named_parameters() if p.requires_grad}
            # Materialize the adapted projection once for single-text inference.
            merged=Readout(task,'frozen')
            merged.head.load_state_dict(model.head.state_dict())
            with torch.no_grad():
                merged.proj.copy_(model.matrix())
                assert torch.equal(merged.proj,model.matrix())
            models[key]=merged.eval()
del cache,vectors
path=Path(f'seed-{SEED}.pt')
torch.save(state,path)
meta['weightLock']=hashlib.sha256(path.read_bytes()).hexdigest()
for split in ('cal','fresh','hist'):
    data=rows(split)
    cache,meta['parity'][split]=features(data)
    assert meta['weightLock']==hashlib.sha256(path.read_bytes()).hexdigest()
    selected={k:v for k,v in models.items() if split!='cal' or k.startswith('count/')}
    meta[split]=save(split,predict(cache,selected))
    del cache
Path(f'out/train-{SEED}.json').write_text(json.dumps(meta))
