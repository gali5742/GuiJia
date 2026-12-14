"""Partial unfreezing and rank-8 adaptation of an identical BGE projection."""
import gzip
import hashlib
import json
import math
import os
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
import torch
from onnx import numpy_helper
from torch import nn
from torch.nn import functional as F

from vectors import MODEL, SOURCE, encode, rows

SEED = int(os.environ['SEED'])
torch.set_num_threads(2)
torch.use_deterministic_algorithms(True)
NAMES = ['onnx::MatMul_592','encoder.layer.3.output.dense.bias',
         'encoder.layer.3.output.LayerNorm.weight','encoder.layer.3.output.LayerNorm.bias']
WIDTH = 512

def prepare():
    graph = onnx.load(MODEL)
    weights = {p.name:torch.tensor(numpy_helper.to_array(p).copy()) for p in graph.graph.initializer if p.name in NAMES}
    target = next(node for node in graph.graph.node if node.name=='/encoder/layer.3/output/dense/MatMul')
    assert target.input[1] == NAMES[0]
    residual = '/encoder/layer.3/attention/output/LayerNorm/Add_1_output_0'
    for name,dim in [(target.input[0],2048),(residual,512)]:
        graph.graph.output.append(onnx.helper.make_tensor_value_info(name,onnx.TensorProto.FLOAT,[1,None,dim]))
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_BASIC
    encoder = ort.InferenceSession(graph.SerializeToString(),options,providers=['CPUExecutionProvider'])
    return encoder,[weights[k] for k in NAMES]

encoder,weights = prepare()
modes = ['frozen','partial','rank8']
tasks = ['count','identity']

class Readout(nn.Module):
    def __init__(self, task, mode):
        super().__init__()
        self.task = task
        self.mode = mode
        self.proj = nn.Parameter(weights[0].clone(),requires_grad=mode=='partial')
        self.register_buffer('bias',weights[1])
        self.register_buffer('scale',weights[2])
        self.register_buffer('shift',weights[3])
        if task == 'count':
            self.head = nn.Linear(WIDTH,1)
        else:
            self.head = nn.Sequential(nn.Linear(2048,48),nn.GELU(),nn.Linear(48,4))
        if mode=='rank8':
            self.left = nn.Parameter(torch.randn(2048,8)/math.sqrt(2048))
            self.right = nn.Parameter(torch.zeros(8,512))

    def matrix(self):
        if self.mode=='rank8':
            return self.proj + 2*(self.left@self.right)
        return self.proj

    def hidden(self,activation,residual):
        return F.layer_norm(activation@self.matrix()+self.bias+residual,
                            (WIDTH,),self.scale,self.shift,1e-12)

    def classify(self,h,mask):
        if self.task=='count':
            features=F.normalize(mask@h,dim=-1).squeeze(1)
        else:
            x=F.normalize(mask@h,dim=-1).reshape(len(h),2,-1)
            features=torch.cat([(x[:,0]-x[:,1]).abs(),10*x[:,0]*x[:,1]],1)
        return self.head(features*10)

    def forward(self,a,r,m):
        return self.classify(self.hidden(a,r),m)

def features(data):
    cache=[]
    max_error=0
    check=Readout('count','frozen')
    for row in data:
        h,a,r,spans=encode(encoder,row)
        a,r,h=map(torch.from_numpy,(a,r,h))
        error=(h-check.hidden(a,r)).abs().max().item()
        max_error=max(error,max_error)
        assert error<.001, error
        masks={'count':torch.ones(1,len(h))/len(h)}
        if 'labels' in row:
            masks['identity']=torch.from_numpy(spans)
        cache.append((a,r,masks))
    return cache,max_error

def batch(entries,task):
    a,r,m = zip(*entries)
    pad = nn.utils.rnn.pad_sequence
    return pad(a,batch_first=True),pad(r,batch_first=True),pad(
        [v[task].T for v in m],batch_first=True).transpose(1,2)

def train(data,cache,task,mode):
    torch.manual_seed(SEED)
    model = Readout(task,mode)
    opt = [{'params':model.head.parameters(),'lr':.003}]
    if mode=='partial':
        opt.append({'params':[model.proj],'lr':.00003})
    if mode=='rank8':
        opt.append({'params':[model.left,model.right],'lr':.0008})
    optimizer = torch.optim.AdamW(opt,weight_decay=.01)
    ids = [i for i,row in enumerate(data) if task=='count' or 'labels' in row]
    targets = torch.tensor([[int(row['multi'])] if task=='count' else row.get('labels',[0]*4)
                            for row in data],dtype=torch.float32)
    positive=targets[ids].sum(0)
    pos_weight=(len(ids)-positive)/positive
    losses=[]
    rng=np.random.default_rng(SEED)
    for epoch in range(4):
        order=rng.permutation(ids)
        total=0
        for i in range(0,len(order),32):
            idx=order[i:i+32]
            optimizer.zero_grad()
            logits=model(*batch([cache[j] for j in idx],task))
            loss=F.binary_cross_entropy_with_logits(logits,targets[idx],pos_weight=pos_weight)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(),1.)
            optimizer.step()
            total+=float(loss.detach())*len(idx)
        losses.append(total/len(ids))
    assert all(math.isfinite(x) for x in losses)
    print(task,mode,losses,flush=True)
    model.eval()
    return model,losses

@torch.no_grad()
def predict(cache,models):
    scores={}
    for key,model in models.items():
        # Maintain the original single-text inference boundary.
        output=[]
        for a,r,masks in cache:
            if model.task not in masks:
                output.append(None)
                continue
            p=model(a[None],r[None],masks[model.task][None]).sigmoid()[0]
            assert torch.isfinite(p).all()
            output.append(p.item() if model.task=='count' else p.tolist())
        scores[key]=output
    return scores

def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()

def save(name,value):
    path=Path('out/'+name+'-'+str(SEED)+'.json.gz')
    path.write_bytes(gzip.compress(json.dumps(value,allow_nan=False).encode()))
    return sha(path)

if __name__=='__main__':
    summary={'source':os.environ['GITHUB_SHA'],'model':SOURCE['sha'],'loss':{},'parity':{},'seed':SEED}
    train_rows=rows('train')
    samples,summary['parity']['train']=features(train_rows)
    models={}
    for task in tasks:
        for mode in modes:
            key=task+'/'+mode
            models[key],summary['loss'][key]=train(train_rows,samples,task,mode)
    del samples
    # Archive the trained projection or adapter and head, excluding constant weights.
    checkpoint=Path('checkpoints')/('seed-'+str(SEED)+'.pt')
    checkpoint.parent.mkdir(exist_ok=True)
    torch.save({k:{name:p.detach() for name,p in model.named_parameters() if p.requires_grad}
                for k,model in models.items()},checkpoint)
    summary['weightLock']=sha(checkpoint)
    for split in ('cal','fresh','hist'):
        data=rows(split)
        samples,summary['parity'][split]=features(data)
        assert summary['weightLock']==sha(checkpoint)
        summary[split]=save(split,predict(samples,models))
        del samples
    Path('out/train-'+str(SEED)+'.json').write_text(json.dumps(summary))
