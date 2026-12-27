'use strict';
// Run with node artifacts/sections-2026-12-22/check_sections.cjs BASE_URL LABEL. Only the reviewed fixture supplies game facts.
const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const ref = require('../../tests/fixtures/update-v1.42.json');
const root = new URL(process.argv[2] || 'http://127.0.0.1:8765/');
const label = process.argv[3] || 'local';
assert.match(label, /^[\w.-]+$/);
const out = __dirname;
const file = suffix => path.join(out, label + '-' + suffix);
const clean = value => value.replace(/\s+/g, ' ').trim().toUpperCase();
const normalize = name => ({'MONO-WALKER':'MONO-WLKR', 'OPTI-STRIKE':'OPTI-STRK'})[name] || name;
const recipes = new Map(ref.recipes.map(r => [r.name, r.inputs.map(normalize)]));
const variants = ['DEFAULT','GOLD','DIAMOND','RAINBOW','BESKAR','GALACTIC','STELLAR','KYBER','KYBER_GREEN','KYBER_BLUE','KYBER_PURPLE','KYBER_YELLOW','SCOURGE'];
function oracle(p) {
  const targets = ref.cycles[p].flatMap(row => row.requiredDroids.map(slot =>
    ({name:normalize(slot.droidName), rank:row.to, quality:slot.variant})));
  const direct = name => targets.filter(t => t.name === name);
  const covers = name => targets.filter(t => recipes.get(name)?.includes(t.name));
  const uses = name => targets.filter(t => recipes.get(t.name)?.includes(name));
  // Only a specifically required fusion is listed, although once owned it also covers components.
  const through = limit => {
    const eligible = new Set(targets.filter(t=>t.rank<=limit).flatMap(t=>[t.name,...(recipes.get(t.name)||[])]));
    return new Map([...eligible].map(name=>{
      const regular = direct(name).filter(t=>t.rank<=limit);
      const fusion = uses(name);
      const coverage = regular.length ? covers(name).filter(t=>t.rank>regular[0].rank) : [];
      return [name, {fusion, coverage, directLast:regular.at(-1)?.rank, last:Math.max(...regular.concat(fusion.filter(t=>t.rank<=limit)).map(t=>t.rank)),
        quality:variants[Math.max(0,...regular.map(t=>variants.indexOf(t.quality)))].replace('DEFAULT','BASE')}];
    }));
  };
  return {targets, direct, uses, covers, through};
}
function finish(quality) {
  return quality.replace('DEFAULT','BASE').replace('_',' ') + (['KYBER_BLUE','KYBER_PURPLE'].includes(quality) ? '+' : '');
}
const report = {base:root.href, devices:[], widths:[], screenshots:[], downloads:[], errors:[]};
function listen(page) {
  page.setDefaultTimeout(60000);
  page.on('pageerror',e=> report.errors.push(e.message));
  page.on('response',r=>{ if(r.status()>=400) report.errors.push(r.status()+' '+r.url()); });
  page.on('requestfailed',r=>{ const msg=r.failure()?.errorText; if(!msg?.includes('ABORTED')) report.errors.push(msg+' '+r.url()); });
}
async function capture(page,name) {
  await page.waitForFunction(()=>[...document.images].every(img=>{
    const rect=img.getBoundingClientRect();
    return !img.checkVisibility() || !rect.width || !rect.height || rect.top>=innerHeight || rect.bottom<=0 || (img.complete&&img.naturalWidth>0);
  }),null,{timeout:120000}).catch(async error=>{
    console.log('Unloaded in view',await page.evaluate(()=>[...document.images].filter(i=>i.checkVisibility()&&i.getBoundingClientRect().top<innerHeight&&i.getBoundingClientRect().bottom>0&&!i.naturalWidth).map(i=>[i.outerHTML,i.getBoundingClientRect().toJSON(),i.complete])));
    throw error;
  });
  await page.evaluate(async () => {
    const visible = [...document.images].filter(img => {
      const box = img.getBoundingClientRect();
      return img.checkVisibility() && box.width && box.height && box.top < innerHeight && box.bottom > 0;
    });
    await Promise.all(visible.map(img => img.decode()));
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  await page.screenshot({path:file(name+'.png'),animations:'disabled'});
  report.screenshots.push(name+'.png');
}

const locatorRange='#rank-results details.rank-range';
const locatorPath='#rank-results details.path-group';
const infoIds=['quick-lists','nova-heading','scourge-heading','app-release-heading'];
const center=loc=>loc.evaluate(el=>el.scrollIntoView({behavior:'instant',block:'center'}));
const frames=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
const isOpen=loc=>loc.evaluate(el=>el.open);
const shown=page=>page.locator('#rank-results .rank-card:visible').count();
const getInfo=(page,id)=>page.locator('details#'+id);
const summary=details=>details.locator(':scope > summary');
async function act(el,touch,key='Enter') {
  await el.waitFor({state:'visible'});
  await center(el);
  if(touch) await el.tap({timeout:7500});
  else { await el.focus(); await el.press(key); }
  await frames(el.page());
}
async function ready(page,url) {
  await page.goto(new URL(url,root).href,{waitUntil:'domcontentloaded',timeout:90000});
  // Closed native details hide their children. Presence in the DOM signals chart readiness.
  await page.locator('#rank-results .rank-card').first().waitFor({state:'attached'});
  await page.locator('#quick-max-rank:not(:disabled)').waitFor({state:'attached'});
  await frames(page);
}
async function assertLink(page,id) {
  await page.waitForFunction(id=>{
    const target=document.getElementById(id);
    const box=target?.closest('details');
    if(!box?.open || location.hash !== '#'+id) return false;
    const rect=box.querySelector(':scope > summary').getBoundingClientRect();
    return rect.bottom>0 && rect.top<innerHeight && rect.width>0;
  },id,{timeout:8000}).catch(async error=>{
    console.log('Missing anchor', id, await page.evaluate(id=>{
      const target = document.getElementById(id);
      return {hash:location.hash, scroll:scrollY, open:target.open, top:target.querySelector('summary').getBoundingClientRect().top, height:innerHeight, active:document.activeElement.tagName};
    }, id));
    throw error;
  });
  await frames(page);
}
async function deepLinks(page,touch,stats) {
  for(const id of infoIds) {
    const panel=getInfo(page,id);
    const link=page.locator('.quick-jumps [href="#'+id+'"]');
    assert.equal(await panel.count(),1,id+' disclosure');
    for(let i=0;i<2;i++) {
      if(i===1) assert.equal(new URL(page.url()).hash,'#'+id,'same hash before re-click');
      await act(link,touch);
      await assertLink(page,id);
      stats.hashOpens++;
      if(id==='quick-lists') assert(await page.locator('#quick-max-rank').isVisible());
      if(id==='app-release-heading') assert(await panel.locator('a[href$=".exe"]').isVisible());
      if(id==='scourge-heading') assert.match(await panel.innerText(),/Scourge/i);
      if(id==='nova-heading') {
        assert.match(await panel.innerText(),/904/);
        const sub=panel.locator('details').filter({has:page.locator('table')}).first();
        if(await sub.count() && !(await isOpen(sub))) await act(summary(sub),touch);
        assert.equal(await panel.locator('table tbody tr:visible').count(),39);
      }
      await act(summary(panel),touch,'Space');
      assert.equal(await isOpen(panel),false,id+' closed');
    }
  }
}
async function checkDimensions(page,width,state) {
  const leaks=await page.evaluate(()=>{
    const selectors='main, #rank-results, .rank-range, .path-group, .rank-card, .target, .rank-meta, .quick-controls, .quick-card, .quick-grid-wrap, details > summary, .fusion-recipe, .coverage-item';
    const bad=[...document.querySelectorAll(selectors)].filter(el=>{
      if(!el.checkVisibility()||!el.clientWidth) return false;
      return el.scrollWidth>el.clientWidth+1;
    });
    return {root:document.documentElement.scrollWidth-innerWidth, bad:bad.slice(0,4).map(el=>[el.tagName,el.className,el.innerText.slice(0,90),el.clientWidth,el.scrollWidth])};
  });
  assert(leaks.root<=0&&!leaks.bad.length,width+' '+state+' overflow '+JSON.stringify(leaks));
}
async function checkSticky(page,range,touch,stats) {
  // Scroll the extended range past its natural header without searching or clicking off-screen.
  const head=summary(range);
  await range.evaluate(el=>{
    const rect=el.getBoundingClientRect();
    scrollTo({top:scrollY+rect.top+Math.floor(rect.height*0.54),behavior:'instant'});
  });
  await frames(page);
  const point=await head.evaluate(el=>{
    const r=el.getBoundingClientRect();
    const x=r.left+r.width/2, y=r.top+r.height/2;
    return {x,y,top:r.top,bottom:r.bottom,hit:el.contains(document.elementFromPoint(x,y)),
            rangeTop:el.closest('.rank-range').getBoundingClientRect().top,position:getComputedStyle(el).position};
  });
  assert(point.rangeTop<-200&&point.top>=-1&&point.top<120&&point.hit,'Range header inaccessible '+JSON.stringify(point));
  if(touch) await page.touchscreen.tap(point.x,point.y);
  else await page.mouse.click(point.x,point.y);
  await frames(page);
  assert.equal(await isOpen(range),false,'Sticky header failed to collapse');
  assert.equal(await shown(page),0);
  const folded=await head.boundingBox();
  assert(folded&&folded.y>=-1&&folded.y+folded.height<(await page.viewportSize()).height,'Header not visible after collapse');
  stats.sticky=true;
}
async function checkLists(page,p,cap,only,stats) {
  const want=oracle(p).through(cap);
  if(only) for(const [name,data] of want) if(!data.fusion.length) want.delete(name);
  const got=await page.locator('#quick-grid .quick-card > ul > li').evaluateAll(rows=>rows.map(row=>{
    const get=cls=>row.querySelector(cls).textContent.trim();
    return {name:get('.quick-name'),last:get('.quick-last'),variant:get('.quick-quality'), fusions:row.querySelectorAll('.fusion-recipe').length};
  }));
  assert.deepEqual(got.map(row=>row.name).sort(),[...want.keys()].sort(),'Path '+p+' max '+cap+' ingredients='+only);
  for(const item of got) {
    const {last,quality,fusion,directLast}=want.get(item.name);
    const suffix=directLast&&directLast<last ? ' · TO RB'+directLast : '';
    assert.equal(clean(item.variant),(directLast ? finish(quality) : 'INGREDIENT ONLY')+suffix,item.name+' variant');
    assert.equal(item.last,'RB'+last,item.name+' last');
    assert.equal(item.fusions,fusion.length,item.name+' fusion count');
  }
  stats.quickRows+=got.length;
  stats.quickFilters++;
}

async function demo(browser,width) {
  const touch=width<600;
  const page=await browser.newPage({viewport:{width,height:touch?844:1000},hasTouch:touch});
  const stats={width,hashOpens:0,quickRows:0,quickFilters:0};
  report.devices.push(stats);
  listen(page);
  function step(name) { stats.step=name; console.log(width+' '+name); }
  step('closed groups');
  await ready(page,'/');
  const ranges=page.locator(locatorRange), paths=page.locator(locatorPath);
  const expand=page.locator('#rank-expand'), collapse=page.locator('#rank-collapse');
  const search=page.locator('#rank-search');
  const quick=page.locator('details#quick-lists');
  const quickRank=page.locator('#quick-max-rank');
  const only=page.locator('#fusion-only');
  const active=async p=>act(page.locator('[data-view="'+p+'"]'),touch);
  const groupShape=async (groups,n)=>{
    assert.equal(await groups.count(),n);
    const structure=await groups.evaluateAll(els=>els.map(el=>({
      open:el.open,ranks:[...el.querySelectorAll('.rank-card h3')].map(h=>h.textContent)
    })));
    structure.forEach(({open,ranks},i)=>{
      assert.equal(open,false,'group '+i+' starts closed');
      assert.deepEqual(ranks,Array.from({length:10},(_,j)=>'RB'+((i%5)*10+j+1)));
    });
  };
  await groupShape(ranges,5);
  assert.equal(await shown(page),0);
  assert.equal(await isOpen(quick),false);
  assert.equal(await collapse.isDisabled(),true);
  assert.equal(await expand.isEnabled(),true);
  assert.equal(await page.locator('#rank-results .rank-card').count(),50);
  stats.collapsedHeight=await page.locator('#rank-results').evaluate(el=>el.offsetHeight);
  await capture(page,width+'-collapsed');
  await checkDimensions(page,width,'collapsed');
  step('sticky group');
  const range=ranges.nth(1);
  await act(summary(range),touch,'Space');
  assert(await isOpen(range));
  assert.equal(await shown(page),10);
  await checkSticky(page,range,touch,stats);
  await act(expand,touch);
  assert.equal(await shown(page),50);
  assert.equal(await expand.isDisabled(),true);
  stats.expandedHeight=await page.locator('#rank-results').evaluate(el=>el.offsetHeight);
  assert(stats.expandedHeight>stats.collapsedHeight*3);
  await act(collapse,touch);
  assert.equal(await shown(page),0);
  step('path and rank expansion');
  await active('all');
  assert.equal(await paths.count(),6);
  await groupShape(ranges,30);
  assert.equal(await page.locator(locatorPath+'[open]').count(),0);
  const fourth=paths.nth(3);
  await act(summary(fourth),touch);
  assert.equal(await fourth.locator('details.rank-range:visible').count(),5);
  assert.equal(await shown(page),0);
  const late=fourth.locator('details.rank-range').nth(4);
  await act(summary(late),touch);
  assert.equal(await shown(page),10);
  const scrp=page.locator('.rank-card:visible').filter({has:page.locator('h3',{hasText:/^RB44$/})}).locator('.target').filter({has:page.locator('.target-name',{hasText:/^SCRP-R$/})});
  assert.equal(await scrp.count(),1);
  assert.equal(await scrp.locator('.next,.sell').count(),0);
  const coverage=scrp.locator('details.coverage-use');
  assert.match(clean(await summary(coverage).innerText()),/RB46.*R6.*KYBER BLUE\+/);
  await act(summary(coverage),touch);
  assert(await isOpen(coverage));
  assert.equal(await shown(page),10);
  await act(expand,touch);
  assert.equal(await shown(page),300);
  stats.allCards=await shown(page);
  assert(await isOpen(coverage),'Expand all reset optional details');
  assert.equal(await page.locator('#rank-results details.fusion-use[open]').count(),0);
  assert.equal(await isOpen(quick),false);
  // Full desktop and phone layouts with all named targets displayed.
  for(const w of touch?[390,320,360,430,600,768]:[1440,1024,1280,1600,1920]) {
    await page.setViewportSize({width:w,height:touch?844:1000});
    await checkDimensions(page,w,'expanded');
    report.widths.push(w);
  }
  await page.setViewportSize({width,height:touch?844:1000});
  await act(collapse,touch);
  assert.equal(await shown(page),0);
  assert.equal(await page.locator(locatorPath+'[open]').count(),0);
  assert.equal(await page.locator(locatorRange+'[open]').count(),0);
  assert.equal(await page.locator('details.coverage-use[open]').count(),1,'Collapse all reset nested optional details');
  step('rank and name search');
  await search.fill('RB44');
  assert.equal(await shown(page),6);
  assert.equal(await page.locator(locatorPath+'[open]').count(),6);
  assert.equal(await ranges.count(),0);
  assert.deepEqual(await page.locator('.rank-card:visible h3').allTextContents(),Array(6).fill('RB44'));
  await act(collapse,touch);
  assert.equal(await shown(page),0);
  await search.fill('RB46');
  assert.equal(await shown(page),6);
  await search.fill('zzzz-nonexistent');
  assert.equal(await shown(page),0);
  assert(await page.locator('#rank-results .empty').isVisible());
  assert(await expand.isHidden()&&await collapse.isHidden());
  await search.fill('');
  await active(5);
  await search.fill('B2 Heavy');
  assert.deepEqual(await page.locator('.rank-card:visible h3').allTextContents(),['RB11','RB13','RB15']);
  assert(await expand.isHidden()&&await collapse.isHidden());
  const last=page.locator('.rank-card').filter({has:page.locator('h3',{hasText:/^RB15$/})});
  const part=last.locator('.target').filter({has:page.locator('.target-name',{hasText:/^B2 HEAVY$/})});
  const fusion=part.locator('details.fusion-use');
  assert.match(await summary(fusion).innerText(),/fusion only.*RB47/i);
  await act(summary(fusion),touch);
  assert.match(await fusion.locator('.fusion-recipe').innerText(),/ARM-CORE/);
  assert.match(await fusion.locator('.fusion-inputs').innerText(),/2× ARG/);
  await checkDimensions(page,width,'recipe');
  await search.fill('');
  await act(summary(ranges.nth(1)),touch);
  await search.fill('RB44');
  assert.equal(await shown(page),1);
  await search.fill('');
  assert.equal(await shown(page),10,'Clearing search should restore the open range');
  await act(summary(fusion),touch);
  assert(await isOpen(fusion));
  assert.equal(await shown(page),10);
  await center(last);
  await capture(page,width+'-nested-recipe');
  await act(collapse,touch);
  assert.equal(await shown(page),0);
  step('reference jumps and repeated hashes');
  await deepLinks(page,touch,stats);
  step('full quick list and card guide');
  await act(summary(quick),touch);
  const tiers=page.locator('#quick-grid details.quick-card');
  assert.equal(await tiers.count(),5);
  assert.equal(await page.locator('#quick-grid details.quick-card[open]').count(),touch?0:5);
  if (touch) {
    await quick.evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
    await capture(page,width+'-quick-tiers');
    await act(summary(tiers.nth(2)),true);
    assert(await tiers.nth(2).locator('li').first().isVisible());
    assert.equal(await page.locator('#quick-grid details.quick-card[open]').count(),1);
    await act(summary(tiers.nth(2)),true);
  }
  await act(summary(quick),touch);
  const guide=getInfo(page,'card-guide');
  await act(summary(guide),touch);
  assert.equal(await guide.locator('article:visible').count(),4);
  await act(summary(guide),touch);
  step('direct references');
  for (const id of infoIds.slice(1)) {
    await ready(page,'/?path=4#'+id);
    await assertLink(page,id);
    const linkPosition=await getInfo(page,id).evaluate(el=>el.getBoundingClientRect().top);
    assert(linkPosition<(touch?400:800),'Direct anchor below usable viewport: '+id+' '+linkPosition);
  }
  await ready(page,'/?path=4&search=RB44');
  assert.equal(await shown(page),1);
  assert.equal(await page.locator('.rank-card h3').innerText(),'RB44');
  assert.equal(await scrp.count(),1);
  assert.match(await summary(coverage).innerText(),/RB46/);
  await act(summary(coverage),touch);
  assert(await isOpen(coverage));
  step('quick-list state and download');
  await ready(page,'/?path=5&max=38&ingredients=1#quick-lists');
  await assertLink(page,'quick-lists');
  assert.equal(await quickRank.inputValue(),'38');
  assert(await only.isChecked());
  assert.equal(await page.locator('#quick-grid details.quick-card:not([open])').count(),0);
  await checkLists(page,5,38,true,stats);
  const epic=page.locator('#quick-grid details.quick-card.rarity-epic');
  assert(await isOpen(epic));
  const qPart=epic.locator('li').filter({has:page.locator('.quick-name',{hasText:/^B2 HEAVY$/})});
  const qFusion=qPart.locator('details.fusion-use');
  await act(summary(qFusion),touch);
  assert.match(await qFusion.locator('.beyond-limit').innerText(),/Beyond RB38/);
  assert(await isOpen(epic)&&await isOpen(quick));
  await act(summary(epic),touch);
  assert.equal(await isOpen(epic),false);
  assert.equal(await qPart.isVisible(),false);
  await act(only,touch,'Space');
  await checkLists(page,5,38,false,stats);
  assert.equal(await isOpen(epic),false,'Rarity reopened on filter change');
  await quickRank.selectOption('47');
  await checkLists(page,5,47,false,stats);
  assert.equal(await isOpen(epic),false,'Rarity reopened on max-rank change');
  await act(summary(quick),touch);
  assert.equal(await isOpen(quick),false);
  await act(summary(quick),touch);
  assert.equal(await isOpen(epic),false);
  assert.equal(await quickRank.inputValue(),'47');
  await act(summary(epic),touch);
  await act(page.locator('[data-quick-cycle="4"]'),touch);
  await quickRank.selectOption('44');
  await checkLists(page,4,44,false,stats);
  const qScrp=page.locator('#quick-grid li').filter({has:page.locator('.quick-name',{hasText:/^SCRP-R$/})});
  assert.equal(await qScrp.locator('.quick-last').innerText(),'RB44');
  assert.match(await qScrp.locator('.coverage-use summary').innerText(),/RB46/);
  await act(page.locator('[data-quick-cycle="5"]'),touch);
  await quickRank.selectOption('38');
  await act(only,touch,'Space');
  assert(await only.isChecked());
  await checkLists(page,5,38,true,stats);
  await quick.evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
  for(const w of touch?[320,390]:[1024,1440]){
    await page.setViewportSize({width:w,height:touch?844:1000});
    await checkDimensions(page,w,'quick');
  }
  await quick.evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
  await capture(page,width+'-quick');
  const [done]=await Promise.all([page.waitForEvent('download'),act(page.locator('#quick-download-filtered'),touch)]);
  assert.equal(done.suggestedFilename(),'rebirth-ingredients-path-5-rb38.png');
  const name=width+'-'+done.suggestedFilename();
  await done.saveAs(file(name));
  const png=fs.readFileSync(file(name));
  assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
  assert(png.length>10000);
  report.downloads.push({name,bytes:png.length,width:png.readUInt32BE(16),height:png.readUInt32BE(20)});
  await page.close();
  stats.step='passed';
}
(async()=>{
  fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({headless:true});
  try {
    for (const width of [1440,390]) await demo(browser,width);
    assert.deepEqual(report.errors,[]);
    report.passed=true;
    console.log(JSON.stringify(report));
  } catch(e) {
    report.passed=false;
    report.failure=e.stack;
    throw e;
  } finally {
    fs.writeFileSync(file('sections.json'),JSON.stringify(report,null,2));
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});

