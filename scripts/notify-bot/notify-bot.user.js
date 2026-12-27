// ==UserScript==
// @name         通知bot
// @name:en      通知bot
// @namespace    https://scripts.fulafu.com/
// @version      2.9.1
// @lastUpdated  2026-12-27 17:21
// @description  电脑默认显示通知bot状态页，手机保留网页。自动匹配、可选手机转发和 3 至 6 行快捷回复。隐藏匹配成功提示及自动跳过弹窗，支持同步问候语。配对后同步匹配资料和网页上的送达、已读回执，自动展开带提示的对方文字，支持回复、暂停匹配、继续匹配和离开对话。新发文字明确提示点击重试时，在同一对话中自动重试一次，可能重复送达。
// @description:en A desktop status screen and a robot tab icon. Mobile browsers keep the original page. Automatic matching, saved replies with adjustable rows and optional real-time text relay. Pair a phone to receive match details, delivery and read receipts, and automatically revealed text, reply, pause or resume matching and leave the current conversation. Retries a new text once in the same conversation only if the site offers retry. Duplicates are possible.
// @author       ZhangNingYA
// @homepageURL  https://scripts.fulafu.com/scripts/notify-bot/
// @updateURL    https://scripts.fulafu.com/scripts/notify-bot/notify-bot.user.js
// @downloadURL  https://scripts.fulafu.com/scripts/notify-bot/notify-bot.user.js
// @match        https://*.shushubuyue.com/*
// @match        https://*.shushubuyue.net/*
// @run-at       document-start
// @sandbox      DOM
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @connect      fulafu.com
// ==/UserScript==

(function start() {
  'use strict';
  // Use device signals, not window width. A narrow desktop window must stay covered.
  const mobile=navigator.userAgentData?.mobile===true ||
    /Android|iPhone|iPad|iPod|Mobile|IEMobile|Silk\/|HarmonyOS/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints>1 && (/Mac/.test(navigator.platform) ||
      (/Linux/.test(navigator.platform) && matchMedia('(pointer: coarse)').matches)));
  if(document.readyState==='loading'){
    if(mobile){
      document.addEventListener('DOMContentLoaded',start,{once:true});
      return;
    }
    // Paint a temporary cover before the SPA mounts, without changing its layout.
    const sheet=document.createElement('style');
    sheet.textContent='html::after{content:"";position:fixed;inset:0;background:#eff5f3;z-index:2147483647}';
    const observer=new MutationObserver(attach);
    function attach(){
      if(!document.documentElement)return;
      observer.disconnect();
      document.documentElement.append(sheet);
    }
    observer.observe(document,{childList:true});
    attach();
    document.addEventListener('DOMContentLoaded',()=>{
      observer.disconnect();
      try{start();}finally{sheet.remove();}
    },{once:true});
    return;
  }
  const SCRIPT_VERSION = '2.9.1';
  const SCRIPT_RELEASED_AT = '2026-12-27 17:21:00 UTC+8';
  // Draw once locally. The site may replace its head links as routes change.
  let robotIcon='';
  function installRobotIcon() {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=192;
    const ctx=canvas.getContext('2d');
    if(!ctx)return;
    ctx.scale(12,12);
    function box(color,x,y,w,h,r){
      ctx.fillStyle=color;
      ctx.beginPath();
      ctx.roundRect(x,y,w,h,r);
      ctx.fill();
    }
    box('#087764',0,0,16,16,4);
    box('#fff',7.3,2.5,1.4,3,0.6);
    box('#ffda6b',6.6,1.2,2.8,2.8,1.4);
    box('#b7f4dc',1,7,14,4,1.2);
    box('#fff',2.5,4.8,11,8.6,2.6);
    box('#113d3b',3.7,6.2,8.6,5.6,2);
    for(const x of [5.4,9])box('#82ffcd',x,7.5,1.6,3,0.8);
    const url=robotIcon=canvas.toDataURL();
    function refresh(){
      if(!document.head.querySelector('link[rel~="icon" i]')){
        const link=document.createElement('link');
        link.rel='icon';
        document.head.append(link);
      }
      for(const link of document.head.querySelectorAll('link[rel~="icon" i],link[rel^="apple-touch-icon" i],link[rel="mask-icon" i]')){
        if(link.type!=='image/png')link.type='image/png';
        if(link.href!==url)link.href=url;
      }
    }
    refresh();
    new MutationObserver(refresh).observe(document.head,{childList:true,subtree:true,attributes:true,attributeFilter:['href','rel','type']});
  }
  try { installRobotIcon(); } catch { /* Cosmetic only. */ }
  const key = 'ssby-assistant-v1';
  const read = (name, fallback) => {
    try { return JSON.parse(localStorage.getItem(name)) ?? fallback; } catch { return fallback; }
  };
  const save = (name, data) => {
    try { localStorage.setItem(name, JSON.stringify(data)); } catch { /* Session only */ }
  };
  const options = Object.assign({
    clean: true, background: true, greet: true, reconnect: true, verify: true,
    speed: 3, phrases: '平时喜欢做什么？\n最近有什么好看的电影吗？'
  }, read(key, {}));
  const targetKey=key+'-target';
  let target=read(targetKey,'f')==='m'?'m':'f';
  let activeTarget=target, targetButton=null;
  const selected=sex=>sex===activeTarget;
  const shouldSkip=sex=>!!sex&&!selected(sex);
  delete options.limit;
  delete options.minutes;
  const day = () => new Date().toLocaleDateString('sv-SE');
  const host = document.createElement('div');
  host.id = 'ssby-tools';
  host.dataset.version=SCRIPT_VERSION;
  host.dataset.releasedAt=SCRIPT_RELEASED_AT;
  const root = host.attachShadow({mode:'open'});
  const $ = selector => root.querySelector(selector);
  const style = document.createElement('style');
  style.textContent = `
    html.ssby-clean .chat-container, html.ssby-clean .chat-bottom-bar .message-controls-wrapper {
      box-sizing:border-box;max-width:820px;width:100%;margin-inline:auto}
    html.ssby-clean .message-controls-wrapper {left:0;right:0}
    html.ssby-clean .chat-container {padding-inline:clamp(0px,1vw,12px)}
    html.ssby-clean .messages-container {padding-block:4px 14px}
    html.ssby-clean .chat-status-container>uni-view {border-radius:14px}
    html.ssby-clean .chat-bottom-bar .leave-btn {background:transparent!important;color:#bd4141!important}
    html.ssby-clean .leave-btn .text-white {color:inherit!important}
    @media (max-width:560px) {
      html.ssby-clean .chat-container {padding-inline:0}
      html.ssby-clean .chat-bottom-bar textarea {padding-inline:4px}
    }
    html.ssby-clean .chat-container :is(.self-message-bubble,.partner-message-bubble) {
      padding:9px 13px!important;border-radius:16px!important;line-height:1.6;overflow-wrap:anywhere}
    html.ssby-clean .chat-container .self-message-bubble {background:#126858!important;color:white}
    html.ssby-clean .self-message-bubble .text-white {color:white!important}
    html.ssby-clean .messages-container>uni-view {margin-block:9px}
    html.ssby-clean .chat-status-container {margin-top:6px}
    html.ssby-clean .chat-bottom-bar :is(.sticker-guide-bubble,.vip-banner-content),
    .custom-notification-card-toast[data-notify-match]{display:none!important}
    [data-notify-leave]{clip-path:inset(100%)!important}
    html.ssby-clean .ssby-promo {display:none!important}
    html.ssby-clean .chat-bottom-bar .send-btn {background:#126858!important}
    html.ssby-clean .chat-bottom-bar textarea {font-size:16px!important;line-height:1.5}
    #ssby-tools[data-covered] {z-index:2147483647!important}
  `;
  document.head.append(style);
  root.innerHTML = `
    <style>
      :host{all:initial;position:fixed;right:8px;top:12%;z-index:990;font:14px/1.55 system-ui,sans-serif;
        color-scheme:light dark;--bg:#fff;--fg:#192f2b;--soft:#eff5f3;--muted:#506963;--accent:#116755;color:var(--fg)}
      @media(prefers-color-scheme:dark){:host{--bg:#172420;--fg:#eef8f5;--muted:#b2c9c3;--soft:#243933;--accent:#85e0c9}}
      *{box-sizing:border-box} [hidden],:host([hidden]){display:none!important}
      button,input,textarea{font:inherit;color:inherit;border:0;border-radius:12px;background:var(--soft);padding:9px;min-height:44px}
      button{cursor:pointer;overflow-wrap:anywhere}button:hover{filter:brightness(.96)}
      button:active{transform:scale(.98)}button:disabled{opacity:.5;cursor:default}
      #pill,#pause{background:#116755;color:white;font-weight:600}
      #pill{touch-action:none;border-radius:22px;padding:0 13px;box-shadow:0 3px 14px #102b2526;user-select:none}
      #panel{position:fixed;right:10px;top:max(12px,env(safe-area-inset-top));width:min(340px,100vw - 20px);
        max-height:calc(100dvh - 36px);overflow:auto;overscroll-behavior:contain;padding:16px;background:var(--bg);
        box-shadow:0 10px 48px #0b302842;border:1px solid var(--soft);border-radius:22px}
      header,label,.row{display:flex;align-items:center;justify-content:space-between;gap:8px}
      header b{font-size:18px}label,summary{min-height:44px;cursor:pointer}
      input[type=checkbox]{width:20px;margin:0;accent-color:#116755}
      .row button{flex:1}
      #target{margin:10px 0 4px}
      #speed{gap:4px;padding:4px;border-radius:16px;background:var(--soft)}
      #speed button{padding-inline:1px;font-size:13px;white-space:nowrap}
      #target button[aria-pressed=true],#speed button[aria-pressed=true]{background:var(--accent);color:var(--bg);font-weight:600}
      #timing{font-size:12px;text-align:center}small,#status{display:block;color:var(--muted);font-size:13px;margin:6px 0 12px}
      #stats{background:var(--soft);padding:12px;border-radius:14px;margin:12px 0;white-space:pre-line}
      details{border-top:1px solid var(--soft);margin-top:10px}
      summary{font-weight:600;line-height:44px;color:var(--accent)}
      textarea{resize:vertical;width:100%}
      #replies{display:grid;gap:6px;grid-template-columns:repeat(4,minmax(0,1fr));grid-auto-rows:44px;
        overflow-y:auto;overscroll-behavior:contain;max-height:var(--reply-height,244px)}
      #replies button{padding-inline:5px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
      #replies.full{grid-template-columns:minmax(0,1fr);grid-auto-rows:auto;max-height:min(45dvh,380px)}
      #replies.full button{padding-inline:12px;white-space:normal;text-align:left;overflow:visible}
      #reply-tools{gap:5px;margin-bottom:8px}
      #reply-tools button{padding-inline:1px;white-space:nowrap}
      #reply-tools button[aria-pressed=true]{background:var(--accent);color:var(--bg)}
      #reply-tools #full-replies{flex:1.6;color:var(--accent)}
      @media(max-width:340px){#replies{grid-template-columns:repeat(3,minmax(0,1fr))}}
      #veil{position:fixed;inset:0;background:var(--soft);display:grid;place-items:center;overflow:auto;
        padding:20px;overscroll-behavior:contain;touch-action:pan-y;user-select:none}
      #surface{width:min(360px,100%);background:var(--bg);border-radius:24px;padding:26px;
        box-shadow:0 12px 44px #0c382d0d,0 1px 4px #0c382d08}
      #surface header{justify-content:flex-start;gap:12px;margin-bottom:22px}
      #surface header b{font-size:21px;letter-spacing:-.5px}
      #surface header span{margin-left:auto;color:var(--muted);font-size:12px}
      #surface .row{padding:14px 0;border-top:1px solid var(--soft);color:var(--muted)}
      #surface strong{font-weight:550;color:var(--fg)}
      #surface strong::before{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:7px;background:#91a6a1}
      #surface strong[data-on]::before{background:#10af7e}
      #surface strong[data-warn]::before{background:#dd8a1c}
      #surface .row:last-child{padding-bottom:0}
    </style>
    <button id="pill" title="点击打开，拖动调整位置"></button>
    <section id="panel" hidden>
      <header><b>通知bot ${SCRIPT_VERSION}</b><button id="close">收起</button></header>
      <div id="status"></div><small id="last" hidden></small>
      <div class="row"><button id="pause"></button></div>
      <div id="target" class="row" role="group" aria-label="保留的匹配">
        <button data-target="f">只匹配女生</button><button data-target="m">只匹配男生</button>
      </div>
      <small id="target-info"></small>
      <div id="stats"></div>
      <div class="row" id="speed" role="group" aria-label="匹配速度">
        <button>标准</button><button>快速</button><button>极速</button><button>零等待</button>
      </div>
      <small id="timing"></small>
      <details open><summary>快捷回复 · 点击发送全文</summary>
        <div class="row" id="reply-tools" role="group" aria-label="快捷回复显示行数">
          <button data-rows="3">3 行</button><button data-rows="4">4 行</button>
          <button data-rows="5">5 行</button><button data-rows="6">6 行</button>
          <button id="full-replies" aria-expanded="false">展开</button>
        </div>
        <div id="replies"></div>
        <details id="reply-editor"><summary>编辑快捷回复</summary>
          <textarea aria-label="快捷回复，每行一句" rows="8" maxlength="12000" placeholder="每行一句，保存在当前浏览器"></textarea>
          <button id="save">保存回复</button>
        </details>
      </details>
      <details><summary>手机文字转发</summary>
        <button id="relay">配对手机聊天</button>
        <small>配对后同步对方资料，手机可暂停、继续匹配或离开对话。网页标记为可能引起不适的文字会自动展开，原文可能出现在手机通知中。</small>
        <small id="relay-info" role="status"></small>
      </details>
      <details><summary>额外匹配通知</summary>
        <button id="notify">设置通知地址</button>
        <small>仅保留新匹配时推送一次，不发送聊天内容。留空关闭。</small>
        <div id="delivery" role="status"></div>
      </details>
      <details><summary>自动问候语</summary>
        <label>新匹配女生时自动发送<input type="checkbox" id="auto-greet"></label>
        <input id="greeting" style="width:100%" type="text" maxlength="120" aria-label="问候语">
        <small>配对后通过服务器与手机同步。已有消息或草稿时跳过，男生测试模式不发送。</small>
        <div class="row"><button id="load-greeting">载入当前设置</button><button id="save-greeting">保存问候语</button></div>
        <small id="greeting-hint" role="status"></small>
      </details>
      <details><summary>匹配与外观</summary>
        ${Object.entries({clean:'精简聊天界面',reconnect:'对方离开后重新匹配',background:'后台继续匹配',verify:'验证时更改标签页标题'}).map(([k,v])=>'<label>'+v+'<input type="checkbox" data-opt="'+k+'"></label>').join('')}
        <small>请关闭网站自带的自动首句，避免抢发。后台速度受浏览器限制。</small>
        <small>匹配不限次数和时长，可随时手动暂停。</small>
      </details>
      <details><summary>时段分析</summary><div id="hours"></div>
        <small>最近 30 天，按本地时间每两小时统计。仅保存计数、等待时长、设置和自定义回复，统计不保存聊天记录。手机转发另行授权。</small>
        <button id="clear">清空本地统计</button></details>
    </section>
    <div id="veil" hidden>
      <section id="surface" aria-label="通知bot 状态">
        <header><img width="44" height="44" alt=""><b>通知bot</b><span>v${SCRIPT_VERSION}</span></header>
        <div role="status">
          <div class="row">运行状态<strong id="service">准备中</strong></div>
          <div class="row">消息转发<strong id="transport">连接中</strong></div>
        </div>
      </section>
    </div>`;
  if(robotIcon)$('#surface img').src=robotIcon;
  else $('#surface img').hidden=true;
  document.body.append(host);
  const pill = $('#pill'), panel = $('#panel');
  // Older installations may still be registered under the previous script name.
  const pauseKey='notify-bot-paused-v2';
  let paused=read(pauseKey,read('ssby-skip-paused',0))===1;
  function checkLegacy(){
    for(const h of document.querySelectorAll('#ssby-tools')){
      if(h===host||h.dataset.version!=='2.3.0')continue;
      const button=h.shadowRoot?.querySelector('#pause');
      if(button?.textContent==='暂停匹配')button.click();
      if(button?.textContent==='恢复匹配'&&h.shadowRoot?.querySelector('#relay')?.textContent==='配对手机聊天'){
        h.style.display='none';
      }
    }
  }
  checkLegacy();
  setTimeout(checkLegacy,1000);
  let leader = false, release, requesting = false, covered = !mobile;
  let total = 0, status = '', previousTitle;
  let stats = read(key + '-stats', {});
  function report() {
    const today = Object.values(stats[day()] || {});
    const sum = k => today.reduce((n, h) => n + h[k], 0);
    const n = sum('m') + sum('f'), f = sum('f');
    const ratio = (a,b) => b ? Math.round(100*a/b)+'%' : '—';
    $('#stats').textContent = '今日匹配 '+n+'　男 '+sum('m')+'　女 '+f+'\n女生占比 '+ratio(f,n)+'　平均等待 '+(sum('timed') ? Math.round(sum('wait')/sum('timed')/1000)+' 秒' : '—');
    const slots = Array.from({length:12},(_,i)=>({i,n:0,f:0}));
    for (const [date, hours] of Object.entries(stats)) {
      if (Date.parse(day()) - Date.parse(date) >= 30*86400000) continue;
      for (const [i,h] of Object.entries(hours)) {
        slots[i].n += h.f+h.m;
        slots[i].f += h.f;
      }
    }
    const best = slots.filter(x=>x.n>=10).sort((a,b)=>b.f/b.n-a.f/a.n)[0];
    const range = i => (i*2)+'–'+(i*2+2)+' 时';
    $('#hours').innerText = [best ? '女生占比最高：'+range(best.i) : '每时段满 10 次后推荐', ...slots.filter(x=>x.n).map(x=>range(x.i)+'　'+x.f+'/'+x.n+'　'+ratio(x.f,x.n))].join('\n');
  }
  function syncStats() {
    stats=read(key+'-stats',stats);
    report();
  }
  addEventListener('storage',event=>{
    if (event.key===key+'-stats') syncStats();
  });
  function record(sex, wait) {
    const date = day();
    for (const d of Object.keys(stats)) if (Date.parse(date)-Date.parse(d)>=30*86400000) delete stats[d];
    const hours = stats[date] ??= {};
    const h = hours[Math.floor(new Date().getHours()/2)] ??= {m:0,f:0,wait:0,timed:0};
    h[sex]++;
    if (wait != null) { h.wait += wait; h.timed++; }
    save(key+'-stats', stats);
    total++;
    report();
  }
  function show(text) {
    if (status !== text) { status = text; $('#status').textContent = text; }
    const label = paused ? '已暂停' : text.startsWith('请完成') ? '待验证' : !leader ? '待机' : '通知bot · '+total;
    if (pill.textContent !== label) pill.textContent = label;
    $('#pause').textContent = paused ? '继续匹配' : '暂停匹配';
  }
  function openPanel(open) {
    panel.hidden = !open;
    pill.hidden = open || covered;
    if (open) syncStats();
  }
  let drag, moved = false;
  pill.onpointerdown = e => {
    const rect = pill.getBoundingClientRect();
    drag = [e.clientX,e.clientY,rect.left,rect.top];
    moved = false;
    pill.setPointerCapture(e.pointerId);
  };
  function place(x,y) {
    host.style.left = Math.max(0,Math.min(innerWidth-pill.offsetWidth,x))+'px';
    host.style.top = Math.max(0,Math.min(innerHeight-pill.offsetHeight,y))+'px';
    host.style.right = 'auto';
  }
  pill.onpointermove = e => {
    if (!drag) return;
    const dx=e.clientX-drag[0], dy=e.clientY-drag[1];
    if (Math.abs(dx)+Math.abs(dy)>5) moved=true;
    if (moved) place(drag[2]+dx,drag[3]+dy);
  };
  pill.onpointerup = pill.onpointercancel = () => {
    if (moved) place(host.offsetLeft<innerWidth/2 ? 6 : innerWidth-pill.offsetWidth-6,host.offsetTop);
    drag=null;
  };
  pill.onclick = e => { if (!moved || !e.detail) openPanel(true); moved=false; };
  $('#close').onclick = () => openPanel(false);
  addEventListener('resize',()=>{ if (!pill.hidden && host.style.left) place(host.offsetLeft,host.offsetTop); });
  const speeds = [
    {skip:800, next:1500},
    {skip:350, next:500},
    {skip:200, next:250},
    {skip:0, next:0}
  ];
  if (!Number.isInteger(options.speed) || !speeds[options.speed]) options.speed=3;
  function renderSpeed() {
    const speed=speeds[options.speed];
    [...$('#speed').children].forEach((button,i)=>{
      button.setAttribute('aria-pressed',String(i===options.speed));
    });
    $('#timing').textContent=options.speed===3 ? '按钮可用即操作，仍需等待网站响应' : '跳过前等待 '+speed.skip+' ms · 重匹配前等待 '+speed.next+' ms';
  }
  [...$('#speed').children].forEach((button,i)=>{
    button.onclick=()=>{
      options.speed=i;
      save(key,options);
      renderSpeed();
      tick();
    };
  });
  renderSpeed();
  function renderTarget(){
    for(const button of $('#target').children)
      button.setAttribute('aria-pressed',String(button.dataset.target===target));
    $('#target-info').textContent='切换对下一次匹配生效。'+(target==='m'?'男生测试模式不自动打招呼。':'匹配后自动跳过男生。');
  }
  for(const button of $('#target').children)button.onclick=()=>{
    target=button.dataset.target;
    save(targetKey,target);
    renderTarget();
  };
  renderTarget();
  for (const input of root.querySelectorAll('[data-opt]')) {
    const k = input.dataset.opt;
    input.checked = options[k];
    input.onchange = () => {
      options[k] = input.checked;
      save(key,options);
      tick();
    };
  }
  const greetingField=$('#greeting'),greetingToggle=$('#auto-greet'),greetingHint=$('#greeting-hint');
  let greetingRevision=0,greetingEdit=null,greetingDirty=false,greetingConflict=false;
  let syncGreeting=()=>false;
  const validGreeting=text=>typeof text==='string'&&text.trim().length>0&&text.length<=120&&!/[\x00-\x1f]/.test(text);
  if(!validGreeting(options.greeting))options.greeting='你好呀';
  function showGreeting(){
    greetingField.value=options.greeting;
    greetingToggle.checked=!!options.greet;
    greetingDirty=greetingConflict=false;
  }
  showGreeting();
  greetingField.oninput=greetingToggle.onchange=()=>{greetingDirty=true;};
  const greetingValue=()=>({revision:greetingRevision,enabled:!!options.greet,text:options.greeting});
  function receiveGreeting(value){
    if(!value||!Number.isSafeInteger(value.revision)||value.revision<=greetingRevision||
        typeof value.enabled!=='boolean'||!validGreeting(value.text))return;
    const different=options.greet!==value.enabled||options.greeting!==value.text;
    const conflict=different&&!!greetingEdit;
    greetingEdit=null;
    greetingRevision=value.revision;
    options.greet=value.enabled;options.greeting=value.text;save(key,options);
    if(greetingDirty&&different){
      greetingConflict=true;
      greetingHint.textContent='手机已修改问候语，请先载入最新内容。';
    }else{
      if(!greetingDirty)showGreeting();
      greetingHint.textContent=conflict?'手机设置已更新，已载入最新内容。':'问候语已同步';
    }
    syncGreeting();
  }
  $('#load-greeting').onclick=()=>{showGreeting();greetingHint.textContent='已载入当前设置';};
  $('#save-greeting').onclick=()=>{
    if(greetingConflict){greetingHint.textContent='请先载入手机的最新设置，避免覆盖。';return;}
    const text=greetingField.value.trim();
    if(!validGreeting(text)){greetingHint.textContent='请输入 1 至 120 字的单行问候语';return;}
    options.greet=greetingToggle.checked;options.greeting=text;
    save(key,options);showGreeting();
    greetingEdit=greetingValue();
    greetingHint.textContent=syncGreeting()?'已保存，等待手机同步':'已在此浏览器保存';
  };
  const replyList=$('#replies'),expandReplies=$('#full-replies');
  const rowOptions=[...root.querySelectorAll('#reply-tools [data-rows]')];
  if(![3,4,5,6].includes(options.replyRows))options.replyRows=5;
  function replyLayout(full){
    const first=[...replyList.children].find(b=>b.getBoundingClientRect().bottom>replyList.getBoundingClientRect().top);
    replyList.classList.toggle('full',full);
    replyList.style.setProperty('--reply-height',(options.replyRows*50-6)+'px');
    expandReplies.textContent=full?'收起':'展开';
    expandReplies.setAttribute('aria-expanded',String(full));
    for(const button of rowOptions)button.setAttribute('aria-pressed',String(!full&&Number(button.dataset.rows)===options.replyRows));
    if(first)replyList.scrollTop+=first.getBoundingClientRect().top-replyList.getBoundingClientRect().top;
  }
  for(const button of rowOptions)button.onclick=()=>{
    options.replyRows=Number(button.dataset.rows);save(key,options);replyLayout(false);
  };
  expandReplies.onclick=()=>replyLayout(!replyList.classList.contains('full'));
  replyLayout(false);
  $('textarea').value = options.phrases;
  function replies() {
    $('#replies').replaceChildren();
    for (const phrase of options.phrases.split('\n').map(x=>x.trim()).filter(Boolean)) {
      const b = document.createElement('button');
      b.textContent = b.title = phrase;
      b.onclick = () => send(phrase,false);
      $('#replies').append(b);
    }
  }
  $('#save').onclick = () => {
    options.phrases=$('textarea').value; save(key,options); replies();
    $('#reply-editor').open=false;
  };
  $('#clear').onclick = () => {
    if (confirm('清空本地匹配统计？')) { stats={}; save(key+'-stats',stats); report(); }
  };
  replies();
  report();
  function notifyLabel() {
    const enabled=typeof GM_getValue==='function' && GM_getValue('notifyUrl','');
    $('#notify').textContent=enabled ? '通知已开启 · 修改或关闭' : '设置通知地址';
  }
  notifyLabel();
  $('#notify').onclick=event=>{
    if (!event.isTrusted) return;
    if (typeof GM_setValue!=='function') {
      $('#delivery').textContent='请授权油猴的存储和网络请求权限';
      return;
    }
    const input=prompt('填写个人推送服务的 HTTPS 地址（fulafu.com 子域名）。留空关闭，取消保留原设置。');
    if (input===null) return;
    let url='';
    if (input.trim()) {
      try {
        const parsed=new URL(input.trim());
        if (parsed.protocol!=='https:' || !parsed.hostname.endsWith('.fulafu.com') ||
            parsed.username || parsed.password || parsed.port || parsed.search || parsed.hash ||
            parsed.pathname!=='/') throw Error();
        url=parsed.origin+'/';
      } catch {
        $('#delivery').textContent='地址无效，请只填写 HTTPS 服务根地址';
        return;
      }
    }
    GM_setValue('notifyUrl',url);
    notifyLabel();
    $('#delivery').textContent=url?'下次保留新匹配时通知':'通知已关闭';
  };
  // Only the partner's visible profile rows. Exclude tips, bios, messages and our own tags.
  function matchFields(){
    const fields=[];
    function add(value){
      const field=value.replace(/\s+/g,' ').trim();
      if(field && field.length<=32 && !/^(?:未知|未填写|未设置|保密|暂无|[-—]+)$/.test(field) &&
         !fields.includes(field) && fields.length<10)fields.push(field);
    }
    const rows=[...document.querySelectorAll('.chat-status-container .status-dot')]
      .map(dot=>dot.nextElementSibling).filter(visible);
    const header=rows.find(el=>/^对方信息[:：]$/.test(el.textContent.trim()));
    const info=header?.nextElementSibling;
    if(!visible(info))return fields;
    const basic=info.innerText.trim().match(/^([男女]生)\s*(\d{1,3}(?:\s*[-~～至]\s*\d{1,3})?\s*岁?[以上下]*)?/);
    if(basic){
      add(basic[1]);
      if(basic[2])add(basic[2]);
    }
    for(let el=info.nextElementSibling;el;el=el.nextElementSibling){
      if(visible(el))add(el.innerText.replace(/^(?:地区|位置|IP属地)[:：]\s*/,''));
    }
    for(const row of rows){
      if(!/^(?:对方地区|地区|IP属地|对方标签|共同标签|兴趣标签|标签|共同兴趣|共同话题|匹配标签)[:：]$/.test(row.textContent.trim()))continue;
      for(let el=row.nextElementSibling;el;el=el.nextElementSibling){
        if(visible(el))el.innerText.split(/[\n,，、|]+/).forEach(add);
      }
    }
    const scope=header.closest('.chat-status-container');
    for(const el of scope.querySelectorAll('.partner-tag,.partner-tags .tag,.common-tag,.interest-tag')){
      if(visible(el)&&!el.closest('.messages-container,.self-tags'))add(el.innerText);
    }
    return fields;
  }
  let reportMatch=()=>{};
  let notified=false;
  function notifyMatch() {
    if (notified || !fresh) return;
    notified=true;
    try{reportMatch();}catch{ /* Missing profile fields must not stop matching. */ }
    if (typeof GM_getValue!=='function') return;
    const url=GM_getValue('notifyUrl','');
    if (!url || typeof GM_xmlhttpRequest!=='function') return;
    const reportDelivery=text=>{ $('#delivery').textContent=text; };
    const failed=()=>reportDelivery('通知未确认，请检查接口');
    reportDelivery('通知发送中');
    try {
      GM_xmlhttpRequest({
        method:'POST', url, anonymous:true, timeout:10000, redirect:'error',
        headers:{'Content-Type':'application/json; charset=utf-8'},
        data:JSON.stringify({format:'text',content:'binggo'}),
        onload:response=>{
          try {
            const result=JSON.parse(response.responseText);
            if (response.status<200 || response.status>=300 || result.ok===false) return failed();
            if (result.status==='sent') reportDelivery('通知已发送');
            else if (result.status==='queued' || response.status===202) reportDelivery('通知已排队');
            else failed();
          } catch { failed(); }
        },
        onerror:failed, ontimeout:failed, onabort:failed
      });
    } catch { failed(); }
  }

  const visible = el => !!el?.getClientRects().length && getComputedStyle(el).visibility==='visible';
  const one = (sel,scope=document) => {
    const list = [...scope.querySelectorAll(sel)].filter(visible);
    return list.length===1 ? list[0] : null;
  };
  const bar = () => one('.chat-bottom-bar');
  const action = (scope, text) => scope && [...scope.querySelectorAll('span,button,uni-text,uni-view,div')]
    .reverse().find(e=>visible(e) && e.textContent.trim()===text);
  function onscreen(el) {
    if (!visible(el)) return false;
    const r=el.getBoundingClientRect();
    if (!r.width || !r.height || r.right<=0 || r.bottom<=0 || r.left>=innerWidth || r.top>=innerHeight) return false;
    for (let node=el; node; node=node.parentElement) {
      if (Number(getComputedStyle(node).opacity)===0) return false;
    }
    return true;
  }
  const captcha = () => [...document.querySelectorAll('.tencent-captcha-dy__content,iframe[src*="captcha"],.uni-modal,uni-modal,[role="dialog"]')]
    .some(el=>onscreen(el) && (el.matches('iframe,.tencent-captcha-dy__content') || /验证|拼图/.test(el.innerText)));
  const route = () => /^#\/chat(?:[/?]|$)/.test(location.hash);
  function gender() {
    const labels = [...document.querySelectorAll('.chat-status-container .status-dot')]
      .map(dot=>dot.nextElementSibling)
      .filter(el=>visible(el) && /^对方信息[:：]$/.test(el.textContent.trim()));
    const label = labels.length===1 && labels[0];
    const info = label?.nextElementSibling;
    if (!visible(info)) return '';
    const match = info.textContent.trim().match(/^([男女])生(?:\s|$|\d)/);
    return match ? (match[1]==='男'?'m':'f') : '';
  }
  let openingText='';
  let phase='idle', since=0, waitStart=0, fresh=false, handled=false, sent=false;
  let sending=false, blocked=false, skipButton=null, candidate='', stableAt=0;
  let dismissAfter=0, retryCount=0, confirmedAt=0, reconnectAt=0, queueRetries=0;
  function recovery(reason) {
    const last=$('#last');
    last.hidden=false;
    last.textContent=new Date().toLocaleTimeString()+' · '+reason;
  }
  function retryDue(delay) {
    return Date.now()-since >= Math.min(60000,delay*2**Math.min(3,retryCount));
  }
  // 3, 6, then 12 seconds. Keep retrying while the same match is eligible.
  function skipRetryDue() {
    return Date.now()-since >= 3000 * 2**Math.min(2,retryCount);
  }
  function retry(button,reason) {
    if (!enabled(button)) return;
    since=Date.now();
    retryCount++;
    recovery(reason+'，第 '+retryCount+' 次重试');
    button.click();
  }
  function change(next) {
    if (next!==phase) retryCount=0;
    phase=next;
    since=Date.now();
    candidate='';
  }
  function reset() {
    change('idle');
    fresh=handled=sent=false;
    waitStart=confirmedAt=0;
    skipButton=null;
  }
  function waiting() {
    reset();
    fresh=true;
    waitStart=Date.now();
    change('waiting');
  }
  function relinquish() {
    release?.();
    release=null;
    leader=false;
    reset();
  }
  function claim() {
    if (requesting || leader) return;
    if (!navigator.locks) { show('浏览器不支持多标签互斥，自动操作已停用'); return; }
    requesting=true;
    navigator.locks.request(key,{ifAvailable:true},async lock=>{
      if (!lock || !route()) return;
      stats=read(key+'-stats',stats);
      leader=true;
      await new Promise(resolve=>{ release=resolve; });
    }).catch(()=>show('无法取得标签页控制权')).finally(()=>{ requesting=false; });
  }
  let publishMode=()=>{},cancelAfter=0;
  function pause(value,reason) {
    paused=value;
    save(pauseKey,value?1:0);
    if(value){
      sent=true; // Resuming an existing conversation must never send a greeting.
      cancelAfter=0;
    }else{
      queueRetries=0;reconnectAt=0;
      if(phase!=='paired')reset();
    }
    show(reason);
    tick();
    publishMode();
  }
  function holdQueue(area,now){
    if(!area||now<cancelAfter||area.querySelector('.leave-btn')||!navigator.onLine)return;
    const cancel=one('.cancel-btn',area)||action(area,'取消匹配')?.closest('button,uni-view');
    if(enabled(cancel)&&cancel.textContent.trim()==='取消匹配'){
      cancelAfter=now+3000;
      cancel.click();
    }
  }
  $('#pause').onclick=()=>pause(!paused,paused?'准备匹配':'已手动暂停');
  // Cover only the screen. DOM visibility, the tab lock and room identity
  // must remain intact for mobile replies and website confirmation dialogs.
  function drawStatus(){
    if(!covered)return;
    function set(el,text,on,warn=false){
      if(el.textContent!==text)el.textContent=text;
      el.toggleAttribute('data-on',on);
      el.toggleAttribute('data-warn',warn);
    }
    const online=navigator.onLine, active=route()&&leader&&online&&!blocked&&
      (options.background||!document.hidden);
    const info=$('#relay-info').textContent;
    const connected=active&&/^(实时连接|HTTP 转发)/.test(info);
    const failed=/错误|中断|暂不可用|无油猴/.test(info);
    const waiting=active&&info.includes('等待网页恢复');
    const occupied=info.includes('另一网页正在转发');
    const modal=waiting&&[...document.querySelectorAll('uni-modal,.uni-modal,[role="dialog"],.uni-popup__wrapper')].some(onscreen);
    set($('#service'),!online?'网络已断开':blocked?'需要验证':!active?'待机':paused?'已暂停匹配':
      modal?'有待处理弹窗':waiting?'等待网页恢复':'运行中',active&&!paused&&!waiting,blocked||!online||waiting);
    set($('#transport'),!online?'离线':blocked?'等待验证':!active?'待机':occupied?'其他网页占用':
      waiting?'等待网页':connected?'已连接':failed?'连接异常':$('#relay').textContent==='配对手机聊天'?'未开启':'连接中',
      connected&&!waiting,failed||!online||waiting||occupied);
  }
  function cover(value){
    covered=value;
    host.toggleAttribute('data-covered',covered);
    host.hidden=!route()&&!covered;
    $('#veil').hidden=!covered;
    openPanel(false);
    if(covered){
      document.activeElement?.blur?.();
      drawStatus();
    }
  }
  if(!mobile){
    addEventListener('keydown',e=>{
      if(e.isTrusted&&e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&e.code==='KeyH'){
        e.preventDefault();e.stopImmediatePropagation();
        if(!e.repeat)cover(!covered);
        return;
      }
      if(covered){
        // Keep focus and typing off the page behind the status screen.
        e.stopImmediatePropagation();
        if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&(e.key.length===1||
           ['Tab','Enter','Backspace','Delete','ArrowDown','ArrowUp','PageDown','PageUp'].includes(e.key)))e.preventDefault();
        return;
      }
      if(e.key==='Escape'&&!panel.hidden)openPanel(false);
    },true);
    addEventListener('focusin',e=>{
      if(covered&&e.target!==host)e.target.blur?.();
    },true);
    cover(true);
  }else{
    $('#veil').remove();
    addEventListener('keydown',e=>{
      if(e.key==='Escape'&&!panel.hidden)openPanel(false);
    });
  }
  addEventListener('pagehide',relinquish);
  document.addEventListener('click',e=>{
    if (!leader || !e.isTrusted || !e.target.closest?.('.chat-bottom-bar')) return;
    const t=e.target.closest('.leave-btn,.cancel-btn')?.textContent.trim() || e.target.textContent.trim();
    if (t==='取消匹配') pause(true,'已手动取消匹配');
    else if (/^(重新|开始)匹配$/.test(t)) waiting();
  },true);
  const hasMessages = () => !!document.querySelector('.messages-container :is(.self-message-bubble,.partner-message-bubble,.chat-sticker-message)');
  // A stranger speaking first does not mean the local user took over.
  // Keep hasMessages() unchanged for the automatic greeting.
  function protectConversation(area) {
    const own = sending || area.querySelector('textarea')?.value ||
      [...document.querySelectorAll('.messages-container')].some(list =>
        visible(list) && list.querySelector('.self-message-bubble, :is(.self-message,.self-message-row,.message-self,.is-self) .chat-sticker-message,.chat-sticker-message.is-self'));
    if (own) show('你已发送消息或正在输入，已停止自动离开');
    return !!own;
  }
  // Observe only newly submitted text. Never scan the history for old failures.
  const retryClicks=new WeakSet();
  function trackSend(area,raw,stillCurrent=()=>true,deadline=Date.now()+9500){
    const text=raw.trim(),button=area&&one('.leave-btn',area);
    const list=one('.messages-container');
    if(!text||!button||!list||!leader||phase!=='paired')return 'clicked';
    const profile=JSON.stringify(matchFields());
    const same=()=>leader&&route()&&navigator.onLine&&phase==='paired'&&area===bar()&&
      button.isConnected&&one('.leave-btn',area)===button&&list.isConnected&&
      JSON.stringify(matchFields())===profile&&stillCurrent();
    const matches=()=>[...list.querySelectorAll('.message-container .self-message-bubble')]
      .filter(n=>visible(n)&&!n.querySelector('img,video,audio,.chat-sticker-message')&&n.innerText.trim()===text);
    const before=new Set(matches());
    const until=Math.min(deadline,Date.now()+9500);
    return new Promise(resolve=>{
      let timer,done=false,retried=false,original=null,failedRow=null;
      const observer=new MutationObserver(changes=>{
        if(changes.some(c=>[...c.removedNodes].some(n=>n===button||n===list||n.contains?.(button)||n.contains?.(list))))
          return finish('clicked');
        if(changes.some(c=>list.contains(c.target)))check();
      });
      function finish(result){
        if(done)return;
        done=true;observer.disconnect();clearTimeout(timer);
        removeEventListener('pagehide',cancel);removeEventListener('hashchange',cancel);
        resolve(result);
      }
      function cancel(){finish('clicked');}
      function check(){
        if(done)return;
        if(Date.now()>=until||!button.isConnected||!list.isConnected)return cancel();
        const hits=matches(),bubble=hits[hits.length-1];
        if(hits.length!==before.size+1||before.has(bubble))return;
        const row=bubble.closest('.message-container');
        if(!row||one('.self-message-bubble',row)!==bubble)return;
        const status=one('.message-status',row);
        if(!status||status.closest('.message-container')!==row)return;
        const caption=status.querySelector('uni-text')||status;
        const label=caption.innerText.trim();
        if(!original)original=bubble;
        if(/^(已发送|已送达|已读)$/.test(label))return finish(same()?'shown':'clicked');
        if(/^(请重试|发送失败)$/.test(label))return finish('failed');
        if(label==='发送中'){failedRow=null;return;}
        if(label!=='点击重试')return;
        const retry=one('.cursor-pointer',status);
        if(retried){
          if(retry&&retry===failedRow)return; // the original control may not have unmounted yet
          return finish('failed');
        }
        if(!retry||!enabled(retry)||!retry.contains(caption)||retry.querySelector('a,input,iframe')||
           original!==bubble||retryClicks.has(row)||Date.now()+3500>=until||
           !same()||captcha()||!selected(gender())||area.querySelector('.rematch-btn,.partner-left-controls')||
           [...document.querySelectorAll('uni-modal,.uni-modal,[role="dialog"],.uni-popup__wrapper')].some(onscreen))
          return finish('failed');
        // Invoke only this row's native retry action, never paste a second copy.
        retried=true;failedRow=retry;retryClicks.add(row);
        recovery('网页提示发送失败，已重试一次');
        retry.click();
        clearTimeout(timer);
        timer=setTimeout(()=>finish(failedRow&&retry.isConnected?'failed':'clicked'),Math.min(4700,until-Date.now()));
      }
      timer=setTimeout(cancel,Math.min(5000,until-Date.now()));
      addEventListener('pagehide',cancel);addEventListener('hashchange',cancel);
      observer.observe(document.body,{subtree:true,childList:true,characterData:true});
    });
  }
  document.addEventListener('click',e=>{
    const retry=e.target.closest?.('.message-status .cursor-pointer');
    if(retry){
      const row=retry.closest('.message-container');
      if(row)retryClicks.add(row);
      return;
    }
    const area=e.isTrusted&&e.target.closest?.('.chat-bottom-bar');
    if(area&&e.target.closest('.send-btn'))trackSend(area,area.querySelector('textarea')?.value||'');
  },true);
  document.addEventListener('keydown',e=>{
    if(!e.isTrusted||e.key!=='Enter'||e.repeat||e.shiftKey||e.isComposing||
       !e.target.matches?.('.chat-bottom-bar textarea'))return;
    trackSend(e.target.closest('.chat-bottom-bar'),e.target.value);
  },true);
  async function send(text,auto) {
    const area=bar(),originalLeave=area&&one('.leave-btn',area);
    const field=area && one('textarea',area);
    if (!field || field.disabled || field.value || sending || captcha() ||
        !one('.leave-btn',area) || (auto && (hasMessages() || gender()!=='f'))) return;
    sending=true;
    const fill=value=>{
      field.value=value;
      field.dispatchEvent(new Event('input',{bubbles:true}));
    };
    try {
      fill(text);
      await new Promise(r=>setTimeout(r,120));
      if (!field.isConnected || field.value!==text) return;
      const button=one('.send-btn',area);
      if (!button || !route() || captcha() || bar()!==area ||
          (auto && (text!==options.greeting || originalLeave!==one('.leave-btn',area) || !options.greet || paused || !leader || phase!=='paired' || gender()!=='f' || hasMessages()))) {
        fill('');
        return;
      }
      trackSend(area,text);
      button.click();
      openPanel(false);
    } finally { sending=false; }
  }
  function ready(id,delay) {
    if (id!==candidate) { candidate=id; stableAt=Date.now(); }
    return Date.now()-stableAt>=delay;
  }
  const enabled=el=>el && !el.matches(':disabled,[disabled],[aria-disabled="true"],.disabled') &&
    getComputedStyle(el).pointerEvents!=='none';
  // Keep the site's own timers and callbacks. Suppress only its match toast
  // and leave prompts while this script is actually handling that action.
  const toastSelector='.custom-notification-card-toast.custom-notification-card-text-only';
  function quietToasts(){
    for(const card of document.querySelectorAll(toastSelector)){
      const matched=card.textContent.trim()==='已成功匹配，开始聊天吧';
      card.toggleAttribute('data-notify-match',matched&&route());
    }
  }
  quietToasts();
  new MutationObserver(quietToasts).observe(document.body,{subtree:true,childList:true,characterData:true});
  function quietLeave(modal){
    const layer=modal.closest('uni-modal')||modal;
    if(layer.hasAttribute('data-notify-leave'))return;
    layer.setAttribute('data-notify-leave','');
    // Reveal an unresponsive prompt so the user can recover manually.
    setTimeout(()=>layer.removeAttribute('data-notify-leave'),1100);
  }
  // A delayed leave dialog can outlive the old match, even into the queue.
  // Remember its cancel control during transitions, never approve the old exit.
  let obsoleteCancel=null;
  function dismissObsolete(area,modal,now){
    if(!modal||!area||!modal.innerText.includes('确定要结束当前聊天吗')){
      obsoleteCancel=null;return false;
    }
    const cancel=modal.querySelector('.uni-modal__btn_default')||action(modal,'继续聊天');
    if(!cancel||cancel.textContent.trim()!=='继续聊天')return false;
    const previous=phase==='skipping'&&skipButton&&!skipButton.isConnected;
    const noChat=!area.querySelector('.leave-btn')&&
      (area.classList.contains('chat-ended')||one('.partner-left-controls',area)||
       one('.rematch-btn',area)||one('.cancel-btn',area)||action(area,'取消匹配'));
    if(!noChat&&!previous&&obsoleteCancel!==cancel)return false;
    obsoleteCancel=cancel;
    if(enabled(cancel)&&onscreen(cancel)&&now>=dismissAfter){
      dismissAfter=now+600;
      recovery('对话已结束，收起过期弹窗');
      quietLeave(modal);
      cancel.click();
    }
    return true;
  }
  function tick() {
    const active=route();
    if(!blocked&&document.title!=='通知bot')document.title='通知bot';
    host.hidden=!active && !covered;
    document.documentElement.classList.toggle('ssby-clean',active && !!options.clean);
    if (active && options.clean) {
      for (const link of document.querySelectorAll('a[href*="knot.chat"]')) link.classList.add('ssby-promo');
    }
    blocked=active && captcha();
    drawStatus();
    if (blocked && options.verify) {
      if (previousTitle===undefined) previousTitle=document.title;
      if (document.title!=='通知bot · 待验证') document.title='通知bot · 待验证';
    } else if (previousTitle!==undefined) {
      if (document.title==='通知bot · 待验证') document.title=previousTitle;
      previousTitle=undefined;
    }
    if (!active) {
      if (leader) relinquish();
      return;
    }
    if (blocked || (!options.background && document.hidden)) {
      candidate='';
      if (!blocked && (phase==='waiting' || phase==='starting')) { fresh=false; change('idle'); }
      show(blocked?'请完成验证，自动操作已暂停':'暂时停止操作');
      return;
    }
    if (!leader) { claim(); show('等待取得当前网站的标签页控制权'); return; }
    const area=bar();
    const now=Date.now();
    if (navigator.onLine===false) { show('网络已断开，等待恢复'); return; }
    const modal=[...document.querySelectorAll('uni-modal,.uni-modal,[role="dialog"]')].find(onscreen);
    if(dismissObsolete(area,modal,now))return;
    if(paused){
      // Keep the tab lock and the relay. Pausing must not transfer ownership
      // or detach a live conversation from the phone.
      if(![...document.querySelectorAll('uni-modal,.uni-modal,[role="dialog"],.uni-popup__wrapper')].some(onscreen))
        holdQueue(area,now);
      show('匹配已暂停');
      return;
    }
    const disconnect=[...document.querySelectorAll('uni-modal,.uni-modal,[role="dialog"],.uni-popup__wrapper,.uni-popup-dialog')]
      .find(el=>onscreen(el) && /连接已断开/.test(el.innerText) && /点击确认以重新(匹配|连接)继续聊天/.test(el.innerText));
    if (disconnect) {
      const multi=disconnect.innerText.includes('多开');
      show(multi?'连接已断开，请检查是否在其他设备打开':'连接中断，等待重连');
      if (!options.reconnect || multi || now<reconnectAt) return;
      const button=action(disconnect,'确认') || action(disconnect,'确定');
      if (enabled(button)) {
        reconnectAt=now+60000;
        recovery('连接中断，尝试重连');
        button.click();
      }
      return;
    }
    if (modal) {
      if (phase==='skipping' && modal.innerText.includes('确定要结束当前聊天吗') &&
          area && skipButton===one('.leave-btn',area) && shouldSkip(gender())) {
        if (protectConversation(area)) return;
        const ok=modal.querySelector('.uni-modal__btn_primary') || action(modal,'确认离开');
        if (enabled(ok) && ok.textContent.trim()==='确认离开' &&
            (!confirmedAt || skipRetryDue())) {
          if (confirmedAt) { retryCount++; recovery('重新确认离开'); }
          else retryCount=0; // Confirmation starts a new retry window.
          confirmedAt=since=now;
          quietLeave(modal);
          ok.click();
        }
      } else show('等待处理网站弹窗');
      return;
    }
    if (!area) { candidate=''; show('等待聊天页面'); return; }
    const left=one('.partner-left-controls > uni-view',area) || action(area,'离开聊天');
    const next=one('.rematch-btn',area) || action(area,'重新匹配') || action(area,'开始匹配')?.closest('uni-view,button');
    if (left || next) {
      if (!area.querySelector('.leave-btn')) targetButton=null;
      if (phase==='starting' || (phase==='exiting' && left)) {
        if (retryDue(15000) && !one('.leave-btn',area)) {
          if (phase==='starting' && next && !left) { waitStart=now; retry(next,'匹配未响应'); }
          else if (phase==='exiting') retry(left,'退出未响应');
        }
        return;
      }
      if (one('.leave-btn',area)) return;
      if (phase!=='skipping' && phase!=='exiting' && !options.reconnect &&
          (left || phase==='paired' || area.classList.contains('chat-ended'))) {
        pause(true,'会话已结束'); return;
      }
      show(left?'对方已离开，准备退出':'准备匹配');
      if (!enabled(left || next) || !ready(left?'exit':'start',speeds[options.speed].next)) return;
      if (left) { change('exiting'); left.click(); }
      else { reset(); change('starting'); waitStart=now; next.click(); }
      return;
    }
    if (action(area,'取消匹配') || area.innerText.includes('正在寻找聊天对象')) {
      targetButton=null;
      if (phase!=='waiting') waiting();
      const cancel=one('.cancel-btn',area) || action(area,'取消匹配')?.closest('button,uni-view');
      const slow=/暗号匹配中|省份与年龄筛选/.test(area.innerText);
      const timeout=Math.min(360000,(slow?240000:120000)*2**Math.min(2,queueRetries));
      if (now-since>=timeout && options.reconnect && enabled(cancel) &&
          cancel.textContent.trim()==='取消匹配' && !one('.leave-btn',area)) {
        queueRetries++;
        since=now;
        recovery('长时间未匹配，重新排队');
        cancel.click();
        return;
      }
      show('正在匹配');
      return;
    }
    const leave=one('.leave-btn',area);
    if (!leave || leave.textContent.trim()!=='离开') { candidate=''; return; }
    if(targetButton!==leave){
      targetButton=leave;
      activeTarget=target;
    }
    if (phase==='skipping') {
      if (leave===skipButton && shouldSkip(gender())) {
        if (protectConversation(area)) return;
        if (skipRetryDue() && enabled(leave)) {
          confirmedAt=0;
          show('重试离开，等待网站响应');
          retry(leave,'离开未响应');
        }
        return;
      }
      if (!gender()) return;
      skipButton=null;
      fresh=false;
    }
    if (phase!=='paired') {
      fresh=phase==='starting' || (phase==='waiting' && fresh);
      change('paired');
      openingText=options.greet?options.greeting:'';
      handled=sent=notified=false;
      queueRetries=0;
    }
    const sex=gender();
    if (!sex) { candidate=''; show('等待对方信息'); return; }
    if (!handled) {
      handled=true;
      record(sex,waitStart ? now-waitStart : null);
    }
    if (!ready(sex,shouldSkip(sex) ? speeds[options.speed].skip : 800)) return;
    if (shouldSkip(sex)) {
      if (protectConversation(area) || !enabled(leave)) return;
      show(sex==='m'?'准备跳过男生':'准备跳过女生');
      change('skipping');
      confirmedAt=0;
      skipButton=leave;
      leave.click();
      return;
    }
    notifyMatch();
    show('聊天由你接手');
    if (activeTarget==='m' || !fresh || sent || !options.greet || hasMessages() || area.querySelector('textarea')?.value) {
      sent=true;
      return;
    }
    if (now-stableAt>=1600) {
      sent=true;
      if (now-since<15000 && openingText && openingText===options.greeting) send(openingText,true);
    }
  }
  // Optional private relay. The key remains in the userscript manager, never the page.
  function installRelay() {
    const cfg = 'ssby-relay-key-v2';
    const parsePairing = code => /^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?):([\w-]{3,80})$/.exec(String(code || '').trim());
    let origin = '';
    const id = () => typeof crypto.randomUUID==='function' ? crypto.randomUUID() :
      Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
    const owner = id();
    let token = '', state = '', room = id(), leave = null, activeBar = null;
    let busy = false, due = 0, epoch = 0, sentEcho = null, retired = false;
    let observed = new WeakMap(), ledger = new Map(), pending = [];
    const receiptQueue=new Map();
    const hint = text => { if ($('#relay-info').textContent!==text) $('#relay-info').textContent=text; };
    const sleep = n => new Promise(r=>setTimeout(r,n));
    const now = () => Date.now();
    const resetRoom = () => {
      room=id(); epoch++; leave=activeBar=null; state=''; due=0;
      observed=new WeakMap(); ledger=new Map(); pending=[]; sentEcho=null; receiptQueue.clear();
    };
    function configure(code) {
      if(token)stopSocket();
      const pair=parsePairing(code);
      origin=pair ? 'https://'+pair[1]+'.fulafu.com' : '';
      token=pair ? pair[2] : '';
      resetRoom();
      $('#relay').textContent=token?'关闭聊天转发':'配对手机聊天';
      hint(token?'等待当前聊天页面':'默认关闭。配对后可同步文字、回复和断开当前对话。');
    }
    if(typeof GM_xmlhttpRequest!=='function'){hint('无油猴网络权限，匹配继续运行');return;}
    try { configure(GM_getValue(cfg,'')); } catch { configure(''); }
    $('#relay').onclick=e=>{
      if(!e.isTrusted)return;
      if(token){
        if(confirm('关闭手机转发并移除这个浏览器的配对码？')){
          GM_setValue(cfg,'');configure('');
        }
        return;
      }
      const k=prompt('仅在自己的设备上启用。将自动展开带不适提示的对方文字，并把匹配资料和收发的文字同步到私人服务器，并允许已配对的手机回复、暂停或继续匹配、离开当前对话。请遵守网站规则，尊重对方隐私。粘贴本机配对码（服务子域名:密码）：');
      if(k===null)return;
      if(!parsePairing(k)){hint('配对码格式有误，请重新复制');return;}
      GM_setValue(cfg,k.trim());configure(k.trim());
    };
    const http=(path,data)=>new Promise((resolve,reject)=>{
      GM_xmlhttpRequest({method:'POST',url:origin+'/chat/'+path,
        anonymous:true,redirect:'error',timeout:8500,
        headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},
        data:JSON.stringify(data),onerror:reject,onabort:reject,ontimeout:reject,
        onload:r=>{
          try{
            const result=JSON.parse(r.responseText);
            if(r.status===200)resolve(result);
            else reject(new Error(result.error||String(r.status)));
          }catch(err){reject(err);}
        }});
    });
    let socket=null, readySocket=false, retryAt=0, lastFrame=0, backoff=1500;
    let ending=false, queued=false;
    const requests=new Map();
    let appliedMode='';
    publishMode=()=>wake();
    syncGreeting=()=>{if(!token)return false;wake();return true;};
    function applyMode(control,start){
      if(!control||control.id===appliedMode||typeof control.paused!=='boolean'||
         !(control.remaining>0)||now()-start>=control.remaining*1000||
         !leader||!token||retired||!route()||!navigator.onLine)return;
      appliedMode=control.id;
      pause(control.paused,control.paused?'手机已暂停匹配':'手机已继续匹配');
    }
    function stopSocket(){
      const old=socket;
      socket=null;readySocket=false;
      if(old)old.close();
      for(const entry of requests.values())entry.reject(new Error('disconnected'));
      requests.clear();
    }
    function wake(){
      due=0;
      if(busy){queued=true;return;}
      queueMicrotask(()=>pump().catch(()=>{due=now()+2000;}));
    }
    function startSocket(){
      if(socket&&now()-lastFrame>24000)stopSocket();
      if(socket||now()<retryAt||!token||!state||retired||!navigator.onLine)return;
      retryAt=now()+backoff;
      let s;
      try{s=new WebSocket(origin.replace('https:','wss:')+'/chat/ws');}catch{retryAt=now()+30000;return;}
      socket=s;lastFrame=now();
      const fail=()=>{
        if(socket!==s)return;
        stopSocket();
        retryAt=now()+backoff;backoff=Math.min(30000,backoff*2);
        wake();
      };
      const timer=setTimeout(()=>{if(socket===s&&!readySocket)fail();},7000);
      s.onopen=()=>{if(socket===s)s.send(JSON.stringify({role:'browser',key:token}));};
      s.onclose=s.onerror=fail;
      s.onmessage=event=>{
        if(socket!==s)return;
        lastFrame=now();
        let msg;
        try{msg=JSON.parse(event.data);}catch{return fail();}
        if(msg.ready){clearTimeout(timer);readySocket=true;backoff=1500;wake();return;}
        if(msg.pulse){s.send('{"op":"pong"}');return;}
        if(msg.greeting)receiveGreeting(msg.greeting);
        if(msg.matching)applyMode(msg.matching,now());
        if(msg.command){deliver(msg.command,now()).catch(()=>wake());return;}
        const entry=requests.get(msg.rid);
        if(!entry)return;
        requests.delete(msg.rid);
        if(msg.code===200)entry.resolve(msg.result);
        else entry.reject(new Error(msg.result?.error||String(msg.code)));
      };
    }
    function api(op,data){
      if(!readySocket||socket?.readyState!==1)return http(op,data);
      return new Promise((resolve,reject)=>{
        const rid=id();
        const timer=setTimeout(()=>{
          if(requests.delete(rid)){reject(new Error('timeout'));stopSocket();}
        },7500);
        requests.set(rid,{resolve:r=>{clearTimeout(timer);resolve(r);},reject:e=>{clearTimeout(timer);reject(e);}});
        socket.send(JSON.stringify({op,data,rid}));
      });
    }
    // Manual phone requests can arrive after the website has already opened
    // the leave prompt. Do not treat a generic "确定" as permission to exit.
    function leavePrompt(modal){
      if(!modal)return false;
      const text=modal.innerText.replace(/\s/g,'');
      return /确定要结束当前聊天吗|(?:是否|确定要|确认要)离开(?:当前|本次)?(?:聊天|对话)?[?？]/.test(text);
    }
    async function disconnect(cmd,deadline){
      if(state!=='paired'||sending||ending||!valid(cmd,deadline))return 'failed';
      const button=leave,area=activeBar,original=token;
      const limit=Math.min(deadline,now()+11500);
      let nextClick=0, nextConfirm=0, attempts=0, confirmations=0;
      ending=true;
      try{
        while(now()<limit){
          const current=bar();
          if(current&&!current.querySelector('.leave-btn')&&
             (current.classList.contains('chat-ended')||one('.partner-left-controls',current)||
              one('.rematch-btn',current)||one('.cancel-btn',current)))return 'shown';
          if(room!==cmd.room||leave!==button||!button.isConnected||area!==current||
              one('.leave-btn',area)!==button||!leader||captcha()||!route()||
              !selected(gender())||!navigator.onLine||!token||token!==original||retired)return 'failed';
          const modal=dialog();
          if(modal){
            if(!leavePrompt(modal)){
              // Wait through a partially rendered dialog; never confirm an unrelated one.
              await sleep(90);continue;
            }
            const ok=modal.querySelector('.uni-modal__btn_primary')||action(modal,'确认离开')||action(modal,'确定离开');
            if(confirmations<4&&now()>=nextConfirm&&enabled(ok)&&onscreen(ok)&&
               /^(确认离开|确定离开|离开)$/.test(ok.textContent.trim())){
              confirmations++;
              nextConfirm=now()+2000;
              nextClick=now()+2400;
              ok.click();
            }
          }else if(attempts<3&&now()>=nextClick&&enabled(button)&&button.textContent.trim()==='离开'){
            attempts++;
            nextClick=now()+2800;
            button.click();
          }
          await sleep(80);
        }
        return 'failed';
      }finally{ending=false;wake();}
    }
    async function deliver(cmd,start){
      const deadline=start+Math.min(18,cmd.remaining)*1000;
      const original=token;
      let status='failed';
      try{
        if(cmd.room===room)status=await (cmd.kind==='disconnect'?disconnect(cmd,deadline):reply(cmd,deadline));
      }finally{
        if(token&&original===token)await api('ack',{room:cmd.room,id:cmd.id,owner,status});
        wake();
      }
    }
    const dialog=()=>[...document.querySelectorAll('uni-modal,.uni-modal,[role="dialog"],.uni-popup__wrapper')].find(onscreen);
    function inspect() {
      if(!token||!route()||retired||!navigator.onLine||!leader)return '';
      if(captcha()||(!options.background&&document.hidden))return 'blocked';
      const area=bar();
      if(paused&&(!area||!one('.leave-btn',area)||phase!=='paired'||!selected(gender())))return 'paused';
      if(!area)return 'blocked';
      if(one('.partner-left-controls > uni-view',area)||area.classList.contains('chat-ended'))return 'ended';
      const button=one('.leave-btn',area), modal=dialog();
      // Queue cleanup is a normal transition, not a user-actionable block.
      if(!button&&modal&&leavePrompt(modal)&&(one('.cancel-btn',area)||action(area,'取消匹配')))return 'waiting';
      if(!ending&&modal&&!(state==='paired'&&activeBar===area&&leave===button&&leavePrompt(modal)))
        return paused?'paused':phase==='skipping'?'waiting':'blocked';
      if(phase==='paired' && button?.textContent.trim()==='离开' && selected(gender()) &&
        !area.querySelector('.rematch-btn') && one('textarea',area))return 'paired';
      if(phase==='idle' && one('.rematch-btn',area))return 'idle';
      return 'waiting';
    }
    function refreshState(){
      const next=inspect(), area=bar(), button=area&&one('.leave-btn',area);
      if(next!==state || (next==='paired' && (area!==activeBar || leave!==button))){
        resetRoom(); state=next;
        if(next==='paired'){activeBar=area;leave=button;}
      }
    }
    const valid=(cmd,deadline)=>!!token && room===cmd.room && now()<deadline &&
      inspect()===state && (state!=='paired'||(leader&&bar()===activeBar&&one('.leave-btn',activeBar)===leave));
    const nodes=()=>[...document.querySelectorAll('.messages-container :is(.partner-message-bubble,.self-message-bubble)')]
      .filter(n=>visible(n)&&!n.closest('.chat-sticker-message')&&!n.querySelector('img,video,audio,.chat-sticker-message'));
    const opened=new WeakSet();
    const plain=n=>(n?.innerText??n?.textContent??'').trim();
    function textOf(n){
      const folded=n.querySelector('.folded-message');
      if(!folded)return n.querySelector('.folded-message-placeholder,.folded-message-guidance')?'':plain(n);
      const title=folded.querySelector('.folded-message-title');
      const guidance=folded.querySelector('.folded-message-guidance');
      const content=plain(title);
      const warning=(content+plain(guidance)).replace(/\s/g,'');
      const hidden=/已暂时隐藏|已暂时折叠|内容已隐藏|点击查看原文/.test(content.replace(/\s/g,''));
      if(folded.querySelector('.folded-message-review-guidance')||folded.closest('.failed-message-reading')){
        return !hidden&&visible(title)?content:'';
      }
      const reveal=folded.querySelector('.folded-message-view-button');
      if(reveal&&(!enabled(reveal)||plain(reveal)!=='查看原文'))return '';
      // Only the site's specific reveal control. A warning or a failed click is never message text.
      if(!own(n)&&!opened.has(folded)&&folded.isConnected&&visible(folded)&&enabled(folded)&&
          folded.matches('.cursor-pointer')&&folded.querySelector('.folded-message-placeholder')&&
          !folded.querySelector('a,button,input,iframe,img,video,audio,.report-button')&&
          /内容可能引起不适|已暂时隐藏/.test(warning)&&
          /暂时隐藏|点击(?:查看|显示|展开)|已隐藏/.test(warning)&&
          state==='paired'&&token&&leader&&!ending&&bar()===activeBar&&
          one('.leave-btn',activeBar)===leave&&!dialog()){
        opened.add(folded);
        folded.click();
      }
      return '';
    }
    function own(n){return n.matches('.self-message-bubble');}
    // Acknowledging a send releases the command queue. Later website receipts
    // are independent updates to that same message, never new chat messages.
    const receiptStates=['','sent','delivered','read'];
    function observeReceipt(n,entry){
      if(entry.rank===3)return;
      const row=n.closest('.message-container');
      if(!row||one('.self-message-bubble',row)!==n)return;
      const status=one('.message-status',row);
      if(!status||status.closest('.message-container')!==row||n.contains(status))return;
      const label=plain(status.querySelector('uni-text')||status);
      const rank=label==='已读'?3:label==='已送达'?2:label==='已发送'?1:0;
      if(rank>entry.rank){
        entry.rank=rank;
        receiptQueue.set(entry.id,receiptStates[rank]);
      }
    }
    // The site replaces the optimistic row when it receives the server echo.
    // In this room, reconnect only an unambiguous replacement: same text,
    // same ordinal, and every other identical bubble still in its original slot.
    function isReplacement(entry,n,twins){
      if(!twins||twins.length!==entry.group.length)return false;
      for(let i=0;i<twins.length;i++){
        const other=twins[i];
        if(other===n){
          if(entry.group[i]!==entry)return false;
        }else if(observed.get(other)!==entry.group[i])return false;
      }
      return true;
    }
    function collect(){
      const counts=new Map(),bubbles=nodes(),groups=new Map();
      for(const n of bubbles){
        if(!own(n)||n.closest('[data-message-id]')?.dataset.messageId)continue;
        const body=plain(n).slice(0,4000);
        if(!groups.has(body))groups.set(body,[]);
        groups.get(body).push(n);
      }
      for(const n of bubbles){
        if(pending.length>=40)break;
        const text=textOf(n).slice(0,4000);
        if(!text)continue;
        const direction=own(n)?'web':'in',signature=direction+'|'+text;
        const occ=(counts.get(signature)||0)+1;counts.set(signature,occ);
        const stable=n.closest('[data-message-id]')?.dataset.messageId;
        const key=stable?'id:'+direction+':'+stable:signature+'|'+occ;
        let entry=observed.get(n);
        if(!entry||entry.signature!==signature||entry.stable!==stable){
          entry=ledger.get(key);
          if(entry&&entry.signature!==signature)continue;
          if(entry&&!stable&&(!own(n)||!isReplacement(entry,n,groups.get(text))))continue;
          if(!entry){
            const echo=direction==='web'&&sentEcho&&sentEcho.until>now()&&text===sentEcho.body&&
              !sentEcho.before.has(n);
            entry={id:echo?sentEcho.id:id(),signature,stable,rank:0};
            if(!stable&&direction==='web'){
              entry.group=ledger.get(signature+'|1')?.group||[];
              entry.group.push(entry);
            }
            ledger.set(key,entry);
            if(echo)sentEcho=null;
            else pending.push({id:entry.id,direction,kind:'text',body:text});
          }
          observed.set(n,entry);
        }
        if(direction==='web')observeReceipt(n,entry);
      }
    }
    // Resolve in the same event loop turn when the site is ready. Background
    // tabs can throttle timers, so observe the actual button and message DOM.
    function waitForChange(scope,ready,limit){
      if(ready()||limit<=0)return Promise.resolve();
      return new Promise(resolve=>{
        const observer=new MutationObserver(()=>{if(ready())finish();});
        function finish(){observer.disconnect();clearTimeout(timer);resolve();}
        const timer=setTimeout(finish,limit);
        observer.observe(scope,{childList:true,subtree:true,characterData:true,
          attributes:true,attributeFilter:['disabled','aria-disabled','class','style']});
      });
    }
    async function reply(cmd,deadline){
      if(cmd.kind!=='text'||typeof cmd.body!=='string'||!cmd.body.trim()||
         state!=='paired'||sending||dialog()||!valid(cmd,deadline))return 'failed';
      const area=activeBar,field=one('textarea',area);
      if(!field||field.disabled||field.value||(field.maxLength>0&&cmd.body.length>field.maxLength))return 'failed';
      const fill=value=>{field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}));};
      sending=true;
      try{
        fill(cmd.body);
        await Promise.resolve(); // allow the framework's queued input update
        await waitForChange(area,()=>room!==cmd.room||!field.isConnected||field.value!==cmd.body||
          enabled(one('.send-btn',area)),Math.min(700,deadline-now()));
        const sendButton=one('.send-btn',area);
        if(dialog()||!valid(cmd,deadline)||!field.isConnected||field.disabled||field.value!==cmd.body||!enabled(sendButton)){
          if(room===cmd.room&&area===activeBar&&field.isConnected&&field.value===cmd.body)fill('');
          return 'failed';
        }
        const receipt=trackSend(area,cmd.body,()=>!ending&&!dialog()&&valid(cmd,deadline),deadline);
        sentEcho={id:cmd.id,body:cmd.body.trim(),before:new WeakSet(nodes()),until:now()+11000};
        sendButton.click();
        // Release the composer while waiting for the website's receipt. Incoming
        // messages must keep flowing even when an outgoing message times out.
        return receipt;
      }finally{sending=false;}
    }
    let pendingMatch=null;
    reportMatch=()=>{
      if(!token||!leader||!route()||!selected(gender()))return;
      const button=one('.leave-btn',bar());
      if(!button)return;
      pendingMatch={button,notice:{id:id(),fields:matchFields()}};
      wake();
    };
    async function pump(){
      if(!token||busy)return;
      if(!route()){if(socket)stopSocket();return;}
      refreshState();
      if(!state){if(socket)stopSocket();return;}
      startSocket();
      if(now()<due||ending||sending)return;
      busy=true;queued=false;
      const gen=epoch;
      try{
        if(state==='paired')collect();
        const batch=pending.slice(0,12);
        // Include a web receipt only after (or together with) its first event.
        const later=new Set(pending.slice(batch.length).map(e=>e.id));
        const receipts=[];
        for(const [id,state] of receiptQueue){
          if(!later.has(id))receipts.push({id,state});
          if(receipts.length===80)break;
        }
        if(pendingMatch&&(!pendingMatch.button.isConnected||state==='ended'||state==='waiting'))pendingMatch=null;
        const notice=state==='paired'&&pendingMatch?.button===leave?pendingMatch.notice:undefined;
        const start=now(),res=await api('sync',{owner,room,state,canEnd:true,matchingPaused:paused,events:batch,receipts,match:notice,
          greetingRevision,greetingEdit:greetingEdit||(greetingRevision===0?greetingValue():undefined)});
        if(token&&res.greeting)receiveGreeting(res.greeting);
        if(token&&res.matching)applyMode(res.matching,start);
        if(gen!==epoch)return;
        if(notice&&pendingMatch?.notice===notice)pendingMatch=null;
        pending.splice(0,batch.length);
        for(const r of receipts)if(receiptQueue.get(r.id)===r.state)receiptQueue.delete(r.id);
        hint((readySocket?'实时连接':'HTTP 转发')+' · '+(state==='paired'?(paused?'聊天中 · 匹配已暂停':'聊天中'):state==='paused'?'已暂停':state==='blocked'?'等待网页恢复':'等待匹配'));
        due=now()+(pending.length||receiptQueue.size?0:readySocket?6000:state==='paired'?900:2600);
        // The server keeps the command claimed until ack. Do not hold the
        // HTTP sync loop open for the full website retry window.
        if(res.command)deliver(res.command,start).catch(wake);
      }catch(err){
        if(err.message==='rotate')resetRoom();
        else hint(err.message==='another_browser'?'另一网页正在转发':err.message==='401'?'配对码错误':'手机服务连接中断，等待重试');
        due=now()+3500;
      }finally{busy=false;if(queued){queued=false;wake();}}
    }
    new MutationObserver(changes=>{
      if(!token||!route())return;
      if(leave&&changes.some(c=>[...c.removedNodes].some(n=>n===leave||n.contains?.(leave)))){
        resetRoom();
      }
      const before=room;
      refreshState();
      if(room!==before)wake();
      if(state==='paired'&&changes.some(c=>c.target.parentElement?.closest('.messages-container')||c.target.closest?.('.messages-container')))wake();
    }).observe(document.body,{subtree:true,childList:true,characterData:true});
    addEventListener('pagehide',()=>{retired=true;stopSocket();resetRoom();});
    addEventListener('pageshow',()=>{retired=false;});
    addEventListener('hashchange',resetRoom);
    addEventListener('offline',()=>{stopSocket();resetRoom();});
    setInterval(()=>pump().catch(()=>{due=now()+3000;hint('转发暂不可用，匹配继续运行');}),280);
  }
  tick();
  // A short-lived match can end between throttled background timer callbacks.
  const observer=new MutationObserver(changes=>{
    if (!leader || (!options.background && document.hidden)) return;
    const region='.chat-status-container,.chat-bottom-bar,uni-modal,.uni-modal,[role="dialog"]';
    const relevant=changes.some(change=>{
      const el=change.target.nodeType===1 ? change.target : change.target.parentElement;
      if (el?.closest(region)) return true;
      return [...change.addedNodes,...change.removedNodes].some(n=>n.nodeType===1 && (n.matches(region) || n.querySelector(region)));
    });
    if (relevant) tick();
  });
  observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class','disabled','aria-disabled','hidden','style']});
  document.addEventListener('visibilitychange',()=>{
    if (!document.hidden) syncStats();
    tick();
  });
  addEventListener('online',tick);
  document.addEventListener('resume',tick);
  addEventListener('pageshow',()=>{ syncStats(); tick(); });
  // Poll more often only while timing a transition or waiting for confirmation.
  let lastScan=0;
  setInterval(()=>{
    const now=Date.now();
    const fast=leader && !paused && !blocked &&
      (phase==='skipping' || phase==='starting' || phase==='exiting' ||
       (candidate && (!selected(candidate) || !sent)));
    if (now-lastScan < (fast ? 45 : 240)) return;
    lastScan=now;
    tick();
  },50);
  // Matching must remain functional if any optional relay API fails at startup.
  try{installRelay();}catch{ $('#relay-info').textContent='转发初始化失败，匹配继续运行'; }
})();
