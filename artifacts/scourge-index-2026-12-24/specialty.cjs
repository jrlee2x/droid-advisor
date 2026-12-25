'use strict';
// node specialty.cjs [path-to-html | http://127.0.0.1:8765/scourge | https://droid-advisor-rebirth-chart.vercel.app/scourge]
const {chromium,source,hosted,plannerContext}=require('./verify-planner.cjs');
const assert=require('node:assert/strict'), fs=require('node:fs');
(async()=>{
 const b=await chromium.launch({headless:true,channel:'msedge'});
 try{
 const errors=[];
 const context=await plannerContext(b,{width:390,height:844},errors);
 const p=await context.newPage();
 const tab=name=>p.click(`[data-view="${name}"]`);
 const num=async n=>assert.equal(await p.textContent('#total-blueprints'),String(n));
 const search=async n=>{await p.fill('#search-index',n);await p.click(`input[data-droid="${n}"]`)};
 const expand=async n=>p.locator(`[data-part="${n}"]`).evaluate(row=>row.open=true);
 await p.goto(source,{waitUntil:'load'});
 await p.locator('input[data-droid]').first().waitFor({state:'attached'});
 // Ignore site navigation logos. Decode only the checklist's own 101 portraits, even on lazy pages.
 const portraits=await p.locator('details.book-page').evaluateAll(async (pages,hosted)=>{
   const names=new Set(), images=new Set();
   for(const page of pages) {
     const wasOpen=page.open;
     page.open=true;
     for(const box of page.querySelectorAll('input[data-droid]')) {
       const img=box.closest('label').querySelector('img');
       if(!img) throw Error('Missing portrait for '+box.dataset.droid);
       if(!img.complete || !img.naturalWidth) {
         img.scrollIntoView({block:'center',behavior:'instant'});
         await new Promise(done=>requestAnimationFrame(done));
       }
       await img.decode();
       if(!img.naturalWidth||!img.naturalHeight) throw Error('Empty portrait for '+box.dataset.droid);
       const src=new URL(img.currentSrc || img.src);
       if(hosted ? src.origin!==location.origin : src.protocol!=='data:') throw Error('Unexpected portrait source for '+box.dataset.droid);
       names.add(box.dataset.droid);
       images.add(hosted?src.pathname:src.href);
     }
     page.open=wasOpen;
   }
   return {names:names.size,files:images.size};
 },hosted);
 assert.deepEqual(portraits,{names:101,files:101});
 await p.evaluate(()=>{localStorage.removeItem('DroidAdvisor.Scourgedex.v2');localStorage.setItem('droidAdvisor.scourge.dec24.fusions',JSON.stringify(['ARM-CORE','KL-NK','IGNORED']))});
 await p.reload();await p.locator('input[data-droid]').first().waitFor({state:'attached'});await num(151);assert.equal(await p.locator('input[data-droid]:checked').count(),2);
 await p.click('#all-need');await tab('blueprints');await num(157);
 assert.match(await p.textContent('#breakdown'),/101 Scourge.*56 flexible/);
 await p.selectOption('#scope','fusion');assert.match(await p.textContent('#breakdown'),/84 shown across 38.*28 Scourge.*56 flexible/);
 await p.selectOption('#source','crate');assert.equal(await p.locator('[data-blueprint]').count(),1);assert.equal(await p.getAttribute('[data-blueprint="PZ"]','data-qty'),'2');
 await p.selectOption('#scope','direct');assert.equal(await p.locator('[data-blueprint]').count(),4);
 await tab('index');await p.fill('#search-index','BU4D');assert.equal(await p.locator('input[data-droid]:visible').count(),1);
 await p.click('#all-have');await search('ARM-CORE');await search('ARG');await search('WHL-EX');await tab('blueprints');await num(7);
 await expand('ARG');await p.click('input[value="ARG"]');await num(6);assert.equal(await p.getAttribute('[data-blueprint="ARG"]','data-qty'),'3');
 await expand('B2 HEAVY');await p.click('input[value="ARM-CORE#2"]');await num(5);
 await p.click('#plan summary');await p.selectOption('[data-anchor="ARM-CORE"]','B2 HEAVY');await num(6);
 assert.match(await p.innerText('[data-blueprint="B2 HEAVY"] summary'),/1 Scourge/);
 await p.click('#undo');await num(5);
 await p.selectOption('[data-anchor="ARM-CORE"]','B2 HEAVY');await num(6);
 await p.click('#plan summary');await expand('ARG');await p.click('[data-fill="ARG"]');await num(3);
 await p.reload();await p.locator('input[data-droid]').first().waitFor({state:'attached'});await num(3);await tab('blueprints');assert.equal(await p.inputValue('[data-anchor="ARM-CORE"]'),'B2 HEAVY');
 await tab('extras');assert.equal(await p.locator('#sell-list .row').count(),96);
 const [dl]=await Promise.all([p.waitForEvent('download'),p.click('#export')]);const content=fs.readFileSync(await dl.path());
 await tab('index');await p.click('#all-need');await num(157);
 await p.setInputFiles('#backup',{name:'backup.json',mimeType:'application/json',buffer:content});
 await p.waitForFunction(()=>document.querySelector('#total-blueprints').textContent==='3');
 await tab('index');await search('ARM-CORE');await num(2);
 await tab('blueprints');await p.click('#gathered summary');await expand('ARG');
 assert.equal(await p.locator('[data-part="ARG"] input:checked').count(),2);
 for(const w of [320,360,375,390,480,620,640,710,768,970,994,1120,1440]){
   await p.setViewportSize({width:w,height:900});
   for(const v of ['index','blueprints','extras']){
    await tab(v);
    if(v==='index')await p.fill('#search-index','');
    if(v==='blueprints')await p.evaluate(()=>document.querySelectorAll('details').forEach(d=>d.open=true));
    const over=await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
    assert(!over,w+' overflow '+v);
   }
 }
 assert.deepEqual(errors,[]);
 console.log('Passed: 101 decoded images, upgrade from earlier progress, 157 slots, sources, scope, anchor changes, undo, collection, terminal extras, backup reload, consumption, 13 widths, no JS errors.', hosted?source:'offline');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
