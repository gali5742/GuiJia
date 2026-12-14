"""Additional graph interventions. Reuse the same nine controls and CPU options."""
import json
import os
from pathlib import Path

from execution import run, out

extra = ['LayerNormFusionL1','LayerNormFusionL2','MatMulTransposeFusion','MatMulScaleFusion',
         'MatMulActivationFusion','MatMulAddFusion','GeluApproximation','BiasSoftmaxFusion']
for name in extra:
    out['runs'][name]=run('EXTENDED',[name])
out['runs']['combined']=run('EXTENDED',extra+out['runs']['allOff']['disabled'])
print({k:(r['scores'][0]['p'],r['ops'].get('LayerNormalization',0),r['ops'].get('FusedMatMul',0))
       for k,r in out['runs'].items()})
Path('out/'+os.environ['LANE']+'.json').write_text(json.dumps(out))
