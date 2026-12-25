"""One-time import of the offline planner into the existing chart site."""
from pathlib import Path
import json,re
root=Path(__file__).resolve().parents[2]
site=root/'rebirth-chart-site'
src=root/'artifacts'/'scourge-index-2026-12-24'
def read(f): return f.read_text(encoding='utf-8')
def write(name,data): (site/name).write_text(data,encoding='utf-8',newline='\n')
data=json.loads(read(src/'verified.json'))
recipes=json.loads(read(site/'assets/fusion-recipes.json'))['recipes']
assert {r['output']:sorted(r['ingredients']) for r in recipes}=={n:sorted(parts) for n,parts in data['recipes'].items()}
data['fusionRarity']={r['output']:r['rarity'].title() for r in recipes}
for name in data['book']:
    assert (site/'assets'/'portraits'/(name.lower().replace(' ','-')+'.webp')).is_file()
version='scourge-20261224'
base=read(site/'index.html')
nav=base[base.index('      <header class="site-bar">'):base.index('        <a class="download"')]
nav=nav.replace(' aria-current="page"','').replace('href="/scourge"','href="/scourge" aria-current="page"')
nav+='''        <button id="import" class="download" type="button" title="Load your saved Scourgedex JSON file">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m-5 5 5-5 5 5M4 15v5h16v-5"/></svg>
          Load backup
        </button>
      </header>
'''
html=read(src/'planner.template.html')
html=html.replace('<style><!--STYLE--></style>',f'''<meta name="theme-color" content="#07111f">
<meta name="description" content="Track all 101 Scourgedex entries. See the blueprints for missing droids, plan your Scourge fusions and check which extras you can sell.">
<link rel="icon" href="/assets/droid-advisor-logo.png">
<link rel="stylesheet" href="/styles.css?v=v142-20261206">
<link rel="stylesheet" href="/chart-ui.css?v={version}">
<link rel="stylesheet" href="/scourge.css?v={version}">''')
html=html.replace('<body><main>','<body><main>\n'+nav+'<div id="tracker">')
html=html.replace('<div class="brand">Droid Advisor <i></i> Collection</div>','<div class="planner-tag">Droid Tycoon <i></i> 101 droids</div>')
html=html.replace('<nav aria-label="Checklist views">','<nav class="planner-tabs" aria-label="Checklist views">')
html=html.replace('class="guide"','class="planner-guide"')
html=html.replace(' · <button class="link" id="import">Load backup</button>','')
html=html.replace('<footer>','''<footer>
 <p>Moving from the offline checklist or another device? Choose <b>Save backup</b> there, then <b>Load backup</b> here. Your progress stays in this browser.</p>''')
html=html.replace('</main>','</div></main>').replace('<!--DATA-->',json.dumps(data,indent=2))
html=html.replace('<script><!--LOGIC--></script>',f'<script src="/scourge.js?v={version}"></script>')
write('scourge.html',html)
css=read(src/'planner.css')
css=css.replace('html{background:#07111e;scroll-padding-top:74px;scrollbar-gutter:stable}','html{scroll-behavior:auto;scroll-padding-top:74px}')
css=re.sub(r'body\{margin:0;[^\n]+\nmain\{[^\n]+', '''#tracker{font-size:15px;line-height:1.43;color:var(--ink);padding:30px 0 20px}
#tracker h2{text-transform:none}
#tracker footer{display:block}
#tracker footer p{margin:0 0 10px}
.site-bar #import{font-family:inherit;white-space:nowrap}
.site-bar #import:hover{background:#ffb242}''',css)
css=css.replace('main{padding:21px 16px}', '#tracker{padding:21px 0}').replace('main{padding:17px 12px}', '#tracker{padding:17px 0}').replace('main{padding-inline:9px}','')
css=css.replace('.brand','.planner-tag').replace('.guide','.planner-guide').replace('img{','img[data-portrait]{')
css=re.sub(r'\bnav\b','.planner-tabs',css)
css=re.sub(r'\bheader\b','#tracker header',css)
css=css.replace('html,body{color-scheme:light;', '.site-bar{display:none!important}html,body{color-scheme:light;')
css=css.replace('grid-template-columns:repeat(3,minmax(0,1fr))','grid-template-columns:repeat(3,minmax(0,1fr))')
css+='''
@media(min-width:1350px){.book-cards,.tiles{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media(min-width:761px) and (max-width:840px){.site-bar #import{padding-inline:10px}}
@media(max-width:380px){.site-bar #import{font-size:.76rem;padding-inline:8px}}
@media(max-width:360px){.site-bar #import svg{display:none}}
'''
write('scourge.css',css)
js=read(src/'planner.js').replace(',portraits}=JSON.parse','}=JSON.parse')
js=js.replace("img.src='data:image/webp;base64,'+portraits[img.dataset.portrait];","""img.loading='lazy';
  img.decoding='async';
  img.src='/assets/portraits/'+img.dataset.portrait.toLowerCase().replaceAll(' ','-')+'.webp?v=scourge-20261224';""")
js=js.replace("'nav button'","'.planner-tabs button'")
js=js.replace('function recalc(){','function recalc(persist=true){').replace('\n save();\n','\n if(persist)save();\n')
js+="""
// A second tab or a restored history entry may have an older copy of the checklist.
function refreshProgress(){
  try{
    const saved=localStorage.getItem(key);
    if(!saved||saved===JSON.stringify(state))return;
    load(JSON.parse(saved));
    $('undo-line').hidden=true;
    recalc(false);render();
  }catch{ /* The checklist still works in memory when storage is disabled. */ }
}
window.addEventListener('storage',event=>{if(event.key===key)refreshProgress()});
window.addEventListener('pageshow',event=>{if(event.persisted)refreshProgress()});
"""
write('scourge.js',js)
