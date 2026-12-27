'use strict';
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || process.env.LOCALAPPDATA + '/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
const fs=require('node:fs'), assert=require('node:assert/strict'), path=require('node:path');
const base=new URL(process.argv[2]), phase=process.argv[3], results={errors:[],checks:[]};
const all=require('../source/droids.json');
const normalize=s=>s.toUpperCase().replace(/[^A-Z0-9]/g,'');
const red=new Map(all.filter(d=>d.variants.KYBER_RED).map(d=>[normalize(d.name),d.variants.KYBER_RED.income]));
(async()=>{
 const browser=await chromium.launch({headless:true});
 try {
 for(const width of [390,1440]){
 const page=await browser.newPage({viewport:{width,height:940}});
 page.on('pageerror',e=>results.errors.push(e.message));
 page.on('response',r=>{if (r.status()>=400) results.errors.push([r.url(),r.status()])});
 await page.goto(new URL('fusion',base).href);
 await page.locator('.fusion-recipe-card').first().waitFor({state:'attached'});
 for(const period of ['second','hour']){
 await page.locator('[data-period="'+period+'"]').click();
 const rows=await page.locator('.fusion-recipe-card').evaluateAll(els=>els.map(r=>[r.querySelector('.fusion-output').textContent,Number(r.querySelector('.kyber-red strong').textContent.replaceAll(',',''))]));
 assert.equal(rows.length,28);
 for(const [name,rate] of rows) assert(Math.abs(rate-red.get(normalize(name))*(period==='hour'?3600:1))<0.0001,name+' '+rate);
 results.checks.push({width,period,matched:rows.length});
 }
 await page.fill('#recipe-search','RIV-3T');
 await page.locator('.fusion-recipe-card .kyber-red strong').first().waitFor();
 assert.equal(await page.locator('.fusion-recipe-card .kyber-red strong').first().textContent(),'29,937,600,000');
 assert(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
 await page.locator('#fusion-impact > summary').click();
 await page.selectOption('#impact-colors','colors');
 assert.equal(await page.locator('#fusion-impact-table .kyber-red').textContent(),'Red');
 assert.equal(await page.locator('#fusion-impact-table tbody tr').count(),28);
 assert.doesNotMatch(await page.locator('body').textContent(), /Red is projected|Red preview|Red Kyber values are projected/i);
 await page.goto(new URL('droids',base).href);
 await page.waitForFunction(()=>document.querySelectorAll('#all-droids-table tr').length>=115);
 assert.match(await page.locator('body').textContent(),/4.8 respectively/);
 assert(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
 await page.close();
 }
 assert.deepEqual(results.errors,[]);results.passed=true;console.log(results);
 } finally {fs.writeFileSync(path.join(__dirname,phase+'-fusion.json'),JSON.stringify(results,null,2));await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
