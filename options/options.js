let blockedSites = [];
let timeLimitedSites = [];

function formatTime(ms) {
  if (!ms || ms <= 0) return '—';
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function showToast() {
  const toast = document.getElementById('saveToast');
  toast.classList.remove('hidden');
  toast.classList.add('show');
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.classList.add('hidden'), 300);
  }, 2000);
}

function normalizeDomain(d) {
  return d.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
}

// ─── Render Blocked Sites ────────────────────────────────────────────────────

function renderBlocked() {
  const list = document.getElementById('blockedList');
  document.getElementById('blockedCount').textContent = blockedSites.length;

  if (blockedSites.length === 0) {
    list.innerHTML = '<li class="empty-item">No blocked sites yet.</li>';
    return;
  }

  list.innerHTML = blockedSites.map((site, i) => `
    <li class="site-item">
      <div class="site-info">
        <span class="site-domain">🚫 ${site}</span>
      </div>
      <button class="btn-remove" data-type="blocked" data-idx="${i}" title="Remove">✕</button>
    </li>
  `).join('');
}

// ─── Render Time-Limited Sites ───────────────────────────────────────────────

function renderLimited() {
  const list = document.getElementById('limitedList');
  document.getElementById('limitedCount').textContent = timeLimitedSites.length;

  if (timeLimitedSites.length === 0) {
    list.innerHTML = '<li class="empty-item">No time-limited sites yet.</li>';
    return;
  }

  list.innerHTML = timeLimitedSites.map((entry, i) => `
    <li class="site-item">
      <div class="site-info">
        <span class="site-domain">⏱ ${entry.domain}</span>
        <span class="site-limit">${entry.limitMinutes} min/day</span>
      </div>
      <button class="btn-remove" data-type="limited" data-idx="${i}" title="Remove">✕</button>
    </li>
  `).join('');
}

// ─── Save ─────────────────────────────────────────────────────────────────────

async function saveSettings() {
  await new Promise(resolve =>
    chrome.runtime.sendMessage({ type: 'SAVE_SETTINGS', blockedSites, timeLimitedSites }, resolve)
  );
  showToast();
  loadStats();
}

// ─── Stats ───────────────────────────────────────────────────────────────────

async function loadStats() {
  const resp = await new Promise(resolve =>
    chrome.runtime.sendMessage({ type: 'GET_ALL_USAGE' }, resolve)
  );
  const usage = resp.usage || {};

  // Get last 7 dates
  const dates = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    dates.push(d.toISOString().slice(0, 10));
  }

  const today = dates[0];
  const yesterday = dates[1];

  // Collect all domains that appear in usage
  const allDomains = new Set();
  for (const dayUsage of Object.values(usage)) {
    for (const domain of Object.keys(dayUsage)) {
      allDomains.add(domain);
    }
  }

  const tbody = document.getElementById('statsBody');
  if (allDomains.size === 0) {
    tbody.innerHTML = '<tr><td colspan="4" class="no-data">No usage data yet.</td></tr>';
    return;
  }

  const rows = [];
  for (const domain of [...allDomains].sort()) {
    const todayMs = (usage[today] || {})[domain] || 0;
    const yesterdayMs = (usage[yesterday] || {})[domain] || 0;
    const totalMs = dates.reduce((sum, d) => sum + ((usage[d] || {})[domain] || 0), 0);

    // Find limit if any
    const limitEntry = timeLimitedSites.find(e => e.domain === domain);
    const limitMs = limitEntry ? limitEntry.limitMinutes * 60 * 1000 : null;

    const todayClass = limitMs && todayMs >= limitMs ? 'time-over' : '';

    rows.push(`
      <tr>
        <td>${domain}</td>
        <td class="${todayClass}">${formatTime(todayMs)}</td>
        <td>${formatTime(yesterdayMs)}</td>
        <td>${formatTime(totalMs)}</td>
      </tr>
    `);
  }

  tbody.innerHTML = rows.join('');
}

// ─── Event Listeners ──────────────────────────────────────────────────────────

document.getElementById('addBlocked').addEventListener('click', () => {
  const input = document.getElementById('blockedInput');
  const domain = normalizeDomain(input.value);
  if (!domain) return;
  if (blockedSites.includes(domain)) {
    input.style.borderColor = '#e94560';
    setTimeout(() => input.style.borderColor = '', 1500);
    return;
  }
  blockedSites.push(domain);
  input.value = '';
  renderBlocked();
  saveSettings();
});

document.getElementById('blockedInput').addEventListener('keydown', e => {
  if (e.key === 'Enter') document.getElementById('addBlocked').click();
});

document.getElementById('addLimited').addEventListener('click', () => {
  const domainInput = document.getElementById('limitedInput');
  const minutesInput = document.getElementById('limitMinutes');
  const domain = normalizeDomain(domainInput.value);
  const limitMinutes = parseInt(minutesInput.value, 10);

  if (!domain || isNaN(limitMinutes) || limitMinutes < 1) return;
  if (timeLimitedSites.find(e => e.domain === domain)) {
    domainInput.style.borderColor = '#e94560';
    setTimeout(() => domainInput.style.borderColor = '', 1500);
    return;
  }
  timeLimitedSites.push({ domain, limitMinutes });
  domainInput.value = '';
  minutesInput.value = '60';
  renderLimited();
  saveSettings();
});

document.getElementById('limitedInput').addEventListener('keydown', e => {
  if (e.key === 'Enter') document.getElementById('addLimited').click();
});

// Delegated remove handler
document.addEventListener('click', e => {
  const btn = e.target.closest('.btn-remove');
  if (!btn) return;
  const idx = parseInt(btn.dataset.idx, 10);
  const type = btn.dataset.type;
  if (type === 'blocked') {
    blockedSites.splice(idx, 1);
    renderBlocked();
  } else {
    timeLimitedSites.splice(idx, 1);
    renderLimited();
  }
  saveSettings();
});

document.getElementById('refreshStats').addEventListener('click', loadStats);

// ─── Init ─────────────────────────────────────────────────────────────────────

async function init() {
  const resp = await new Promise(resolve =>
    chrome.runtime.sendMessage({ type: 'GET_CURRENT_USAGE' }, resolve)
  );
  blockedSites = resp.blockedSites || [];
  timeLimitedSites = resp.timeLimitedSites || [];
  renderBlocked();
  renderLimited();
  await loadStats();
}

init();
