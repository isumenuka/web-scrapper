# 🕷️ WebScraper → Markdown  
**Chrome Extension** — Scrape any website and export all text as a single `.md` file

---

## Features

| Feature | Description |
|---|---|
| **Single Page Scrape** | Extract all text from the current page instantly |
| **Multi-Page Scrape** | Auto-navigate through paginated sites using a "Next Page" button you select |
| **Smart Extraction** | Converts headings, lists, tables, code blocks → proper Markdown |
| **Noise Removal** | Strips navbars, footers, ads, cookie banners automatically |
| **One Markdown File** | All pages combined into a single `.md` file with page separators |
| **Scroll Support** | Optionally scroll to bottom before scraping (for lazy-loaded content) |
| **Stop & Save** | Stop at any time and save what's been collected so far |

---

## Installation (Developer Mode)

> Chrome does not require any purchase — you can load extensions in Dev Mode for free.

### Step 1 — Open Chrome Extensions
```
chrome://extensions/
```

### Step 2 — Enable Developer Mode
Toggle **"Developer mode"** in the top-right corner → **ON**

### Step 3 — Load the Extension
Click **"Load unpacked"** → Select this folder:
```
web-scraper-extension\
```

### Step 4 — Pin It
Click the puzzle-piece icon (🧩) in Chrome toolbar → Pin **WebScraper → Markdown**

---

## How to Use

### Scrape a Single Page
1. Open any webpage
2. Click the extension icon
3. Click **"Scrape This Page"**
4. A `.md` file downloads automatically

---

### Scrape Multiple Pages (Pagination)

1. Navigate to **page 1** of a paginated site
2. Click the extension icon
3. Click **"Select"** next to "Next Page button"
4. On the webpage, **hover over the "Next Page" button** (it highlights in cyan)
5. **Click it** — the selector is saved
6. Back in the popup, set **Max pages** and **Delay**
7. Click **"Start Scraping"**
8. The extension automatically:
   - Scrapes the current page
   - Clicks Next Page
   - Waits for load
   - Repeats until no more pages or max reached
9. One combined `.md` file downloads when done

> **Tip:** Click **"Stop & Save"** at any time to download what's been collected so far.

---

## Output Format

```markdown
# Site Title

> **Total pages scraped:** 12  
> **Date:** 2026-04-20

---

## Page 1: Article Title

> **URL:** https://example.com/page/1

# Heading One

Paragraph text goes here...

## Sub Heading

- List item 1
- List item 2

| Column A | Column B |
| --- | --- |
| Value 1 | Value 2 |

---

## Page 2: Next Article Title
...
```

---

## Settings

| Setting | Default | Description |
|---|---|---|
| Max pages | 50 | Stop after this many pages |
| Delay (ms) | 1500 | Wait between page loads (increase for slow sites) |
| Scroll to bottom | Off | Scroll before scraping (for infinite-scroll pages) |

---

## File Structure

```
web-scraper-extension/
├── manifest.json       # Extension config (MV3)
├── popup.html          # Extension UI
├── popup.css           # Popup styling (dark theme)
├── popup.js            # UI logic + page scraping functions
├── background.js       # Service worker — multi-page loop
├── content.css         # Injected into pages (selector overlay)
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```

---

## Limitations

- Some sites using heavy JavaScript frameworks (React/Angular/Vue) may need a higher **Delay** setting
- Sites with anti-bot protection may block automated clicking
- Cookie-walled or login-required pages must be logged into first in Chrome
- Very long pages (1000+ items) may take longer to process

---

## Tips

- **Amazon / Google search results** → set delay to 2000ms+
- **Wikipedia** → works great with 1000ms delay
- **Blog pagination** → set delay to 1500ms, works on most WordPress/Ghost sites
- If Next Page button doesn't respond, try selecting a more specific element (the `<a>` inside the button)
