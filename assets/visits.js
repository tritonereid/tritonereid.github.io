(() => {
  const counter = document.getElementById('visit-count');
  if (!counter || location.origin !== 'https://tritonereid.github.io') return;

  const service = 'https://tritonereid-visits.spunkymorningglory16.chatgpt.site';
  const placeholder = counter.textContent;
  let firstView = true;
  let pending = false;
  let last = null;
  const cacheKey = 'page-view-totals';

  function beijingDay() {
    return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  }

  function valid(totals) {
    return Array.isArray(totals) && totals.length === 4 &&
      totals.every(n => Number.isSafeInteger(n) && n >= 0);
  }

  const suffixes = ['', 'k', 'm', 'b', 't', 'q'];

  function formatViews(count) {
    if (count < 1000) return String(count);
    // Keep every whole digit (839k) and use tenths only below 10 units (1.3k).
    const unit = Math.floor((String(count).length - 1) / 3);
    const scale = 1000 ** unit;
    const value = count < 10 * scale
      ? Math.round(count / (scale / 10)) / 10
      : Math.round(count / scale);
    return value === 1000 ? '1' + suffixes[unit + 1] : value + suffixes[unit];
  }

  function display(totals, stale) {
    counter.textContent = 'Views (D, W, M, Y) ' + (stale ? '≈' : '=') + ' (' + totals.map(formatViews).join(', ') + ')';
    if (stale) counter.title = 'Last available counts';
    else counter.removeAttribute('title');
  }

  // Only public totals, in this tab, for the current Beijing day.
  try {
    const saved = JSON.parse(sessionStorage.getItem(cacheKey));
    if (saved && saved.day === beijingDay() && valid(saved.totals)) {
      last = saved;
      display(saved.totals, true);
    }
  } catch { /* Storage can be disabled. */ }

  async function request(record) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(record ? service + '/visits' : service + '/', {
        method: record ? 'POST' : 'GET',
        credentials: 'omit', referrerPolicy: 'no-referrer',
        cache: 'no-store', signal: controller.signal
      });
      if (!response.ok) throw new Error('Counter unavailable');
      const { D, W, M, Y } = await response.json();
      const totals = [D, W, M, Y];
      if (!valid(totals)) throw new Error('Invalid totals');
      return totals;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function update() {
    if (document.hidden || document.prerendering || pending) return;
    pending = true;
    const record = firstView;
    firstView = false;
    if (last && last.day !== beijingDay()) {
      counter.textContent = placeholder;
      last = null;
    }
    try {
      // A lost POST response may already have counted. Only retry with a read.
      const totals = await (record ? request(true).catch(() => request(false)) : request(false));
      last = { day: beijingDay(), totals };
      display(totals, false);
      try {
        sessionStorage.setItem(cacheKey, JSON.stringify(last));
      } catch { /* Fresh totals are still visible. */ }
    } catch {
      // Leave the footer visible even when the service cannot be reached.
      if (last) display(last.totals, true);
      else counter.title = 'Counts temporarily unavailable';
    } finally {
      pending = false;
    }
  }

  document.addEventListener('visibilitychange', update);
  document.addEventListener('prerenderingchange', update);
  window.addEventListener('online', update);
  window.addEventListener('pageshow', event => { if (event.persisted) update(); });
  setInterval(update, 30000);
  update();
})();
