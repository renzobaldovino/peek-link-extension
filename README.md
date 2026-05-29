# Peek — Chrome Extension

Open links in a floating overlay without leaving the current page, inspired by Zen Browser's Peek feature.

---

## Installation

1. Open Chrome and go to `chrome://extensions/`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select the `peek-extension` folder

The Peek icon will appear in your Chrome toolbar.

---

## Usage

### Option + Click (default trigger)
Hold **⌥ Option** (Mac) / **Alt** (Windows/Linux) and click any link to open it in the Peek overlay instead of navigating away or opening a new tab.

### Right-click context menu
Right-click any link → **Open in Peek**

### Keyboard shortcut
Press **Escape** to close the Peek overlay.

### In-modal controls (traffic lights)
- 🔴 **Close** — dismiss the overlay
- 🟢 **Open in new tab** — open the current URL in a real tab
- 🟡 **Pin** — add the domain to your "always peek" list

---

## Settings (popup)

Click the extension icon to open settings:

| Setting | Description |
|---|---|
| **Always Peek** | Every link click opens as a Peek overlay (not just Option+click) |
| **Pinned URL Patterns** | Specific URLs/domains that always open in Peek. Supports `*` wildcards, e.g. `drive.google.com/*` |

---

## Google Drive / Session Fix

The key difference from other similar extensions:

> This extension opens links in an iframe that **inherits your browser session cookies** — it does NOT create an isolated context. This means Google Drive, Gmail, and other authenticated services will work correctly without prompting you to log in again.

The iframe uses:
- `allow-same-origin` sandbox flag (preserves cookie context)
- No `crossOrigin` attribute (avoids CORS preflight that strips credentials)

---

## Limitations

Some sites use `X-Frame-Options: DENY` or `Content-Security-Policy: frame-ancestors 'none'` headers that prevent embedding in any iframe. When this happens, Peek shows an error with an "Open in tab" fallback button. Common examples include:
- Twitter/X
- Some banking sites
- GitHub (partially)

---

## File Structure

```
peek-extension/
├── manifest.json      — Extension manifest (MV3)
├── content.js         — Link interception + modal logic
├── peek.css         — Modal styles
├── background.js      — Context menu registration
├── popup.html         — Settings UI
├── popup.js           — Settings logic
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```
