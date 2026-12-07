import os, sys, json, gzip, hashlib, platform, re, math, shutil
from pathlib import Path
from urllib.request import urlopen
import numpy as np
import onnx
import onnxruntime as ort
from tokenizers import Tokenizer

root = Path('e3-site')
root.mkdir(exist_ok=True)
here = Path(__file__).parent
old = here.parent / 'liuyao-architecture-comparison-v01/outputs'
previous = json.loads((old / 'e3-1-cold.json').read_text())
text = previous['text']
head = json.loads(gzip.decompress((here.parent / 'liuyao-contrast-training-v01/outputs/weights.json.gz').read_bytes()))['count']
prefix = 'https://huggingface.co/Xenova/bge-small-zh-v1.5/resolve/' + previous['contract']['revision'] + '/'
def download(name):
    p = root / Path(name).name
    if not p.exists():
        with urlopen(prefix + name) as src, p.open('wb') as dst:
            shutil.copyfileobj(src, dst)
    return p
def sha(b): return hashlib.sha256(b).hexdigest()
def read_inputs():
    tok = download('tokenizer.json')
    ids = Tokenizer.from_file(str(tok)).encode(text).ids
    return {'input_ids': [ids], 'attention_mask': [[1]*len(ids)], 'token_type_ids': [[0]*len(ids)]}
feed = read_inputs()
def summarize(x):
    flat = np.ascontiguousarray(x).flatten()
    idx = np.arange(min(flat.size,128),dtype=int)*flat.size//min(flat.size,128)
    return {'shape':list(x.shape),'hash':sha(flat.tobytes()),'sample':flat[idx].tolist()}
def score(x):
    mean = x[0].astype(np.float64).mean(axis=0).astype(np.float32)
    vector = (mean / np.linalg.norm(mean.astype(np.float64))).astype(np.float32)
    logits = np.asarray(head['weights']) @ vector + head['bias']
    p = 1/(1+math.exp(logits[0]-logits[1]))
    return {'pool':summarize(mean),'vector':summarize(vector),'logits':logits.tolist(),'p':p,'stop':p>=0.5}
def tapped(model):
    inferred=onnx.shape_inference.infer_shapes(model)
    info={v.name:v for v in [*inferred.graph.value_info,*inferred.graph.output]}
    allnames={o.name for o in model.graph.output}
    selected={}
    for node in model.graph.node:
        match=re.search(r'layer[./_](\d+)',node.name)
        block='layer'+match[1] if match else 'embedding'
        if node.op_type not in ['Gather','LayerNormalization','DynamicQuantizeLinear','MatMulInteger','MatMul','Add','Cast','Mul']: continue
        key=block+'/'+node.op_type
        if key in selected:continue
        name=node.output[0]
        if name not in info:continue
        selected[key]=name
        if name not in allnames:
            model.graph.output.append(info[name]);allnames.add(name)
    return selected
result={'lane':os.environ['LANE'],'source':os.environ['GITHUB_SHA'],'arch':platform.machine(),'ort':ort.__version__,'cpu':Path('/proc/cpuinfo').read_text().split('model name')[-1].split('\n')[0][:120], 'input':text,'inputHash':sha(text.encode()),'feed':feed,'runs':{},'models':{}}
for dtype,file in [('q8','model_quantized.onnx'),('fp32','model.onnx')]:
    path=download('onnx/'+file)
    digest=sha(path.read_bytes()); result['models'][dtype]=digest
    if dtype=='q8':assert digest in previous['assets'].values()
    model=onnx.load(path)
    target=model.graph.output[0].name
    probes=tapped(model) if dtype=='q8' else {}
    taps=root/'q8-tapped.onnx'
    if dtype=='q8':onnx.save(model,taps)
    for kind in (['original','plain','tapped'] if dtype=='q8' else ['original']):
        opt=ort.SessionOptions();opt.intra_op_num_threads=1
        if kind!='original':opt.graph_optimization_level=ort.GraphOptimizationLevel.ORT_DISABLE_ALL
        sess=ort.InferenceSession(str(taps if kind=='tapped' else path),opt,providers=['CPUExecutionProvider'])
        outputs=[target]+list(dict.fromkeys(v for v in probes.values() if v!=target)) if kind=='tapped' else [target]
        vals=dict(zip(outputs,sess.run(outputs,{i.name:np.array(feed[i.name],dtype=np.int64) for i in sess.get_inputs()})))
        result['runs'][dtype+'-'+kind]={'tokens':summarize(vals[target]),**score(vals[target]),'layers':{k:summarize(vals[v]) for k,v in probes.items()} if kind=='tapped' else {}}
    if dtype=='q8':
        assert any('MatMulInteger' in k for k in probes),list(probes)
        (root/'spec.json').write_text(json.dumps({'text':text,'target':target,'probes':probes,'head':head,'feed':feed}))
out=Path('trace-results');out.mkdir(exist_ok=True)
(out/(os.environ['LANE']+'-native.json')).write_text(json.dumps(result,ensure_ascii=False))
print([(k,v['p']) for k,v in result['runs'].items()],len(result['runs']['q8-tapped']['layers']))
