'use strict';
// Run with node artifacts/protocol-2026-12-23/check_protocol.cjs BASE_URL LABEL. Headless, isolated contexts only.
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
// Use the archived game catalog, independent of the product's generated protocol payload.
const game = require('./droids.json').filter(d=>d.type==='PROTOCOL');
const variants = 'DEFAULT GOLD DIAMOND RAINBOW BESKAR GALACTIC STELLAR SCOURGE KYBER KYBER_GREEN KYBER_BLUE KYBER_PURPLE KYBER_YELLOW'.split(' ');
const ordinary = ['SA-5','LOM','PZ','TDA','KL-NK'];
const iconics = ['C-3PO','Scourge Prime'];
const names = [...ordinary,...iconics];
assert.deepEqual(game.map(d=>canon(d.name)).sort(),names.map(canon).sort());
const allKeys=names.flatMap(name=>(iconics.includes(name)?['DEFAULT']:variants).map(v=>name+'/'+v)).sort();
assert.equal(allKeys.length,67);
function expected(name,variant,level,linked) {
  const unit=game.find(e=>canon(e.name)===canon(name));
  const isIconic=unit.rarity==='ICONIC';
  const source=unit.variants[isIconic?'DEFAULT':variant];
  const credit=source.protocolCpsBonusPercent;
  const craft=source.protocolCraftingBonusPercent;
  assert(Number.isFinite(credit)&&Number.isFinite(craft),name+' '+variant+' source values unavailable');
  return {credit:linked&&isIconic?3.70:1+credit/100, craft:craft/100, total:1+level/10+craft/100};
}
const yellow=expected('KL-NK','KYBER_YELLOW',0,false);
assert.deepEqual(yellow,{credit:3.25,craft:33.75,total:34.75});
const unlocks=[[2,500000],[6,10000000],[10,400000000],[14,11000000000],[18,280000000000],[22,3900000000000]];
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
            rangeTop:el.closest('#protocol-stations').getBoundingClientRect().top,position:getComputedStyle(el).position};
  });
  assert(point.rangeTop<-200&&point.top>=-1&&point.top<120&&point.hit,'Protocol header inaccessible '+JSON.stringify(point));
  if(touch) await page.touchscreen.tap(point.x,point.y);
  else await page.mouse.click(point.x,point.y);
  await frames(page);
  assert.equal(await isOpen(range),false,'Sticky header failed to collapse');
  assert.equal(await page.locator('.protocol-row:visible').count(),0);
  const folded=await head.boundingBox();
  assert(folded&&folded.y>=-1&&folded.y+folded.height<(await page.viewportSize()).height,'Header not visible after collapse');
  stats.sticky=true;
}

async function dimensions(page,width,stage) {
  const result = await page.evaluate(()=>{
    const query='main, .quick-jumps, #protocol-stations, #protocol-stations :is(summary,button,select,.protocol-row,.protocol-credit,.protocol-craft,.protocol-total,th,td,h2,h3,h4,p,details,fieldset,label,table)';
    const bad=[...document.querySelectorAll(query)].filter(el=>el.checkVisibility()&&el.clientWidth>0&&el.scrollWidth>el.clientWidth+1);
    return {overflow:document.documentElement.scrollWidth-innerWidth,details:bad.slice(0,4).map(e=>[e.tagName,e.className,e.innerText.slice(0,70),e.clientWidth,e.scrollWidth])};
  });
  assert(result.overflow<=0&&!result.details.length,width+' '+stage+' clipping '+JSON.stringify(result));
}
async function align(page) {
  await page.locator('#protocol-stations').evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));
  await frames(page);
}

const sectionSelector='details.reference#protocol-stations';
const rowSelector=sectionSelector+' details.protocol-row';
function checkNumbers(actual,name,variant,level,linked,where) {
  const context=name+' '+variant+' level '+level+' linked '+linked+' '+where;
  const want=expected(name,variant,level,linked);
  for(const key of ['credit','craft','total']) {
    const value=actual[key];
    assert(value?.trim(),context+' missing '+key);
    const parts=value.replace(/,/g,'').match(/[+-]?\d+(?:\.\d+)?/g);
    assert.equal(parts?.length,1,context+' '+key+' ambiguous '+value);
    assert(Math.abs(Number(parts[0])-want[key])<1e-8,context+' '+key+' got '+value+' expected '+want[key]);
  }
  assert.match(actual.credit,/[×x]/i,context+' credit multiplier');
  assert.match(actual.craft,/\+/,context+' positive craft boost');
}
async function gather(page) {
  return page.locator(rowSelector).evaluateAll(rows=>{
    function rates(el) {
      const text=selector=>el.querySelector(selector)?.textContent.trim();
      return {credit:text('.protocol-credit'),craft:text('.protocol-craft'),total:text('.protocol-total')};
    }
    return rows.map(row=>{
      const head=row.querySelector(':scope > summary');
      const img=head.querySelector('img');
      return {name:row.dataset.droid, heading:head.innerText,src:img?.src,alt:img?.getAttribute('alt'),
        summary:rates(head), details:[...row.querySelectorAll('tr[data-variant]')].map(tr=>({variant:tr.dataset.variant,...rates(tr)}))};
    });
  });
}
async function validate(page,variant,level,linked,stats,full=false) {
  const values=await gather(page);
  assert.deepEqual(values.map(v=>v.name).sort(),[...names].sort());
  assert.equal(new Set(values.map(r=>new URL(r.src).pathname)).size,7,'7 distinct Protocol portraits');
  const keys=[];
  for(const item of values) {
    const name=item.name;
    assert(canon(item.heading).includes(canon(name)),name+' visible in summary');
    assert.equal(item.alt,'',name+' decorative portrait should have empty alt text');
    checkNumbers(item.summary,name,variant,level,linked,'summary');
    stats.summaryChecks++;
    if(!full) continue;
    if(iconics.includes(name)) {
      assert(item.details.length<=1,name+' should have DEFAULT only');
      if(item.details.length) {
        assert.equal(item.details[0].variant,'DEFAULT');
        checkNumbers(item.details[0],name,'DEFAULT',level,linked,'table');
      }
      keys.push(name+'/DEFAULT');
    } else {
      assert.deepEqual(item.details.map(r=>r.variant).sort(),[...variants].sort(),name+' variant roster');
      for(const row of item.details) {
        checkNumbers(row,name,row.variant,level,linked,'table');
        keys.push(name+'/'+row.variant);
      }
    }
  }
  if(full) {
    assert.deepEqual(keys.sort(),allKeys);
    stats.matrixChecks.push({level,linked,points:keys.length});
  }
}
async function setLevel(page,level) {
  const ctrl=page.locator('#protocol-level');
  if(await ctrl.evaluate(el=>el.tagName==='SELECT')) await ctrl.selectOption(String(level));
  else {
    await ctrl.fill(String(level));
    await ctrl.press('Tab');
  }
  await frames(page);
  assert.equal(Number(await ctrl.inputValue()),level);
}
async function testUnlocks(page,touch,stats) {
  const panel=page.locator('details#protocol-unlocks');
  assert.equal(await panel.count(),1);
  if(!(await isOpen(panel))) await act(summary(panel),touch);
  assert(await isOpen(panel));
  const bays=await panel.locator('tbody tr').evaluateAll(rows=>rows.map(tr=>({
    title:tr.querySelector('th').textContent,
    cells:[...tr.querySelectorAll('td')].map(td=>[td.firstChild.textContent.trim(),td.querySelector('small').textContent.trim()])
  })));
  assert.equal(bays.length,3);
  for(const [index,region] of ['Worker','Astromech','Battle'].entries()) {
    const bay=bays.find(b=>clean(b.title).includes(clean(region)));
    assert(bay&&bay.cells.length===2,region+' should have one Credits and one Crafting station');
    for(const [n,[rank,amount]] of bay.cells.entries()) {
      const [rb,cost]=unlocks[index+3*n];
      const match=clean(amount).match(/^(\d+(?:\.\d+)?)\s*([KMBT])$/);
      assert(match,amount+' shorthand');
      assert.equal(clean(rank),'RB'+rb,region+' unlock');
      assert.equal(Math.round(Number(match[1])*({K:1e3,M:1e6,B:1e9,T:1e12}[match[2]])),cost,region+' cost');
    }
  }
  assert.match(await panel.innerText(),/provisional|unconfirmed/i,'RB14 provisional caveat');
  stats.unlocks=unlocks.length;
  await act(summary(panel),touch,'Space');
  assert.equal(await isOpen(panel),false);
}

async function validatePortraits(page) {
  const images=page.locator(rowSelector+' > summary img');
  assert.equal(await images.count(),7);
  for(let i=0;i<7;i++) {
    const image=images.nth(i);
    await center(image);
    await frames(page);
    const handle=await image.elementHandle();
    await page.waitForFunction(el=>el.complete&&el.naturalWidth>0,handle,{timeout:60000});
    await image.evaluate(el=>el.decode());
    await handle.dispose();
  }
}
async function incomeReturn(page,touch,stats) {
  await page.goto(new URL('/droids',root).href,{waitUntil:'domcontentloaded',timeout:90000});
  const link=page.locator('a[href="/#protocol-stations"]').first();
  await link.waitFor({state:'visible',timeout:15000});
  await center(link);
  await Promise.all([page.waitForURL(url=>url.pathname==='/'&&url.hash==='#protocol-stations',{waitUntil:'domcontentloaded'}),
    touch?link.tap():link.click()]);
  await page.locator(rowSelector).first().waitFor({state:'visible'});
  await page.locator('#quick-max-rank:not(:disabled)').waitFor({state:'attached'});
  await assertLink(page,'protocol-stations');
  stats.incomeReturn=true;
}
async function demo(browser,width) {
  const touch=width<600, height=touch?844:1000;
  const sizes=touch?[320,360,375,390,430,600,768]:[900,1024,1280,1440,1600,1920];
  const page=await browser.newPage({viewport:{width,height},hasTouch:touch});
  listen(page);
  const stats={width,summaryChecks:0,matrixChecks:[],hashOpens:0,expandedRows:0};
  report.devices.push(stats);
  function step(name){stats.step=name;console.log(width+' '+name);}
  const section=page.locator(sectionSelector);
  const jump=page.locator('.quick-jumps a[href="#protocol-stations"]');
  const variant=page.locator('#protocol-variant');
  const level=page.locator('#protocol-level');
  const linked=page.locator('#protocol-linked');
  const row=name=>page.locator(rowSelector+'[data-droid="'+name+'"]');
  step('direct link and compact values');
  await ready(page,'/#protocol-stations');
  await assertLink(page,'protocol-stations');
  await page.locator(rowSelector).first().waitFor({state:'visible'});
  assert.equal(await jump.count(),1);
  assert.equal(await page.locator(rowSelector+':visible').count(),7);
  assert.deepEqual((await variant.locator('option').evaluateAll(opts=>opts.map(o=>o.value))).sort(),[...variants].sort());
  assert.equal(Number(await level.inputValue()),0);
  assert.equal(await linked.isChecked(),false);
  await validate(page,await variant.inputValue(),0,false,stats);
  await validatePortraits(page);
  await align(page);
  await capture(page,width+'-protocol-compact');
  await dimensions(page,width,'compact');
  step('all seven disclosures and 67 variant values');
  for(const name of names) {
    const droid=row(name);
    const trigger=summary(droid);
    if(!(await isOpen(droid))) await act(trigger,touch);
    assert(await isOpen(section));
    assert(await isOpen(droid),name+' failed to open');
    const lines=droid.locator('tr[data-variant]:visible');
    assert.equal(await lines.count(),ordinary.includes(name)?13:0,name+' visible variant rows');
    stats.expandedRows++;
    await act(trigger,touch,'Space');
    assert.equal(await isOpen(droid),false,name+' failed to close');
  }
  await testUnlocks(page,touch,stats);
  const kl=row('KL-NK');
  await act(summary(kl),touch);
  await validate(page,await variant.inputValue(),0,false,stats,true);
  for(const key of variants) {
    await variant.selectOption(key);
    await frames(page);
    assert.equal(await variant.inputValue(),key);
    await validate(page,key,0,false,stats);
  }
  const key='KYBER_YELLOW';
  await variant.selectOption(key);
  await frames(page);
  await validate(page,key,0,false,stats,true);
  step('level changes, Yellow KL-NK link and craft totals');
  await setLevel(page,7);
  await validate(page,key,7,false,stats,true);
  await act(linked,touch,'Space');
  assert(await linked.isChecked());
  await validate(page,key,7,true,stats,true);
  await setLevel(page,12);
  await validate(page,key,12,true,stats,true);
  if(!(await isOpen(kl))) await act(summary(kl),touch);
  // Frame the actual expanded item below the pinned reference heading.
  await kl.evaluate(el=>scrollTo({top:scrollY+el.getBoundingClientRect().top-94,behavior:'instant'}));
  await frames(page);
  await capture(page,width+'-protocol-expanded');
  await variant.selectOption('DEFAULT');
  await frames(page);
  await validate(page,'DEFAULT',12,true,stats,true);
  await act(linked,touch,'Space');
  assert.equal(await linked.isChecked(),false);
  await validate(page,'DEFAULT',12,false,stats,true);
  await setLevel(page,0);
  await validate(page,'DEFAULT',0,false,stats,true);
  await variant.selectOption(key);
  await frames(page);
  step('expanded overflow and sticky collapse');
  if(!(await isOpen(kl))) await act(summary(kl),touch);
  const unlocksPanel=page.locator('details#protocol-unlocks');
  if(!(await isOpen(unlocksPanel))) await act(summary(unlocksPanel),touch);
  for(const w of sizes) {
    await page.setViewportSize({width:w,height});
    await dimensions(page,w,'expanded');
    report.widths.push(w);
  }
  await page.setViewportSize({width,height});
  await checkSticky(page,section,touch,stats);
  for(let n=0;n<2;n++) {
    await act(jump,touch);
    await assertLink(page,'protocol-stations');
    assert.equal(await page.locator(rowSelector+':visible').count(),7);
    stats.hashOpens++;
    await act(summary(section),touch,'Space');
    assert.equal(await isOpen(section),false);
  }
  step('Rebirth and Iconic references');
  await ready(page,'/?path=4&search=RB44');
  const card=page.locator('.rank-card:visible');
  assert.equal(await card.count(),1);
  assert.equal(await card.locator('h3').innerText(),'RB44');
  assert.match(await card.locator('.coverage-use summary').first().innerText(),/RB46/);
  assert.equal(await isOpen(section),false);
  await act(jump,touch);
  await assertLink(page,'protocol-stations');
  stats.hashOpens++;
  await act(page.locator('.quick-jumps a[href="#iconic-traits"]'),touch);
  await assertLink(page,'iconic-traits');
  await page.locator('#iconic-panel .iconic-card').first().waitFor({state:'visible'});
  assert.equal(await page.locator('#iconic-panel .iconic-card:visible').count(),14);
  step('income page return link');
  await incomeReturn(page,touch,stats);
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
    fs.writeFileSync(file('protocol.json'),JSON.stringify(report,null,2));
    await browser.close();
  }
})().catch(err=>{console.error(err);process.exitCode=1;});

