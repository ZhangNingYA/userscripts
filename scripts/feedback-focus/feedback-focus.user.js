// ==UserScript==
// @name         Grafana · 反馈专注模式
// @name:en      Grafana Feedback Focus
// @version      1.9.1
// @lastUpdated  2027-01-01 18:20
// @description  以五列视图阅读 Grafana 反馈，统计已查看行数，快速复制内容和剧集 ID。
// @description:en Read Grafana feedback in five columns, track reviewed rows and copy feedback or episode IDs.
// @author       ZhangNingYA
// @homepageURL  https://scripts.fulafu.com/scripts/feedback-focus/
// @updateURL    https://scripts.fulafu.com/scripts/feedback-focus/feedback-focus.user.js
// @downloadURL  https://scripts.fulafu.com/scripts/feedback-focus/feedback-focus.user.js
// @match        http://44.253.14.150:3000/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==
(()=>{
'use strict';
const names=['id','创建时间','app_id','content','剧集 ID'];
if(window.__feedbackFocusBoth)return;
window.__feedbackFocusBoth=true;
let active=false;
const theme=document.createElement('style');
theme.textContent=`
body:has([data-feedback-light]){
 color-scheme:light;
 --paper:#fff; --ink:#42494d; --line:#ebedee;
 background:var(--paper)!important;
 & :is(.grafana-app,.main-view,.panel-in-fullscreen,.submenu-controls,.panel-header,.panel-title-container,.react-grid-item--fullscreen,.panel-container--transparent,.css-17x4n39,.css-1xodasp){background:var(--paper)!important;color:var(--ink)!important;border-color:var(--line)!important;box-shadow:none!important}
 & :is(.sidemenu,.page-toolbar){background:#fff!important;border-color:var(--line)!important;box-shadow:none!important}
 & :is(.sidemenu,.page-toolbar,.submenu-controls,.panel-title-container) :is(a,button,span,label,h2,input,li,.dropdown,[class$="-Icon"]){color:var(--ink)!important;border-color:var(--line)!important}
 & :is(.sidemenu,.page-toolbar,.submenu-controls,.panel-title-container) :is(a,button,.dropdown,.gf-form,input,[class*="inputWrapper"],[class$="input-wrapper"],.variable-link-wrapper,.button-group){background:#fff!important;border-color:var(--line)!important;box-shadow:none!important}
 & .submenu-controls :is(.gf-form-label,button,input){border:1px solid var(--line)!important}
 & .submenu-controls .gf-form-label{background:#fff!important;color:#446357!important;border-radius:6px 0 0 6px!important}
 & .submenu-controls :is(button,input){border-radius:0 6px 6px 0!important}
 & .submenu-controls input::placeholder{color:#627970!important}
 & :is(.sidemenu,.page-toolbar,.submenu-controls,.panel-title-container) :is(button,a):hover{background:#e5f3ec!important;color:#215443!important}
 & .submenu-controls :is(input,button):focus-visible{outline:2px solid #6cae98!important}
 & .submenu-controls .gf-form-label{border-color:transparent!important;color:#666f75!important;font-weight:400!important}
 & .panel-title h2{font-weight:600!important;letter-spacing:.06em}
}`;
document.head.append(theme);
const updates=['2','26'].map(id=>{
let panel, table, signature, raf;
const host=document.createElement('div');
host.style.cssText='position:absolute;inset:0;pointer-events:none;z-index:5';
const root=host.attachShadow({mode:'open'});
root.innerHTML=`<style>
*{box-sizing:border-box}
button{cursor:pointer;font:500 12px system-ui;color:#265e52;background:transparent;border:1px solid #b9d1c6;border-radius:7px;display:inline-flex;align-items:center;gap:6px;padding:5px 9px;transition:background .15s}
button:hover{background:#38695d;color:white}
button:focus-visible{outline:2px solid #609c8c}
#switch{position:absolute;top:2px;left:0;height:27px;pointer-events:auto;border-radius:14px;padding:0 13px;background:linear-gradient(110deg,#f4faf6,#d9eee5);box-shadow:0 2px 9px #203f3212}
#switch:hover{color:#163f36;border-color:#91b9ac}
svg{width:14px;height:14px;flex:none}
main{position:absolute;inset:33px 0 0;pointer-events:auto;background:#fff;color:#303633;border:1px solid #dfeae4;border-radius:10px;overflow:auto;font:14px/1.65 system-ui,sans-serif;scrollbar-color:#99aaa1 #fff;user-select:text}
article{min-width:780px}
.row{display:grid;grid-template-columns:clamp(96px,9%,130px) 124px clamp(90px,9%,130px) minmax(0,1fr) clamp(155px,18%,280px);align-items:start;border-bottom:1px solid #e3e5df}
.row:nth-child(odd){background:#fff}
.row:hover{background:#eef8f3}
.row.head{position:sticky;top:0;z-index:1;background:#fff;color:#40564d;font:600 13px system-ui;letter-spacing:.4px}
.row>div{padding:12px 15px;overflow-wrap:anywhere}
.data>div:not(:nth-child(4)){font:13px/24px ui-monospace,monospace;color:#59645e}
.data>div:last-child{color:#476577}
b{display:inline-block;background:#e6f4ed;color:#285d4d;border-radius:6px;padding:0 9px;font-weight:500}
.message{display:flex;gap:8px}
.message button{flex:none;width:24px;height:24px;justify-content:center;padding:0;border:0;border-radius:6px}
span{white-space:pre-wrap;min-width:0}
.empty{text-align:center;color:#59645e;padding:40px}
main{border:0;border-radius:0;color:#353a3e;scrollbar-color:#ddd transparent}
.row{border-color:#eff0f2}
.row.head{color:#71797e;font-weight:500;border-block:1px solid #e9ebed}
.row:hover:not(.head){background:#fafbfc}
.row>div{padding-block:14px}
.row.head>div{padding-block:10px}
.data>div:not(:nth-child(4)){color:#606a70}
b{padding:0;color:inherit;background:none;font-weight:400}
button,#switch{background:transparent;box-shadow:none;border:0;color:#79858b}
#switch{color:#54736c;padding-inline:8px}
:host(:not([data-feedback-light])) #switch{color:#9aafa9}
button:hover,#switch:hover{background:#f3f6f6;color:#286759}
.row.data[data-viewed],.row.data[data-viewed]:hover{background:#edf8f3;box-shadow:inset 2px 0 #94cbb5}
.row.data[data-viewed] button{color:#40816b}
.message button svg{pointer-events:none}
</style>
<button id="switch"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16M15 4v16"/></svg><label></label></button>
<main hidden><article></article></main>`;
const toggle=root.querySelector('#switch'),view=root.querySelector('main'),list=root.querySelector('article');
const seen=new Set();
const count=document.createElement('output');
count.style.cssText='position:absolute;left:108px;top:2px;font:12px/27px system-ui;color:#52796d;white-space:nowrap';
count.setAttribute('aria-live','polite');
root.append(count);
function recount(){
 const n=list.querySelectorAll('.data[data-viewed]').length;
 count.textContent=n?'已查看 '+n+' 行':'';
}
function mark(event){
 const row=event.target.closest('.row.data');
 if(!row)return;
 const on=event.type==='click';
 if(on)seen.add(row.dataset.id);else seen.delete(row.dataset.id);
 row.toggleAttribute('data-viewed',on);
 recount();
}
list.addEventListener('click',mark,true);
list.addEventListener('dblclick',mark,true);
const icon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5V3H3v12h2"/></svg>';
function addCopy(cell,value,label){
 const btn=document.createElement('button');
 btn.innerHTML=icon;btn.setAttribute('aria-label',label);
 btn.onclick=()=>copy(btn,value);cell.prepend(btn);
}
function copy(btn,value){
 let ok=false;
 const put=e=>{e.preventDefault();e.clipboardData.setData('text/plain',value);ok=true};
 document.addEventListener('copy',put,true);
 try{document.execCommand('copy')}catch{}finally{document.removeEventListener('copy',put,true)}
 btn.textContent=ok?'✓':'!';
 clearTimeout(btn.timer);
 btn.timer=setTimeout(()=>btn.innerHTML=icon,1400);
}
function node(parent,cls,value){
 const el=document.createElement('div');el.className=cls;
 if(value!==undefined)el.textContent=value;
 parent.append(el);return el;
}
function episodeId(vid,eid,youtube){
 const valid=/^0*[1-9]\d*_0*[1-9]\d*$/;
 const pair=vid.trim()+'_'+eid.trim();
 if(valid.test(pair))return pair;
 const other=youtube.trim();
 return valid.test(other)?other:'';
}
function render(rows,status){
 const next=JSON.stringify([status,rows]);
 if(signature===next)return;
 signature=next;
 const frag=document.createDocumentFragment(),head=node(frag,'row head');
 names.forEach(n=>node(head,'',n));
 if(!rows.length)node(frag,'empty',status||'本次查询没有反馈');
 for(const [id,time,app,msg,vid,eid,youtube] of rows){
  const row=node(frag,'row data');
  row.dataset.id=id;
  if(seen.has(id))row.setAttribute('data-viewed','');
  node(row,'',id||'—');
  node(row,'',time||'—');
  const badge=document.createElement('b');badge.textContent=app||'—';node(row,'').append(badge);
  for(const [value,label] of [[msg,'复制内容'],[episodeId(vid,eid,youtube),'复制剧集 ID']]){
   const cell=node(row,'message'),body=document.createElement('span');
   if(value) addCopy(cell,value,label);
   body.textContent=value||'—';body.dir='auto';cell.append(body);
  }
 }
 list.replaceChildren(frag);recount();view.scrollTop=0;
}
// Grafana virtualizes the DOM. Read the current React data frame for all rows.
function read(t){
 let f=t[Object.keys(t).find(k=>k.startsWith('__reactFiber$'))];
 if(f?.alternate){
  let top=f;while(top.return)top=top.return;
  if(top.stateNode?.current!==top)f=f.alternate;
 }
 for(;f;f=f.return){
  const frame=f.memoizedProps?.data;
  if(!Array.isArray(frame?.fields))continue;
  const fields=[...names.slice(0,4),"vid","eid","youtube_id"].map(n=>frame.fields.find(x=>x.name.toLowerCase()===n));
  if(fields.slice(0,4).some(x=>!x))continue;
  return Array.from({length:frame.length},(_,i)=>fields.map(field=>{
   if(!field)return "";
   const v=field.values, raw=v.get?v.get(i):v[i];
   if(field.name!=='创建时间'||raw==null)return String(raw??'');
   const shown=field.display?.(raw)?.text??String(raw);
   const match=shown.match(/^(?:\d{4}[-/])?(\d{1,2})[-/](\d{1,2})[ T]+(\d{1,2}):(\d{2})/);
   if(!match)return shown;
   const [,month,day,hour,minute]=match;
   return month.padStart(2,'0')+'/'+day.padStart(2,'0')+'/'+hour.padStart(2,'0')+':'+minute;
  }));
 }
}
function sync(){
 panel=location.pathname.includes('/d/nSx98-CZk/')&&document.querySelector('[data-panelid="'+id+'"] section.panel-container');
 if(!panel?.offsetWidth){host.remove();return}
 if(host.parentNode!==panel)panel.append(host);
 if(toggle.getAttribute('aria-pressed')!==String(active))toggle.querySelector('label').textContent=active?'关闭专注':'五列专注';
 toggle.setAttribute('aria-pressed',String(active));
 table=panel.querySelector('[role=table]');
 host.toggleAttribute('data-feedback-light',active);
 view.hidden=!active||!table;
 if(view.hidden){host.style.pointerEvents="none";host.style.clipPath="none";host.style.background="none";signature=null;list.replaceChildren();recount();return}
 const rect=panel.getBoundingClientRect();
 view.style.maxHeight=Math.max(170,innerHeight-rect.top-44)+'px';
 host.style.background='linear-gradient(transparent 32px,#fff 32px)';
 try{
  const rows=read(table);
  render(rows||[],rows?'':'无法读取反馈，请关闭专注查看原表');
 }catch{render([],'读取失败，请关闭专注查看原表')}
}
toggle.onclick=()=>{
 active=!active;

 updates.forEach(update=>update());
};
function layout(){
 if(!active||!panel||raf)return;
 raf=requestAnimationFrame(()=>{raf=0;view.style.maxHeight=Math.max(170,innerHeight-panel.getBoundingClientRect().top-44)+'px'});
}
window.addEventListener('scroll',layout,true);
window.addEventListener('resize',layout);
return sync;
});
const refresh=()=>updates.forEach(update=>update());
refresh();setInterval(refresh,650);
})();
