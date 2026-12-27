// Export the site's real comparison tables and brand assets. Run with local static server.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||process.env.LOCALAPPDATA+'/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const site=path.resolve(__dirname,'../../rebirth-chart-site');
const out=name=>path.join(__dirname,name);
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1540,height:1320},deviceScaleFactor:1.5,reducedMotion:'reduce'});
 await page.goto('http://127.0.0.1:8927/#credit-multipliers');
 await page.waitForSelector('#quick-max-rank:enabled',{state:'attached'});
 await page.evaluate(async()=>{
  const layout=document.querySelector('.credit-guide');
  const logo=document.querySelector('.brand img');
  const title=document.createElement('header');
  title.innerHTML='<div><b>DROID ADVISOR &nbsp; / &nbsp; DROID TYCOON</b><h1>Protocol credit multipliers</h1></div><aside><b>7 DROIDS &nbsp; / &nbsp; 14 VARIANTS</b><div>December 27, 2026</div></aside>';
  title.prepend(logo);
  layout.querySelector('.credit-tools').replaceWith(title);
  layout.querySelector('.credit-sources').innerHTML='<span>droid-advisor-rebirth-chart.vercel.app/#credit-multipliers</span><span>Community data &nbsp; / &nbsp; Droid Archives · Droidex · Droid Tycoon FAQ</span>';
  layout.querySelector('.credit-iconics').after(layout.querySelector('.credit-caveat'));
  layout.querySelectorAll('.credit-panel img').forEach(im=>im.loading='eager');
  document.body.replaceChildren(layout);
  await Promise.all([...document.images].map(i=>i.decode()));
 });
 await page.addStyleTag({content:`
   body::before,.credit-guide summary::after{display:none!important}
   .credit-guide{padding:32px 38px 22px;background:radial-gradient(ellipse at 0 0,#0d2946,transparent 52%),#07111f;--credit:#ffcc78;--speed:#72e7ce;--copy:#c1d4e7}
   .credit-guide header{display:flex;gap:20px;align-items:center;margin-bottom:22px;border-bottom:3px solid var(--orange);padding-bottom:21px}
   .credit-guide header img{width:88px;height:88px}
   .credit-guide header b{font-size:16px;letter-spacing:.14em;color:var(--cyan)}
   .credit-guide h1{margin:6px 0 0;font-size:46px;letter-spacing:-1px}
   .credit-guide aside{margin-left:auto;text-align:right;line-height:1.6;font-size:18px;color:var(--copy)}
   .credit-guide aside b{color:var(--white)}
   .credit-charts{gap:22px}
   .credit-panel > summary {padding:13px 18px;min-height:0}
   .credit-panel > summary h3{font-size:23px}
   .credit-panel h3 span,.credit-iconics p,.credit-guide .credit-panel p{font-size:16px}
   .credit-guide .credit-panel p{padding:11px 18px}
   .credit-panel .credit-example strong{font-size:19px}
   .credit-panel td,.credit-panel thead th{font-size:16px}
   .credit-panel thead th{position:static}
   .credit-panel th:first-child{width:21%;padding-left:16px}
   .credit-panel tbody th{font-size:15.5px}
   .credit-panel td small{font-size:12.8px}
   .credit-panel td{padding:8px 0}
   .credit-panel img{width:44px;height:44px}
   .credit-iconics{margin-top:20px;padding:15px 18px;gap:45px}
   .credit-iconics h3,.credit-iconic-list > div{font-size:17px}
   .credit-iconic-list small{font-size:14px}
   .credit-iconic-list img{width:54px;height:54px}
   .credit-guide a{color:inherit;text-decoration:none}
   .credit-guide .credit-caveat{font-size:15px;margin-top:16px}
   .credit-guide .credit-sources{border-top:1px solid #254561;padding-top:12px;display:flex;justify-content:space-between;font-size:14px}
   .credit-sources span:first-child{color:var(--cyan);font-weight:bold}
 `});
 const checks=await page.evaluate(()=>[...document.querySelectorAll('th,td,.credit-panel,.credit-guide')].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.textContent.slice(0,16)));
 assert.deepEqual(checks,[]);
 const png=await page.locator('.credit-guide').screenshot({path:out('Droid-Advisor-Protocol-Credits.png')});
 const version=async(width,quality)=>Buffer.from(await page.evaluate(async({src,width,quality})=>{
   const im=new Image();im.src='data:image/png;base64,'+src;await im.decode();
   const canvas=document.createElement('canvas');canvas.width=width;canvas.height=Math.round(im.height*width/im.width);
   const ctx=canvas.getContext('2d');ctx.imageSmoothingQuality='high';ctx.drawImage(im,0,0,width,canvas.height);
   return canvas.toDataURL('image/webp',quality).split(',')[1];
 },{src:png.toString('base64'),width,quality}),'base64');
 const web=await version(1540,.9);
 assert(web.length<250000);
 fs.writeFileSync(out('Droid-Advisor-Protocol-Credits-web.webp'),web);
 fs.writeFileSync(out('proof.webp'),await version(1120,.94));
 console.log('image',png.readUInt32BE(16),png.readUInt32BE(20),png.length,'web',web.length);
 for(const ext of ['.png','-web.webp'])fs.copyFileSync(out('Droid-Advisor-Protocol-Credits'+ext),path.join(site,'assets','droid-advisor-protocol-credits'+ext));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});