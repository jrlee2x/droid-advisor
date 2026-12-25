
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const base=process.argv[2],phase=process.argv[3],widths=[320,360,375,390,430,600,710,760,768,920,1024,1051,1280,1440,1920];
const out=n=>path.join(__dirname,phase+'-'+n);
const recipeData=require('../../rebirth-chart-site/assets/fusion-recipes.json').recipes;
(async()=>{
 const b=await chromium.launch({channel:'msedge',headless:true});
 try{
 const ctx=await b.newContext({viewport:{width:1440,height:960},reducedMotion:'reduce'});
 const p=await ctx.newPage(),errors=[],bad=[];
 p.setDefaultTimeout(14000);p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())});p.on('dialog',d=>d.accept());
 const goto=async route=>p.goto(base+route,{waitUntil:'domcontentloaded'});
 const count=async (sel,num)=>assert.equal(await p.locator(sel).count(),num,sel);
 const visible=async sel=>p.locator(sel).first().waitFor({state:'visible'});
 const screenshot=async (n)=>{await p.waitForFunction(()=>[...document.querySelectorAll('.recipe-samples img, .site-bar img, .recipe-table img')].every(i=>!i.checkVisibility()||!i.getBoundingClientRect().width||i.getBoundingClientRect().top>innerHeight||i.naturalWidth));await p.screenshot({path:out(n+'.png')})};
 const size=async w=>p.setViewportSize({width:w,height:w<=600?855:960});
 async function layout(stage,all=true){
 for(const w of all?widths:[320,390,760,1051,1440]){
   await size(w);
   const leaks=await p.evaluate(()=>[...document.querySelectorAll('main,summary, .fold-tools, .fusion-toolbar, .chart-controls, .sub-reference, .rank-toolbar,.income-controls, .recipe-table, .extra-group')].filter(e=>e.checkVisibility()&&e.clientWidth&&e.scrollWidth>e.clientWidth+1).slice(0,4).map(e=>[e.tagName,e.className,e.innerText.slice(0,38),e.clientWidth,e.scrollWidth]));
   if(leaks.length)bad.push({w,stage,leaks});
   if([390,1440].includes(w)){await p.evaluate(()=>scrollTo(0,0));await screenshot(stage+'-'+w)}
 }
 await size(1440);
 }
 await goto('fusion');
 await visible('#group-mythic');
 await count('.fusion-group',5);await count('details.reference',5);await count('details[open]',0);await count('.fusion-recipe-card',28);
 await layout('fusion');
 await p.locator('#group-mythic summary').press('Space');await count('#group-mythic[open]',1);
 await p.click('[data-period=hour]');await count('.fusion-group[open]',1);await count('#group-mythic[open]',1);
 await p.fill('#recipe-search','B2 Heavy');await visible('#group-epic .fusion-output');await count('.fusion-recipe-card',1);
 assert.equal(await p.textContent('.fusion-output'),'ARM-CORE');
 await p.fill('#recipe-search','');await count('#group-mythic[open]',1);await count('.fusion-group[open]',1);
 await p.click('[data-rarity="RARE"]');await count('#group-rare[open]',1);
 await p.click('[data-rarity="ALL"]');await count('#group-mythic[open]',1);
 await p.click('#fusion-expand');await count('details[open]',10);
 await count('.recipe-table tbody tr:visible',28);await count('.shopping-item',38);await count('#fusion-income-table tbody tr',28);
 await layout('expanded',false);
 const first=p.locator('#group-mythic summary');
 await p.evaluate(()=>document.querySelector('#group-mythic .fusion-recipe-card:nth-child(6)').scrollIntoView({block:'center',behavior:'instant'}));
 assert.ok((await first.boundingBox()).y<=2);
 await first.click();await count('#group-mythic[open]',0);
 await p.waitForFunction(()=>Math.abs(document.querySelector('#group-mythic summary').getBoundingClientRect().top)<15);
 await p.click('#fusion-collapse');await count('details[open]',0);
 await p.fill('#recipe-search','not-a-droid-found');await visible('#empty-results');await p.click('#clear-search');
 for(const id of ['shopping','scourge-fusion','fusion-income','fusion-impact','upgrade-chip-costs']){
   const link=`.quick-jumps [href="#${id}"]`,sel='#'+id;
   await p.click(link);await visible(sel+'[open]');
   await p.click(sel+' > summary');await count(sel+'[open]',0);await p.click(link);await visible(sel+'[open]');
   if(id==='fusion-impact'){
     await p.selectOption('#impact-colors','colors');await count('#fusion-impact-table tbody tr',28);
     await p.selectOption('#impact-colors','variants');await p.click('#open-impact-viewer');await visible('#chart-lightbox[open]');await p.keyboard.press('Escape');
   }
   await p.click(sel+' > summary');
 }
 await goto('fusion#group-legendary');await visible('#group-legendary[open] .fusion-output');
 await goto('fusion#shopping');await visible('#shopping[open] .shopping-item');
 await goto('fusion#fusion-impact');await visible('#fusion-impact[open] #impact-colors');
 await goto('droids');await p.locator('.rarity-toggle').first().waitFor({state:'attached'});await count('details[open]',0);
 await layout('income',false);await p.click('#income-expand');await count('.droid-name:visible',115);
 await p.click('#income-collapse');await count('details[open]',0);
 await p.fill('#droid-search','Boss B9');await count('.droid-name:visible',1);
 await goto('droids#income-table');await visible('#income-table[open] .rarity-toggle');
 await goto('droids#scourge-income-heading');await visible('#scourge-income-heading[open]');
 await goto('');await visible('#rank-results .rank-range');
 await p.click('#rebirth-paths > summary');await count('#rebirth-paths[open]',0);
 await p.fill('#rank-search','RB44');await visible('#rank-results .rank-card');await p.fill('#rank-search','');
 await p.click('#iconic-traits > summary');await visible('#iconic-grid .iconic-card');
 await p.click('#iconic-results > summary');await p.fill('#trait-search','C-3PO');await count('.iconic-card:visible',1);
 await p.click('#guide-tab');await count('#trait-guide .sub-reference[open]',2);
 await p.locator('#trait-guide .sub-reference summary').first().click();await count('#trait-guide .sub-reference[open]',1);
 await p.click('#iconic-eligible');await count('#trait-guide .sub-reference[open]',2);
 await p.click('#protocol-stations > summary');await p.click('.protocol-notes summary');await count('.protocol-notes[open]',0);
 await goto('scourge');await p.click('#expand');await count('.book-page[open]',5);await p.click('#expand');await count('.book-page[open]',0);
 await p.click('[data-view=blueprints]');await p.click('#expand-blueprints');await count('#shopping .part[open]',73);
 await p.click('#expand-blueprints');await count('#blueprints details[open]',0);await p.fill('#search-blueprints','ARM-CORE');await visible('#outstanding[open] [data-part="ARG"]');
 await p.click('[data-view=index]');await p.click('#all-have');await p.click('[data-view=extras]');
 await p.click('#expand-extras');await count('.extra-group[open]',5);await count('#sell-list .row:visible',101);
 await p.click('#expand-extras');await count('.extra-group[open]',0);
 const result={base,errors,bad,widths,recipes:recipeData.length};fs.writeFileSync(out('fold-tests.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result).slice(0,1200));
 assert.deepEqual(bad,[]);assert.deepEqual(errors,[]);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

