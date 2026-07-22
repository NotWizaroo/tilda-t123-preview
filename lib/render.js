(() => {
  'use strict';

  /**
   * T123 Live Preview - Render Library
   * Injects and manages HTML/CSS/JS from T123 blocks in the Tilda editor.
   */
  window.T123Preview = {
    version: '1.0.0',
    _rendered: new Map(),

    /**
     * Parse raw T123 code into HTML, CSS, and JS parts
     */
    parse(code) {
      const result = { html: '', css: '', js: '' };

      // Extract <style> blocks
      const styleRe = /<style[^>]*>([\s\S]*?)<\/style>/gi;
      let m;
      while ((m = styleRe.exec(code)) !== null) {
        result.css += m[1] + '\n';
      }

      // Extract <script> blocks
      const scriptRe = /<script[^>]*>([\s\S]*?)<\/script>/gi;
      while ((m = scriptRe.exec(code)) !== null) {
        result.js += m[1] + '\n';
      }

      // HTML = everything except style/script tags
      result.html = code
        .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
        .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
        .trim();

      return result;
    },

    /**
     * Render a single block by ID
     */
    renderBlock(recId, code) {
      const block = document.getElementById(recId);
      if (!block) return false;

      const parsed = this.parse(code);
      if (!parsed.html && !parsed.css && !parsed.js) return false;

      // Clean previous render
      this.cleanBlock(recId);

      const injected = [];

      // HTML
      if (parsed.html) {
        const container = document.createElement('div');
        container.className = 't123-preview-injected';
        container.setAttribute('data-rec', recId);
        container.innerHTML = parsed.html;
        block.appendChild(container);
        injected.push(container);
      }

      // CSS
      if (parsed.css) {
        const style = document.createElement('style');
        style.className = 't123-preview-injected';
        style.setAttribute('data-rec', recId);
        style.textContent = parsed.css;
        document.head.appendChild(style);
        injected.push(style);
      }

      // JS
      if (parsed.js) {
        try {
          const script = document.createElement('script');
          script.className = 't123-preview-injected';
          script.setAttribute('data-rec', recId);
          script.textContent = parsed.js;
          document.body.appendChild(script);
          injected.push(script);
        } catch (e) {
          console.warn(`[T123] JS error in ${recId}:`, e);
        }
      }

      this._rendered.set(recId, injected);
      return true;
    },

    /**
     * Clean rendered content from a block
     */
    cleanBlock(recId) {
      const existing = this._rendered.get(recId);
      if (existing) {
        existing.forEach(el => el.remove());
        this._rendered.delete(recId);
      }

      // Also clean any orphaned elements
      document.querySelectorAll(`[data-rec="${recId}"].t123-preview-injected`)
        .forEach(el => el.remove());
    },

    /**
     * Clean all rendered content
     */
    cleanAll() {
      document.querySelectorAll('.t123-preview-injected').forEach(el => el.remove());
      this._rendered.clear();
    },

    /**
     * Get all T123 block IDs on the page
     */
    getBlockIds() {
      return Array.from(
        document.querySelectorAll('[id^="rec"][data-record-type="123"]')
      ).map(el => el.id);
    }
  };
})();
