// ==UserScript==
// @name         叔叔不约 · 自动跳过女生
// @name:en      Shushubuyue Chat Filter
// @namespace    https://scripts.fulafu.com/
// @version      1.0.0
// @lastUpdated  2026-12-25 23:54
// @description  仅在对方信息标明女生时自动点击离开，支持暂停和本页计数。
// @description:en Automatically leave chats labeled female in the partner panel. Includes a pause switch and a per-tab counter.
// @author       ZhangNingYA
// @homepageURL  https://scripts.fulafu.com/scripts/shushubuyue-skip/
// @updateURL    https://scripts.fulafu.com/scripts/shushubuyue-skip/shushubuyue-skip.user.js
// @downloadURL  https://scripts.fulafu.com/scripts/shushubuyue-skip/shushubuyue-skip.user.js
// @match        https://*.shushubuyue.com/*
// @match        https://*.shushubuyue.net/*
// @run-at       document-idle
// @noframes
// @grant        none
// ==/UserScript==

(() => {
  'use strict';
  const key = 'ssby-skip-paused';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.style.cssText = 'position:fixed;right:6px;top:32%;z-index:999;padding:0 10px;min-height:44px;border:0;border-radius:22px;background:#115e59;color:white;font:13px sans-serif;cursor:pointer;touch-action:manipulation';
  let paused = false;
  try { paused = localStorage.getItem(key) === '1'; } catch {}
  let count = 0;
  let candidate;
  let clicked;
  let since = 0;

  function render() {
    toggle.textContent = (paused ? '已暂停' : '跳过女生') + ' · ' + count;
    toggle.style.background = paused ? '#475569' : '#115e59';
    toggle.setAttribute('aria-pressed', String(!paused));
  }

  toggle.onclick = () => {
    paused = !paused;
    candidate = null;
    try { localStorage.setItem(key, paused ? '1' : '0'); } catch {}
    render();
  };

  function scan() {
    const chat = /^#\/chat(?:[/?]|$)/.test(location.hash);
    toggle.hidden = !chat;
    if (!chat || paused || document.hidden || document.body.innerText.includes('拖动下方拼图')) {
      candidate = null;
      return;
    }
    const visible = el => el.getClientRects().length && getComputedStyle(el).visibility === 'visible';
    const dots = [...document.querySelectorAll('.status-dot')].filter(visible);
    const buttons = [...document.querySelectorAll('.leave-btn')].filter(visible);
    const label = dots.length === 1 && dots[0].nextElementSibling;
    const info = label && /^对方信息[:：]$/.test(label.textContent.trim()) && label.nextElementSibling;
    const leave = buttons.length === 1 && buttons[0];
    if (!info || !leave || leave.textContent.trim() !== '离开' ||
        !/^女生(?:\s|$|\d)/.test(info.textContent.trim())) {
      clicked = candidate = null;
      return;
    }
    if (clicked === leave || document.querySelector('textarea')?.value.trim()) return;
    if (candidate !== info) {
      candidate = info;
      since = Date.now();
      return;
    }
    if (Date.now() - since < 800) return;
    clicked = leave;
    leave.click();
    count++;
    render();
  }

  render();
  document.body.append(toggle);
  scan();
  setInterval(scan, 400);
})();
