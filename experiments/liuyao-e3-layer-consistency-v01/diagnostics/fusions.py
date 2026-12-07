"""Replay exact serialized q8 graphs first, then expose float outputs after fusion."""
import collections, hashlib, json, os, platform, gzip, re
from pathlib import Path
from urllib.request import urlopen
import numpy as np
import onnx
import onnxruntime as ort
from tokenizers import Tokenizer
d=Path(__file__).resolve().parents[1]
old=json.loads((d.parent/'liuyao-architecture-comparison-v01/outputs/e3-1-cold.json').read_text())
head=json.loads(gzip.decompress((d.parent/'liuyao-contrast-training-v01/outputs/weights.json.gz').read_bytes()))['count']
prefix='https://huggingface.co/Xenova/bge-small-zh-v1.5/resolve/'+old['contract']['revision']+'/'
for f in ['onnx/model_quantized.onnx','tokenizer.json']:
    p=Path(f.split('/')[-1])
    p.write_bytes(urlopen(prefix+f).read())
    assert hashlib.sha256(p.read_bytes()).hexdigest() in old['assets'].values()
ids=Tokenizer.from_file('tokenizer.json').encode(old['text']).ids
feeds={'input_ids':np.array([ids],np.int64),'attention_mask':np.ones((1,len(ids)),np.int64),'token_type_ids':np.zeros((1,len(ids)),np.int64)}
def options(level,filename=None):
    o=ort.SessionOptions();o.intra_op_num_threads=1;o.graph_optimization_level=getattr(ort.GraphOptimizationLevel,'ORT_'+level)
    if filename:o.optimized_model_filepath=filename
    return o
def scores(h):
    mean=h[0].astype(np.float64).mean(0).astype(np.float32)
    v=(mean/np.linalg.norm(mean.astype(np.float64))).astype(np.float32)
    a,b=np.array(head['weights'])@v+head['bias']
    return 1/(1+np.exp(a-b))
def summary(v):
    a=v.ravel();return {'shape':list(v.shape),'hash':hashlib.sha256(a.tobytes()).hexdigest(),'sample':a[np.arange(min(64,a.size))*a.size//min(64,a.size)].tolist()}
def run(label,level,disabled):
    opts=options(level,'optimized.onnx')
    ses=ort.InferenceSession('model_quantized.onnx',opts,providers=['CPUExecutionProvider'],disabled_optimizers=set(disabled))
    target=ses.get_outputs()[0].name
    h=ses.run([target],feeds)[0];p=scores(h)
    model=onnx.load('optimized.onnx')
    digest=hashlib.sha256(model.SerializeToString()).hexdigest()
    ops=collections.Counter(n.op_type for n in model.graph.node)
    selected=[];seen=set()
    for n in model.graph.node:
        if n.domain!='com.microsoft' or n.op_type not in ['DynamicQuantizeMatMul','MatMulIntegerToFloat','QAttention','Attention','SkipLayerNormalization','EmbedLayerNormalization','BiasGelu','FastGelu','Gelu','FusedMatMul']:continue
        match=re.search(r'layer[./_](\d+)',n.name);key=(match[1] if match else 'graph',n.op_type)
        if key in seen or n.output[0]==target:continue
        seen.add(key);selected.append(n.output[0])
        model.graph.output.append(onnx.helper.make_tensor_value_info(n.output[0],onnx.TensorProto.FLOAT,None))
    tapped=ort.InferenceSession(model.SerializeToString(),options('DISABLE_ALL'),providers=['CPUExecutionProvider'])
    replay=tapped.run([target,*selected],feeds)
    return {'level':level,'disabled':disabled,'p':p,'tappedP':scores(replay[0]),'sameTokens':np.array_equal(h,replay[0]),'graph':digest,'ops':dict(ops),'outputs':{k:summary(v) for k,v in zip(selected,replay[1:])}}
rows={}
for label,level,disabled in [('plain','DISABLE_ALL',[]),('basic','ENABLE_BASIC',[]),('extended','ENABLE_EXTENDED',[]),('all','ENABLE_ALL',[])]+[(k,'ENABLE_ALL',[k]) for k in ['DynamicQuantizeMatMulFusion','MatMulIntegerToFloatFusion','AttentionFusion','SkipLayerNormFusion','EmbedLayerNormFusion','BiasGeluFusion']]:
    rows[label]=run(label,level,disabled)
cpu=Path('/proc/cpuinfo').read_text()
out={'cpu':next((x.split(':',1)[1].strip() for x in cpu.splitlines() if x.startswith('model name')),platform.machine()),'arch':platform.machine(),'ort':ort.__version__,'source':os.environ['GITHUB_SHA'],'runs':rows}
p=Path('fusions');p.mkdir(exist_ok=True);(p/(os.environ['LANE']+'-fusions.json')).write_text(json.dumps(out))
print({k:(v['p'],v['sameTokens']) for k,v in rows.items()})
