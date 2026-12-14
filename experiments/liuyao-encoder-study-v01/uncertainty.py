"""Paired family resampling on locked decisions. No threshold fitting."""
import gzip
import json
import hashlib
from pathlib import Path

import numpy as np

root = Path('out')
data = json.loads(gzip.decompress((root/'decisions.json.gz').read_bytes()))['fresh']
cuts = json.loads((root/'calibration.json').read_text())['cuts']
families = list(dict.fromkeys(r['family'] for r in data))
assert len(families)==30
source = json.loads((root/'metrics.json').read_text())['source']
rng = np.random.default_rng(613)
draws = rng.integers(0,len(families),(10000,len(families)))
seeds = ('103','271','811')

def compare(mode,metric):
    totals = np.zeros(len(families))
    differences = np.zeros((len(families),len(seeds)))
    for row in data:
        if metric=='identity':
            if not row.get('labels'):
                continue
        elif row['multi']!=metric.startswith('miss'):
            continue
        idx = families.index(row['family'])
        totals[idx] += 1
        def value(arm):
            if metric=='identity':
                return int((row['identity'][arm][3]>=.5)==bool(row['labels'][3]))
            threshold = cuts[arm]['t'] if metric.endswith('matched') else .5
            return int(row['s'][arm]<threshold)
        for j,seed in enumerate(seeds):
            differences[idx,j] += value(mode+'/'+seed)-value('frozen/'+seed)
    samples = differences.mean(1)[draws].sum(1) / totals[draws].sum(1)
    return {'n':int(totals.sum()),'seeds':differences.sum(0).tolist(),
            'mean':float(differences.sum(0).mean()/totals.sum()),
            'interval':np.quantile(samples,[.025,.975]).tolist()}

paired = {mode:{m:compare(mode,m) for m in ['miss','release','miss-matched','release-matched','identity']}
          for mode in ['partial','rank8']}
flips={}
for mode in ['frozen','partial','rank8']:
    key=mode+'/271'
    ids=[r['id'] for r in data if (r['s'][key]>=.5)!=(r['s']['q8'+mode]>=.5)]
    identity=[r['id'] for r in data if r.get('labels') and
              (r['identity'][key][3]>=.5)!=(r['identity']['q8'+mode][3]>=.5)]
    flips[mode]={'count':ids,'identity':identity}

out={'source':source,'decisions':hashlib.sha256((root/'decisions.json.gz').read_bytes()).hexdigest(),
     'paired':paired,'quantizationFlips':flips}
Path('out/uncertainty.json').write_text(json.dumps(out,ensure_ascii=False,indent=2))
