'use strict';
// node verify-planner.cjs [path-to-html | http://127.0.0.1:8765/scourge | https://droid-advisor-rebirth-chart.vercel.app/scourge]
// Both planner checks use a fresh in-memory Edge profile. No personal browser sessions.
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
let chromium;
try { ({chromium} = require('playwright')); }
catch { ({chromium} = require(path.join(process.env.LOCALAPPDATA,'npm-cache','_npx','e41f203b7505f1fb','node_modules','playwright'))); }
const target = process.argv[2] || path.join(__dirname,'Scourge-Fusion-Checklist.html');
const url = /^(https?|file):/i.test(target) ? new URL(target) : pathToFileURL(target);
const hosted = url.protocol !== 'file:';
if(hosted) {
  assert(['http://127.0.0.1:8765','https://droid-advisor-rebirth-chart.vercel.app'].includes(url.origin),
    'Expected the local preview or the Droid Advisor production site');
  assert(!url.username && !url.password && /^\/scourge\/?$/.test(url.pathname),'Expected the public /scourge page');
}
const source = url.href;
async function plannerContext(browser,viewport,errors) {
  const context=await browser.newContext({viewport,offline:!hosted,serviceWorkers:'block'});
  context.setDefaultTimeout(hosted?30000:8000);
  context.setDefaultNavigationTimeout(hosted?90000:10000);
  await context.routeWebSocket(/.*/,ws=>ws.close());
  await context.route(/^https?:/i, route=>{
    const request=route.request();
    const resource=new URL(request.url());
    if(hosted && resource.origin===url.origin && request.method()==='GET') return route.continue();
    errors.push('Blocked request to '+resource.origin+resource.pathname);
    return route.abort();
  });
  context.on('response',response=>{
    if(response.status()>=400) errors.push(response.status()+' '+response.url().slice(0,160));
  });
  context.on('page',page=>{
    page.on('pageerror',error=>errors.push(error.message));
    page.on('dialog',dialog=>dialog.accept());
  });
  return context;
}
module.exports={chromium,source,hosted,plannerContext};
const {book,recipes,rarity} = require('./verified.json');
const all = Object.keys(book), regular = Object.keys(rarity), fusions = Object.keys(recipes);
assert.deepEqual([...all].sort(), [...regular,...fusions].sort());
assert.equal(all.length,101);
assert.equal(regular.length,73);
assert.equal(fusions.length,28);
const tally = wanted => {
  const counts={};
  for(const entry of wanted) {
    assert(Object.hasOwn(book,entry),entry);
    const parts=recipes[entry] || [entry];
    for(const part of parts) {
      assert(Object.hasOwn(rarity,part),part);
      counts[part]=(counts[part]||0)+1;
    }
  }
  return counts;
};
const sum = counts=>Object.values(counts).reduce((a,b)=>a+b,0);
assert.equal(sum(tally(all)),157);
assert.deepEqual(tally(['ARM-CORE','ARG','WHL-EX']),{ARG:4,'B2 HEAVY':1,MOUSE:2});
const stats={widths:[],scenarios:0,errors:[]};
async function layout(page,where) {
  const leaks=await page.evaluate(()=>{
    const bad=[...document.querySelectorAll('main,nav,button,label,article,h1,h2,p,summary,details,.toolbar')].filter(el=>
      el.checkVisibility()&&el.clientWidth&&el.scrollWidth>el.clientWidth+1);
    return {page:document.documentElement.scrollWidth-innerWidth,elements:bad.slice(0,3).map(el=>[el.tagName,el.className,el.innerText.slice(0,80),el.clientWidth,el.scrollWidth])};
  });
  assert(leaks.page<=0&&!leaks.elements.length,where+' '+JSON.stringify(leaks));
}

async function view(page,name) {
  const button=page.locator('[data-view="'+name+'"]');
  await button.click();
  if(name==='index') {
    await page.locator('details.book-page').first().waitFor();
    await page.locator('details.book-page').evaluateAll(pages=>pages.forEach(p=>p.open=true));
  }
}
async function verify(page,wanted,where) {
  await view(page,'index');
  const state=await page.locator('input[data-droid]').evaluateAll(items=>items.map(el=>[el.dataset.droid,el.checked]));
  assert.deepEqual(state.map(([d])=>d).sort(),[...all].sort(),where+' index roster');
  assert.deepEqual(state.filter(([,have])=>!have).map(([d])=>d).sort(),[...wanted].sort(),where+' missing index entries');
  const expected=tally(wanted);
  await view(page,'blueprints');
  const total=(await page.locator('#total-blueprints').textContent()).trim();
  assert.equal(Number(total),sum(expected),where+' blueprint total');
  const rows=await page.locator('[data-blueprint]').evaluateAll(items=>items.map(el=>[el.dataset.blueprint,Number(el.dataset.qty)]));
  assert.equal(rows.length,Object.keys(expected).length,where+' blueprint type count');
  assert.deepEqual(Object.fromEntries(rows),expected,where+' exact blueprint quantities');
  stats.scenarios++;
}
async function need(page,names) {
  await view(page,'index');
  for(const name of names) {
    const input=page.locator('input[data-droid="'+name+'"]');
    const detail=input.locator('xpath=ancestor::details[1]');
    await detail.evaluate(el=>el.open=true);
    await input.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await input.uncheck();
  }
}
if(require.main===module) (async()=>{
  const browser=await chromium.launch({headless:true,channel:'msedge'});
  try {
    const context=await plannerContext(browser,{width:1440,height:990},stats.errors);
    async function open() {
      const page=await context.newPage();
      await page.goto(source,{waitUntil:'load'});
      await page.locator('input[data-droid]').first().waitFor({state:'attached'});
      return page;
    }
    let page=await open();
    await verify(page,all,'Fresh index');
    for(const width of [320,390,1440]) {
      await page.setViewportSize({width,height:width<600?844:990});
      for(const tab of ['index','blueprints']) {
        await view(page,tab);
        await layout(page,width+' '+tab);
      }
      stats.widths.push(width);
    }
    await view(page,'index');
    await page.locator('#all-have').click();
    await verify(page,[],'All obtained');
    await need(page,['ARM-CORE']);
    await verify(page,['ARM-CORE'],'One recipe repeats ARG');
    await need(page,['WHL-EX','ARG']);
    await verify(page,['ARM-CORE','WHL-EX','ARG'],'Two recipes plus direct ARG');
    const mixed=['ARM-CORE','WHL-EX','ARG','A-LT','LOW-MO','MO-TRO','SKM-MR','R3'];
    await need(page,mixed.slice(3));
    await verify(page,mixed,'Six recipe A-LT copies plus one for its own entry');
    await page.close();
    page=await open();
    await verify(page,mixed,'Reopened in the same isolated browser');
    await view(page,'index');
    await page.locator('#all-need').click();
    await verify(page,all,'Reset full book');
    assert.deepEqual(stats.errors,[]);
    console.log(JSON.stringify({...stats,source,passed:true,initialNeeded:all.length,blueprints:sum(tally(all)),mixed:tally(mixed)}));
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
