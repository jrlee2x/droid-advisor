
'use strict';
const $=id=>document.getElementById(id);
const {book,recipes,rarity,fusionRarity}=JSON.parse($('roster').textContent);
const names=Object.keys(book), fusions=names.filter(n=>recipes[n]), regular=names.filter(n=>!recipes[n]);
const pages=[1,2,3,4,5],tiers=['Common','Rare','Epic','Legendary','Mythic'];
const protocol=['SA-5','LOM','PZ','TDA'];
const aliases={'JO9-4MN':'J09-4MN','B-U4D':'BU-4D','UTIL-TEC':'ULTI-TECH','MONO-WLKR':'MONO-WALKER','OPTI-STRK':'OPTI-STRIKE'};
const norm=s=>s.toUpperCase().replace(/[^A-Z0-9]/g,'');
const matches=(n,term)=>[n,aliases[n]||''].some(v=>norm(v).includes(norm(term)));
const key='DroidAdvisor.Scourgedex.v2',oldKey='droidAdvisor.scourge.dec24.fusions';
const byRarity=(a,b)=>tiers.indexOf(rarity[a])-tiers.indexOf(rarity[b])||a.localeCompare(b);
const defaultLeft=Object.fromEntries(fusions.map(n=>[n,[...recipes[n]].sort((a,b)=>Number(protocol.includes(a))-Number(protocol.includes(b))||byRarity(a,b))[0]]));
const blanks=()=>({have:[],collected:[],left:{}});
let state=blanks(),previous,view='index',requested=[],remaining=[],shown=[],ready=[],extras=[],migrated=0;
const openParts=new Set();
const left=n=>state.left[n]||defaultLeft[n];
const have=n=>state.have.includes(n);
const found=s=>state.collected.includes(s.id);
function requirements(){
  return names.filter(n=>!have(n)).flatMap(n=>{
    if(!recipes[n])return [{id:n,part:n,target:n,sc:true,fusion:false}];
    const first=recipes[n].indexOf(left(n));
    return recipes[n].map((part,i)=>({id:n+'#'+i,part,target:n,sc:i===first,fusion:true}));
  });
}
function load(obj){
  if(!obj||!Array.isArray(obj.have)||!Array.isArray(obj.collected)||!obj.left||
      !obj.have.every(n=>names.includes(n))||!Object.entries(obj.left).every(([n,v])=>fusions.includes(n)&&recipes[n].includes(v)))throw Error('Invalid checklist');
  state={have:[...new Set(obj.have)],left:{...obj.left},collected:[]};
  state.collected=requirements().filter(s=>obj.collected.includes(s.id)).map(s=>s.id);
}
try{
 const saved=localStorage.getItem(key);
 if(saved)load(JSON.parse(saved));else{
   const prior=JSON.parse(localStorage.getItem(oldKey)||'[]');
   if(Array.isArray(prior)){state.have=fusions.filter(n=>prior.includes(n));migrated=state.have.length}
 }
}catch{}
function save(){
 try{localStorage.setItem(key,JSON.stringify(state));$('save').textContent='Saved in this browser on this device.'}
 catch{$('save').textContent='Browser storage unavailable. Save a backup before closing.'}
}
function notice(text){
 $('notification').hidden=false;$('notification').textContent=text;clearTimeout(notice.timer);
 notice.timer=setTimeout(()=>$('notification').hidden=true,3000);
}
function remember(message){
 previous=JSON.stringify(state);$('action').textContent=message;$('undo-line').hidden=false;
}
function recalc(persist=true){
 requested=requirements();
 const active=new Set(requested.map(s=>s.id));
 state.collected=state.collected.filter(id=>active.has(id));
 remaining=requested.filter(s=>!found(s));
 extras=names.filter(n=>have(n)&&!requested.some(s=>s.part===n));
 $('have-total').textContent=`${state.have.length} / 101 Have`;
 $('need-total').textContent=`${101-state.have.length} Need`;
 $('progress').value=state.have.length;
 $('nav-index').textContent=101-state.have.length;
 $('total-blueprints').textContent=remaining.length;
 $('extra-total').textContent=extras.length;
 if(persist)save();
}
const slotsText=slots=>{
 const sc=slots.filter(s=>s.sc).length, flex=slots.length-sc;
 return [sc&&`${sc} Scourge`,flex&&`${flex} flexible`].filter(Boolean).join(' · ');
};
const recipeText=parts=>[...new Set(parts)].map(p=>{
 const n=parts.filter(i=>i===p).length;
 return n===1?p:`${p} ×${n}`;
}).join(' + ');
function identity(n,sub,kind=''){
 const tier=rarity[n]||fusionRarity[n];
 return `<span class="name"><img alt="" class="${tier.toLowerCase()}" width="44" height="44" data-portrait="${n}"><span class="id"><b>${n}</b><small class="${kind}">${sub}</small></span></span>`;
}
function images(root){
 root.querySelectorAll('img[data-portrait]').forEach(img=>{
  img.loading='lazy';
  img.decoding='async';
  img.src='/assets/portraits/'+img.dataset.portrait.toLowerCase().replaceAll(' ','-')+'.webp?v=scourge-20261224';
 });
}
function createIndex(){
 $('pages').innerHTML=pages.map(page=>{
  const cards=names.filter(n=>book[n]===page).map(n=>{
   const sub=recipes[n]?'Fusion · '+recipeText(recipes[n]):rarity[n]+(protocol.includes(n)?' · Protocol':'');
   return `<label class="row">${identity(n,sub,recipes[n]?'fuse':protocol.includes(n)?'protocol':'')}<span class="toggle"><input aria-label="Have ${n}" type="checkbox" data-droid="${n}"><span aria-hidden="true"></span></span></label>`;
  }).join('');
  return `<details class="book-page" data-page="${page}" ${page===1?'open':''}><summary><strong>Page ${page}</strong><small></small></summary><div class="book-cards">${cards}</div></details>`;
 }).join('');
 images($('pages'));
}
const bookPages=()=>[...document.querySelectorAll('.book-page')];
// Each toolbar controls the sections in its tab, including the filtered reservation rows.
function foldControl(tabId,buttonId){
 const tab=$(tabId), button=$(buttonId);
 const sections=()=>[...tab.querySelectorAll('details')].filter(d=>!d.closest('details[hidden]'));
 function update(){
  const items=sections();
  button.disabled=!items.length;
  button.textContent=items.length&&items.every(d=>d.open)?'Collapse all':'Expand all';
 }
 button.onclick=()=>{
  const items=sections(), open=items.some(d=>!d.open);
  for(const d of items)d.open=open;
  update();
 };
 // Toggle does not bubble. Batch events when many rows change at once.
 let queued=false;
 tab.addEventListener('toggle',()=>{
  if(queued)return;
  queued=true;
  requestAnimationFrame(()=>{queued=false;update()});
 },true);
 return update;
}
const updatePages=foldControl('index','expand');
const updateBlueprints=foldControl('blueprints','expand-blueprints');
const updateExtras=foldControl('extras','expand-extras');

// Keep the heading in reach after closing a long list from its pinned position.
$('tracker').addEventListener('click',event=>{
 const header=event.target.closest(':is(.book-page,.planner-guide,.extra-group) > summary');
 if(!header)return;
 const section=header.parentElement;
 if(section.open&&header.getBoundingClientRect().top-section.getBoundingClientRect().top>2){
  requestAnimationFrame(()=>section.scrollIntoView({block:'start',behavior:'instant'}));
 }
});
function filterIndex(autoOpen=false){
 const term=$('search-index').value, status=$('status').value, type=$('type').value;
 for(const d of bookPages()){
   let count=0,visible=0;
   const items=d.querySelectorAll('input[data-droid]');
   for(const input of items){
    const n=input.dataset.droid;
    input.checked=have(n);if(have(n))count++;
    const display=matches(n,term)&&(status==='all'||(status==='have')===have(n))&&
      (type==='all'||(type==='fusion'&&recipes[n])||(type==='regular'&&!recipes[n])||(type==='protocol'&&(protocol.includes(n)||n==='KL-NK')));
    input.closest('label').hidden=!display;if(display)visible++;
   }
   const label=d.querySelector('summary small');
   label.textContent=`${count} / ${items.length} Have`+(visible!==items.length?` · ${visible} shown`:'');
   label.classList.toggle('finished',count===items.length);
   d.hidden=visible===0;
   if(autoOpen&&!d.hidden)d.open=true;
 }
 $('index-empty').hidden=bookPages().some(d=>!d.hidden);
 updatePages();
}
function resetFilters(){
 $('status').value='all';$('type').value='all';$('search-index').value='';
}
$('search-index').oninput=$('type').onchange=$('status').onchange=()=>filterIndex(true);
$('pages').onchange=e=>{
 const n=e.target.dataset.droid;
 if(!n)return;
 if(state.collected.some(id=>id===n||id.startsWith(n+'#')))remember('Cleared reserved copies for '+n+'.');
 else $('undo-line').hidden=true;
 state.have=e.target.checked?[...state.have,n]:state.have.filter(v=>v!==n);
 recalc();filterIndex();
};
function bulk(all){
 const question=all?'Mark all 101 entries Have? You can then uncheck the ones you still need.':'Start a new index with all 101 entries set to Need?';
 if(!confirm(question+' This clears blueprint checkmarks.'))return;
 remember(all?'All entries marked Have.':'Fresh index started.');
 state=blanks();if(all)state.have=[...names];
 resetFilters();recalc();filterIndex();
}
$('all-have').onclick=()=>bulk(true);$('all-need').onclick=()=>bulk(false);
$('undo').onclick=()=>{load(JSON.parse(previous));$('undo-line').hidden=true;recalc();render()};
function renderPlan(){
 const pending=fusions.filter(n=>!have(n));
 $('plan').hidden=!pending.length;
 $('plan-count').textContent=`${pending.length} fusion${pending.length===1?'':'s'}`;
 $('plan-rows').innerHTML=pending.map(n=>{
  const options=[...new Set(recipes[n])].map(part=>`<option ${part===left(n)?'selected':''} value="${part}">${part} · Scourge</option>`).join('');
  const others=recipes[n].slice();others.splice(others.indexOf(left(n)),1);
  return `<label class="recipe"><b>${n}</b><select aria-label="${n} left slot" data-anchor="${n}">${options}</select><small>Other slots · ${recipeText(others)}</small></label>`;
 }).join('');
}
$('plan-rows').onchange=e=>{
 const n=e.target.dataset.anchor,part=e.target.value;
 if(!n||!recipes[n].includes(part))return;
 const promoted=n+'#'+recipes[n].indexOf(part);
 const cleared=state.collected.includes(promoted);
 remember(cleared?`Recheck ${part} for ${n}. It now needs Scourge.`:`${n} now uses Scourge ${part} on the left.`);
 state.collected=state.collected.filter(id=>id!==promoted);
 state.left[n]=part;recalc();renderPlan();shop();document.querySelector(`[data-anchor="${n}"]`).focus({preventScroll:true});
};

function shopCard(n,slots,pending){
 const qty=pending.length;
 const purpose=slots.map(s=>`<label class="route ${s.sc?'sc':''}"><input type="checkbox" value="${s.id}" aria-label="Collected ${n} for ${s.target}, ${s.sc?'Scourge':'flexible'}" ${found(s)?'checked':''}><span>${s.fusion?s.target:'Index turn-in'}</span><small>${s.sc?'Scourge':'Flexible'}</small></label>`).join('');
 const source=protocol.includes(n)?'Protocol crates':'Conveyor';
 return `<details class="part" ${openParts.has(n)?'open':''} ${qty?`data-blueprint="${n}" data-qty="${qty}"`:''} data-part="${n}">
 <summary>${identity(n,qty?slotsText(pending)+' · '+source:`${slots.length} reserved · ${source}`)}<span class="qty">${qty?'×'+qty:'✓'}</span></summary>
 <div class="uses">${purpose}<div class="split"><span>${rarity[n]} · ${slots.length-qty} of ${slots.length} reserved</span>
 <button data-fill="${n}">${qty?'Got all':'Uncheck all'}</button></div></div></details>`;
}
function shop(reveal=false){
 const term=$('search-blueprints').value,scope=$('scope').value,source=$('source').value;
 const accepted=requested.filter(s=>(scope==='all'||(scope==='fusion')===s.fusion)&&
     (source==='all'||(source==='crate')===protocol.includes(s.part))&&
     (matches(s.part,term)||matches(s.target,term)));
 shown=accepted.filter(s=>!found(s));
 const rows=regular.map(n=>{
   const slots=accepted.filter(s=>s.part===n),pending=slots.filter(s=>!found(s));
   return {n,slots,pending};
 }).filter(row=>row.slots.length);
 const sort=$('sort').value;
 rows.sort((a,b)=>(sort==='qty'?b.pending.length-a.pending.length:sort==='rarity'?byRarity(a.n,b.n):0)||a.n.localeCompare(b.n));
 ready=rows.filter(r=>r.pending.length);
 const acquired=rows.filter(r=>!r.pending.length);
 $('purchase-title').textContent=remaining.length?`${remaining.length} blueprint${remaining.length===1?'':'s'} to get`:(requested.length?'All required copies reserved':'Your index is covered');
 $('breakdown').textContent=shown.length?`${shown.length} shown across ${ready.length} droid ${ready.length===1?'type':'types'} · ${slotsText(shown)}`:'No outstanding blueprints in this view';
 const msg=!requested.length?'All 101 entries are marked Have.':!remaining.length?'Build the droids and submit any outstanding entries.':!accepted.length?'No matches. Try a different filter.':'You’ve collected all the copies in this view.';
 $('shopping-empty').hidden=!!ready.length;
 $('shopping-empty').textContent=msg;
 $('outstanding').hidden=!ready.length;
 $('outstanding-count').textContent=`${shown.length} blueprint${shown.length===1?'':'s'}`;
 $('shopping').innerHTML=ready.map(r=>shopCard(r.n,r.slots,r.pending)).join('');
 $('gathered').hidden=!acquired.length;
 $('gather-label').textContent=`Collected · ${acquired.length} droid ${acquired.length===1?'type':'types'}`;
 $('acquired').innerHTML=acquired.map(r=>shopCard(r.n,r.slots,r.pending)).join('');
 if(reveal){
  if(ready.length)$('outstanding').open=true;
  if(acquired.length)$('gathered').open=true;
 }
 updateBlueprints();
 $('copy-list').disabled=$('print').disabled=!shown.length;
 images($('blueprints'));
 for(const row of document.querySelectorAll('.part'))row.ontoggle=()=>{
  if(!row.isConnected)return;
  if(row.open)openParts.add(row.dataset.part);else openParts.delete(row.dataset.part);
 };
 for(const row of rows){
  const b=document.querySelector(`[data-fill="${row.n}"]`);
  b.onclick=()=>mark(row.slots.map(s=>s.id),!!row.pending.length,row.n);
 }
}
function mark(ids,yes,n){
 const values=new Set(state.collected);
 ids.forEach(id=>{if(yes)values.add(id);else values.delete(id)});
 remember((yes?'Reserved ':'Released ')+n+' copies for this list.');
 state.collected=[...values];openParts.add(n);recalc();shop();
 const row=document.querySelector(`[data-blueprint="${n}"]`);
 if(row){
  const focus=ids.length===1?row.querySelector(`input[value="${ids[0]}"]`):row.querySelector('summary');
  focus?.focus({preventScroll:true});
 }
}
$('blueprints').addEventListener('change',e=>{
 const el=e.target;
 if(el.matches('.route input'))mark([el.value],el.checked,el.closest('.part').dataset.part);
});
$('search-blueprints').oninput=$('scope').onchange=$('source').onchange=()=>shop(true);
$('sort').onchange=()=>shop();
$('copy-list').onclick=async()=>{
 const text=['Scourgedex • '+shown.length+' blueprints',...ready.map(({n,pending})=>`${n} ×${pending.length}  |  ${slotsText(pending)}  |  ${recipeText(pending.map(s=>s.fusion?s.target:'Index'))}`),'Flexible = Stellar, Kyber or Scourge. Use Scourge in the left slot.'].join('\n');
 try{await navigator.clipboard.writeText(text);notice('Blueprint list copied.')}
 catch{$('copy-text').value=text;$('copy-box').showModal();$('copy-text').select()}
};
$('print').onclick=()=>window.print();
// Include every filtered row on paper without changing the player's browsing state.
let printSections=[];
window.addEventListener('beforeprint',()=>{
 printSections=[...$(view).querySelectorAll('.book-page, #outstanding, .extra-group')].filter(d=>!d.hidden&&!d.open);
 for(const d of printSections)d.open=true;
});
window.addEventListener('afterprint',()=>{
 for(const d of printSections)d.open=false;
 printSections=[];
});
function sell(reveal=false){
 const term=$('search-extras').value;
 const eligible=extras.filter(n=>matches(n,term));
 const list=$('sell-list');
 const first=!list.children.length;
 if(first&&eligible.length){
  list.innerHTML=tiers.map(t=>`<details class="extra-group" data-rarity="${t}"><summary><strong>${t}</strong><small></small></summary><div class="tiles"></div></details>`).join('');
 }
 let opened=false;
 for(const group of list.children){
  const members=eligible.filter(n=>(rarity[n]||fusionRarity[n])===group.dataset.rarity).sort();
  group.hidden=!members.length;
  group.querySelector('small').textContent=`${members.length} droid${members.length===1?'':'s'}`;
  group.querySelector('.tiles').innerHTML=members.map(n=>`<div class="row">${identity(n,recipes[n]?'Fusion · Extra copies only':'Extra copies only',recipes[n]?'fuse':'')}</div>`).join('');
  if(!group.hidden&&(reveal||(first&&!opened))){group.open=true;opened=true}
 }
 $('extras-empty').hidden=!!eligible.length;
 $('extras-empty').textContent=term?'No matching extras. Try another droid.':'No eligible extras here. Check the Have and Need boxes and any outstanding recipes first.';
 images(list);
 updateExtras();
}
$('search-extras').oninput=()=>sell(true);
function render(){
 for(const button of document.querySelectorAll('.planner-tabs button')){
  const active=button.dataset.view===view;
  button.setAttribute('aria-pressed',String(active));$(button.dataset.view).hidden=!active;
 }
 if(view==='index')filterIndex();else if(view==='blueprints'){renderPlan();shop()}else sell();
}
for(const button of document.querySelectorAll('.planner-tabs button'))button.onclick=()=>{
 const next=button.dataset.view;
 if(view!==next){
  $('search-blueprints').value=$('search-extras').value='';
  $('scope').value=$('source').value='all';
 }
 view=next;render();window.scrollTo(0,0);
};
$('export').onclick=()=>{
 const blob=new Blob([JSON.stringify({format:'DroidAdvisor.Scourgedex.v2',...state},null,2)],{type:'application/json'});
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='Scourgedex-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
};
$('import').onclick=()=>$('backup').click();
$('backup').onchange=async()=>{
 const f=$('backup').files[0];$('backup').value='';if(!f)return;
 try{
  if(f.size>50000)throw Error();
  const obj=JSON.parse(await f.text());
  if(obj.format!=='DroidAdvisor.Scourgedex.v2')throw Error();
  if(!confirm('Replace your current checklist with this backup?'))return;
  const old=JSON.stringify(state);load(obj);
  remember('Backup loaded.');previous=old;
  resetFilters();recalc();view='index';render();window.scrollTo(0,0);
 }catch{notice('Unable to read this checklist backup.')}
};
createIndex();recalc();render();if(migrated)notice(`Restored ${migrated} completed fusions from your earlier checklist.`);


// A second tab or a restored history entry may have an older copy of the checklist.
function refreshProgress(){
  try{
    const saved=localStorage.getItem(key);
    if(!saved||saved===JSON.stringify(state))return;
    load(JSON.parse(saved));
    $('undo-line').hidden=true;
    recalc(false);render();
  }catch{ /* The checklist still works in memory when storage is disabled. */ }
}
window.addEventListener('storage',event=>{if(event.key===key)refreshProgress()});
window.addEventListener('pageshow',event=>{if(event.persisted)refreshProgress()});
