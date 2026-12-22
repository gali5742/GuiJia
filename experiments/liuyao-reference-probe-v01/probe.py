"""Fit on the training slice only, then replay one sealed probe set in a fresh process."""
import gzip, hashlib, json, os, sys
from pathlib import Path
import numpy as np
import torch
import torch.nn.functional as F

torch.set_num_threads(1)
torch.use_deterministic_algorithms(True)
here=Path(__file__).resolve().parent
source=here/'outputs'
previous=here.parent/'liuyao-scope-learning-v01'/'outputs'
out=Path('proof')

def read(p):
    raw=p.read_bytes()
    return json.loads(gzip.decompress(raw) if p.suffix=='.gz' else raw)

def dump(name,data):
    raw=json.dumps(data,ensure_ascii=False,allow_nan=False,separators=(',',':')).encode()
    (out/name).write_bytes(gzip.compress(raw,mtime=0) if name.endswith('.gz') else raw)

def hashfile(p):
    with p.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()

snap=read(source/'snapshot.json')
old=read(previous/'lock.json')
path=Path('cache/cache/tokens.bin')
assert hashfile(path)==snap['raw']
assert hashfile(source/'alignment.json.gz')==snap['alignment']
assert hashfile(previous/'heads.pt')==old['weights']
assert snap['encoder']==read(previous/'snapshot.json')['encoder']
payload=gzip.decompress((source/'panels.json.gz').read_bytes())
assert hashlib.sha256(payload).hexdigest()==snap['panels']
panels=json.loads(payload)
alignment=read(source/'alignment.json.gz')
raw=np.memmap(path,mode='r',dtype='<f4',shape=(snap['tokens'],512))
weights=torch.load(previous/'heads.pt',weights_only=True,map_location='cpu')
seeds=[103,271,811]
heads=[a+'/'+str(s) for a in ('BSI','LSI') for s in seeds]

def clause_bounds(text):
    # Tested grammar only: locate the segment with both questions using punctuation.
    chunks=text.split('。')
    assert len(chunks)==2
    main,=[j for j,t in enumerate(chunks) if t.count('能否')==2]
    a,b=chunks[main].split('，')
    start=1 if main==0 else len(chunks[0])+2
    last=start+len(a)+1+len(b)
    cue=(last+1,len(text)+1) if main==0 else (1,len(chunks[0])+1)
    return [(start,start+len(a)),(start+len(a)+1,last),cue]

def features(panel):
    rows=panels[panel]
    align=[x for x in alignment if x[0]==panel]
    assert len(rows)==len(align)
    f={k:[] for k in ['event','clause','cue','whole']+heads+['cue_'+k for k in heads]}
    replay={k:[] for k in heads}
    for r,(_,identity,i,n,marks) in zip(rows,align,strict=True):
        assert r['id']==identity and len(marks)==3 and n==len(r['text'])+2
        auto=clause_bounds(r['text'])
        gold=[tuple(m[:2]) for m in marks]
        assert auto[2]==gold[2]
        x=raw[i:i+n]
        f['whole'].append(x.mean(0,dtype=np.float64))
        for k,ranges in [('event',gold[:2]),('cue',auto[2:]),('clause',auto[:2])]:
            f[k].append(np.stack([x[a:b].mean(0,dtype=np.float64) for a,b in ranges]))
        factor=np.sqrt(512)/np.linalg.norm(f['whole'][-1])
        xx=torch.from_numpy(x*np.float32(factor))
        for k in heads:
            state=weights[k]
            def layer(v,name):
                return F.linear(v,state[name+'.weight'],state[name+'.bias'])
            h=layer(xx,'shared').tanh()
            events=torch.stack([h[a:b].mean(0) for a,b in gold[:2]])
            f[k].append(events.numpy())
            a,b=auto[2]
            f['cue_'+k].append(h[a:b].mean(0).numpy())
            if panel=='test':
                roles=layer(events,'role').flatten().tolist()
                p=layer(h.mean(0),'count').sigmoid().item()
                replay[k].append([*roles,p])
    f={k:np.asarray(v,dtype=np.float64) for k,v in f.items()}
    f['cue']=f['cue'][:,0]
    return f,replay

def unit(x):
    return x/np.maximum(np.linalg.norm(x,axis=-1,keepdims=True),1e-12)

def fit(x,y):
    x=unit(x)
    mu=x.mean(0)
    y0=y.mean(0)
    X=x-mu
    w=np.linalg.solve(X.T@X+.1*np.eye(X.shape[1]),X.T@(y-y0))
    return [w.tolist(),np.asarray(y0-mu@w).tolist()]

def pred(model,x):
    w,b=model
    return unit(x)@np.asarray(w)+b

def flat(x):
    return x.reshape(-1,x.shape[-1])

def concat(f):
    # The same cue, no index feature, is supplied to each event.
    return np.concatenate((unit(f['event']),np.repeat(unit(f['cue'])[:,None,:],2,1)),axis=2)

def train():
    f,_=features('train')
    rows=panels['train']
    singles=np.array([not r['multi'] for r in rows])
    y=np.array([[1-2*r['idx'],r['act'],1-2*r['target']] for r in rows],float)[singles]
    assert len(y)==1280 and np.array_equal(y[:,0]*y[:,1],y[:,2])
    assert np.array_equal(y.T@y,1280*np.eye(3))
    pos=np.tile([1.,-1.],len(rows))
    role=(y[:,2,None]*np.array([[1.,-1.]])).flatten()
    models={}
    for k in ['cue','whole']+['cue_'+name for name in heads]:
        models[k]=fit(f[k][singles],y)
        models[k+'_multi']=fit(f[k],np.where(singles,-1.,1.))
    for k in ['event','clause']+heads:
        models['pos_'+k]=fit(flat(f[k]),pos)
    models['role']=fit(flat(f['event'][singles]),role)
    models['add']=fit(flat(concat(f)[singles]),role)
    dump('probes.json.gz',models)
    dump('lock.json',dict(source=os.environ['GITHUB_SHA'],run=os.environ['GITHUB_RUN_ID'],
        sha=hashfile(out/'probes.json.gz'),raw=snap['raw'],old=old['weights'],
        n=len(rows),single=len(y),code=hashfile(Path(__file__))))
    print('locked',len(models),'fixed ridge probes')

def predict(models,f):
    out={}
    for k in ['cue','whole']+['cue_'+name for name in heads]:
        out[k]=pred(models[k],f[k])
        out[k+'_multi']=pred(models[k+'_multi'],f[k])
    for k in ['event','clause']+heads:
        out['pos_'+k]=pred(models['pos_'+k],f[k])
    out['role']=pred(models['role'],f['event'])
    out['add']=pred(models['add'],concat(f))
    return out

def evaluate():
    lock=read(out/'lock.json')
    assert lock['code']==hashfile(Path(__file__)) and lock['sha']==hashfile(out/'probes.json.gz')
    assert lock['raw']==snap['raw'] and lock['old']==old['weights']
    models=read(out/'probes.json.gz')
    f,rep=features('test')
    a=predict(models,f)
    again=predict(models,f)
    flipped={k:(v[:,::-1].copy() if v.ndim==3 else v) for k,v in f.items()}
    rev=predict(models,flipped)
    for name,values in a.items():
        assert np.isfinite(values).all() and np.array_equal(values,again[name])
        expected=values[:,::-1] if values.ndim==2 and values.shape[1]==2 else values
        assert np.allclose(expected,rev[name],rtol=0,atol=1e-10)
        assert np.array_equal(expected>=0,rev[name]>=0)
    dump('scores.json.gz',dict(probes={k:v.tolist() for k,v in a.items()},heads=rep,
        ids=[r['id'] for r in panels['test']]))
    print('Repeated and reversed candidates verified',len(a),len(panels['test']))

if __name__=='__main__':
    {'fit':train,'evaluate':evaluate}[sys.argv[1]]()
