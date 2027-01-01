// ==UserScript==
// @name         Young 动漫别名助手
// @namespace    local.young.alias
// @description  统一查询剧和集，支持新剧检查、动漫别名、Anikai 资源替换、剧集入库与快捷工具
// @name:en      Young Anime Alias Assistant
// @version      6.0.2
// @lastUpdated  2027-01-01 18:20
// @description:en Search series and episodes, manage aliases, replace Anikai sources and register episodes in Young.
// @author       ZhangNingYA
// @homepageURL  https://scripts.fulafu.com/scripts/young-alias/
// @updateURL    https://scripts.fulafu.com/scripts/young-alias/young-alias.user.js
// @downloadURL  https://scripts.fulafu.com/scripts/young-alias/young-alias.user.js
// @match        http://44.248.35.255:7158/*
// @match        https://*.animefunny.com/*
// @match        https://*.animefunny.world/*
// @match        https://*.reanime.cz/*
// @match        https://*.reanime.to/*
// @match        https://nyaa.si/*
// @match        https://*.feishu.cn/*
// @noframes
// @grant        GM_openInTab
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @run-at       document-idle
// ==/UserScript==

(() => {
  'use strict';
  if (document.getElementById('young-alias-tool')) return;

  const backend = 'http://44.248.35.255:7158';
  const prefix = 'young.lookup.';
  function directSeries(raw) {
    if (raw.includes('_')) return raw.split('_')[0];
    return /^3\d{6}$/.test(raw) ? raw : '';
  }

  if (window.top !== window.self) return;
  if (location.origin !== backend) {
    if (location.protocol !== 'https:' ||
        !['animefunny.com','animefunny.world','reanime.cz','reanime.to','nyaa.si','feishu.cn']
          .some(domain => location.hostname === domain || location.hostname.endsWith('.' + domain))) return;
    const box = document.createElement('div');
    box.id = 'young-alias-tool';
    const panel = box.attachShadow({ mode:'closed' });
    panel.innerHTML = `
      <style>
        :host { all:initial; position:fixed; bottom:18px; right:18px; z-index:2147483647;
          font:16px/1.5 -apple-system,"PingFang SC",sans-serif; color:#21211e; }
        * { box-sizing:border-box; }
        [hidden] { display:none!important; }
        button,input { font:inherit; border:0; margin:0; }
        button { cursor:pointer; background:#272722; color:#faf9f4; border-radius:8px; padding:0 16px; height:42px; }
        button:hover { background:#42423d; }
        #open { width:44px;height:44px;padding:0;display:grid;place-items:center;border-radius:50%;box-shadow:0 3px 12px #0003; }
        section { background:#f5f4ef; padding:18px 21px 22px; border-radius:15px; width:min(370px,calc(100vw - 36px)); box-shadow:0 8px 40px #0003; }
        header,div { display:flex; align-items:center; gap:12px; }
        header { justify-content:space-between; font-weight:650; font-size:18px; margin-bottom:14px; }
        #close { background:none; color:#45453e; font-size:24px; width:32px; height:32px; padding:0; }
        input { min-width:0; flex:1; height:42px; background:transparent; border-bottom:1px solid #918f87; color:#20201e; outline:none; font-size:17px; }
        input:focus { border-bottom:2px solid #222; }
        small { display:block; margin-top:12px; color:#57574f; }
      </style>
      <button id="open" aria-label="打开快捷跳转">
        <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
          <path d="M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14"/>
        </svg>
      </button>
      <section hidden>
        <header>快捷跳转<button id="close" aria-label="收起">×</button></header>
        <div><input inputmode="text" aria-label="集 ID、剧 ID 或 剧ID_集ID" placeholder="ID 或 剧ID_集ID" autocomplete="off">
          <button id="go">打开后台 ↗</button></div>
        <small role="status">在新标签页查询并打开剧集详情</small>
      </section>`;
    document.body.append(box);
    const get = selector => panel.querySelector(selector);
    const input = get('input');
    const toggle = open => {
      get('section').hidden = !open;
      get('#open').hidden = open;
      if (open) { input.focus(); input.select(); }
    };
    const looksLikeId = text => /^(?:3\d{6}(?:_[1-9]\d{0,5})?|[1-9]\d{3,5})$/.test(text);
    const isSheet = /(^|\.)feishu\.cn$/.test(location.hostname);
    let sequence = 0;
    function fillCopy(text) {
      const value = text.replace(/[\u200b-\u200f\u2060\ufeff]/g, '').trim();
      if (!looksLikeId(value)) return;
      input.value = value;
      get('small').textContent = '已填入复制的 ID，按回车打开后台';
      if (get('section').hidden) get('#open').style.outline = '3px solid #80ae91';
    }

    function captureCopy(event) {
      if (!event.isTrusted || event.target === box) return;
      const shortcut = event.type === 'keydown';
      if (shortcut && (!(event.metaKey || event.ctrlKey) || event.altKey ||
          event.shiftKey || event.repeat || event.code !== 'KeyC')) return;
      const current = ++sequence;
      const field = document.activeElement;
      const editing = field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement;
      if (editing && (field.autocomplete === 'one-time-code' ||
          (field instanceof HTMLInputElement && !['text','search','tel'].includes(field.type)))) return;
      const selection = editing ? field.value.slice(field.selectionStart, field.selectionEnd)
        : window.getSelection()?.toString() || '';
      if (selection.trim()) {
        fillCopy(selection);
        return;
      }
      // 飞书画布没有普通选区。仅在用户执行复制且站点已获授权时读取一次。
      if (!isSheet || !navigator.clipboard?.readText) return;
      setTimeout(async () => {
        if (sequence !== current || !document.hasFocus()) return;
        try {
          const permission = await navigator.permissions.query({ name: 'clipboard-read' });
          if (permission.state !== 'granted' || sequence !== current) return;
          const text = await navigator.clipboard.readText();
          if (sequence === current && document.hasFocus()) fillCopy(text);
        } catch {
          // 不弹出权限请求，仍可手动粘贴。
        }
      }, 220);
    }
    window.addEventListener('keydown', captureCopy, true);
    window.addEventListener('copy', captureCopy, true);
    input.addEventListener('input', () => { sequence++; });
    get('#open').onclick = () => {
      get('#open').style.outline = '';
      toggle(true);
    };
    get('#close').onclick = () => toggle(false);
    function go(event) {
      if (!event.isTrusted || event.repeat) return;
      const id = input.value.trim();
      if (!/^[1-9]\d{0,15}(?:_.*)?$/.test(id)) {
        get('small').textContent = '请输入 ID 或 剧ID_集ID';
        return;
      }
      const token = crypto.randomUUID();
      const key = prefix + token;
      try {
        GM_setValue(key, { id, expires: Date.now() + 120000 });
        const uid = directSeries(id);
        const path = uid ? '/anime_detail_sseps/?id=' + uid : '/z_list_manage/';
        GM_openInTab(backend + path + '#young-lookup=' + token, {active:true, insert:true, setParent:false});
        setTimeout(() => GM_deleteValue(key), 121000);
        get('small').textContent = '已打开后台，按回车可再次查询';
        input.select();
      } catch {
        GM_deleteValue(key);
        get('small').textContent = '打开失败，请检查油猴权限';
      }
    }
    get('#go').onclick = go;
    input.onkeydown = event => {
      event.stopPropagation();
      if (event.key === 'Escape') toggle(false);
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        go(event);
      }
    };
    return;
  }

  const host = document.createElement('div');
  host.id = 'young-alias-tool';
  const ui = host.attachShadow({ mode: 'open' });
  const book = `
    <svg width="23" height="23" viewBox="0 0 24 24" fill="none"
         stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
      <path d="M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14"/>
    </svg>`;

  const removeIcon = `
    <button type="button" class="remove" title="从列表删除这一行" aria-label="从列表删除这一行">
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor"
           stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M3 6h18M9 6V3h6v3M5 6l1 13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-13M10 10v7m4-7v7"/>
      </svg>
    </button>`;

  ui.innerHTML = `
    <style>
      :host {
        all: initial;
        position: fixed;
        inset: auto 18px 18px auto;
        z-index: 2147483647;
        color: #20201e;
        font: 16px/1.55 -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
        font-variant-numeric: tabular-nums;
        color-scheme: light;
      }
      :host([open]) {
        inset: 0 0 auto auto;
        width: min(100vw, clamp(480px, 44vw, 1200px));
        height: 100vh;
        height: 100dvh;
        background: #f5f4ef;
        box-shadow: -1px 0 #0002, -10px 0 32px #18181014;
        container-type: inline-size;
      }
      *, *::before, *::after { box-sizing: border-box; min-width: 0; }
      :host([open]) #launch, :host(:not([open])) aside, [hidden] { display: none; }
      button, input, textarea {
        font: inherit;
        color: inherit;
        margin: 0;
        background: transparent;
        border: 0;
        border-radius: 0;
      }
      button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        cursor: pointer;
        height: 40px;
        padding: 0 12px;
        font-weight: 550;
        white-space: nowrap;
        border-radius: 6px;
      }
      button:enabled:hover { background: #0000000c; }
      button:disabled { color: #79786f; cursor: default; }
      button:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
      #launch, #import, .save:enabled {
        background: #262623;
        color: #faf9f4;
      }
      #launch:hover, #import:hover, .save:enabled:hover { background: #454540; }
      #launch {
        width: 44px;
        height: 44px;
        border-radius: 50%;
        box-shadow: 0 3px 12px #0003;
      }
      aside {
        --pad: clamp(15px, 3.5cqw, 30px);
        display: flex;
        flex-direction: column;
        height: 100%;
        overflow: auto;
        overscroll-behavior: contain;
        padding: 0 var(--pad);
      }
      header, .tools, .actions, .meta, .detail {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      header { min-height: 72px; gap: 14px; }
      #fold { width: 36px; flex: none; padding: 0; }
      .fields {
        display: grid;
        align-items: center;
        grid-template-columns: max-content minmax(0, 1fr) auto;
        gap: 13px 18px;
      }
      label, .tools strong { font-weight: 650; }
      input, textarea {
        height: 41px;
        width: 100%;
        padding: 6px 4px;
        border-bottom: 1px solid #a7a69f;
        line-height: 25px;
        outline: none;
      }
      input:focus, textarea:focus { border-color: #222; box-shadow: 0 1px #222; }
      input::placeholder, textarea::placeholder { color: #696860; }
      #common { grid-column: 2 / -1; font-size: 17px; }
      #ids { resize: none; white-space: pre; overflow: auto; scrollbar-width: thin; }
      #import { padding-inline: 15px; }
      .tools { margin: 18px 0 0; padding-bottom: 8px; border-bottom: 1px solid #8d8c84; }
      .tools strong { margin-right: auto; }
      #count { margin-left: 6px; font-weight: 500; color: #595951; }
      #clear { color: #51514c; padding-right: 3px; }
      #rows, #entries, .columns {
        flex: 1 0 100px;
        overflow-y: auto;
        overflow-x: hidden;
        scrollbar-width: thin;
        scrollbar-color: #bbb9b0 transparent;
        margin-right: calc(-1 * var(--pad));
        padding-right: var(--pad);
        padding-bottom: 16px;
      }
      .remove {
        width: 36px;
        height: 36px;
        padding: 0;
        color: #67675f;
        flex-shrink: 0;
      }
      .remove:enabled:hover, .remove:focus-visible { color: #9b372b; background: #9822110c; }
      .remove:disabled { opacity: .4; }
      article { padding: 14px 0; }
      article + article { border-top: 1px solid #ddddd5; }
      .actions { gap: 10px; }
      .id {
        width: clamp(106px, 20cqw, 144px);
        height: 40px;
        font-weight: 600;
        font-size: 17px;
        padding-left: 1px;
      }
      .id:not(:placeholder-shown):not(:hover):not(:focus) { border-color: transparent; }
      .state:empty { display: none; }
      .append { margin-left: auto; }
      .state { margin: 0; color: #4c4c44; font-size: 14px; overflow-wrap: anywhere; }
      .state[data-error] { color: #9e251b; }
      .save { width: 76px; }
      .result { line-height: 1.55; padding-bottom: 2px; }
      .detail { align-items: baseline; flex-wrap: wrap; gap: 5px 18px; margin-top: 10px; }
      .title { font-size: 17px; font-weight: 650; overflow-wrap: anywhere; }
      .meta { color: #4a4a43; font-size: 15px; flex-wrap: wrap; gap: 0 14px; }
      .aliases { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 12px; margin-top: 6px; color: #494941; }
      .aliases span { color: #292925; overflow-wrap: anywhere; white-space: pre-wrap; }
      .aliases b { display: inline-block; max-width: 100%; font-weight: 800; text-decoration: underline; text-underline-offset: 3px; }
      @container (min-width: 1060px) {
        .fields {
          grid-template-columns: auto minmax(0, 4fr) auto minmax(0, 6fr) auto;
          gap: 18px;
          margin-top: 8px;
        }
        #common { grid-column: auto; }
        label[for=ids] { margin-left: 24px; }
        #rows {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          align-content: start;
          column-gap: clamp(36px, 4cqw, 68px);
        }
        article { position: relative; padding: 15px 0; }
        article:nth-child(2) { border: none; }
        article:nth-child(even)::before {
          content: "";
          position: absolute;
          inset: 0 auto 0 calc(-1 * clamp(18px, 2cqw, 34px));
          width: 1px;
          background: #d8d7cd;
        }
        .id { width: clamp(100px, 9cqw, 142px); }
        .actions { gap: 10px; }
        .actions .query { background: #e8e7df; }
        .actions .query:enabled:hover { background: #dddbd0; }
      }
      @container (max-width: 575px) {
        .actions { flex-wrap: wrap; gap: 5px; }
        .save { width: 60px; }
        .fields { gap: 10px 9px; }
        #import { padding-inline: 8px; }
        .actions button { padding-inline: 7px; min-width: 0; }
      }
      @container (max-width: 495px) {
        .state { order: 5; width: 100%; margin: 0; }
      }
      @container (max-width: 400px) {
        .id { width: 83px; }
        .save { width: 46px; }
        .actions { gap: 2px; }
        .actions button { font-size: 15px; padding-inline: 3px; }
        .tools { gap: 0; }
        .actions .remove { width: 30px; padding: 0; }
      }
      .panel:not([hidden]) { display: contents; }
      .panel[hidden] { display: none !important; }
      [role=tablist] { display: flex; align-items: center; gap: 24px; }
      [role=tab] {
        color: #585851;
        font-weight: 500;
        font-size: 18px;
        border-radius: 0;
        padding: 0 2px;
        height: 42px;
      }
      [role=tab][aria-selected=true] {
        color: #181815;
        font-weight: 700;
        box-shadow: inset 0 -2px #282821;
      }
      .batch, .progress {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 10px;
      }
      #read-episodes:not([hidden]) ~ strong { display: none; }
      #read-episodes { background: #262623; color: #fff; }
      #read-episodes:hover { background: #454540; }
      .batch strong { margin-right: 6px; }
      .batch button[data-more] { background: #e8e7df; padding: 0 15px; }
      .batch button[data-more]:hover { background: #dad9d0; }
      #reset-list { margin-left: auto; padding-right: 2px; }
      .note { margin: 10px 0 4px; font-size: 14px; color: #52524c; text-wrap: pretty; }
      .progress { border-bottom: 1px solid #a5a59c; padding: 4px 0 8px; }
      #summary { margin-right: auto; font-weight: 600; }
      #read-page, #restore { height: 36px; font-size: 15px; padding: 0 3px; }
      .columns { display: none; }
      #new-entry { align-self: center; margin: 18px auto; }
      #entries:empty { display: none; }
      .entry { padding: 13px 0; }
      .entry + .entry { border-top: 1px solid #d6d5cd; }
      .entry-head {
        display: grid;
        align-items: center;
        grid-template-columns: minmax(106px, 1.15fr) minmax(64px, 1fr) minmax(105px, 1fr) 74px 36px;
        column-gap: clamp(8px, 2.2cqw, 24px);
      }
      .entry label { display: flex; align-items: center; gap: 10px; font-weight: 500; }
      .entry input, .entry select {
        height: 40px;
        font-size: 17px;
        font-weight: 600;
        border-bottom: 1px solid #c8c7bd;
      }
      .entry input { padding: 4px; }
      .entry input:focus { border-color: currentColor; }
      .entry select {
        color: inherit;
        background: transparent;
        border-width: 0 0 1px;
        border-radius: 0;
        font-family: inherit;
        padding-left: 4px;
        cursor: pointer;
      }
      .entry input:disabled, .entry select:disabled { opacity: 1; color: #373731; cursor: default; }
      .entry select.type-mismatch {
        color: #a32d2d;
        border-bottom-color: #a32d2d;
        background: #fff0ee;
      }
      .entry .link {
        display: block;
        resize: none;
        grid-area: 2 / 1 / 3 / -1;
        margin-top: 8px;
        padding: 3px 0;
        line-height: 25px;
        font-size: 16px;
        height: 32px;
        overflow-wrap: anywhere;
        color: #35352f;
        border-color: transparent;
      }
      .entry .link:placeholder-shown, .entry .link:hover, .entry .link:focus { border-color: #b3b3a9; }
      .ep { text-align: center; font-size: 17px; font-weight: 600; overflow-wrap: anywhere; }
      .confirm { background: #262623; color: #faf9f4; width: 100%; padding: 0; }
      .confirm:enabled:hover { background: #454540; }
      .confirm:disabled { color: #55554c; background: #e6e5de; }
      button[data-checked]:disabled {
        color: #246140;
        background: transparent;
        font-size: 25px;
        line-height: 1;
        font-weight: 700;
      }
      .outcome, #batch-message, #id-error {
        font-size: 14px;
        overflow-wrap: anywhere;
        color: #922718;
      }
      .outcome:not(:empty), #batch-message:not(:empty), #id-error:not(:empty) { padding-top: 6px; }
      @container (min-width: 900px) {
        aside {
          --resource-cols: 90px 68px minmax(0, 1fr) 110px 76px 36px;
          --resource-space: clamp(12px, 1.5cqw, 20px);
        }
        .entry-head, .columns {
          display: grid;
          grid-template-columns: var(--resource-cols);
          column-gap: var(--resource-space);
          align-items: center;
        }
        .columns, #entries { scrollbar-gutter: stable; }
        .columns {
          flex: none;
          padding-block: 10px;
          color: #57574e;
          font-size: 14px;
          font-weight: 600;
          border-bottom: 1px solid #d6d5ca;
        }
        .columns span:nth-child(2), .columns span:nth-child(5) { text-align: center; }
        .entry { padding: 15px 0; }
        .entry label > span { display: none; }
        .entry input { padding-left: 0; }
        .entry .link { grid-area: auto; margin: 0; padding-left: 0; }
        .entry .ep { font-size: 16px; font-weight: 550; color: #44443b; }
        .entry input:not(:placeholder-shown):not(:focus):not(:hover),
        .entry select:not(:focus):not(:hover) { border-color: transparent; }
        .entry select { font-size: 16px; font-weight: 500; padding: 0; }
        .entry .outcome { margin-left: calc(158px + 2 * var(--resource-space)); }
        .entry:hover, article:hover { background-color: #302d2006; }
        .progress { margin-top: 10px; }
        #replacement:not([hidden]) {
          display: grid;
          grid-template-columns: auto minmax(0, 1fr);
          grid-template-rows: auto auto auto auto minmax(0, 1fr);
          flex: 1 0 240px;
          min-height: 0;
          column-gap: 20px;
          align-items: center;
        }
        .batch { grid-column: 1; }
        .note { grid-column: 2; margin: 0; text-align: right; }
        .progress, .columns, #batch-message, #entries, #new-entry { grid-column: 1 / -1; }
        #entries { align-self: stretch; }
        #new-entry { justify-self: center; }
      }
      @container (max-width: 540px) {
        .entry-head { grid-template-columns: minmax(90px, 1.2fr) minmax(56px, .75fr) 100px 62px 32px; column-gap: 7px; }
        .entry .remove { width: 32px; }
        .entry select, .entry input, .ep { font-size: 16px; }
        .entry label { gap: 4px; }
        .batch button[data-more] { padding-inline: 9px; }
        .batch { gap: 6px; }
        .progress { gap: 5px; }
      }
      @container (max-width: 420px) {
        header > svg { display: none; }
        [role=tablist] { gap: 10px; }
        [role=tab] { font-size: 16px; }
        .batch strong { margin-right: auto; }
        .batch button[data-more], #reset-list { padding-inline: 5px; font-size: 14px; }
        .entry-head { grid-template-columns: minmax(76px, 1fr) 48px 84px 50px 28px; column-gap: 4px; }
        .entry label, .entry input, .confirm, .ep, .entry select { font-size: 14px; }
        .entry label { gap: 0; }
        .entry label > span { display: none; }
        .entry .remove { width: 28px; }
        #ids { font-size: 14px; }
        .entry .link { font-size: 15px; }
        #summary, #restore, #read-page { font-size: 14px; }
      }
      @container (max-width: 352px) {
        .entry-head { grid-template-columns: minmax(65px, 1fr) 45px 78px 46px 28px; column-gap: 2px; }
        .entry select, .entry input { padding-inline: 1px; }
        .batch { gap: 3px; }
        .batch strong { font-size: 14px; }
        .batch button[data-more] { padding-inline: 3px; }
      }
      @media (max-height: 620px) {
        header { min-height: 54px; }
        .note { margin: 4px 0; }
        .entry, article { padding: 10px 0; }
        .tools { margin-top: 8px; }
      }
      #eps-panel:not([hidden]) {
        display: flex;
        flex-direction: column;
        flex: 1 0 240px;
        min-height: 0;
        width: min(100%, 1050px);
        margin: 8px auto 0;
      }
      .eps-bar, .eps-line { display: flex; align-items: center; gap: 14px; }
      .eps-bar { flex-wrap: wrap; }
      .eps-bar label { display: flex; align-items: center; gap: 14px; white-space: nowrap; }
      #series-id { width: 155px; font-size: 18px; }
      .eps-bar button { background: #e8e7df; }
      #eps-list { overflow: auto; flex: 1; padding-right: 5px; }
      .eps-row { padding: 14px 0; border-bottom: 1px solid #d6d5cd; }
      .eps-line label { display: flex; align-items: center; gap: 12px; }
      .eps-line input { width: 110px; font-size: 18px; font-weight: 600; }
      .eps-line .confirm { width: 80px; margin-left: auto; }
      .eps-error { color: #922718; font-size: 14px; }
      .eps-row:has([data-checked]) input { color: inherit; opacity: 1; border-color: transparent; }
      @container (max-width: 545px) {
        header { gap: 6px; }
        [role=tablist] { gap: 10px; flex-wrap: wrap; }
        [role=tab] { font-size: 15px; padding: 0; }
        #fold { width: 28px; padding: 0; }
        .eps-bar { gap: 8px; }
        .eps-bar button { padding-inline: 7px; }
        .eps-line { gap: 6px; }
        .eps-line input { width: 78px; }
      }
      @container (max-width: 385px) {
        [role=tablist] { gap: 6px; }
        [role=tab] { font-size: 13px; }
        #fold { width: 22px; }
      }
      #eps-panel:not([hidden]) { width: min(100%, 860px); margin-top: 20px; }
      #series-id { width: 100%; }
      .eps-bar label { flex: 1 1 180px; }
      #lookup, #next-ep:enabled { background: #262623; color: #faf9f4; padding-inline: 20px; }
      #lookup:hover, #next-ep:enabled:hover { background: #484841; }
      #series-name:not(:empty) { margin-top: 22px; font-size: 22px; line-height: 1.4; }
      #eps-stats { color: #494941; margin-top: 5px; }
      #eps-source { margin-top: 10px; color: #474740; }
      #eps-source summary { cursor:pointer; }
      #existing { max-height: 21vh; overflow:auto; display:grid; grid-template-columns: repeat(auto-fit,minmax(158px,1fr)); gap:8px; padding:12px 0; }
      .eps-toolbar { display:flex; flex-wrap:wrap; align-items:center; gap:8px; padding:22px 0 12px; border-bottom:1px solid #aaa99f; }
      #eps-count { margin-right:auto; font-weight:650; }
      .eps-line { gap:20px; }
      .eps-line input { text-align:center; width:90px; }
      .eps-line .confirm { margin-left:0; }
      .eps-line label { margin-right:auto; }
      #eps-list:empty::before { content:"暂无待入库剧集"; display:block; text-align:center; padding-top:34px; color:#69685f; }
      #eps-list:empty + button { display:none; }
      #eps-reset { align-self:flex-end; font-size:14px; margin-top:6px; }
      @container (max-width: 540px) {
        #eps-count { width:100%; }
        .eps-line { gap:8px; }
        .eps-line input { width:65px; }
        #eps-panel:not([hidden]) { margin-top: 5px; }
      }
      header { border-bottom: 1px solid #d4d3ca; margin-bottom: 14px; }
      #jump-status { color:#57564e; overflow-wrap:anywhere; }
      #jump-status[data-error] { color:#98291b; }
      #jump-status:not(:empty) { margin-top:6px; }
      #jump-go { background:#262622; color:white; padding:0 20px; }
      #jump-clear { color:#67665e; font-size:22px; }
      #jump-title { font:700 22px/1.4 "Songti SC",serif; overflow-wrap:anywhere; grid-column:1/-1; }
      #jump-meta { display:flex; align-items:center; flex-wrap:wrap; gap:8px; }
      #jump-meta button { padding:0; height:30px; font-size:15px; text-decoration:underline dotted #999; text-underline-offset:4px; }
      .destinations { display:flex; gap:16px; align-items:center; flex-wrap:wrap; }
      .destinations a { font-size:15px; color:#34342f; text-decoration:none; }
      .destinations a:hover { text-decoration:underline; }
      #recent { white-space:nowrap; overflow-x:auto; font-size:14px; color:#595950; margin-top:6px; }

      #recent button { font-size:15px; height:34px; background:#e8e7df; margin:4px; }
      #recent button:hover { background:#dad9ce; }
      @container (max-width: 650px) {
        header > svg { display:none; }
        header { column-gap:8px; }
        [role=tablist] { gap:10px; }
        [role=tab] { font-size:15px; padding-inline:0; }

      }
      @container (max-width: 465px) {
        [role=tablist] { display:grid; grid-template-columns:auto auto; gap:2px 16px; }
        [role=tab] { height:36px; font-size:14px; }
        #jump-id { font-size:17px; }
        #jump-go { padding:0 12px; }
        .search-line { gap:4px; }
      }
      .entry[data-wrong-ep] .ep, .entry[data-wrong-ep] .link { color:#a42b21; }
      .entry[data-wrong-ep] .link { box-shadow:0 1px #b83529; }
      #check-result { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:0 0 16px; border-bottom:1px solid #cccac1; }
      #check-number { font-size:16px; color:#494943; }

      #index-action { width:96px; flex:none; }
      #topics { margin:22px 0 32px; }
      #topics strong { font-size:18px; }
      .topic-row { display:grid; grid-template-columns:minmax(0,1fr) repeat(2, minmax(52px, 15%)) minmax(74px, 19%); align-items:center; gap:9px; padding:10px 0; border-bottom:1px solid #d6d4cb; font-size:17px; }
      .topic-row small { display:block; margin-top:3px; font:15px monospace; color:#54544d; }
      .topic-row button { width:100%; padding-inline:4px; }
      .topic-row[data-current] { background:#e9e7de; }
      .topic-row button:disabled:not([data-checked]) { opacity:.48; cursor:not-allowed; }
      .topic-row .clear-topic, .topic-row .view-topic { background:transparent; border:1px solid #aaa89f; }
      @container (max-width: 380px) {
        .topic-row { grid-template-columns:1fr 1fr 1.2fr; }
        .topic-row > div { grid-column:1/-1; display:flex; align-items:center; justify-content:space-between; }
      }
      header [role=tablist] { display:flex; flex-wrap:wrap; gap:3px clamp(10px,2cqw,20px); padding-block:6px; }
      header [role=tab] { white-space:nowrap; }
      @container (max-width: 660px) {
        header [role=tablist] { display:grid; grid-template-columns:repeat(3,auto); flex:1; justify-content:space-around; }
        header [role=tab] { height:35px; font-size:clamp(13px,3.5cqw,16px); }
      }
      #quick-tools:not([hidden]) { display:block; width:min(100%,660px); margin:clamp(18px,5vh,52px) auto; }
      #quick-tools h2 { font:700 24px/1.5 "Songti SC",serif; margin:0 0 22px; }
      #reanime-form { border-bottom:1px solid #cccac1; padding-bottom:22px; margin-bottom:22px; }
      #reanime-form h2 { grid-column:1/-1; margin:0; }
      #reanime-result { grid-column:1/-1; overflow-wrap:anywhere; font-size:16px; }
      #reanime-result:empty { display:none; }
      #reanime-result[data-error] { color:#922718; }
      #reanime-form, #seed-form { display:grid; grid-template-columns:minmax(0,1fr) minmax(98px,30%); gap:18px; }
      #seed-form label { display:grid; gap:7px; min-width:0; font-size:16px; }
      #reanime-link, #seed-form :is(input,select,textarea) { width:100%; min-width:0; padding:10px 12px; font:inherit; color:#292923; background:transparent; border:1px solid #bdbbb1; border-radius:6px; height:46px; }
      #seed-form textarea { resize:vertical; height:110px; line-height:1.55; overflow-wrap:anywhere; }
      #seed-form :focus-visible { outline:2px solid #615f55; }
      #seed-form .wide { grid-column:1/-1; }
      #seed-status { color:#922718; overflow-wrap:anywhere; align-self:center; }
      #seed-send { height:44px; }
      #reanime-send { height:46px; }
      #check-error:empty { display:none; }
      #check-error { margin-top:14px; color:#922718; overflow-wrap:anywhere; }
      @container (max-width: 760px) {
        header { flex:none; }
        [role=tablist] { display:flex; flex-wrap:wrap; gap:3px 14px; padding:6px 0; }
        [role=tab] { height:36px; font-size:15px; }
      }
      aside > header { flex:none; align-items:flex-start; padding:14px 0 12px; gap:10px; min-height:0; margin:0; }
      #jump { flex:1; }
      #jump .search-line { display:flex; align-items:center; gap:6px; }
      #jump-id { flex:1; font-size:18px; height:42px; }
      #jump-result:not([hidden]) { display:grid; grid-template-columns:1fr auto; align-items:center; gap:5px 12px; margin-top:12px; }
      #compact { width:32px; padding:0; font-size:21px; }
      #jump.small :is(.search-line,.destinations,#recent,#jump-status) { display:none; }
      #jump.small #jump-result { margin:0; min-height:40px; }
      #jump.small #jump-title { grid-column:1; white-space:nowrap; text-overflow:ellipsis; overflow:hidden; font-size:18px; }
      #recent button { margin:2px 4px; padding:0 8px; font-size:14px; height:28px; }
      #seed-form #seed-id[data-other-id], #series-id[data-other-id] {
        border-bottom:2px dashed #7e4933;
        color:#773f2d;
      }
      #recent button.active { background:#34342f; color:#faf9f4; }
      aside > [role=tablist] { display:grid; flex:none; grid-template-columns:repeat(5,minmax(0,1fr)); gap:0; padding:0; border-bottom:1px solid #c5c4ba; margin-bottom:20px; }
      aside > [role=tablist] [role=tab] { padding:0; white-space:nowrap; font-size:clamp(14px,2.65cqw,18px); height:52px; }
      #check-panel:not([hidden]), #quick-tools:not([hidden]), #eps-panel:not([hidden]) { width:100%; margin:0 auto 24px; }
      #check-panel, #quick-tools { flex:none; }
      #quick-tools h2 { font-size:22px; }
      .seed-heading { display:flex; align-items:center; justify-content:space-between; gap:6px; margin-bottom:16px; }
      #quick-tools .seed-heading h2 { margin:0; }
      #reanime-result { grid-column:1; align-self:center; }
      #reanime-form, #seed-form { grid-template-columns:minmax(0,1fr) clamp(98px,22%,160px); gap:14px; }
      #seed-form :is(input,textarea,select),#reanime-link { font-weight:400; font-size:17px; }
      #topics { margin:14px 0 0; }
      .topic-row { padding:clamp(8px,1.25vh,12px) 0; }
      @media (max-height:740px) {
        aside > header { padding:10px 0; }
        aside > [role=tablist] { margin-bottom:14px; }
        aside > [role=tablist] [role=tab] { height:44px; }
        #check-result { padding-bottom:10px; }
        #topics { margin:10px 0 0; }
        #quick-tools h2 { font-size:20px; }
        #reanime-form { padding-bottom:16px; margin-bottom:16px; }
        #seed-form textarea { height:88px; }
      }
      .topic-row > div { display:flex; align-items:baseline; flex-wrap:wrap; gap:0 12px; }
      @container (min-width: 530px) {
        .topic-row > div span { min-width:96px; }
      }
      #alias-current,#resource-current,#use-series,#use-seed,#use-import { background:#e5e4db; font-size:15px; padding-inline:9px; }
      .tools,.progress { flex-wrap:wrap; }
      @container (max-width:720px) {
        #jump-result:not([hidden]) { grid-template-columns:1fr; }
        #jump.small #jump-result { grid-template-columns:minmax(0,1fr) auto; }
        .destinations { gap:12px; }
        .destinations a, #jump-meta button { font-size:14px; }
        #jump-go { padding-inline:11px; }
        #jump-id { font-size:16px; }
        aside > header { gap:4px; }
        #compact { width:24px; }
        #recent { display:flex; gap:3px; align-items:center; overflow-x:auto; white-space:nowrap; }
        #recent button { flex:none; }
      }
      @container (max-width:450px) {
        aside > [role=tablist] [role=tab] { font-size:13px; }
        #jump.small #jump-result { grid-template-columns:1fr; }
        #jump .destinations { gap:8px; }
        #jump .destinations a { font-size:13px; }
        #quick-tools h2 { font-size:18px; }
      }
    </style>
    <button id="launch" title="动漫别名助手" aria-label="打开动漫别名助手">${book}</button>
    <aside aria-label="动漫别名助手">
      <header>
        <button id="fold" title="收起" aria-label="收起">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
               stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 12h13m-6-6 6 6-6 6m10-14v16"/>
          </svg>
        </button>
        <section id="jump" aria-label="查询动漫">
          <div class="search-line">
            <input id="jump-id" inputmode="text" autocomplete="off" aria-label="集 ID、剧 ID 或 剧ID_集ID" placeholder="剧 ID、集 ID 或 剧ID_集ID">
            <button id="jump-clear" aria-label="清空输入">×</button>
            <button id="jump-go" title="查询并打开剧集详情">查询</button>
          </div>
          <div id="jump-result" hidden>
            <strong id="jump-title"></strong>
            <div id="jump-meta"></div>
            <div class="destinations">
              <a id="watch" target="_blank" rel="noopener noreferrer">播放页 ↗</a>
              <a id="rean" target="_blank" rel="noopener noreferrer">ReAnime 搜索 ↗</a>
              <a id="nyaa" target="_blank" rel="noopener noreferrer">Nyaa 搜索 ↗</a>
            </div>
          </div>
          <div id="recent" hidden></div>
          <div id="jump-status" role="status"></div>
        </section>
        <button id="compact" aria-controls="jump" aria-expanded="true" title="收起动漫信息" hidden>⌃</button>
      </header>
      <div role="tablist" aria-label="助手功能">
          <button role="tab" id="tab-check" aria-controls="check-panel">新剧检查</button>
          <button role="tab" id="tab-alias" aria-controls="alias-panel">动漫别名</button>
          <button role="tab" id="tab-eps" aria-controls="eps-panel">剧集入库</button>
          <button role="tab" id="tab-replace" aria-controls="replacement">资源替换</button>
          <button role="tab" id="tab-tools" aria-controls="quick-tools">快捷工具</button>
      </div>

      <section class="panel" id="alias-panel" role="tabpanel" aria-labelledby="tab-alias">
        <div class="fields">
          <label for="common">公共别名</label>
          <input id="common" placeholder="输入要追加的别名" autocomplete="off">
          <label for="ids">动漫 ID</label>
          <textarea id="ids" rows="1" placeholder="空格、换行或逗号分隔" spellcheck="false"></textarea>
          <button id="import">导入全部 ID</button>
        </div>
        <div id="id-error" role="status"></div>
        <div class="tools">
          <strong>动漫列表<span id="count"></span></strong>
          <button id="alias-current" hidden></button>
          <button id="add">＋ 添加一行</button>
          <button id="clear">清空</button>
        </div>
        <div id="rows"></div>
      </section>
      <section class="panel" id="replacement" role="tabpanel" aria-labelledby="tab-replace" hidden>
        <div class="batch">
          <button id="read-episodes" hidden>读取集 ID</button>
          <strong id="more-label">向下填充</strong>
          <button data-more="1">＋1 条</button>
          <button data-more="5">＋5 条</button>
          <button data-more="10">＋10 条</button>
          <button id="reset-list">清空</button>
        </div>
        <p class="note">整剧填剧 ID，单集填集 ID。填充时集 ID 和链接中的 EP 各加 1。</p>
        <div class="progress">
          <span id="summary" role="status"></span>
          <button id="resource-current" hidden></button>
          <button id="restore" hidden>恢复列表</button>
          <button id="read-page" hidden>读取原页</button>
        </div>
        <div id="batch-message" role="alert"></div>
        <div class="columns" aria-hidden="true">
          <span>剧 / 集 ID</span><span>集数</span><span>资源链接</span>
          <span>类型</span><span>操作</span><span></span>
        </div>
        <div id="entries"></div>
        <button id="new-entry" hidden>＋ 添加一行</button>
      </section>
      <section class="panel" id="eps-panel" role="tabpanel" aria-labelledby="tab-eps" hidden>
        <div class="eps-bar">
          <label>剧 ID<input id="series-id" inputmode="numeric" placeholder="输入动漫剧 ID"></label>
          <button id="use-series" hidden></button>
          <button id="lookup">查询</button>
        </div>
        <strong id="series-name" role="status" style="overflow-wrap:anywhere"></strong>
        <div id="eps-stats"></div>
        <details id="eps-source" hidden>
          <summary>查看已有集 ID</summary>
          <div id="existing"></div>
        </details>
        <div class="eps-toolbar">
          <span id="eps-count"></span>
          <button id="manual">手动添加</button>
          <button id="next-ep" disabled>＋ 添加下一集</button>
        </div>
        <div id="eps-error" class="eps-error" role="status"></div>
        <div id="eps-list"></div>
        <button id="eps-reset">清空列表</button>
      </section>
      <section id="quick-tools" class="panel" role="tabpanel" aria-labelledby="tab-tools" hidden>
        <div id="reanime-form">
          <h2>reanime 动漫入库</h2>
          <input id="reanime-link" type="url" autocomplete="off" spellcheck="false" aria-label="reanime 动漫链接" placeholder="粘贴 reanime 动漫链接">
          <button class="confirm" id="reanime-send" disabled>入库</button>
          <div role="status" id="reanime-result"></div>
          <button id="use-import" hidden></button>
        </div>
        <div class="seed-heading"><h2>动漫种子下发</h2><button id="use-seed" hidden></button></div>
        <div id="seed-form">
          <label>集 ID<input id="seed-id" inputmode="numeric" autocomplete="off" placeholder="输入单集 ID"></label>
          <label>类型<select id="seed-type">
            <option value="4">DUB</option><option value="3">SUB</option>
            <option value="raw">RAW</option><option value="all">ALL</option>
          </select></label>
          <label class="wide">种子链接<textarea id="seed-link" spellcheck="false" placeholder="粘贴一条种子链接"></textarea></label>
          <span id="seed-status" role="status"></span>
          <button class="confirm" id="seed-send" disabled>下发</button>
        </div>
      </section>
      <section id="check-panel" class="panel" role="tabpanel" aria-labelledby="tab-check" hidden>
        <div id="check-result">
          <span id="check-number">查询动漫后可做索引或添加到专题</span>
          <button id="index-action" class="confirm" disabled>做索引</button>
        </div>

        <div id="check-error" role="status"></div>
        <div id="topics"><strong>添加到专题</strong></div>
      </section>
    </aside>`;
  document.body.append(host);

  const find = selector => ui.querySelector(selector);
  const rows = find('#rows');
  const common = find('#common');
  const ids = find('#ids');

  function markButton(button, done, label) {
    button.textContent = done ? '✓' : label;
    button.toggleAttribute('data-checked', done);
    button.setAttribute('aria-label', done ? '已提交' : label);
  }

  function countRows() {
    find('#count').textContent = rows.childElementCount;
  }

  async function request(path, params) {
    const response = await fetch(path + '?' + new URLSearchParams(params), {
      credentials: 'same-origin',
      cache: 'no-store'
    });
    if (!response.ok) throw new Error('请求失败 ' + response.status);
    const data = await response.json().catch(() => {
      throw new Error('响应异常，请检查登录状态');
    });
    if (String(data.status) !== '200') throw new Error(data.msg || '操作失败');
    return data;
  }

  async function lookupAnime(uid) {
    const data = await request('/get_z_data/', {
      playlist_id: uid, playlistname: '', param_lang: 'all',
      anime_type: 'all', line_type: 'all', associate_anime_alias: '0'
    });
    const item = data.data.find(x => String(x.id) === uid);
    if (!item) throw new Error('未找到该 ID');
    return item;
  }

  function addRow(id = '', saved) {
    const row = document.createElement('article');
    row.innerHTML = `
      <div class="actions">
        <input class="id" inputmode="numeric" placeholder="动漫 ID" aria-label="动漫 ID" autocomplete="off">
        <button class="query">查询</button>
        <span class="state" role="status"></span>
        <button class="append" disabled>添加别名</button>
        <button class="save" disabled>提交</button>
        ${removeIcon}
      </div>
      <div class="result" hidden>
        <div class="detail">
          <strong class="title"></strong>
          <div class="meta"><span class="lang"></span><span class="type"></span></div>
        </div>
        <div class="aliases">别名<span></span></div>
      </div>`;
    rows.append(row);
    const get = selector => row.querySelector(selector);
    const input = get('.id');
    const query = get('.query');
    const append = get('.append');
    const save = get('.save');
    const state = get('.state');
    const result = get('.result');
    const aliases = get('.aliases span');
    const remove = get('.remove');
    remove.onclick = () => {
      if (busy) return;
      row.remove();
      countRows();
    };
    input.value = id;

    let loadedId = '';
    let original = '';
    let pending = '';
    let busy = false;

    function status(message = '', error = false) {
      state.textContent = message;
      state.toggleAttribute('data-error', error);
      input.disabled = query.disabled = remove.disabled = busy;
      append.disabled = busy || !loadedId;
      save.disabled = busy || !loadedId || !pending;
    }

    function reset() {
      markButton(save, false, '提交');
      loadedId = original = pending = '';
      result.hidden = true;
      status();
    }

    input.oninput = reset;
    query.onclick = async () => {
      const uid = input.value.trim();
      if (busy) return;
      if (!/^\d+$/.test(uid)) return status('请输入数字 ID', true);
      if ([...rows.querySelectorAll('.id')].some(el => el !== input && el.value.trim() === uid)) {
        return status('列表中有重复 ID', true);
      }
      reset();
      busy = true;
      status('查询中…');
      try {
        const item = await lookupAnime(uid);
        if (!Object.hasOwn(item, 'synonym')) throw new Error('未返回别名字段');
        original = String(item.synonym ?? '');
        get('.title').textContent = item.title || item.japanese || '未命名';
        get('.lang').textContent = '语言 ' + (item.lang || item.language || '—');
        get('.type').textContent = '专题类型 ' + (item.z_type || item.anime_type || item.type || '—');
        aliases.textContent = original || '暂无';
        result.hidden = false;
        loadedId = uid;
        busy = false;
        status();
      } catch (error) {
        busy = false;
        status(error.message, true);
      }
    };

    // 只在原位置预览。修改公共别名后再次添加，会替换本行未提交的部分。
    append.onclick = () => {
      const alias = common.value.trim();
      if (!alias) {
        common.focus();
        return status('请填写公共别名', true);
      }
      if (original.split(',').some(value => value.trim() === alias)) {
        pending = '';
        aliases.textContent = original;
        return status('别名已存在');
      }
      const prefix = original.trim() ? original + ',' : '';
      markButton(save, false, '提交');
      pending = prefix + alias;
      const added = document.createElement('b');
      added.textContent = alias;
      aliases.replaceChildren(prefix, added);
      status('待提交');
    };

    save.onclick = async () => {
      if (busy || !pending || !loadedId || loadedId !== input.value.trim()) return;
      busy = true;
      row.dataset.saving = 'true';
      find('#clear').disabled = true;
      status('提交中…');
      try {
        await request('/edit_zoro_anime_info/', {
          value: pending, uid: loadedId, field: 'synonym'
        });
        original = pending;
        pending = '';
        busy = false;
        status();
        markButton(save, true, '提交');
      } catch (error) {
        busy = false;
        status('提交未确认，请重新查询。' + error.message, true);
      } finally {
        delete row.dataset.saving;
        find('#clear').disabled = !!rows.querySelector('[data-saving]');
      }
    };
    row.snapshot = () => ({
      id: input.value, loadedId, original, pending, done:save.hasAttribute('data-checked'),
      labels: ['.title','.lang','.type'].map(key => get(key).textContent)
    });
    if (saved && saved.loadedId && saved.loadedId === input.value.trim()) {
      ({loadedId, original, pending} = saved);
      ['.title','.lang','.type'].forEach((key,i) => get(key).textContent = saved.labels[i]);
      result.hidden = false;
      aliases.textContent = original || '暂无';
      if (pending) {
        const prefix = original.trim() ? original + ',' : '';
        const added = document.createElement('b');
        added.textContent = pending.slice(prefix.length);
        aliases.replaceChildren(prefix, added);
      }
      status(pending ? '待提交' : '');
      markButton(save, saved.done, '提交');
    }
    return input;
  }

  find('#import').onclick = () => {
    const values = ids.value.split(/[\s,，;；]+/).filter(Boolean);
    if (!values.length) return ids.focus();
    if (values.some(id => !/^\d+$/.test(id))) {
      find('#id-error').textContent = '动漫 ID 应为数字，请检查分隔符。';
      ids.focus();
      return;
    }
    const inputs = [...rows.querySelectorAll('.id')];
    const used = new Set(inputs.map(el => el.value.trim()));
    const blank = inputs.filter(el => !el.value.trim());
    let first;
    for (const id of new Set(values)) {
      if (used.has(id)) continue;
      const field = blank.shift() || addRow();
      field.value = id;
      first ||= field;
    }
    ids.value = '';
    countRows();
    first?.scrollIntoView({ block: 'nearest' });
  };
  ids.oninput = () => { find('#id-error').textContent = ''; };
  find('#add').onclick = () => {
    addRow().focus();
    countRows();
  };
  find('#clear').onclick = () => {
    rows.replaceChildren();
    countRows();
  };
  find('#launch').onclick = () => {
    host.setAttribute('open', '');
    if (!restoring && !jumpId.value && !token && detailPage()) {
      const uid = new URLSearchParams(location.search).get('id');
      const name = pageTitle();
      if (name) displayJump(uid, { uid, name, episode:false });
    }
    selectTab(find('[role=tab][aria-selected=true]') || find('#tab-check'));
  };
  find('#fold').onclick = () => host.removeAttribute('open');
  addRow();
  countRows();

  // 切换时保留每个工具的输入。
  const tabButtons = [...ui.querySelectorAll('[role=tab]')];
  const entries = find('#entries');
  const feedback = find('#batch-message');
  const readPage = find('#read-page');
  const types = ['dub', 'sub', 'softsub', 'onlysub', 'onlydub', 'hsub'];
  const originalForm = document.querySelector('#anikai_id')?.closest('tr');
  const onResources = location.pathname.replace(/\/$/, '') === '/resources_page';
  readPage.hidden = !originalForm;

  function selectTab(tab) {
    for (const button of tabButtons) {
      const active = button === tab;
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
      find('#' + button.getAttribute('aria-controls')).hidden = !active;
    }
    if (tab.id === 'tab-eps') {
      syncSeries();
      updateSeriesLabel();
    }
    if (tab.id === 'tab-tools') syncSeed();

    if (tab.id === 'tab-replace') {
      for (const row of entries.children) {
        if (!row.hasAttribute('data-done') && !row.hasAttribute('data-busy')) row.refreshEpisode?.();
      }
      if (!entries.childElementCount && find('#new-entry').hidden) resetEntries(true);
      fitLinks();
    }
  }

  for (const tab of tabButtons) {
    tab.onclick = () => selectTab(tab);
    tab.onkeydown = event => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      const step = event.key === 'ArrowRight' ? 1 : -1;
      const next = tabButtons[(tabButtons.indexOf(tab) + step + tabButtons.length) % tabButtons.length];
      selectTab(next);
      next.focus();
    };
  }

  function fitLink(el) {
    if (!el.clientWidth) return;
    el.style.height = '32px';
    el.style.height = Math.min(160, el.scrollHeight + 1) + 'px';
  }

  let fittedWidth = 0;
  function fitLinks() {
    if (!entries.clientWidth || fittedWidth === entries.clientWidth) return;
    fittedWidth = entries.clientWidth;
    entries.querySelectorAll('.link').forEach(fitLink);
  }

  new ResizeObserver(fitLinks).observe(entries);

  const detailPage = () => location.pathname === '/anime_detail_sseps/' &&
    /^[1-9]\d*$/.test(new URLSearchParams(location.search).get('id') || '');
  const readEpisodes = find('#read-episodes');
  const defaultNote = find('.note').textContent;
  readEpisodes.hidden = !detailPage();

  function summary() {
    const imported = !!entries.querySelector('[data-imported]');
    find('#more-label').textContent = imported ? '填充链接' : '向下填充';
    find('.note').textContent = imported
      ? '按现有 ID 向下填充，EP 逐行加 1，类型沿用起始行。'
      : defaultNote;
    const count = entries.childElementCount;
    find('#summary').textContent = '资源列表 · ' + count + ' 条';
    find('#new-entry').hidden = count > 0;
    ui.querySelectorAll('[data-more]').forEach(button => { button.disabled = !count; });
  }

  // 仅在清空或重新读取时保留旧列表，恢复操作不会撤销已提交的请求。
  let previous = null;
  const restore = find('#restore');
  restore.onclick = () => {
    if (!previous || entries.querySelector('[data-busy]')) return;
    entries.replaceChildren(...previous.nodes);
    fittedWidth = 0;
    feedback.textContent = '';
    summary();
    fitLinks();
    entries.scrollTop = previous.top;
    previous = null;
    restore.hidden = true;
  };

  const inFlight = new Set();
  function updateListControls() {
    readEpisodes.disabled = inFlight.size > 0;
    readPage.disabled = find('#reset-list').disabled = restore.disabled = inFlight.size > 0;
  }

  function resetEntries(fromPage, episodeIds) {
    if (entries.querySelector('[data-busy]')) return;
    const filled = [...entries.querySelectorAll('input, textarea')].some(el => el.value);
    if (filled) {
      previous = { nodes: [...entries.children], top: entries.scrollTop };
      restore.hidden = false;
    }
    entries.replaceChildren();
    feedback.textContent = '';
    if (episodeIds) {
      for (const anime_id of episodeIds) {
        addEntry({ anime_id, link: '', atype: 'sub', imported: true });
        entries.lastElementChild.dataset.imported = '1';
      }
      entries.scrollTop = 0;
      summary();
      entries.querySelector('.link').focus({ preventScroll: true });
      return;
    }
    const source = fromPage && originalForm ? originalForm : null;
    addEntry({
      anime_id: source?.querySelector('#anikai_id')?.value || '',
      link: source?.querySelector('#anikai_up_link')?.value || '',
      atype: source?.querySelector('#anime_type_s')?.value || 'dub'
    });
    summary();
  }

  // 只替换查询字符串里的 ep 数字，保留其余参数的顺序、编码和片段。
  function episode(link) {
    const query = link.split('#')[0];
    const index = query.indexOf('?');
    if (index < 0) return null;
    const matches = [...query.slice(index + 1).matchAll(/(?:^|&)ep=([^&]*)/g)];
    if (matches.length !== 1 || !/^\d+$/.test(matches[0][1])) return null;
    const digits = matches[0][1];
    const offset = index + 1 + matches[0].index + matches[0][0].length - digits.length;
    return {
      digits,
      increment(step) {
        let value = String(BigInt(digits) + BigInt(step));
        if (digits.startsWith('0')) value = value.padStart(digits.length, '0');
        return link.slice(0, offset) + value + link.slice(offset + digits.length);
      }
    };
  }

  function detectLinkType(value) {
    let url;
    try { url = new URL(value); } catch { return ''; }
    const lang = (url.searchParams.get('lang') || '').toLowerCase();
    if (lang === 'sub' || lang === 'dub') return lang;
    const path = (url.pathname + url.hash).toLowerCase();
    const match = path.match(/(?:^|[\/_=-])(sub|dub)(?:$|[\/_=-])/);
    return match ? match[1] : '';
  }

  function matchesType(detected, selected) {
    return !detected || selected === detected || (detected === 'sub' && selected === 'hsub');
  }

  function getEntry(row, forSubmit = false) {
    if (!forSubmit) {
      const issue = checkEpisode(row);
      if (issue) throw new Error(issue);
    }
    const anime_id = row.querySelector('input').value.trim();
    const link = row.querySelector('.link').value.trim();
    const atype = row.querySelector('select').value;
    if (!/^[1-9]\d*$/.test(anime_id)) throw new Error('请输入有效的剧 ID 或集 ID');
    let url;
    try {
      url = new URL(link);
    } catch {
      throw new Error('请输入完整的资源链接');
    }
    if (!/^https?:$/.test(url.protocol) || /\s/.test(link)) throw new Error('请检查资源链接格式');
    if (!types.includes(atype)) throw new Error('请选择资源类型');
    const detected = detectLinkType(link);
    if (!matchesType(detected, atype)) throw new Error(`链接是 ${detected.toUpperCase()}，类型不匹配`);
    if (url.searchParams.has('ep') && (!episode(link) || url.searchParams.getAll('ep').length !== 1)) {
      throw new Error('链接中的 ep 需要是单个数字参数');
    }
    return { anime_id, link, atype };
  }

  function episodeTable() {
    const map = new Map();
    if (!detailPage()) return map;
    for (const table of document.querySelectorAll('table')) {
      const names = [...(table.rows[0]?.cells || [])].map(c => c.textContent.replace(/\s/g, ''));
      const i = names.indexOf('集ID'), n = names.indexOf('集数');
      if (i < 0 || n < 0) continue;
      for (const row of [...table.rows].slice(1)) {
        const id = row.cells[i]?.textContent.trim();
        const num = row.cells[n]?.textContent.trim();
        if (validNum(id)) map.set(id, { row, num: /^\d+$/.test(num) ? String(BigInt(num)) : '' });
      }
      if (map.size) break;
    }
    return map;
  }

  function expectedNumber(row) {
    const id = row.querySelector('input').value.trim();
    if (!id) return null;
    if (detailPage()) {
      const uid = new URLSearchParams(location.search).get('id');
      if (uid === id && !row.hasAttribute('data-imported')) return null;
      return episodeTable().get(id)?.num || '';
    }
    return row.hasAttribute('data-imported') ? '' : null;
  }

  function checkEpisode(row) {
    const expected = expectedNumber(row);
    const value = row.querySelector('.link').value.trim();
    const ep = episode(value);
    row.querySelector('.ep').textContent = expected ? 'EP ' + expected : ep ? 'EP ' + ep.digits : '—';
    if (expected === null) return '';
    if (!expected) return '当前剧集表无法核对这个集 ID，请检查 ID 或重新读取';
    if (!ep) return '第 ' + expected + ' 集需要带数字 ep 的链接';
    if (String(BigInt(ep.digits)) !== expected) return '集 ID 对应第 ' + expected + ' 集，链接是第 ' + ep.digits + ' 集';
    return '';
  }

  readEpisodes.onclick = () => {
    if (!detailPage() || inFlight.size) return;
    const ids = new Set(episodeTable().keys());
    if (!ids.size) {
      feedback.textContent = '当前表格没有可读取的集 ID';
      return;
    }
    resetEntries(false, [...ids]);
  };

  function fillExisting(count) {
    if (inFlight.size) return;
    const list = [...entries.children];
    const filled = row => !!row.querySelector('.link').value.trim();
    const first = list.findIndex(filled);
    if (first < 0) throw new Error('请先粘贴一条包含 ep 的链接');
    const next = list.findIndex((row, i) => i > first && !filled(row));
    if (next < 0) throw new Error('已填到最后一个集 ID');
    let seed = getEntry(list[next - 1]);
    let ep = episode(seed.link);
    if (!ep) throw new Error('上一行链接需要包含数字 ep 参数');

    for (let i = next; i < list.length && i < next + count; i++) {
      const row = list[i];
      if (filled(row)) {
        seed = getEntry(row);
        ep = episode(seed.link);
        if (!ep) break;

        continue;
      }
      const link = row.querySelector('.link');
      row.querySelector('select').value = seed.atype;
      const expected = expectedNumber(row);
      if (!expected) throw new Error('无法核对集数，请检查集 ID');
      link.value = ep.increment(BigInt(expected) - BigInt(ep.digits));
      link.dispatchEvent(new Event('input'));
    }
    list[next].scrollIntoView({ block: 'nearest' });
  }

  function extend(count) {
    feedback.textContent = '';
    try {
      if (entries.querySelector('[data-imported]')) return fillExisting(count);
      const last = entries.lastElementChild;
      const data = getEntry(last);
      const ep = episode(data.link);
      if (!ep) throw new Error('请在末行填写带数字 ep 参数的单集链接');
      const existing = new Set([...entries.querySelectorAll('input')].map(input => input.value.trim()));
      const batch = [];
      for (let i = 1; i <= count; i++) {
        const anime_id = String(BigInt(data.anime_id) + BigInt(i));
        if (existing.has(anime_id)) throw new Error('列表中已有 ID ' + anime_id + '，请核对末行');
        batch.push({ anime_id, link: ep.increment(i), atype: data.atype });
      }
      batch.forEach(addEntry);
      summary();
      last.nextElementSibling.scrollIntoView({ block: 'nearest' });
    } catch (error) {
      feedback.textContent = error.message;
    }
  }

  // 沿用 Young 的表单 POST 及成功判定，不执行原页的刷新逻辑。
  async function postForm(path, data) {
    if (typeof window.jQuery?.ajax === 'function') {
      return new Promise((resolve, reject) => {
        window.jQuery.ajax({
          url: path,
          type: 'POST',
          global: false,
          data,
          dataType: 'json',
          success: resolve,
          error: () => reject(new Error('未收到有效结果，请先核对后台，避免重复提交'))
        });
      });
    }
    const response = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
      body: new URLSearchParams(data)
    });
    if (!response.ok) throw new Error('HTTP ' + response.status + '，请核对后台');
    return response.json();
  }

  function addEntry(data) {
    const row = document.createElement('div');
    row.className = 'entry';
    if (data.imported) row.dataset.imported = '1';
    row.innerHTML = `
      <div class="entry-head">
        <label><span>ID</span><input inputmode="numeric" aria-label="剧或集 ID" placeholder="剧或集 ID" autocomplete="off"></label>
        <span class="ep" aria-label="链接中的集数"></span>
        <textarea class="link" rows="1" aria-label="资源链接" spellcheck="false"
                  placeholder="粘贴资源链接，连续集需要包含 ep 参数"></textarea>
        <select aria-label="资源类型"></select>
        <button class="confirm">确认</button>
        ${removeIcon}
      </div>
      <div class="outcome" role="status"></div>`;
    entries.append(row);
    const id = row.querySelector('input');
    const link = row.querySelector('.link');
    const type = row.querySelector('select');
    const send = row.querySelector('.confirm');
    const outcome = row.querySelector('.outcome');
    const remove = row.querySelector('.remove');
    remove.onclick = () => {
      if (inFlight.has(row)) return;
      row.remove();
      feedback.textContent = '';
      summary();
    };
    for (const key of types) type.add(new Option(key.toUpperCase(), key));
    id.value = data.anime_id;
    link.value = data.link;
    type.value = data.atype;

    let pendingEpisode = '';
    function episodeKey(issue) {
      return JSON.stringify([id.value, link.value, type.value, issue]);
    }

    function validateType(edited = false) {
      const detected = detectLinkType(link.value.trim());
      const mismatch = !matchesType(detected, type.value);
      type.classList.toggle('type-mismatch', mismatch);
      type.title = mismatch ? `链接识别为 ${detected.toUpperCase()}，当前选择为 ${type.value.toUpperCase()}` : '';
      const issue = checkEpisode(row);
      const warning = issue && link.value.trim();
      row.toggleAttribute('data-wrong-ep', Boolean(warning));
      outcome.textContent = [warning ? issue : '', mismatch ? '链接类型与选择不符' : ''].filter(Boolean).join(' · ');
      if (edited || pendingEpisode !== episodeKey(issue)) pendingEpisode = '';
      if (pendingEpisode) outcome.textContent += '。再次点击将按当前链接提交';
      if (!inFlight.has(row) && !row.hasAttribute('data-done')) {
        send.textContent = pendingEpisode ? '仍提交' : '确认';
      }
      send.disabled = inFlight.has(row) || mismatch || row.hasAttribute('data-done');
      return !mismatch;
    }

    function update(fromLink = false) {
      const ep = episode(link.value.trim());
      row.querySelector('.ep').textContent = ep ? 'EP ' + ep.digits : '—';
      if (fromLink) {
        const detected = detectLinkType(link.value.trim());
        if (!matchesType(detected, type.value)) type.value = detected;
      }
      validateType(true);
      fitLink(link);
    }
    row.refreshEpisode = validateType;
    id.oninput = () => { feedback.textContent = ''; validateType(true); };
    update(true);
    link.oninput = () => {
      feedback.textContent = outcome.textContent = '';
      update(true);
    };
    type.onchange = () => {
      feedback.textContent = '';
      validateType(true);
    };

    send.onclick = async () => {
      if (inFlight.has(row) || row.hasAttribute('data-done')) return;
      if (!validateType()) return;
      let params;
      try {
        params = getEntry(row, true);
        const duplicate = [...entries.children].some(other => other !== row &&
          other.querySelector('input').value.trim() === params.anime_id &&
          other.querySelector('select').value === params.atype);
        if (duplicate) throw new Error('列表中有相同 ID 和类型，请核对');
      } catch (error) {
        outcome.textContent = error.message;
        return;
      }
      const issue = checkEpisode(row);
      if (issue && pendingEpisode !== episodeKey(issue)) {
        pendingEpisode = episodeKey(issue);
        validateType();
        return;
      }
      pendingEpisode = '';
      inFlight.add(row);
      row.setAttribute('data-busy', '');
      send.disabled = remove.disabled = true;
      id.disabled = link.readOnly = type.disabled = true;
      send.textContent = '提交中';
      outcome.textContent = '';
      updateListControls();
      try {
        const result = await postForm('/anikai_update/', params);
        if (String(result?.status) !== '200') {
          outcome.textContent = '提交失败 · ' + (result?.msg || '请核对后台返回结果');
          return;
        }
        row.setAttribute('data-done', '');
        // 成功时只改变本行按钮，不显示后台返回的提示文本。
      } catch {
        outcome.textContent = '结果未确认，请先核对后台，避免重复提交';
      } finally {
        row.removeAttribute('data-busy');
        const done = row.hasAttribute('data-done');
        id.disabled = link.readOnly = type.disabled = done;
        remove.disabled = false;
        send.disabled = done;
        markButton(send, done, '确认');
        inFlight.delete(row);
        updateListControls();
      }
    };
  }

  ui.querySelectorAll('[data-more]').forEach(button => {
    button.onclick = () => extend(Number(button.dataset.more));
  });
  find('#new-entry').onclick = () => {
    resetEntries(false);
    entries.querySelector('input').focus();
  };
  readPage.onclick = () => resetEntries(true);
  find('#reset-list').onclick = () => resetEntries(false);

  // 动漫集入库：剧 ID 共用，集数与提交状态独立。
  const series = find('#series-id');
  const lookup = find('#lookup');
  const seriesName = find('#series-name');
  const epsList = find('#eps-list');
  const epsError = find('#eps-error');
  const resetEps = find('#eps-reset');
  const validNum = value => /^[1-9]\d*$/.test(value);
  let revision = 0;
  let lookingUp = false;
  let known = null;
  let latest = 0;
  let title = '';
  const nextEp = find('#next-ep');

  function updateSeriesLabel() {
    seriesName.hidden = Boolean(currentAnime?.name && currentAnime.uid === series.value.trim()
      && seriesName.textContent === currentAnime.name);
  }
  new MutationObserver(updateSeriesLabel).observe(seriesName, { childList:true, characterData:true, subtree:true });
  function renderStats() {
    lookup.textContent = '刷新';
    seriesName.textContent = title;
    find('#eps-stats').textContent = '已入库 ' + known.size + ' 集' +
      (latest ? ' · 最新第 ' + latest + ' 集' : '');
    nextEp.disabled = false;

  }

  nextEp.onclick = () => {
    if (!known) return;
    const fields = [...epsList.querySelectorAll('input')];
    const used = new Set(fields.map(el => el.value.trim()));
    let n = latest + 1;
    while (used.has(String(n)) && Number.isSafeInteger(n)) n++;
    if (!Number.isSafeInteger(n)) return;
    addEpisode(String(n));
    epsError.textContent = '';
    updateEpsList();
    epsList.lastElementChild.scrollIntoView({ block: 'nearest' });
  };

  function updateEpsList() {
    const count = epsList.childElementCount;
    find('#eps-count').textContent = '剧集列表 · ' + count + ' 集';
    const busy = !!epsList.querySelector('[data-busy]');
    resetEps.disabled = busy;
    lookup.disabled = busy || lookingUp;
    series.readOnly = busy;
  }

  series.oninput = () => {
    stopReading();
    offer('#use-series', '使用剧', currentAnime?.uid && series.value !== currentAnime.uid ? currentAnime.uid : '');
    lookup.textContent = '查询';
    find('#eps-source').open = false;
    revision++;
    known = null;
    nextEp.disabled = true;
    seriesName.textContent = epsError.textContent = '';
    find('#eps-stats').textContent = '';
    find('#eps-source').hidden = true;
    epsList.replaceChildren();
    updateEpsList();
  };

  lookup.onclick = async () => {
    const uid = series.value.trim();
    if (!validNum(uid)) {
      epsError.textContent = '请输入有效的剧 ID';
      return;
    }
    stopReading();
    const current = revision;
    lookingUp = true;
    updateEpsList();
    find('#eps-stats').textContent = '';
    find('#eps-source').hidden = true;
    known = null;
    nextEp.disabled = true;
    epsError.textContent = '';
    seriesName.textContent = '查询中…';
    try {
      const anime = currentAnime?.uid === uid && currentAnime.name ? {title: currentAnime.name} : await lookupAnime(uid);
      if (current !== revision) return;
      title = anime.title || anime.japanese || '未返回动漫名';
      seriesName.textContent = title;
      const data = await request('/get_anime_sseps_detail_data/', { id: uid });
      if (current !== revision) return;
      if (!Array.isArray(data.data) || data.data.some(x =>
          String(x.anime_id) !== uid || !/^\d+$/.test(x.eps_num) || !Number.isSafeInteger(Number(x.eps_num)))) {
        throw new Error('无法准确识别剧集，请核对后台');
      }
      known = new Set(data.data.map(x => String(Number(x.eps_num))));
      latest = data.data.reduce((max, x) => Math.max(max, Number(x.eps_num)), 0);
      showExisting(data.data);
      renderStats();
    } catch (error) {
      if (current === revision) {
        if (seriesName.textContent === '查询中…') seriesName.textContent = '';
        epsError.textContent = error.message;
      }
    } finally {
      lookingUp = false;
      updateEpsList();
    }
  };

  function addEpisode(number) {
    const row = document.createElement('div');
    row.className = 'eps-row';
    row.innerHTML = `
      <div class="eps-line">
        <label>第<input inputmode="numeric" aria-label="集数">集</label>
        <button class="confirm">入库</button>
        ${removeIcon}
      </div>
      <div class="eps-error" role="status"></div>`;
    epsList.append(row);
    const num = row.querySelector('input');
    const send = row.querySelector('.confirm');
    const remove = row.querySelector('.remove');
    const error = row.querySelector('.eps-error');
    num.value = number;
    num.oninput = () => { error.textContent = epsError.textContent = ''; };
    remove.onclick = () => {
      row.remove();

      epsError.textContent = '';
      updateEpsList();
    };
    send.onclick = async () => {
      if (send.disabled) return;
      if (lookingUp) return void (error.textContent = '请等待查询完成');
      const anime_id = series.value.trim();
      const eps_num = num.value.trim();
      epsError.textContent = error.textContent = '';
      if (!validNum(anime_id)) return void (epsError.textContent = '请输入有效的剧 ID');
      if (!validNum(eps_num)) return void (error.textContent = '集数请填正整数');
      if (known?.has(eps_num)) return void (error.textContent = '该集已入库');
      if ([...epsList.querySelectorAll('input')].some(el => el !== num && el.value.trim() === eps_num)) {
        error.textContent = '列表中集数重复';
        return;
      }
      row.setAttribute('data-busy', '');
      send.disabled = num.disabled = remove.disabled = true;
      send.textContent = '提交中';
      updateEpsList();
      let done = false;
      try {
        const result = await postForm('/anime_eps_db_insert/', { anime_id, eps_num });
        done = String(result?.status) === '200';
        if (done && known) {
          known.add(eps_num);
          latest = Math.max(latest, Number(eps_num));
          renderStats();
        }
        if (!done) error.textContent = result?.msg || '入库失败';
      } catch {
        error.textContent = '结果未确认，请核对后台后再试';
      } finally {
        row.removeAttribute('data-busy');
        send.disabled = num.disabled = done;
        remove.disabled = false;
        markButton(send, done, '入库');
        updateEpsList();
      }
    };
  }

  function showExisting(records) {
    const box = find('#existing');
    box.replaceChildren();
    for (const item of records) {
      if (!validNum(String(item.id))) continue;
      const label = document.createElement('span');
      label.textContent = '第 ' + item.eps_num + ' 集 · ' + item.id;
      box.append(label);
    }
    find('#eps-source').hidden = !box.childElementCount;
  }

  let initialized = false;
  let watcher;
  let timer;

  function stopReading() {
    watcher?.disconnect();
    clearTimeout(timer);
  }

  function initDetail() {
    if (initialized || !detailPage()) return;
    initialized = true;
    const uid = new URLSearchParams(location.search).get('id');
    series.value = uid;
    lookup.textContent = '刷新';
    if (readDetail(uid)) return;
    seriesName.textContent = '等待页面加载剧集…';
    watcher = new MutationObserver(() => {
      if (readDetail(uid)) stopReading();
    });
    watcher.observe(document.body, {childList: true, subtree: true});
    timer = setTimeout(() => {
      stopReading();
      seriesName.textContent = '未读到剧集，请点击刷新';
    }, 12000);
  }

  function readDetail(uid) {
    const records = [];
    for (const table of document.querySelectorAll('table')) {
      const headers = [...(table.rows[0]?.cells || [])].map(c => c.textContent.replace(/\s/g, ''));
      const i = headers.indexOf('集ID'), n = headers.indexOf('集数');
      if (i < 0 || n < 0) continue;
      for (const row of [...table.rows].slice(1)) {
        const id = row.cells[i]?.textContent.trim();
        const eps_num = row.cells[n]?.textContent.trim();
        if (validNum(id) && /^\d+$/.test(eps_num)) records.push({id, eps_num});
      }
      if (records.length) break;
    }
    if (!records.length) return false;
    epsError.textContent = '';
    title = (currentAnime?.uid === uid && currentAnime.name) || document.body.innerText.match(/标题[：:]\s*([^\n]+)/)?.[1]?.trim() || '剧 ID ' + uid;
    known = new Set(records.map(r => String(Number(r.eps_num))));
    latest = records.reduce((max, r) => Math.max(max, Number(r.eps_num)), 0);
    showExisting(records);
    renderStats();
    find('#eps-stats').textContent = '当前页面 · ' + find('#eps-stats').textContent;
    return true;
  }

  find('#manual').onclick = () => {
    addEpisode('');
    updateEpsList();
    epsList.lastElementChild.querySelector('input').focus();
  };
  resetEps.onclick = () => {
    epsList.replaceChildren();
    epsError.textContent = '';
    updateEpsList();
  };
  updateEpsList();

  const jumpId = find('#jump-id');
  const jumpGo = find('#jump-go');
  const message = find('#jump-status');
  const result = find('#jump-result');
  const recent = find('#recent');
  const history = new Map();
  let token = 0;

  let currentAnime = null;
  let restoring = false;
  let importedAnime = null;
  const compact = find('#compact');

  function setCompact(small) {
    find('#jump').classList.toggle('small', small);
    compact.textContent = small ? '⌄' : '⌃';
    compact.title = small ? '展开动漫信息' : '收起动漫信息';
    compact.setAttribute('aria-label', compact.title);
    compact.setAttribute('aria-expanded', String(!small));
  }
  compact.onclick = () => setCompact(!find('#jump').classList.contains('small'));

  function renderIds(uid, eid, num) {
    const meta = find('#jump-meta');
    meta.replaceChildren();
    for (const [label, value] of [['剧 ID', uid], ['集 ID', eid]]) {
      if (!value) continue;
      const button = document.createElement('button');
      const text = label + ' ' + value;
      button.textContent = text;
      button.title = '复制' + label;
      button.onclick = async () => {
        try {
          if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
          else {
            const temp = document.createElement('textarea');
            temp.value = value;
            temp.style.cssText = 'position:fixed;top:0;opacity:0';
            document.body.append(temp);
            try {
              temp.select();
              if (!document.execCommand('copy')) throw new Error();
            } finally { temp.remove(); }
          }
          button.textContent = '已复制 ✓';
          setTimeout(() => button.textContent = text, 1100);
        } catch { message.textContent = '请手动复制 ' + value; }
      };
      meta.append(button);
    }
    if (num) meta.append('第 ' + num + ' 集');
  }

  function offer(selector, label, value) {
    const button = find(selector);
    button.hidden = !value;
    button.textContent = value ? label + ' ' + value : '';
    if (selector === '#use-series' || selector === '#use-seed') {
      const field = selector === '#use-series' ? series : seedId;
      const different = Boolean(value && field.value.trim());
      field.toggleAttribute('data-other-id', different);
      field.title = different ? '此处保留了原 ID，提交时以输入框为准' : '';
      if (different) button.textContent = '切换到 ' + value;
    }
  }

  function syncSeed() {
    const eid = currentAnime?.eid;
    if (eid && !seedId.value && !seedLink.value && !seedForm.dataset.busy) {
      seedId.value = eid;
      renderSeed();
    }
    offer('#use-seed', '使用集', eid && seedId.value !== eid ? eid : '');
  }
  find('#use-seed').onclick = () => {
    if (!currentAnime?.eid || seedForm.dataset.busy) return;
    seedId.value = currentAnime.eid;
    seedForm.oninput();
    syncSeed();
  };

  function syncSeries() {
    const uid = currentAnime?.uid;
    if (!series.value && !epsList.childElementCount) {
      if (uid && (!detailPage() || new URLSearchParams(location.search).get('id') !== uid)) {
        series.value = uid;
        seriesName.textContent = currentAnime.name;
      } else initDetail();
    } else if (series.value && !known && !epsList.childElementCount && !lookingUp &&
        detailPage() && new URLSearchParams(location.search).get('id') === series.value) {
      if (initialized) readDetail(series.value);
      else initDetail();
    }
    offer('#use-series', '使用剧', uid && series.value !== uid ? uid : '');
  }
  find('#use-series').onclick = () => {
    if (!currentAnime || lookingUp || series.readOnly) return;
    if (epsList.childElementCount) {
      epsError.textContent = '当前剧仍有入库行，请处理并清空列表后再切换';
      return;
    }
    series.oninput();
    series.value = '';
    initialized = false;
    syncSeries();
  };

  function syncContext() {
    verified = currentAnime?.name ? currentAnime.uid : '';
    checkError.textContent = '';
    find('#check-number').textContent = verified ? '当前剧 ID · ' + verified :
      currentAnime ? '未获取到剧名，请重新查询' : '查询动漫后可做索引或添加到专题';
    indexAction.disabled = !verified || indexed.has(verified);
    markButton(indexAction, indexed.has(verified), '做索引');
    refreshTopics();
    offer('#alias-current', '加入剧', currentAnime?.uid);
    offer('#resource-current', currentAnime?.eid ? '加入集' : '加入剧', currentAnime?.eid || currentAnime?.uid);
    offer('#use-seed', '使用集', currentAnime?.eid && seedId.value !== currentAnime.eid ? currentAnime.eid : '');
    offer('#use-series', '使用剧', currentAnime?.uid && series.value !== currentAnime.uid ? currentAnime.uid : '');
    updateSeriesLabel();
    if (restoring || !currentAnime) return;
    if (!find('#quick-tools').hidden) syncSeed();
    if (!find('#eps-panel').hidden) syncSeries();
  }

  find('#alias-current').onclick = () => {
    const uid = currentAnime?.uid;
    if (!uid) return;
    const fields = [...rows.querySelectorAll('.id')];
    const input = fields.find(el => el.value.trim() === uid) ||
      fields.find(el => !el.value && !el.disabled) || addRow(uid);
    input.value = uid;
    countRows();
    input.focus();
  };

  find('#resource-current').onclick = () => {
    const target = currentAnime?.eid || currentAnime?.uid;
    if (!target || inFlight.size) return;
    const list = [...entries.children];
    let row = list.find(item => item.querySelector('input').value.trim() === target);
    if (!row) {
      row = list.find(item => !item.querySelector('input').value && !item.querySelector('.link').value);
      if (row) {
        const field = row.querySelector('input');
        field.value = target;
        field.oninput();
      } else {
        addEntry({ anime_id:target, link:'', atype:'sub' });
        row = entries.lastElementChild;
      }
      summary();
    }
    row.querySelector('.link').focus();
  };

  function showImport(anime) {
    importedAnime = anime?.id && validNum(String(anime.id)) ? {uid:String(anime.id), name:anime.title || ''} : null;
    find('#use-import').hidden = !importedAnime;
    find('#use-import').textContent = '使用该剧';
  }
  find('#use-import').onclick = () => {
    if (!importedAnime || jumpId.readOnly) return;
    if (importedAnime.name) navigateSeries(importedAnime.uid, { ...importedAnime, episode:false });
    else {
      jumpId.value = importedAnime.uid;
      jumpGo.click();
    }
  };

  function resetJump() {
    currentAnime = null;
    setCompact(false);
    compact.hidden = true;
    renderRecent();
    syncContext();
    stopHighlight();
    token++;
    result.hidden = true;
    message.textContent = '';
    message.removeAttribute('data-error');
    jumpGo.disabled = false;
  }

  let stopHighlight = () => {};
  function locateEpisode(id, info) {
    stopHighlight();
    if (!detailPage() || new URLSearchParams(location.search).get('id') !== info.uid) return;
    const target = info.episode ? id : id.split('_')[1];
    if (!validNum(target)) return;
    let marked;
    const observer = new MutationObserver(locate);
    const timer = setTimeout(() => {
      observer.disconnect();
      if (!marked) message.textContent = '当前剧集表未找到集 ID ' + target;
    }, 10000);
    function locate() {
      const match = episodeTable().get(target);
      if (!match || match.row === marked) return;
      marked?.removeAttribute('data-young-hit');
      marked = match.row;
      marked.setAttribute('data-young-hit','');
      marked.scrollIntoView({block:'center',inline:'nearest'});
      renderIds(info.uid, target, match.num);
    }
    if (!document.getElementById('young-row-style')) {
      const style = document.createElement('style');
      style.id = 'young-row-style';
      style.textContent = 'tr[data-young-hit]>td { background-color:#fff3cd!important } tr[data-young-hit]>td:first-child { box-shadow:inset 4px 0 #c69a39; font-weight:700 }';
      document.head.append(style);
    }
    observer.observe(document.body,{childList:true,subtree:true});
    locate();
    stopHighlight = () => {
      observer.disconnect();
      clearTimeout(timer);
      marked?.removeAttribute('data-young-hit');
    };
  }

  function displayJump(id, info) {
    const { uid, name, episode } = info;
    resetJump();
    jumpId.value = id;
    find('#jump-title').textContent = name || '剧 ID ' + uid;
    currentAnime = { ...info, id, eid: episode ? id : id.split('_')[1] || '' };
    if (!validNum(currentAnime.eid)) currentAnime.eid = '';
    renderIds(uid, currentAnime.eid);
    find('#jump-title').title = name || uid;
    find('#compact').hidden = false;
    syncContext();
    find('#watch').href = 'https://www.animefunny.com/anime/' + uid;
    const query = encodeURIComponent((name || '').trim());
    find('#rean').href = 'https://reanime.cz/search?q=' + query;
    find('#nyaa').href = 'https://nyaa.si/?f=0&c=0_0&q=' + query;
    find('#rean').hidden = find('#nyaa').hidden = !query;
    result.hidden = false;
    history.delete(id);
    history.set(id, info);
    if (history.size > 5) history.delete(history.keys().next().value);
    renderRecent();
    locateEpisode(id, info);
  }

  function renderRecent() {
    recent.replaceChildren('最近查询 ');
    for (const [key, record] of [...history].reverse()) {
      const button = document.createElement('button');
      button.textContent = key.includes('_') ? key : (record.episode ? '集 ' : '剧 ') + key;
      button.title = record.name || record.uid;
      button.onclick = () => navigateSeries(key, record);
      button.classList.toggle('active', currentAnime?.id === key);
      recent.append(button);
    }
    const onCurrentPage = currentAnime && detailPage() &&
      new URLSearchParams(location.search).get('id') === currentAnime.uid;
    recent.hidden = !history.size || (history.size === 1 && !!onCurrentPage);
  }

  async function findSeries(uid) {
    try {
      const item = await lookupAnime(uid);
      return { uid, name: item.title || item.japanese || '', episode: false };
    } catch (error) {
      if (error.message === '未找到该 ID') return null;
      throw error;
    }
  }

  jumpId.oninput = resetJump;
  jumpId.onkeydown = event => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      jumpGo.click();
    }
  };
  find('#jump-clear').onclick = () => {
    if (jumpId.readOnly) return;
    jumpId.value = '';
    resetJump();
    jumpId.focus();
  };
  jumpGo.onclick = async () => {
    resetJump();
    const raw = jumpId.value.trim();
    const [id] = raw.split('_');
    const current = token;
    try {
      if (!/^[1-9]\d*(?:_.*)?$/.test(raw)) throw new Error('请输入 ID 或 剧ID_集ID');
      if (raw.includes('_')) {
        jumpGo.disabled = true;
        message.textContent = '正在查询剧 ID ' + id;
        const info = await findSeries(id);
        if (!info) throw new Error('未找到该剧 ID');
        if (current === token) navigateSeries(raw, info);
        return;
      }
      jumpGo.disabled = true;
      message.textContent = '正在识别 ID…';
      const seriesFirst = /^3\d{6}$/.test(id);
      let info = seriesFirst ? await findSeries(id) : null;
      if (current !== token) return;
      if (!info) {
        const data = await postForm('/search_anime_by_vid/', { vid: id });
        if (current !== token) return;
        const uid = String(data?.anime_id);
        if (String(data?.status) === '200' && validNum(uid)) {
          const anime = await findSeries(uid).catch(() => null);
          info = { uid, name: anime?.name || '', episode: true };
        } else if (!seriesFirst) {
          info = await findSeries(id);
        }
      }
      if (!info) throw new Error('没有找到对应的动漫，请核对 ID');
      if (current === token) navigateSeries(id, info);
    } catch (error) {
      if (current !== token) return;
      jumpGo.disabled = false;
      message.setAttribute('data-error', '');
      message.textContent = error.message;
    }
  };

  // 只为本标签页这一次导航保存快照，恢复时不调用查询或写入接口。
  const transfer = 'young.alias.jump.v1';

  function navigateSeries(id, info) {
    if (!validNum(info.uid)) return;
    if (jumpId.readOnly) return;
    if (inFlight.size || ui.querySelector('[data-saving],[data-busy],.query:disabled') || lookingUp) {
      jumpGo.disabled = false;
      message.textContent = '还有操作正在进行，请完成后再切换动漫';
      return;
    }
    displayJump(id, info);
    if (detailPage() && new URLSearchParams(location.search).get('id') === info.uid) return;
    const state = snapshotPanels(id, info);
    try {
      sessionStorage.setItem(transfer, JSON.stringify(state));
      location.assign('/anime_detail_sseps/?id=' + info.uid);
    } catch {
      message.textContent = '无法暂存当前列表，已保留本页';
    }
  }

  function snapshotPanels(id, info) {
    return {
      time: Date.now(), id, info,
      active: find('[role=tab][aria-selected=true]')?.id,
      small: find('#jump').classList.contains('small'), importedAnime,
      reanime: {
        link: reanimeLink.value, done: reanimeDone, message: reanimeResult.textContent,
        error: reanimeResult.hasAttribute('data-error')
      },
      seed: { ...seedData(), done: seedDone, error: seedPending ? '' : seedStatus.textContent },
      check: {
        verified, indexes:[...indexed], added:[...added], error: checkError.textContent

      }, recent: [...history],
      common: common.value, ids: ids.value,
      aliases: [...rows.children].map(row => row.snapshot()),
      resources: [...entries.children].map(row => ({
        anime_id: row.querySelector('input').value,
        link: row.querySelector('.link').value,
        atype: row.querySelector('select').value,
        imported: row.hasAttribute('data-imported'), done: row.hasAttribute('data-done')
      })),
      series: series.value, name: seriesName.textContent, title,
      known: known && [...known], latest, stats: find('#eps-stats').textContent,
      existing: [...find('#existing').children].map(node => node.textContent),
      episodes: [...epsList.children].map(row => ({
        number: row.querySelector('input').value, done: row.querySelector('.confirm').hasAttribute('data-checked')
      }))
    };
  }

  function navigateFromCheck(topic = '') {
    const path = topic ? '/zlist_detail/?id=' + topic : '/anime_detail_sseps/?id=' + verified;
    if (!topic && location.pathname + location.search === path) return;
    if (inFlight.size || ui.querySelector('[data-saving],[data-busy],.query:disabled') || lookingUp) {
      checkError.textContent = '其他操作进行中，已暂停跳转';
      return;
    }
    try {
      const state = snapshotPanels(jumpId.value, result.hidden ? null : history.get(jumpId.value.trim()));
      state.topic = topic;
      state.checkTarget = topic || verified;
      sessionStorage.setItem(transfer, JSON.stringify(state));
      location.assign(path);
    } catch {
      checkError.textContent += ' 无法保存当前数据，已留在本页';
    }
  }

  function resumeJump() {
    const raw = sessionStorage.getItem(transfer);
    if (!raw) return;
    const s = JSON.parse(raw);
    if (s.topic ? location.pathname !== '/zlist_detail/' : !detailPage()) return;
    sessionStorage.removeItem(transfer);
    if (Date.now() - s.time > 120000 || (s.checkTarget || s.topic || s.info?.uid) !== new URLSearchParams(location.search).get('id')) return;
    for (const [key, item] of s.recent) history.set(key, item);
    restoring = true;
    find('#launch').click();
    const name = document.body.innerText.match(/标题[：:]\s*([^\n]+)/)?.[1]?.trim();
    if (!s.checkTarget && !s.topic && s.info && !s.info.name && name) s.info.name = name;
    if (s.info) displayJump(s.id, s.info);
    else {
      jumpId.value = s.id;
      renderRecent();
    }
    if (s.reanime) {
      reanimeLink.value = s.reanime.link;
      reanimeDone = s.reanime.done;
      reanimeResult.textContent = s.reanime.message;
      reanimeResult.toggleAttribute('data-error', s.reanime.error);
      renderReanime();
      if (s.importedAnime) showImport({id:s.importedAnime.uid, title:s.importedAnime.name});
    }
    if (s.seed) {
      seedId.value = s.seed.eps_id;
      seedLink.value = s.seed.link;
      seedType.value = s.seed.v_type;
      seedDone = s.seed.done;
      seedStatus.textContent = s.seed.error;
      renderSeed();
    }
    if (s.check) {
      s.check.added.forEach(key => added.add(key));
      for (const uid of s.check.indexes || []) indexed.add(uid);
    }

    common.value = s.common;
    ids.value = s.ids;
    rows.replaceChildren();
    s.aliases.forEach(a => addRow(a.id, a));
    countRows();
    for (const data of s.resources) {
      addEntry(data);
      const row = entries.lastElementChild;
      if (data.imported) row.dataset.imported = '1';
      if (data.done) {
        row.dataset.done = '1';
        row.querySelector('input').disabled = row.querySelector('select').disabled = true;
        row.querySelector('.link').readOnly = true;
        const button = row.querySelector('.confirm');
        button.disabled = true;
        markButton(button, true, '确认');
      }
    }
    if (s.resources.length) summary();
    if (s.series || s.episodes.length) {
      initialized = true;
      series.value = s.series;
      seriesName.textContent = s.name;
      title = s.title;
      latest = s.latest;
      known = s.known && new Set(s.known);
      if (known) renderStats();
      find('#eps-stats').textContent = s.stats;
      for (const value of s.existing) {
        const span = document.createElement('span');
        span.textContent = value;
        find('#existing').append(span);
      }
      find('#eps-source').hidden = !s.existing.length;
      for (const ep of s.episodes) {
        addEpisode(ep.number);
        if (ep.done) {
          const row = epsList.lastElementChild;
          const button = row.querySelector('.confirm');
          button.disabled = row.querySelector('input').disabled = true;
          markButton(button, true, '入库');
        }
      }
      updateEpsList();
    }
    restoring = false;
    syncContext();
    if (s.check && s.check.verified === verified) checkError.textContent = s.check.error;
    if (currentAnime && s.small) setCompact(true);
    selectTab(tabButtons.find(b => b.id === s.active) || find('#tab-check'));
  }
  function pageTitle() {
    return document.body.innerText.match(/(?:^|\n)\s*标题[：:][ \t]*([^\n]+)/)?.[1]?.trim();
  }

  function acceptLookup() {
    const match = /^#young-lookup=([a-f0-9-]{36})$/.exec(location.hash);
    if (!match || (!detailPage() && location.pathname !== '/z_list_manage/')) return;
    const key = prefix + match[1];
    const item = GM_getValue(key, null);
    GM_deleteValue(key);
    window.history.replaceState(window.history.state, '', location.pathname + location.search);
    if (!item || item.expires < Date.now() || !/^[1-9]\d{0,15}(?:_.*)?$/.test(item.id)) return;
    jumpId.value = item.id;
    find('#launch').click();
    const uid = directSeries(item.id);
    if (!detailPage() || !uid) {
      jumpGo.click();
      return;
    }
    if (new URLSearchParams(location.search).get('id') !== uid) return;
    const current = token;
    const name = pageTitle();
    if (name) {
      displayJump(item.id, { uid, name, episode: false });
      return;
    }
    message.textContent = '正在读取剧集标题…';
    // 给异步渲染留出时间，只有缺少标题时才回退到原查询逻辑。
    setTimeout(() => {
      if (current !== token || jumpId.value !== item.id) return;
      const title = pageTitle();
      if (title) displayJump(item.id, { uid, name: title, episode: false });
      else jumpGo.click();
    }, 1500);
  }
  if (detailPage()) {
    let timer;
    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        for (const row of entries.children) {
          if (!row.hasAttribute('data-done') && !row.hasAttribute('data-busy')) row.refreshEpisode?.();
        }
      }, 120);
    });
    observer.observe(document.body, { childList:true, subtree:true });
  }
  const reanimeForm = find('#reanime-form');
  const reanimeLink = find('#reanime-link');
  const reanimeSend = find('#reanime-send');
  const reanimeResult = find('#reanime-result');
  let reanimeDone = false;

  function renderReanime() {
    reanimeSend.disabled = reanimeDone || !reanimeLink.value.trim();
    markButton(reanimeSend, reanimeDone, '入库');
  }

  reanimeLink.oninput = () => {
    reanimeDone = false;
    showImport(null);
    reanimeResult.textContent = '';
    reanimeResult.removeAttribute('data-error');
    renderReanime();
  };

  reanimeSend.onclick = async () => {
    if (reanimeSend.disabled || reanimeForm.dataset.busy) return;
    const link = reanimeLink.value.trim();
    if (!/^https?:\/\/\S+$/i.test(link) || !reanimeLink.validity.valid) {
      reanimeResult.setAttribute('data-error', '');
      reanimeResult.textContent = '请粘贴完整的动漫链接';
      return;
    }
    reanimeForm.dataset.busy = '1';
    reanimeLink.readOnly = reanimeSend.disabled = true;
    reanimeSend.textContent = '入库中…';
    reanimeResult.textContent = '';
    try {
      const response = await postForm('/anikai_db_insert/', { link });
      reanimeDone = String(response?.status) === '200';
      if (reanimeDone) {
        const anime = response.data;
        showImport(anime);
        reanimeResult.textContent = [anime?.title, anime?.id ? '剧 ID ' + anime.id : '']
          .filter(Boolean).join(' · ');
      } else {
        reanimeResult.textContent = response?.msg || '入库失败，请核对链接';
      }
    } catch {
      reanimeResult.textContent = '未确认入库结果，请先核对后台，避免重复提交';
    } finally {
      delete reanimeForm.dataset.busy;
      reanimeLink.readOnly = false;
      reanimeResult.toggleAttribute('data-error', !reanimeDone);
      renderReanime();
    }
  };

  const seedForm = find('#seed-form');
  const seedId = find('#seed-id');
  const seedLink = find('#seed-link');
  const seedType = find('#seed-type');
  const seedSend = find('#seed-send');
  const seedStatus = find('#seed-status');
  let seedDone = false;
  let seedPending = '';

  function detectSeedType(link) {
    if (!/^magnet:\?/i.test(link)) return '';
    const params = new URLSearchParams(link.slice(link.indexOf('?') + 1));
    const parts = [];
    for (const [key, value] of params) {
      if (/^(dn|lang|language|type|v_type|title|name)$/i.test(key)) parts.push(value);
    }
    let label = parts.join(' ');
    try { label = decodeURIComponent(label); } catch {}
    const sub = /(?:^|[^a-z0-9])(?:multi|eng|soft|hard)?sub(?:s|bed|titles?)?(?![a-z0-9])/i.test(label);
    const dub = /(?:^|[^a-z0-9])(?:multi|eng)?dub(?:s|bed)?(?![a-z0-9])/i.test(label);
    return sub === dub ? '' : sub ? '3' : '4';
  }

  function seedData() {
    return { eps_id: seedId.value.trim(), link: seedLink.value.trim(), v_type: seedType.value };
  }

  function renderSeed() {
    const data = seedData();
    const valid = validNum(data.eps_id) && data.link && !/[\r\n]/.test(data.link) && data.v_type;
    seedSend.disabled = seedDone || !valid;
    markButton(seedSend, seedDone, '下发');
    if (seedDone) seedSend.setAttribute('aria-label', '任务已下发');
  }

  seedForm.oninput = event => {
    seedPending = '';
    seedDone = false;
    offer('#use-seed', '使用集', currentAnime?.eid && seedId.value !== currentAnime.eid ? currentAnime.eid : '');
    if (event?.target === seedLink) {
      const detected = detectSeedType(seedLink.value.trim());
      if (detected) seedType.value = detected;
    }
    const data = seedData();
    seedStatus.textContent = data.eps_id && !validNum(data.eps_id) ? '请输入有效的集 ID'
      : /[\r\n]/.test(data.link) ? '每次只能下发一条链接' : '';
    renderSeed();
  };

  seedSend.onclick = async () => {
    if (seedSend.disabled || seedForm.dataset.busy) return;
    const data = seedData();
    const detected = detectSeedType(data.link);
    const key = JSON.stringify(data);
    if (detected && detected !== data.v_type && seedPending !== key) {
      seedPending = key;
      const inferred = detected === '3' ? 'SUB' : 'DUB';
      const chosen = seedType.selectedOptions[0].textContent;
      seedStatus.textContent = '链接标注为 ' + inferred + '，当前选择 ' + chosen + '。再次点击将按 ' + chosen + ' 下发。';
      markButton(seedSend, false, '确认下发');
      return;
    }
    seedPending = '';
    seedForm.dataset.busy = '1';
    seedId.readOnly = seedLink.readOnly = seedType.disabled = seedSend.disabled = true;
    seedSend.textContent = '下发中…';
    seedStatus.textContent = '';
    try {
      const response = await postForm('/mkv_anime_task/', data);
      seedDone = String(response?.status) === '200';
      if (!seedDone) seedStatus.textContent = response?.msg || '下发失败，请核对参数';
    } catch {
      seedStatus.textContent = '结果未确认，请核对任务后再试';
    } finally {
      delete seedForm.dataset.busy;
      seedId.readOnly = seedLink.readOnly = seedType.disabled = false;
      renderSeed();
    }
  };

  const indexed = new Set();
  const checkQuery = jumpGo;
  const checkResult = find('#check-result');
  const indexAction = find('#index-action');
  const checkError = find('#check-error');
  let verified = '';

  const topics = find('#topics');
  const added = new Set();
  const topicButtons = [];
  function refreshTopics() {
    const locked = !verified || !!checkResult.dataset.busy;
    topics.querySelectorAll('.clear-topic').forEach(b => b.disabled = checkQuery.disabled || !!checkResult.dataset.busy || b.textContent === '✓');
    topics.querySelectorAll('.view-topic').forEach(b => b.disabled = checkQuery.disabled || !!checkResult.dataset.busy);
    for (const button of topicButtons) {
      const done = added.has(verified + '_' + button.dataset.topic);
      button.disabled = done || locked;
      markButton(button, done, '添加');
      button.setAttribute('aria-label', (done ? '已添加到' : '添加到') + button.dataset.name);
    }
  }

  for (const [name, topic] of [
    ['Top airing', '3002070'],
    ['all newest', '3002133'],
    ['Top dub', '3002146'],
    ['Banner', '3002147'],
    ['18➕', '3002148']
  ]) {
    const row = document.createElement('div');
    row.className = 'topic-row';
    row.toggleAttribute('data-current', location.pathname === '/zlist_detail/' &&
      new URLSearchParams(location.search).get('id') === topic);
    row.innerHTML = '<div><span></span><small></small></div><button class="view-topic">查询</button><button>添加</button>';
    row.querySelector('span').textContent = name;
    const ready = () => {
      if (inFlight.size || ui.querySelector('[data-saving],[data-busy],.query:disabled') || lookingUp) {
        checkError.textContent = '请等当前操作完成后再试';
        return false;
      }
      return true;
    };
    row.querySelector('.view-topic').onclick = () => {
      if (ready()) navigateFromCheck(topic);
    };
    row.querySelector('small').textContent = topic;
    const button = row.lastElementChild;
    const clear = document.createElement('button');
    clear.className = 'clear-topic';
    clear.textContent = '清缓存';
    clear.setAttribute('aria-label', '清除 ' + name + ' 缓存');
    row.append(clear);
    let resetTimer;
    clear.onclick = async () => {
      if (clear.disabled || checkResult.dataset.busy || checkQuery.disabled || !ready()) return;
      clearTimeout(resetTimer);
      checkResult.dataset.busy = '1';
      const previous = indexAction.disabled;
      jumpId.readOnly = checkQuery.disabled = indexAction.disabled = true;
      checkError.textContent = '';
      refreshTopics();
      clear.textContent = '清理中';
      let done = false;
      try {
        await request('/refresh_playlist_songs_info_z/', { playlist_id: 'id=' + topic });
        done = true;
      } catch (error) {
        checkError.textContent = name + ' · 清缓存失败 · ' + (error.message || '请核对后台结果');
      } finally {
        delete checkResult.dataset.busy;
        jumpId.readOnly = checkQuery.disabled = false;
        indexAction.disabled = previous;
        refreshTopics();
        clear.textContent = done ? '✓' : '清缓存';
        if (done) {
          clear.disabled = true;
          resetTimer = setTimeout(() => {
            clear.textContent = '清缓存';
            clear.disabled = !!checkResult.dataset.busy;
          }, 2500);
        }
      }
    };
    button.dataset.topic = topic;
    button.dataset.name = name;
    topicButtons.push(button);
    topics.append(row);
    button.onclick = async () => {
      const id = verified;
      if (!id || button.disabled || checkResult.dataset.busy || !ready()) return;
      checkResult.dataset.busy = '1';
      jumpId.readOnly = checkQuery.disabled = true;
      const previous = indexAction.disabled;
      indexAction.disabled = true;
      refreshTopics();
      button.textContent = '添加中';
      checkError.textContent = '';
      try {
        // 详情页直接使用问号后面的完整字符串作为 playlist_id。
        await request('/add_song_2_playlist_z/', {
          song_id: id, order: '', playlist_id: 'id=' + topic
        });
        added.add(id + '_' + topic);
      } catch (error) {
        checkError.textContent = name + ' · ' + (error.message || '请核对后台结果');
      } finally {
        delete checkResult.dataset.busy;
        jumpId.readOnly = checkQuery.disabled = false;
        indexAction.disabled = previous;
        refreshTopics();
        navigateFromCheck(topic);
      }
    };
  }

  indexAction.onclick = async () => {
    if (!verified || indexAction.disabled || jumpGo.disabled) return;
    checkResult.dataset.busy = '1';
    jumpId.readOnly = checkQuery.disabled = indexAction.disabled = true;
    refreshTopics();
    indexAction.textContent = '提交中…';
    checkError.textContent = '';
    let done = false;
    try {
      const response = await postForm('/set_zoro_index/', { anime_id: verified });
      done = String(response?.status) === '200';
      if (!done) checkError.textContent = '索引失败 · ' + (response?.msg || '后台未返回原因');
    } catch {
      checkError.textContent = '未收到有效结果，请核对后台后再试';
    } finally {
      delete checkResult.dataset.busy;
      jumpId.readOnly = checkQuery.disabled = false;
      refreshTopics();
      if (done) indexed.add(verified);
      indexAction.disabled = done;
      markButton(indexAction, done, '做索引');
    }
  };

  setCompact(false);
  refreshTopics();
  acceptLookup();
  try { resumeJump(); } catch {
    restoring = false;
    setCompact(false);
    message.textContent = '上次状态未能完整恢复';
  }
})();
