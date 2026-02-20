function formatTime(ms) {
  if (!ms || ms <= 0) return '0s';
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

const params = new URLSearchParams(window.location.search);
const reason = params.get('reason') || 'blocked';
const domain = params.get('domain') || params.get('url') || 'this site';
const limitMinutes = parseInt(params.get('limitMinutes') || '0', 10);

const iconWrap = document.getElementById('iconWrap');
const icon = document.getElementById('icon');
const heading = document.getElementById('heading');
const reasonEl = document.getElementById('reason');
const limitInfo = document.getElementById('limitInfo');
const limitVal = document.getElementById('limitVal');
const usedVal = document.getElementById('usedVal');

document.getElementById('domain').textContent = domain;

if (reason === 'timelimit') {
  iconWrap.classList.add('time-limit');
  icon.textContent = '⏱';
  heading.textContent = 'Time Limit Reached';
  reasonEl.textContent = `You've used your daily allowance for ${domain}. Come back tomorrow!`;

  if (limitMinutes > 0) {
    limitInfo.classList.remove('hidden');
    limitVal.textContent = `${limitMinutes} min`;

    // Fetch actual usage from storage
    const todayKey = 'usage_' + new Date().toISOString().slice(0, 10);
    chrome.storage.local.get([todayKey], data => {
      const usage = data[todayKey] || {};
      const usedMs = usage[domain] || limitMinutes * 60 * 1000;
      usedVal.textContent = formatTime(usedMs);
    });
  }
} else {
  icon.textContent = '🚫';
  heading.textContent = 'Site Blocked';
  reasonEl.textContent = `${domain} is on your blocked list.`;
}

document.getElementById('goBack').addEventListener('click', () => {
  history.back();
});

document.getElementById('openSettings').addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});
