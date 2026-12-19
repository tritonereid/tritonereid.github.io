(() => {
  const counter = document.getElementById('visit-count');
  if (!counter || location.origin !== 'https://tritonereid.github.io') return;

  const endpoint = 'https://tritonereid-visits.spunkymorningglory16.chatgpt.site/visits';
  let firstView = true;
  let pending = false;

  async function update() {
    if (document.hidden || document.prerendering || pending) return;
    pending = true;
    // Only a visible page load counts. A failed response may already have been
    // counted, so subsequent reads never repeat the POST.
    const method = firstView ? 'POST' : 'GET';
    firstView = false;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(endpoint, {
        method, credentials: 'omit', referrerPolicy: 'no-referrer',
        cache: 'no-store', signal: controller.signal
      });
      if (!response.ok) throw new Error('Counter unavailable');
      const { D, W, M, Y } = await response.json();
      const totals = [D, W, M, Y];
      if (!totals.every(n => Number.isSafeInteger(n) && n >= 0)) {
        throw new Error('Invalid totals');
      }
      counter.textContent = 'Views (D, W, M, Y) = (' + totals.join(', ') + ')';
      counter.hidden = false;
    } catch {
      counter.hidden = true;
    } finally {
      clearTimeout(timeout);
      pending = false;
    }
  }

  document.addEventListener('visibilitychange', update);
  document.addEventListener('prerenderingchange', update);
  setInterval(update, 30000);
  update();
})();
