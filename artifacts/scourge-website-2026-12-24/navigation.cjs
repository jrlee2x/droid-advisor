
const {chromium}=require('playwright'),path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url'),assert=require('node:assert/strict');
const url=process.argv[2],base=new URL(url).origin,phase=process.argv[3];
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const ctx=await browser.newContext({viewport:{width:1440,height:940}});
  const page=await ctx.newPage(),errors=[],bad=[],visits=[];
  page.setDefaultTimeout(16000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',d=>d.accept());
  page.on('response',r=>{if(r.status()>=400)errors.push([r.status(),r.url()])});
  const file=pathToFileURL(path.resolve(__dirname,'../scourge-index-2026-12-24/Scourge-Fusion-Checklist.html')).href;
  await page.goto(file);await page.click('#all-have');
  await page.evaluate(()=>{for(const n of ['ARG','ARM-CORE','WHL-EX','KL-NK'])document.querySelector(`input[data-droid="${n}"]`).click()});
  await page.click('[data-view="blueprints"]');
  await page.click('[data-part="ARG"] summary');await page.click('input[value="ARG"]');
  const [dl]=await Promise.all([page.waitForEvent('download'),page.click('#export')]);
  const content=fs.readFileSync(await dl.path());assert.equal(JSON.parse(content.toString()).have.length,97);
  await page.goto(url,{waitUntil:'domcontentloaded'});await page.locator('input[data-droid]').first().waitFor({state:'attached'});
  await page.waitForFunction(()=>document.querySelector('#total-blueprints').textContent==='157');
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.click('#import')]);
  await chooser.setFiles({name:'offline-checklist.json',mimeType:'application/json',buffer:content});
  await page.waitForFunction(()=>document.querySelector('#total-blueprints').textContent==='9');
  const peer=await ctx.newPage();await peer.goto(url,{waitUntil:'domcontentloaded'});await peer.locator('[data-droid="MOUSE"]').uncheck();
  await page.waitForFunction(()=>document.querySelector('#total-blueprints').textContent==='10');
  await peer.close();
  const widths=[320,360,375,380,381,390,412,480,520,521,600,710,760,761,768,820,890,891,960,990,991,1024,1050,1051,1180,1181,1251,1350,1440,1920];
  for(const route of ['/','/fusion','/droids','/scourge']){
   console.log('Testing',route);
   await page.goto(base+route,{waitUntil:'domcontentloaded'});
   const head=route==='/droids'?'.hero-link-row':'.site-bar';
   await page.locator(head+' a[href="/scourge"]').first().waitFor();
   for(const width of widths){
    await page.setViewportSize({width,height:width<650?864:940});
    const problems=await page.evaluate(sel=>{
     const header=document.querySelector(sel),box=header.getBoundingClientRect(),problems=[];
     const links=[...header.querySelectorAll('a,button')].map(el=>({bounds:el.getBoundingClientRect(),name:el.textContent.trim()}));
     for(const [i,{bounds:r,name}] of links.entries()){
      if(r.width<30||r.right>innerWidth+.1||r.left<0||r.right>box.right+1||r.bottom>box.bottom+1)problems.push([name,Math.round(r.right),Math.round(box.right)]);
      if(links.slice(i+1).some(({bounds:b})=>b.left<r.right-1&&b.top<r.bottom-1&&b.bottom>r.top+1&&b.right>r.left+1))problems.push(name+' overlaps');
     }
     return problems;
    },head);
    if(problems.length)bad.push([route,width,problems]);
    if((width===390||width===1440)&&['/','/scourge'].includes(route)){
      await page.waitForFunction(()=>[...document.querySelectorAll('.site-bar img, details[open] .book-cards img')].filter(i=>i.getBoundingClientRect().top<innerHeight).every(i=>i.naturalWidth));
      await page.screenshot({path:path.join(__dirname,`${phase}-${width}-${route==='/'?'home':'checklist'}.png`)});
    }
   }
   if(route!=='/scourge'){
     await page.click(head+' a[href="/scourge"]');await page.waitForURL(url);
     await page.waitForFunction(()=>document.querySelector('#total-blueprints')?.textContent==='10');
   }
   visits.push(route);
  }
  await page.click('[data-view="blueprints"]');await page.click('[data-part="ARG"] summary');
  await page.waitForFunction(()=>[...document.querySelectorAll('#shopping img')].every(i=>i.naturalWidth));
  await page.screenshot({path:path.join(__dirname,phase+'-blueprints.png')});
  const report={url,widths,visits,bad,errors,backupTransfer:true,crossTab:true};
  fs.writeFileSync(path.join(__dirname,phase+'-navigation.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report).slice(0,950));
  assert.equal(bad.length,0);assert.equal(errors.length,0);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

