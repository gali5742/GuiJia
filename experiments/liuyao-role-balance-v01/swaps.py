"""Intervene on both archived native paths, independent of the current runner's CPU."""
from pathlib import Path
import sys
import json
import runpy
import numpy as np
import onnx
from onnx import TensorProto,helper

sys.argv[1:]=['replay','check']
ctx=runpy.run_path(str(Path(__file__).with_name('native.py')))
sources=ctx['sources']
taps=ctx['taps']
score=ctx['score']
rows=ctx['rows']
session=ctx['session']
# Fixed representatives from the original capture run. Keep all nine questions.
a,b=sources['native-1'],sources['native-3']
assert a['meta']['graph']==b['meta']['graph']
def detach(proto,key):
    name=taps[key]
    parent=next(n for n in proto.graph.node if name in n.output)
    parent.output[list(parent.output).index(name)]=name+'_off'
    proto.graph.input.append(ctx['tensor'](key))

def runner(part):
    proto=onnx.load('frozen.onnx')
    detach(proto,'input')
    if part=='skip':
        add=next(n for n in proto.graph.node if n.name=='/encoder/layer.1/attention/output/Add')
        add.input[list(add.input).index(taps['input'])]='skip'
        skip=ctx['tensor']('input')
        skip.name='skip'
        proto.graph.input.append(skip)
    if part=='gelu':
        detach(proto,'gelu')
    proto.graph.output.append(ctx['tensor']('dense'))
    return session(proto.SerializeToString())

skip=runner('skip')
cell=runner('gelu')
info=helper.make_tensor_value_info
quant=helper.make_node('DynamicQuantizeLinear',['x'],['codes','step','zero'])
graph=helper.make_graph([quant],'rounding',[info('x',TensorProto.FLOAT,[1,None,2048])],
      [info('codes',TensorProto.UINT8,[1,None,2048]),info('step',TensorProto.FLOAT,[]),
       info('zero',TensorProto.UINT8,[])])
quantizer=session(helper.make_model(graph,opset_imports=[helper.make_opsetid('',13)],ir_version=8).SerializeToString())
observations=[]
for i,r in enumerate(rows):
    feed=ctx['inputs'](r)
    def value(source,key):
        return source['values'][f'{i}-{key}']
    codes=[quantizer.run(None,{'x':value(src,'gelu')}) for src in (a,b)]
    mask=codes[0][0]!=codes[1][0]
    results=[]
    for local,other in [(a,b),(b,a)]:
        def test(runner,upstream,extra):
            h,d=runner.run([ctx['end'],taps['dense']],{**feed,taps['input']:value(upstream,'input'),**extra})
            return dict(p=score(h)['p'],localDense=np.array_equal(d,value(local,'dense')),
                        otherDense=np.array_equal(d,value(other,'dense')))
        control=test(skip,local,{'skip':value(local,'input')})
        cross=test(skip,local,{'skip':value(other,'input')})
        branch=test(skip,other,{'skip':value(local,'input')})
        z=value(local,'gelu')
        self_cell=test(cell,local,{taps['gelu']:z})
        modified=np.where(mask,value(other,'gelu'),z)
        swap=test(cell,local,{taps['gelu']:modified})
        assert control==self_cell and control['localDense']
        results.append(dict(native=local['meta']['scores'][i],control=control,
                            residual=cross,attention=branch,swap=swap))
    observations.append(dict(id=r['id'],codes=int(mask.sum()),indices=np.argwhere(mask)[:5].tolist(),
                     step=[float(s) for _,s,_ in codes],zero=[int(z) for _,_,z in codes],results=results))
report=dict(run=ctx['os'].environ['GITHUB_RUN_ID'],cpu=ctx['cpu'],source=[a['meta'],b['meta']],rows=observations)
Path('out/interventions.json').write_text(json.dumps(report,allow_nan=False))
for idx,src in enumerate([a,b]):
    subset={k:v for k,v in src['values'].items() if k.endswith(('-input','-gelu','-dense'))}
    np.savez_compressed('out/path-'+str(idx)+'.npz',meta=json.dumps(src['meta']),**subset)
