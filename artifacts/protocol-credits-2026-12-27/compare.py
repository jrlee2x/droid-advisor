from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.request import urlopen, Request
import hashlib,json,time,sys
out=Path(__file__).resolve().parent
site=out.parents[1]/'rebirth-chart-site'
base='https://droid-advisor-rebirth-chart.vercel.app'
phase=sys.argv[1]
def sha(data): return hashlib.sha256(data).hexdigest()
files={f.relative_to(site).as_posix():sha(f.read_bytes()) for f in site.rglob('*') if f.is_file() and '.vercel' not in f.parts and f.name not in ('.gitignore','vercel.json')}
if phase=='changes':
    old=json.loads((out/'before.json').read_text())
    print('Changed', [n for n,h in files.items() if old.get(n)!=h], 'removed', sorted(set(old)-set(files)))
    sys.exit()
if phase=='changed-live':
    old=json.loads((out/'before.json').read_text())
    files={n:h for n,h in files.items() if old.get(n)!=h}
def check(name):
    url='/' if name=='index.html' else '/'+name.removesuffix('.html')
    if not name.endswith('.html'):url+='?v=credits-20261227'
    for i in range(3):
        try:
            with urlopen(Request(base+url,headers={'User-Agent':'DroidAdvisor-Website-Verification'}),timeout=25) as res:
                return name,sha(res.read())
        except Exception as exc:
            if i==2:return name,str(exc)
            time.sleep(1)
with ThreadPoolExecutor(max_workers=10) as pool:
    remote=dict(pool.map(check,files))
(out/(phase+'.json')).write_text(json.dumps(remote,indent=2))
bad=[n for n,h in files.items() if remote[n]!=h]
print(phase,len(remote),'checked',len(bad),'mismatches',bad)
if phase!="before": assert not bad

