const {chromium} = require(process.env.LOCALAPPDATA+'/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
const fs = require('fs'), path=require('path'), assert=require('node:assert/strict');
const root='https://droid-advisor-rebirth-chart.vercel.app/';
const folder=path.resolve(__dirname,"Screenshots");
fs.mkdirSync(folder,{recursive:true});
const summary=fs.existsSync(path.join(__dirname,"captures.json"))?require("./captures.json"):{};
const baseWidth=1380;
const settle=page=>page.evaluate(async()=>{await document.fonts.ready; await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))});
async function open(browser,uri,wait,width=baseWidth){
 const page=await browser.newPage({viewport:{width,height:1690},deviceScaleFactor:1.5, reducedMotion:'reduce',colorScheme:'dark',timezoneId:'America/Chicago'});
 page.setDefaultTimeout(36000);
 page.on('pageerror',e=>console.log('PAGE ERROR',e.message));
 page.on('requestfailed',r=>{if(!r.failure()?.errorText.includes('ABORTED')) console.log('Request failed',r.failure(),r.url())});
 await page.goto(root+uri,{waitUntil:'domcontentloaded'});
 await page.waitForSelector(wait,{state:'attached'});
 await settle(page);return page;
}
async function reset(page,selector){
 await page.mouse.move(2,2);
 await page.evaluate(sel=>{if(document.activeElement?.blur)document.activeElement.blur();window.scrollTo({top:sel?document.querySelector(sel).getBoundingClientRect().top+window.scrollY-8:0,behavior:'instant'});},selector);
 await settle(page);
}
async function take(page,filename,top,bottom,extra=12){
 await reset(page,top);
 const clip=await page.evaluate(({top,bottom,extra})=>{
    const start=top?Math.floor(document.querySelector(top).getBoundingClientRect().top)-5:0;
    const edge=Math.max(...[...document.querySelectorAll(bottom)].filter(el=>el.checkVisibility()).map(el=>el.getBoundingClientRect().bottom));
    const y=Math.max(0,start);
    return {x:0,y,width:innerWidth,height:Math.ceil(edge-y)+extra};
 },{top,bottom,extra});
 assert(clip.height>=250&&clip.height+clip.y<=page.viewportSize().height,JSON.stringify(clip));
 const subrects=await page.evaluate(({clip,filename})=>{
  const selectors={ '01':['.rank-card','.rank-card > header','.target','.rewards'],'02':['.book-cards','.book-page[open] .row','#tracker header','.planner-tabs'], '03':['.protocol-head','.protocol-row','.protocol-compare','.protocol-controls'], '04':['.iconic-card','#iconic-results > summary'], '05':['.fusion-recipe-card'], '06':['.part[open]']};
  return Object.fromEntries(selectors[filename.slice(0,2)].map(s=>[s,Array.from(document.querySelectorAll(s)).filter(el=>el.checkVisibility()).slice(0,9).map(e=>{const b=e.getBoundingClientRect();return [b.x-clip.x,b.y-clip.y,b.width,b.height].map(n=>Math.round(n*10)/10)})]));
 },{clip,filename});
 const images=await page.evaluate(async clip=>{
    const imgs=Array.from(document.images).filter(e=>{let r=e.getBoundingClientRect();return e.checkVisibility()&&r.bottom>clip.y&&r.top<clip.y+clip.height&&r.width>0&&r.height>0});
    await Promise.all(imgs.map(img=>img.decode()));
    return imgs.map(i=>new URL(i.src).pathname.split('/').pop());
 },clip);
 await settle(page);
 await page.screenshot({path:path.join(folder,filename+'.png'),clip,animations:'disabled',caret:'hide'});
 summary[filename]={url:page.url(),clip,images,subrects};
 console.log(filename,JSON.stringify(clip),images.length);
 fs.writeFileSync(path.join(__dirname,'captures.json'),JSON.stringify(summary,null,2));
}
async function rebirth(browser){
 const page=await open(browser,'?path=5&search=Red','#quick-max-rank:not(:disabled)',1360);
 assert.equal(await page.locator('.rank-card').count(),3);
 assert.equal(await page.locator('.quality-kyber_red.target').count(),4);
 await take(page,'01-Rebirth-RB53-55',null,'.rank-card',12);
 await page.close();
}
async function checklist(browser){
 const page=await open(browser,'scourge','#pages input[data-droid]',1440);
 await page.locator('#expand').click();
 const picks=await page.locator('#pages input[data-droid]').evaluateAll(list=>list.map((e,i)=>!([1,5,8,11,14,18,20].includes(i))&&(i<21||i%4!==0&&i%5!==0)?i:-1).filter(n=>n>=0));
 await page.locator('#pages input[data-droid]').evaluateAll((els,a)=>a.forEach(n=>els[n].click()),picks);
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForSelector('.book-page[open] .row');
 console.log('Checklist sample',await page.locator('#have-total').innerText(),await page.locator('#total-blueprints').innerText());
 await take(page,'02-Scourgedex',null,'.book-page[data-page="1"]',9);
 await page.locator('[data-view="blueprints"]').click();
 await page.locator('#shopping .part').first().locator('summary').click();
 await page.locator('#shopping .part').nth(1).locator('summary').click();
 await take(page,'06-Blueprints',null,'#shopping .part:nth-child(-n+2)',6);
 await page.close();
}
async function protocol(browser){
 const page=await open(browser,'#protocol-stations','#quick-max-rank:not(:disabled)',1340);
 await page.selectOption('#protocol-variant','KYBER_RED');
 await page.fill('#protocol-level','10');
 await page.check('#protocol-linked');
 await page.locator('#protocol-unlocks > summary').click();
 assert.equal(await page.locator('.protocol-row').count(),7);
 assert.equal(await page.locator('[data-droid="C-3PO"] .protocol-credit').innerText(),'×3.70');
 await page.locator('.protocol-notes > summary').click();
 await take(page,'03-Protocol-Stations','#protocol-stations','#protocol-stations',6);
 await page.close();
}
async function iconics(browser){
 const page=await open(browser,'#iconic-traits','#iconic-grid .iconic-card',1460);
 await page.waitForSelector('#quick-max-rank:not(:disabled)',{state:'attached'});
 assert.equal(await page.locator('.iconic-card').count(),14);
 await take(page,'04-Iconic-Traits','#iconic-traits','.iconic-card:nth-child(-n+8)',6);
 await page.close();
}
async function fusion(browser){
 const page=await open(browser,'fusion','.fusion-recipe-card',1456);
 await page.locator('#rarity-filter button').filter({hasText:'Mythic'}).first().click();
 await take(page,'05-Fusion-Recipes',null,'.fusion-recipe-card:nth-child(-n+3)',2);
 await page.close();
}
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--disable-http2','--disable-quic']});
 try {for (const f of [rebirth,checklist,protocol,iconics,fusion]){
   if(process.argv[2]&&!process.argv.slice(2).includes(f.name))continue;
   try{await f(browser)}catch(err){console.error(f.name,err.message);process.exitCode=1}
 }}finally{await browser.close()}
})()