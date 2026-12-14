"""Inject the same x64 hidden state at each normalization boundary on both hosts."""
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
names = [n.output[0] for n in graph.graph.node if n.op_type=='LayerNormalization' and n.output[0]!=end]
assert names
for name in names:
    graph.graph.output.append(tensor(name))
probe = session(graph.SerializeToString())
traces = [probe.run([end]+names,inputs(r)) for r in rows]
assert all(np.array_equal(y,t[0]) for y,t in zip(expected,traces))
if sys.argv[1]=='capture':
    assert platform.machine()=='x86_64'
    np.savez('cuts.npz',names=names,graph=sha(Path('frozen.onnx').read_bytes()),
             **{f'{i}-{j}':h for i,t in enumerate(traces) for j,h in enumerate(t)})
reference = np.load('cuts.npz')
assert list(reference['names'])==names
report = {'source':os.environ['GITHUB_SHA'],'graph':sha(Path('frozen.onnx').read_bytes()),
          'referenceGraph':str(reference['graph']),'cpu':platform.machine(),'ort':ort.__version__,
          'inputs':sha(Path('cuts.npz').read_bytes()),'ids':[r['id'] for r in rows],
          'native':[score(h) for h in expected],'interventions':[]}
for j,name in enumerate(names,1):
    cut = onnx.load('frozen.onnx')
    node = next(n for n in cut.graph.node if n.output[0]==name)
    node.output[0] = name+'_unused'
    cut.graph.input.append(tensor(name))
    suffix = session(cut.SerializeToString())
    effects = []
    for i,row in enumerate(rows):
        x = inputs(row)
        x[name] = traces[i][j]
        own = suffix.run([end],x)[0]
        assert np.array_equal(own,expected[i]), (name,i)
        x[name] = reference[f'{i}-{j}']
        injected = suffix.run([end],x)[0]
        effects.append({**score(injected),'maxInputDifference':float(abs(traces[i][j]-x[name]).max())})
    report['interventions'].append({'boundary':name,'scores':effects})
Path('out/'+platform.machine()+'.json').write_text(json.dumps(report))
