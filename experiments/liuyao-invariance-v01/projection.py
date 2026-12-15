"""Direct cross-host swaps at attention layer 2 output projection."""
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

# Inspect the standalone quantizer as a diagnostic for rounding sensitivity.
q=helper.make_node('DynamicQuantizeLinear',['x'],['q','scale','z'])
def byte(name,shape):
    return helper.make_tensor_value_info(name,TensorProto.UINT8,shape)
out=[byte('q',[1,None,512]),helper.make_tensor_value_info('scale',TensorProto.FLOAT,[]),byte('z',[])]
sub=helper.make_model(helper.make_graph([q],'quant',[tensor('x')],out),
                      opset_imports=[helper.make_opsetid('',13)],ir_version=8)
quant=session(sub.SerializeToString())
def diagnostic(x):
    codes,scale,z=quant.run(None,{'x':x})
    acc=(codes.astype(np.int32)-z)@weight
    return codes,scale,z,acc

def delta(x,y):
    return float(np.max(np.abs(x.astype(float)-y.astype(float))))

front=replace(before)
back=replace(after)
report={'source':os.environ['GITHUB_SHA'],'graph':fingerprint,'cpu':cpu,'ort':ort.__version__,
        'op':proj.name,'inputs':{},'rows':[]}
for source in ('x86_64','aarch64'):
    path=Path(source+'.npz')
    data=np.load(path)
    assert str(data['graph'])==fingerprint
    report['inputs'][source]=sha(path.read_bytes())
    for i,r in enumerate(rows):
        native,x,y=raw[i]
        feed=inputs(r)
        other=data[f'{i}-1']
        target=data[f'{i}-2']
        changed,projected=front.run([end,after],{**feed,before:other})
        downstream=back.run([end],{**feed,after:target})[0]
        if cpu==source:
            assert np.array_equal(native,changed) and np.array_equal(native,downstream)
            assert np.array_equal(projected,y)
        own=diagnostic(x)
        alt=diagnostic(other)
        report['rows'].append(dict(id=r['id'],source=source,native=score(native)['p'],
          inputSwap=score(changed)['p'],outputSwap=score(downstream)['p'],
          inputDelta=delta(x,other),nativeDelta=delta(y,target),
          fixedInputDelta=delta(projected,target),inputEffect=delta(projected,y),
          codeDifferences=int(np.count_nonzero(own[0]!=alt[0])),
          scaleDelta=delta(own[1],alt[1]),zeroDelta=delta(own[2],alt[2]),
          intDelta=delta(own[3],alt[3]),codeHash=sha(alt[0].tobytes()),accHash=sha(alt[3].tobytes())))
Path('out/projection-'+cpu+'.json').write_text(json.dumps(report))
