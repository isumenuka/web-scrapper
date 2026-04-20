// popup.js — Extension popup controller

const $ = id => document.getElementById(id);

// State
let state = {
  isRunning: false,
  isSelecting: false,
  nextPageSelector: null,
  pageCount: 0,
};

// ── DOM refs ──────────────────────────────────────────────
const btnScrapePage   = $('btnScrapePage');
const btnSelectNext   = $('btnSelectNextPage');
const btnStartMulti   = $('btnStartMulti');
const btnStop         = $('btnStop');
const statusDot       = $('statusDot');
const statusText      = $('statusText');
const selectorLabel   = $('selectorLabel');
const selectorBox     = $('selectorBox');
const pageInfo        = $('pageInfo');
const pageCount       = $('pageCount');
const currentPageTitle= $('currentPageTitle');
const progressBar     = $('progressBar');
const logBox          = $('logBox');
const maxPagesInput   = $('maxPages');
const pageDelayInput  = $('pageDelay');
const enableScroll    = $('enableScroll');

// ── Helpers ───────────────────────────────────────────────
function setStatus(type, text) {
  statusDot.className = 'status-dot ' + type;
  statusText.textContent = text;
}

function log(msg, type = 'info') {
  const now = new Date().toLocaleTimeString('en-US', { hour12: false });
  const entry = document.createElement('div');
  entry.className = `log-entry log-${type}`;
  entry.textContent = `[${now}] ${msg}`;
  logBox.appendChild(entry);
  logBox.scrollTop = logBox.scrollHeight;
}

function updateProgress(current, max) {
  const pct = max > 0 ? Math.min((current / max) * 100, 100) : 0;
  progressBar.style.width = pct + '%';
  pageCount.textContent = current;
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function injectAndRun(tabId, func, args = []) {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func,
    args,
  });
  return results?.[0]?.result;
}

function downloadMarkdown(content, filename) {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url  = URL.createObjectURL(blob);
  chrome.downloads.download({
    url,
    filename: filename.replace(/[<>:"/\\|?*]/g, '_') + '.md',
    saveAs: false,
  });
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function sanitizeFilename(name) {
  return name.replace(/[<>:"/\\|?*\n\r\t]/g, '_').substring(0, 80) || 'scraped-page';
}

// ── Single Page Scrape ────────────────────────────────────
btnScrapePage.addEventListener('click', async () => {
  const tab = await getActiveTab();
  if (!tab) { log('No active tab found.', 'error'); return; }

  setStatus('running', 'Scraping page…');
  log('Scraping single page: ' + tab.title, 'info');
  btnScrapePage.disabled = true;

  try {
    await chrome.scripting.insertCSS({ target: { tabId: tab.id }, files: ['content.css'] }).catch(() => {});
    const markdown = await injectAndRun(tab.id, scrapePageToMarkdown, [false]);
    if (markdown) {
      const filename = sanitizeFilename(tab.title || 'scraped-page');
      downloadMarkdown(markdown, filename);
      log(`✓ Done! Saved as "${filename}.md"`, 'success');
      setStatus('done', 'Scrape complete!');
    } else {
      log('No content extracted.', 'warn');
      setStatus('error', 'No content found');
    }
  } catch (e) {
    log('Error: ' + e.message, 'error');
    setStatus('error', 'Error occurred');
  } finally {
    btnScrapePage.disabled = false;
  }
});

// ── Selector Mode ─────────────────────────────────────────
btnSelectNext.addEventListener('click', async () => {
  if (state.isSelecting) {
    // Cancel selection
    const tab = await getActiveTab();
    if (tab) await injectAndRun(tab.id, cancelSelectorMode);
    state.isSelecting = false;
    btnSelectNext.textContent = 'Select';
    btnSelectNext.classList.remove('cancel');
    selectorBox.classList.remove('active');
    setStatus('ready', 'Ready to scrape');
    log('Selector mode cancelled.', 'warn');
    return;
  }

  const tab = await getActiveTab();
  if (!tab) { log('No active tab found.', 'error'); return; }

  state.isSelecting = true;
  btnSelectNext.textContent = 'Cancel';
  btnSelectNext.classList.add('cancel');
  selectorBox.classList.add('active');
  setStatus('selecting', 'Click the "Next Page" button on the page…');
  log('Selector mode ON — hover & click the Next Page button on the page.', 'warn');

  // Inject selector mode into page
  try {
    await injectAndRun(tab.id, enableSelectorMode);
  } catch (e) {
    log('Could not inject selector: ' + e.message, 'error');
    state.isSelecting = false;
  }
});

// Listen for selector result from content script
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'SELECTOR_PICKED') {
    state.nextPageSelector = msg.selector;
    state.isSelecting = false;
    
    btnSelectNext.textContent = 'Change';
    btnSelectNext.classList.remove('cancel');
    selectorBox.classList.remove('active');
    selectorBox.classList.add('selected');
    selectorLabel.textContent = msg.selector;
    selectorLabel.classList.add('has-selector');
    
    btnStartMulti.disabled = false;
    setStatus('ready', 'Next page button selected!');
    log(`✓ Next page selector: "${msg.selector}"`, 'success');
  }

  if (msg.type === 'SCRAPE_PROGRESS') {
    pageCount.textContent = msg.pagesScraped;
    currentPageTitle.textContent = msg.title || '…';
    updateProgress(msg.pagesScraped, parseInt(maxPagesInput.value));
    log(`Page ${msg.pagesScraped}: ${msg.title}`, 'page');
  }

  if (msg.type === 'SCRAPE_DONE') {
    finishScraping(msg.content, msg.count, msg.baseTitle);
  }

  if (msg.type === 'SCRAPE_ERROR') {
    log('Error: ' + msg.error, 'error');
    setStatus('error', 'Error occurred');
    resetUI();
  }
});

// ── Multi-Page Scrape ─────────────────────────────────────
btnStartMulti.addEventListener('click', async () => {
  if (!state.nextPageSelector) {
    log('Please select the "Next Page" button first.', 'warn');
    return;
  }

  const tab = await getActiveTab();
  if (!tab) { log('No active tab found.', 'error'); return; }

  const maxPages = parseInt(maxPagesInput.value) || 50;
  const delay    = parseInt(pageDelayInput.value) || 1500;
  const scroll   = enableScroll.checked;

  state.isRunning = true;
  state.pageCount = 0;
  pageInfo.style.display = 'block';
  updateProgress(0, maxPages);
  currentPageTitle.textContent = tab.title;

  btnStartMulti.style.display = 'none';
  btnStop.style.display = 'flex';
  btnScrapePage.disabled = true;
  btnSelectNext.disabled = true;

  setStatus('running', 'Scraping page 1…');
  log(`Starting multi-page scrape (max ${maxPages} pages, ${delay}ms delay)`, 'info');

  // Send start command to background
  chrome.runtime.sendMessage({
    type: 'START_MULTI_SCRAPE',
    tabId: tab.id,
    selector: state.nextPageSelector,
    maxPages,
    delay,
    scroll,
    baseTitle: tab.title,
  });
});

btnStop.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'STOP_SCRAPE' });
  log('Stop requested — saving collected pages…', 'warn');
  setStatus('running', 'Finishing up…');
  btnStop.disabled = true;
});

function finishScraping(content, count, baseTitle) {
  if (content && count > 0) {
    const filename = sanitizeFilename(baseTitle || 'scraped') + `-${count}pages`;
    downloadMarkdown(content, filename);
    log(`✓ Done! ${count} pages → "${filename}.md"`, 'success');
    setStatus('done', `Complete! ${count} pages scraped`);
    updateProgress(count, count);
  } else {
    log('No content collected.', 'warn');
    setStatus('error', 'No content found');
  }
  resetUI();
}

function resetUI() {
  state.isRunning = false;
  btnStartMulti.style.display = 'flex';
  btnStartMulti.disabled = false;
  btnStop.style.display = 'none';
  btnStop.disabled = false;
  btnScrapePage.disabled = false;
  btnSelectNext.disabled = false;
}

// ── On load ───────────────────────────────────────────────
(async () => {
  setStatus('ready', 'Ready to scrape');

  // Restore saved selector
  const saved = await chrome.storage.local.get(['nextPageSelector']);
  if (saved.nextPageSelector) {
    state.nextPageSelector = saved.nextPageSelector;
    selectorLabel.textContent = saved.nextPageSelector;
    selectorLabel.classList.add('has-selector');
    selectorBox.classList.add('selected');
    btnSelectNext.textContent = 'Change';
    btnStartMulti.disabled = false;
    log('Restored saved selector: ' + saved.nextPageSelector, 'info');
  }

  // Check ongoing scrape
  const ongoing = await chrome.storage.local.get(['scrapeRunning']);
  if (ongoing.scrapeRunning) {
    log('A scrape is in progress in background.', 'warn');
    setStatus('running', 'Scrape in progress…');
    pageInfo.style.display = 'block';
    btnStartMulti.style.display = 'none';
    btnStop.style.display = 'flex';
    btnScrapePage.disabled = true;
    btnSelectNext.disabled = true;
    state.isRunning = true;
  }
})();

// ── Content script functions (injected into page) ─────────

function scrapePageToMarkdown(scrollFirst) {
  // Scroll if requested
  if (scrollFirst) {
    return new Promise(resolve => {
      let lastHeight = 0;
      const interval = setInterval(() => {
        window.scrollTo(0, document.body.scrollHeight);
        if (document.body.scrollHeight === lastHeight) {
          clearInterval(interval);
          resolve(extractContent());
        }
        lastHeight = document.body.scrollHeight;
      }, 600);
      setTimeout(() => { clearInterval(interval); resolve(extractContent()); }, 8000);
    });
  }
  return extractContent();

  function extractContent() {
    const title = document.title || location.href;

    // Remove noise elements
    const noiseSelectors = [
      'script', 'style', 'noscript', 'iframe',
      'nav', 'header', 'footer',
      '[role="navigation"]', '[role="banner"]', '[role="contentinfo"]',
      '.cookie-banner', '.cookie-notice', '#cookie-notice',
      '.advertisement', '.ads', '.ad-wrapper',
      '.sidebar', '.widget', '.social-share',
      '.popup', '.overlay', '.modal',
    ];

    // Deep clone to avoid modifying page
    const clone = document.body.cloneNode(true);
    noiseSelectors.forEach(sel => {
      clone.querySelectorAll(sel).forEach(el => el.remove());
    });

    function getTextContent(el, depth = 0) {
      const tag = el.tagName ? el.tagName.toLowerCase() : '';
      const md  = [];

      if (tag === 'h1') return [`\n# ${el.innerText.trim()}\n`];
      if (tag === 'h2') return [`\n## ${el.innerText.trim()}\n`];
      if (tag === 'h3') return [`\n### ${el.innerText.trim()}\n`];
      if (tag === 'h4') return [`\n#### ${el.innerText.trim()}\n`];
      if (tag === 'h5') return [`\n##### ${el.innerText.trim()}\n`];
      if (tag === 'h6') return [`\n###### ${el.innerText.trim()}\n`];

      if (tag === 'p') {
        const text = el.innerText.trim();
        return text ? [`\n${text}\n`] : [];
      }

      if (tag === 'br') return ['\n'];

      if (tag === 'hr') return ['\n---\n'];

      if (tag === 'blockquote') {
        const inner = el.innerText.trim().split('\n').map(l => '> ' + l).join('\n');
        return ['\n' + inner + '\n'];
      }

      if (tag === 'pre' || tag === 'code') {
        const lang = (el.className.match(/language-(\w+)/) || [])[1] || '';
        const text = el.innerText.trim();
        return tag === 'pre'
          ? [`\n\`\`\`${lang}\n${text}\n\`\`\`\n`]
          : [`\`${text}\``];
      }

      if (tag === 'ul') {
        const items = [...el.querySelectorAll(':scope > li')]
          .map(li => '- ' + li.innerText.trim().replace(/\n/g, ' '))
          .join('\n');
        return ['\n' + items + '\n'];
      }

      if (tag === 'ol') {
        const items = [...el.querySelectorAll(':scope > li')]
          .map((li, i) => `${i + 1}. ` + li.innerText.trim().replace(/\n/g, ' '))
          .join('\n');
        return ['\n' + items + '\n'];
      }

      if (tag === 'table') {
        const rows = [...el.querySelectorAll('tr')];
        if (!rows.length) return [];
        const tableLines = rows.map((row, ri) => {
          const cells = [...row.querySelectorAll('th, td')]
            .map(cell => cell.innerText.trim().replace(/\|/g, '\\|'))
            .join(' | ');
          const line = '| ' + cells + ' |';
          if (ri === 0) return line + '\n| ' + cells.split(' | ').map(() => '---').join(' | ') + ' |';
          return line;
        });
        return ['\n' + tableLines.join('\n') + '\n'];
      }

      if (tag === 'a') {
        const text = el.innerText.trim();
        const href = el.href;
        return text ? [`[${text}](${href})`] : [];
      }

      if (tag === 'img') {
        const alt = el.alt || 'image';
        const src = el.src;
        return [`![${alt}](${src})`];
      }

      if (tag === 'strong' || tag === 'b') return [`**${el.innerText.trim()}**`];
      if (tag === 'em' || tag === 'i')     return [`*${el.innerText.trim()}*`];

      // Recurse into children
      for (const child of el.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
          const t = child.textContent.trim();
          if (t) md.push(t);
        } else if (child.nodeType === Node.ELEMENT_NODE) {
          md.push(...getTextContent(child, depth + 1));
        }
      }
      return md;
    }

    const lines = getTextContent(clone);
    const body  = lines.join(' ')
      .replace(/ +\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    const date = new Date().toISOString().split('T')[0];
    const header = `# ${title}\n\n> **Source:** ${location.href}  \n> **Scraped:** ${date}\n\n---\n\n`;
    return header + body;
  }
}

function enableSelectorMode() {
  if (window.__scraperSelectorActive) return;
  window.__scraperSelectorActive = true;

  const overlay = document.createElement('div');
  overlay.id = '__scraper_overlay';
  overlay.style.cssText = `
    position: fixed; inset: 0; z-index: 2147483646;
    background: rgba(0,0,0,0.15); pointer-events: none;
    font-family: monospace;
  `;

  const tooltip = document.createElement('div');
  tooltip.id = '__scraper_tooltip';
  tooltip.style.cssText = `
    position: fixed; top: 10px; left: 50%; transform: translateX(-50%);
    background: #0d0d1a; color: #00d4ff; border: 1px solid #00d4ff55;
    border-radius: 6px; padding: 8px 16px; font-size: 13px; font-weight: 600;
    z-index: 2147483647; pointer-events: none; white-space: nowrap;
    box-shadow: 0 0 20px rgba(0,212,255,0.3);
  `;
  tooltip.textContent = '🕷 Click the "Next Page" button on this page';

  document.body.appendChild(overlay);
  document.body.appendChild(tooltip);

  let highlighted = null;
  const origStyles = new WeakMap();

  function getCssSelector(el) {
    if (el.id) return '#' + CSS.escape(el.id);
    const parts = [];
    let current = el;
    while (current && current !== document.body) {
      let selector = current.tagName.toLowerCase();
      if (current.className && typeof current.className === 'string') {
        const classes = current.className.trim().split(/\s+/).filter(c => c).slice(0, 2);
        if (classes.length) selector += '.' + classes.map(c => CSS.escape(c)).join('.');
      }
      const siblings = current.parentNode
        ? [...current.parentNode.children].filter(el => el.tagName === current.tagName)
        : [];
      if (siblings.length > 1) {
        const idx = siblings.indexOf(current) + 1;
        selector += `:nth-of-type(${idx})`;
      }
      parts.unshift(selector);
      current = current.parentNode;
    }
    return parts.join(' > ');
  }

  function highlight(el) {
    if (highlighted && highlighted !== el) {
      const orig = origStyles.get(highlighted);
      if (orig !== undefined) highlighted.style.outline = orig;
    }
    if (!origStyles.has(el)) origStyles.set(el, el.style.outline);
    el.style.outline = '2px solid #00d4ff';
    el.style.outlineOffset = '2px';
    highlighted = el;
  }

  function onMouseOver(e) {
    e.stopPropagation();
    highlight(e.target);
  }

  function onClick(e) {
    e.preventDefault();
    e.stopPropagation();
    const selector = getCssSelector(e.target);
    cleanup();
    chrome.runtime.sendMessage({ type: 'SELECTOR_PICKED', selector });
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') { cleanup(); }
  }

  function cleanup() {
    window.__scraperSelectorActive = false;
    document.removeEventListener('mouseover', onMouseOver, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKeyDown, true);
    overlay.remove();
    tooltip.remove();
    if (highlighted) {
      const orig = origStyles.get(highlighted);
      if (orig !== undefined) highlighted.style.outline = orig;
    }
  }

  document.addEventListener('mouseover', onMouseOver, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKeyDown, true);
}

function cancelSelectorMode() {
  window.__scraperSelectorActive = false;
  document.getElementById('__scraper_overlay')?.remove();
  document.getElementById('__scraper_tooltip')?.remove();
}
