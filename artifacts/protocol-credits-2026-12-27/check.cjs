const {chromium} = require(process.env.LOCALAPPDATA+'/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
const fs = require('fs'), path=require('path'), assert=require('node:assert/strict');
const origin=process.argv[2]||"http://127.0.0.1:8927/";
const label=origin.startsWith('http:')?'local':'live';
const out=name=>path.join(__dirname, label+'-'+name);
const settle=page=>page.evaluate(async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))});
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--disable-http2','--disable-quic']});
 try {
 const errors=[];
 const page=await browser.newPage({viewport:{width:1440,height:1100},reducedMotion:'reduce'});
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 page.on('response',r=>{if(!r.ok()&&r.status()>=400)errors.push(r.url()+':'+r.status())});
 async function visit(url) {
  await page.goto(origin+url,{waitUntil:'domcontentloaded'});
  await page.waitForSelector(url.startsWith("droids")?'#all-droids-table tbody':'#quick-max-rank:enabled',{state:'attached'});
  await settle(page);
 }
 await visit('#credit-multipliers');
 const guide=page.locator('#credit-multipliers');
 await page.locator('#credit-multipliers img').evaluateAll(imgs=>Promise.all(imgs.map(im=>{im.loading='eager';return im.decode()})));
 const leaks=[];
 const widths=[1440,320,350,375,390,414,460,540,600,650,760,761,800,980,1080,1081,1120,1250,1320,1366,1390,1470,1536,1920];
 for(const width of widths){
  await page.setViewportSize({width,height:960});await settle(page);
  await guide.evaluate(node=>node.scrollIntoView({behavior:'instant'}));
  const bad=await page.evaluate(()=>[...document.querySelectorAll('#credit-multipliers, #credit-multipliers *, .chart-intro, .quick-jumps, .quick-jumps *')].filter(el=>el.checkVisibility()&&el.clientWidth>0&&el.scrollWidth>el.clientWidth+1).map(el=>[el.tagName,el.className,el.innerText.slice(0,40),el.clientWidth,el.scrollWidth]));
  if(width>1080){
    const rows=await page.evaluate(()=>[...document.querySelectorAll('#companion-grid tbody tr')].map((r,i)=>r.getBoundingClientRect().top-document.querySelectorAll('#bay-grid tbody tr')[i].getBoundingClientRect().top));
    if(rows.some(d=>Math.abs(d)>1))console.log('row alignment',width,rows[0],rows[13]);
  }
  if(bad.length)leaks.push([width,bad.slice(0,3)]);
  if([320,390,1440,1081].includes(width))await guide.screenshot({path:out(width+'-chart.png')});
 }
 console.log('leaks',JSON.stringify(leaks).slice(0,760),'errors',errors.slice(0,4));
 assert.deepEqual(leaks,[]);
 const catalog = require('./droids.json').filter(row=>row.type==='PROTOCOL');
 const values=await page.evaluate(()=>{
  function grid(id) {
   const t=document.getElementById(id);
   return {titles:[...t.tHead.rows[0].cells].slice(1).map(c=>c.innerText),rows:[...t.tBodies[0].rows].map(row=>[row.dataset.variant,...[...row.cells].slice(1).map(c=>[c.querySelector('strong')?.textContent||c.textContent,c.querySelector('small')?.textContent])])};
  }
  return {companion:grid('companion-grid'),bay:grid('bay-grid'),icons:[...document.querySelectorAll('.credit-iconic-list span')].map(el=>el.textContent)};
 });
 const names=['SA-5','LOM','PZ','TDA','KL-NK'];
 const companionBaseline={DEFAULT:4,GOLD:6,DIAMOND:8,RAINBOW:10,BESKAR:12,GALACTIC:14,STELLAR:16,SCOURGE:16,KYBER:0,KYBER_GREEN:18,KYBER_BLUE:18,KYBER_PURPLE:18,KYBER_YELLOW:20,KYBER_RED:20};
 for(const {titles,rows} of [values.companion,values.bay]){
  assert.deepEqual(titles,names);
  assert.deepEqual(rows.map(row=>row[0]),Object.keys(companionBaseline));
 }
 for(const [variant,...row] of values.bay.rows)for(const [i,cell] of row.entries()){
  const b=catalog.find(r=>r.name===names[i]).variants[variant].protocolCpsBonusPercent;
  assert.deepEqual(cell,['×'+(1+b/100).toFixed(2),'+'+b+'%'],names[i]+' / '+variant);
 }
 for(const [variant,...row] of values.companion.rows)for(const [i,cell] of row.entries()){
  const n=companionBaseline[variant]+2*i;
  assert.deepEqual(cell,variant==='KYBER'?['None',undefined]:['+'+n+'×',(n*100)+'%'],names[i]+' / '+variant);
 }
 for(const [i,name] of ['C-3PO','Scourge Prime'].entries()){
  assert(values.icons[i].includes(name));
  const b=catalog.find(r=>r.name===name.toUpperCase()).variants.DEFAULT.protocolCpsBonusPercent;
  const k=catalog.find(r=>r.name==='KL-NK').variants.KYBER_RED.protocolCpsBonusPercent;
  for(const p of [b,k*1.2])assert(values.icons[i].includes('×'+(1+p/100).toFixed(2)));
 }
 const [download]=await Promise.all([page.waitForEvent('download'),page.locator('.credit-tools a[download]').click()]);
 const file=fs.readFileSync(await download.path());
 assert(file.equals(fs.readFileSync(path.join(__dirname,'Droid-Advisor-Protocol-Credits.png'))));
 const open=async sel=>page.locator(sel).evaluate(node=>node.open);
 const near=async(sel,top)=>{await settle(page);const rect=await page.locator(sel).boundingBox();assert(rect.y>=0 && rect.y<=top,sel+' offset: '+rect.y)};
 for(const width of [375,1440]) {
  await page.setViewportSize({width,height:880});
  await visit('#credit-multipliers');
  await near('#credit-multipliers',10);
  await page.locator('#companion-credits summary').press('Enter');
  assert(!await open('#companion-credits'));
  await page.locator('#credit-multipliers > summary').click();
  assert(!await open('#credit-multipliers'));
  await page.locator('.quick-jumps [href="#credit-multipliers"]').click();
  assert(await open('#credit-multipliers')&&await open('#companion-credits'));
  await near('#credit-multipliers',10);
  await page.locator('.credit-tools [href="#bay-credits"]').click();
  await near('#bay-credits',80);
  await page.locator('.credit-sources [href="#protocol-stations"]').click();
  await near('#protocol-stations',12);
  await page.selectOption('#protocol-variant','KYBER_RED');
  await page.fill('#protocol-level','7');
  await page.check('#protocol-linked');
  await page.locator('#protocol-stations > summary').click();
  await page.locator('.credit-sources [href="#protocol-stations"]').click();
  assert(await open('#protocol-stations'));
  assert.equal(await page.inputValue('#protocol-variant'),'KYBER_RED');
  assert.equal(await page.inputValue('#protocol-level'),'7');
  assert(await page.isChecked('#protocol-linked'));
  assert.equal(await page.locator('[data-droid="C-3PO"] .protocol-credit').innerText(),'×3.70');
  await page.locator('.protocol-intro a').click();
  await near('#credit-multipliers',10);
  await visit('?path=1&search=credit%20multipliers');
  assert(await open('#credit-multipliers'));
  assert(await page.locator('#credit-match').isVisible());
  for(const term of ['Protocol','credit','Companion','KL-NK','C-3PO','Scourge Prime','PZ','LOM','TDA','SA-5']) {
    await page.fill('#rank-search',term);
    assert(await page.locator('#credit-match').isVisible(),term);
  }
  await page.fill('#rank-search','RB55');assert(await page.locator('#credit-match').isHidden());
  assert.equal(await page.locator('#rank-results .rank-card').count(),1);
  await visit('droids?role=protocol');
  assert(await page.locator('#protocol-income a').isVisible());
  assert.match(await page.locator('#result-count').innerText(),/^7 of 115/);
  await page.selectOption('#role-filter','ALL');
  await page.fill('#droid-search','credit multiplier');
  assert.match(await page.locator('#result-count').innerText(),/^7 of 115/);
  await page.fill('#droid-search','TDA');
  assert.match(await page.locator('#result-count').innerText(),/^1 of 115/);
  await page.locator('#protocol-income a').click();
  await page.waitForSelector('#quick-max-rank:enabled',{state:'attached'});
  await near('#credit-multipliers',10);
 }
 assert.deepEqual(errors,[]);
 const report={origin,label,widths,comparisons:{companions:70,stations:72},folds:true,search:true,deepLinks:true,imageBytes:file.length,leaks,errors,passed:true};
 fs.writeFileSync(out('results.json'),JSON.stringify(report,null,2));console.log(report);
 } finally {await browser.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1});