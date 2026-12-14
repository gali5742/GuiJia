"""Seed 271 deployment diagnostic only. No calibration or model selection."""
import gc
import json
import tempfile
from pathlib import Path
import numpy as np
import onnx
import onnxruntime as ort
from onnxruntime.quantization import QuantType, quantize_dynamic
import torch

from adapt import SEED, NAMES, MODEL, Readout, rows, sha, save
from vectors import TOKENIZER

assert SEED==271
checkpoint=Path('checkpoints/seed-271.pt')
assert sha(checkpoint)==json.loads(Path('out/train-271.json').read_text())['weightLock']
trained=torch.load(checkpoint,map_location='cpu',weights_only=True)
data=rows('fresh')
scores={}

@torch.no_grad()
def measure(key,state,folder):
    task,mode=key.split('/')
    model=Readout(task,mode)
    missing=model.load_state_dict(state,strict=False)
    assert not missing.unexpected_keys
    assert set(missing.missing_keys)==({'bias','scale','shift'} if mode=='partial' else {'bias','scale','shift','proj'})
    graph=onnx.load(MODEL)
    projection=next(p for p in graph.graph.initializer if p.name==NAMES[0])
    projection.CopyFrom(onnx.numpy_helper.from_array(model.matrix().numpy(),name=NAMES[0]))
    float_path=folder/'fp.onnx'
    q_path=folder/'q.onnx'
    onnx.save(graph,float_path)
    del graph,projection
    quantize_dynamic(str(float_path),str(q_path),weight_type=QuantType.QInt8,op_types_to_quantize=['MatMul','Gather'])
    opts=ort.SessionOptions()
    opts.intra_op_num_threads=2
    sess=ort.InferenceSession(str(q_path),opts,providers=['CPUExecutionProvider'])
    predictions=[]
    for row in data:
        if task=='identity' and not row.get('labels'):
            predictions.append(None)
            continue
        tokens=TOKENIZER.encode(row['text'])
        ids=np.array([tokens.ids],np.int64)
        h=sess.run(None,{'input_ids':ids,'attention_mask':np.ones_like(ids),'token_type_ids':np.zeros_like(ids)})[0]
        if task=='count':
            masks=torch.ones(1,1,ids.size)/ids.size
        else:
            masks=torch.tensor([[[float(x<b and y>a) for x,y in tokens.offsets] for a,b in row['spans']]])
            masks/=masks.sum(-1,keepdim=True)
        v=model.classify(torch.from_numpy(h),masks).sigmoid()[0]
        predictions.append(v.item() if task=='count' else v.tolist())
    return {'float':sha(float_path),'quantized':sha(q_path),'scores':predictions}

with tempfile.TemporaryDirectory() as temp:
    for key,state in trained.items():
        scores[key]=measure(key,state,Path(temp))
        gc.collect()
save('quantized',scores)
