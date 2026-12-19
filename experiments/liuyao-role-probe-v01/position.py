"""Post-hoc position control. Read only sealed labels and role scores."""
import gzip
import json
from collections import Counter, defaultdict
from pathlib import Path

source=Path(__file__).resolve().parent/'outputs'
def read(name):
    return json.loads(gzip.decompress((source/(name+'.json.gz')).read_bytes()))

panels=read('panels')
summary={}
for panel in ['train','cal','test','mirror']:
    rows=panels[panel]
    patterns=Counter()
    groups=defaultdict(list)
    index=[]
    for i,row in enumerate(rows):
        marks=row.get('roles',[])
        if not marks:
            continue
        assert marks==sorted(marks)
        pattern=''.join(str(mark[2]) for mark in marks)
        patterns[pattern]+=1
        if pattern in ('01','10'):
            assert not row['multi']
            groups[pattern].append(len(index))
        index.extend((i,mark[2]) for mark in marks)
    result=dict(patterns=patterns,positions=len(index))
    summary[panel]=result
    if panel=='train':
        continue
    roles=read(panel+'-roles')
    assert index==list(zip(roles['index'],roles['labels'],strict=True))
    stats={}
    for pattern,starts in groups.items():
        values={'n':len(starts),'last':len(starts) if pattern=='01' else 0}
        for key,scores in roles['scores'].items():
            correct=pattern.index('1')
            values[key]=sum(scores[i+correct]>scores[i+1-correct] for i in starts)
        stats[pattern]=values
    result['ordered']=stats
Path('out/position.json').write_text(json.dumps(summary,indent=2))
print(summary)
