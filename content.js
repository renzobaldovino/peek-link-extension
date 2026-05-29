// Peek — content script
// Opens links in a Chrome popup window on Option/Alt+Click

(function () {
  if (window.__peekInjected) return;
  window.__peekInjected = true;

  // ─── State ────────────────────────────────────────────────────────────────────
  let peekSettings = { alwaysPeek: false, peekUrls: [] };
  let altHeld = false;
  // URL captured on mousedown so we have it ready when click fires
  let pendingUrl = null;

  // ─── Load settings ────────────────────────────────────────────────────────────
  chrome.storage.sync.get(['alwaysPeek', 'peekUrls'], (data) => {
    peekSettings.alwaysPeek = data.alwaysPeek || false;
    peekSettings.peekUrls   = data.peekUrls   || [];
  });

  chrome.storage.onChanged.addListener((changes) => {
    if (changes.alwaysPeek) peekSettings.alwaysPeek = changes.alwaysPeek.newValue;
    if (changes.peekUrls)   peekSettings.peekUrls   = changes.peekUrls.newValue;
  });

  // ─── Track Alt/Option key state ───────────────────────────────────────────────
  window.addEventListener('keydown', (e) => { if (e.key === 'Alt') altHeld = true;  }, true);
  window.addEventListener('keyup',   (e) => { if (e.key === 'Alt') altHeld = false; }, true);
  window.addEventListener('blur',    ()  => { altHeld = false; pendingUrl = null;   }, true);

  // ─── Helpers ──────────────────────────────────────────────────────────────────
  function matchesPeekUrl(href) {
    return peekSettings.peekUrls.some(pattern => {
      try {
        const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
        return new RegExp(escaped, 'i').test(href);
      } catch {
        return href.includes(pattern);
      }
    });
  }

  function shouldPeek(href) {
    if (!href || href.startsWith('javascript:') || href.startsWith('mailto:') || href.startsWith('#')) return false;
    
    try {
      const url = new URL(href);
      if (url.hostname === location.hostname) return false;
    } catch {
      return false;
    }
    if (altHeld) return true;
    if (peekSettings.alwaysPeek) return true;
    if (matchesPeekUrl(href)) return true;
    return false;
  }

  function openPeek(url) {
    chrome.runtime.sendMessage({ type: 'PEEK_OPEN', url });
  }

  function resolveAnchorUrl(target) {
    const anchor = target.closest('a[href]');
    return anchor?.href || null;
  }

  // ─── mousedown: capture URL and Alt state before the site swallows the event ──
  // Discord and similar SPAs fire their own mousedown handlers that stop
  // propagation before click fires. By listening on mousedown in capture phase
  // we always run first and can record the URL + key state.
  document.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    const href = resolveAnchorUrl(e.target);
    if (!href) { pendingUrl = null; return; }

    if (shouldPeek(href)) {
      pendingUrl = href;
      // Act immediately on mousedown when Alt is held — don't wait for click.
      // Sheets swallows the click event entirely so we'd never get it.
      if (altHeld) {
        e.preventDefault();
        e.stopPropagation();
        pendingUrl = null;
        openPeek(href);
      }
    } else {
      pendingUrl = null;
    }
  }, true);

  // ─── click: consume pendingUrl set by mousedown, or check normally ────────────
  document.addEventListener('click', (e) => {
    // Case 1: mousedown already flagged this — use the captured URL
    if (pendingUrl) {
      const url = pendingUrl;
      pendingUrl = null;
      e.preventDefault();
      e.stopPropagation();
      openPeek(url);
      return;
    }

    // Case 2: normal anchor click (altHeld still reliable here for most sites)
    const href = resolveAnchorUrl(e.target);
    if (!href) return;
    if (shouldPeek(href)) {
      e.preventDefault();
      e.stopPropagation();
      openPeek(href);
    }
  }, true);

  // ─── window.open override (Google Sheets, Docs, Slides, SPAs) ────────────────
  // Sheets replaces window.open during its own boot, so we use a getter/setter
  // on the window object to intercept any future reassignments and re-wrap them.
  function applyWindowOpenOverride() {
    let _windowOpen = window.open.bind(window);
    Object.defineProperty(window, 'open', {
      configurable: true,
      get: () => _windowOpen,
      set: (newFn) => {
        // Sheets tried to replace window.open — wrap the new one too
        const wrapped = function (url, target, features) {
          if (url && shouldPeek(url)) { openPeek(url); return null; }
          return newFn.call(window, url, target, features);
        };
        _windowOpen = wrapped;
      },
    });
    // Wrap the current value immediately
    const original = _windowOpen;
    _windowOpen = function (url, target, features) {
      if (url && shouldPeek(url)) { openPeek(url); return null; }
      return original.call(window, url, target, features);
    };
  }
  applyWindowOpenOverride();

  // ─── Message bridge (context menu → open) ────────────────────────────────────
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'PEEK_OPEN' && msg.url) openPeek(msg.url);
  });

})();
