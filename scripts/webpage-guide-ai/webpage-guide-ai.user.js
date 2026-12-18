// ==UserScript==
// @name         网页助手 AI
// @name:en      Webpage Guide AI
// @namespace    https://scripts.fulafu.com/
// @version      1.1.0
// @lastUpdated  2026-12-18 22:02
// @description  解释网页用途、页面内容、选中文本和按钮作用，并给出下一步建议；支持配置 AI 接口。
// @description:en Explain what a webpage is for, clarify selected text and controls, and suggest practical next steps with a configurable AI endpoint.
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

  const SCRIPT_VERSION = '1.1.0';
  const SCRIPT_RELEASED_AT = '2026-12-18 22:02:31 UTC+8';
  const ROOT_ID = 'webpage-guide-ai-root';
  const STORAGE_KEY = 'webpage-guide-ai-config-v1';
  const MAX_PAGE_TEXT = 10000;
  const MAX_CONTEXT = 14000;
  const MAX_SELECTION = 5000;
  const MAX_ELEMENT_CONTEXT = 1600;
  const REQUEST_TIMEOUT_MS = 120000;
  const LAST_CLICK_KEY = 'webpage-guide-ai-last-click-v1';
  const LAST_CLICK_TTL_MS = 10 * 60 * 1000;
  const DEFAULT_CONFIG = {
    endpoint: 'https://api.openai.com/v1/responses',
    model: 'gpt-5.6'
  };

  const SYSTEM_PROMPT = [
    '你是一个谨慎、清楚、实用的网页助手。',
    '你只能根据用户提供的网页上下文和明确的常识回答。无法确认时要说明不确定，并告诉用户如何核实。',
    '请使用简体中文回答，保留必要的英文按钮名、专有名词和代码。',
    '回答要直接面向用户的下一步行动，不要编造网页不存在的功能，也不要假装已经点击或执行了操作。',
    '涉及账号、付款、授权、删除、发布或提交时，说明可能的影响，并建议用户确认后再操作。'
  ].join('\n');

  const css = `
    :host { all: initial; }
    *, *::before, *::after { box-sizing: border-box; }
    button, input, textarea { font: inherit; }
    button { -webkit-tap-highlight-color: transparent; }
    .guide-trigger {
      position: fixed; right: 20px; bottom: 20px; z-index: 1;
      width: 48px; height: 48px; display: grid; place-items: center;
      color: #fff; background: #1d6b57; border: 0; border-radius: 50%;
      box-shadow: 0 9px 24px rgba(23, 52, 42, .24); cursor: pointer;
      font: 700 20px/1 ui-sans-serif, system-ui, sans-serif;
      transition: transform .18s ease, background-color .18s ease;
    }
    .guide-trigger:hover { background: #155443; transform: translateY(-2px); }
    .guide-trigger:focus-visible, button:focus-visible, input:focus-visible, textarea:focus-visible {
      outline: 3px solid rgba(45, 133, 107, .35); outline-offset: 2px;
    }
    .guide-panel {
      position: fixed; top: 16px; right: 16px; bottom: 16px; z-index: 2;
      width: min(410px, calc(100vw - 32px)); display: flex; flex-direction: column;
      overflow: hidden; color: #1c2d26; background: #f7faf8;
      border: 1px solid #cfddd6; border-radius: 18px;
      box-shadow: 0 22px 60px rgba(22, 46, 37, .2);
      font: 14px/1.5 ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans CJK SC", sans-serif;
    }
    .guide-panel[hidden], .guide-panel [hidden] { display: none !important; }
    .guide-header {
      display: flex; align-items: flex-start; justify-content: space-between; gap: 16px;
      padding: 18px 18px 15px; background: #edf6f1; border-bottom: 1px solid #d5e4dd;
    }
    .guide-kicker { margin: 0 0 2px; color: #28745e; font-size: 10px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
    .guide-header h1 { margin: 0; color: #153d30; font-size: 20px; line-height: 1.2; }
    .guide-host { max-width: 250px; overflow: hidden; color: #668076; font-size: 11px; text-overflow: ellipsis; white-space: nowrap; }
    .guide-close { width: 36px; height: 36px; flex: 0 0 36px; margin: -4px -5px 0 0; color: #567068; background: transparent; border: 0; border-radius: 8px; cursor: pointer; font-size: 24px; line-height: 1; }
    .guide-close:hover { color: #153d30; background: rgba(255,255,255,.7); }
    .guide-body { min-height: 0; flex: 1; overflow-y: auto; padding: 15px; }
    .guide-notice { margin-bottom: 13px; padding: 11px 12px; color: #785122; background: #fff5dd; border: 1px solid #eed9a7; border-radius: 10px; font-size: 12px; }
    .guide-notice strong { display: block; margin-bottom: 3px; color: #684112; }
    .guide-context { margin-bottom: 14px; padding: 11px 12px; background: #fff; border: 1px solid #dce8e2; border-radius: 10px; }
    .guide-context-title { margin: 0 0 7px; color: #688077; font-size: 10px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; }
    .guide-context-row { display: flex; align-items: flex-start; gap: 8px; margin-top: 5px; color: #4d655b; font-size: 12px; }
    .guide-context-row strong { flex: 0 0 56px; color: #1f5140; font-weight: 700; }
    .guide-context-row span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .guide-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-bottom: 15px; }
    .guide-action { min-height: 44px; padding: 8px 10px; color: #205c49; background: #e6f2ec; border: 1px solid #c8e1d4; border-radius: 9px; cursor: pointer; font-size: 12px; font-weight: 700; text-align: left; }
    .guide-action:hover { background: #d8ecdf; border-color: #a9d1bd; }
    .guide-messages { display: grid; gap: 10px; }
    .guide-message { padding: 11px 12px; border-radius: 11px; overflow-wrap: anywhere; }
    .guide-message.user { color: #235440; background: #e3f1e9; }
    .guide-message.assistant { color: #2e3e37; background: #fff; border: 1px solid #dce8e2; }
    .guide-message.pending { color: #668077; }
    .guide-message-label { display: block; margin-bottom: 5px; color: #6d857b; font-size: 10px; font-weight: 800; letter-spacing: .05em; text-transform: uppercase; }
    .guide-message-body { font-size: 13px; line-height: 1.65; }
    .guide-message-body h3, .guide-message-body h4 { margin: 9px 0 4px; color: #1d5542; font-size: 13px; }
    .guide-message-body h3:first-child, .guide-message-body h4:first-child { margin-top: 0; }
    .guide-message-body strong { color: #1e624b; }
    .guide-message-body code { padding: 1px 4px; color: #24513f; background: #eef5f0; border-radius: 4px; font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; }
    .guide-empty { padding: 19px 5px; color: #71857d; font-size: 12px; text-align: center; }
    .guide-footer { padding: 12px 15px 15px; background: #eef6f1; border-top: 1px solid #d5e4dd; }
    .guide-form { display: flex; align-items: flex-end; gap: 8px; }
    .guide-input { min-height: 44px; flex: 1; resize: vertical; padding: 10px 11px; color: #24372f; background: #fff; border: 1px solid #cbded4; border-radius: 9px; outline: 0; font-size: 13px; }
    .guide-send { min-width: 70px; min-height: 44px; padding: 0 12px; color: #fff; background: #1d6b57; border: 1px solid #1d6b57; border-radius: 9px; cursor: pointer; font-size: 12px; font-weight: 800; }
    .guide-send:hover { background: #155443; }
    .guide-send:disabled { opacity: .55; cursor: wait; }
    .guide-footer-note { margin: 7px 2px 0; color: #71857d; font-size: 10px; }
    .guide-settings { display: grid; gap: 13px; }
    .guide-settings h2 { margin: 0; color: #1d5542; font-size: 16px; }
    .guide-settings p { margin: -6px 0 0; color: #6b8178; font-size: 12px; }
    .guide-field { display: grid; gap: 5px; }
    .guide-field label { color: #45655a; font-size: 11px; font-weight: 800; }
    .guide-field input { width: 100%; min-height: 42px; padding: 9px 10px; color: #24372f; background: #fff; border: 1px solid #cbded4; border-radius: 8px; outline: 0; font-size: 12px; }
    .guide-settings-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
    .guide-settings-actions button { min-height: 42px; padding: 0 14px; border-radius: 8px; cursor: pointer; font-size: 12px; font-weight: 800; }
    .guide-save { color: #fff; background: #1d6b57; border: 1px solid #1d6b57; }
    .guide-cancel { color: #45655a; background: #fff; border: 1px solid #cbded4; }
    @media (max-width: 560px) {
      .guide-trigger { right: 14px; bottom: 14px; }
      .guide-panel { top: 8px; right: 8px; bottom: 8px; width: calc(100vw - 16px); border-radius: 15px; }
    }
  `;

  let config = loadConfig();
  let sessionApiKey = '';
  let host = null;
  let shadow = null;
  let ui = null;
  let lastClicked = loadLastClicked();
  let lastSelection = '';
  let requestSerial = 0;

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
        model: String(parsed?.model || DEFAULT_CONFIG.model).trim()
      };
    } catch (_) {
      return { ...DEFAULT_CONFIG };
    }
  }

  function saveConfig(nextConfig) {
    config = {
      endpoint: String(nextConfig.endpoint || DEFAULT_CONFIG.endpoint).trim(),
      model: String(nextConfig.model || DEFAULT_CONFIG.model).trim()
    };
    safeWrite(STORAGE_KEY, JSON.stringify(config));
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

  function formatAnswer(value) {
    let html = escapeHtml(value).replace(/^####\s+(.+)$/gm, '<h4>$1</h4>');
    html = html.replace(/^###\s+(.+)$/gm, '<h3>$1</h3>');
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
    return html.replace(/\n/g, '<br>');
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
    return text.length > limit ? `${text.slice(0, limit)}\n[网页内容已截断]` : text;
  }

  function getMetaDescription() {
    return document.querySelector('meta[name="description" i]')?.content || '';
  }

  function getMediaContext() {
    const images = [...document.images]
      .map((image) => {
        const label = cleanInline(image.alt || image.title || image.closest('figure')?.querySelector('figcaption')?.textContent, 220);
        return label ? `图片：${label}` : '';
      })
      .filter(Boolean)
      .slice(0, 20);
    const videos = [...document.querySelectorAll('video, audio')]
      .map((media) => {
        const label = cleanInline(media.getAttribute('aria-label') || media.title || media.closest('figure')?.querySelector('figcaption')?.textContent, 220);
        const captions = media.querySelector('track[kind="captions"], track[kind="subtitles"]');
        return `媒体：${label || '未提供文字说明'}${captions ? '，存在字幕轨道' : ''}`;
      })
      .slice(0, 10);
    return [...images, ...videos].join('\n') || '无可读取的图片 alt、图注、音视频说明或字幕信息';
  }

  function getVisibleControls() {
    return [...document.querySelectorAll('button, [role="button"], input[type="submit"], input[type="button"], a')]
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

  function getPageContext() {
    const root = document.querySelector('main, [role="main"], article') || document.body;
    const clone = root?.cloneNode(true);
    clone?.querySelectorAll('script, style, noscript, svg, nav, footer, aside, form, iframe, [aria-hidden="true"]')
      .forEach((element) => element.remove());
    const bodyText = cleanText(clone?.innerText || clone?.textContent || '', MAX_PAGE_TEXT);
    const headings = [...document.querySelectorAll('h1, h2, h3')]
      .map((element) => cleanInline(element.innerText || element.textContent, 180))
      .filter(Boolean)
      .slice(0, 25)
      .join(' | ');
    const context = [
      `页面标题：${cleanInline(document.title, 240) || '无'}`,
      `页面地址：${location.href}`,
      `网站说明：${cleanInline(getMetaDescription(), 500) || '无'}`,
      `页面标题层级：${headings || '无'}`,
      `主要可见内容：\n${bodyText || '无'}`,
      `页面上的常见操作：\n${getVisibleControls() || '无'}`,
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
    ui.selection.textContent = selection || '未选择文本';
    ui.clicked.textContent = lastClicked
      ? `${lastClicked.name}${lastClicked.pageUrl && lastClicked.pageUrl !== location.href ? '（上一页记录）' : ''}`
      : '还没有记录';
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
    message.innerHTML = `<span class="guide-message-label">${role === 'user' ? '你的问题' : '网页助手'}</span><div class="guide-message-body">${pending ? '正在整理页面信息…' : formatAnswer(text)}</div>`;
    ui.messages.appendChild(message);
    ui.messages.scrollTop = ui.messages.scrollHeight;
    return message;
  }

  function addEmptyState() {
    ui.messages.innerHTML = '<div class="guide-empty">先选择一个快捷操作，或直接输入你想知道的内容。</div>';
  }

  function setPending(message, text) {
    message.classList.remove('pending');
    const body = message.querySelector('.guide-message-body');
    body.innerHTML = formatAnswer(text);
  }

  function createPrompt(mode, question) {
    const pageContext = getPageContext();
    if (mode === 'selection') {
      return `请解释下面这段网页文字。说明它的直白含义、关键术语、可能的前置条件，以及用户下一步可以怎么做。\n\n选中的文字：\n${getSelectionText()}\n\n网页背景：\n${pageContext}`;
    }
    if (mode === 'element') {
      return `请解释用户最近点击的网页控件可能有什么作用。说明它会做什么、需要什么前置条件、可能带来的影响，以及建议的操作步骤。如果无法从上下文确认，请列出最可能的两种解释和核实方法。\n\n控件信息：\n${lastClicked?.detail || '无'}\n点击所在页面：${lastClicked?.pageUrl || location.href}\n\n网页背景：\n${pageContext}`;
    }
    if (mode === 'question') {
      return `用户针对当前网页提出了这个问题：\n${question}\n\n请结合网页信息回答，并在最后给出可执行的建议或方案。\n\n网页背景：\n${pageContext}\n\n当前选中文本：\n${getSelectionText() || '无'}\n\n最近点击的控件：\n${lastClicked?.detail || '无'}`;
    }
    return `请分析这个网页，帮助第一次访问的用户理解它。请按以下顺序回答：\n1. 这是做什么的网站或页面\n2. 当前页面的主要内容和重点\n3. 用户可以完成哪些事情\n4. 重要按钮、链接或流程的作用\n5. 给用户的下一步建议和可选方案\n如果页面内容不足，请明确指出需要用户补充什么。\n\n网页背景：\n${pageContext}`;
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

  function parseApiResponse(status, responseText) {
    let data;
    try {
      data = JSON.parse(responseText || '{}');
    } catch (_) {
      throw new Error(`接口返回了无法解析的内容（HTTP ${status}）`);
    }
    if (status < 200 || status >= 300) {
      throw new Error(data?.error?.message || `接口请求失败（HTTP ${status}）`);
    }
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
            try { resolve(parseApiResponse(response.status, response.responseText)); } catch (error) { reject(error); }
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
      return parseApiResponse(response.status, await response.text());
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('AI 接口响应超时，请稍后重试。');
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  function requestAI(prompt) {
    const endpoint = config.endpoint.trim();
    const model = config.model.trim();
    if (!endpoint || !model) return Promise.reject(new Error('请先在设置中填写接口地址和模型名称。'));
    if (/api\.openai\.com/i.test(endpoint) && !sessionApiKey.trim()) return Promise.reject(new Error('使用 OpenAI 接口需要填写 API key。'));
    const headers = { 'Content-Type': 'application/json' };
    if (sessionApiKey.trim()) headers.Authorization = `Bearer ${sessionApiKey.trim()}`;
    const isChatCompletions = /\/chat\/completions(?:\?|$)/i.test(endpoint);
    const body = isChatCompletions
      ? { model, messages: [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: prompt }] }
      : { model, input: [{ role: 'system', content: [{ type: 'input_text', text: SYSTEM_PROMPT }] }, { role: 'user', content: [{ type: 'input_text', text: prompt }] }] };
    if (typeof GM_xmlhttpRequest === 'function') return requestWithGM(endpoint, headers, body);
    return requestWithFetch(endpoint, headers, body);
  }

  async function runAction(mode, question = '') {
    const prompt = createPrompt(mode, question);
    const label = mode === 'page' ? '解释这个网页' : mode === 'selection' ? '解释选中文本' : mode === 'element' ? '解释最近点击' : question;
    openPanel();
    ui.send.disabled = true;
    appendMessage('user', label);
    const pending = appendMessage('assistant', '', true);
    const serial = ++requestSerial;
    try {
      const answer = await requestAI(prompt);
      if (serial !== requestSerial) return;
      setPending(pending, answer);
    } catch (error) {
      if (serial !== requestSerial) return;
      setPending(pending, `${error.message}\n\n可以打开“设置”检查接口地址、模型和 API key。`);
    } finally {
      if (serial === requestSerial) ui.send.disabled = false;
    }
  }

  function installUi() {
    if (document.getElementById(ROOT_ID)) return;
    host = document.createElement('div');
    host.id = ROOT_ID;
    shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${css}</style>
      <button class="guide-trigger" type="button" aria-label="打开网页助手" aria-expanded="false">✦</button>
      <aside class="guide-panel" hidden aria-label="网页助手">
        <header class="guide-header">
          <div><p class="guide-kicker">Webpage Guide AI</p><h1>网页助手</h1><div class="guide-host"></div></div>
          <button class="guide-close" type="button" aria-label="关闭">×</button>
        </header>
        <div class="guide-body">
          <div class="guide-main">
            <div class="guide-notice" hidden><strong>还没有配置 API key</strong><span>页面内容会发送到你设置的 AI 接口。打开设置后填写 key，key 只保留在当前页面。</span></div>
            <div class="guide-context"><p class="guide-context-title">当前上下文</p><div class="guide-context-row"><strong>选中文本</strong><span class="guide-selection"></span></div><div class="guide-context-row"><strong>最近点击</strong><span class="guide-clicked"></span></div></div>
            <div class="guide-actions"><button class="guide-action" data-action="page" type="button">解释这个网页</button><button class="guide-action" data-action="selection" type="button">解释选中文本</button><button class="guide-action" data-action="element" type="button">解释最近点击</button><button class="guide-action" data-action="settings" type="button">接口设置</button></div>
            <div class="guide-messages" role="log" aria-live="polite"></div>
          </div>
          <form class="guide-settings" hidden>
            <h2>接口设置</h2>
            <p>支持 OpenAI Responses API，也支持 OpenAI 兼容的 Chat Completions 地址。</p>
            <div class="guide-field"><label for="guide-endpoint">接口地址</label><input id="guide-endpoint" autocomplete="url" spellcheck="false"></div>
            <div class="guide-field"><label for="guide-model">模型名称</label><input id="guide-model" autocomplete="off" spellcheck="false"></div>
            <div class="guide-field"><label for="guide-api-key">API key</label><input id="guide-api-key" type="password" autocomplete="off" spellcheck="false"></div>
            <div class="guide-settings-actions"><button class="guide-save" type="submit">保存并返回</button><button class="guide-cancel" data-action="cancel-settings" type="button">取消</button></div>
            <p>接口地址和模型会保存在浏览器设置中。API key 只保留在当前页面，刷新后需要重新输入。</p>
          </form>
        </div>
        <footer class="guide-footer"><form class="guide-form"><textarea class="guide-input" rows="2" placeholder="输入你想了解的问题…"></textarea><button class="guide-send" type="submit">发送</button></form><p class="guide-footer-note">回答基于当前页面可见内容，请自行核对关键决定。</p></footer>
      </aside>`;
    document.documentElement.appendChild(host);
    ui = {
      trigger: shadow.querySelector('.guide-trigger'),
      panel: shadow.querySelector('.guide-panel'),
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
      endpoint: shadow.querySelector('#guide-endpoint'),
      model: shadow.querySelector('#guide-model'),
      apiKey: shadow.querySelector('#guide-api-key')
    };
    ui.hostName.textContent = location.hostname || '当前网页';
    addEmptyState();
    updateContext();
    ui.trigger.addEventListener('click', openPanel);
    ui.close.addEventListener('click', closePanel);
    shadow.querySelectorAll('[data-action]').forEach((button) => button.addEventListener('click', () => {
      const action = button.dataset.action;
      if (action === 'page') runAction('page');
      if (action === 'selection') {
        if (!getSelectionText()) { appendMessage('assistant', '请先在网页中选择一段文字，再点击“解释选中文本”。'); return; }
        runAction('selection');
      }
      if (action === 'element') {
        if (!lastClicked) { appendMessage('assistant', '还没有记录到按钮或链接。请先点击网页中的控件，再打开助手。'); return; }
        runAction('element');
      }
      if (action === 'settings') showSettings();
      if (action === 'cancel-settings') showMainView();
    }));
    ui.form.addEventListener('submit', (event) => {
      event.preventDefault();
      const question = cleanText(ui.input.value, 3000);
      if (!question) return;
      ui.input.value = '';
      runAction('question', question);
    });
    ui.settings.addEventListener('submit', (event) => {
      event.preventDefault();
      saveConfig({ endpoint: ui.endpoint.value, model: ui.model.value });
      sessionApiKey = ui.apiKey.value.trim();
      showMainView();
      appendMessage('assistant', '接口设置已保存。你可以开始分析当前网页。');
    });
    if (typeof GM_registerMenuCommand === 'function') GM_registerMenuCommand('网页助手：打开接口设置', showSettings);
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
