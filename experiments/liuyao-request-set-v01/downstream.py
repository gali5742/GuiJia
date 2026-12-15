"""Trace amplification after layer 2 using two output injections on the same host."""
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

def tensor(name):
    return onnx.helper.make_tensor_value_info(name,onnx.TensorProto.FLOAT,[1,None,512])

rows = old['rows']
native = session(model,True)
expected = [native.run(None,inputs(row))[0] for row in rows]
graph = onnx.load('frozen.onnx')
end = graph.graph.output[0].name
from onnx import TensorProto, helper, numpy_helper

cpu=platform.machine()
proj=next(n for n in graph.graph.node if n.op_type=='DynamicQuantizeMatMul'
          and any('layer.1/attention/output/dense' in y for y in n.output))
before,after=proj.input[0],proj.output[0]
constants={a.name:numpy_helper.to_array(a) for a in graph.graph.initializer if a.name in proj.input}
weight=constants[proj.input[1]].astype(np.int32)
wzero=constants[proj.input[3]] if len(proj.input)>3 and proj.input[3] else 0
weight=weight-wzero
fingerprint=sha(graph.SerializeToString())
for name in [before,after]:
    graph.graph.output.append(tensor(name))
probe=session(graph.SerializeToString())
raw=[probe.run([end,before,after],inputs(row)) for row in rows]
assert all(np.array_equal(t[0],y) for t,y in zip(raw,expected))
if sys.argv[1]=='capture':
    np.savez(cpu+'.npz',graph=fingerprint,**{f'{i}-{j}':h for i,t in enumerate(raw) for j,h in enumerate(t)})
    sys.exit()
def replace(target):
    g=onnx.load('frozen.onnx')
    parent=next(n for n in g.graph.node if target in n.output)
    parent.output[list(parent.output).index(target)]=target+'_bypassed'
    g.graph.input.append(tensor(target))
    if target==before:
        g.graph.output.append(tensor(after))
    return session(g.SerializeToString())


# Only the projection output changes in the downstream comparison.
# The residual path and every other upstream value stay local.
front=replace(before)
g=onnx.load('frozen.onnx')
taps=[]
descendants={after}
ops={'Add','Mul','Div','Softmax','LayerNormalization','SkipLayerNormalization','MatMul',
     'DynamicQuantizeMatMul','MatMulIntegerToFloat','Attention','QAttention',
     'Gelu','BiasGelu','FastGelu','FusedMatMul','Erf','Gemm'}
for node in g.graph.node:
    if node.name==proj.name:
        node.output[0]=after+'_bypassed'
    elif any(x in descendants for x in node.input):
        descendants.update(node.output)
        if node.op_type in ops and node.output[0]!=end:
            taps.append((node.name,node.op_type,node.output[0]))
            g.graph.output.append(helper.make_tensor_value_info(node.output[0],TensorProto.FLOAT,None))
g.graph.input.append(tensor(after))
assert end in descendants and taps
back=session(g.SerializeToString())
outputs=[t[2] for t in taps]+[end]
def gap(a,b):
    return float(np.abs(a.astype(float)-b.astype(float)).max())

peer='aarch64' if cpu=='x86_64' else 'x86_64'
data=np.load(peer+'.npz')
assert str(data['graph'])==fingerprint
report={'source':os.environ['GITHUB_SHA'],'graph':fingerprint,'cpu':cpu,'peer':peer,
        'ort':ort.__version__,'taps':taps+[('final','output',end)],'rows':[]}
for i,r in enumerate(rows):
    feed=inputs(r)
    target=data[f'{i}-2']
    own,x,y=raw[i]
    changed,projected=front.run([end,after],{**feed,before:data[f'{i}-1']})
    def trace(z):
        return back.run(outputs,{**feed,after:z})
    assert np.array_equal(trace(y)[-1],own)
    first=trace(projected)
    second=trace(target)
    assert np.array_equal(first[-1],changed)
    diffs=[gap(a,b) for a,b in zip(first,second,strict=True)]
    report['rows'].append(dict(id=r['id'],start=gap(projected,target),deltas=diffs,
        first={str(t):next((j for j,v in enumerate(diffs) if v>=t),None) for t in (1e-5,1e-4,1e-3)},
        scores=[score(h)['p'] for h in (own,first[-1],second[-1])]))
Path('out/downstream-'+cpu+'.json').write_text(json.dumps(report))
