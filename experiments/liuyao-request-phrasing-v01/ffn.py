"""Reproduce the two attention injections, then decompose the next FFN projection."""
import json
import runpy
from pathlib import Path

import numpy as np
from onnx import TensorProto, helper, numpy_helper

# In capture mode the existing harness writes the native state and exits.
prior = Path(__file__).resolve().parents[1] / 'liuyao-request-set-v01/downstream.py'
ctx = runpy.run_path(str(prior))
graph = ctx['graph']
dense = next(n for n in graph.graph.node if n.name == '/encoder/layer.1/output/dense/MatMul_quant')
assert dense.op_type == 'DynamicQuantizeMatMul'
constants = [c for c in graph.graph.initializer if c.name in dense.input[1:]]
values = {c.name: numpy_helper.to_array(c) for c in constants}
x, w, scale = dense.input[:3]
zero = values[dense.input[3]] if len(dense.input)>3 and dense.input[3] else 0
bias = values[dense.input[4]] if len(dense.input)>4 and dense.input[4] else 0
weights = values[w].astype(np.int32) - zero
width, out_width = weights.shape
info = helper.make_tensor_value_info
quant = helper.make_node('DynamicQuantizeLinear', [x], ['codes','step','zero'])
outputs = [info('codes',TensorProto.UINT8,[1,None,width]),info('step',TensorProto.FLOAT,[]),
           info('zero',TensorProto.UINT8,[]),info(dense.output[0],TensorProto.FLOAT,[1,None,out_width])]
model = helper.make_model(helper.make_graph([quant,dense],'projection',[info(x,TensorProto.FLOAT,[1,None,width])],
                          outputs,initializer=constants),opset_imports=list(graph.opset_import),ir_version=graph.ir_version)
probe = ctx['session'](model.SerializeToString())
index = ctx['outputs'].index(x)
projected_index = ctx['outputs'].index(dense.output[0])
gap = ctx['gap']

def inspect(trace):
    gelu = trace[index]
    codes, step, z, fused = probe.run(None,{x:gelu})
    assert np.array_equal(fused,trace[projected_index])
    acc = (codes.astype(np.int32)-int(z)) @ weights
    restored = acc.astype(np.float32)*(step*values[scale])+bias
    return dict(gelu=gelu,codes=codes,step=step,z=z,acc=acc,restored=restored,fused=fused)

def compare(a,b):
    changed = np.argwhere(a['codes']!=b['codes'])
    sample = []
    for coord in changed[:5]:
        at = tuple(coord)
        sample.append(dict(index=coord.tolist(),code=[int(d['codes'][at]) for d in (a,b)],
                           units=[float(d['gelu'][at])/float(d['step'])+int(d['z']) for d in (a,b)]))
    return dict(maxAbs={k:gap(a[k],b[k]) for k in a},
                changedCodes=len(changed),example=sample,
                changedAcc=int(np.count_nonzero(a['acc']!=b['acc'])),
                scale=[float(d['step']) for d in (a,b)],zero=[int(d['z']) for d in (a,b)],
                reconstruction=[gap(d['restored'],d['fused']) for d in (a,b)],
                deltaResidual=gap(a['restored']-b['restored'],a['fused']-b['fused']))

# Post-hoc intervention. Hold residuals local and swap only cells where codes differ.
replay_graph = ctx['g']
parent = next(n for n in replay_graph.graph.node if x in n.output)
parent.output[list(parent.output).index(x)] = x+'_original'
replay_graph.graph.input.append(info(x,TensorProto.FLOAT,[1,None,width]))
intervene = ctx['session'](replay_graph.SerializeToString())
def transplant(feed, value, origin, other, mask):
    def run(activations):
        return intervene.run([dense.output[0],ctx['end']],{**feed,ctx['after']:value,x:activations})
    ref,hidden = run(origin['gelu'])
    assert np.array_equal(ref,origin['fused'])
    modified = np.where(mask,other['gelu'],origin['gelu'])
    y,final = run(modified)
    return dict(swapped=int(mask.sum()),control=ctx['score'](hidden),score=ctx['score'](final),
                remaining=gap(y,other['fused']),projectionMatch=bool(np.array_equal(y,other['fused'])))

report = ctx['report']
report['operation'] = dense.name
report['shape'] = list(weights.shape)
for i,row in enumerate(ctx['rows']):
    feed = ctx['inputs'](row)
    before, after = ctx['before'], ctx['after']
    _, projected = ctx['front'].run([ctx['end'],after],{**feed,before:ctx['data'][f'{i}-1']})
    left,right = [inspect(ctx['back'].run(ctx['outputs'],{**feed,after:v}))
                  for v in (projected,ctx['data'][f'{i}-2'])]
    check = compare(left,right)
    record = report['rows'][i]
    assert check['maxAbs']['fused'] == record['deltas'][projected_index]
    record['projection'] = check
    mask = left['codes']!=right['codes']
    swaps = [transplant(feed,projected,left,right,mask),
             transplant(feed,ctx['data'][f'{i}-2'],right,left,mask)]
    assert [r['control']['p'] for r in swaps] == record['scores'][1:]
    for idx,r in enumerate(swaps):
        r['finalMatch'] = r['score']['hash'] == swaps[1-idx]['control']['hash']
    record['cellSwap'] = swaps
Path('out/ffn-'+ctx['cpu']+'.json').write_text(json.dumps(report,allow_nan=False))
