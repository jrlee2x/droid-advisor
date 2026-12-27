'use strict';
// Run with node artifacts/direct-uses-2026-12-22/check_direct_uses.cjs BASE_URL LABEL. Only the reviewed fixture supplies game facts.
const { chromium } = require('C:/Users/JoshuaLee/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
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
const report = {base:root.href, paths:0, cards:0, rankRows:0, rankFusionRows:0, directNext:0, coverageRows:0, coverageTargets:0, quickCoverageRows:0, quickCoverageTargets:0, limits:0, quickRows:0,
  beyondLimitRecipes:0, matchedRecipes:0, widths:[], screenshots:[], downloads:[], errors:[]};
function finish(quality) {
  return quality.replace('DEFAULT','BASE').replace('_',' ') + (['KYBER_BLUE','KYBER_PURPLE'].includes(quality) ? '+' : '');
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
  const ranks = [...document.querySelectorAll('.rank-card')].map(el=>({title:one(el,'h3'), header:one(el,'header'),
    rows:[...el.querySelectorAll('.target')].map(e=>({...read(e),next:one(e,'.next'),nextCount:e.querySelectorAll('.next').length,
      sell:!!e.querySelector('.sell'),finish:one(e,'.finish')
    }))}));
  const caps = [];
  const filters = [];
  for(let n=1;n<=50;n++) {
    quick.value=String(n);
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
  assert.equal(ranks.length,50);
  ranks.forEach(({title,header,rows},i)=>{
    const rank=i+1;
    assert.equal(title,'RB'+rank);
    assert.match(header,new RegExp('Path '+p,'i'));
    assert.deepEqual(rows.map(r=>r.name).sort(),expected.targets.filter(t=>t.rank===rank).map(t=>t.name).sort());
    for (const row of rows) {
      const at='Path '+p+' RB'+rank+' '+row.name;
      const fusion=expected.uses(row.name).filter(t=>t.rank>rank);
      const next=expected.direct(row.name).find(t=>t.rank>rank);
      const coverage=expected.covers(row.name).filter(t=>t.rank>rank);
      const target=expected.targets.find(t=>t.rank===rank&&t.name===row.name);
      assert.equal(clean(row.finish),finish(target.quality),at+' current quality');
      assert.equal(row.nextCount,Number(!!next),at+' direct badge count');
      if(next) report.directNext++;
      checkCoverage(row,coverage,at);
      assert.equal(row.next.match(/RB\s*(\d+)/i)?.[1]||null,next ? String(next.rank) : null,at+' next '+row.next);
      assert.equal(row.sell,!next&&!fusion.length&&!coverage.length,at+' sell');
      assert.equal(/Fusion only/.test(row.summary),Boolean(!next&&fusion.length),at+' Fusion only label');
      checkDetails(row,fusion,50,at);
      report.rankRows++;
      if(fusion.length) report.rankFusionRows++;
    }
    report.cards++;
  });
  caps.forEach((rows,i)=>{
    const limit=i+1;
    const want=expected.through(limit);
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
  page.setDefaultTimeout(60000);
  page.on('pageerror',e=> report.errors.push(e.message));
  page.on('response',r=>{ if(r.status()>=400) report.errors.push(r.status()+' '+r.url()); });
  page.on('requestfailed',r=>{ const msg=r.failure()?.errorText; if(!msg?.includes('ABORTED')) report.errors.push(msg+' '+r.url()); });
}
async function ready(page, url) {
  await page.goto(url, {waitUntil:'domcontentloaded',timeout:90000});
  await page.locator('#quick-grid .quick-card').first().waitFor();
  assert.equal(await page.locator('[data-view]').count(),7);
  assert.equal(await page.locator('[data-quick-cycle]').count(),6);
  assert.doesNotMatch(await page.title(),/\bcycles?\b/i);
  assert.doesNotMatch(await page.locator('body').innerText(),/\bcycles?\b/i);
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
async function demo(browser,width) {
  const page=await browser.newPage({viewport:{width,height:width>=900?1000:880},hasTouch:width<600});
  listen(page);
  await ready(page,new URL('/?path=4&search=RB44',root).href);
  assert.equal(await page.locator('[data-view="4"]').getAttribute('aria-pressed'),'true');
  const only=page.locator('.rank-card');
  const scrp=only.locator('.target').filter({has:page.locator('.target-name',{hasText:/^SCRP-R$/})});
  assert.equal(await only.locator('h3').innerText(),'RB44');
  assert.equal(await scrp.locator('.next, .sell').count(),0);
  assert.equal(clean(await scrp.locator('.finish').innerText()),'KYBER');
  const disclose=scrp.locator('details.coverage-use summary');
  const preview=clean(await disclose.innerText());
  assert.match(preview,/\bRB46\b/);
  assert.match(preview,/\bR6\b/);
  assert.match(preview,/KYBER BLUE\+/);
  if(width<600) await disclose.tap(); else { await disclose.focus(); await disclose.press('Enter'); }
  const expanded=scrp.locator('details.coverage-use[open]');
  await expanded.waitFor({state:'visible'});
  const body=clean(await expanded.innerText());
  assert.match(body,/\bRB46\b/);
  assert.match(body,/\bR6\b/);
  assert.match(body,/KYBER BLUE\+/);
  await only.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await capture(page,width+'-path4-rb44');
  await page.fill('#rank-search','RB46');
  assert.equal(await only.locator('h3').innerText(),'RB46');
  assert.equal(await only.locator('.target-name',{hasText:/^SCRP-R$/}).count(),0);
  const r6=only.locator('.target').filter({has:page.locator('.target-name',{hasText:/^R6$/})});
  assert.equal(clean(await r6.locator('.finish').innerText()),'KYBER BLUE+');
  await only.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await capture(page,width+'-path4-rb46');
  const qScrp=page.locator('#quick-grid .quick-card > ul > li').filter({has:page.locator('.quick-name',{hasText:/^SCRP-R$/})});
  assert.equal(await qScrp.locator('.quick-last').innerText(),'RB44');
  assert.equal(clean(await qScrp.locator('.quick-quality').innerText()),'KYBER');
  await page.selectOption('#quick-max-rank','44');
  assert.equal(await qScrp.locator('.quick-last').innerText(),'RB44');
  const covered=clean(await qScrp.locator('details.coverage-use summary').innerText());
  assert.match(covered,/\bRB46\b/);
  assert.match(covered,/\bR6\b/);
  assert.match(covered,/KYBER BLUE\+/);
  await qScrp.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await capture(page,width+'-path4-quick44');
  await ready(page,new URL('/?path=5&search=B2+Heavy',root).href);
  assert.equal(await page.locator('[data-view="5"]').getAttribute('aria-pressed'),'true');
  assert.equal(clean(await page.inputValue('#rank-search')),'B2 HEAVY');
  const card=page.locator('.rank-card').filter({has:page.locator('h3',{hasText:/^RB15$/})});
  const target=card.locator('.target').filter({has:page.locator('.target-name',{hasText:/^B2 HEAVY$/})});
  const summary=target.locator('details.fusion-use summary');
  assert.match(await summary.innerText(),/Fusion only/i);
  if(width<600) await summary.tap(); else { await summary.focus(); await summary.press('Enter'); }
  const recipe=target.locator('.fusion-recipe');
  await recipe.waitFor({state:'visible'});
  assert.match(await recipe.innerText(),/ARM-CORE/i);
  const color=await summary.evaluate(el=>getComputedStyle(el).color);
  const [r,g,b]=color.match(/\d+/g).map(Number);
  assert(r>g&&g>b,'Expected amber summary, observed '+color);
  await card.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await capture(page,width+'-path5-rb15');
  await page.selectOption('#quick-max-rank','38');
  const quick=page.locator('#quick-grid .quick-card > ul > li').filter({has:page.locator('.quick-name',{hasText:/^B2 HEAVY$/})});
  const qs=quick.locator('details.fusion-use summary');
  if(width<600) await qs.tap(); else await qs.click();
  await quick.locator('.fusion-recipe.beyond-limit').waitFor({state:'visible'});
  await quick.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await capture(page,width+'-path5-max38');
  const [done] = await Promise.all([page.waitForEvent('download'),page.locator('#quick-download-filtered').click()]);
  assert.match(done.suggestedFilename(),/path-?5.*rb38.*\.png$/i);
  const name = width+'-'+done.suggestedFilename();
  await done.saveAs(file(name));
  const png=fs.readFileSync(file(name));
  assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
  assert(png.length>15000);
  report.downloads.push({name,bytes:png.length,width:png.readUInt32BE(16),height:png.readUInt32BE(20)});
  await page.check('#fusion-only');
  await page.selectOption('#quick-max-rank','50');
  const [filtered]=await Promise.all([page.waitForEvent('download'), page.locator('#quick-download-filtered').click()]);
  assert.match(filtered.suggestedFilename(),/ingredients-path-5-rb50/);
  await filtered.saveAs(file(width+'-'+filtered.suggestedFilename()));
  await page.uncheck('#fusion-only');
  await page.fill('#rank-search','');
  await page.locator('[data-view="all"]').click();
  assert.equal(await page.locator('.rank-card').count(),300);
  await page.selectOption('#quick-max-rank','50');
  await page.evaluate(()=>document.querySelectorAll('details.fusion-use, details.coverage-use').forEach(d=>d.open=true));
  for(const w of width<600?[390,320,360,420,600,768]:[1440,1024,1280,1600,1920]) {
    await page.setViewportSize({width:w,height:900});
    const leaks=await page.evaluate(()=>{
      const bad=[...document.querySelectorAll('.target,.rank-card,.quick-card,.quick-grid-wrap,details.fusion-use,.fusion-recipe,details.coverage-use,details.coverage-use > *')].filter(el=>el.scrollWidth>el.clientWidth+1);
      return {page:document.documentElement.scrollWidth-innerWidth, n:bad.length,
        examples:bad.slice(0,3).map(el=>[el.className,el.innerText.slice(0,140),el.clientWidth,el.scrollWidth])};
    });
    assert(leaks.page<=0&&!leaks.n,'Overflow '+w+' '+JSON.stringify(leaks));
    report.widths.push(w);
  }
  assert.doesNotMatch(await page.locator('body').innerText(),/\bcycles?\b/i);
  await page.close();
}
(async()=>{
  fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({headless:true});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:1000}});
    listen(page);
    await ready(page,root.href);
    for(let p=1;p<=6;p++) checkPath(p,await page.evaluate(inspectPath,p));
    await ready(page,new URL('/?path=5&max=38&ingredients=1#quick-lists',root).href);
    assert.equal(await page.inputValue('#quick-max-rank'),'38');
    assert.equal(await page.isChecked('#fusion-only'),true);
    assert.equal(await page.locator('.quick-name').filter({hasText:'B2 HEAVY'}).count(),1);
    assert.equal(await page.locator('.quick-name').filter({hasText:'B2 SUPER'}).count(),0);
    assert(Math.abs(await page.locator('#quick-lists').evaluate(el=>el.getBoundingClientRect().top))<3);
    await capture(page,'quick-ingredients');
    assert.equal(report.cards,300);
    assert.equal(report.rankRows,900);
    assert.equal(report.rankFusionRows,244);
    assert.equal(report.directNext,484);
    assert.equal(report.coverageRows,16);
    assert.equal(report.coverageTargets,18);
    assert.equal(report.quickCoverageRows,102);
    assert.equal(report.quickCoverageTargets,119);
    assert.equal(report.limits,300);
    assert.equal(report.quickRows,10920);
    await page.close();
    for(const width of [1440,390]) await demo(browser,width);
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


