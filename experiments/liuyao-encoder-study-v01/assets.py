import hashlib
import json
import shutil
import time
from pathlib import Path
from urllib.request import urlopen

HERE = Path(__file__).resolve().parent
OLD = HERE.parent / 'liuyao-architecture-comparison-v01/outputs/e3-1-cold.json'
LOCK = json.loads(OLD.read_text())
PREFIX = 'https://huggingface.co/Xenova/bge-small-zh-v1.5/resolve/' + LOCK['contract']['revision'] + '/'

def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()

def fetch(name, expected=None):
    path = Path(name).name
    target = Path('assets') / path
    target.parent.mkdir(exist_ok=True)
    for attempt in range(4):
        try:
            if not target.exists():
                with urlopen(PREFIX + name, timeout=100) as src, target.open('wb') as dst:
                    shutil.copyfileobj(src, dst)
            if expected:
                assert digest(target) == expected
            elif name != 'onnx/model.onnx':
                assert digest(target) in LOCK['assets'].values()
            return target
        except Exception as error:
            target.unlink(missing_ok=True)
            if attempt == 3:
                raise
            print(type(error).__name__, name, flush=True)
            time.sleep(5*(attempt+1))

if __name__ == '__main__':
    import onnx
    model = fetch('onnx/model.onnx')
    config = json.loads(fetch('config.json').read_text())
    graph = onnx.load(model).graph
    data = {'sha':digest(model), 'config':config,
            'params':{i.name:list(i.dims) for i in graph.initializer},
            'nodes':[[n.name,n.op_type,list(n.input),list(n.output)] for n in graph.node
                     if 'layer.11/' in n.name or 'layer.5/' in n.name or n.op_type=='MatMul']}
    Path('out/source.json').write_text(json.dumps(data))
    print(data['sha'], config)
