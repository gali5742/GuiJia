"""Run the unchanged transfer evaluator on this sealed panel, then export actual token activations."""
import json
import runpy
from pathlib import Path

here = Path(__file__).resolve().parent
old = here.parent / 'liuyao-role-transfer-v01'
copy = here / '_replay.py'
assert copy.read_bytes() == (old / 'evaluate.py').read_bytes()
ctx = runpy.run_path(str(copy))
rows = ctx['rows']
assert len(rows) == 3040
for seed in ctx['cal']['seeds']:
    state = ctx['states'][f'TokenRole/{seed}']
    for row, (count, token, roles) in zip(rows, ctx['predict'](state), strict=True):
        assert roles == row['rolesBySeed'][seed] and count == row['scores'][seed]['count']
        assert all(row['scores'][seed][name] == ctx['second']([token[i] for i in ids])
                   for name, ids in row['ids'].items())
        row.setdefault('tokenScores', {})[seed] = {i: token[i] for i in row['ids']['top4']}
Path('out/intermediate.json').write_text(json.dumps(rows, ensure_ascii=False))
