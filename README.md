# Focus Guard — Chrome Extension

Block distracting websites and set daily time limits. Dark-themed, privacy-first (all data stays local).

## Installation

### 1. Generate Icons (one-time setup)
1. Open `icons/generate_icons.html` in Chrome
2. Click **Download All 3 Icons**
3. Move the downloaded files (`icon16.png`, `icon48.png`, `icon128.png`) into the `icons/` folder

### 2. Load in Chrome
1. Go to `chrome://extensions/`
2. Enable **Developer Mode** (toggle, top right)
3. Click **Load unpacked**
4. Select the `focus-guard` folder
5. The shield icon appears in your toolbar

### 3. Reload after icon setup
After placing the PNGs in `icons/`, click the **Reload** button on the extension card in `chrome://extensions/`.

---

## Usage

### Popup
Click the Focus Guard toolbar icon to see:
- Current site status (blocked / time remaining / neutral)
- Usage progress bars for time-limited sites

### Settings (Options page)
Click the ⚙ icon in the popup, or right-click the extension icon → **Options**.

**Blocked Sites** — always blocked, no exceptions
**Time-Limited Sites** — allowed up to N minutes per day; resets at midnight

### Blocked Page
When you visit a blocked or time-exceeded site, you'll see a full-screen dark blocked page with the reason and options to go back or open settings.

---

## File Structure

```
focus-guard/
├── manifest.json          # MV3 manifest
├── background.js          # Service worker: blocking + time tracking
├── popup/
│   ├── popup.html/css/js  # Toolbar popup
├── options/
│   ├── options.html/css/js # Settings page
├── blocked/
│   ├── blocked.html/css/js # Redirect page for blocked sites
└── icons/
    ├── generate_icons.html # Open in Chrome to generate PNGs
    ├── icon16.png          # (generate first)
    ├── icon48.png
    └── icon128.png
```

---

## Privacy

All data is stored locally via `chrome.storage.local`. No data is sent anywhere.

Usage data is automatically purged after 7 days.

---

## Troubleshooting

**Extension not blocking sites?**
- Make sure Developer Mode is enabled and the extension is loaded (not disabled)
- Check that icons are in `icons/` folder and reload the extension

**Time tracking seems off?**
- Time only tracks while Chrome is in focus
- The alarm check runs every minute, so redirects can be up to ~60s late

**Popup shows wrong data?**
- Click the ⚙ icon to open Options → click **Refresh** in the stats section
