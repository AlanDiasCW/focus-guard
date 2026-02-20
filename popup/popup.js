function formatTime(ms) {
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function openOptions() {
  chrome.runtime.openOptionsPage();
}

document.getElementById('openOptions').addEventListener('click', openOptions);
document.getElementById('openOptions2').addEventListener('click', openOptions);

async function getCurrentTabDomain() {
  return new Promise(resolve => {
    chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
      if (!tabs[0] || !tabs[0].url) return resolve(null);
      try {
        const u = new URL(tabs[0].url);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return resolve(null);
        resolve(u.hostname.replace(/^www\./, ''));
      } catch {
        resolve(null);
      }
    });
  });
}

function matchesDomain(urlDomain, site) {
  if (!urlDomain || !site) return false;
  const s = site.replace(/^www\./, '');
  return urlDomain === s || urlDomain.endsWith('.' + s);
}

async function render() {
  const [currentDomain, data] = await Promise.all([
    getCurrentTabDomain(),
    new Promise(resolve => chrome.runtime.sendMessage({ type: 'GET_CURRENT_USAGE' }, resolve)),
  ]);

  const { blockedSites, timeLimitedSites, usageToday } = data;

  // Current site chip
  const currentSiteEl = document.getElementById('currentSite');
  const siteChipEl = document.getElementById('siteChip');

  if (currentDomain) {
    currentSiteEl.classList.remove('hidden');
    let chipClass = 'chip-neutral';
    let chipText = currentDomain;
    let chipIcon = '🌐';

    const isBlocked = blockedSites.some(s => matchesDomain(currentDomain, s));
    const limitEntry = timeLimitedSites.find(e => matchesDomain(currentDomain, e.domain));

    if (isBlocked) {
      chipClass = 'chip-blocked';
      chipIcon = '🚫';
      chipText = `${currentDomain} — Blocked`;
    } else if (limitEntry) {
      const usedMs = usageToday[limitEntry.domain] || 0;
      const limitMs = limitEntry.limitMinutes * 60 * 1000;
      if (usedMs >= limitMs) {
        chipClass = 'chip-blocked';
        chipIcon = '⏱';
        chipText = `${currentDomain} — Limit reached`;
      } else {
        const remaining = limitMs - usedMs;
        chipClass = remaining < 5 * 60 * 1000 ? 'chip-limited' : 'chip-ok';
        chipIcon = '⏱';
        chipText = `${currentDomain} — ${formatTime(remaining)} left`;
      }
    } else {
      chipClass = 'chip-neutral';
      chipIcon = '✓';
      chipText = currentDomain;
    }

    siteChipEl.className = 'site-chip ' + chipClass;
    siteChipEl.textContent = chipIcon + ' ' + chipText;
  }

  // Usage bars for time-limited sites
  const usageSection = document.getElementById('usageSection');
  const usageBars = document.getElementById('usageBars');
  const emptyState = document.getElementById('emptyState');

  if (timeLimitedSites.length === 0 && blockedSites.length === 0) {
    emptyState.classList.remove('hidden');
  } else if (timeLimitedSites.length > 0) {
    usageSection.classList.remove('hidden');
    usageBars.innerHTML = '';

    for (const entry of timeLimitedSites) {
      const usedMs = usageToday[entry.domain] || 0;
      const limitMs = entry.limitMinutes * 60 * 1000;
      const pct = Math.min(100, (usedMs / limitMs) * 100);
      const barClass = pct >= 100 ? 'bar-danger' : pct >= 75 ? 'bar-warn' : 'bar-ok';

      const item = document.createElement('div');
      item.className = 'usage-item';
      item.innerHTML = `
        <div class="usage-header">
          <span class="usage-domain">${entry.domain}</span>
          <span class="usage-time">${formatTime(usedMs)} / ${entry.limitMinutes}m</span>
        </div>
        <div class="usage-bar-track">
          <div class="usage-bar-fill ${barClass}" style="width: ${pct}%"></div>
        </div>
      `;
      usageBars.appendChild(item);
    }
  }
}

render();
