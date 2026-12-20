"""Post-unblinding audit. Read only sealed rows, scores and calibration decisions."""
from collections import Counter,defaultdict
from pathlib import Path
import gzip
import json
import sys

here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent/'liuyao-full-objectives-v01'))
from legacy import norm

root=here/'outputs'
def read(name):
    return json.loads(gzip.decompress((root/(name+'.json.gz')).read_bytes()))

panels=read('panels')
scores=read('decisions')
cal=json.loads((root/'calibration.json').read_bytes())
new=panels['test']+panels['written']+panels['control']
pool={'train':panels['train'],'cal':panels['cal'],'fresh':new,
      'hist':panels['hist'],'phrasing':panels['phrasing']}
unique={}
for name,rows in pool.items():
    unique[name]={norm(r['text']) for r in rows}
summary={name:dict(rows=len(rows),distinct=len(unique[name]),
                   overlaps={k:len(unique[name]&values) for k,values in unique.items() if k!=name})
         for name,rows in pool.items()}

def counts(rows,key,cut):
    multi=[r for r in rows if r['multi']]
    single=[r for r in rows if not r['multi']]
    return dict(multi=len(multi),single=len(single),miss=sum(r['s'][key]<cut for r in multi),
                release=sum(r['s'][key]<cut for r in single))

hist=scores['hist']
blocks={}
for name,start,end in [('early',0,3310),('objectives',3310,4010),('balance',4010,4750),
                       ('probe',4750,5310),('position',5310,6070)]:
    rows=hist[start:end]
    assert len(rows)==end-start
    blocks[name]={k:counts(rows,k,.5 if k=='base' else cal['cuts'][k]['t']) for k in rows[0]['s']}

# Two known, distinct results. Exclude the field containing the answer from score construction.
def frame_summary(panel,rows):
    roles=read(panel+'-roles')
    assert roles['ids']==[r['id'] for r in rows]
    by_frame=defaultdict(list)
    for i in range(0,len(rows),2):
        by_frame[rows[i]['variant'].split('-')[0]].append(i)
    result={}
    for frame,indices in by_frame.items():
        result[frame]={}
        for key,values in roles['scores'].items():
            auto=cal['dual']['cuts'][key]['t']
            direct=cal['dual']['cuts']['direct-'+key]['t']
            report=Counter()
            for i in indices:
                a,b=rows[i:i+2]
                x,y,u,v=values[2*i:2*i+4]
                main,other=(x,y) if roles['labels'][2*i] else (y,x)
                report['pairs']+=1
                report['ranked']+=main>other
                report['roles']+=other<.5<=min(main,u,v)
                report['globalAction']+=a['s'][key]<cal['cuts'][key]['t']<=b['s'][key]
                for method,left,right,t in [('auto',a['s'][key],b['s'][key],auto),
                        ('direct',min(x,y),min(u,v),direct),('defaultDirect',min(x,y),min(u,v),.5)]:
                    report[method+'Miss']+=right<t
                    report[method+'Release']+=left<t
                    report[method+'Both']+=left<t<=right
            result[frame][key]=report
    return result
results=dict(material=summary,history=blocks,fresh=frame_summary('test',scores['fresh']),
             previous=frame_summary('hist',hist[5310:5950]))
Path('out/audit.json').write_text(json.dumps(results,indent=2))
