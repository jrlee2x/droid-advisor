"""Build the self-contained personal checklist from the verified roster and project portraits."""
from pathlib import Path
import json, base64
from collections import Counter

folder = Path(__file__).resolve().parent
assets = folder.parents[1] / 'rebirth-chart-site' / 'assets'
data = json.loads((folder / 'verified.json').read_text(encoding='utf-8'))
book, recipes, rarity = (data[k] for k in ('book','recipes','rarity'))
assert len(book)==101 and len(recipes)==28 and len(rarity)==73
assert set(book)==set(recipes)|set(rarity)
assert all(len(r)==3 and set(r)<=set(rarity) for r in recipes.values())
assert len(Counter(n for row in recipes.values() for n in row))==38
catalog = json.loads((assets / 'all-droid-income.json').read_text(encoding='utf-8'))['droids']
data['fusionRarity'] = {r['name'].upper():r['rarity'].title() for r in catalog if r['kind']=='FUSION'}
assert set(data['fusionRarity'])==set(recipes)
data['portraits']={}
for name in book:
    file = assets / 'portraits' / (name.lower().replace(' ','-')+'.webp')
    data['portraits'][name] = base64.b64encode(file.read_bytes()).decode('ascii')
doc=(folder/'planner.template.html').read_text(encoding='utf-8')
for key,src in [('STYLE','planner.css'),('LOGIC','planner.js')]:
    doc=doc.replace('<!--'+key+'-->',(folder/src).read_text(encoding='utf-8'))
doc=doc.replace('<!--DATA-->',json.dumps(data,separators=(',',':')))
target=folder/'Scourge-Fusion-Checklist.html'
if target.exists() and 'id="data"' in target.read_text(encoding='utf-8') and not (folder/'fusion-only-original.html').exists():
    (folder/'fusion-only-original.html').write_bytes(target.read_bytes())
assert not any('<!--'+key+'-->' in doc for key in ('DATA','LOGIC','STYLE'))
target.write_text(doc,encoding='utf-8')
print(f"Built {target.name}, {target.stat().st_size:,} bytes with {len(book)} embedded portraits.")
