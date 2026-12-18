"""Hold the original arm capture fixed across four x64 runner assignments."""
import hashlib
import json
from pathlib import Path
import runpy
import sys
import os

slot=sys.argv[2]
script=Path(__file__).with_name('ffn.py')
ctx=runpy.run_path(str(script))
report=ctx['report']
assert report['cpu']=='x86_64'
report['run']=os.environ['GITHUB_RUN_ID']
report['armRun']='50190349952'
report['capture']=hashlib.sha256(Path('aarch64.npz').read_bytes()).hexdigest()
report['model']=next(s.split(':',1)[1].strip() for s in Path('/proc/cpuinfo').read_text().splitlines()
                     if s.startswith('model name'))
Path('out/fixed-'+slot+'.json').write_text(json.dumps(report,allow_nan=False))
