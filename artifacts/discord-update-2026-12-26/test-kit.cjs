const {chromium}=require(process.env.LOCALAPPDATA+'/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
const {pathToFileURL}=require('node:url'),path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch({headless:true});try{
 const report={errors:[],widths:[],clips:[]};
 const page=await b.newPage({viewport:{width:1440,height:1200},deviceScaleFactor:.8,timezoneId:'America/Chicago'});
 // Collect the data sent to the clipboard in an isolated test page. Do not touch the system clipboard.
 await page.addInitScript(()=>{window.testOut={};Object.defineProperty(navigator,'clipboard',{value:{
  writeText:async t=>{window.testOut.text=t},
  write:async a=>{const blob=await a[0].getType('image/png');window.testOut.image=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))).map(u=>u.toString(16).padStart(2,'0')).join('')}
 }});});
 page.on('pageerror',e=>report.errors.push(e.message));
 await page.goto(pathToFileURL(path.join(__dirname,'Droid-Advisor-Discord.html')).href);
 await page.evaluate(()=>Promise.all(Array.from(document.images,i=>i.decode())));
 await page.screenshot({path:'Copy-page-preview.png',fullPage:true});
 const expected=fs.readFileSync('Discord-message.txt','utf8').trim();
 assert.equal(await page.inputValue('#raw'),expected);assert(expected.length<=2000);
 assert.equal(await page.locator('#formatted time').getAttribute('datetime'),'2026-12-26T21:00:00.000Z');
 assert.match(await page.locator('#formatted time').textContent(),/3:00 PM/);
 const links=await page.locator('#formatted a').evaluateAll(ls=>ls.map(a=>a.href));
 assert.deepEqual(links,[...expected.matchAll(/<(https:[^>]+)>/g)].map(m=>m[1]));
 assert.equal(links.length,8);
 report.links=links;report.count=expected.length;
 await page.click('#text-copy');assert.equal(await page.evaluate(()=>testOut.text),expected);
 await page.click('#code');assert(await page.isVisible('#raw'));await page.click('#preview');assert(await page.isVisible('#formatted'));
 assert.equal(await page.locator('.shot').count(),7);
 for (let i=0;i<7;i++){
 await page.locator('.shot').nth(i).click();await page.evaluate(()=>document.getElementById('selected').decode());
 const f=await page.locator('#save').getAttribute('download');
 const file=i?'Screenshots/'+f:f;
 const digest=require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex');
 await page.click('#image-copy');await page.waitForFunction(hash=>testOut.image===hash,digest,{timeout:5000});
 const [download]=await Promise.all([page.waitForEvent('download'),page.click('#save')]);
 assert.equal(download.suggestedFilename(),f);assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(await download.path())).digest('hex'),digest);
 report.clips.push({name:f,digest});
 }
 for(const width of [320,375,390,640,768,1024,1080,1280,1440]){
 await page.setViewportSize({width,height:900});
 const leaks=await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('.panel, button, nav, .row, .text')].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>[el.className,el.scrollWidth-el.clientWidth]));
 assert.deepEqual(leaks,[],'horizontal overflow at '+width+' '+JSON.stringify(leaks));report.widths.push(width);
 }
 assert.deepEqual(report.errors,[]);report.passed=true;
 fs.writeFileSync('verification.json',JSON.stringify(report,null,2));console.log(report.count,report.links.length,report.widths,report.clips.length);
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1})