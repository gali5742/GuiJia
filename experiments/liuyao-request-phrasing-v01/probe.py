"""Post-hoc check of the jointly changing frame and aspect/modality on the same 80 families."""
import gzip
import json
from pathlib import Path
import subprocess
from statistics import mean

here = Path(__file__).resolve().parent
inputs = here/'outputs'
prior = here.parent/'liuyao-full-objectives-v01/outputs'
out = Path('out')
def load(path):
    return json.loads(gzip.decompress(path.read_bytes()))

source = load(inputs/'grid.json.gz')
history = load(inputs/'scores.json.gz')
cuts = json.loads((prior/'calibration.json').read_bytes())['cuts']
texts = {}
rows = []
pairs = []
def add(row):
    if row['text'] not in texts:
        texts[row['text']] = len(rows)
        rows.append({**row,'index':len(rows)})
    return texts[row['text']]

# Replay every original control with the unmodified scoring harness.
for row in source['rows']:
    if row['original']:
        add(row)

frames = ['算{}','就按{}来算','假定{}']
forms = ['能','能够','可以','已经']
for pair in source['pairs']:
    if pair['group']!='condition' or any(pair[k]!='test' for k in ('assume','ask','link','tail')):
        continue
    one,two = (source['rows'][pair[key]] for key in ('left','right'))
    p = pair['family'].split('-',1)[1]
    who = two['slots'][0].removesuffix(p)
    assert who and who+p==two['slots'][0]
    prefix = f'就按{who}能{p}来算'
    assert one['text'].startswith(prefix)
    tail = one['text'][len(prefix):]
    right = add(two)
    for frame in frames:
        for form in forms:
            text = frame.format(who+form+p)+tail
            left = add(dict(text=text,slots=one['slots'],original=None))
            pairs.append(dict(frame=frame,form=form,left=left,right=right,family=pair['family']))

assert len(pairs)==960 and len({r['family'] for r in pairs})==80
payload = json.dumps(dict(rows=rows,pairs=pairs),ensure_ascii=False).encode()
(out/'grid.json.gz').write_bytes(gzip.compress(payload,mtime=0))
subprocess.run(['node',str(here/'score.mjs')],check=True)
records = load(out/'scores.json.gz')
common = [row for row in source['rows'] if row['text'] in texts]
for old in common:
    assert records[texts[old['text']]]['s']==history[old['index']]['s']
report = {'common':len(common),'table':{}}
for frame in frames:
    for form in forms:
        group=[p for p in pairs if p['frame']==frame and p['form']==form]
        table=report['table'][frame+form]={}
        for k in ['base',*cuts]:
            t=cuts[k]['t'] if k!='base' else .5
            x=[records[p['left']]['s'][k] for p in group]
            y=[records[p['right']]['s'][k] for p in group]
            table[k]=dict(n=len(group),single=mean(x),multi=mean(y),release=sum(a<t for a in x),
                          ordered=sum(a<b for a,b in zip(x,y)),both=sum(a<t<=b for a,b in zip(x,y)))
for name in ('grid.json.gz','snapshot.json','scores.json.gz','vectors.bin.gz'):
    (out/name).rename(out/('probe-'+name))
(out/'probe.json').write_text(json.dumps(report,ensure_ascii=False))
