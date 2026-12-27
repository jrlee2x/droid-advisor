'use strict';
// Run with node artifacts/rebirth-55-2026-12-26/qa/check-rebirth.cjs BASE_URL LABEL. Only the reviewed fixture supplies game facts.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || process.env.LOCALAPPDATA + '/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const prior = require('../../../tests/fixtures/update-v1.42.json');
const latest = require('../../../tests/fixtures/update-v1.43.json');
const ref = { recipes:prior.recipes, cycles:{}, rewards:[...prior.rewards,...latest.rewards] };
for (let p=1;p<=6;p++) {
  ref.cycles[p]=[...prior.cycles[p],...latest.cycles[p]];
  assert.deepEqual(ref.cycles[p].map(r=>r.to),Array.from({length:55},(_,i)=>i+1));
}
const rewards = new Map(ref.rewards.map(r=>[r.rebirth,r]));
function cost(credits) {
  const units=['','K','M','B','T','Qa','Qi'];
  const i=units.findLastIndex((_,i)=>credits>=1000**i);
  return (credits / (1000**i)) + units[i] + ' credits';
}
const root = new URL(process.argv[2] || 'http://127.0.0.1:8849/');
const label = process.argv[3] || 'local';
assert.match(label, /^[\w.-]+$/);
const out = __dirname;
const file = suffix => path.join(out, label + '-' + suffix);
const clean = value => value.replace(/\s+/g, ' ').trim().toUpperCase();
const normalize = name => ({'MONO-WALKER':'MONO-WLKR', 'OPTI-STRIKE':'OPTI-STRK'})[name] || name;
const recipes = new Map(ref.recipes.map(r => [r.name, r.inputs.map(normalize)]));
const variants = ['DEFAULT','GOLD','DIAMOND','RAINBOW','BESKAR','GALACTIC','STELLAR','KYBER','KYBER_GREEN','KYBER_BLUE','KYBER_PURPLE','KYBER_YELLOW','KYBER_RED','SCOURGE'];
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
const report = {base:root.href, paths:0, cards:0, red:0, capRows:0, devices:[], coverageTests:[], protocolChecks:[], earned:0, rankRows:0, rankFusionRows:0, directNext:0, coverageRows:0, coverageTargets:0, quickCoverageRows:0, quickCoverageTargets:0, limits:0, quickRows:0,
  beyondLimitRecipes:0, matchedRecipes:0, widths:[], screenshots:[], downloads:[], errors:[]};
function finish(quality) {
  return quality.replace('DEFAULT','BASE').replace('_',' ') + (['KYBER_BLUE','KYBER_PURPLE','KYBER_YELLOW'].includes(quality) ? '+' : '');
}
function checkCoverage(row, expected, at, quick=false) {
  assert.equal(row.coverage.length,Number(!!expected.length),at+' optional coverage count');
  if(!expected.length) return;
  const {summary,items}=row.coverage[0];
  assert(summary,at+' missing coverage summary');
  assert.equal(items.length, expected.length,at+' optional target count '+JSON.stringify(items));
  for(const target of expected) {
    const name = new RegExp('(?:^|[^A-Z0-9-])'+target.name+'(?=$|[^A-Z0-9-])');
    const rank = new RegExp('\\bRB\\s*'+target.rank+'\\b');
    const found=items.find(item=>rank.test(clean(item)) && name.test(clean(item)));
    const message=at+' expected '+JSON.stringify(target)+' in '+JSON.stringify(items);
    assert(found,message);
    assert(clean(found).includes(finish(target.quality)),message);
    if (quick) report.quickCoverageTargets++;
    else report.coverageTargets++;
  }
  if (quick) report.quickCoverageRows++;
  else report.coverageRows++;
}
function checkDetails(row, expected, limit, at) {
  assert.equal(row.detailCount, Number(expected.length>0), at+' details count');
  if (!expected.length) return;
  assert.match(row.summary, /fusion/i, at+' summary '+row.summary);
  assert.match(row.summary, /RB\s*\d+/i, at+' summary missing rank '+row.summary);
  assert.equal(row.recipes.length, expected.length, at+' recipe count '+JSON.stringify(row));
  for (const use of expected) {
    const recipe = row.recipes.find(r=>clean(r.text).includes(use.name) && new RegExp('\\bRB\\s*'+use.rank+'\\b','i').test(r.text));
    const message = at+' '+JSON.stringify(use)+' '+JSON.stringify(row);
    assert(recipe, message);
    assert(clean(recipe.text).includes(use.quality.replace('_',' ')), message);
    assert.equal(recipe.beyond, use.rank>limit, message);
    if (recipe.beyond) {
      report.beyondLimitRecipes++;
      assert.match(recipe.text, new RegExp('beyond\\s+RB\\s*'+limit+'\\b','i'), message);
    }
    const counts = {};
    for (const input of recipes.get(use.name)) counts[input]=(counts[input]||0)+1;
    const actual = clean(recipe.inputs).split(/\s*\+\s*/).map(part=>part.replace(/\s*[×X]\s+/,'× ')).sort();
    const want = Object.entries(counts).map(([n,q])=>q+'× '+n).sort();
    assert.deepEqual(actual, want, message);
    report.matchedRecipes++;
  }
}
function inspectPath(p) {
  const words = node => node.nodeType === 3 ? node.textContent : [...node.childNodes].map(words).join(' ');
  const one = (el,selector) => el.querySelector(selector)?.textContent.trim() || '';
  const read = el => ({
    name:one(el,'.target-name, .quick-name'), detailCount:el.querySelectorAll('details.fusion-use').length,
    summary:one(el,'details.fusion-use summary'),
    coverage:[...el.querySelectorAll('details.coverage-use')].map(d=>({
      summary:one(d,'summary'),
      items:[...d.querySelectorAll('.coverage-item')].map(words)
    })),
    recipes:[...el.querySelectorAll('details.fusion-use .fusion-recipe')].map(r=>({
      text:words(r),inputs:one(r,'.fusion-inputs'),beyond:r.classList.contains('beyond-limit')}))
  });
  document.querySelector('[data-view="'+p+'"]').click();
  const quick = document.querySelector('#quick-max-rank');
  const ranks = [...document.querySelectorAll('.rank-card')].map(el=>({title:one(el,'h3'), header:one(el,'header'),cost:one(el,'.cost'),
    earned:one(el,'.rewards strong:first-child'), bonus:one(el,'.rewards .bonus'), superReward:one(el,'.rewards .super'),
    rows:[...el.querySelectorAll('.target')].map(e=>({...read(e),next:one(e,'.next'),nextCount:e.querySelectorAll('.next').length,
      sell:!!e.querySelector('.sell'),finish:one(e,'.finish'), variant:[...e.classList].find(c=>c.startsWith('quality-'))
    }))}));
  const caps = [];
  const filters = [];
  for(let n=1;n<=55;n++) {
    quick.value=String(n);
    if(quick.value!==String(n)) throw Error('Missing max rank '+n);
    quick.dispatchEvent(new Event('change',{bubbles:true}));
    caps.push([...document.querySelectorAll('#quick-grid .quick-card > ul > li')].map(e=>({...read(e),
      last:one(e,'.quick-last'), finish:one(e,'.quick-quality'), quality:[...e.classList].find(c=>c.startsWith('quality-'))})));
    const filter=document.querySelector('#fusion-only');
    filter.click();
    const wanted=caps.at(-1).filter(r=>r.recipes.length).map(r=>r.name);
    const actual=[...document.querySelectorAll('#quick-grid .quick-name')].map(e=>e.textContent);
    if(JSON.stringify(wanted)!==JSON.stringify(actual) || (!actual.length)!==document.querySelector('#quick-download-filtered').hidden)
      throw Error('Ingredient filter mismatch '+p+' '+n);
    filters.push(actual.length);
    filter.click();
  }
  return {ranks, caps, filters, selected:document.querySelector('[data-quick-cycle][aria-pressed="true"]')?.dataset.quickCycle};
}
function checkPath(p, {ranks,caps,selected,filters}) {
  report.ingredientFilters=(report.ingredientFilters||0)+filters.length;
  report.filteredRows=(report.filteredRows||0)+filters.reduce((a,b)=>a+b,0);
  assert.equal(selected, String(p));
  const expected = oracle(p);
  assert.equal(ranks.length,55);
  assert.equal(caps.length,55);
  assert.equal(filters.length,55);
  ranks.forEach(({title,header,rows,cost:shownCost,earned,bonus,superReward},i)=>{
    const rank=i+1;
    assert.equal(title,'RB'+rank);
    const payout=rewards.get(rank);
    assert.equal(shownCost,cost(ref.cycles[p][i].creditsCost),title+' cost');
    assert.equal(earned,(payout?.regularNovaCrystals ?? 0)+' Nova',title+' ordinary Nova');
    assert.equal(superReward,payout?'Super: '+payout.novaCrystals+' Nova':'Super starts at RB12',title+' SRB Nova');
    assert.equal(bonus,payout?'+'+payout.creditMultPercent+'% credits / +'+payout.xpMultPercent+'% XP':'',title+' SRB bonuses');
    if (payout) report.earned++;
    if(rank>=51) assert.deepEqual(rows.map(r=>r.name),expected.targets.filter(t=>t.rank===rank).map(t=>t.name));
    assert.match(header,new RegExp('Path '+p,'i'));
    assert.deepEqual(rows.map(r=>r.name).sort(),expected.targets.filter(t=>t.rank===rank).map(t=>t.name).sort());
    for (const row of rows) {
      const at='Path '+p+' RB'+rank+' '+row.name;
      const fusion=expected.uses(row.name).filter(t=>t.rank>rank);
      const next=expected.direct(row.name).find(t=>t.rank>rank);
      const coverage=expected.covers(row.name).filter(t=>t.rank>rank);
      const target=expected.targets.find(t=>t.rank===rank&&t.name===row.name);
      assert.equal(clean(row.finish),finish(target.quality),at+' current quality');
      assert.equal(row.variant,'quality-'+target.quality.toLowerCase().replace('default','base'),at+' color class');
      if(target.quality==='KYBER_RED') report.red++;
      assert.equal(row.nextCount,Number(!!next),at+' direct badge count');
      if(next) report.directNext++;
      checkCoverage(row,coverage,at);
      assert.equal(row.next.match(/RB\s*(\d+)/i)?.[1]||null,next ? String(next.rank) : null,at+' next '+row.next);
      assert.equal(row.sell,!next&&!fusion.length&&!coverage.length,at+' sell');
      assert.equal(/Fusion only/.test(row.summary),Boolean(!next&&fusion.length),at+' Fusion only label');
      checkDetails(row,fusion,55,at);
      report.rankRows++;
      if(fusion.length) report.rankFusionRows++;
    }
    report.cards++;
  });
  caps.forEach((rows,i)=>{
    const limit=i+1;
    const want=expected.through(limit);
    report.capRows+=want.size;
    assert.equal(filters[i],[...want.values()].filter(item=>item.fusion.length).length,'ingredient filter total '+limit);
    assert.deepEqual(rows.map(r=>r.name).sort(),[...want.keys()].sort(),'Path '+p+' max RB'+limit+' roster');
    for(const row of rows) {
      const at='Path '+p+' max RB'+limit+' '+row.name;
      const {last,quality,fusion,directLast,coverage}=want.get(row.name);
      checkCoverage(row,coverage,at,true);
      const variant = directLast ? finish(quality) : 'INGREDIENT ONLY';
      const direct = directLast && directLast < last ? ' · TO RB'+directLast : '';
      assert.equal(clean(row.finish),variant+direct,at+' exact direct use and quality');
      assert.equal(row.last,'RB'+last,at+' last');
      assert.equal(row.quality,'quality-'+quality.toLowerCase(),at+' variant');
      checkDetails(row,fusion,limit,at);
      report.quickRows++;
    }
    report.limits++;
  });
  report.paths++;
  console.log('Path '+p+' passed ('+report.cards+' cards, '+report.quickRows+' quick rows so far)');
}

function listen(page) {
  page.setDefaultTimeout(35000);
  page.on('requestfailed',r=>{const e=r.failure()?.errorText;if(e&&!e.includes('ABORTED')) console.log('Request failed',e,r.url())});
  page.on('pageerror',e=> report.errors.push(e.message));
  page.on('response',r=>{ if(r.status()>=400) report.errors.push(r.status()+' '+r.url()); });
  page.on('requestfailed',r=>{ const msg=r.failure()?.errorText; if(!msg?.includes('ABORTED')) report.errors.push(msg+' '+r.url()); });
}
async function ready(page, url) {
  await page.goto(url, {waitUntil:'domcontentloaded',timeout:90000});
  await page.locator('#quick-grid .quick-card').first().waitFor({state:'attached',timeout:50000});
  await page.locator('#rank-results .rank-card').first().waitFor({state:'attached'});
  assert.equal(await page.locator('#quick-max-rank option').count(),55);
  assert.equal(await page.locator('[data-view]').count(),7);
  assert.equal(await page.locator('[data-quick-cycle]').count(),6);
  assert.doesNotMatch(await page.title(),/\bcycles?\b/i);
  assert.doesNotMatch(await page.locator('body').innerText(),/\bcycles?\b/i);
}
async function capture(page,name) {
  console.log('Checking images in',name);
  await page.waitForFunction(()=>[...document.images].every(img=>{
    const rect=img.getBoundingClientRect();
    return !img.checkVisibility() || !rect.width || !rect.height || rect.top>=innerHeight || rect.bottom<=0 || (img.complete&&img.naturalWidth>0);
  }),null,{timeout:60000}).catch(async error=>{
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
const canon = val=>clean(val).replace(/[^A-Z0-9]/g,'');
const game = require('../source/droids.json').filter(d=>d.type==='PROTOCOL');
const protocolVariants = 'DEFAULT GOLD DIAMOND RAINBOW BESKAR GALACTIC STELLAR SCOURGE KYBER KYBER_GREEN KYBER_BLUE KYBER_PURPLE KYBER_YELLOW KYBER_RED'.split(' ');
const ordinary = ['SA-5','LOM','PZ','TDA','KL-NK'];
const iconics = ['C-3PO','Scourge Prime'];
const names = [...ordinary,...iconics];
assert.deepEqual(game.map(d=>canon(d.name)).sort(),names.map(canon).sort());
const allKeys=names.flatMap(name=>(iconics.includes(name)?['DEFAULT']:protocolVariants).map(v=>name+'/'+v)).sort();
assert.equal(allKeys.length,72);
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
const center=loc=>loc.evaluate(el=>el.scrollIntoView({behavior:'instant',block:'center'}));
const frames=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
const isOpen=loc=>loc.evaluate(el=>el.open);
const summary=details=>details.locator(':scope > summary');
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
      assert.deepEqual(item.details.map(r=>r.variant).sort(),[...protocolVariants].sort(),name+' variant roster');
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

async function verifyRewardsAndProtocol(page,width) {
  await page.locator('#nova-heading > summary').click();
  await page.locator('#nova-heading details > summary').click();
  const numbers=await page.locator('#nova-heading table tbody tr:visible').evaluateAll(rows=>
    rows.map(row=>[...row.cells].map(c=>c.textContent.trim().replaceAll(',',''))));
  assert.deepEqual(numbers,ref.rewards.map(r=>['RB'+r.rebirth,String(r.regularNovaCrystals),String(r.novaCrystals)]));
  const stats={width,novaRows:numbers.length,summaryChecks:0,matrixChecks:[]};
  await page.locator('#protocol-stations > summary').click();
  await page.locator('#protocol-unlocks > summary').click();
  const opened=await page.locator('#protocol-unlocks tbody td').evaluateAll(cells=>
    cells.map(c=>[c.firstChild.textContent.trim(),c.querySelector('small')?.textContent.trim()]));
  assert.deepEqual(opened,[['RB2','500K'],['RB14','11B'],['RB6','10M'],['RB18','280B'],['RB10','400M'],['RB22','3.9T']]);
  stats.unlocks=opened.length;
  const picker=page.locator('#protocol-variant');
  await picker.selectOption('KYBER_RED');
  await validate(page,'KYBER_RED',0,false,stats,true);
  await setLevel(page,23);
  await page.locator('#protocol-linked').check();
  await validate(page,'KYBER_RED',23,true,stats,true);
  await page.locator('.protocol-row[data-droid="KL-NK"] > summary').click();
  const red=page.locator('.protocol-row[data-droid="KL-NK"] tr[data-variant="KYBER_RED"]');
  assert.equal(await red.getAttribute('aria-current'),'true');
  assert(await red.isVisible());
  await center(red);
  await capture(page,width+'-protocol-red');
  report.protocolChecks.push(stats);
}

async function verifyClock(browser) {
  const page = await browser.newPage({timezoneId:'Asia/Tokyo',viewport:{width:390,height:900}});
  listen(page);
  const start=Date.parse('2026-12-26T21:00:00.000Z');
  await page.clock.install({time:new Date(start-60000)});
  await page.clock.pauseAt(new Date(start-1000));
  const url=new URL('/?path=1&search=RB51-55',root).href;
  await ready(page,url);
  const notice=page.locator('#rank-launch');
  assert.equal(Date.parse(await notice.locator('time').getAttribute('datetime')),start);
  assert.match(await notice.innerText(),/Dec 26 at 3 PM CT/i);
  assert(await notice.isVisible());
  await page.clock.runFor(999);
  assert(await notice.isVisible(),'Unlock text hidden early');
  const observed=[await page.evaluate(()=>new Date().toISOString())];
  await page.clock.runFor(1);
  assert(await notice.isHidden(),'Unlock text still visible at launch');
  observed.push(await page.evaluate(()=>new Date().toISOString()));
  assert.deepEqual(observed,['2026-12-26T20:59:59.999Z','2026-12-26T21:00:00.000Z']);
  assert(await page.locator('#late-ranks').isVisible());
  assert.equal(await page.locator('.rank-card:visible').count(),5);
  await page.clock.fastForward(26*3600000);
  await ready(page,url);
  assert(await notice.isHidden(),'Post-launch load showed future message');
  assert.equal(await page.locator('.rank-card:visible').count(),5);
  report.launch={timezone:'Asia/Tokyo',observed,after24HourEvent:await page.evaluate(()=>new Date().toISOString())};
  await page.close();
}
async function checkDownload(page,button,width,nameRe) {
  const [done]=await Promise.all([page.waitForEvent('download'),button.click()]);
  const name=width+'-'+done.suggestedFilename();
  assert.match(name,nameRe);
  await done.saveAs(file(name));
  const png=fs.readFileSync(file(name));
  assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
  assert(png.length>15000);
  report.downloads.push({name,bytes:png.length,width:png.readUInt32BE(16),height:png.readUInt32BE(20)});
}
async function inspectLayouts(page,viewport,scenario) {
  await page.setViewportSize({width:viewport,height:920});
  await frames(page);
  const leaks=await page.evaluate(()=>{
    const selectors=[
      '.rank-meta','.rank-update','.rank-range > summary','.rank-toolbar','.target','.rank-card','.rewards','.bonus',
      '.quick-card','.quick-grid-wrap','.quick-controls','#quick-summary','.quick-guide','.quick-quality',
      'details.fusion-use','.fusion-recipe','details.coverage-use','details.coverage-use > *',
      '#protocol-stations :is(summary,button,select,.protocol-row,.protocol-credit,.protocol-craft,.protocol-total,th,td,h2,h3,h4,p,details,fieldset,label,table)',
      '#nova-heading :is(table,td,th,summary)'
    ].join(',');
    const bad=[...document.querySelectorAll(selectors)].filter(el=>el.checkVisibility()&&el.clientWidth>0&&el.scrollWidth>el.clientWidth+1);
    return {page:document.documentElement.scrollWidth-innerWidth, n:bad.length,
      examples:bad.slice(0,5).map(el=>[el.className,el.innerText.slice(0,110),el.clientWidth,el.scrollWidth])};
  });
  assert(leaks.page<=0&&!leaks.n,scenario+' overflow '+viewport+' '+JSON.stringify(leaks));
}
async function activate(locator,touch) {
  await center(locator);
  if(touch) await locator.tap();
  else {await locator.focus();await locator.press('Enter');}
  await frames(locator.page());
}
async function demo(browser,width) {
  console.log('Checking',width);
  const touch=width<600;
  const page=await browser.newPage({viewport:{width,height:touch?880:1000},hasTouch:touch});
  const list=touch?[390,320,360,375,420,560,600,768]:[1440,900,1024,1280,1600,1920];
  listen(page);
  await page.clock.setFixedTime(new Date('2026-12-26T20:25:00Z'));
  await ready(page,new URL('/?path=5&search=RB51-55',root).href);
  const filter=page.locator('#rank-search');
  const late=page.locator('#late-ranks');
  const visibleTitles=()=>page.locator('.rank-card:visible h3').allTextContents();
  const added=['RB51','RB52','RB53','RB54','RB55'];
  assert.deepEqual(await visibleTitles(),added);
  assert.equal(await late.getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('.target.quality-kyber_red:visible').count(),4);
  assert.equal(await page.inputValue('#quick-max-rank'),'55');
  await capture(page,width+'-path5-51-55');
  for(const w of list) await inspectLayouts(page,w,'New ranks');
  await page.setViewportSize({width,height:touch?880:1000});
  await activate(late,touch);
  assert.equal(await filter.inputValue(),'');
  assert.equal(await page.locator('.rank-range').count(),6);
  const finalRange=page.locator('.rank-range').last();
  assert.match(await finalRange.locator(':scope > summary').innerText(),/RB51\s*[–-]\s*RB55/);
  await activate(finalRange.locator(':scope > summary'),touch);
  assert.deepEqual(await visibleTitles(),added);
  await page.locator('#rebirth-paths > summary').click();
  assert.equal(await isOpen(page.locator('#rebirth-paths')),false);
  await filter.fill('Red Kyber');
  assert.deepEqual(await visibleTitles(),added.slice(2));
  await filter.fill('');
  assert.deepEqual(await visibleTitles(),added);
  await activate(late,touch);
  assert.deepEqual(await visibleTitles(),added);
  for (const rank of added) {
    await filter.fill(rank);
    assert.deepEqual(await visibleTitles(),[rank]);
  }
  await center(page.locator('.rank-card').first());
  await capture(page,width+'-path5-rb55');
  await page.locator('[data-view="all"]').click();
  await filter.fill('RB51–RB55');
  assert.equal(await page.locator('.rank-card:visible').count(),30);
  for(const query of ['red','Kyber Red','Red Kyber']) {
    await filter.fill(query);
    assert.equal(await page.locator('.rank-card:visible').count(),18);
    assert.equal(await page.locator('.target.quality-kyber_red:visible').count(),24);
  }
  await page.locator('[data-view="5"]').click();
  await filter.fill('B2 Heavy');
  const at=rank=>page.locator('.rank-card').filter({has:page.locator('h3',{hasText:new RegExp('^RB'+rank+'$')})});
  const target=at(15).locator('.target').filter({has:page.locator('.target-name',{hasText:/^B2 HEAVY$/})});
  assert.match(await target.locator('.next').innerText(),/RB53/);
  const reminder=target.locator('.fusion-use summary');
  assert.doesNotMatch(await reminder.innerText(),/fusion only/i);
  assert.match(await reminder.innerText(),/RB47/);
  await activate(reminder,touch);
  assert.match(await target.locator('.fusion-use').innerText(),/ARM-CORE/);
  assert.equal(clean(await at(53).locator('.target.quality-kyber_red .target-name').innerText()),'B2 HEAVY');
  await center(at(15));
  await capture(page,width+'-path5-b2-heavy');
  await page.locator('#quick-lists > summary').click();
  const max=page.locator('#quick-max-rank');
  const q=page.locator('#quick-grid .quick-card > ul > li').filter({has:page.locator('.quick-name',{hasText:/^B2 HEAVY$/})});
  await q.evaluate(row=>row.closest('details.quick-card').open=true);
  assert.equal(await q.locator('.quick-last').innerText(),'RB53');
  assert.equal(clean(await q.locator('.quick-quality').innerText()),'KYBER RED');
  await max.selectOption('52');
  assert.equal(await q.locator('.quick-last').textContent(),'RB47');
  await max.selectOption('38');
  assert.equal(await q.locator('.quick-last').textContent(),'RB15');
  await q.evaluate(row=>row.closest('details.quick-card').open=true);
  await activate(q.locator('.fusion-use summary'),touch);
  assert.match(await q.locator('.fusion-recipe.beyond-limit').innerText(),/ARM-CORE/i);
  await max.selectOption('54');
  await checkDownload(page,page.locator('#quick-download-filtered'),width,/quick-list-path-5-rb54\.png$/i);
  await max.selectOption('55');
  assert(await page.locator('#quick-download-link').isVisible());
  await page.check('#fusion-only');
  await checkDownload(page,page.locator('#quick-download-filtered'),width,/ingredients-path-5-rb55\.png$/i);
  await page.uncheck('#fusion-only');
  await verifyRewardsAndProtocol(page,width);

  await filter.fill('');
  await page.locator('[data-view="all"]').click();
  await page.locator('#rank-expand').click();
  await page.evaluate(()=>document.querySelectorAll('details.fusion-use, details.coverage-use, details.quick-card, details.protocol-row').forEach(d=>d.open=true));
  assert.equal(await page.locator('.rank-card:visible').count(),330);
  for(const w of list) {
    await inspectLayouts(page,w,'Expanded sections');
    report.widths.push(w);
  }
  await page.locator('#rank-collapse').click();
  assert.equal(await page.locator('.rank-card:visible').count(),0);
  await ready(page,new URL('/?path=5&max=53&ingredients=1#quick-lists',root).href);
  assert.equal(await page.inputValue('#quick-max-rank'),'53');
  assert.equal(await page.isChecked('#fusion-only'),true);
  assert(await isOpen(page.locator('#quick-lists')));
  assert.equal(await q.locator('.quick-last').textContent(),'RB53');
  assert.equal(clean(await q.locator('.quick-quality').textContent()),'KYBER RED');
  report.devices.push({width,touch,searchRanks:added,redSearches:3,downloads:2,folds:true,ingredientLink:true});
  await page.close();
}
(async()=>{
  const browser=await chromium.launch({headless:true,args:['--disable-http2','--disable-quic']});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:1000}});
    listen(page);
    await ready(page,root.href);
    assert.equal(await page.inputValue('#quick-max-rank'),'55');
    for(let p=1;p<=6;p++) checkPath(p,await page.evaluate(inspectPath,p));
    assert.equal(report.cards,330);
    assert.equal(report.rankRows,990);
    assert.equal(report.red,24);
    assert.equal(report.earned,264);
    assert.equal(report.limits,330);
    assert.equal(report.ingredientFilters,330);
    assert.equal(report.quickRows,report.capRows);
    await page.close();
    await verifyClock(browser);
    for(const width of [390,1440]) await demo(browser,width);
    assert.deepEqual(report.errors,[]);
    report.passed=true;
    console.log(JSON.stringify(report));
  } catch(e) {
    report.passed=false;
    report.failure=e.stack;
    throw e;
  } finally {
    fs.writeFileSync(file('validation.json'),JSON.stringify(report,null,2));
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
