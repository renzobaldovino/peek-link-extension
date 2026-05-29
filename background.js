// background.js — Peek service worker

const peekWindows = new Map(); // openerTabId → { windowId, tabId, url }

// ─── Context menu ─────────────────────────────────────────────────────────────
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus?.create({
    id: 'peek-open',
    title: 'Open in Peek',
    contexts: ['link'],
  });
});

chrome.contextMenus?.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'peek-open' && info.linkUrl && tab?.id) {
    openPeekWindow(info.linkUrl, tab.id);
  }
});

// ─── Messages from content script and injected button ────────────────────────
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type === 'PEEK_OPEN' && msg.url && sender.tab?.id) {
    openPeekWindow(msg.url, sender.tab.id);
  }
  if (msg.type === 'PEEK_OPEN_IN_TAB' && msg.url && msg.openerTabId) {
    chrome.tabs.create({ url: msg.url });
    closePeekForOpener(msg.openerTabId);
  }
});

// ─── Create popup window ──────────────────────────────────────────────────────
async function openPeekWindow(url, openerTabId) {
  await closePeekForOpener(openerTabId);

  // Center on the opener's window
  let left = 0, top = 0, screenW = 1440, screenH = 900;
  try {
    const openerTab = await chrome.tabs.get(openerTabId);
    const openerWin = await chrome.windows.get(openerTab.windowId);
    screenW = openerWin.width  || 1440;
    screenH = openerWin.height || 900;
    left    = openerWin.left   || 0;
    top     = openerWin.top    || 0;
  } catch {}

  const popupW = Math.round(Math.min(1020, screenW * 0.82));
  const popupH = Math.round(Math.min(860,  screenH * 0.90));
  const popupL = left + Math.round((screenW - popupW) / 2);
  const popupT = top  + Math.round((screenH - popupH) / 2);

  // Open the popup directly to the real URL — no iframe, no bridge page.
  // This is a full browser context so Google Drive, Docs, etc. work perfectly.
  const win = await chrome.windows.create({
    url,
    type: 'popup',
    width: popupW,
    height: popupH,
    left: popupL,
    top: popupT,
    focused: true,
  });

  const tabId = win.tabs?.[0]?.id;
  peekWindows.set(openerTabId, { windowId: win.id, tabId, url });

  // Inject the floating "Open in tab" button once the page finishes loading
  if (tabId) {
    injectButtonWhenReady(tabId, openerTabId, url);
  }
}

// ─── Inject floating button into the popup tab ────────────────────────────────
function injectButtonWhenReady(tabId, openerTabId, originalUrl) {
  function onUpdated(updatedTabId, changeInfo) {
    if (updatedTabId !== tabId || changeInfo.status !== 'complete') return;
    chrome.tabs.onUpdated.removeListener(onUpdated);

    // Get the current URL of the tab (may have redirected)
    chrome.tabs.get(tabId).then(tab => {
      const currentUrl = tab.url || originalUrl;

      chrome.scripting.executeScript({
        target: { tabId },
        func: injectPeekButton,
        args: [openerTabId, currentUrl],
      }).catch(() => {
        // Some pages (chrome:// etc.) block scripting — that's fine
      });
    });
  }
  chrome.tabs.onUpdated.addListener(onUpdated);
}

// This function runs inside the popup tab's page context
function injectPeekButton(openerTabId, pageUrl) {
  if (document.getElementById('peek-fab')) return;

  // ── Shared button styles ──────────────────────────────────────────────────
  function makeBtn(id, title, svgInner) {
    const btn = document.createElement('button');
    btn.id = id;
    btn.title = title;
    btn.innerHTML = `
      <svg viewBox="0 0 14 14" width="13" height="13"
           style="stroke:rgba(255,255,255,0.75);stroke-width:2;fill:none;stroke-linecap:round;stroke-linejoin:round;flex-shrink:0">
        ${svgInner}
      </svg>
    `;
    Object.assign(btn.style, {
      display:        'flex',
      alignItems:     'center',
      justifyContent: 'center',
      width:          '36px',
      height:         '36px',
      padding:        '0',
      background:     'transparent',
      border:         'none',
      borderRadius:   '10px',
      color:          'rgba(255,255,255,0.75)',
      cursor:         'pointer',
      transition:     'background 0.15s ease',
      flexShrink:     '0',
    });
    btn.addEventListener('mouseenter', () => btn.style.background = 'rgba(255,255,255,0.1)');
    btn.addEventListener('mouseleave', () => btn.style.background = 'transparent');
    return btn;
  }

  // ── Container pill ────────────────────────────────────────────────────────
  const fab = document.createElement('div');
  fab.id = 'peek-fab';
  Object.assign(fab.style, {
    position:        'fixed',
    bottom:          '20px',
    right:           '20px',
    zIndex:          '2147483647',
    display:         'flex',
    alignItems:      'center',
    gap:             '2px',
    padding:         '4px',
    background:      'rgba(22,22,28,0.88)',
    backdropFilter:  'blur(14px)',
    border:          '1px solid rgba(255,255,255,0.12)',
    borderRadius:    '14px',
    boxShadow:       '0 4px 24px rgba(0,0,0,0.45)',
    userSelect:      'none',
    opacity:         '0',
    transform:       'translateY(8px)',
    transition:      'opacity 0.2s ease, transform 0.2s ease',
  });

  // ── Open in tab button ────────────────────────────────────────────────────
  const openBtn = makeBtn('peek-open-btn', 'Open in tab',
    `<polyline points="6,2 12,2 12,8"/><line x1="2" y1="12" x2="12" y2="2"/>`
  );
  openBtn.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'PEEK_OPEN_IN_TAB', url: location.href || pageUrl, openerTabId });
    window.close();
  });

  // ── Divider ───────────────────────────────────────────────────────────────
  const divider = document.createElement('div');
  Object.assign(divider.style, {
    width:      '1px',
    height:     '18px',
    background: 'rgba(255,255,255,0.12)',
    flexShrink: '0',
  });

  // ── Pin button ────────────────────────────────────────────────────────────
  const pinBtn = makeBtn('peek-pin-btn', 'Always peek this site',
    `<path d="M5,1 L11,1 L11,5 L13,9 L3,9 L5,5 Z"/>
     <line x1="8" y1="1" x2="8" y2="5"/>
     <line x1="8" y1="9" x2="8" y2="15"/>`
  );
  pinBtn.addEventListener('click', () => {
    try {
      const { origin } = new URL(location.href || pageUrl);
      const pattern = origin + '/*';
      chrome.storage.sync.get(['peekUrls'], (data) => {
        const urls = data.peekUrls || [];
        if (!urls.includes(pattern)) {
          urls.push(pattern);
          chrome.storage.sync.set({ peekUrls: urls });
        }
        // Flash the pin icon to confirm
        pinBtn.style.background = 'rgba(255,190,40,0.2)';
        pinBtn.querySelector('svg').style.stroke = '#ffbd2e';
        setTimeout(() => {
          pinBtn.style.background = 'transparent';
          pinBtn.querySelector('svg').style.stroke = 'rgba(255,255,255,0.75)';
        }, 1200);
      });
    } catch {}
  });

  fab.appendChild(openBtn);
  fab.appendChild(divider);
  fab.appendChild(pinBtn);
  document.body.appendChild(fab);

  requestAnimationFrame(() => {
    setTimeout(() => {
      fab.style.opacity = '1';
      fab.style.transform = 'translateY(0)';
    }, 350);
  });
}

// ─── Close peek window ────────────────────────────────────────────────────────
async function closePeekForOpener(openerTabId) {
  const entry = peekWindows.get(openerTabId);
  if (!entry) return;
  peekWindows.delete(openerTabId);
  try { await chrome.windows.remove(entry.windowId); } catch {}
}

// ─── Click-outside: close when focus leaves the popup ────────────────────────
chrome.windows.onFocusChanged.addListener((focusedWindowId) => {
  // CHROME_WITHOUT_FOCUS = -1, means focus went to a non-Chrome window (e.g. OS)
  // In that case don't close — user may be switching apps briefly.
  if (focusedWindowId === chrome.windows.WINDOW_ID_NONE) return;

  for (const [openerTabId, entry] of peekWindows.entries()) {
    if (focusedWindowId !== entry.windowId) {
      closePeekForOpener(openerTabId);
      chrome.tabs.get(openerTabId)
        .then(tab => { if (tab?.windowId) chrome.windows.update(tab.windowId, { focused: true }); })
        .catch(() => {});
    }
  }
});

// ─── Clean up on manual close ─────────────────────────────────────────────────
chrome.windows.onRemoved.addListener((removedWindowId) => {
  for (const [openerTabId, entry] of peekWindows.entries()) {
    if (entry.windowId === removedWindowId) {
      peekWindows.delete(openerTabId);
      break;
    }
  }
});
