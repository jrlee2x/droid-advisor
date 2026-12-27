const fs = require('node:fs');
const read = n=>fs.readFileSync(n,'utf8');
const embed = p=>'data:image/png;base64,'+fs.readFileSync(p).toString('base64');
const post=read('Discord-message.txt').trim();
if(post.length>2000)throw Error("Message too long");
const logo = embed('../../rebirth-chart-site/assets/droid-advisor-logo.png');
const shots=['Droid-Advisor-Update.png',...fs.readdirSync('Screenshots').filter(n=>n.endsWith('.png')).sort().map(n=>'Screenshots/'+n)];
const labels=['Four highlights','Rebirth chart','Scourgedex','Protocol stations','Iconic traits','Fusion recipes','Blueprints'];
function esc(s){return s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')}
const span=s=>esc(s)
.replace(/\[([^\]]+)\]\(&lt;(https:\/\/droid-advisor-rebirth-chart\.vercel\.app[^)]+)&gt;\)/g,'<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
.replace(/\*\*(.+?)\*\*/g,'<b>$1</b>')
.replace(/\x60(.+?)\x60/g,'<code>$1</code>')
.replace(/&lt;t:(\d+):F&gt;/g,'<time data-time="$1"></time>');
const formatted=post.split('\n\n').map(group=>group.split('\n').map(line=>
 line.startsWith('# ')?'<h1>'+span(line.slice(2))+'</h1>':
 line.startsWith('## ')?'<h2>'+span(line.slice(3))+'</h2>':
 line.startsWith('> ')?'<blockquote>'+span(line.slice(2))+'</blockquote>':
 '<div>'+span(line)+'</div>').join('')).map(s=>'<section>'+s+'</section>').join('\n');
const thumbs=shots.map((s,i)=>'<button class="shot" aria-pressed="'+(i===0)+'" data-name="'+s.split('/').pop()+'"><img alt="" src="'+embed(s)+'"><span>'+labels[i]+'</span></button>').join('');
const html=read('kit-template.html').replace('@LOGO@',logo).replace('@MESSAGE@',formatted).replace('@RAW@',esc(post)).replace('@IMAGES@',thumbs).replace('@COUNT@',post.length);
fs.writeFileSync('Droid-Advisor-Discord.html',html);