"""Exchange native first-layer tensors between x64 hosts, verifying the local path at each cut."""
import sys
import json
import gzip
import hashlib
import os
import platform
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
ffn=node('output/dense/MatMul_quant')
add=node('attention/output/Add')
residual=next(x for x in add.input if x!=proj.output[0])
taps={
    'input':residual,
    'context':proj.input[0],
    'projection':proj.output[0],
    'attentionSum':add.output[0],
    'attentionNorm':node('intermediate/dense/MatMul_quant').input[0],
    'hidden':node('intermediate/dense/MatMul_quant').output[0],
    'gelu':ffn.input[0],
    'dense':ffn.output[0],
    'sum':node('output/Add').output[0],
    'norm':prefix+'output/LayerNorm/Add_1_output_0'
}
embedding=next(n for n in g.graph.node if residual in n.output)
if embedding.op_type=='LayerNormalization':
    taps['embeddingSum']=embedding.input[0]
for n in g.graph.node:
    if n.op_type in ('MatMulIntegerToFloat','DynamicQuantizeMatMul'):
        for key in ('query','key','value'):
            if prefix+'attention/self/'+key+'/' in n.name:
                taps[key]=n.output[0]

def tensor(key):
    width=2048 if key in ('gelu','hidden') else 512
    return onnx.helper.make_tensor_value_info(taps[key],onnx.TensorProto.FLOAT,[1,None,width])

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
summary['embeddingOp']=embedding.op_type
summary['flags']=next(s.split(':',1)[1].split() for s in Path('/proc/cpuinfo').read_text().splitlines()
                      if s.startswith('flags'))
previous=Path(__file__).resolve().parent.parent/'liuyao-role-balance-v01/outputs'
summary['matchingBoundary']=[]
for index in range(2):
    with np.load(previous/f'path-{index}.npz') as peer:
        assert json.loads(str(peer['meta']))['graph']==graph_hash
        summary['matchingBoundary'].append([bool(np.array_equal(values[f'{i}-norm'],peer[f'{i}-input']))
                                            for i in range(len(rows))])
if mode=='capture':
    np.savez_compressed('native-'+slot+'.npz',meta=json.dumps(summary),**values)
    sys.exit()

sources={}
for f in sorted(Path('.').glob('native-*.npz')):
    with np.load(f) as data:
        meta=json.loads(str(data['meta']))
        for name in ('tokens','graph','ort'):
            assert meta[name]==summary[name]
        sources[f.stem]=dict(meta=meta,values={k:data[k] for k in values})
assert len(sources)>=2
def gap(x,y):
    return float(np.abs(x.astype(float)-y.astype(float)).max())
report=dict(local=summary,taps=taps,peers={})
for name,data in sources.items():
    result=[]
    for i,r in enumerate(rows):
        diffs={k:gap(values[f'{i}-{k}'],data['values'][f'{i}-{k}']) for k in taps}
        result.append(dict(id=r['id'],gaps=diffs,swaps={}))
    report['peers'][name]=dict(meta=data['meta'],rows=result)

# Replace one producer, keeping every other edge local. Paired cuts also replace its skip input.
cuts=[[key] for key in taps]+[['inputSkip'],['ffnSkip']]+[['context','inputSkip'],['projection','inputSkip'],
                             ['gelu','ffnSkip'],['dense','ffnSkip']]
skip={'inputSkip':('input','attention/output/Add'),'ffnSkip':('attentionNorm','output/Add')}
for cut in cuts:
    proto=onnx.load('frozen.onnx')
    replace={}
    for key in cut:
        if key in skip:
            original,target=skip[key]
            n=next(n for n in proto.graph.node if n.name==prefix+target)
            n.input[list(n.input).index(taps[original])]=key
            new=tensor(original)
            new.name=key
            proto.graph.input.append(new)
            replace[key]=original
        else:
            target=taps[key]
            parent=next(n for n in proto.graph.node if target in n.output)
            parent.output[list(parent.output).index(target)]=target+'_discard'
            proto.graph.input.append(tensor(key))
            replace[target]=key
    runner=session(proto.SerializeToString())
    for i,r in enumerate(rows):
        feed=inputs(r)
        def replay(cache):
            feed.update({target:cache[f'{i}-{key}'] for target,key in replace.items()})
            return runner.run([end],feed)[0]
        assert np.array_equal(replay(values),reference[i]), (cut,i)
        for name,data in sources.items():
            row=report['peers'][name]['rows'][i]
            row['swaps']['+'.join(cut)]=score(replay(data['values']))['p']
    del runner
Path('out/first-'+slot+'.json').write_text(json.dumps(report,allow_nan=False))
