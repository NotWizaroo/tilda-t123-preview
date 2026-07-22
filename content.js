(() => {
  'use strict';

  const STORAGE_KEY = 't123_preview_enabled';
  const CODE_CACHE_KEY = 't123_code_cache';
  const DEBOUNCE_MS = 300;

  let isEnabled = false;
  let codeCache = {};
  let observer = null;
  let debounceTimer = null;

  // ─── Storage ────────────────────────────────────────────────

  function loadState() {
    return new Promise((resolve) => {
      chrome.storage.local.get([STORAGE_KEY, CODE_CACHE_KEY], (data) => {
        isEnabled = data[STORAGE_KEY] ?? true;
        codeCache = data[CODE_CACHE_KEY] ?? {};
        resolve();
      });
    });
  }

  function saveState() {
    chrome.storage.local.set({
      [STORAGE_KEY]: isEnabled,
      [CODE_CACHE_KEY]: codeCache
    });
  }

  // ─── Find T123 blocks ───────────────────────────────────────

  function findAllT123Blocks() {
    // Selector: data-record-cod="T123" (the actual attribute Tilda uses)
    return document.querySelectorAll('[data-record-cod="T123"]');
  }

  function getRecId(block) {
    // Inner div has the id="recNNNN"
    const inner = block.querySelector('[id^="rec"]');
    if (inner) return inner.id;
    // Fallback to outer id
    return block.id || block.getAttribute('id') || '';
  }

  // ─── Extract code from DOM ──────────────────────────────────

  function extractCodeFromBlock(block) {
    const recId = getRecId(block);
    if (!recId) return null;

    // The code lives in <pre><code> inside the .tmod__card
    const codeEls = block.querySelectorAll('pre code');
    if (!codeEls.length) return null;

    // Combine all code blocks (there might be multiple <pre><code>)
    const parts = [];
    codeEls.forEach(el => {
      // textContent gives us the decoded text automatically
      const text = el.textContent.trim();
      if (text) parts.push(text);
    });

    const code = parts.join('\n');
    if (!code) return null;

    return { recId, code };
  }

  // ─── Parse code into CSS / JS / HTML ────────────────────────

  function parseCode(rawCode) {
    const result = { html: '', css: '', js: '' };

    const styleRe = /<style[^>]*>([\s\S]*?)<\/style>/gi;
    let m;
    while ((m = styleRe.exec(rawCode)) !== null) {
      result.css += m[1] + '\n';
    }

    const scriptRe = /<script[^>]*>([\s\S]*?)<\/script>/gi;
    while ((m = scriptRe.exec(rawCode)) !== null) {
      result.js += m[1] + '\n';
    }

    result.html = rawCode
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
      .trim();

    return result;
  }

  // ─── Render ─────────────────────────────────────────────────

  function renderAllBlocks() {
    if (!isEnabled) return;

    findAllT123Blocks().forEach(block => {
      const recId = getRecId(block);
      if (!recId) return;

      // Extract fresh from DOM every time
      const extracted = extractCodeFromBlock(block);
      if (extracted) {
        codeCache[recId] = extracted.code;
      }

      // Use cached code if available
      const code = codeCache[recId];
      if (!code) return;

      renderBlock(block, recId, code);
    });

    saveState();
  }

  function renderBlock(blockEl, recId, code) {
    const parsed = parseCode(code);
    const hasContent = parsed.html || parsed.css || parsed.js;
    if (!hasContent) return;

    // Cleanup previous injection for this block
    cleanBlock(recId);

    blockEl.classList.add('t123-preview-rendering');

    // Inject CSS into <head>
    if (parsed.css) {
      const style = document.createElement('style');
      style.className = 't123-preview-injected';
      style.setAttribute('data-t123-rec', recId);
      style.textContent = parsed.css;
      document.head.appendChild(style);
    }

    // Inject HTML at the end of the block
    if (parsed.html) {
      const container = document.createElement('div');
      container.className = 't123-preview-injected';
      container.setAttribute('data-t123-rec', recId);
      container.innerHTML = parsed.html;
      blockEl.appendChild(container);
    }

    // Inject JS
    if (parsed.js) {
      try {
        const script = document.createElement('script');
        script.className = 't123-preview-injected';
        script.setAttribute('data-t123-rec', recId);
        script.textContent = parsed.js;
        document.body.appendChild(script);
      } catch (e) {
        console.warn('[T123 Preview] JS error in', recId, ':', e);
      }
    }

    // Dim the original "code as text" placeholder
    const tmod = blockEl.querySelector('.tmod');
    if (tmod) {
      tmod.style.opacity = '0.2';
      tmod.style.transition = 'opacity 0.3s';
    }

    // Add badge
    addBadge(blockEl, parsed);

    console.log(`[T123 Preview] Rendered ${recId}`);
  }

  function cleanBlock(recId) {
    document.querySelectorAll(`[data-t123-rec="${recId}"].t123-preview-injected`)
      .forEach(el => el.remove());
  }

  function cleanupAll() {
    document.querySelectorAll('.t123-preview-injected').forEach(el => el.remove());
    document.querySelectorAll('.t123-preview-badge').forEach(el => el.remove());
    document.querySelectorAll('.t123-preview-rendering').forEach(block => {
      block.classList.remove('t123-preview-rendering');
      const tmod = block.querySelector('.tmod');
      if (tmod) tmod.style.opacity = '';
    });
  }

  function addBadge(blockEl, parsed) {
    const old = blockEl.querySelector('.t123-preview-badge');
    if (old) old.remove();

    const badge = document.createElement('div');
    badge.className = 't123-preview-badge';

    const types = [];
    if (parsed.css) types.push('CSS');
    if (parsed.js) types.push('JS');
    if (parsed.html) types.push('HTML');
    badge.textContent = 'T123: ' + types.join(' + ');

    if (parsed.css && !parsed.html && !parsed.js) badge.classList.add('css-only');
    else if (parsed.js && !parsed.html && !parsed.css) badge.classList.add('js-only');
    else if (parsed.html && !parsed.css && !parsed.js) badge.classList.add('html-only');

    blockEl.style.position = 'relative';
    blockEl.appendChild(badge);
  }

  // ─── Observer ───────────────────────────────────────────────

  function startObserver() {
    if (observer) observer.disconnect();

    observer = new MutationObserver(() => {
      if (!isEnabled) return;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(renderAllBlocks, DEBOUNCE_MS);
    });

    observer.observe(document.body, { childList: true, subtree: true });
  }

  // ─── Controls UI ────────────────────────────────────────────

  function createControls() {
    const controls = document.createElement('div');
    controls.className = 't123-preview-controls';
    controls.id = 't123-preview-controls';

    const toggleBtn = document.createElement('button');
    toggleBtn.id = 't123-toggle';
    toggleBtn.textContent = isEnabled ? 'T123: ON' : 'T123: OFF';
    toggleBtn.title = 'Toggle T123 live preview (Alt+T)';
    if (isEnabled) toggleBtn.classList.add('active');

    toggleBtn.addEventListener('click', () => {
      isEnabled = !isEnabled;
      toggleBtn.textContent = isEnabled ? 'T123: ON' : 'T123: OFF';
      toggleBtn.classList.toggle('active', isEnabled);
      saveState();
      if (isEnabled) renderAllBlocks(); else cleanupAll();
    });

    const refreshBtn = document.createElement('button');
    refreshBtn.textContent = '\u21BB';
    refreshBtn.title = 'Force refresh all T123 blocks';
    refreshBtn.addEventListener('click', () => renderAllBlocks());

    controls.appendChild(toggleBtn);
    controls.appendChild(refreshBtn);
    document.body.appendChild(controls);
  }

  // ─── Messages from popup ────────────────────────────────────

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === 'TOGGLE') {
      isEnabled = msg.enabled;
      saveState();
      if (isEnabled) renderAllBlocks(); else cleanupAll();
      sendResponse({ ok: true });
    }
    if (msg.type === 'STATUS') {
      sendResponse({
        enabled: isEnabled,
        blocksFound: findAllT123Blocks().length,
        cachedBlocks: Object.keys(codeCache).length
      });
    }
    if (msg.type === 'FORCE_REFRESH') {
      renderAllBlocks();
      sendResponse({ ok: true });
    }
    if (msg.type === 'CLEAR_CACHE') {
      codeCache = {};
      saveState();
      cleanupAll();
      sendResponse({ ok: true });
    }
    return true;
  });

  // ─── Keyboard shortcut ──────────────────────────────────────

  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.key === 't') {
      e.preventDefault();
      isEnabled = !isEnabled;
      saveState();
      const btn = document.getElementById('t123-toggle');
      if (btn) {
        btn.textContent = isEnabled ? 'T123: ON' : 'T123: OFF';
        btn.classList.toggle('active', isEnabled);
      }
      if (isEnabled) renderAllBlocks(); else cleanupAll();
    }
  });

  // ─── Init ───────────────────────────────────────────────────

  async function init() {
    await loadState();
    createControls();
    startObserver();

    // Initial render - wait for Tilda to load blocks
    setTimeout(() => {
      const count = findAllT123Blocks().length;
      console.log(`[T123 Preview] Found ${count} T123 block(s). Rendering...`);
      renderAllBlocks();
    }, 1500);

    // Re-render periodically in case blocks lazy-load
    setInterval(() => {
      if (isEnabled) renderAllBlocks();
    }, 5000);

    console.log('[T123 Preview] Loaded. Toggle: Alt+T or bottom-right button.');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
