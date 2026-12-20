// ==UserScript==
// @name         网页助手 AI
// @name:en      Webpage Guide AI
// @namespace    https://scripts.fulafu.com/
// @version      1.46.0
// @lastUpdated  2026-12-20 17:20
// @description  看懂网页结构、网站内容、选中文本和控件作用，并获得下一步建议；支持回答缓存和持久化接口设置。
// @description:en Map webpage structure, explain site content, selected text, and controls, then suggest practical next steps with answer caching and persistent AI settings.
// @author       ZhangNingYA
// @homepageURL  https://scripts.fulafu.com/scripts/webpage-guide-ai/
// @supportURL   https://github.com/ZhangNingYA/userscripts/issues
// @updateURL    https://scripts.fulafu.com/scripts/webpage-guide-ai/webpage-guide-ai.user.js
// @downloadURL  https://scripts.fulafu.com/scripts/webpage-guide-ai/webpage-guide-ai.user.js
// @match        http://*/*
// @match        https://*/*
// @run-at       document-idle
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @connect      *
// ==/UserScript==

(function () {
  'use strict';

  const SCRIPT_VERSION = '1.46.0';
  const SCRIPT_RELEASED_AT = '2026-12-20 17:20:00 UTC+8';
  const ROOT_ID = 'webpage-guide-ai-root';
  const STORAGE_KEY = 'webpage-guide-ai-config-v1';
  const MAX_PAGE_TEXT = 10000;
  const MAX_CONTEXT = 14000;
  const MAX_SELECTION = 5000;
  const MAX_ELEMENT_CONTEXT = 1600;
  const REQUEST_TIMEOUT_MS = 30000;
  const API_RETRY_LIMIT = 2;
  const API_RETRY_DELAYS_MS = [800, 1800];
  const LAST_CLICK_KEY = 'webpage-guide-ai-last-click-v1';
  const LAST_CLICK_TTL_MS = 10 * 60 * 1000;
  const ANSWER_CACHE_KEY = 'webpage-guide-ai-answer-cache-v1';
  const ANSWER_CACHE_TTL_MS = 30 * 60 * 1000;
  const ANSWER_CACHE_LIMIT = 12;
  const LAYOUT_KEY = 'webpage-guide-ai-layout-v1';
  const PAGE_LOAD_MAX_STEPS = 3;
  const PAGE_LOAD_WAIT_MS = 450;
  const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
  const MAX_DOM_SCAN_NODES = 10000;
  const MAX_TEXT_NODES = 6000;
  const DEFAULT_CONFIG = {
    endpoint: 'https://api.openai.com/v1/responses',
    model: 'gpt-5.6'
  };

  const SYSTEM_PROMPT = [
    '你是一个谨慎、清楚、实用的网页助手。',
    '你只能根据用户提供的网页上下文和明确的常识回答。无法确认时要说明不确定，并告诉用户如何核实。',
    '请使用简体中文回答，保留必要的英文按钮名、专有名词和代码。',
    '回答可以使用标准 Markdown。需要分层说明时使用标题、列表、引用、表格或代码块，让内容容易扫读。',
    '如果请求中附带图片，请结合图片画面和网页文字回答，并说明无法从图片确认的部分。',
    '回答要直接面向用户的下一步行动，不要编造网页不存在的功能，也不要假装已经点击或执行了操作。',
    '涉及账号、付款、授权、删除、发布或提交时，说明可能的影响，并建议用户确认后再操作。',
    '当用户提到按钮、链接、子页面、接口、访问、打开、获取、查看详情或页面中的某个入口时，必须优先调用工具。先调用 read_page 或 find_link 获取真实链接，再调用 fetch_logged_in_link 读取目标内容。不要只根据已有上下文猜测，也不要直接声称无法访问。',
    '当用户要求寻找优惠、活动、羊毛、兑换码、免费额度或类似信息时，必须先调用 search_current_site 搜索站内结果，再调用 fetch_logged_in_link 读取最相关的多个话题和评论。总结时区分作者宣称、评论实测、已失效和无法验证，不要把营销文案当成事实。',
    '当用户要求总结热门帖、趋势、排行、多个帖子或评论观点时，必须先制定执行计划，至少读取 3 篇相关帖子的正文和评论，再总结。不能只根据列表标题回答，也不能先要求用户手动提供链接。'
  ].join('\n');

  const css = `
    :host { all: initial; position: fixed !important; inset: 0 !important; z-index: 2147483647 !important; display: block !important; pointer-events: none !important; isolation: isolate !important; }
    *, *::before, *::after { box-sizing: border-box; }
    button, input, textarea { font: inherit; }
    button { -webkit-tap-highlight-color: transparent; }
    .guide-trigger {
      position: fixed; right: 20px; bottom: 20px; z-index: 1;
      width: 48px; height: 48px; display: grid; place-items: center;
      pointer-events: auto;
      color: #fff; background: #2563eb; border: 0; border-radius: 50%;
      box-shadow: 0 9px 24px rgba(30, 64, 175, .24); cursor: pointer;
      font: 700 20px/1 ui-sans-serif, system-ui, sans-serif;
      transition: transform .18s ease, background-color .18s ease;
    }
    .guide-trigger:hover { background: #1d4ed8; transform: translateY(-2px); }
    .guide-trigger:focus-visible, button:focus-visible, input:focus-visible, textarea:focus-visible {
      outline: 3px solid rgba(37, 99, 235, .35); outline-offset: 2px;
    }
    .guide-panel {
      position: fixed; inset: 0; z-index: 2;
      display: block;
      padding: 28px;
      background: transparent;
      pointer-events: none;
      font: 14px/1.55 ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans CJK SC", sans-serif;
    }
    .guide-panel.position-left .guide-window { left: 28px; right: auto; transform: translateY(-50%); }
    .guide-panel.position-right .guide-window { right: 28px; left: auto; transform: translateY(-50%); }
    .guide-panel[hidden], .guide-panel [hidden] { display: none !important; }
    .guide-window {
      width: min(860px, 100%); height: min(780px, calc(100vh - 56px));
      position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
      display: flex; flex-direction: column; overflow: hidden;
      color: #172b4d; background: #ffffff;
      border: 1px solid #d7e0ea; border-radius: 24px;
      box-shadow: 0 28px 80px rgba(15, 23, 42, .27);
      pointer-events: auto;
    }
    .guide-window.expanded { width: min(1120px, 100%); height: min(900px, calc(100vh - 32px)); }
    .guide-resize-handle { position: absolute; right: 4px; bottom: 4px; width: 22px; height: 22px; cursor: nwse-resize; touch-action: none; }
    .guide-resize-handle::after { content: ""; position: absolute; right: 2px; bottom: 2px; width: 10px; height: 10px; border-right: 2px solid #60a5fa; border-bottom: 2px solid #60a5fa; opacity: .75; }
    .guide-header {
      display: flex; align-items: center; justify-content: space-between; gap: 22px;
      padding: 22px 26px 20px; background: #f8fafc; border-bottom: 1px solid #d9e2ec;
      cursor: move; touch-action: none;
    }
    .guide-header-copy { min-width: 0; }
    .guide-version { margin-left: 8px; color: #8aa0b5; font-size: 10px; font-weight: 500; letter-spacing: .02em; vertical-align: middle; }
    .guide-header h1 { margin: 0; color: #102a43; font-size: 22px; line-height: 1.15; letter-spacing: -.03em; }
    .agent-trace { margin-top: 8px; color: #627d98; font-size: 11px; }
    .agent-trace summary { cursor: pointer; color: #486581; }
    .agent-trace-body { margin-top: 5px; line-height: 1.55; }
    .guide-location { margin: 7px 0 0; color: #627d98; font-size: 12px; }
    .guide-host { max-width: 360px; color: #1e40af; font-weight: 750; overflow: hidden; text-overflow: ellipsis; vertical-align: bottom; white-space: nowrap; }
    .guide-close { width: 38px; height: 38px; flex: 0 0 38px; color: #486581; background: #f1f5f9; border: 1px solid #d9e2ec; border-radius: 10px; cursor: pointer; font-size: 23px; line-height: 1; }
    .guide-close:hover { color: #102a43; background: #e0ecff; }
    .guide-body { min-height: 0; flex: 1; overflow-y: auto; padding: 24px 26px; }
    .guide-main, .guide-settings { width: min(760px, 100%); margin: 0 auto; }
    .guide-notice { margin-bottom: 16px; padding: 12px 14px; color: #785122; background: #fff5dd; border: 1px solid #eed9a7; border-radius: 12px; font-size: 12px; }
    .guide-notice strong { display: block; margin-bottom: 3px; color: #684112; }
    .guide-context { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 18px; }
    .guide-context-card { min-width: 0; padding: 14px; background: #fff; border: 1px solid #d9e2ec; border-radius: 13px; }
    .guide-context-title { margin: 0 0 8px; color: #627d98; font-size: 10px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; }
    .guide-context-row { display: flex; align-items: flex-start; gap: 8px; min-height: 35px; color: #486581; font-size: 12px; }
    .guide-context-row span { min-width: 0; display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
    .guide-context-action { min-height: 34px; margin-top: 9px; padding: 0 10px; color: #2563eb; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; cursor: pointer; font-size: 11px; font-weight: 800; }
    .guide-context-action:hover { background: #e0ecff; }
    .guide-actions { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-bottom: 20px; }
    .guide-action { min-height: 70px; padding: 12px; color: #1e40af; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 12px; cursor: pointer; font-size: 12px; font-weight: 800; text-align: left; transition: transform .16s ease, background-color .16s ease, border-color .16s ease; }
    .guide-action::after { content: "→"; display: block; margin-top: 7px; color: #60a5fa; font-size: 13px; }
    .guide-action:hover { background: #dbeafe; border-color: #93c5fd; transform: translateY(-2px); }
    .guide-load-more { min-height: 36px; margin: -8px 0 18px; padding: 0 11px; color: #2563eb; background: transparent; border: 1px dashed #93c5fd; border-radius: 8px; cursor: pointer; font-size: 11px; font-weight: 800; }
    .guide-load-more:hover { background: #eff6ff; }
    .guide-load-more:disabled { opacity: .55; cursor: wait; }
    .guide-secondary-actions { display: flex; flex-wrap: wrap; gap: 8px; margin: -8px 0 18px; }
    .guide-secondary-actions .guide-load-more { margin: 0; }
    .guide-messages { display: grid; gap: 12px; }
    .guide-message { padding: 13px 15px; border-radius: 13px; overflow-wrap: anywhere; }
    .guide-message.user { color: #1e40af; background: #eff6ff; }
    .guide-message.assistant { color: #172b4d; background: #fff; border: 1px solid #d9e2ec; }
    .guide-message.pending { color: #627d98; }
    .guide-message.error { color: #8a1c1c; background: #fff7f7; border-color: #f1b8b8; }
    .guide-message-label { display: block; margin-bottom: 5px; color: #627d98; font-size: 10px; font-weight: 800; letter-spacing: .05em; text-transform: uppercase; }
    .guide-message-body { font-size: 13px; line-height: 1.7; }
    .guide-message-body p { margin: 0 0 10px; }
    .guide-message-body p:last-child { margin-bottom: 0; }
    .guide-message-body h1, .guide-message-body h2, .guide-message-body h3, .guide-message-body h4 { margin: 14px 0 6px; color: #1d4ed8; line-height: 1.35; }
    .guide-message-body h1 { font-size: 20px; }
    .guide-message-body h2 { font-size: 17px; }
    .guide-message-body h3 { font-size: 15px; }
    .guide-message-body h4 { font-size: 13px; }
    .guide-message-body h1:first-child, .guide-message-body h2:first-child, .guide-message-body h3:first-child, .guide-message-body h4:first-child { margin-top: 0; }
    .guide-message-body strong { color: #1e40af; }
    .guide-message-body em { color: #334e68; }
    .guide-message-body del { color: #829ab1; }
    .guide-message-body a { color: #2563eb; text-decoration: underline; text-decoration-color: #bfdbfe; text-underline-offset: 2px; }
    .guide-message-body ul, .guide-message-body ol { margin: 7px 0 12px; padding-left: 23px; }
    .guide-message-body li { margin: 4px 0; padding-left: 3px; }
    .guide-message-body blockquote { margin: 10px 0; padding: 8px 13px; color: #486581; background: #f0f6ff; border-left: 3px solid #60a5fa; border-radius: 0 8px 8px 0; }
    .guide-message-body hr { margin: 16px 0; border: 0; border-top: 1px solid #d9e2ec; }
    .guide-message-body code { padding: 2px 5px; color: #1e3a8a; background: #eff6ff; border: 1px solid #dbeafe; border-radius: 4px; font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; }
    .guide-message-body pre { margin: 11px 0; padding: 13px 14px; overflow-x: auto; color: #dbeafe; background: #0f172a; border-radius: 9px; font: 12px/1.55 ui-monospace, SFMono-Regular, Menlo, monospace; }
    .guide-message-body pre code { padding: 0; color: inherit; background: transparent; border: 0; font: inherit; }
    .guide-message-body table { width: 100%; margin: 11px 0; border-collapse: collapse; font-size: 12px; }
    .guide-message-body th, .guide-message-body td { padding: 7px 9px; border: 1px solid #d9e2ec; text-align: left; vertical-align: top; }
    .guide-message-body th { color: #1e3a8a; background: #eff6ff; font-weight: 800; }
    .guide-empty { padding: 24px 10px; color: #829ab1; font-size: 13px; text-align: center; }
    .guide-footer { padding: 18px 26px 20px; background: #f1f5f9; border-top: 1px solid #d9e2ec; }
    .guide-form { width: min(760px, 100%); display: flex; align-items: flex-end; gap: 10px; margin: 0 auto; }
    .guide-input { min-height: 46px; flex: 1; resize: vertical; padding: 11px 12px; color: #172b4d; background: #fff; border: 1px solid #c5d4e6; border-radius: 10px; outline: 0; font-size: 13px; }
    .guide-send { min-width: 74px; min-height: 46px; padding: 0 14px; color: #fff; background: #2563eb; border: 1px solid #2563eb; border-radius: 10px; cursor: pointer; font-size: 12px; font-weight: 800; }
    .guide-send:hover { background: #1d4ed8; }
    .guide-send:disabled { opacity: .55; cursor: wait; }
    .guide-footer-note { width: min(760px, 100%); display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 7px auto 0; color: #829ab1; font-size: 10px; }
    .guide-settings-link { flex: 0 0 auto; padding: 0; color: #2563eb; background: transparent; border: 0; cursor: pointer; font-size: 10px; font-weight: 800; }
    .guide-settings-link:hover { color: #1d4ed8; }
    .guide-settings { display: grid; gap: 13px; }
    .guide-settings h2 { margin: 0; color: #1e3a8a; font-size: 18px; }
    .guide-settings p { margin: -6px 0 0; color: #627d98; font-size: 12px; }
    .guide-field { display: grid; gap: 5px; }
    .guide-field label { color: #486581; font-size: 11px; font-weight: 800; }
    .guide-field input { width: 100%; min-height: 42px; padding: 9px 10px; color: #172b4d; background: #fff; border: 1px solid #c5d4e6; border-radius: 8px; outline: 0; font-size: 12px; }
    .guide-settings-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
    .guide-settings-actions button { min-height: 42px; padding: 0 14px; border-radius: 8px; cursor: pointer; font-size: 12px; font-weight: 800; }
    .guide-save { color: #fff; background: #2563eb; border: 1px solid #2563eb; }
    .guide-cancel { color: #486581; background: #fff; border: 1px solid #c5d4e6; }
    @media (max-width: 680px) {
      .guide-panel { padding: 10px; }
      .guide-window { height: calc(100vh - 20px); border-radius: 18px; }
      .guide-window.expanded { width: 100%; height: calc(100vh - 20px); }
      .guide-panel.position-left .guide-window { left: 10px; }
      .guide-panel.position-right .guide-window { right: 10px; }
      .guide-resize-handle { right: 2px; bottom: 2px; }
      .guide-header { padding: 18px; }
      .guide-body { padding: 18px; }
      .guide-footer { padding: 14px 18px 16px; }
      .guide-context { grid-template-columns: 1fr; gap: 10px; }
      .guide-actions { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
      .guide-form { gap: 8px; }
      .guide-send { min-width: 64px; }
    }
    `;

  let config = loadConfig();
  let sessionApiKey = config.apiKey;
  let layout = loadLayout();
  let host = null;
  let shadow = null;
  let ui = null;
  let lastClicked = loadLastClicked();
  let lastSelection = '';
  let requestSerial = 0;
  let activeAgentMessage = null;
  let activeAgentSteps = [];
  let activeAgentTrace = null;
  let actionCancelRequested = false;
  let activeStreamController = null;
  let activeAgentController = null;
  let actionInProgress = false;
  let pageLoadActive = false;

  function safeRead(key, fallback) {
    try {
      if (typeof GM_getValue === 'function') return GM_getValue(key, fallback);
      return localStorage.getItem(key) || fallback;
    } catch (_) {
      return fallback;
    }
  }

  function safeWrite(key, value) {
    try {
      if (typeof GM_setValue === 'function') {
        GM_setValue(key, value);
        return;
      }
      localStorage.setItem(key, value);
    } catch (_) {}
  }

  function loadConfig() {
    const stored = safeRead(STORAGE_KEY, '');
    try {
      const parsed = typeof stored === 'string' ? JSON.parse(stored) : stored;
      return {
        endpoint: String(parsed?.endpoint || DEFAULT_CONFIG.endpoint).trim(),
        model: String(parsed?.model || DEFAULT_CONFIG.model).trim(),
        apiKey: String(parsed?.apiKey || '').trim()
      };
    } catch (_) {
      return { ...DEFAULT_CONFIG, apiKey: '' };
    }
  }

  function saveConfig(nextConfig) {
    config = {
      endpoint: String(nextConfig.endpoint || DEFAULT_CONFIG.endpoint).trim(),
      model: String(nextConfig.model || DEFAULT_CONFIG.model).trim(),
      apiKey: String(nextConfig.apiKey || '').trim()
    };
    safeWrite(STORAGE_KEY, JSON.stringify(config));
  }

  function loadLayout() {
    const stored = safeRead(LAYOUT_KEY, '');
    try {
      const parsed = typeof stored === 'string' ? JSON.parse(stored) : stored;
      return {
        position: ['center', 'left', 'right'].includes(parsed?.position) ? parsed.position : 'center',
        expanded: Boolean(parsed?.expanded),
        width: Number.isFinite(parsed?.width) ? parsed.width : 0,
        height: Number.isFinite(parsed?.height) ? parsed.height : 0,
        x: Number.isFinite(parsed?.x) ? parsed.x : null,
        y: Number.isFinite(parsed?.y) ? parsed.y : null
      };
    } catch (_) {
      return { position: 'center', expanded: false, width: 0, height: 0, x: null, y: null };
    }
  }

  function saveLayout() {
    safeWrite(LAYOUT_KEY, JSON.stringify(layout));
  }

  function loadLastClicked() {
    try {
      const stored = sessionStorage.getItem(LAST_CLICK_KEY);
      const value = stored ? JSON.parse(stored) : null;
      if (!value || !value.capturedAt || Date.now() - value.capturedAt > LAST_CLICK_TTL_MS) {
        sessionStorage.removeItem(LAST_CLICK_KEY);
        return null;
      }
      return value;
    } catch (_) {
      return null;
    }
  }

  function saveLastClicked(value) {
    try { sessionStorage.setItem(LAST_CLICK_KEY, JSON.stringify(value)); } catch (_) {}
  }

  function hashText(value) {
    let hash = 2166136261;
    for (const character of String(value)) {
      hash ^= character.charCodeAt(0);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  function getAnswerCacheKey(prompt, images = []) {
    return hashText(`${config.endpoint}\n${config.model}\n${prompt}\n${images.map((image) => image.cacheKey || image.url).join('\n')}`);
  }

  function readAnswerCache(prompt, images = []) {
    try {
      const stored = sessionStorage.getItem(ANSWER_CACHE_KEY);
      const entries = stored ? JSON.parse(stored) : [];
      const now = Date.now();
      const valid = Array.isArray(entries) ? entries.filter((entry) => now - entry.createdAt <= ANSWER_CACHE_TTL_MS) : [];
      const key = getAnswerCacheKey(prompt, images);
      const match = valid.find((entry) => entry.key === key);
      if (valid.length !== entries.length) sessionStorage.setItem(ANSWER_CACHE_KEY, JSON.stringify(valid));
      return match?.answer || '';
    } catch (_) {
      return '';
    }
  }

  function writeAnswerCache(prompt, answer, images = []) {
    try {
      const stored = sessionStorage.getItem(ANSWER_CACHE_KEY);
      const entries = stored ? JSON.parse(stored) : [];
      const key = getAnswerCacheKey(prompt, images);
      const next = (Array.isArray(entries) ? entries : [])
        .filter((entry) => entry.key !== key && Date.now() - entry.createdAt <= ANSWER_CACHE_TTL_MS)
        .concat({ key, answer, createdAt: Date.now() })
        .slice(-ANSWER_CACHE_LIMIT);
      sessionStorage.setItem(ANSWER_CACHE_KEY, JSON.stringify(next));
    } catch (_) {}
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
  }

  function cleanText(value, limit = 1000) {
    const text = String(value ?? '').replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    return text.length > limit ? `${text.slice(0, limit)}…` : text;
  }

  function cleanInline(value, limit = 260) {
    return cleanText(value, limit).replace(/[\r\n]+/g, ' ');
  }

  function renderInlineMarkdown(value) {
    let html = escapeHtml(value);
    html = html.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    html = html.replace(/!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/gi, '<a href="$2" target="_blank" rel="noopener noreferrer">图片：$1</a>');
    html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/gi, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/__(.+?)__/g, '<strong>$1</strong>');
    html = html.replace(/~~(.+?)~~/g, '<del>$1</del>');
    html = html.replace(/(^|[^*])\*([^*\n]+)\*([^*]|$)/g, '$1<em>$2</em>$3');
    html = html.replace(/(^|[^_])_([^_\n]+)_([^_]|$)/g, '$1<em>$2</em>$3');
    return html;
  }

  function splitTableRow(line) {
    return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());
  }

  function isTableDivider(line) {
    return /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
  }

  function renderMarkdown(value) {
    const lines = String(value ?? '').replace(/\r/g, '').split('\n');
    const output = [];
    let paragraph = [];
    const flushParagraph = () => {
      if (!paragraph.length) return;
      output.push(`<p>${paragraph.map((line) => renderInlineMarkdown(line)).join('<br>')}</p>`);
      paragraph = [];
    };

    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      if (/^\s*```/.test(line)) {
        flushParagraph();
        const language = line.replace(/^\s*```/, '').trim().replace(/[^\w-]/g, '');
        const codeLines = [];
        index += 1;
        while (index < lines.length && !/^\s*```/.test(lines[index])) {
          codeLines.push(lines[index]);
          index += 1;
        }
        const className = language ? ` class="language-${escapeHtml(language)}"` : '';
        output.push(`<pre><code${className}>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
        continue;
      }
      if (!line.trim()) {
        flushParagraph();
        continue;
      }
      const heading = line.match(/^\s*(#{1,4})\s+(.+?)\s*#*\s*$/);
      if (heading) {
        flushParagraph();
        const level = Math.min(4, heading[1].length);
        output.push(`<h${level}>${renderInlineMarkdown(heading[2])}</h${level}>`);
        continue;
      }
      if (/^\s*(?:\*\s*){3,}$/.test(line) || /^\s*(?:-\s*){3,}$/.test(line) || /^\s*(?:_\s*){3,}$/.test(line)) {
        flushParagraph();
        output.push('<hr>');
        continue;
      }
      if (line.includes('|') && index + 1 < lines.length && isTableDivider(lines[index + 1])) {
        flushParagraph();
        const header = splitTableRow(line);
        index += 2;
        const rows = [];
        while (index < lines.length && lines[index].includes('|') && lines[index].trim()) {
          rows.push(splitTableRow(lines[index]));
          index += 1;
        }
        index -= 1;
        output.push(`<table><thead><tr>${header.map((cell) => `<th>${renderInlineMarkdown(cell)}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${header.map((_, cellIndex) => `<td>${renderInlineMarkdown(row[cellIndex] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
        continue;
      }
      const listMatch = line.match(/^\s*([-+*]|\d+\.)\s+(.+)$/);
      if (listMatch) {
        flushParagraph();
        const ordered = /\d+\./.test(listMatch[1]);
        const tag = ordered ? 'ol' : 'ul';
        const items = [listMatch[2]];
        while (index + 1 < lines.length) {
          const next = lines[index + 1].match(/^\s*([-+*]|\d+\.)\s+(.+)$/);
          if (!next || /\d+\./.test(next[1]) !== ordered) break;
          items.push(next[2]);
          index += 1;
        }
        output.push(`<${tag}>${items.map((item) => `<li>${renderInlineMarkdown(item)}</li>`).join('')}</${tag}>`);
        continue;
      }
      if (/^\s*>/.test(line)) {
        flushParagraph();
        const quote = [line.replace(/^\s*>\s?/, '')];
        while (index + 1 < lines.length && /^\s*>/.test(lines[index + 1])) {
          index += 1;
          quote.push(lines[index].replace(/^\s*>\s?/, ''));
        }
        output.push(`<blockquote>${quote.map((item) => renderInlineMarkdown(item)).join('<br>')}</blockquote>`);
        continue;
      }
      paragraph.push(line);
    }
    flushParagraph();
    return output.join('');
  }

  function formatAnswer(value) {
    return renderMarkdown(value);
  }

  function readSelectionText() {
    try {
      return cleanText(window.getSelection()?.toString() || '', MAX_SELECTION);
    } catch (_) {
      return '';
    }
  }

  function getSelectionText() {
    return readSelectionText() || lastSelection;
  }

  function truncateContext(value, limit = MAX_CONTEXT) {
    const text = String(value ?? '').trim();
    return limitWithTail(text, limit, '[网页内容已截断]');
  }

  function limitWithTail(value, limit, marker = '…') {
    const text = String(value ?? '').trim();
    if (text.length <= limit) return text;
    const headLength = Math.floor((limit - marker.length) * .68);
    const tailLength = limit - marker.length - headLength;
    return `${text.slice(0, headLength)}\n${marker}\n${text.slice(-tailLength)}`;
  }

  function getMetaDescription() {
    return document.querySelector('meta[name="description" i]')?.content || '';
  }

  function getMediaContext() {
    const images = getPageImages().map((image) => `图片：${image.label || '无说明'}\n地址：${image.url}`);
    const videos = [...document.querySelectorAll('video, audio')]
      .map((media) => {
        const label = cleanInline(media.getAttribute('aria-label') || media.title || media.closest('figure')?.querySelector('figcaption')?.textContent, 220);
        const captions = media.querySelector('track[kind="captions"], track[kind="subtitles"]');
        return `媒体：${label || '未提供文字说明'}${captions ? '，存在字幕轨道' : ''}`;
      })
      .slice(0, 10);
    return [...images, ...videos].join('\n') || '无可读取的图片 alt、图注、音视频说明或字幕信息';
  }

  function getPageImages() {
    return collectElements(document, (element) => element.tagName === 'IMG', 6)
      .map((image) => ({
        url: image.currentSrc || image.src || '',
        label: cleanInline(image.alt || image.title || image.closest('figure')?.querySelector('figcaption')?.textContent, 220),
        width: image.naturalWidth || image.width || 0,
        height: image.naturalHeight || image.height || 0
      }))
      .filter((image) => /^https?:\/\//i.test(image.url) && (image.width >= 80 || image.height >= 80))
      .slice(0, 6);
  }

  function collectElements(root, predicate, limit = Infinity) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const matches = [];
    let scanned = 0;
    let current = walker.currentNode;
    while (current && scanned < MAX_DOM_SCAN_NODES && matches.length < limit) {
      scanned += 1;
      if (current.nodeType === 1 && predicate(current)) matches.push(current);
      current = walker.nextNode();
    }
    return matches;
  }

  function getBoundedText(root, limit) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => node.parentElement?.closest('script, style, noscript, svg, nav, footer, aside, form, iframe, [aria-hidden="true"]')
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT
    });
    const chunks = [];
    let total = 0;
    let scanned = 0;
    let current = walker.nextNode();
    while (current && scanned < MAX_TEXT_NODES && total < limit) {
      scanned += 1;
      const text = current.nodeValue?.trim();
      if (text) {
        chunks.push(text);
        total += text.length + 1;
      }
      current = walker.nextNode();
    }
    return cleanText(chunks.join('\n'), limit);
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('图片读取失败'));
      reader.readAsDataURL(blob);
    });
  }

  function fetchImageAsDataUrl(url) {
    if (typeof GM_xmlhttpRequest !== 'function') return Promise.resolve(url);
    return new Promise((resolve) => {
      try {
        GM_xmlhttpRequest({
          method: 'GET',
          url,
          responseType: 'blob',
          timeout: 20000,
          onload: async (response) => {
            try {
              const blob = response.response;
              if (!blob || typeof blob.size !== 'number' || blob.size > MAX_IMAGE_BYTES) return resolve(url);
              resolve(await blobToDataUrl(blob));
            } catch (_) {
              resolve(url);
            }
          },
          onerror: () => resolve(url),
          ontimeout: () => resolve(url)
        });
      } catch (_) {
        resolve(url);
      }
    });
  }

  async function prepareImageInputs(images) {
    const prepared = await Promise.all(images.slice(0, 6).map(async (image) => ({
      ...image,
      cacheKey: image.cacheKey || image.url,
      url: /^data:/i.test(image.url) ? image.url : await fetchImageAsDataUrl(image.url)
    })));
    return prepared.filter((image) => image.url);
  }

  function getStructuralContext() {
    const regions = [
      ['顶部导航', 'header, nav, [role="navigation"]'],
      ['侧边栏或目录', 'aside, [role="complementary"]'],
      ['主要内容', 'main, [role="main"], article'],
      ['操作区', 'form, dialog, [role="dialog"]']
    ];
    return regions.map(([label, selector]) => {
      const element = document.querySelector(selector);
      return `${label}：${cleanInline(element?.innerText || '', 700) || '未找到'}`;
    }).join('\n');
  }

  function getVisibleControls() {
    return collectElements(document, (element) => element.matches('button, [role="button"], input[type="submit"], input[type="button"], a'))
      .filter((element) => {
        if (!element.textContent?.trim() && !element.getAttribute('aria-label') && !element.getAttribute('title')) return false;
        const style = window.getComputedStyle(element);
        return style.display !== 'none' && style.visibility !== 'hidden';
      })
      .slice(0, 45)
      .map((element) => {
        const label = getElementLabel(element);
        const kind = element.matches('a') ? '链接' : '控件';
        return `${kind}：${label}`;
      })
      .join('\n');
  }

  function getElementLabel(element) {
    return cleanInline(
      element.getAttribute('aria-label') ||
      element.getAttribute('title') ||
      element.getAttribute('placeholder') ||
      element.value ||
      element.innerText ||
      element.textContent ||
      element.getAttribute('name') ||
      element.tagName,
      320
    );
  }

  function getVisibleLinks() { return collectElements(document, (element) => element.matches('a[href]') && element.getClientRects().length, 80).map((link, index) => `${index + 1}. ${cleanInline(link.innerText || link.getAttribute('aria-label') || '', 120) || '无文字链接'} -> ${link.href}`).join('\n'); }

  function getPageContext() {
    const root = document.querySelector('main, [role="main"], article') || document.body;
    const bodyText = limitWithTail(getBoundedText(root || document.body, MAX_PAGE_TEXT), MAX_PAGE_TEXT);
    const headings = collectElements(document, (element) => element.matches('h1, h2, h3'), 25)
      .map((element) => cleanInline(element.innerText || element.textContent, 180))
      .filter(Boolean)
      .slice(0, 25)
      .join(' | ');
    const context = [
      `页面标题：${cleanInline(document.title, 240) || '无'}`,
      `页面地址：${location.href}`,
      `网站说明：${cleanInline(getMetaDescription(), 500) || '无'}`,
      `页面结构区块：\n${getStructuralContext()}`,
      `页面标题层级：${headings || '无'}`,
      `主要可见内容：\n${bodyText || '无'}`,
      `页面上的常见操作：\n${getVisibleControls() || '无'}\n\n可访问链接：\n${getVisibleLinks() || '无'}`,
      `图片和媒体文字信息：\n${getMediaContext()}`
    ].join('\n\n');
    return truncateContext(context);
  }

  function describeElement(element) {
    const container = element.closest('form, nav, header, main, section, article, dialog') || element.parentElement;
    const attributes = [
      `标签：${element.tagName.toLowerCase()}`,
      `类型：${element.getAttribute('type') || '无'}`,
      `名称：${getElementLabel(element) || '无'}`,
      `链接地址：${element.href || '无'}`,
      `角色：${element.getAttribute('role') || '无'}`
    ].join('\n');
    return truncateContext(`${attributes}\n附近内容：${cleanText(container?.innerText || '', 850) || '无'}`, MAX_ELEMENT_CONTEXT);
  }

  function nearestInteractive(target) {
    const element = target instanceof Element ? target : target?.parentElement;
    return element?.closest('button, a, [role="button"], input, select, textarea, summary, [tabindex]') || null;
  }

  function updateContext() {
    if (!ui) return;
    const currentSelection = readSelectionText();
    if (currentSelection) lastSelection = currentSelection;
    const selection = currentSelection || lastSelection;
    ui.selection.textContent = selection || '未选择文字';
    ui.clicked.textContent = lastClicked
      ? `${lastClicked.name}${lastClicked.pageUrl && lastClicked.pageUrl !== location.href ? '（上一页记录）' : ''}`
      : '未点击控件';
    ui.selection.title = selection;
    ui.clicked.title = lastClicked?.name || '';
    ui.notice.hidden = Boolean(sessionApiKey || !/^https:\/\/api\.openai\.com\//i.test(config.endpoint));
  }

  function openPanel() {
    ui.panel.hidden = false;
    ui.trigger.hidden = true;
    ui.trigger.setAttribute('aria-expanded', 'true');
    updateContext();
  }

  function closePanel() {
    ui.panel.hidden = true;
    ui.trigger.hidden = false;
    ui.trigger.setAttribute('aria-expanded', 'false');
  }

  function applyLayout() {
    if (!ui) return;
    ui.panel.classList.toggle('position-left', layout.position === 'left');
    ui.panel.classList.toggle('position-right', layout.position === 'right');
    ui.window.classList.toggle('expanded', layout.expanded);
    if (Number.isFinite(layout.x) && Number.isFinite(layout.y)) {
      const currentRect = ui.window.getBoundingClientRect();
      const maxX = Math.max(0, window.innerWidth - currentRect.width);
      const maxY = Math.max(0, window.innerHeight - currentRect.height);
      layout.x = Math.min(Math.max(layout.x, 0), maxX);
      layout.y = Math.min(Math.max(layout.y, 0), maxY);
      ui.window.style.left = `${layout.x}px`;
      ui.window.style.top = `${layout.y}px`;
      ui.window.style.right = 'auto';
      ui.window.style.transform = 'none';
    } else {
      ui.window.style.removeProperty('left');
      ui.window.style.removeProperty('top');
      ui.window.style.removeProperty('right');
      ui.window.style.removeProperty('transform');
    }
    if (layout.expanded) {
      ui.window.style.removeProperty('width');
      ui.window.style.removeProperty('height');
    } else {
      const maxWidth = Math.max(320, window.innerWidth - (window.innerWidth <= 680 ? 20 : 56));
      const maxHeight = Math.max(360, window.innerHeight - (window.innerWidth <= 680 ? 20 : 56));
      if (layout.width) ui.window.style.width = `${Math.min(Math.max(layout.width, 520), maxWidth)}px`;
      else ui.window.style.removeProperty('width');
      if (layout.height) ui.window.style.height = `${Math.min(Math.max(layout.height, 420), maxHeight)}px`;
      else ui.window.style.removeProperty('height');
    }
  }

  function toggleExpanded() {
    layout.expanded = !layout.expanded;
    saveLayout();
    applyLayout();
    openPanel();
  }

  function handlePrimaryShortcut() {
    if (ui.panel.hidden || !layout.expanded) {
      layout.expanded = true;
      saveLayout();
      applyLayout();
      openPanel();
      return;
    }
    closePanel();
  }

  function startDrag(event) {
    if (event.button > 0) return;
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    if (target?.closest('button, input, textarea, select, a')) return;
    event.preventDefault();
    const startRect = ui.window.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    const pointerId = event.pointerId;
    const move = (moveEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      moveEvent.preventDefault();
      layout.position = 'center';
      layout.x = startRect.left + moveEvent.clientX - startX;
      layout.y = startRect.top + moveEvent.clientY - startY;
      applyLayout();
    };
    const end = (endEvent) => {
      if (endEvent.pointerId !== pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      saveLayout();
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  function startResize(event) {
    if (event.button > 0) return;
    event.preventDefault();
    const initialRect = ui.window.getBoundingClientRect();
    if (layout.expanded) {
      layout.expanded = false;
      layout.width = initialRect.width;
      layout.height = initialRect.height;
      applyLayout();
    }
    const startRect = ui.window.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    const pointerId = event.pointerId;
    const move = (moveEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      moveEvent.preventDefault();
      layout.width = startRect.width + moveEvent.clientX - startX;
      layout.height = startRect.height + moveEvent.clientY - startY;
      applyLayout();
    };
    const end = (endEvent) => {
      if (endEvent.pointerId !== pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      saveLayout();
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  function showMainView() {
    ui.main.hidden = false;
    ui.settings.hidden = true;
    ui.input.focus();
    updateContext();
  }

  function showSettings() {
    openPanel();
    ui.main.hidden = true;
    ui.settings.hidden = false;
    ui.endpoint.value = config.endpoint;
    ui.model.value = config.model;
    ui.apiKey.value = sessionApiKey;
    ui.endpoint.focus();
  }

  function appendMessage(role, text, pending = false) {
    const message = document.createElement('div');
    message.className = `guide-message ${role}${pending ? ' pending' : ''}`;
    message.innerHTML = `<span class="guide-message-label">${role === 'user' ? '你的问题' : '助手'}</span><div class="guide-message-body">${pending ? '正在准备请求…' : formatAnswer(text)}</div>`;
    ui.messages.appendChild(message);
    ui.messages.scrollTop = ui.messages.scrollHeight;
    return message;
  }

  function addEmptyState() {
    ui.messages.innerHTML = '<div class="guide-empty">选择功能，或直接提问。</div>';
  }

  function setPending(message, text, fromCache = false, isError = false) {
    message.classList.remove('pending');
    message.classList.toggle('error', isError);
    message.querySelector('.guide-message-label').textContent = isError ? '助手 · 请求失败' : (fromCache ? '助手 · 缓存' : '助手');
    const body = message.querySelector('.guide-message-body');
    body.innerHTML = formatAnswer(text);
  }

  function createPrompt(mode, question) {
    const pageContext = getPageContext();
    if (mode === 'structure') {
      return `请带用户快速看懂这个网页的结构。请分别说明顶部导航、侧边栏或目录、主要内容区、操作区、表单或弹窗入口各自负责什么，指出用户最应该先看哪里，以及页面上明显的下一步入口。只描述上下文中能确认的内容。\n\n网页信息：\n${pageContext}`;
    }
    if (mode === 'selection') {
      return `请把用户选中的这段网页文字讲明白。说明它在当前页面中的作用、直白含义、关键术语、可能的前置条件和用户下一步可以怎么做。不要只做逐字翻译。\n\n选中的文字：\n${getSelectionText()}\n\n网页背景：\n${pageContext}`;
    }
    if (mode === 'site') {
      return `请用简洁但具体的方式介绍这个网站或当前页面。说明它主要服务什么人、解决什么问题、当前页面提供了什么内容或功能、用户可以完成哪些事情，以及使用时需要留意什么。网页信息不足的地方要明确说明。\n\n网页信息：\n${pageContext}`;
    }
    if (mode === 'advice') {
      return `请根据当前网页内容给出下一步建议。先判断用户来到这个页面最可能想完成什么，再给出一条推荐路径和一到两条替代方案，标出需要确认的账号、付款、授权、删除、提交等操作。不要替用户执行操作。\n\n网页信息：\n${pageContext}\n\n当前选中文本：\n${getSelectionText() || '无'}\n\n最近点击的控件：\n${lastClicked?.detail || '无'}`;
    }
    if (mode === 'element') {
      return `请解释用户最近点击的网页控件可能有什么作用。说明它会做什么、需要什么前置条件、可能带来的影响，以及建议的操作步骤。如果无法从上下文确认，请列出最可能的两种解释和核实方法。\n\n控件信息：\n${lastClicked?.detail || '无'}\n点击所在页面：${lastClicked?.pageUrl || location.href}\n\n网页背景：\n${pageContext}`;
    }
    if (mode === 'screenshot') {
      return `请分析这张网页截图。说明页面布局、主要内容、重要按钮和用户下一步可能要做什么。看不清或无法确认的部分请明确说明。\n\n网页背景：\n${pageContext}`;
    }
    if (mode === 'question') {
      const boardScope = /论坛|看板|这页|列表|最新|热门|热帖|趋势|排行|多个帖子/.test(question);
      const clickedContext = boardScope ? '无（本次任务以论坛列表为范围，忽略最近点击）' : (lastClicked?.detail || '无');
      return `用户针对当前网页提出了这个问题：\n${question}\n\n请结合网页信息回答，并在最后给出可执行的建议或方案。\n\n网页背景：\n${pageContext}\n\n当前选中文本：\n${getSelectionText() || '无'}\n\n最近点击的控件：\n${clickedContext}`;
    }
    return `请结合当前网页回答用户的问题，并给出可执行的下一步建议。\n\n网页背景：\n${pageContext}`;
  }

  function extractResponseText(data) {
    if (typeof data?.output_text === 'string' && data.output_text.trim()) return data.output_text.trim();
    const outputParts = [];
    for (const item of data?.output || []) {
      for (const content of item?.content || []) {
        if (typeof content?.text === 'string') outputParts.push(content.text);
      }
    }
    if (outputParts.length) return outputParts.join('\n').trim();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content === 'string') return content.trim();
    if (Array.isArray(content)) return content.map((part) => part?.text || '').join('\n').trim();
    return '';
  }

  function getResponseContentType(headers) {
    if (!headers) return '';
    if (typeof headers.get === 'function') return headers.get('content-type') || '';
    const match = String(headers).match(/(?:^|\r?\n)\s*content-type\s*:\s*([^\r\n]+)/i);
    return match ? match[1].trim() : '';
  }

  function summarizeResponse(responseText) {
    return String(responseText || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 220);
  }

  function isHtmlResponse(responseText, contentType = '') {
    const source = String(responseText || '').trim();
    return /html/i.test(contentType) || /^<!doctype\s+html|^<html[\s>]/i.test(source);
  }

  function formatApiFailure(status, responseText) {
    const preview = summarizeResponse(responseText);
    if (status === 502 && /cloudflare|bad gateway|gateway/i.test(String(responseText || ''))) {
      return `AI 接口网关返回 HTTP 502，上游服务暂时不可用。请检查接口地址或代理设置，稍后重试。${preview ? `\n返回摘要：${preview}` : ''}`;
    }
    return `AI 接口请求失败（HTTP ${status}）。${preview ? `\n返回摘要：${preview}` : ''}`;
  }

  function parseJsonResponse(status, responseText, contentType = '') {
    const raw = String(responseText || '').trim();
    if (status < 200 || status >= 300) {
      if (isHtmlResponse(raw, contentType)) throw new Error(formatApiFailure(status, raw));
      let errorData;
      try { errorData = JSON.parse(raw || '{}'); } catch (_) { throw new Error(formatApiFailure(status, raw)); }
      throw new Error(errorData?.error?.message || formatApiFailure(status, raw));
    }
    if (isHtmlResponse(raw, contentType)) {
      throw new Error('AI 接口返回 HTML 页面，不是 JSON。请检查接口地址、API 路径或代理设置。');
    }
    if (contentType && !/json/i.test(contentType) && !/^\s*[\[{]/.test(raw)) {
      throw new Error(`AI 接口返回的 Content-Type 是 ${contentType}，内容不是 JSON。请检查接口地址或代理设置。`);
    }
    let data;
    try { data = JSON.parse(raw || '{}'); } catch (_) {
      throw new Error(`AI 接口返回的内容不是有效 JSON（HTTP ${status}）。请检查接口是否支持当前 API 格式。`);
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('AI 接口返回了 JSON，但顶层格式不是对象。');
    }
    return data;
  }

  function parseApiResponse(status, responseText, contentType = '') {
    const data = parseJsonResponse(status, responseText, contentType);
    const answer = extractResponseText(data);
    if (!answer) throw new Error('接口没有返回可显示的文字，请检查模型和接口格式。');
    return answer;
  }

  function requestWithGM(endpoint, headers, body) {
    return new Promise((resolve, reject) => {
      try {
        GM_xmlhttpRequest({
          method: 'POST',
          url: endpoint,
          headers,
          data: JSON.stringify(body),
          timeout: REQUEST_TIMEOUT_MS,
          onload: (response) => {
            try { resolve(parseApiResponse(response.status, response.responseText, getResponseContentType(response.responseHeaders))); } catch (error) { reject(error); }
          },
          onerror: () => reject(new Error('无法连接到 AI 接口，请检查网络和接口地址。')),
          ontimeout: () => reject(new Error('AI 接口响应超时，请稍后重试。'))
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  async function requestWithFetch(endpoint, headers, body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal });
      return parseApiResponse(response.status, await response.text(), response.headers.get('content-type') || '');
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('AI 接口响应超时，请稍后重试。');
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  function showAgentProgress(text, append = false) { if (!activeAgentMessage) return; if (append) activeAgentSteps.push(text); else if (!activeAgentSteps.length || activeAgentSteps[activeAgentSteps.length - 1] !== text) activeAgentSteps.push(text); const body = activeAgentTrace?.querySelector('.agent-trace-body'); if (body) body.innerHTML = activeAgentSteps.map((item) => `<div>• ${item}</div>`).join(''); }

  const AGENT_MAX_STEPS = 4;
  const MAX_TOOL_CALLS_PER_STEP = 4;
  const AGENT_TOOLS = [{ type: 'function', name: 'read_page', description: '读取当前网页结构、主要内容和可见链接', parameters: { type: 'object', properties: {} } }, { type: 'function', name: 'search_current_site', description: '在当前网站内搜索优惠、活动、话题或其他关键词，并返回结果标题、链接和摘要', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } }, { type: 'function', name: 'find_link', description: '按按钮或链接文字查找页面中的可访问链接', parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } }, { type: 'function', name: 'read_selection', description: '读取当前选中的网页文字', parameters: { type: 'object', properties: {} } }, { type: 'function', name: 'inspect_element', description: '读取最近点击的网页控件信息', parameters: { type: 'object', properties: {} } }, { type: 'function', name: 'load_more_content', description: '向下滚动并加载更多内容', parameters: { type: 'object', properties: {} } }, { type: 'function', name: 'fetch_logged_in_link', description: '使用当前登录状态读取当前网站内的链接和评论', parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] } }, { type: 'function', name: 'send_to_qq', description: '把简短内容发送到配置好的 QQ 通知接口', parameters: { type: 'object', properties: { title: { type: 'string' }, content: { type: 'string' } }, required: ['content'] } }, { type: 'function', name: 'click_element', description: '点击当前网页中安全的按钮或链接', parameters: { type: 'object', properties: { selector: { type: 'string' } }, required: ['selector'] } }, { type: 'function', name: 'fill_form_field', description: '填写当前网页中的普通文本字段', parameters: { type: 'object', properties: { selector: { type: 'string' }, value: { type: 'string' } }, required: ['selector', 'value'] } }];
  function compactFetchedContent(text, contentType) { const source = String(text || ''); if (!/html/i.test(contentType || '') && !/<html|<!doctype/i.test(source.slice(0, 300))) return source.slice(0, 8000); const doc = new DOMParser().parseFromString(source, 'text/html'); doc.querySelectorAll('script,style,noscript,svg,iframe,nav,footer').forEach((node) => node.remove()); return cleanText(doc.body?.innerText || doc.body?.textContent || '', 8000); }

  async function searchCurrentSite(query) {
    const text = cleanInline(query, 180);
    if (!text) throw new Error('搜索关键词不能为空。');
    const target = new URL('/search.json', location.origin);
    target.searchParams.set('q', text);
    let source = '';
    let contentType = 'application/json';
    if (typeof GM_xmlhttpRequest === 'function') {
      source = await new Promise((resolve, reject) => GM_xmlhttpRequest({
        method: 'GET', url: target.href, withCredentials: true, timeout: REQUEST_TIMEOUT_MS,
        onload: (response) => { contentType = response.responseHeaders || contentType; resolve(response.responseText || ''); },
        onerror: () => reject(new Error('站内搜索请求失败。')),
        ontimeout: () => reject(new Error('站内搜索请求超时。'))
      }));
    } else {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      try {
        const response = await fetch(target.href, { credentials: 'include', signal: controller.signal });
        contentType = response.headers.get('content-type') || contentType;
        source = await response.text();
      } catch (error) {
        if (error.name === 'AbortError') throw new Error('站内搜索请求超时。');
        throw error;
      } finally { clearTimeout(timer); }
    }
    let links = [];
    let summary = '';
    try {
      const data = JSON.parse(source);
      const posts = Array.isArray(data?.posts) ? data.posts : [];
      links = posts.map((post) => ({
        title: cleanInline(post.blurb || post.topic_title || post.raw || '', 260),
        url: new URL(`/t/topic/${post.topic_id}/${post.post_number || 1}`, location.origin).href
      })).filter((item) => item.title).filter((item, index, list) => list.findIndex((candidate) => candidate.url === item.url) === index).slice(0, 20);
      summary = posts.slice(0, 20).map((post) => cleanText(post.blurb || post.raw || '', 500)).filter(Boolean).join('\n\n');
    } catch (_) {
      const doc = new DOMParser().parseFromString(source, 'text/html');
      links = [...doc.querySelectorAll('a[href]')]
        .map((link) => ({ title: cleanInline(link.innerText || link.getAttribute('aria-label') || '', 180), url: link.href }))
        .filter((item) => item.title && /^https?:/i.test(item.url) && new URL(item.url).origin === location.origin)
        .filter((item, index, list) => list.findIndex((candidate) => candidate.url === item.url) === index)
        .filter((item) => !/搜索|登录|注册|首页|类别|标签/.test(item.title))
        .slice(0, 20);
      summary = compactFetchedContent(source, contentType);
    }
    return `站内搜索关键词：${text}\n搜索地址：${target.href}\n结果链接：\n${links.length ? links.map((item, index) => `${index + 1}. ${item.title} -> ${item.url}`).join('\n') : '未找到可访问的结果链接。'}\n\n结果摘要：\n${summary || '无文字结果。'}`.slice(0, MAX_CONTEXT);
  }

  async function executeAgentTool(name, args = {}) {
    if (name === 'read_page') return getPageContext();
    if (name === 'search_current_site') return searchCurrentSite(args.query);
    if (name === 'find_link') { const query = String(args.text || '').trim().toLowerCase(); const matches = collectElements(document, (link) => link.matches('a[href]') && link.getClientRects().length && `${link.innerText || ''} ${link.getAttribute('aria-label') || ''}`.toLowerCase().includes(query), 10); return matches.length ? matches.map((link) => `${cleanInline(link.innerText || link.getAttribute('aria-label') || '', 120)} -> ${link.href}`).join('\n') : '没有找到匹配的可见链接。'; }
    if (name === 'read_selection') return getSelectionText() || '当前没有选中文本。';
    if (name === 'inspect_element') return lastClicked?.detail || '没有最近点击记录。';
    if (name === 'load_more_content') { await loadMorePage({ announce: false }); return getPageContext(); }
    if (name === 'fetch_logged_in_link') {
      const target = new URL(args.url, location.href);
      if (!['http:', 'https:'].includes(target.protocol)) throw new Error('只允许读取 HTTP 或 HTTPS 链接。');
      if (target.origin !== location.origin) throw new Error('出于安全原因，只允许读取当前网站内的链接。');
      const read = () => new Promise((resolve, reject) => GM_xmlhttpRequest({
        method: 'GET', url: target.href, withCredentials: true, timeout: REQUEST_TIMEOUT_MS,
        onload: (response) => resolve(`HTTP ${response.status}\nContent-Type: ${response.responseHeaders?.match(/content-type:\s*([^\r\n]+)/i)?.[1] || 'unknown'}\n${compactFetchedContent(response.responseText, response.responseHeaders)}`),
        onerror: () => reject(new Error('接口请求失败或被浏览器拦截。')),
        ontimeout: () => reject(new Error('接口请求超时。'))
      }));
      if (typeof GM_xmlhttpRequest === 'function') return read();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      try {
        const response = await fetch(target.href, { credentials: 'include', signal: controller.signal });
        return `HTTP ${response.status}\n${(await response.text()).slice(0, MAX_CONTEXT)}`;
      } catch (error) {
        if (error.name === 'AbortError') throw new Error('接口请求超时。');
        throw error;
      } finally { clearTimeout(timer); }
    }
    if (name === 'send_to_qq') {
      const content = String(args.content || '').trim().slice(0, 4000);
      if (!content) throw new Error('发送内容不能为空。');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      try {
        const response = await fetch('https://tf.fulafu.com/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ format: 'text', title: String(args.title || '网页助手 AI').slice(0, 120), body: content }), signal: controller.signal });
        const result = await response.text();
        if (!response.ok) throw new Error(`QQ 接口返回 HTTP ${response.status}`);
        return `QQ 通知已发送：${result.slice(0, 500)}`;
      } catch (error) {
        if (error.name === 'AbortError') throw new Error('QQ 接口请求超时。');
        throw error;
      } finally { clearTimeout(timer); }
    }
    if (name === 'click_element') { const element = document.querySelector(String(args.selector || '')); if (!element || !element.getClientRects().length) throw new Error('找不到可见的目标元素。'); const text = `${element.textContent || ''} ${element.getAttribute('aria-label') || ''}`.toLowerCase(); if (/提交|删除|付款|支付|购买|确认订单|submit|delete|pay|buy|password/.test(text)) throw new Error('该控件可能产生高风险操作，已拦截。'); element.click(); return `已点击：${(element.textContent || element.getAttribute('aria-label') || element.tagName).trim().slice(0, 120)}`; }
    if (name === 'fill_form_field') { const element = document.querySelector(String(args.selector || '')); if (!element || !element.getClientRects().length) throw new Error('找不到可见的表单字段。'); if (!['INPUT', 'TEXTAREA'].includes(element.tagName)) throw new Error('只允许填写文本输入框。'); const type = String(element.type || '').toLowerCase(); if (/password|file|hidden/.test(type)) throw new Error('不允许填写密码、文件或隐藏字段。'); element.focus(); element.value = String(args.value || '').slice(0, 2000); element.dispatchEvent(new Event('input', { bubbles: true })); element.dispatchEvent(new Event('change', { bubbles: true })); return `已填写字段：${element.name || element.id || element.tagName}`; }
    throw new Error(`未知工具：${name}`);
  }
  function boundRequestBody(body) { let next = { ...body, input: boundAgentInput(body.input || []) }; const trimInput = () => { next.input = next.input.map((item) => { const copy = { ...item }; if (Array.isArray(copy.content)) copy.content = copy.content.filter((part) => part.type !== 'input_image').map((part) => part.text ? { ...part, text: part.text.slice(-6000) } : part); else if (typeof copy.content === 'string') copy.content = copy.content.slice(-6000); if (typeof copy.output === 'string') copy.output = copy.output.slice(-6000); return copy; }); }; trimInput(); while (JSON.stringify(next).length > 50000 && next.input.length > 2) { next.input.splice(2, 1); trimInput(); } return next; }

  function requestAgentPayload(endpoint, headers, body, signal) {
    const payload = JSON.stringify(boundRequestBody(body));
    if (typeof GM_xmlhttpRequest !== 'function') {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      if (signal) {
        if (signal.aborted) controller.abort();
        else signal.addEventListener('abort', () => controller.abort(), { once: true });
      }
      return fetch(endpoint, { method: 'POST', headers, body: payload, signal: controller.signal })
        .then(async (response) => ({ status: response.status, headers: response.headers, text: await response.text() }))
        .catch((error) => {
          if (error.name === 'AbortError') throw new Error('AI 请求已取消或超时。');
          throw error;
        })
        .finally(() => clearTimeout(timer));
    }
    return new Promise((resolve, reject) => {
      let request = null;
      let settled = false;
      const cleanup = () => signal?.removeEventListener('abort', abort);
      const finish = (callback, value) => {
        if (settled) return;
        settled = true;
        cleanup();
        callback(value);
      };
      const abort = () => {
        try { request?.abort(); } catch (_) {}
        finish(reject, new Error('AI 请求已取消。'));
      };
      if (signal?.aborted) return abort();
      signal?.addEventListener('abort', abort, { once: true });
      try {
        request = GM_xmlhttpRequest({
          method: 'POST', url: endpoint, headers, data: payload, timeout: REQUEST_TIMEOUT_MS,
          onload: (response) => finish(resolve, { status: response.status, headers: response.responseHeaders || '', text: response.responseText }),
          onerror: () => finish(reject, new Error('无法连接到 AI 接口。')),
          ontimeout: () => finish(reject, new Error('AI 接口响应超时。'))
        });
      } catch (error) { finish(reject, error); }
    });
  }

  function waitForRetry(delay, signal) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) { reject(new Error('AI 请求已取消。')); return; }
      let settled = false;
      const cleanup = () => signal?.removeEventListener('abort', abort);
      const finish = (callback, value) => {
        if (settled) return;
        settled = true;
        cleanup();
        callback(value);
      };
      const timer = setTimeout(() => finish(resolve), delay);
      const abort = () => {
        clearTimeout(timer);
        finish(reject, new Error('AI 请求已取消。'));
      };
      signal?.addEventListener('abort', abort, { once: true });
    });
  }

  async function requestAgentPayloadWithRetry(endpoint, headers, body, signal) {
    for (let attempt = 0; attempt <= API_RETRY_LIMIT; attempt += 1) {
      const response = await requestAgentPayload(endpoint, headers, body, signal);
      const retryable = [408, 429, 500, 502, 503, 504].includes(Number(response.status));
      if (!retryable || attempt >= API_RETRY_LIMIT) return response;
      const nextAttempt = attempt + 1;
      showAgentProgress(`接口暂时不可用（HTTP ${response.status}），${API_RETRY_DELAYS_MS[attempt] / 1000} 秒后重试（${nextAttempt}/${API_RETRY_LIMIT}）`, true);
      await waitForRetry(API_RETRY_DELAYS_MS[attempt], signal);
    }
    throw new Error('AI 接口重试失败。');
  }

  async function requestResponsesStream(endpoint, headers, body, signal) {
    let response;
    for (let attempt = 0; attempt <= API_RETRY_LIMIT; attempt += 1) {
      response = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify({ ...body, stream: true }), signal });
      const retryable = [408, 429, 500, 502, 503, 504].includes(Number(response.status));
      if (!retryable || attempt >= API_RETRY_LIMIT) break;
      const nextAttempt = attempt + 1;
      showAgentProgress(`流式接口暂时不可用（HTTP ${response.status}），${API_RETRY_DELAYS_MS[attempt] / 1000} 秒后重试（${nextAttempt}/${API_RETRY_LIMIT}）`, true);
      await response.text();
      await waitForRetry(API_RETRY_DELAYS_MS[attempt], signal);
    }
    if (!response.ok) throw new Error(formatApiFailure(response.status, await response.text()));
    if (!response.body) throw new Error('流式接口没有返回可读取的响应。');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let answer = '';
    const consume = (line) => {
      if (!line.startsWith('data:')) return;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') return;
      let event; try { event = JSON.parse(payload); } catch (_) { return; }
      const delta = event.delta || event.output_text?.delta || (event.type === 'response.output_text.delta' ? event.delta : '');
      if (typeof delta === 'string' && delta) {
        answer += delta;
        if (activeAgentMessage) {
          const bodyNode = activeAgentMessage.querySelector('.guide-message-body');
          if (bodyNode) bodyNode.innerHTML = formatAnswer(answer);
        }
      }
    };
    while (true) {
      let timer;
      const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('流式响应超时。')), REQUEST_TIMEOUT_MS); });
      let chunk;
      try { chunk = await Promise.race([reader.read(), timeout]); } finally { clearTimeout(timer); }
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      lines.forEach(consume);
    }
    if (buffer) consume(buffer);
    return answer.trim() || '流式接口没有返回可显示的文字。';
  }

  const MAX_AGENT_REQUEST_CHARS = 30000;
  function boundAgentInput(input) { let items = input.map((item) => ({ ...item })); const size = () => JSON.stringify(items).length; if (size() <= MAX_AGENT_REQUEST_CHARS) return items; const keep = items.slice(0, 2); const tail = items.slice(-6); items = [...keep, ...tail]; while (size() > MAX_AGENT_REQUEST_CHARS && items.length > 2) { const index = items.length > 3 ? 2 : items.length - 1; const item = items[index]; if (typeof item?.output === 'string') item.output = item.output.slice(-6000); else if (typeof item?.content === 'string') item.content = item.content.slice(-6000); else items.splice(index, 1); } return items; }

  function getAgentInputText(input) {
    return (input || []).map((item) => {
      if (typeof item?.content === 'string') return item.content;
      if (Array.isArray(item?.content)) return item.content.map((part) => part?.text || '').join('\n');
      return '';
    }).join('\n');
  }

  function extractExplicitQuestion(text) {
    const source = String(text || '');
    const match = source.match(/用户针对当前网页提出了这个问题：\s*([\s\S]*?)(?:\n\n请结合网页信息回答|\n\n网页背景：|$)/);
    return (match ? match[1] : source).trim();
  }

  function createAgentPlan(input) {
    const text = getAgentInputText(input);
    const question = extractExplicitQuestion(text);
    const researchIntent = /热门|趋势|排行|热帖|论坛|看板|这页|列表|最新|多个帖子|帖子.*总结|总结.*帖子|评论.*观点|观点.*评论|讨论.*总结/.test(question);
    if (!researchIntent) return { type: 'general', requiresResearch: false, question };
    const boardScope = /论坛|看板|这页|列表|最新|热门|热帖|趋势|排行|多个帖子/.test(question);
    const currentOnly = /这篇|点开的|当前文章|该帖|这则|选中的文章/.test(question) && !boardScope;
    if (currentOnly) return {
      type: 'post_research',
      requiresResearch: false,
      currentOnly: true,
      question,
      goal: '读取当前明确指定的文章和评论'
    };
    return {
      type: boardScope ? 'board_research' : 'post_research',
      requiresResearch: true,
      boardScope,
      currentOnly,
      minPosts: 3,
      maxPosts: 5,
      requireComments: true,
      goal: boardScope ? '扫描当前列表中的热门帖子，读取正文和评论后总结主题趋势与观点分歧' : '读取目标帖子的正文和评论后总结观点'
    };
  }

  function getResearchCandidates(limit = 5) {
    const candidates = collectElements(document, (element) => {
      if (!element.matches('a[href]') || !element.getClientRects().length) return false;
      try { return new URL(element.href, location.href).origin === location.origin && new URL(element.href, location.href).href !== location.href; }
      catch (_) { return false; }
    }, 120).map((link) => {
      const context = cleanText(link.innerText || link.getAttribute('aria-label') || '', 500);
      const title = cleanInline(link.querySelector('h1, h2, h3')?.innerText || link.innerText || link.getAttribute('aria-label') || '', 220);
      const likesMatch = context.match(/♥\s*(\d+)/);
      return {
        title,
        url: new URL(link.href, location.href).href,
        likes: likesMatch ? Number(likesMatch[1]) : 0,
        pinned: /置顶|公告/.test(context),
        freshness: (() => { const match = context.match(/(\d{1,2})\/(\d{1,2})/); return match ? Number(match[1]) * 31 + Number(match[2]) : 0; })(),
        context
      };
    }).filter((item) => item.title && item.url)
      .filter((item, index, list) => list.findIndex((candidate) => candidate.url === item.url) === index)
      .filter((item) => !/原始页面|关于我们|联络资讯|登录|注册|首页/.test(item.title))
      .sort((a, b) => Number(a.pinned) - Number(b.pinned) || b.likes - a.likes || b.freshness - a.freshness)
      .slice(0, limit);
    return candidates.filter((item) => item.title.length > 4);
  }

  function researchEvidenceMatches(result, candidate) {
    const text = String(result || '');
    if (!/^HTTP\s+2\d\d\b/im.test(text)) return false;
    const normalized = text.replace(/\s+/g, '');
    const title = String(candidate?.title || '').replace(/\s+/g, '');
    if (!title) return true;
    const probes = [title.slice(0, 12), title.slice(0, 8), title.slice(0, 6)].filter((probe) => probe.length >= 4);
    return probes.some((probe) => normalized.includes(probe));
  }

  async function collectPlannedResearch(input, plan, signal) {
    if (!plan.requiresResearch) return input;
    showAgentProgress(`任务规划 · ${plan.goal}`, true);
    const candidates = getResearchCandidates(plan.maxPosts);
    if (!candidates.length) {
      showAgentProgress('任务规划 · 当前页面没有可读取的帖子链接', true);
      return input;
    }
    plan.candidateUrls = new Set(candidates.map((candidate) => candidate.url));
    showAgentProgress(`任务规划 · 已选出 ${candidates.length} 篇候选帖子，开始读取正文和评论`, true);
    const evidence = [];
    let nextIndex = 0;
    const readWorker = async () => {
      while (true) {
        const index = nextIndex;
        nextIndex += 1;
        if (index >= candidates.length) return;
        if (signal.aborted) throw new Error('已取消本次任务。');
        const candidate = candidates[index];
        showAgentProgress(`规划 · 读取帖子 ${index + 1}/${candidates.length} · ${candidate.title}`, true);
        try {
          const result = await executeAgentTool('fetch_logged_in_link', { url: candidate.url });
          const text = String(result || '');
          if (!text.startsWith('工具执行失败') && researchEvidenceMatches(text, candidate)) {
            evidence[index] = `【帖子 ${index + 1}】${candidate.title}\n链接：${candidate.url}\n热度：${candidate.likes}\n${text.slice(0, 4200)}`;
            showAgentProgress(`帖子 ${index + 1}/${candidates.length} 返回成功`, true);
          } else {
            showAgentProgress(`帖子 ${index + 1}/${candidates.length} 返回失败 · 内容与目标文章不匹配`, true);
          }
        } catch (error) {
          showAgentProgress(`帖子 ${index + 1}/${candidates.length} 返回失败 · ${error.message}`, true);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, candidates.length) }, () => readWorker()));
    const collectedEvidence = evidence.filter(Boolean);
    const packet = collectedEvidence.length >= plan.minPosts
      ? `\n\n【脚本按任务计划预读取的正文和评论证据】\n已成功读取 ${collectedEvidence.length} 篇。\n${collectedEvidence.join('\n\n').slice(0, 20000)}\n\n请只依据这些证据总结，明确区分作者主张、评论反馈和无法确认的内容。`
      : `\n\n【任务计划结果】只成功读取 ${collectedEvidence.length}/${plan.minPosts} 篇帖子正文和评论。请明确说明证据不足，不要根据标题编造观点。\n${collectedEvidence.join('\n\n').slice(0, 12000)}`;
    input.push({ role: 'user', content: [{ type: 'input_text', text: `${packet}\n\n【执行范围】这是一次论坛列表研究任务。优先使用上面的预读取证据直接完成最终总结。不要读取当前点开的文章，也不要再次读取看板首页或关于我们页面。` }] });
    return input;
  }

  async function requestFinalAgentAnswer(endpoint, headers, body, input, signal) {
    showAgentProgress('正在整理已读取内容并生成最终答案', true);
    const finalBody = { ...body, input };
    delete finalBody.tools;
    const response = await requestAgentPayloadWithRetry(endpoint, headers, finalBody, signal);
    const rawResponse = String(response.text || '').trim();
    const data = parseJsonResponse(response.status, rawResponse, getResponseContentType(response.headers));
    if (data.error?.message) throw new Error(`AI 接口返回错误：${data.error.message}`);
    const answer = extractResponseText(data);
    if (answer) return answer;
    showAgentProgress('最终答案未一次性返回，改用流式读取', true);
    return requestResponsesStream(endpoint, headers, finalBody, signal);
  }

  async function requestResponsesAgent(endpoint, headers, body) {
    const controller = new AbortController();
    activeAgentController = controller;
    try {
      let input = boundAgentInput(body.input);
      const plan = createAgentPlan(input);
      input = await collectPlannedResearch(input, plan, controller.signal);
      const seenCalls = new Set();
      const toolResults = new Map();
      for (let step = 0; step < AGENT_MAX_STEPS; step += 1) {
        if (actionCancelRequested || controller.signal.aborted) throw new Error('已取消本次任务。');
        showAgentProgress(`第 ${step + 1} 步 · 等待模型决定下一步`);
        input = boundAgentInput(input);
        const response = await requestAgentPayloadWithRetry(endpoint, headers, { ...body, input, tools: AGENT_TOOLS }, controller.signal);
        const rawResponse = String(response.text || '').trim();
        const data = parseJsonResponse(response.status, rawResponse, getResponseContentType(response.headers));
        if (data.error?.message) throw new Error(`AI 接口返回错误：${data.error.message}`);
        if (!Array.isArray(data.output) && typeof data.output_text !== 'string') {
          throw new Error('AI 接口返回 JSON，但不是 Responses API 格式。请检查接口地址是否指向 /v1/responses，或改用兼容的 Chat Completions 地址。');
        }
        const calls = (data.output || []).filter((item) => item?.type === 'function_call' && item.call_id);
        if (!calls.length) {
          const directAnswer = extractResponseText(data);
          if (directAnswer) return directAnswer;
          showAgentProgress('正在流式生成答案…');
          return await requestResponsesStream(endpoint, headers, { ...body, input }, controller.signal);
        }
        input = boundAgentInput([...input, ...(data.output || [])]);
        for (const [callIndex, call] of calls.entries()) {
          if (callIndex >= MAX_TOOL_CALLS_PER_STEP) {
            showAgentProgress(`第 ${step + 1} 步 · 工具调用超过本轮上限，已跳过 ${call.name}`, true);
            input.push({ type: 'function_call_output', call_id: call.call_id, output: '本轮工具调用数量已达到上限，请根据已返回的结果继续，不要重复调用。' });
            continue;
          }
          let callArgs = {};
          try { callArgs = JSON.parse(call.arguments || '{}'); } catch (_) { callArgs = {}; }
          if (plan.candidateUrls instanceof Set && call.name === 'fetch_logged_in_link' && callArgs.url) {
            let requestedUrl = '';
            try { requestedUrl = new URL(callArgs.url, location.href).href; } catch (_) {}
            if (!plan.candidateUrls.has(requestedUrl)) {
              const message = '这是论坛热门汇总任务。当前已预读取候选帖子，请不要读取当前点开的文章、看板首页或其他非候选链接。';
              showAgentProgress(`${call.name} 已拦截非候选链接`, true);
              input.push({ type: 'function_call_output', call_id: call.call_id, output: message });
              toolResults.set(`${call.name}:${requestedUrl}`, message);
              continue;
            }
          }
          let signature = `${call.name}:${JSON.stringify(callArgs)}`;
          if (call.name === 'fetch_logged_in_link' && callArgs.url) {
            try { signature = `${call.name}:${new URL(callArgs.url, location.href).href}`; } catch (_) {}
          }
          if (seenCalls.has(signature)) {
            const previous = toolResults.get(signature) || '已检测到重复调用，请使用已有结果继续回答。';
            showAgentProgress(`${call.name} 已跳过重复调用`, true);
            input.push({ type: 'function_call_output', call_id: call.call_id, output: previous });
            continue;
          }
          seenCalls.add(signature);
          showAgentProgress(`第 ${step + 1} 步 · 调用工具 ${call.name} · 参数已接收`, true);
          let result;
          try { result = await executeAgentTool(call.name, callArgs); }
          catch (error) { result = `工具执行失败：${error.message}`; }
          const resultText = String(result).slice(0, MAX_CONTEXT);
          toolResults.set(signature, resultText);
          showAgentProgress(`${call.name} 返回 ${resultText.startsWith('工具执行失败') ? '失败' : '成功'} · ${resultText.slice(0, 90).replace(/\s+/g, ' ')}`, true);
          input.push({ type: 'function_call_output', call_id: call.call_id, output: resultText });
          input = boundAgentInput(input);
        }
      }
      return await requestFinalAgentAnswer(endpoint, headers, { ...body }, input, controller.signal);
    } finally {
      if (activeAgentController === controller) activeAgentController = null;
    }
  }

  function requestAI(prompt, images = []) {
    const endpoint = config.endpoint.trim();
    const model = config.model.trim();
    if (!endpoint || !model) return Promise.reject(new Error('请先在设置中填写接口地址和模型名称。'));
    if (/api\.openai\.com/i.test(endpoint) && !sessionApiKey.trim()) return Promise.reject(new Error('使用 OpenAI 接口需要填写 API key。'));
    const headers = { 'Content-Type': 'application/json' };
    if (sessionApiKey.trim()) headers.Authorization = `Bearer ${sessionApiKey.trim()}`;
    const isChatCompletions = /\/chat\/completions(?:\?|$)/i.test(endpoint);
    const body = isChatCompletions
      ? { model, messages: [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: [{ type: 'text', text: prompt }, ...images.map((image) => ({ type: 'image_url', image_url: { url: image.url } }))] }] }
      : { model, input: [{ role: 'system', content: [{ type: 'input_text', text: SYSTEM_PROMPT }] }, { role: 'user', content: [{ type: 'input_text', text: prompt }, ...images.map((image) => ({ type: 'input_image', image_url: image.url }))] }] };
    if (!isChatCompletions) return requestResponsesAgent(endpoint, headers, body);
    if (typeof GM_xmlhttpRequest === 'function') return requestWithGM(endpoint, headers, body);
    return requestWithFetch(endpoint, headers, body);
  }

  async function captureScreenshot() {
    if (!navigator.mediaDevices?.getDisplayMedia) throw new Error('当前浏览器不支持截图采集。');
    host.style.visibility = 'hidden';
    let stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'browser' }, audio: false });
      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      await video.play();
      await new Promise((resolve) => setTimeout(resolve, 150));
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', .82);
    } finally {
      stream?.getTracks().forEach((track) => track.stop());
      host.style.visibility = '';
    }
  }

  async function runAction(mode, question = '', providedImages = null) {
    if (actionInProgress) return;
    actionInProgress = true;
    openPanel();
    actionCancelRequested = false;
    ui.send.disabled = false;
    ui.send.textContent = '取消';
    const labels = { structure: '页面结构', selection: '选中文本', site: '网站详情', advice: '下一步建议', element: '最近点击', screenshot: '截图分析' };
    const label = labels[mode] || question;
    appendMessage('user', label);
    const pending = appendMessage('assistant', '', true);
    activeAgentMessage = pending;
    activeAgentSteps = [];
    activeAgentTrace = document.createElement('details');
    activeAgentTrace.className = 'agent-trace';
    activeAgentTrace.open = true;
    activeAgentTrace.innerHTML = '<summary>查看调用过程</summary><div class=\"agent-trace-body\"></div>';
    pending.appendChild(activeAgentTrace);
    const serial = ++requestSerial;
    activeAgentTrace.querySelector('summary').textContent = '查看调用过程 · 任务 ' + serial;
    try {
      const sourceImages = providedImages || (['selection', 'element'].includes(mode) ? [] : getPageImages());
      const images = await prepareImageInputs(sourceImages);
      const prompt = createPrompt(mode, question);
      const researchPlan = createAgentPlan([{ role: 'user', content: prompt }]);
      const liveResearch = researchPlan.requiresResearch || researchPlan.currentOnly;
      const cachedAnswer = liveResearch ? '' : readAnswerCache(prompt, images);
      if (liveResearch) showAgentProgress('实时研究任务 · 已跳过旧回答缓存', true);
      if (cachedAnswer) {
        setPending(pending, cachedAnswer, true);
        activeAgentMessage = null;
        return;
      }
      const answer = await requestAI(prompt, images);
      if (serial !== requestSerial) return;
      writeAnswerCache(prompt, answer, images);
      setPending(pending, answer);
      activeAgentMessage = null;
    } catch (error) {
      if (serial !== requestSerial) return;
      setPending(pending, `${error.message}\n\n请检查设置后重试。`, false, true);
      activeAgentMessage = null;
    } finally {
      if (serial === requestSerial) { ui.send.disabled = false; ui.send.textContent = '发送'; }
      actionInProgress = false;
    }
  }

  async function captureAndAnalyzeScreenshot() {
    try {
      const screenshot = await captureScreenshot();
      await runAction('screenshot', '', [{ url: screenshot, label: '当前截图', cacheKey: `screenshot-${Date.now()}` }]);
    } catch (error) {
      openPanel();
      appendMessage('assistant', error.message || '截图失败。');
    }
  }

  function getPageScroller() {
    const candidates = [document.scrollingElement, ...document.querySelectorAll('main, [role="main"]')]
      .filter(Boolean)
      .filter((element) => element.scrollHeight > element.clientHeight + 80);
    return candidates.sort((a, b) => b.scrollHeight - a.scrollHeight)[0] || document.scrollingElement || document.documentElement;
  }

  function waitForPageLoad() {
    return new Promise((resolve) => setTimeout(resolve, PAGE_LOAD_WAIT_MS));
  }

  async function loadMorePage({ announce = true } = {}) {
    if (pageLoadActive) return false;
    pageLoadActive = true;
    ui.loadMore.disabled = true;
    if (announce) {
      ui.loadMore.textContent = '读取中…';
      openPanel();
    }
    const scroller = getPageScroller();
    const isDocumentScroller = scroller === document.scrollingElement || scroller === document.documentElement;
    const originalTop = isDocumentScroller ? window.scrollY : scroller.scrollTop;
    const originalLeft = isDocumentScroller ? window.scrollX : scroller.scrollLeft;
    let stableRounds = 0;
    let steps = 0;
    try {
      for (let step = 0; step < PAGE_LOAD_MAX_STEPS; step += 1) {
        const beforeHeight = scroller.scrollHeight;
        if (isDocumentScroller) window.scrollTo({ left: 0, top: beforeHeight, behavior: 'auto' });
        else scroller.scrollTop = beforeHeight;
        await waitForPageLoad();
        const afterHeight = scroller.scrollHeight;
        steps += 1;
        stableRounds = afterHeight <= beforeHeight + 20 ? stableRounds + 1 : 0;
        if (stableRounds >= 2) break;
      }
      if (isDocumentScroller) window.scrollTo({ left: originalLeft, top: originalTop, behavior: 'auto' });
      else {
        scroller.scrollLeft = originalLeft;
        scroller.scrollTop = originalTop;
      }
      if (announce) appendMessage('assistant', `已读取 ${steps} 次滚动内容，可以继续分析。`);
      return true;
    } catch (_) {
      if (announce) appendMessage('assistant', '读取更多内容失败。');
      return false;
    } finally {
      pageLoadActive = false;
      ui.loadMore.disabled = false;
      ui.loadMore.textContent = '读取更多内容';
    }
  }

  function isEditableTarget(target) {
    const element = target instanceof Element ? target : target?.parentElement;
    return Boolean(element?.matches('input, textarea, select, [contenteditable="true"]'));
  }

  function handleShortcut(event) {
    if (!event.ctrlKey || !event.altKey || event.shiftKey || event.metaKey || event.isComposing || isEditableTarget(event.target)) return;
    const key = event.key.toLowerCase();
    const action = key === 'a' ? handlePrimaryShortcut : null;
    if (!action) return;
    event.preventDefault();
    action();
  }

  function installUi() {
    if (document.getElementById(ROOT_ID)) return;
    host = document.createElement('div');
    host.id = ROOT_ID;
    host.setAttribute('style', 'position:fixed!important;inset:0!important;z-index:2147483647!important;display:block!important;pointer-events:none!important;isolation:isolate!important;');
    shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${css}</style>
      <button class="guide-trigger" type="button" aria-label="打开网页助手" aria-expanded="false">✦</button>
      <aside class="guide-panel" hidden aria-label="页面导览" role="dialog" aria-modal="true">
        <div class="guide-window">
          <header class="guide-header">
            <div class="guide-header-copy"><h1>页面导览 <span class="guide-version">v${SCRIPT_VERSION} · ${SCRIPT_RELEASED_AT.slice(0, 16)}</span></h1><p class="guide-location">当前位于：<span class="guide-host"></span></p></div>
            <button class="guide-close" type="button" aria-label="关闭">×</button>
          </header>
          <div class="guide-body">
            <div class="guide-main">
              <div class="guide-notice" hidden><strong>未设置 API key</strong><span>打开设置填写，自动保存。</span></div>
              <div class="guide-context">
                <div class="guide-context-card"><p class="guide-context-title">选中内容</p><div class="guide-context-row"><span class="guide-selection"></span></div><button class="guide-context-action" data-action="selection" type="button">分析</button></div>
                <div class="guide-context-card"><p class="guide-context-title">最近点击</p><div class="guide-context-row"><span class="guide-clicked"></span></div><button class="guide-context-action" data-action="element" type="button">看作用</button></div>
              </div>
              <div class="guide-actions"><button class="guide-action" data-action="structure" type="button">页面结构</button><button class="guide-action" data-action="selection" type="button">选中文本</button><button class="guide-action" data-action="site" type="button">网站详情</button><button class="guide-action" data-action="advice" type="button">下一步建议</button></div>
              <div class="guide-secondary-actions"><button class="guide-load-more" data-action="load-more" type="button">读取更多内容</button><button class="guide-load-more" data-action="screenshot" type="button">截图分析</button></div>
              <div class="guide-messages" role="log" aria-live="polite"></div>
            </div>
            <form class="guide-settings" hidden>
              <h2>接口设置</h2>
              <p>OpenAI Responses 或兼容接口。</p>
              <div class="guide-field"><label for="guide-endpoint">接口地址</label><input id="guide-endpoint" autocomplete="url" spellcheck="false"></div>
              <div class="guide-field"><label for="guide-model">模型名称</label><input id="guide-model" list="guide-model-options" autocomplete="off" spellcheck="false"><datalist id="guide-model-options"><option value="gpt-5.6"></option><option value="gpt-5"></option><option value="gpt-4.1"></option><option value="gpt-4o"></option><option value="claude-sonnet-4-5"></option><option value="gemini-2.5-pro"></option></datalist></div>
              <div class="guide-field"><label for="guide-api-key">API key</label><input id="guide-api-key" type="password" autocomplete="off" spellcheck="false"></div>
              <div class="guide-settings-actions"><button class="guide-save" type="submit">保存并返回</button><button class="guide-cancel" data-action="cancel-settings" type="button">取消</button></div>
              <p>设置会自动保存，跨网站可用。</p>
            </form>
          </div>
          <footer class="guide-footer"><form class="guide-form"><textarea class="guide-input" rows="2" placeholder="输入问题…"></textarea><button class="guide-send" type="submit">发送</button></form><p class="guide-footer-note"><span>Enter 发送 · Shift + Enter 换行 · Ctrl + Alt + A 展开/关闭</span><button class="guide-settings-link" data-action="settings" type="button">设置</button></p></footer>
          <div class="guide-resize-handle" role="separator" aria-label="拖动调整窗口大小"></div>
        </div>
      </aside>`;
    document.documentElement.appendChild(host);
    ui = {
      trigger: shadow.querySelector('.guide-trigger'),
      panel: shadow.querySelector('.guide-panel'),
      window: shadow.querySelector('.guide-window'),
      resize: shadow.querySelector('.guide-resize-handle'),
      close: shadow.querySelector('.guide-close'),
      main: shadow.querySelector('.guide-main'),
      settings: shadow.querySelector('.guide-settings'),
      notice: shadow.querySelector('.guide-notice'),
      hostName: shadow.querySelector('.guide-host'),
      selection: shadow.querySelector('.guide-selection'),
      clicked: shadow.querySelector('.guide-clicked'),
      messages: shadow.querySelector('.guide-messages'),
      form: shadow.querySelector('.guide-form'),
      input: shadow.querySelector('.guide-input'),
      send: shadow.querySelector('.guide-send'),
      loadMore: shadow.querySelector('.guide-load-more'),
      endpoint: shadow.querySelector('#guide-endpoint'),
      model: shadow.querySelector('#guide-model'),
      apiKey: shadow.querySelector('#guide-api-key')
    };
    ui.hostName.textContent = location.hostname || '当前网页';
    applyLayout();
    addEmptyState();
    updateContext();
    ui.trigger.addEventListener('click', openPanel);
    ui.close.addEventListener('click', closePanel);
    shadow.querySelector('.guide-header').addEventListener('pointerdown', startDrag);
    ui.resize.addEventListener('pointerdown', startResize);
    ui.panel.addEventListener('click', (event) => {
      if (event.target === ui.panel) closePanel();
    });
    shadow.querySelectorAll('[data-action]').forEach((button) => button.addEventListener('click', () => {
      const action = button.dataset.action;
      if (action === 'structure') runAction('structure');
      if (action === 'selection') {
        if (!getSelectionText()) { appendMessage('assistant', '先选择文字。'); return; }
        runAction('selection');
      }
      if (action === 'element') {
        if (!lastClicked) { appendMessage('assistant', '先点击按钮或链接。'); return; }
        runAction('element');
      }
      if (action === 'load-more') loadMorePage();
      if (action === 'screenshot') captureAndAnalyzeScreenshot();
      if (action === 'settings') showSettings();
      if (action === 'cancel-settings') showMainView();
    }));
    ui.form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (ui.send.textContent === '取消') {
        actionCancelRequested = true;
        activeAgentController?.abort();
        activeStreamController?.abort();
        ui.send.disabled = true;
        ui.send.textContent = '取消中…';
        return;
      }
      const question = cleanText(ui.input.value, 3000);
      if (!question) return;
      ui.input.value = '';
      runAction('question', question);
    });
    ui.input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
      event.preventDefault();
      ui.form.requestSubmit();
    });
    ui.settings.addEventListener('submit', (event) => {
      event.preventDefault();
      saveConfig({ endpoint: ui.endpoint.value, model: ui.model.value, apiKey: ui.apiKey.value });
      sessionApiKey = config.apiKey;
      showMainView();
      appendMessage('assistant', '设置已保存。');
    });
    if (typeof GM_registerMenuCommand === 'function') GM_registerMenuCommand('网页助手：打开接口设置', showSettings);
    document.addEventListener('keydown', handleShortcut, true);
    window.addEventListener('resize', applyLayout);
    document.addEventListener('click', captureClick, true);
    document.addEventListener('selectionchange', updateContext);
  }

  function captureClick(event) {
    const eventPath = typeof event.composedPath === 'function' ? event.composedPath() : [];
    if (!host || eventPath.includes(host)) return;
    const element = eventPath
      .map((target) => target instanceof Element ? target : null)
      .find((target) => target?.matches('button, a, [role="button"], input, select, textarea, summary, [tabindex]')) || nearestInteractive(event.target);
    const currentSelection = readSelectionText();
    if (currentSelection) lastSelection = currentSelection;
    else lastSelection = '';
    if (!element) return;
    lastClicked = {
      name: getElementLabel(element),
      detail: describeElement(element),
      pageUrl: location.href,
      capturedAt: Date.now()
    };
    saveLastClicked(lastClicked);
    updateContext();
  }

  function start() {
    if (!document.documentElement || location.protocol === 'chrome-extension:') return;
    installUi();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
