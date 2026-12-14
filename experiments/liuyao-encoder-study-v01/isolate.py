"""Hold operands constant across architectures for representative ORT kernels."""
import hashlib
import json
import os
import platform
import sys
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
from onnx import helper, TensorProto
from tokenizers import Tokenizer

from assets import HERE, fetch

folder=Path('operands')
folder.mkdir(exist_ok=True)
def digest(data):
    return hashlib.sha256(data).hexdigest()

def session(model,level='DISABLE_ALL'):
    opts=ort.SessionOptions()
    opts.intra_op_num_threads=1
    opts.graph_optimization_level=getattr(ort.GraphOptimizationLevel,'ORT_'+level)
    if level!='DISABLE_ALL':
        opts.optimized_model_filepath='optimized.onnx'
    return ort.InferenceSession(model,opts,providers=['CPUExecutionProvider'])

def capture(level):
    ref=session(str(fetch('onnx/model_quantized.onnx')),level)
    model=onnx.load('optimized.onnx')
    init={i.name:i for i in model.graph.initializer}
    token=Tokenizer.from_file(str(fetch('tokenizer.json')))
    old=json.loads((HERE.parent/'liuyao-equivalence-v01/outputs/ubuntu-24.04.json').read_text())
    # Sample one instance of each operation, retaining its original attributes and constants.
    supported={'LayerNormalization','MatMulIntegerToFloat','DynamicQuantizeMatMul',
               'DynamicQuantizeLinear','MatMulInteger','Gelu','Softmax','ReduceMean','FusedMatMul'}
    chosen={}
    for node in model.graph.node:
        if node.op_type in supported:
            chosen.setdefault(node.op_type,node)
    target=ref.get_outputs()[0].name
    taps=set()
    for node in chosen.values():
        taps.update(k for k in list(node.input)+[node.output[0]] if k and k not in init)
    names=sorted(taps-{target})
    for k in names:
        model.graph.output.append(helper.make_empty_tensor_value_info(k))
    tapped=session(model.SerializeToString())
    for i,r in enumerate(old['rows']):
        ids=np.array([token.encode(r['text']).ids],np.int64)
        inputs={'input_ids':ids,'attention_mask':np.ones_like(ids),'token_type_ids':np.zeros_like(ids)}
        expected=ref.run([target],inputs)[0]
        values=dict(zip([target]+names,tapped.run([target]+names,inputs)))
        assert np.array_equal(values[target],expected)
        for op,node in chosen.items():
            label=level+'-'+op
            dynamic={k:values[k] for k in node.input if k and k not in init}
            output=values[node.output[0]]
            if not i:
                specs=[helper.make_tensor_value_info(k,helper.np_dtype_to_tensor_dtype(v.dtype),[None]*v.ndim)
                       for k,v in dynamic.items()]
                result=helper.make_tensor_value_info(node.output[0],helper.np_dtype_to_tensor_dtype(output.dtype),
                                                     [None]*output.ndim)
                graph=helper.make_graph([node],label,specs,[result],[init[k] for k in node.input if k in init])
                mini=helper.make_model(graph,opset_imports=list(model.opset_import),ir_version=model.ir_version)
                onnx.save(mini,folder/(label+'.onnx'))
            np.savez(folder/(label+'-'+str(i)+'.npz'),expected=output,**dynamic)

if sys.argv[1]=='capture':
    capture('ENABLE_BASIC')
    capture('ENABLE_EXTENDED')
else:
    results={}
    for path in sorted(folder.glob('*.onnx')):
        model=session(str(path))
        records=[]
        for i in range(9):
            data=folder/(path.stem+'-'+str(i)+'.npz')
            with np.load(data,allow_pickle=False) as pack:
                feed={k:pack[k] for k in pack if k!='expected'}
                out=model.run(None,feed)[0]
                delta=np.abs(out.astype(np.float64)-pack['expected'])
                records.append({'input':digest(data.read_bytes()),'hash':digest(out.tobytes()),
                                'max':float(delta.max()),'diff':int((delta>0).sum())})
        results[path.stem]={'graph':digest(path.read_bytes()),'rows':records}
    cpu=next((x.split(':',1)[1].strip() for x in Path('/proc/cpuinfo').read_text().splitlines()
              if x.startswith('model name')),platform.machine())
    Path('out/isolated-'+platform.machine()+'.json').write_text(json.dumps(
        {'source':os.environ['GITHUB_SHA'],'ort':ort.__version__,'cpu':cpu,'results':results}))
