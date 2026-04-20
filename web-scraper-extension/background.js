// background.js — Service Worker
// Coordinates multi-page scraping across navigations

let scrapeState = {
  running: false,
  pages: [],
  tabId: null,
  selector: null,
  maxPages: 50,
  delay: 1500,
  scroll: false,
  baseTitle: '',
  popupPort: null,
};

// ── Message handler ───────────────────────────────────────
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'START_MULTI_SCRAPE') {
    startScrape(msg);
  }

  if (msg.type === 'STOP_SCRAPE') {
    scrapeState.running = false;
    chrome.storage.local.set({ scrapeRunning: false });
    finalizeScrape();
  }

  if (msg.type === 'SELECTOR_PICKED') {
    // Save selector for persistence
    chrome.storage.local.set({ nextPageSelector: msg.selector });
    // Forward to popup
    chrome.runtime.sendMessage(msg).catch(() => {});
  }
});

// ── Core scrape loop ──────────────────────────────────────
async function startScrape(config) {
  scrapeState = {
    running: true,
    pages: [],
    tabId: config.tabId,
    selector: config.selector,
    maxPages: config.maxPages || 50,
    delay: config.delay || 1500,
    scroll: config.scroll || false,
    baseTitle: config.baseTitle || 'scraped',
  };

  await chrome.storage.local.set({ scrapeRunning: true });
  await scrapeLoop();
}

async function scrapeLoop() {
  let pageNum = 0;

  while (scrapeState.running && pageNum < scrapeState.maxPages) {
    pageNum++;

    try {
      // Wait for page to settle
      await waitForTab(scrapeState.tabId);
      await sleep(scrapeState.delay);

      // Scroll if needed
      if (scrapeState.scroll) {
        await executeInTab(scrapeState.tabId, scrollToBottom);
        await sleep(1000);
      }

      // Scrape current page
      const tab = await chrome.tabs.get(scrapeState.tabId);
      const markdown = await executeInTab(scrapeState.tabId, extractPageMarkdown, [pageNum, tab.title]);

      if (markdown) {
        scrapeState.pages.push(markdown);
        // Notify popup
        chrome.runtime.sendMessage({
          type: 'SCRAPE_PROGRESS',
          pagesScraped: pageNum,
          title: tab.title,
        }).catch(() => {});
      }

      // Check if there's a next page
      const hasNext = await executeInTab(scrapeState.tabId, clickNextPage, [scrapeState.selector]);
      
      if (!hasNext) {
        // No more pages
        break;
      }

      // Wait for navigation to complete
      await sleep(300);
      await waitForNavigation(scrapeState.tabId);

    } catch (e) {
      console.error('Scrape error on page', pageNum, e);
      chrome.runtime.sendMessage({
        type: 'SCRAPE_ERROR',
        error: e.message,
      }).catch(() => {});
      break;
    }
  }

  scrapeState.running = false;
  await chrome.storage.local.set({ scrapeRunning: false });
  finalizeScrape();
}

function finalizeScrape() {
  if (scrapeState.pages.length === 0) {
    chrome.runtime.sendMessage({
      type: 'SCRAPE_DONE',
      content: '',
      count: 0,
      baseTitle: scrapeState.baseTitle,
    }).catch(() => {});
    return;
  }

  const date = new Date().toISOString().split('T')[0];
  const header = [
    `# ${scrapeState.baseTitle}`,
    ``,
    `> **Total pages scraped:** ${scrapeState.pages.length}  `,
    `> **Date:** ${date}`,
    ``,
    `---`,
    ``,
  ].join('\n');

  const combined = header + scrapeState.pages.join('\n\n---\n\n');

  chrome.runtime.sendMessage({
    type: 'SCRAPE_DONE',
    content: combined,
    count: scrapeState.pages.length,
    baseTitle: scrapeState.baseTitle,
  }).catch(() => {});
}

// ── Tab helpers ───────────────────────────────────────────
async function executeInTab(tabId, func, args = []) {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func,
    args,
  });
  return results?.[0]?.result;
}

function waitForTab(tabId) {
  return new Promise((resolve) => {
    chrome.tabs.get(tabId, tab => {
      if (tab && tab.status === 'complete') { resolve(); return; }
      const listener = (changedTabId, info) => {
        if (changedTabId === tabId && info.status === 'complete') {
          chrome.tabs.onUpdated.removeListener(listener);
          resolve();
        }
      };
      chrome.tabs.onUpdated.addListener(listener);
      setTimeout(resolve, 8000); // safety timeout
    });
  });
}

function waitForNavigation(tabId) {
  return new Promise((resolve) => {
    let resolved = false;
    const listener = (changedTabId, info) => {
      if (changedTabId === tabId && info.status === 'complete' && !resolved) {
        resolved = true;
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    };
    chrome.tabs.onUpdated.addListener(listener);
    // If already loaded
    setTimeout(() => {
      if (!resolved) {
        resolved = true;
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    }, 10000);
  });
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

// ── Content functions (injected into the page) ────────────

function scrollToBottom() {
  return new Promise(resolve => {
    let last = 0;
    const check = setInterval(() => {
      window.scrollBy(0, 800);
      if (document.body.scrollHeight === last) {
        clearInterval(check);
        window.scrollTo(0, 0);
        resolve();
      }
      last = document.body.scrollHeight;
    }, 500);
    setTimeout(() => { clearInterval(check); resolve(); }, 8000);
  });
}

function clickNextPage(selector) {
  try {
    const el = document.querySelector(selector);
    if (!el) return false;

    // Check for disabled state
    if (
      el.disabled ||
      el.getAttribute('aria-disabled') === 'true' ||
      el.classList.contains('disabled') ||
      el.classList.contains('inactive') ||
      el.style.display === 'none' ||
      el.style.visibility === 'hidden'
    ) {
      return false;
    }

    el.click();
    return true;
  } catch (e) {
    return false;
  }
}

function extractPageMarkdown(pageNum, pageTitle) {
  const title = pageTitle || document.title || `Page ${pageNum}`;
  const url   = location.href;

  // Elements to remove
  const noiseSelectors = [
    'script', 'style', 'noscript', 'iframe',
    'nav', 'header', 'footer',
    '[role="navigation"]', '[role="banner"]', '[role="contentinfo"]',
    '.cookie-banner', '.cookie-notice', '#cookie-notice',
    '.advertisement', '.ads', '.ad', '.ad-banner',
    '.sidebar', '.widget', '.social-share', '.share-buttons',
    '.popup', '.overlay', '.modal', '.dialog',
    '[aria-hidden="true"]',
  ];

  const clone = document.body.cloneNode(true);
  noiseSelectors.forEach(sel => {
    try { clone.querySelectorAll(sel).forEach(el => el.remove()); } catch (_) {}
  });

  function nodeToMd(node, listType = null, listIndex = 0) {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = node.textContent.replace(/\s+/g, ' ');
      return t.trim() ? t : '';
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const tag = node.tagName.toLowerCase();
    const text = node.innerText?.trim() || '';

    // Skip empty / invisible
    if (!text && !['img', 'hr', 'br'].includes(tag)) return '';
    
    const style = window.getComputedStyle ? null : null; // can't use in clone

    switch (tag) {
      case 'h1': return `\n\n# ${text}\n`;
      case 'h2': return `\n\n## ${text}\n`;
      case 'h3': return `\n\n### ${text}\n`;
      case 'h4': return `\n\n#### ${text}\n`;
      case 'h5': return `\n\n##### ${text}\n`;
      case 'h6': return `\n\n###### ${text}\n`;
      case 'hr': return '\n\n---\n';
      case 'br': return '\n';
      case 'p':  return `\n\n${text}`;

      case 'blockquote': {
        const inner = text.split('\n').map(l => '> ' + l).join('\n');
        return `\n\n${inner}`;
      }

      case 'pre': {
        const code = node.querySelector('code');
        const lang = code
          ? (code.className.match(/language-(\w+)/) || [])[1] || ''
          : '';
        return `\n\n\`\`\`${lang}\n${node.innerText.trim()}\n\`\`\``;
      }

      case 'code': {
        if (node.closest('pre')) return ''; // handled by pre
        return `\`${text}\``;
      }

      case 'strong':
      case 'b': return `**${text}**`;

      case 'em':
      case 'i': return `*${text}*`;

      case 'a': {
        const href = node.getAttribute('href');
        if (!href || href.startsWith('javascript')) return text;
        const absHref = href.startsWith('http') ? href : new URL(href, location.href).href;
        return `[${text}](${absHref})`;
      }

      case 'img': {
        const alt = node.getAttribute('alt') || 'image';
        const src = node.getAttribute('src');
        if (!src) return '';
        const absSrc = src.startsWith('http') ? src : new URL(src, location.href).href;
        return `![${alt}](${absSrc})`;
      }

      case 'ul': {
        const items = [];
        for (const li of node.querySelectorAll(':scope > li')) {
          items.push('- ' + (li.innerText || '').trim().replace(/\n+/g, ' '));
        }
        return '\n\n' + items.join('\n');
      }

      case 'ol': {
        const items = [];
        let i = 1;
        for (const li of node.querySelectorAll(':scope > li')) {
          items.push(`${i++}. ` + (li.innerText || '').trim().replace(/\n+/g, ' '));
        }
        return '\n\n' + items.join('\n');
      }

      case 'table': {
        const rows = [...node.querySelectorAll('tr')];
        if (!rows.length) return '';
        const mdRows = rows.map((row, ri) => {
          const cells = [...row.querySelectorAll('th, td')]
            .map(c => (c.innerText || '').trim().replace(/\|/g, '\\|').replace(/\n/g, ' '));
          const rowStr = '| ' + cells.join(' | ') + ' |';
          if (ri === 0) {
            const sep = '| ' + cells.map(() => '---').join(' | ') + ' |';
            return rowStr + '\n' + sep;
          }
          return rowStr;
        });
        return '\n\n' + mdRows.join('\n');
      }

      // Recurse for div, section, article, main, span etc.
      default: {
        const parts = [];
        for (const child of node.childNodes) {
          parts.push(nodeToMd(child));
        }
        return parts.join('');
      }
    }
  }

  let body = nodeToMd(clone);
  // Clean up whitespace
  body = body
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();

  if (!body) return null;

  return [
    `## Page ${pageNum}: ${title}`,
    ``,
    `> **URL:** ${url}`,
    ``,
    body,
  ].join('\n');
}
