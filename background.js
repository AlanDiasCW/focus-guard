// Focus Guard - Background Service Worker

// ─── Helpers ────────────────────────────────────────────────────────────────

function getTodayKey() {
  return 'usage_' + new Date().toISOString().slice(0, 10);
}

function getDomainFromUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

function matchesDomain(urlDomain, site) {
  if (!urlDomain || !site) return false;
  const s = site.replace(/^www\./, '');
  return urlDomain === s || urlDomain.endsWith('.' + s);
}

async function getStorage(keys) {
  return new Promise(resolve => chrome.storage.local.get(keys, resolve));
}

async function setStorage(obj) {
  return new Promise(resolve => chrome.storage.local.set(obj, resolve));
}

// ─── Blocking Check ──────────────────────────────────────────────────────────

async function shouldBlock(url) {
  const domain = getDomainFromUrl(url);
  if (!domain) return { block: false };

  const todayKey = getTodayKey();
  const data = await getStorage(['blockedSites', 'timeLimitedSites', todayKey]);

  const blockedSites = data.blockedSites || [];
  const timeLimitedSites = data.timeLimitedSites || [];
  const usageToday = data[todayKey] || {};

  // Check hard-blocked
  for (const site of blockedSites) {
    if (matchesDomain(domain, site)) {
      return { block: true, reason: 'blocked', domain };
    }
  }

  // Check time-limited
  for (const entry of timeLimitedSites) {
    if (matchesDomain(domain, entry.domain)) {
      const usedMs = usageToday[entry.domain] || 0;
      const limitMs = entry.limitMinutes * 60 * 1000;
      if (usedMs >= limitMs) {
        const overMs = usedMs - limitMs;
        return { block: true, reason: 'timelimit', domain: entry.domain, limitMinutes: entry.limitMinutes, overMs };
      }
      return { block: false, domain: entry.domain, limitMinutes: entry.limitMinutes, usedMs, limitMs };
    }
  }

  return { block: false, domain };
}

// ─── Time Tracking ───────────────────────────────────────────────────────────

let trackingState = null; // { tabId, domain, startTime }

async function loadTrackingState() {
  const data = await getStorage(['trackingState']);
  trackingState = data.trackingState || null;
}

async function saveTrackingState() {
  await setStorage({ trackingState: trackingState || null });
}

async function commitSession() {
  if (!trackingState) return;
  const elapsed = Date.now() - trackingState.startTime;
  if (elapsed <= 0) return;

  const todayKey = getTodayKey();
  const data = await getStorage([todayKey]);
  const usage = data[todayKey] || {};
  usage[trackingState.domain] = (usage[trackingState.domain] || 0) + elapsed;
  await setStorage({ [todayKey]: usage });
  trackingState = null;
  await saveTrackingState();
}

async function startTracking(tabId, domain) {
  await commitSession();
  if (!domain) return;

  // Don't track if the domain is blocked or limit exceeded
  const result = await shouldBlock('https://' + domain + '/');
  if (result.block) return;

  trackingState = { tabId, domain, startTime: Date.now() };
  await saveTrackingState();
}

// ─── Tab Event Listeners ──────────────────────────────────────────────────────

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  await commitSession();
  try {
    const tab = await chrome.tabs.get(tabId);
    const domain = getDomainFromUrl(tab.url || '');
    if (domain) await startTracking(tabId, domain);
  } catch {}
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'loading') return;
  const url = tab.url || changeInfo.url;
  if (!url) return;

  // If this is the tab we're tracking, commit before checking
  if (trackingState && trackingState.tabId === tabId) {
    await commitSession();
  }

  const check = await shouldBlock(url);
  if (check.block) {
    const params = new URLSearchParams({
      url: url,
      reason: check.reason,
      domain: check.domain || '',
      limitMinutes: check.limitMinutes || '',
    });
    const blockedUrl = chrome.runtime.getURL('blocked/blocked.html') + '?' + params.toString();
    chrome.tabs.update(tabId, { url: blockedUrl });
    return;
  }

  // Update tracking if this is the active tab navigating
  if (check.domain) {
    try {
      const activeTab = await chrome.tabs.query({ active: true, currentWindow: true });
      if (activeTab[0] && activeTab[0].id === tabId) {
        await startTracking(tabId, check.domain);
      }
    } catch {}
  }
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  if (trackingState && trackingState.tabId === tabId) {
    await commitSession();
  }
});

// ─── Window Focus ─────────────────────────────────────────────────────────────

chrome.windows.onFocusChanged.addListener(async (windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    // Browser lost focus — pause tracking
    await commitSession();
  } else {
    // Browser gained focus — resume tracking active tab
    try {
      const tabs = await chrome.tabs.query({ active: true, windowId });
      if (tabs[0]) {
        const domain = getDomainFromUrl(tabs[0].url || '');
        if (domain) await startTracking(tabs[0].id, domain);
      }
    } catch {}
  }
});

// ─── Alarms ───────────────────────────────────────────────────────────────────

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'checkLimits') {
    await checkActiveLimits();
  } else if (alarm.name === 'dailyReset') {
    await cleanOldUsage();
  }
});

async function checkActiveLimits() {
  if (!trackingState) return;

  // Commit current session temporarily to get up-to-date usage
  const elapsed = Date.now() - trackingState.startTime;
  const todayKey = getTodayKey();
  const data = await getStorage(['timeLimitedSites', todayKey]);
  const timeLimitedSites = data.timeLimitedSites || [];
  const usageToday = data[todayKey] || {};

  for (const entry of timeLimitedSites) {
    if (matchesDomain(trackingState.domain, entry.domain)) {
      const totalMs = (usageToday[entry.domain] || 0) + elapsed;
      const limitMs = entry.limitMinutes * 60 * 1000;
      if (totalMs >= limitMs) {
        // Commit and redirect
        await commitSession();
        try {
          const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
          if (tabs[0]) {
            const params = new URLSearchParams({
              url: tabs[0].url,
              reason: 'timelimit',
              domain: entry.domain,
              limitMinutes: entry.limitMinutes,
            });
            const blockedUrl = chrome.runtime.getURL('blocked/blocked.html') + '?' + params.toString();
            chrome.tabs.update(tabs[0].id, { url: blockedUrl });
          }
        } catch {}
      }
      break;
    }
  }
}

async function cleanOldUsage() {
  const allData = await getStorage(null);
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const keysToRemove = [];

  for (const key of Object.keys(allData)) {
    if (key.startsWith('usage_')) {
      const dateStr = key.slice(6); // YYYY-MM-DD
      const ts = new Date(dateStr).getTime();
      if (!isNaN(ts) && ts < cutoff) {
        keysToRemove.push(key);
      }
    }
  }

  if (keysToRemove.length > 0) {
    await new Promise(resolve => chrome.storage.local.remove(keysToRemove, resolve));
  }
}

// ─── Initialization ───────────────────────────────────────────────────────────

chrome.runtime.onInstalled.addListener(async () => {
  // Set up alarms
  chrome.alarms.create('checkLimits', { periodInMinutes: 1 });

  // Midnight daily reset
  const now = new Date();
  const midnight = new Date(now);
  midnight.setDate(midnight.getDate() + 1);
  midnight.setHours(0, 0, 0, 0);
  const minutesUntilMidnight = (midnight.getTime() - now.getTime()) / 60000;
  chrome.alarms.create('dailyReset', {
    delayInMinutes: minutesUntilMidnight,
    periodInMinutes: 24 * 60,
  });

  // Default sites
  const data = await getStorage(['blockedSites', 'timeLimitedSites']);
  if (!data.blockedSites) {
    await setStorage({ blockedSites: [] });
  }
  if (!data.timeLimitedSites) {
    await setStorage({ timeLimitedSites: [] });
  }
});

chrome.runtime.onStartup.addListener(async () => {
  await loadTrackingState();

  // Recreate alarms (service workers can restart)
  const existing = await new Promise(resolve => chrome.alarms.getAll(resolve));
  const names = existing.map(a => a.name);

  if (!names.includes('checkLimits')) {
    chrome.alarms.create('checkLimits', { periodInMinutes: 1 });
  }
  if (!names.includes('dailyReset')) {
    const now = new Date();
    const midnight = new Date(now);
    midnight.setDate(midnight.getDate() + 1);
    midnight.setHours(0, 0, 0, 0);
    chrome.alarms.create('dailyReset', {
      delayInMinutes: (midnight.getTime() - now.getTime()) / 60000,
      periodInMinutes: 24 * 60,
    });
  }
});

// Load state on service worker start
loadTrackingState();

// ─── Message API (for popup/options) ────────────────────────────────────────

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'GET_CURRENT_USAGE') {
    (async () => {
      const todayKey = getTodayKey();
      const data = await getStorage(['blockedSites', 'timeLimitedSites', todayKey, 'trackingState']);
      const usageToday = data[todayKey] || {};

      // Add live elapsed to currently tracked domain
      const ts = data.trackingState;
      const liveUsage = { ...usageToday };
      if (ts && ts.domain && ts.startTime) {
        liveUsage[ts.domain] = (liveUsage[ts.domain] || 0) + (Date.now() - ts.startTime);
      }

      sendResponse({
        blockedSites: data.blockedSites || [],
        timeLimitedSites: data.timeLimitedSites || [],
        usageToday: liveUsage,
        todayKey,
      });
    })();
    return true; // async
  }

  if (msg.type === 'GET_ALL_USAGE') {
    (async () => {
      const allData = await getStorage(null);
      const usage = {};
      for (const [key, val] of Object.entries(allData)) {
        if (key.startsWith('usage_')) {
          usage[key.slice(6)] = val;
        }
      }
      sendResponse({ usage });
    })();
    return true;
  }

  if (msg.type === 'SAVE_SETTINGS') {
    (async () => {
      await setStorage({
        blockedSites: msg.blockedSites,
        timeLimitedSites: msg.timeLimitedSites,
      });
      sendResponse({ ok: true });
    })();
    return true;
  }
});
