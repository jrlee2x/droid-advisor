'use strict';
// Run with node artifacts/traits-2026-12-23/check_traits.cjs BASE_URL LABEL. Headless, isolated contexts only.
const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = new URL(process.argv[2] || 'http://127.0.0.1:8765/');
const label = process.argv[3] || 'local';
assert.match(label, /^[\w.-]+$/);
const out = __dirname;
const file = suffix => path.join(out, label + '-' + suffix);
const clean = value => value.replace(/\s+/g, ' ').trim().toUpperCase();
const canon = val=>clean(val).replace(/[^A-Z0-9]/g,'');
const report = {base:root.href, devices:[], widths:[], screenshots:[], errors:[]};
// Independent fixture, reviewed 2026-12-23.
// https://www.dubtrackr.win/droidex/guides/droid-tycoon-droid-traits/
// https://droidtycoonhelper.com/iconic-droids/
const expected = [
  ['BB-8','Upgrade Chip Master','work',/chip/i],
  ['D-O','Fusion Master','work',/fusion|fuse/i],
  ['C-3PO','Droid Sell Master','work',/sell|sale/i],
  ['DJ R-3X','World Mission Master','work',/world|quest|crate/i],
  ['Scourge Prime','Hive Mind Master','work',/hive/i],
  ['B1 Mercenary','On Retainer','work',/kyber/i],
  ['Boss B9','Family Business','work',/syndicate/i],
  ['Chopper','Crit Expert','companion',/crit/i],
  ['IG-11 Marshal','Blueprint Protector','companion',/shield|blueprint/i],
  ['Mister Bones','Lifesteal','companion',/damage/i],
  ['WG-22','Flawless Duplicator','companion',/flawless/i],
  ['B2EMO','Salvage Burst','companion',/scrap/i],
  ['CB-23','Hyperdrive','mission',/mission/i],
  ['R2-D2','Double Crate Chance','mission',/crate|mission/i]
];
const tiers=[
  [/credits? (?:per second|\/s)|credits?\s*\/\s*s|cps|credit multiplier/i,[10,20,35,50]],
  [/pickaxe level/i,[2,4,6,10]], [/health/i,[50,100,150,250]],
  [/craft(?:ing)? speed/i,[5,10,15,25]], [/crit(?:ical)? chance/i,[5,10,15,25]],
  [/crit(?:ical)? (?:amount|damage)/i,[10,20,30,50]], [/upgrade chips?/i,[20,40,60,100]],
  [/scrap specialist/i,[10,20,30,50]], [/fusion expert/i,[20,40,70,100]],
  [/mission efficiency/i,[5,10,15,25]], [/offline earnings/i,[2,4,6,10]]
];
const rainbows=['Passive Credits','Overclocked','Chip Finder','Fusion Preservation','Golden Splash Refill'];
const roster=expected.map(([name])=>canon(name)).sort();
const manifest=new Map(JSON.parse(fs.readFileSync(path.join(out,'portrait-sources.json'),'utf8')).map(e=>[canon(e.name),e]));
assert.deepEqual([...manifest.keys()].sort(),roster,'Portrait manifest must have all 14 matching entries');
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

const center=loc=>loc.evaluate(el=>el.scrollIntoView({behavior:'instant',block:'center'}));
const frames=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
const isOpen=loc=>loc.evaluate(el=>el.open);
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
  },id,{timeout:8000});
  await frames(page);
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
            rangeTop:el.closest('#iconic-traits').getBoundingClientRect().top,position:getComputedStyle(el).position};
  });
  assert(point.rangeTop<-200&&point.top>=-1&&point.top<120&&point.hit,'Range header inaccessible '+JSON.stringify(point));
  if(touch) await page.touchscreen.tap(point.x,point.y);
  else await page.mouse.click(point.x,point.y);
  await frames(page);
  assert.equal(await isOpen(range),false,'Sticky header failed to collapse');
  assert.equal(await page.locator('.iconic-card:visible').count(),0);
  const folded=await head.boundingBox();
  assert(folded&&folded.y>=-1&&folded.y+folded.height<(await page.viewportSize()).height,'Header not visible after collapse');
  stats.sticky=true;
}

async function dimensions(page,width,stage) {
  const result = await page.evaluate(()=>{
    const query='main, .quick-jumps, #iconic-traits, #iconic-traits > summary, #iconic-traits :is(button,select,.iconic-card,.base-perk,.tier-trait,.rainbow-trait,h2,h3,h4,p), #iconic-panel, #trait-guide';
    const bad=[...document.querySelectorAll(query)].filter(el=>el.checkVisibility()&&el.clientWidth>0&&el.scrollWidth>el.clientWidth+1);
    return {overflow:document.documentElement.scrollWidth-innerWidth,details:bad.slice(0,4).map(e=>[e.tagName,e.className,e.innerText.slice(0,70),e.clientWidth,e.scrollWidth])};
  });
  assert(result.overflow<=0&&!result.details.length,width+' '+stage+' clipping '+JSON.stringify(result));
}
async function align(page) {
  await page.locator('#iconic-traits').evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));
  await frames(page);
}
async function verifyCards(page,stats) {
  const cards=page.locator('#iconic-panel .iconic-card:visible');
  const images=cards.locator('button.portrait img');
  assert.equal(await cards.count(),14);
  assert.equal(await images.count(),14);
  const rows=await cards.evaluateAll(els=>els.map(card=>{
    const button=card.querySelector('button.portrait');
    const img=button.querySelector('img');
    return {name:card.querySelector('.iconic-name').textContent.trim(),trait:card.querySelector('.iconic-trait').textContent.trim(),
      perk:card.querySelector('details.base-perk').textContent.trim(), label:button.getAttribute('aria-label'),src:img.src};
  }));
  assert.deepEqual(rows.map(row=>canon(row.name)).sort(),roster);
  assert.equal(new Set(rows.map(r=>new URL(r.src).pathname)).size,14,'14 unique portraits');
  const bytes=await Promise.all(rows.map(async row=>{
    const [name,trait,slot,baseCheck]=expected.find(item=>canon(item[0])===canon(row.name));
    assert.equal(canon(row.trait),canon(trait),name+' unique trait');
    assert.match(row.perk,baseCheck,name+' base perk '+row.perk);
    assert(canon(row.label).includes(canon(name)),name+' portrait accessible name');
    const fileName=manifest.get(canon(name)).file;
    assert.equal(path.posix.basename(new URL(row.src).pathname),fileName,name+' image identity');
    // Download from the same browser context to reuse the immutable image cache.
    const body=Buffer.from(await page.evaluate(async url=>{
      const response=await fetch(url,{cache:'force-cache'});
      if(!response.ok) throw Error(url+' '+response.status);
      return Array.from(new Uint8Array(await response.arrayBuffer()));
    },row.src));
    assert(body.equals(fs.readFileSync(path.join(out,'portraits',fileName))),fileName+' differs from reviewed local portrait');
    return require('node:crypto').createHash('sha256').update(body).digest('hex');
  }));
  assert.equal(new Set(bytes).size,14,'Content of each WebP must be distinct');
  console.log('All 14 portrait files match');
  for(let i=0;i<14;i++) {
    await center(images.nth(i));
    await frames(page);
  }
  await images.evaluateAll(els=>Promise.all(els.map(img=>img.decode())));
  await page.waitForFunction(()=>[...document.querySelectorAll('#iconic-panel .iconic-card button.portrait img')].every(img=>img.complete&&img.naturalWidth>0&&img.naturalHeight>0),null,{timeout:90000});
  stats.verifiedPortraits=rows.length;
  stats.verifiedTraits=rows.length;
}
async function checkNames(page,names,where) {
  const got=await page.locator('#iconic-panel .iconic-card:visible .iconic-name').allTextContents();
  assert.deepEqual(got.map(canon).sort(),names.map(canon).sort(),where+' expected '+names.join(', ')+' found '+got.join(', '));
}
async function validateGuide(page,filtered) {
  await page.locator('#trait-guide .tier-trait').first().waitFor({state:'visible',timeout:15000});
  const specials=filtered?rainbows.filter((_,i)=>[2,4].includes(i)):rainbows;
  const standard=filtered?tiers.filter((_,i)=>![0,6,9].includes(i)):tiers;
  const rows=(await page.locator('#trait-guide .tier-trait:visible').allInnerTexts()).map(clean);
  const extra=(await page.locator('#trait-guide .rainbow-trait:visible').allTextContents()).map(clean);
  assert.equal(rows.length,standard.length,'Tier rows');
  assert.equal(extra.length,specials.length,'Rainbow-only rows');
  for(const name of specials) assert(extra.some(t=>canon(t).includes(canon(name))),name+' missing');
  // Verify the four values in tier order in each row, ignoring labels and visual separators.
  for(const [pattern,values] of standard) {
    const row=rows.find(r=>pattern.test(r));
    assert(row,String(pattern)+' missing from '+JSON.stringify(rows));
    const expression=new RegExp(values.join('[^0-9]*'));
    assert.match(row,expression,'Tier values '+values+' in '+row);
  }
}
async function preview(page,touch,stats,width) {
  const target=page.locator('#iconic-panel .iconic-card').filter({has:page.locator('.iconic-name',{hasText:/^R2-D2$/i})});
  const btn=target.locator('button.portrait');
  const pop=page.locator('#droid-preview');
  const basePerk=target.locator('details.base-perk');
  assert.equal(await isOpen(basePerk),false);
  await act(summary(basePerk),touch,'Space');
  assert(await isOpen(basePerk));
  assert.match(await basePerk.innerText(),/mission|crate/i);
  assert(await isOpen(page.locator('#iconic-traits')));
  await center(btn);
  await frames(page);
  if(touch) await btn.tap(); else await btn.hover();
  await pop.waitFor({state:'visible',timeout:10000});
  assert.equal(await btn.getAttribute('aria-expanded'),'true');
  assert.equal(canon(await pop.locator('strong').first().innerText()),'R2D2');
  assert.equal(await pop.locator('img').evaluate(img=>img.src),await btn.locator('img').evaluate(img=>img.src));
  assert.doesNotMatch(await pop.innerText(),/NaN|undefined|null|Inactive Kyber/i);
  const box=await pop.boundingBox();
  assert(box.x>=0&&box.y>=0&&box.x+box.width<=width+1&&box.y+box.height<=page.viewportSize().height+1,JSON.stringify(box));
  await capture(page,width+'-r2-preview');
  await page.keyboard.press('Escape');
  await pop.waitFor({state:'hidden',timeout:5000});
  if(!touch) {
    await page.mouse.move(1,1);
    await btn.focus();
    await btn.press('Enter');
    await pop.waitFor({state:'visible',timeout:5000});
    await page.keyboard.press('Escape');
    await pop.waitFor({state:'hidden',timeout:5000});
  }
  await act(summary(basePerk),touch,'Space');
  assert.equal(await isOpen(basePerk),false);
  stats.preview=touch?'tap':'hover and keyboard';
}
async function testIncome(page,touch,stats) {
  await page.goto(new URL('/droids',root).href,{waitUntil:'domcontentloaded',timeout:90000});
  const table=page.locator('#all-droids-table');
  await table.locator('.iconic-income').first().waitFor({state:'attached'});
  const link=page.locator('a[href="/#iconic-traits"]').first();
  assert(await link.isVisible(),'/droids reference link');
  const data=await table.locator('tr:has(.iconic-income)').evaluateAll(rows=>rows.map(tr=>({
    name:tr.querySelector('.droid-name').textContent, perk:tr.querySelector('.iconic-income').textContent
  })));
  assert.deepEqual(data.map(r=>canon(r.name)).sort(),roster,'Iconic income roster');
  assert.match(data.find(row=>canon(row.name)==='B1MERCENARY').perk,/Kyber/i);
  assert.match(data.find(row=>canon(row.name)==='BOSSB9').perk,/Syndicate/i);
  await page.selectOption('#kind-filter','ICONIC');
  assert.equal(await table.locator('tbody tr:not(.rarity-heading)').count(),14);
  stats.incomeRows=data.length;
  await center(link);
  await Promise.all([page.waitForURL(url=>url.pathname==='/' && url.hash==='#iconic-traits',{waitUntil:'domcontentloaded'}), touch ? link.tap() : link.click()]);
  await page.locator('details#iconic-traits[open]').waitFor();
  await page.locator('#quick-max-rank:not(:disabled)').waitFor({state:'attached'});
  await assertLink(page,'iconic-traits');
  await page.locator('.iconic-card').first().waitFor({state:'visible'});
}

async function demo(browser,width) {
  const touch=width<600;
  const height=touch?844:1000;
  const sizes=touch?[320,360,375,390,430,600,768]:[900,1024,1280,1440,1600,1920];
  const page=await browser.newPage({viewport:{width,height},hasTouch:touch});
  listen(page);
  const stats={width,hashReopens:0,slots:{},searches:0};
  report.devices.push(stats);
  function step(name){stats.step=name;console.log(width+' '+name);}
  const section=page.locator('details.reference#iconic-traits');
  const jump=page.locator('.quick-jumps a[href="#iconic-traits"]');
  const iconic=page.locator('#iconic-tab');
  const guide=page.locator('#guide-tab');
  const panel=page.locator('#iconic-panel');
  const general=page.locator('#trait-guide');
  const search=page.locator('#trait-search');
  const slot=page.locator('#trait-slot');
  const check=page.locator('#iconic-eligible');
  async function mode(iconicOn) {
    await frames(page);
    for(const [button,content,on] of [[iconic,panel,iconicOn],[guide,general,!iconicOn]]) {
      assert.equal(await button.getAttribute('aria-selected'),String(on),'Selected '+await button.innerText());
      assert.equal(await content.isVisible(),on,'Panel visibility '+await button.innerText());
      assert.equal(await button.getAttribute('aria-controls'),await content.getAttribute('id'));
    }
  }
  step('direct link and 14 portraits');
  await ready(page,'/#iconic-traits');
  await assertLink(page,'iconic-traits');
  await page.locator('#iconic-panel .iconic-card').first().waitFor({state:'visible'});
  assert.equal(await jump.count(),1);
  await mode(true);
  await verifyCards(page,stats);
  await align(page);
  await capture(page,width+'-iconic');
  await preview(page,touch,stats,width);
  step('search and slot filters');
  for (const [query,expectedNames] of [['R2D2',['R2-D2']],['family business',['Boss B9']],['syndicate',['Boss B9']],['zzz-no-match',[]],['',roster]]) {
    await search.fill(query);
    await frames(page);
    await checkNames(page,expectedNames,'search '+query);
    stats.searches++;
  }
  for(const kind of ['work','companion','mission','all']) {
    await slot.selectOption(kind);
    const names=expected.filter(r=>kind==='all'||r[2]===kind).map(r=>r[0]);
    await checkNames(page,names,'slot '+kind);
    stats.slots[kind]=names.length;
  }
  await slot.selectOption('mission');
  await search.fill('Family Business');
  await checkNames(page,[],'mission and Family Business');
  await search.fill('');
  await slot.selectOption('all');
  await checkNames(page,roster,'clear filters');
  await page.locator('#iconic-panel .base-perk').evaluateAll(items=>items.forEach(el=>el.open=true));
  for(const w of sizes) {
    await page.setViewportSize({width:w,height});
    await dimensions(page,w,'iconic');
    report.widths.push(w);
  }
  await page.setViewportSize({width,height});
  await page.locator('#iconic-panel .base-perk').evaluateAll(items=>items.forEach(el=>el.open=false));
  step('guide, eligible pool and keyboard navigation');
  await act(guide,touch,'Space');
  await mode(false);
  assert.equal(await check.isChecked(),false);
  await validateGuide(page,false);
  await align(page);
  await capture(page,width+'-guide');
  for(const w of sizes) {
    await page.setViewportSize({width:w,height});
    await dimensions(page,w,'guide');
  }
  await page.setViewportSize({width,height});
  await act(check,touch,'Space');
  assert(await check.isChecked());
  await validateGuide(page,true);
  await act(check,touch,'Space');
  await validateGuide(page,false);
  stats.guide=['11 tiered / 5 Rainbow','8 tiered / 2 Rainbow on Iconics'];
  await act(iconic,touch);
  await mode(true);
  if(!touch) {
    await iconic.focus();
    await iconic.press('ArrowRight');
    assert(await guide.evaluate(el=>document.activeElement===el),'ArrowRight should focus guide');
    await guide.press('Enter');
    await mode(false);
    await guide.press('ArrowLeft');
    assert(await iconic.evaluate(el=>document.activeElement===el),'ArrowLeft should focus Iconics');
    await iconic.press('Space');
    await mode(true);
  }
  step('sticky summary and repeat links');
  await checkSticky(page,section,touch,stats);
  for(let i=0;i<2;i++) {
    await act(jump,touch);
    await assertLink(page,'iconic-traits');
    await mode(true);
    assert.equal(await page.locator('#iconic-panel .iconic-card:visible').count(),14);
    stats.hashReopens++;
    await act(summary(section),touch,'Space');
    assert.equal(await isOpen(section),false);
    assert.equal(new URL(page.url()).hash,'#iconic-traits');
  }
  step('old RB44 link and general guide direct link');
  await ready(page,'/?path=4&search=RB44');
  const card=page.locator('.rank-card:visible');
  assert.equal(await card.count(),1);
  assert.equal(await card.locator('h3').innerText(),'RB44');
  const scrp=card.locator('.target').filter({has:page.locator('.target-name',{hasText:/^SCRP-R$/})});
  assert.equal(await scrp.locator('.next, .sell').count(),0);
  assert.match(clean(await scrp.locator('details.coverage-use summary').innerText()),/RB46.*R6.*KYBER BLUE\+/);
  stats.path4=true;
  await ready(page,'/#trait-guide');
  await section.locator('#trait-guide').waitFor({state:'visible'});
  await mode(false);
  assert(await isOpen(section));
  await validateGuide(page,false);
  const top=await summary(section).boundingBox();
  assert(top.y+top.height>0&&top.y<height,'Guide direct link did not scroll to reference');
  step('income table and link back');
  await testIncome(page,touch,stats);
  await mode(true);
  await page.close();
  stats.step='passed';
}
(async()=>{
  fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({headless:true});
  try {
    for(const width of [1440,390]) await demo(browser,width);
    assert.deepEqual(report.errors,[]);
    report.passed=true;
    console.log(JSON.stringify(report));
  } catch(err) {
    report.passed=false;
    report.failure=err.stack;
    throw err;
  } finally {
    fs.writeFileSync(file('traits.json'),JSON.stringify(report,null,2));
    await browser.close();
  }
})().catch(err=>{console.error(err);process.exitCode=1;});

