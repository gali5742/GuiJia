import json
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
from tokenizers import Tokenizer

from assets import HERE, fetch

SOURCE = json.loads((HERE/'outputs/source.json').read_text())
MODEL = fetch('onnx/model.onnx',SOURCE['sha'])
TOKENIZER = Tokenizer.from_file(str(fetch('tokenizer.json')))

def session():
    model = onnx.load(MODEL)
    for layer in (1,2):
        name = '/encoder/layer.%d/output/LayerNorm/Add_1_output_0' % layer
        assert any(name in node.output for node in model.graph.node)
        model.graph.output.append(onnx.helper.make_tensor_value_info(name,onnx.TensorProto.FLOAT,[1,None,512]))
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_BASIC
    return ort.InferenceSession(model.SerializeToString(),options,providers=['CPUExecutionProvider'])

def encode(encoder,row):
    tokenized = TOKENIZER.encode(row['text'])
    ids = np.array([tokenized.ids],np.int64)
    output = encoder.run(None,{'input_ids':ids,'attention_mask':np.ones_like(ids),
                               'token_type_ids':np.zeros_like(ids)})
    final, mid, before = (h[0] for h in [output[0],output[-2],output[-1]])
    assert final.shape == (ids.size,512)
    masks = []
    for a,b in row.get('spans',[]):
        mask = np.array([start<b and end>a for start,end in tokenized.offsets],np.float32)
        assert mask.sum() > 0
        masks.append(mask/mask.sum())
    return final,mid,before,np.array(masks,np.float32)

def rows(name):
    return json.loads(Path(name+'.json').read_text())
