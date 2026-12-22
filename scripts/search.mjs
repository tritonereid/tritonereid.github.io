import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';

const digest = data => createHash('sha256').update(data).digest('hex');
const authorName = name => name.split(', ').reverse().join(' ');

export function indexPapers({root, homeUrl, github, arxiv}) {
  const papers = new Map();
  function add(p, source, slug, version) {
    if (!/^papers\/[\w.-]+\.pdf$/.test(source) || !slug || !/^[a-z0-9-]+$/.test(slug)) {
      throw new Error('Invalid PDF path for ' + p.title);
    }
    const title = p.plain_title || p.title;
    const file = 'papers/' + slug + '.pdf';
    const authors = (p.authors || []).map(authorName);
    const keywords = p.keywords || [];
    if (!title || !keywords.length || new Set(keywords).size !== keywords.length || keywords.some(k => !k.trim())) {
      throw new Error('Invalid keywords for ' + title);
    }
    papers.set(p, {title, file, source, authors, keywords, version});
  }
  for (const p of github) {
    add(p, p.site_pdf ?? 'papers/' + path.basename(new URL(p.latest_pdf_url).pathname),
        p.slug ?? path.basename(new URL(p.github_url).pathname), p.version);
    for (const egg of p.golden_eggs || []) add(egg, egg.path, egg.slug, egg.version);
  }
  for (const p of arxiv) {
    const version = [...p.submission_history.matchAll(/\[v(\d+)\]/g)].at(-1)?.[1];
    add(p, 'papers/arxiv-' + p.arxiv_id + '.pdf', p.slug, version);
  }

  const catalog = [...papers.values()];
  const files = new Set(catalog.map(p => p.file));
  const manifest = path.join(root, 'data/search-pdfs.json');
  const previous = fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest)) : {};
  const originals = JSON.parse(fs.readFileSync(path.join(root, 'data/pdf-verification.json'))).pdfs;
  if (files.size !== catalog.length || originals.some(p => files.has(p.path)) ||
      catalog.some(p => files.has(p.source))) throw new Error('Duplicate or overlapping PDF paths');

  // Regenerate only changed copies. Ordinary builds need no PDF library.
  const generator = path.join(root, 'scripts/pdf-metadata.py');
  const generatorHash = digest(fs.readFileSync(generator));
  const changed = [];
  const next = {};
  for (const p of catalog) {
    const src = fs.readFileSync(path.join(root, p.source));
    const dest = path.join(root, p.file);
    const input = digest(JSON.stringify([generatorHash, p, digest(src)]));
    const prior = previous[p.file];
    if (prior && prior.input === input && fs.existsSync(dest) && digest(fs.readFileSync(dest)) === prior.sha256) {
      next[p.file] = prior;
    } else {
      if (fs.existsSync(dest) && !prior) throw new Error('Unmanaged PDF: ' + p.file);
      changed.push(p);
      next[p.file] = {source: p.source, input};
    }
  }
  if (changed.length) {
    execFileSync('python3', [generator], {input: JSON.stringify(changed)});
    for (const p of changed) next[p.file].sha256 = digest(fs.readFileSync(path.join(root, p.file)));
  }
  fs.writeFileSync(manifest, JSON.stringify(next, null, 2) + '\n');

  const articles = [];
  for (const [p, info] of papers) {
    const url = new URL(info.file, homeUrl).href;
    const {title, keywords, authors, version} = info;
    const article = {
      '@type': 'ScholarlyArticle', '@id': url + '#article', name: title, headline: title,
      url, inLanguage: 'en', keywords, version,
      encoding: {'@type': 'MediaObject', contentUrl: url, encodingFormat: 'application/pdf'}
    };
    if (p.arxiv_id) article.author = authors.map(name => ({'@type': 'Person', name}));
    else if (authors.length) article.creditText = authors.join(' and ');
    if (p.editor) article.editor = {'@type': 'Person', name: p.editor};
    if (p.arxiv_id) {
      article.identifier = 'arXiv:' + p.arxiv_id;
      article.sameAs = p.url;
    } else if (p.latest_release_url) article.sameAs = p.latest_release_url;
    articles.push(article);
  }
  const urls = [homeUrl, ...articles.map(p => p.url)];
  const entries = urls.map(url => '  <url><loc>' + url + '</loc></url>').join('\n');
  fs.writeFileSync(path.join(root, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + entries + '\n</urlset>\n');
  return {papers, articles};
}
