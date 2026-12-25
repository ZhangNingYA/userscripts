// ==UserScript==
// @name         叔叔不约 · 自动跳过男生
// @name:en      Shushubuyue Chat Assistant
// @namespace    https://scripts.fulafu.com/
// @version      1.4.1
// @lastUpdated  2026-12-26 01:08
// @description  跳过男生并重新匹配，新匹配到女生时自动发送一次「你好呀」。支持立即重匹配、可选匹配推送、精简界面、快捷回复与本地统计。
// @description:en Skip male matches, rematch and greet new female matches once with “你好呀”. Includes optional match notifications, four speeds including instant rematching, a compact chat layout, saved replies and local statistics.
// @author       ZhangNingYA
// @homepageURL  https://scripts.fulafu.com/scripts/shushubuyue-skip/
// @updateURL    https://scripts.fulafu.com/scripts/shushubuyue-skip/shushubuyue-skip.user.js
// @downloadURL  https://scripts.fulafu.com/scripts/shushubuyue-skip/shushubuyue-skip.user.js
// @match        https://*.shushubuyue.com/*
// @match        https://*.shushubuyue.net/*
// @run-at       document-idle
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @connect      fulafu.com
// ==/UserScript==

(() => {
  'use strict';
  const key = 'ssby-assistant-v1';
  const read = (name, fallback) => {
    try { return JSON.parse(localStorage.getItem(name)) ?? fallback; } catch { return fallback; }
  };
  const save = (name, data) => {
    try { localStorage.setItem(name, JSON.stringify(data)); } catch { /* Session only */ }
  };
  const options = Object.assign({
    clean: true, background: true, greet: true, reconnect: true, verify: true,
    speed: 3, limit: 30, minutes: 60, phrases: '平时喜欢做什么？\n最近有什么好看的电影吗？'
  }, read(key, {}));
  const day = () => new Date().toLocaleDateString('sv-SE');
  const host = document.createElement('div');
  host.id = 'ssby-tools';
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
    html.ssby-clean .ssby-promo {display:none!important}
    html.ssby-clean .chat-bottom-bar .send-btn {background:#126858!important}
    html.ssby-clean .chat-bottom-bar textarea {font-size:16px!important;line-height:1.5}
    html.ssby-private body>:not(#ssby-tools){visibility:hidden!important}
    html.ssby-private body {background:#f1f5f4!important}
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
      input[type=checkbox]{width:20px;margin:0;accent-color:#116755}input[type=number]{width:75px}
      .row button{flex:1}
      #speed{gap:4px;padding:4px;border-radius:16px;background:var(--soft)}
      #speed button{padding-inline:1px;font-size:13px;white-space:nowrap}
      #speed button[aria-pressed=true]{background:var(--accent);color:var(--bg);font-weight:600}
      #timing{font-size:12px;text-align:center}small,#status{display:block;color:var(--muted);font-size:13px;margin:6px 0 12px}
      #stats{background:var(--soft);padding:12px;border-radius:14px;margin:12px 0;white-space:pre-line}
      details{border-top:1px solid var(--soft);margin-top:10px}
      summary{font-weight:600;line-height:44px;color:var(--accent)}
      textarea{resize:vertical;width:100%}#replies{display:grid;gap:6px}
      #veil{position:fixed;inset:0;background:#f1f5f4;display:grid;place-items:center}
    </style>
    <button id="pill" title="点击打开，拖动调整位置"></button>
    <section id="panel" hidden>
      <header><b>聊天助手</b><button id="close">收起</button></header>
      <div id="status"></div><small id="last" hidden></small>
      <div class="row"><button id="pause"></button><button id="hide">隐藏 · Alt+H</button></div>
      <div id="stats"></div>
      <div class="row" id="speed" role="group" aria-label="匹配速度">
        <button>标准</button><button>快速</button><button>极速</button><button>秒重匹配</button>
      </div>
      <small id="timing"></small>
      <details open><summary>快捷回复 · 点击立即发送</summary><div id="replies"></div></details>
      <details><summary>匹配通知</summary>
        <button id="notify">设置通知地址</button>
        <small>仅新匹配女生时推送一次，不发送聊天内容。留空关闭。</small>
        <div id="delivery" role="status"></div>
      </details>
      <details><summary>匹配与外观</summary>
        ${Object.entries({clean:'精简聊天界面',greet:'新匹配女生时发送「你好呀」',reconnect:'对方离开后重新匹配',background:'后台继续匹配',verify:'验证时更改标签页标题'}).map(([k,v])=>'<label>'+v+'<input type="checkbox" data-opt="'+k+'"></label>').join('')}
        <small>请关闭网站自带的自动首句，避免抢发。后台速度受浏览器限制。</small>
        <label>每轮匹配上限<input type="number" min="1" max="500" data-opt="limit"></label>
        <label>每轮分钟上限<input type="number" min="1" max="720" data-opt="minutes"></label>
        <small>达到任一上限后暂停，恢复时重新计数。</small>
        <textarea aria-label="快捷回复，每行一句" rows="4" maxlength="1200"></textarea>
        <button id="save">保存回复 · 每行一句</button>
      </details>
      <details><summary>时段分析</summary><div id="hours"></div>
        <small>最近 30 天，按本地时间每两小时统计。仅保存计数、等待时长、设置和自定义回复，不保存聊天记录。</small>
        <button id="clear">清空本地统计</button></details>
    </section>
    <div id="veil" hidden><button>恢复显示 · Alt+H</button></div>`;
  document.body.append(host);
  const pill = $('#pill'), panel = $('#panel');
  let paused = read('ssby-skip-paused', 0) === 1;
  let leader = false, release, requesting = false, masked = false;
  let started = Date.now(), total = 0, status = '', previousTitle;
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
    const label = masked ? '' : paused ? '已暂停' : text.startsWith('请完成') ? '待验证' : !leader ? '待机' : '助手 · '+total;
    if (pill.textContent !== label) pill.textContent = label;
    $('#pause').textContent = paused ? '恢复匹配' : '暂停匹配';
  }
  function openPanel(open) {
    panel.hidden = !open;
    pill.hidden = open;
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
    {skip:200, next:0}
  ];
  if (!Number.isInteger(options.speed) || !speeds[options.speed]) options.speed=3;
  function renderSpeed() {
    const speed=speeds[options.speed];
    [...$('#speed').children].forEach((button,i)=>{
      button.setAttribute('aria-pressed',String(i===options.speed));
    });
    $('#timing').textContent='跳过前等待 '+speed.skip+' ms · 重匹配前等待 '+speed.next+' ms';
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
  for (const input of root.querySelectorAll('[data-opt]')) {
    const k = input.dataset.opt;
    const check = input.type === 'checkbox';
    input[check?'checked':'value'] = options[k];
    input.onchange = () => {
      options[k] = check ? input.checked : Math.min(+input.max, Math.max(1,Math.floor(+input.value)));
      if (!check) input.value = options[k];
      save(key,options);
      tick();
    };
  }
  $('textarea').value = options.phrases;
  function replies() {
    $('#replies').replaceChildren();
    for (const phrase of options.phrases.split('\n').map(x=>x.trim()).filter(Boolean)) {
      const b = document.createElement('button');
      b.textContent = phrase;
      b.onclick = () => send(phrase,false);
      $('#replies').append(b);
    }
  }
  $('#save').onclick = () => { options.phrases=$('textarea').value; save(key,options); replies(); };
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
    $('#delivery').textContent=url?'下次新匹配女生时通知':'通知已关闭';
  };
  let notified=false;
  function notifyMatch() {
    if (notified || !fresh) return;
    notified=true;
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
  function partnerField() {
    const labels = [...document.querySelectorAll('.chat-status-container .status-dot')]
      .map(dot=>dot.nextElementSibling)
      .filter(el=>visible(el) && /^对方信息[:：]$/.test(el.textContent.trim()));
    const label = labels.length===1 && labels[0];
    const info = label?.nextElementSibling;
    return visible(info) ? info : null;
  }
  function gender() {
    const info=partnerField();
    if (!info) return '';
    const match = info.textContent.trim().match(/^([男女])生(?:\s|$|\d)/);
    return match ? (match[1]==='男'?'m':'f') : '';
  }
  // A rematch can render its controls before replacing the previous partner label.
  let oldField=null, oldText='', sawFemale=false;
  function rememberPartner() {
    oldField=partnerField();
    oldText=oldField?.textContent.trim() || '';
  }
  function previousLabel() {
    if (!oldField) return false;
    if (oldField===partnerField() && oldText && oldField.textContent.trim()===oldText) return true;
    oldField=null;
    return false;
  }
  function lastAction(reason) {
    $('#last').hidden=false;
    $('#last').textContent=new Date().toLocaleTimeString()+' · '+reason;
  }
  let phase='idle', since=0, waitStart=0, fresh=false, handled=false, sent=false;
  let sending=false, blocked=false, confirmUntil=0, candidate='', stableAt=0;
  function change(next) {
    phase=next;
    since=Date.now();
    candidate='';
  }
  function reset() {
    change('idle');
    fresh=handled=sent=false;
    waitStart=confirmUntil=0;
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
      if (!lock || paused || masked || !route()) return;
      stats=read(key+'-stats',stats);
      leader=true;
      await new Promise(resolve=>{ release=resolve; });
    }).catch(()=>show('无法取得标签页控制权')).finally(()=>{ requesting=false; });
  }
  function pause(value,reason) {
    paused=value;
    save('ssby-skip-paused',value?1:0);
    relinquish();
    if (!value) { started=Date.now(); total=0; }
    show(reason);
  }
  $('#pause').onclick=()=>pause(!paused,paused?'准备匹配':'已手动暂停');
  function veil() {
    masked=!masked;
    document.documentElement.classList.toggle('ssby-private',masked);
    $('#veil').hidden=!masked;
    openPanel(false);
    tick();
  }
  $('#hide').onclick=$('#veil button').onclick=veil;
  addEventListener('keydown',e=>{
    if (e.altKey && e.code==='KeyH' && !e.repeat && (route() || masked)) {
      e.preventDefault(); veil();
    }
    if (e.key==='Escape' && !panel.hidden) openPanel(false);
  });
  addEventListener('pagehide',relinquish);
  document.addEventListener('click',e=>{
    if (!leader || !e.isTrusted || !e.target.closest?.('.chat-bottom-bar')) return;
    const t=e.target.closest('.leave-btn,.cancel-btn')?.textContent.trim() || e.target.textContent.trim();
    if (t==='取消匹配' || t==='离开' || t==='离开聊天') pause(true,'手动离开，已暂停');
    else if (/^(重新|开始)匹配$/.test(t)) { rememberPartner(); waiting(); }
  },true);
  const hasMessages = () => !!document.querySelector('.messages-container :is(.self-message-bubble,.partner-message-bubble,.chat-sticker-message)');
  async function send(text,auto) {
    const area=bar();
    const field=area && one('textarea',area);
    if (!field || field.disabled || field.value || sending || masked || captcha() ||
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
      if (!button || !route() || masked || captcha() || bar()!==area ||
          (auto && (!options.greet || paused || !leader || phase!=='paired' || gender()!=='f' || hasMessages()))) {
        fill('');
        return;
      }
      button.click();
      openPanel(false);
    } finally { sending=false; }
  }
  function checkLimit() {
    if (total<options.limit && Date.now()-started<options.minutes*60000) return false;
    pause(true,'已达到本轮上限，点击恢复开启新一轮');
    return true;
  }
  function ready(id,delay) {
    if (id!==candidate) { candidate=id; stableAt=Date.now(); }
    return Date.now()-stableAt>=delay;
  }
  const enabled=el=>el && !el.matches(':disabled,[disabled],[aria-disabled="true"],.disabled') &&
    getComputedStyle(el).pointerEvents!=='none';
  function tick() {
    const active=route();
    host.hidden=!active && !masked;
    document.documentElement.classList.toggle('ssby-clean',active && !!options.clean);
    if (active && options.clean) {
      for (const link of document.querySelectorAll('a[href*="knot.chat"]')) link.classList.add('ssby-promo');
    }
    blocked=active && !masked && captcha();
    if (blocked && options.verify) {
      if (previousTitle===undefined) previousTitle=document.title;
      if (document.title!=='请完成验证') document.title='请完成验证';
    } else if (previousTitle!==undefined) {
      if (document.title==='请完成验证') document.title=previousTitle;
      previousTitle=undefined;
    }
    if (!active || paused) {
      if (leader) relinquish();
      if (paused) show(status || '已暂停');
      return;
    }
    if (masked || blocked || (!options.background && document.hidden)) {
      candidate='';
      if (!blocked && (phase==='waiting' || phase==='starting')) { fresh=false; change('idle'); }
      show(blocked?'请完成验证，自动操作已暂停':'暂时停止操作');
      return;
    }
    if (!leader) { claim(); show('等待取得当前网站的标签页控制权'); return; }
    const area=bar();
    const now=Date.now();
    if (phase==='waiting' && now-started>=options.minutes*60000) {
      pause(true,'已达到时长上限，自动操作已暂停');
      return;
    }
    if (phase==='starting' || phase==='waiting') previousLabel();
    const modal=one('uni-modal') || one('.uni-modal') || one('[role="dialog"]');
    if (modal) {
      if (phase==='skipping' && now<confirmUntil && modal.innerText.includes('确定要结束当前聊天吗') && gender()==='m' && !sawFemale && !previousLabel()) {
        const ok=modal.querySelector('.uni-modal__btn_primary') || action(modal,'确认离开');
        if (enabled(ok) && ok.textContent.trim()==='确认离开') { confirmUntil=0; lastAction('脚本确认离开 · 男生'); ok.click(); }
      }
      return;
    }
    if (!area) { candidate=''; show('等待聊天页面'); return; }
    const left=one('.partner-left-controls > uni-view',area) || action(area,'离开聊天');
    const next=one('.rematch-btn',area) || action(area,'重新匹配') || action(area,'开始匹配')?.closest('uni-view,button');
    if ((left || next) && !one('.leave-btn',area)) {
      if (phase==='starting' || (phase==='exiting' && left)) {
        if (now-since>15000) pause(true,'操作未生效，请检查页面后恢复');
        return;
      }
      if (phase!=='skipping' && phase!=='exiting' && !options.reconnect &&
          (left || phase==='paired' || area.classList.contains('chat-ended'))) {
        pause(true,'会话已结束'); return;
      }
      if (checkLimit()) return;
      show(left?'对方已离开，准备退出':'准备匹配');
      if (!enabled(left || next) || !ready(left?'exit':'start',speeds[options.speed].next)) return;
      if (left) { lastAction('对方已离开 · 自动重匹配'); change('exiting'); left.click(); }
      else { rememberPartner(); reset(); change('starting'); waitStart=now; next.click(); }
      return;
    }
    if (action(area,'取消匹配') || area.innerText.includes('正在寻找聊天对象')) {
      if (phase!=='waiting') waiting();
      show('正在匹配');
      return;
    }
    const leave=one('.leave-btn',area);
    if (!leave || leave.textContent.trim()!=='离开') { candidate=''; return; }
    if (phase==='skipping') {
      if (now-since>12000) pause(true,'未能离开，请检查后恢复');
      return;
    }
    if (phase!=='paired') {
      fresh=phase==='starting' || (phase==='waiting' && fresh);
      change('paired');
      handled=sent=notified=sawFemale=false;
    }
    if (previousLabel()) { candidate=''; show('等待本次对方信息刷新'); return; }
    const sex=gender();
    if (!sex) { candidate=''; show('等待对方信息'); return; }
    if (sex==='f') sawFemale=true;
    if (sex==='m' && sawFemale) { show('对方信息发生变化，保留聊天'); return; }
    const stable=ready(sex,sex==='m' ? speeds[options.speed].skip : 800);
    if (sex==='m' && !stable) { show('核对本次对方信息'); return; }
    if (!handled) {
      handled=true;
      record(sex,waitStart ? stableAt-waitStart : null);
    }
    if (!stable) return;
    if (sex==='m') {
      if (!enabled(leave) || gender()!=='m') return;
      show('准备跳过男生');
      change('skipping');
      confirmUntil=now+6000;
      leave.click();
      return;
    }
    notifyMatch();
    show('聊天由你接手');
    if (!fresh || sent || !options.greet || hasMessages() || area.querySelector('textarea')?.value) {
      sent=true;
      return;
    }
    if (now-stableAt>=1600) {
      sent=true;
      if (now-since<15000) send('你好呀',true);
    }
  }
  tick();
  // A short-lived match can end between throttled background timer callbacks.
  const observer=new MutationObserver(changes=>{
    if (!leader || paused || masked || (!options.background && document.hidden)) return;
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
  addEventListener('pageshow',()=>{ syncStats(); tick(); });
  // Poll more often only while timing a transition or waiting for confirmation.
  let lastScan=0;
  setInterval(()=>{
    const now=Date.now();
    const fast=leader && !paused && !masked && !blocked &&
      (phase==='skipping' || phase==='starting' || phase==='exiting' ||
       (candidate && (candidate!=='f' || !sent)));
    if (now-lastScan < (fast ? 45 : 240)) return;
    lastScan=now;
    tick();
  },50);
})();
