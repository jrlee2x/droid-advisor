const {chromium}=require(process.env.LOCALAPPDATA+'/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
const {pathToFileURL}=require('node:url'), path=require('node:path'), fs=require('node:fs');
(async()=>{const br=await chromium.launch({headless:true});try {
for(const scale of [1.5,.68]){
const page=await br.newPage({viewport:{width:1352,height:1000},deviceScaleFactor:scale});
await page.goto(pathToFileURL(path.join(__dirname,'Overview.html')).href);
await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images,i=>i.decode()))});
console.log(await page.evaluate(()=>({width:document.body.scrollWidth,height:document.body.scrollHeight,fonts:document.fonts.check('26px "Arial Black"')})));
await page.screenshot({path:scale>1?'Droid-Advisor-Update.png':'proof.png',fullPage:true});
await page.close();}
}finally{await br.close()}})()