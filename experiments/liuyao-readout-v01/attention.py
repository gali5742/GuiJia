"""Instrument the second attention block, holding the input fixed in both directions."""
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
norm=[n.output[0] for n in graph.graph.node if n.op_type=='LayerNormalization']
start,stop=norm[2:4]
assert 'layer.0/output' in start and 'layer.1/attention' in stop
nodes=[]
active={start}
for n in graph.graph.node:
    if any(x in active for x in n.input):
        nodes.append(n)
        active.update(n.output)
    if stop in n.output:
        break
assert nodes[-1].output[0]==stop
def info(node,j):
    dtype={'DynamicQuantizeLinear':[TensorProto.UINT8,TensorProto.FLOAT,TensorProto.UINT8],
           'MatMulInteger':[TensorProto.INT32],'Shape':[TensorProto.INT64],'Gather':[TensorProto.INT64],
           'Unsqueeze':[TensorProto.INT64],'Concat':[TensorProto.INT64]}.get(node.op_type,[TensorProto.FLOAT])[j]
    return helper.make_tensor_value_info(node.output[j],dtype,None)
names=[start]
graph.graph.output.append(tensor(start))
for n in nodes:
    if n.op_type in ('Shape','Gather','Unsqueeze','Concat'):
        continue
    for j,y in enumerate(n.output):
        if y:
            names.append(y)
            graph.graph.output.append(info(n,j))
probe=session(graph.SerializeToString())
raw=[probe.run([end]+names,inputs(r)) for r in rows]
assert all(np.array_equal(t[0],y) for t,y in zip(raw,expected))
digest=sha(Path('frozen.onnx').read_bytes())
def save(path,traces):
    np.savez(path,graph=digest,names=names,**{f'{i}-{j}':h for i,t in enumerate(traces) for j,h in enumerate(t)})
if sys.argv[1]=='capture':
    save(cpu+'.npz',raw)
    sys.exit()
def inject(cut):
    g=onnx.ModelProto()
    g.CopyFrom(graph)
    for n in g.graph.node:
        for j,name in enumerate(n.output):
            if name==cut:
                n.output[j]=name+'_unused'
    if cut==start:
        del g.graph.output[next(i for i,o in enumerate(g.graph.output) if o.name==cut)]
    g.graph.input.append(tensor(cut))
    return session(g.SerializeToString())
suffix=inject(start)
tail=inject(stop)
weights={w.name:numpy_helper.to_array(w) for w in graph.graph.initializer if w.name in {k for n in nodes for k in n.input}}
report={'source':os.environ['GITHUB_SHA'],'graph':digest,'cpu':cpu,'ort':ort.__version__,
        'native':[score(t[0]) for t in raw],'ids':[r['id'] for r in rows],'sources':{}}
for host in ['x86_64','aarch64']:
    ref=np.load(host+'.npz')
    assert ref['graph']==digest and list(ref['names'])==names
    traces=[]
    swapped=[]
    for i,r in enumerate(rows):
        x=inputs(r)
        state=ref[f'{i}-1']
        h=suffix.run([end]+names[1:],{**x,start:state.copy()})
        h.insert(1,state)
        y=tail.run([end],{**x,stop:ref[f'{i}-{len(names)}']})[0]
        if host==cpu:
            assert np.array_equal(h[0],expected[i]), (score(h[0]),score(expected[i]))
            print(i,[(name,float(np.max(abs(a.astype(float)-b.astype(float))))) for name,a,b in zip(names,h[1:],raw[i][1:]) if not np.array_equal(a,b)])
            assert np.array_equal(y,expected[i])
        traces.append(h)
        swapped.append(score(y))
    result={'digest':sha(Path(host+'.npz').read_bytes()),'entry':[score(t[0]) for t in traces],
            'exit':swapped,'nodes':[]}
    for node in nodes:
        for name in node.output:
            if name not in names:
                continue
            j=names.index(name)+1
            delta=[]
            accum=[]
            for i,t in enumerate(traces):
                arr=t[j]
                target=ref[f'{i}-{j}']
                delta.append(float(np.max(np.abs(arr.astype(float)-target.astype(float)))))
                if node.op_type=='MatMulIntegerToFloat':
                    # Replay exact integer accumulator before dequantization.
                    def accumulator(values):
                        def value(k):
                            key=node.input[k]
                            if key in weights:
                                return weights[key]
                            return values[names.index(key)+1]
                        a,b=value(0).astype(np.int32),value(1).astype(np.int32)
                        if len(node.input)>4 and node.input[4]:
                            a=a-value(4).astype(np.int32)
                        if len(node.input)>5 and node.input[5]:
                            b=b-value(5).astype(np.int32)
                        return a@b
                    other=[ref[f'{i}-{k}'] for k in range(len(t))]
                    accum.append(int(np.max(np.abs(accumulator(t)-accumulator(other)))))
            result['nodes'].append({'name':name,'op':node.op_type,'delta':delta,'int32':accum})
    report['sources'][host]=result
Path('out/attention-'+cpu+'.json').write_text(json.dumps(report))
