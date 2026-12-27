const {chromium}=require("playwright"),assert=require("node:assert/strict"),path=require("node:path");
(async()=>{
const browser=await chromium.launch({headless:true});
try {
for(const width of [1440,320,390]){
 const p=await browser.newPage({viewport:{width,height:960},hasTouch:width<600});
 await p.goto(process.argv[2]+"/#protocol-stations");
 await p.waitForSelector('#quick-max-rank:not(:disabled)',{state:'attached'});
 const pane=p.locator('#protocol-stations'), input=p.locator('#protocol-level'),picker=p.locator('#protocol-variant');
 await picker.selectOption('KYBER_YELLOW');
 await p.locator("#protocol-unlocks > summary").click();
 await p.locator("#protocol-linked").check();
 await pane.evaluate(e=>e.scrollIntoView({behavior:"instant"}));
 await p.waitForFunction(()=>[...document.querySelectorAll('.protocol-row img')].filter(i=>i.getBoundingClientRect().top<innerHeight).every(img=>img.naturalWidth>0));
 await p.mouse.move(0,0);
 await p.screenshot({path:path.join(__dirname,process.argv[3]+'-'+width+'-unlocks.png')});
 for (const val of ['-1','', '0.5']) {
    await input.fill(val);assert.equal(await input.getAttribute('aria-invalid'),'true');
    assert.equal(await p.locator('.protocol-row > summary .protocol-total').first().innerText(),'Check level');
 }
 await input.fill('10');assert.equal(await input.getAttribute('aria-invalid'),'false');
 await picker.selectOption('STELLAR');
 assert.equal(await p.locator('[data-droid="TDA"] > summary .protocol-craft').innerText(),'+21/s');
 assert.equal(await p.locator('[data-droid="TDA"] > summary .protocol-total').innerText(),'23/s total');
 const row=p.locator('[data-droid="TDA"]');
 await row.locator('summary').click();
 await row.evaluate(e=>scrollTo({top:scrollY+e.getBoundingClientRect().top+310,behavior:"instant"}));
 await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 const box=await row.locator("summary").boundingBox();
 assert(box.y>=90&&box.y<100);
 await p.mouse.click(box.x+box.width/2,box.y+box.height/2);
 assert(!(await row.evaluate(e=>e.open)));
 await p.close();
 console.log(width, 'unlocks, linked credits, invalid levels, crafting and sticky droid collapse passed');
}
}finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
