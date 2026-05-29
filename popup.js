// popup.js

const alwaysToggle = document.getElementById('always-peek');
const urlList = document.getElementById('url-list');
const urlInput = document.getElementById('url-input');
const addUrlBtn = document.getElementById('add-url');

// ─── Load settings ────────────────────────────────────────────────────────────
chrome.storage.sync.get(['alwaysPeek', 'peekUrls'], (data) => {
  alwaysToggle.checked = data.alwaysPeek || false;
  renderUrlList(data.peekUrls || []);
});

// ─── Always Peek toggle ─────────────────────────────────────────────────────
alwaysToggle.addEventListener('change', () => {
  chrome.storage.sync.set({ alwaysPeek: alwaysToggle.checked });
});

// ─── URL list rendering ───────────────────────────────────────────────────────
function renderUrlList(urls) {
  if (!urls.length) {
    urlList.innerHTML = `<div class="empty-state">No patterns yet. Supports wildcards like <code>*.example.com/*</code></div>`;
    return;
  }
  urlList.innerHTML = '';
  urls.forEach((url, i) => {
    const item = document.createElement('div');
    item.className = 'url-item';
    item.innerHTML = `
      <span title="${url}">${url}</span>
      <button class="url-remove" data-index="${i}" title="Remove">
        <svg viewBox="0 0 12 12"><line x1="2" y1="2" x2="10" y2="10"/><line x1="10" y1="2" x2="2" y2="10"/></svg>
      </button>
    `;
    urlList.appendChild(item);
  });

  urlList.querySelectorAll('.url-remove').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.index, 10);
      chrome.storage.sync.get(['peekUrls'], (data) => {
        const urls = data.peekUrls || [];
        urls.splice(idx, 1);
        chrome.storage.sync.set({ peekUrls: urls }, () => renderUrlList(urls));
      });
    });
  });
}

// ─── Add URL ──────────────────────────────────────────────────────────────────
function addUrl() {
  const val = urlInput.value.trim();
  if (!val) return;
  chrome.storage.sync.get(['peekUrls'], (data) => {
    const urls = data.peekUrls || [];
    if (!urls.includes(val)) {
      urls.push(val);
      chrome.storage.sync.set({ peekUrls: urls }, () => {
        renderUrlList(urls);
        urlInput.value = '';
      });
    } else {
      urlInput.value = '';
    }
  });
}

addUrlBtn.addEventListener('click', addUrl);
urlInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') addUrl();
});
