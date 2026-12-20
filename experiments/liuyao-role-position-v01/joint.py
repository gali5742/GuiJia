"""Retrospective diagnostics on the sealed role scores. No model inference or threshold export."""
import gzip
import json
from pathlib import Path
from collections import Counter,defaultdict

out=Path(__file__).resolve().parent/'outputs'
def locked(name):
    return json.loads(gzip.decompress((out/(name+'.json.gz')).read_bytes()))

rows=locked('decisions')['fresh']
roles=locked('test-roles')
cuts=json.loads((out/'calibration.json').read_bytes())['cuts']
check=json.loads((out/'transitions.json').read_bytes())['all']
assert roles['index']==[i for i in range(len(rows)) for _ in range(2)]
assert roles['labels']==[p[2] for r in rows for p in r['roles']]

def evaluate(records):
    counts=Counter()
    sweep=defaultdict(int)
    for main,other,m1,m2,action in records:
        counts['n']+=1
        state=('both' if other>=.5 else 'main') if main>=.5 else ('other' if other>=.5 else 'neither')
        counts['single_'+state]+=1
        counts['multi_'+str(int(m1>=.5)+int(m2>=.5))]+=1
        ceiling=min(main,m1,m2)
        ranked=main>other
        counts['singleRank']+=ranked
        counts['pairRank']+=min(main,other)<min(m1,m2)
        counts['jointFeasible']+=other<ceiling
        counts['allFour']+=other<.5<=ceiling
        counts['readBothAtHalf']+=min(main,other)<.5<=min(m1,m2)
        counts['rankedBoth']+=ranked and state=='both'
        counts['rankedNeither']+=ranked and state=='neither'
        counts['rankedMain']+=ranked and state=='main'
        if action is not None:
            counts['feasibleAndAction']+=other<ceiling and action
            counts['allFourAndAction']+=other<.5<=ceiling and action
        # Four roles right on a pair iff the cut belongs to (other, ceiling].
        if other<ceiling:
            sweep[other]+=1
            sweep[ceiling]-=1
    current=best=0
    for boundary in sorted(sweep):
        current+=sweep[boundary]
        best=max(best,current)
    assert current==0
    counts['bestSharedFour']=best
    assert counts['allFour']<=best<=counts['jointFeasible']<=counts['singleRank']
    return counts

summary={}
for key,values in roles['scores'].items():
    groups=defaultdict(list)
    for i in range(0,len(rows),2):
        one,many=rows[i:i+2]
        assert one['family']==many['family'] and not one['multi'] and many['multi']
        active=roles['labels'][2*i:2*i+2].index(1)
        assert roles['labels'][2*i+2:2*i+4]==[1,1]
        p,q=values[2*i:2*i+2]
        left,right=values[2*i+2:2*i+4]
        action=None
        if key in cuts:
            action=one['s'][key]<cuts[key]['t']<=many['s'][key]
        record=([p,q][active],[p,q][1-active],left,right,action)
        for name in ('all',one['variant'].split('-')[0],f'active{active}'):
            groups[name].append(record)
    summary[key]={name:evaluate(records) for name,records in groups.items()}
    if key in cuts:
        prior=check[key]['allRolesVsPair']
        assert summary[key]['all']['allFour']==prior['both']+prior['roleOnly']
        assert summary[key]['all']['allFourAndAction']==prior['both']
Path('out/joint.json').write_text(json.dumps(summary,indent=2))
