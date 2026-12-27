const {chromium}=require(process.env.LOCALAPPDATA+'/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright'),fs=require('fs');
(async()=>{ const b=await chromium.launch({headless:true});try{
const page=await b.newPage({viewport:{width:1520,height:500}});
await page.goto('file:///'+__dirname.replaceAll('\\','/')+'/Screenshots/');
const files=fs.readdirSync('Screenshots').filter(x=>x.endsWith('.png'));
await page.setContent('<style>body{margin:0;display:grid;grid-template-columns:1fr 1fr;align-items:start;gap:6px;background:#3d4856}img{width:100%;display:block}</style>'+files.map(n=>'<img src="'+n+'">').join(''));
await page.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));
await page.screenshot({fullPage:true,path:'review.png'});
}finally{await b.close()}})()