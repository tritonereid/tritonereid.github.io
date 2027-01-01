import fs from 'node:fs';
import {indexPapers} from './search.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const katex = require('katex');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arxiv = JSON.parse(fs.readFileSync(path.join(root, 'data/arxiv-papers.json'), 'utf8'));
const github = JSON.parse(fs.readFileSync(path.join(root, 'data/github-papers.json'), 'utf8'));
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function rich(s) {
  return s.split(/(\$[^$]+\$)/g).map(t => t.startsWith('$') && t.endsWith('$')
    ? katex.renderToString(t.slice(1,-1), {throwOnError: true, output:'htmlAndMathml', strict:'error'}) : esc(t)).join('');
}
const a = (url, label, attr='') => `<a href="${esc(url)}"${attr}>${label}</a>`;
function disclosure(kind, label, text, keywords = []) {
  if (!text) return '';
  const body = text.split(/\n\n+/).map(rich).join('<br><br>');
  const subjects = keywords.length ? `<p class="keywords"><strong>Keywords</strong> ${esc(keywords.join(' · '))}</p>` : '';
  return `<details class="${kind}-toggle"><summary>${label}</summary>
  <div class="paper-text ${kind}">${body}${subjects}</div></details>`;
}
function paper(p, isGithub = false) {
  const {source: pdfPath, file: pdfHref, title} = search.papers.get(p);
  const pdfFile = fs.readFileSync(path.join(root, pdfPath));
  if (pdfFile.subarray(0, 5).toString() !== '%PDF-') throw new Error(`Invalid PDF: ${pdfPath}`);
  // Keep previously shared PDF URLs current, even when opened outside the homepage.
  for (const alias of p.latest_pdf_aliases || []) {
    if (!/^papers\/[\w.-]+\.pdf$/.test(alias)) throw new Error('Invalid PDF alias: ' + alias);
    const file = path.join(root, alias);
    if (!fs.existsSync(file) || !fs.readFileSync(file).equals(pdfFile)) fs.writeFileSync(file, pdfFile);
  }
  const pdf = label => a(pdfHref, label, ` type="application/pdf" target="_blank" rel="noopener" aria-label="${esc(title)} (PDF)"`);
  let meta;
  if (isGithub) {
    meta = p.authors.map(esc).join(' and ');
    if (p.editor) meta += ` <span class="separator">·</span> <span>Communicated and edited by ${esc(p.editor)}</span>`;
    if (p.status) meta += ` · ${esc(p.status)}`;
  } else if(p.arxiv_id === '2112.08649') meta = 'Boming Jia · <span class="journal">Journal of Lie Theory</span> 35 (2025), no. 1, 83–100';
  else meta = `${p.authors.length === 2 ? 'Boming Jia and Yu Li' : 'Boming Jia'} · ${p.year}${p.arxiv_id === '2310.14302' ? ' (revised 2026)' : ''}`;
  const links = isGithub
    ? `${pdf('PDF')}${a(p.github_url, 'GitHub')}${a(p.latest_release_url, 'v'+esc(p.version))}`
    : `${pdf('PDF')}${a(p.url, 'arXiv:'+p.arxiv_id)}`;
  if ((p.remarkPage && !p.remark) || (p.acknowledgmentsPage && !p.acknowledgments)) {
    throw new Error(`Missing inline text for ${pdfPath}`);
  }
  const abstract = disclosure('abstract', 'Abstract', p.display_abstract || p.abstract, p.keywords);
  const remark = disclosure('remark', 'Editor’s remark', p.remark);
  const acknowledgments = disclosure('acknowledgments', 'Acknowledgments', p.acknowledgments);
  const eggs = p.golden_eggs?.map(egg =>
    a(search.papers.get(egg).file, '', ` class="egg" aria-label="${esc(egg.title)} (PDF)" type="application/pdf" target="_blank" rel="noopener" data-file="${esc(egg.file)}" data-sha="${esc(egg.sha)}"`)
  ).join('');
  const extras = eggs ? `<span class="eggs" data-repo="${esc(new URL(p.github_url).pathname)}">${eggs}</span>` : '';
  const titleTag = isGithub ? 'h3' : 'h4';
  return `<li class="paper">
  <${titleTag}>${pdf(rich(p.display_title || p.title))}</${titleTag}>
  <p class="meta">${meta}${extras}</p>
  <div class="paper-links">${links}${abstract}${remark}${acknowledgments}</div>
</li>`;
}
const policy = 'https://info.arxiv.org/help/moderation/index.html#policy-for-authors-use-of-generative-ai-language-tools';
const githubGroups = [
  // Screenshot of the Library of Congress edition at https://read.gov/aesop/091.html
  {id:'drafts', list:'github-list', name:'Research drafts by Astra&nbsp;<a class="goose" href="assets/goose.png" target="_blank" rel="noopener" aria-label="The Goose &amp; the Golden Egg (image)">🪿</a>',
   // Count only the eggs shown next to each draft. Ties keep their order in the paper list.
   rows:github.filter(p => !p.editor)
     .sort((a,b) => (b.golden_eggs?.length ?? 0) - (a.golden_eggs?.length ?? 0)),
   intro:'These drafts await independent review.'},
  {id:'edited', list:'edited-list', name:'Papers by Astra on GitHub',
   rows:github.filter(p => p.editor), intro:'Astra is the ONLY author of these papers. Each includes a Human Editor’s Remark.'},
];
// Use the first submission timestamp. Revisions keep the original position.
function firstSubmission(p) {
  const date = p.submission_history?.match(/\[v1\]\s*([^(]+?)\s+UTC\b/)?.[1];
  const timestamp = Date.parse(date + ' UTC');
  if (!Number.isFinite(timestamp)) throw new Error('Missing first submission date for ' + p.arxiv_id);
  return timestamp;
}
const dated = arxiv.map(p => ({...p, submitted:firstSubmission(p)}))
  .sort((a,b) => b.submitted - a.submitted || b.arxiv_id.localeCompare(a.arxiv_id));
const arxivGroups = [
  {id:'ai-generated', list:'arxiv-ai-list', name:'Papers generated by AI and edited by me',
   intro:'arXiv lists me as the sole author of these papers. Under <a href="' + policy + '">arXiv’s policy on generative AI</a>, AI tools should not be listed as authors or coauthors.'},
  {id:'without-ai', list:'arxiv-list', name:'Papers I wrote or coauthored without AI'}
].map(g => ({...g, rows:dated.filter(p => p.authorship === g.id)}))
  .sort((a,b) => (b.rows[0]?.submitted ?? 0) - (a.rows[0]?.submitted ?? 0));
if (arxivGroups.reduce((n,g) => n + g.rows.length, 0) !== arxiv.length) {
  throw new Error('Every arXiv paper needs an authorship category.');
}
function group(g) {
  const isArxiv = g.id === 'without-ai' || g.id === 'ai-generated';
  const heading = isArxiv ? 'h3' : 'h2';
  return `<section class="work-group collection-${g.id}" id="${g.id}" aria-labelledby="${g.id}-heading">
  <div class="section-heading"${g.id === 'drafts' ? ' id="github-heading"' : ''}><${heading} id="${g.id}-heading">${g.name}</${heading}><button class="expand-all" type="button" aria-controls="${g.list}" hidden>Expand all abstracts</button></div>
${g.intro ? `  <p class="section-note">${g.intro}</p>\n` : ''}  <ol class="papers" id="${g.list}">${g.rows.map(p => paper(p, !isArxiv)).join('\n')}</ol>
</section>`;
}
const visitSnapshot = JSON.parse(fs.readFileSync(path.join(root, 'data/visit-snapshot.json'), 'utf8'));
const viewCounter = `<span id="visit-count" data-visit-snapshot="${esc(JSON.stringify(visitSnapshot))}" title="Last verified counts, ${esc(visitSnapshot.checkedAt)}">Views (D, W, M, All) ≈ (${visitSnapshot.totals.join(', ')})</span>`;
const name = 'Boming Jia <span class="chinese-name" lang="zh-Hans">贾博名</span>';
const homeUrl = 'https://tritonereid.github.io/';
const search = indexPapers({root, homeUrl, github, arxiv: dated});
const profile = {
  '@context': 'https://schema.org',
  '@type': 'ProfilePage',
  mentions: search.articles,
  url: homeUrl,
  mainEntity: {
    '@type': 'Person',
    name: 'Boming Jia',
    givenName: 'Boming',
    familyName: 'Jia',
    alternateName: '贾博名',
    url: homeUrl,
    image: homeUrl + 'assets/boming-jia.jpg',
    sameAs: 'https://github.com/tritonereid'
  }
};
function page({title, description, teaching = false, content, script = ''}) {
  const base = teaching ? '../' : '';
  const profileHead = `<link rel="canonical" href="${homeUrl}">
<script type="application/ld+json">${JSON.stringify(profile, null, 2).replaceAll('<', '\\u003c')}</script>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${teaching ? '' : profileHead + '\n'}<link rel="icon" href="data:,">
<link rel="stylesheet" href="${base}assets/katex.min.css">
<link rel="stylesheet" href="${base}assets/style.css?v=5">
<script defer src="${base}assets/visits.js?v=7"></script>
${teaching ? '' : '<script defer src="assets/eggs.js"></script>\n'}</head>
<body>
<a class="skip-link" href="#main">Skip to content</a>
<div class="page${teaching ? ' teaching-page' : ''}">
<header class="site-header">
  <h1>${teaching ? a(base, name, ' rel="home"') : name}</h1>
  <nav aria-label="Main navigation">
    <a${teaching ? '' : ' class="featured-nav"'} href="${base}#github-papers">Papers</a>
    ${teaching ? '<span class="featured-nav" aria-current="page">Teaching</span>' : '<a href="teaching/">Teaching</a>'}
    <a href="${base}assets/Boming_Jia_CV.pdf?v=2">CV</a>
  </nav>
</header>
<main id="main">
${content}
</main>
<footer><span>Good Luck！<a class="doge" href="${base}assets/cc0.jpg" target="_blank" rel="noopener" aria-label="Doge — open image"><img src="${base}assets/doge.svg" alt="Doge" width="22" height="22"></a></span>${viewCounter}</footer>
</div>
${script ? script + '\n' : ''}</body>
</html>`;
}

const html = page({
  title: 'Boming Jia’s Webpage',
  description: 'The academic homepage of Boming Jia (贾博名), a postdoctoral researcher at Tsinghua University. Research papers in geometric representation theory and symplectic geometry.',
  content: `<div class="intro" id="about">
  <div class="intro-text">
    <p class="biography">I am a postdoctoral researcher at Tsinghua University. I received my Ph.D. in Mathematics from the University of Chicago in 2022, under the supervision of <a href="https://mathematics.uchicago.edu/people/profile/victor-ginzburg/">Victor Ginzburg</a>.</p>
    <div class="contact-links"><a href="mailto:jiabm@tsinghua.edu.cn">jiabm@tsinghua.edu.cn</a><a href="https://github.com/tritonereid">GitHub</a></div>
  </div>
  <div class="portrait-frame"><img class="portrait" src="assets/boming-jia.jpg" width="164" height="164" alt="Portrait of Boming Jia"></div>
</div>
<section id="research" class="research" aria-labelledby="research-heading">
  <h2 id="research-heading">Research interests</h2>
  <p>My research interests lie in geometric representation theory, especially the interactions of representation theory with complex algebraic (symplectic) geometry. More specifically I study symplectic singularities, complex coadjoint orbits, quiver varieties, flag varieties, and (affine) Springer fibers.</p>
</section>
<div id="github-papers">
${githubGroups.map(group).join('\n')}
</div>
<section id="papers" aria-labelledby="papers-heading">
  <h2 id="papers-heading">Papers on arXiv</h2>
${arxivGroups.map(group).join('\n')}
</section>`,
  script: `<script>
document.querySelectorAll('.egg').forEach(egg => {
  egg.style.setProperty('--egg-angle', (Math.random() * 60 - 30).toFixed(2) + 'deg');
});
document.querySelectorAll('.expand-all').forEach(button => {
  button.hidden = false;
  const entries = [...document.getElementById(button.getAttribute('aria-controls')).querySelectorAll('.abstract-toggle')];
  const sync = () => { button.textContent = entries.every(d => d.open) ? 'Collapse all abstracts' : 'Expand all abstracts'; };
  button.addEventListener('click', () => { const open = !entries.every(d => d.open); entries.forEach(d => {d.open = open;}); sync(); });
  entries.forEach(d => d.addEventListener('toggle', sync));
});
</script>`
});
fs.writeFileSync(path.join(root, 'index.html'), html);
console.log(`Built index.html: ${arxiv.length} arXiv papers + ${github.length} GitHub papers.`);

const teaching = page({
  title: 'Boming Jia | Teaching',
  description: 'Teaching and lecture notes by Boming Jia.',
  teaching: true,
  content: ''
});
fs.mkdirSync(path.join(root, 'teaching'), {recursive:true});
fs.writeFileSync(path.join(root, 'teaching/index.html'), teaching);
console.log('Built teaching/index.html.');

if(process.argv.includes('--standalone')) {
  let css = fs.readFileSync(path.join(root,'assets/katex.min.css'),'utf8');
  css = css.replace(/url\((fonts\/[^)]+)\)/g, (_,p) => {
    const mime = p.endsWith('.woff2') ? 'font/woff2' : p.endsWith('.woff') ? 'font/woff' : 'font/ttf';
    return `url(data:${mime};base64,${fs.readFileSync(path.join(root,'assets',p)).toString('base64')})`;
  });
  css = css.replace(/,url\(data:font\/(?:woff|ttf);base64,[^)]+\) format\("(?:woff|truetype)"\)/g, '');
  let standalone = html.replace('<script defer src="assets/eggs.js"></script>', '')
    .replace('<script defer src="assets/visits.js?v=7"></script>', '')
    .replace(viewCounter, '')
    .replace('src="assets/doge.svg"', `src="data:image/svg+xml;base64,${fs.readFileSync(path.join(root,'assets/doge.svg')).toString('base64')}"`)
    .replace('href="teaching/"', 'href="https://tritonereid.github.io/teaching/"')
    .replace('<link rel="stylesheet" href="assets/katex.min.css">', `<style>${css}</style>`)
    .replace('<link rel="stylesheet" href="assets/style.css?v=5">', `<style>${fs.readFileSync(path.join(root,'assets/style.css'),'utf8')}</style>`)
    .replace('src="assets/boming-jia.jpg"', `src="data:image/jpeg;base64,${fs.readFileSync(path.join(root,'assets/boming-jia.jpg')).toString('base64')}"`);
  const embeddedPdfs = {};
  // Use the unmodified release files for the portable offline edition.
  const originalPaths = new Map([...search.papers.values()].map(p => [p.file, p.source]));
  // Keep archived PDFs in the offline copy without listing them on the homepage.
  for (const paper of github) {
    for (const alias of paper.latest_pdf_aliases || []) {
      embeddedPdfs[alias] = fs.readFileSync(path.join(root, alias)).toString('base64');
    }
    for (const egg of paper.golden_eggs || []) {
      for (const pdfPath of egg.previous_paths || []) {
        embeddedPdfs[pdfPath] = fs.readFileSync(path.join(root, pdfPath)).toString('base64');
      }
    }
    for (const version of paper.previous_versions || []) {
      const pdfPath = version.site_pdf ?? 'papers/' + path.basename(new URL(version.pdf_url).pathname);
      embeddedPdfs[pdfPath] = fs.readFileSync(path.join(root, pdfPath)).toString('base64');
    }
  }
  standalone = standalone.replace(/href="((?:assets|papers)\/[^"\s?]+\.pdf)(?:\?[^"#\s]*)?(#page=\d+)?"/g, (_, pdfPath, page) => {
    pdfPath = originalPaths.get(pdfPath) ?? pdfPath;
    const file = fs.readFileSync(path.join(root, pdfPath));
    if (file.subarray(0, 5).toString() !== '%PDF-') throw new Error(`Invalid PDF: ${pdfPath}`);
    embeddedPdfs[pdfPath] = file.toString('base64');
    return `href="${esc(pdfPath)}" data-pdf-path="${esc(pdfPath)}" data-page="${page || ''}"`;
  });
  const pdfRuntime = `<script id="embedded-pdfs" type="application/json">${JSON.stringify(embeddedPdfs)}</script>
<script>
(() => {
  const source = document.getElementById('embedded-pdfs');
  const files = JSON.parse(source.textContent);
  const urls = new Map();
  document.querySelectorAll('a[data-pdf-path]').forEach(link => {
    const key = link.dataset.pdfPath;
    if (!urls.has(key)) {
      const binary = atob(files[key]);
      const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
      urls.set(key, URL.createObjectURL(new Blob([bytes], {type: 'application/pdf'})));
    }
    link.href = urls.get(key) + (link.getAttribute('data-page') || '');
    link.target = '_blank';
    link.rel = 'noopener';
  });
  function embedImage(selector, type, data) {
    const bytes = Uint8Array.from(atob(data), char => char.charCodeAt(0));
    document.querySelector(selector).href = URL.createObjectURL(new Blob([bytes], {type}));
  }
  embedImage('.doge', 'image/jpeg', '${fs.readFileSync(path.join(root,'assets/cc0.jpg')).toString('base64')}');
  embedImage('.goose', 'image/png', '${fs.readFileSync(path.join(root,'assets/goose.png')).toString('base64')}');
  source.remove();
})();
</script>`;
  standalone = standalone.replace('</body>', `${pdfRuntime}\n</body>`);
  fs.writeFileSync(path.join(root,'Boming_Jia_preview.html'), standalone);
  console.log(`Built self-contained Boming_Jia_preview.html (including photo, math fonts, and ${Object.keys(embeddedPdfs).length} PDFs).`);
}
