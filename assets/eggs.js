// The numbered PDFs work without JavaScript. Check for newer drafts in the public folder.
async function refreshEggs(group) {
  const repo = group.dataset.repo;
  const api = 'https://api.github.com/repos' + repo + '/contents/golden-egg?ref=main';
  const response = await fetch(api, {referrerPolicy: 'no-referrer'});
  if (!response.ok) return;
  const files = (await response.json()).filter(f => f.type === 'file' && /\.pdf$/i.test(f.name));
  const stem = name => name.replace(/(?:[-_. ]v?\d+)?\.pdf$/i, '').toLowerCase();
  const version = name => Number(name.match(/[-_. ]v?(\d+)\.pdf$/i)?.[1] || 0);
  await Promise.allSettled([...group.querySelectorAll('a')].map(async link => {
    const original = link.dataset.file;
    const latest = files.filter(f => stem(f.name) === stem(original))
      .sort((a, b) => version(b.name) - version(a.name))[0];
    if (!latest || latest.sha === link.dataset.sha || version(latest.name) < version(original)) return;
    const url = 'https://raw.githubusercontent.com' + repo + '/main/golden-egg/' + encodeURIComponent(latest.name);
    const pdf = await fetch(url, {referrerPolicy: 'no-referrer', cache: 'no-cache'});
    if (!pdf.ok) return;
    const data = await pdf.blob();
    if (await data.slice(0, 5).text() !== '%PDF-') return;
    link.href = URL.createObjectURL(new Blob([data], {type: 'application/pdf'}));
  }));
}

document.querySelectorAll('.eggs').forEach(group => {
  refreshEggs(group).catch(() => { /* Keep the verified local PDFs when offline. */ });
});
