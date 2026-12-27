const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),http=require('node:http');
const {chromium}=require('C:/Users/JoshuaLee/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
const root=path.resolve('rebirth-chart-site');
const server=http.createServer((req,res)=>{
 let name=new URL(req.url,'http://localhost').pathname;
 if (name==='/droids')name='/droids.html'; if(name==='/')name='/index.html';
 const file=path.resolve(root,'.'+name);
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return}
 res.setHeader('Content-Type',({'.html':'text/html;charset=UTF-8','.css':'text/css','.js':'text/javascript;charset=UTF-8','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.json':'application/json'})[path.extname(file)]||'application/octet-stream');
 fs.createReadStream(file).pipe(res);
});
(async()=>{
 await new Promise(ready=>server.listen(0,'127.0.0.1',ready));const url='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true});
 try{
  const report=[],errors=[];
  for (const width of [320,390,768,1024,1440]){
   const page=await browser.newPage({viewport:{width,height:width<500?844:1000}});
   page.on('pageerror',error=>errors.push(error.message));
   page.on('response',r=>{if(r.status()>=400)errors.push([r.status(),r.url()]);});
   await page.goto(url+'/droids',{waitUntil:'networkidle'});
   const getCount=()=>page.locator('.droid-name').count();
   assert.equal(await getCount(),115);
   assert.equal(await page.locator('header a[href="/#iconic-traits"]').innerText().then(s=>s.toLowerCase()),'iconic traits');
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   assert.equal(overflow,0);
   if([390,1440].includes(width))await page.screenshot({path:path.join(__dirname,'header-'+width+'.png')});
   await page.selectOption('#rarity-filter','ICONIC');assert.equal(await getCount(),14);
   assert.equal(await page.locator('.rarity-iconic a').getAttribute('href'),'/#iconic-traits');
   await page.locator('#income-table').evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
   if([390,1440].includes(width))await page.screenshot({path:path.join(__dirname,'iconics-'+width+'.png')});
   await page.selectOption('#role-filter','PROTOCOL');assert.equal(await getCount(),2);
   await page.selectOption('#role-filter','ASTRO'); assert.equal(await getCount(),5);
   await page.fill('#droid-search','boss b9');assert.equal(await getCount(),1);
   const text=await page.locator('.iconic-income').innerText();
   assert.ok(text.includes('2× Syndicate Tokens from contracts')&&text.includes('+15%/s'));
   await page.selectOption('#role-filter','ALL');
   await page.fill('#droid-search','B1 merc');assert.equal(await getCount(),1);
   assert.match(await page.locator('.iconic-income').innerText(),/2× Kyber Crystals/);
   await page.fill('#droid-search','');assert.equal(await getCount(),14);
   if(width===1440){
     assert.deepEqual(await page.request.get(url+'/assets/droid-advisor-all-droid-income.png?v=traits-20261223').then(r=>r.body()),fs.readFileSync(path.join(__dirname,'droid-advisor-all-droid-income.png')));
     await page.setViewportSize({width:1880,height:834});
     await page.setContent('<body style="margin:0;overflow:hidden"><img src="'+url+'/assets/droid-advisor-all-droid-income.png" style="position:absolute;top:-5355px;left:0"></body>',{waitUntil:'load'});
     await page.locator('img').evaluate(i=>i.decode());
     await page.screenshot({path:path.join(__dirname,'download-iconics.png')});
   }
   if(width===390 || width===1440){
    await page.goto(url+'/droids',{waitUntil:'networkidle'});
    await page.locator(width===390?'header a[href="/#iconic-traits"]':'.rarity-iconic a').click();
    await page.locator('#iconic-traits[open] .iconic-card').first().waitFor({timeout:7000});
    assert.equal(await page.locator('#iconic-traits .iconic-card').count(),14);
   }
   report.push({width,overflow,all:115,iconics:14,protocol:2,astromech:5,bossB9:true,b1Mercenary:true,guideLinks:2});
   await page.close();
  }
  assert.deepEqual(errors,[]);fs.writeFileSync(path.join(__dirname,'browser-qa.json'),JSON.stringify({report,errors},null,2));console.log(JSON.stringify(report));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());


