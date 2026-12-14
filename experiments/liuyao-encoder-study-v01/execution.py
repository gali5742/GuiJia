import collections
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
from assets import HERE, fetch

old = json.loads((HERE.parent/'liuyao-equivalence-v01/outputs/ubuntu-24.04.json').read_text())
head = json.loads(gzip.decompress((HERE.parent/'liuyao-contrast-training-v01/outputs/weights.json.gz').read_bytes()))['count']
tokenizer = Tokenizer.from_file(str(fetch('tokenizer.json')))
model = str(fetch('onnx/model_quantized.onnx'))
def sha(value):
    return hashlib.sha256(value).hexdigest()

def run(level,disabled):
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 1
    opts.graph_optimization_level = getattr(ort.GraphOptimizationLevel,'ORT_ENABLE_'+level)
    opts.optimized_model_filepath = 'optimized.onnx'
    sess = ort.InferenceSession(model,opts,providers=['CPUExecutionProvider'],disabled_optimizers=set(disabled))
    graph = onnx.load('optimized.onnx')
    ops = collections.Counter(n.op_type for n in graph.graph.node)
    scores = []
    for r in old['rows']:
        ids = np.array([tokenizer.encode(r['text']).ids],np.int64)
        assert sha(ids.tobytes()) == r['levels']['basic']['ids']
        h = sess.run(None,{'input_ids':ids,'attention_mask':np.ones_like(ids),'token_type_ids':np.zeros_like(ids)})[0]
        mean = h[0].astype(np.float64).mean(0).astype(np.float32)
        v = (mean/np.linalg.norm(mean.astype(np.float64))).astype(np.float32)
        a,b = np.array(head['weights'])@v+head['bias']
        scores.append({'id':r['id'],'hash':sha(h.tobytes()),'p':float(1/(1+np.exp(a-b)))})
    return {'disabled':disabled,'graph':sha(graph.SerializeToString()),'ops':dict(ops),'scores':scores}

fusions = ['DynamicQuantizeMatMulFusion','MatMulIntegerToFloatFusion','AttentionFusion',
           'SkipLayerNormFusion','EmbedLayerNormFusion','BiasGeluFusion','GeluFusion','LayerNormFusion']
runs = {'basic':run('BASIC',[]),'extended':run('EXTENDED',[])}
for fusion in fusions:
    runs[fusion] = run('EXTENDED',[fusion])
runs['both'] = run('EXTENDED',fusions[:2])
runs['allOff'] = run('EXTENDED',fusions)
cpu = next((x.split(':',1)[1].strip() for x in Path('/proc/cpuinfo').read_text().splitlines()
            if x.startswith('model name')),platform.machine())
out = {'cpu':cpu,'ort':ort.__version__,'source':os.environ['GITHUB_SHA'],'runs':runs}
Path('out/'+os.environ['LANE']+'.json').write_text(json.dumps(out))
print(cpu,{k:v['scores'][0]['p'] for k,v in runs.items()})
