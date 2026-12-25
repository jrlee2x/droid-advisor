from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import urllib.request, hashlib, json, sys, time
site=Path('rebirth-chart-site')
base='https://droid-advisor-rebirth-chart.vercel.app'
files=[p for p in site.rglob('*') if p.is_file() and '.vercel' not in p.parts and ('assets' in p.parts or p.suffix in ('.html','.js','.css'))]
mode=sys.argv[1]
if mode=='before':
    files=[p for p in files if not p.name.startswith("rebirth") and "rebirth" not in p.name and p.name not in {"script.js","index.html","quick-download.js"}]
def verify(p):
    rel=p.relative_to(site).as_posix()
    route='/' if rel=='index.html' else '/'+rel.removesuffix('.html') if rel.endswith('.html') else '/'+rel
    request=urllib.request.Request(base+route+'?v=direct-20261222',headers={'User-Agent':'DroidAdvisor-Website-Verification'})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request,timeout=18) as response:
                body=response.read()
                actual=hashlib.sha256(body).hexdigest()
                expected=hashlib.sha256(p.read_bytes()).hexdigest()
                return {'file':rel,'status':response.status,'match':expected==actual,'sha256':actual,'bytes':len(body)}
        except Exception as e:
            if attempt == 2: return {'file':rel,'match':False,'error':str(e)}
            time.sleep(.5)
with ThreadPoolExecutor(max_workers=12) as pool: results=list(pool.map(verify,files))
diff=[r for r in results if not r['match']]
report={'base':base,'files_verified':len(results),'all_match':not diff,'files':results}
Path(f'artifacts/direct-uses-2026-12-22/{mode}-asset-verification.json').write_text(json.dumps(report,indent=2))
print(json.dumps({k:v for k,v in report.items() if k!='files'}),diff[:6])

