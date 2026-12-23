(() => {
  const counter = document.getElementById('visit-count');
  if (!counter || location.origin !== 'https://tritonereid.github.io') return;

  const service = 'https://tritonereid-visits.spunkymorningglory16.chatgpt.site';
  let firstView = true;
  let pending = false;
  let last = null;
  const cacheKey = 'page-view-totals';

  function beijingPeriods(time) {
    const local = new Date(time + 8 * 3600000);
    const day = local.toISOString().slice(0, 10);
    const daysSinceMonday = (local.getUTCDay() + 6) % 7;
    const monday = new Date(+local - daysSinceMonday * 86400000).toISOString().slice(0, 10);
    return [day, monday, day.slice(0, 7), day.slice(0, 4)];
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

  function display(snapshot, stale) {
    const current = beijingPeriods(Date.now());
    const saved = snapshot ? beijingPeriods(snapshot.time) : [];
    const values = current.map((period, i) => period === saved[i] ? formatViews(snapshot.totals[i]) : '–');
    const approximate = stale && values.some(value => value !== '–');
    counter.textContent = 'Views (D, W, M, Y) ' + (approximate ? '≈' : '=') + ' (' + values.join(', ') + ')';
    if (approximate) counter.title = 'Last verified counts, ' + new Date(snapshot.time).toISOString();
    else if (!snapshot || values.every(value => value === '–')) counter.title = 'Counts temporarily unavailable';
    else counter.removeAttribute('title');
  }

  function considerSnapshot(load) {
    try {
      const saved = JSON.parse(load());
      if (!saved || !valid(saved.totals)) return;
      // Older tabs stored only the Beijing date.
      const time = Date.parse(saved.checkedAt ?? saved.day + 'T00:00:00+08:00');
      if (time > 0 && time <= Date.now() && (!last || time > last.time)) last = { time, totals: saved.totals };
    } catch { /* The snapshot or local storage may be unavailable. */ }
  }

  considerSnapshot(() => counter.dataset.visitSnapshot);
  considerSnapshot(() => sessionStorage.getItem(cacheKey));
  considerSnapshot(() => localStorage.getItem(cacheKey));
  display(last, true);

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

  function showTotals(totals) {
    last = { time: Date.now(), totals };
    display(last, false);
    try {
      // Store only the public aggregates so another tab can recover them.
      localStorage.setItem(cacheKey, JSON.stringify({ checkedAt: new Date(last.time).toISOString(), totals }));
    } catch { /* Fresh totals are still visible. */ }
  }

  async function update() {
    if (document.hidden || document.prerendering || pending) return;
    pending = true;
    const record = firstView;
    firstView = false;
    try {
      if (!record) {
        showTotals(await request(false));
        return;
      }

      // Read immediately even if the visit write stalls. Send the write once.
      let showedRecordedTotals = false;
      const write = request(true).then(totals => {
        showTotals(totals);
        showedRecordedTotals = true;
      });
      const read = request(false).then(totals => {
        if (!showedRecordedTotals) showTotals(totals);
      });
      const results = await Promise.allSettled([write, read]);
      if (results.every(result => result.status === 'rejected')) display(last, true);
    } catch {
      display(last, true);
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
