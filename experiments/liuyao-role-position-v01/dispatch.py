"""Replay the previous 400 questions with alternate PyTorch CPU dispatch and identical logits."""
import gzip
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys

import numpy as np

here=Path(__file__).resolve().parent
previous=here.parent/'liuyao-role-probe-v01'
outputs=previous/'outputs'
original=json.loads(gzip.decompress((outputs/'test-scores.json.gz').read_bytes()))
keys=list(original['scores'])
cuts=json.loads((outputs/'calibration.json').read_bytes())['cuts']

def capture(mode):
    import torch
    sys.argv=[str(previous/'model.py'),'assess']
    ctx=runpy.run_path(sys.argv[0])
    actual=json.loads(gzip.decompress(Path('out/test-scores.json.gz').read_bytes()))
    assert actual['ids']==original['ids']
    trace={'capability':torch.backends.cpu.get_cpu_capability()}
    with torch.no_grad():
        for start in range(0,400,64):
            end=min(400,start+64)
            x,w,_=ctx['batch']('test',range(start,end),False)
            trace[f'{start}/input']=x.numpy()
            for k in keys:
                model=ctx['models'][k]
                local=ctx['configs'][k.split('/')[0]][0]
                logits,z=model(x,w,local)
                pooled=ctx['pool'](z.tanh(),w) if local else ctx['pool'](z,w).tanh()
                assert torch.equal(model.count(pooled).flatten(),logits)
                scores=logits.sigmoid()
                assert scores.tolist()==actual['scores'][k][start:end]
                padded=logits.repeat(4).sigmoid()[:len(scores)]
                for name,v in [('linear',z),('hidden',pooled),('logits',logits),('scores',scores),('padded',padded)]:
                    trace[f'{start}/{k}/{name}']=v.numpy()
    np.savez(mode+'.npz',**trace)

def compare(ref,trial):
    result=dict(capability=str(trial['capability']),stages={},lockedChanges=[],actionFlips=0,
                sameLogitPadding=[],maxDelta=0.)
    for start in range(0,400,64):
        assert np.array_equal(ref[f'{start}/input'],trial[f'{start}/input'])
        for k in keys:
            prefix=f'{start}/{k}/'
            for name in ['linear','hidden','logits','scores','padded']:
                count=int((ref[prefix+name]!=trial[prefix+name]).sum())
                result['stages'][name]=result['stages'].get(name,0)+count
            y=trial[prefix+'scores']
            old=np.array(original['scores'][k][start:start+64])
            result['maxDelta']=max(result['maxDelta'],float(abs(y-old).max()))
            t=cuts[k]['t']
            result['actionFlips']+=int(((y>=t)!=(old>=t)).sum())
            for i in np.flatnonzero(y!=old):
                result['lockedChanges'].append([k,int(i+start)])
            for i in np.flatnonzero(y!=trial[prefix+'padded']):
                result['sameLogitPadding'].append([k,int(i+start)])
    return result

if len(sys.argv)>1:
    capture(sys.argv[1])
else:
    reports={}
    for mode in ['native','avx2','default']:
        env=dict(os.environ)
        if mode!='native':
            env['ATEN_CPU_CAPABILITY']=mode
        subprocess.run([sys.executable,__file__,mode],check=True,env=env)
        with np.load('native.npz') as reference,np.load(mode+'.npz') as trial:
            reports[mode]=compare(reference,trial)
    reports['cpu']=next(line.split(':',1)[1].strip() for line in Path('/proc/cpuinfo').read_text().splitlines()
                        if line.startswith('model name'))
    Path('out/dispatch.json').write_text(json.dumps(reports))
