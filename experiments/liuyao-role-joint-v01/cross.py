"""Post-hoc crossover on two already revealed banks, with identical checkpoints and cuts."""
import gzip
import hashlib
import json
from pathlib import Path
import sys

here=Path(__file__).resolve().parent
root=here/'outputs'
sys.path.insert(0,str(here.parent/'liuyao-full-objectives-v01'))
from corpus import TOPICS,PEOPLE

def read(path):
    return json.loads(gzip.decompress(path.read_bytes()))

def grid(bank,question,prompt):
    cases=here if bank else here.parent/'liuyao-role-position-v01'
    for i,line in enumerate((cases/'cases.txt').read_text().splitlines()):
        topic,*items=line.split()
        assert topic==TOPICS[i]
        for j,pair in enumerate(items[:4]):
            a=PEOPLE[i].split()[j]
            sep=['，','；','','。'][(i+j)%4]
            for order in range(2):
                results=pair.split('/')[::1 if not order else -1]
                for active in range(2):
                    target=results[active]
                    focus=results[1-active]
                    prefix=a+('能不能' if question else '能否')
                    main=prefix+target
                    marker=prefix+focus
                    if prompt:
                        assume=[f'姑且当{a}已经{focus}',f'{a}究竟能不能{focus}']
                        exclude=[marker+'这条不算',marker+'这条也算']
                    else:
                        assume=[f'以{a}能{focus}为前提',f'{a}有把握{focus}吗']
                        exclude=[marker+'这事略去',marker+'这事也问']
                    for frame,options in [('assume',assume),('exclude',exclude)]:
                        for multi,other in enumerate(options):
                            text=sep.join([other,main] if active else [main,other])
                            yield dict(id=f'{bank}{question}{prompt}/{i}/{j}/{order}/{active}/{frame}/{multi}',
                                       text=text,multi=bool(multi))

def build():
    sealed=read(root/'decisions.json.gz')
    rows=[]
    for bank in range(2):
        for question in range(2):
            for prompt in range(2):
                block=list(grid(bank,question,prompt))
                assert len(block)==640
                if bank==question==prompt:
                    prior=sealed['fresh'] if bank else sealed['hist'][5310:5950]
                    assert [(r['text'],r['multi']) for r in block]==[(r['text'],r['multi']) for r in prior]
                rows.extend(block)
    Path('out/panels.json.gz').write_bytes(gzip.compress(json.dumps({'test':rows},ensure_ascii=False).encode(),mtime=0))

def replay():
    import torch
    import numpy as np
    import torch.nn.functional as F
    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)
    rows=read(Path('out/panels.json.gz'))['test']
    alignment=read(Path('out/alignment.json.gz'))
    assert [r['id'] for r in rows]==[r[1] for r in alignment]
    raw=np.memmap('cache/tokens.bin',mode='r',dtype='<f4').reshape(-1,512)
    cal=json.loads((root/'calibration.json').read_bytes())
    assert cal['weights']==hashlib.sha256((root/'heads.pt').read_bytes()).hexdigest()
    states=torch.load(root/'heads.pt',map_location='cpu',weights_only=True)
    scores={key:[] for key in states}
    for start in range(0,len(rows),64):
        xs=[]
        for _,_,offset,n,_ in alignment[start:start+64]:
            t=raw[offset:offset+n]
            scale=np.sqrt(512)/np.linalg.norm(t.mean(0,dtype=np.float64))
            xs.append(torch.from_numpy(t*np.float32(scale)))
        sizes=torch.tensor([len(x) for x in xs])
        x=torch.nn.utils.rnn.pad_sequence(xs,batch_first=True)
        weights=(torch.arange(x.shape[1])[None,:]<sizes[:,None])/sizes[:,None]
        for key,state in states.items():
            h=F.linear(x,state['shared.weight'],state['shared.bias']).tanh()
            pooled=torch.bmm(weights[:,None,:],h).squeeze(1)
            z=F.linear(pooled,state['count.weight'],state['count.bias']).flatten()
            scores[key].extend(z.sigmoid().tolist())

    sealed=read(root/'decisions.json.gz')
    reports={}
    for key,output in scores.items():
        t=cal['cuts'][key]['t']
        report={}
        for j in range(8):
            values=np.array(output[j*640:(j+1)*640])
            single,multi=values[::2],values[1::2]
            both=(single<t)&(multi>=t)
            result=dict(miss=int((multi<t).sum()),release=int((single<t).sum()),
                        ordered=int((single<multi).sum()),both=int(both.sum()),
                        assume=int(both[::2].sum()),exclude=int(both[1::2].sum()),
                        perFamily=both.reshape(40,8).sum(1).tolist())
            if j in (0,7):
                original=sealed['fresh'] if j else sealed['hist'][5310:5950]
                prior=np.array([r['s'][key] for r in original])
                result.update(flips=int(((prior>=t)!=(values>=t)).sum()),maxGap=float(abs(prior-values).max()))
            report[format(j,'03b')]=result
        reports[key]=report
    Path('proof/crossover.json').write_text(json.dumps(reports))
    Path('proof/cross-scores.json.gz').write_bytes(gzip.compress(json.dumps(scores).encode(),mtime=0))

if sys.argv[1]=='build':
    build()
else:
    assert sys.argv[1]=='replay'
    replay()
