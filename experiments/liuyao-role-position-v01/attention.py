"""Locate the first differing attention output and replay each cut on one host."""
import sys
import json
import gzip
import hashlib
import os
from pathlib import Path
import numpy as np
import onnx
import onnxruntime as ort
from tokenizers import Tokenizer
sys.path.insert(0,str(Path(__file__).resolve().parent.parent/'liuyao-encoder-study-v01'))
from assets import HERE, fetch

old = json.loads((HERE.parent/'liuyao-equivalence-v01/outputs/ubuntu-24.04.json').read_text())
head = json.loads(gzip.decompress((HERE.parent/'liuyao-contrast-training-v01/outputs/weights.json.gz').read_bytes()))['count']
tokenizer = Tokenizer.from_file(str(fetch('tokenizer.json')))
model = str(fetch('onnx/model_quantized.onnx'))
def sha(value):
    return hashlib.sha256(value).hexdigest()


def session(graph, export=False):
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 1
    opts.graph_optimization_level = (ort.GraphOptimizationLevel.ORT_ENABLE_EXTENDED if export
                                     else ort.GraphOptimizationLevel.ORT_DISABLE_ALL)
    if export:
        opts.optimized_model_filepath = 'frozen.onnx'
    return ort.InferenceSession(graph,opts,providers=['CPUExecutionProvider'])

def inputs(row):
    ids = np.array([tokenizer.encode(row['text']).ids],np.int64)
    assert sha(ids.tobytes()) == row['levels']['basic']['ids']
    return {'input_ids':ids,'attention_mask':np.ones_like(ids),'token_type_ids':np.zeros_like(ids)}

def score(h):
    mean = h[0].astype(np.float64).mean(0).astype(np.float32)
    v = (mean/np.linalg.norm(mean.astype(np.float64))).astype(np.float32)
    a,b = np.array(head['weights'])@v+head['bias']
    return {'hash':sha(h.tobytes()),'p':float(1/(1+np.exp(a-b)))}


rows=old['rows']
mode,slot=sys.argv[1:]
cpu=next(s.split(':',1)[1].strip() for s in Path('/proc/cpuinfo').read_text().splitlines()
         if s.startswith('model name'))
native=session(model,True)
reference=[native.run(None,inputs(r))[0] for r in rows]
g=onnx.load('frozen.onnx')
graph_hash=sha(g.SerializeToString())
end=g.graph.output[0].name
prefix='/encoder/layer.0/'
def node(name):
    return next(n for n in g.graph.node if n.name==prefix+name)
proj=node('attention/output/dense/MatMul_quant')
parents={v:n for n in g.graph.node for v in n.output}
softmax=next(n for n in g.graph.node if n.name.startswith(prefix) and n.op_type=='Softmax')
weighted=next(n for n in g.graph.node if softmax.output[0] in n.input and 'MatMul' in n.op_type)
path=[]
n=parents[softmax.input[0]]
while 'MatMul' not in n.op_type:
    path.append(n)
    assert n.op_type in ('Add','Div','Mul','Cast','Sub'),n.name
    n=parents[n.input[0]]
taps={k:node('attention/self/'+k+'/MatMul_quant').output[0] for k in ('query','key','value')}
taps['dot']=n.output[0]
for j,op in enumerate(reversed(path)):
    taps[f'{j}-{op.op_type}']=op.output[0]
taps.update(softmax=softmax.output[0],weighted=weighted.output[0],context=proj.input[0])
def tensor(key):
    shape=[1,None,512] if key in ('query','key','value','context') else [1,None,None,None]
    return onnx.helper.make_tensor_value_info(taps[key],onnx.TensorProto.FLOAT,shape)

g.graph.output.extend(tensor(k) for k in taps)
trace=session(g.SerializeToString())
values={}
for i,r in enumerate(rows):
    h,*states=trace.run([end,*taps.values()],inputs(r))
    assert np.array_equal(h,reference[i])
    for k,v in zip(taps,states,strict=True):
        values[f'{i}-{k}']=v
summary=dict(cpu=cpu,graph=graph_hash,ort=ort.__version__,slot=slot,source=os.environ['GITHUB_SHA'],
             tokens=[sha(inputs(r)['input_ids'].tobytes()) for r in rows],
             scores=[score(h)['p'] for h in reference])
summary['operators']={k:parents[v].op_type for k,v in taps.items()}
state=Path('out')/('attention-'+summary['source'][:8]+'-'+slot+'.npz')
np.savez_compressed(state,meta=json.dumps(summary),**values)
if mode=='capture':
    sys.exit()

base=Path(__file__).resolve().parent/'outputs'
sources={}
for file in sorted([*base.glob('attention-*.npz'),*Path('out').glob('attention-*.npz')]):
    with np.load(file) as data:
        meta=json.loads(str(data['meta']))
        for key in ('graph','tokens','ort','operators'):
            assert meta[key]==summary[key]
        sources[file.name]=(meta,{k:data[k] for k in values})

def gap(a,b):
    return float(np.abs(a.astype(float)-b.astype(float)).max())

report=dict(local=summary,taps=taps,hosts={})
reference_name=next(iter(sources))
ref=sources[reference_name][1]
report['anchor']=reference_name
seen={}
for name,(meta,cache) in sources.items():
    rows_out=[]
    for i,r in enumerate(rows):
        gaps={k:gap(cache[f'{i}-{k}'],ref[f'{i}-{k}']) for k in taps}
        rows_out.append(dict(id=r['id'],gaps=gaps,first=next((k for k,v in gaps.items() if v),None)))
    report['hosts'][name]=dict(cpu=meta['cpu'],scores=meta['scores'],rows=rows_out)
    fingerprint=sha(b''.join(v.tobytes() for v in cache.values()))
    report['hosts'][name]['representative']=seen.setdefault(fingerprint,name)
# Every donor is evaluated on the same backend. The receiver must reproduce itself bit for bit.
for key,target in taps.items():
    proto=onnx.load('frozen.onnx')
    op=next(n for n in proto.graph.node if target in n.output)
    op.output[list(op.output).index(target)]=target+'_unused'
    proto.graph.input.append(tensor(key))
    runner=session(proto.SerializeToString())
    for i,r in enumerate(rows):
        def run(cache):
            return runner.run([end],{**inputs(r),target:cache[f'{i}-{key}']})[0]
        assert np.array_equal(run(values),reference[i])
        for name in seen.values():
            result=report['hosts'][name]['rows'][i]
            result.setdefault('injected',{})[key]=score(run(sources[name][1]))['p']
    del runner
Path('out/attention.json').write_text(json.dumps(report,allow_nan=False))
