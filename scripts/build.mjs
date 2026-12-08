// Build the static site into dist/.
//
// Safety model (everything in entries/ is written by strangers and merged by a robot):
//   - Markdown is rendered with raw HTML escaped and only https:, entry: and # links.
//   - Images must be files inside the entry's own folder.
//   - Demos run inside <iframe sandbox="allow-scripts" srcdoc="…">: an opaque origin with
//     no access to the site, no forms, no popups, no top-level navigation. The demo code
//     is inlined, so there is no standalone URL where it could run on the site's origin.
//   - Every page carries a Content-Security-Policy <meta> (GitHub Pages can't set headers)
//     that allows only same-origin assets plus the exact SHA-256 hashes of the inline demo
//     scripts, and blocks all network requests (connect-src 'none'). srcdoc frames inherit it.

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Marked } from 'marked';
import YAML from 'yaml';
import { KINDS, LANGS, isSafeHref, placedDemos } from './lib/rules.mjs';
import { ROOT, listSlugs, loadEntry } from './lib/entries.mjs';
import { blame, blameableFiles, commitDiff, entryCommits, hasGit } from './lib/history.mjs';
import { loadPaths } from './lib/paths.mjs';
import { collectDossier } from './lib/contributors.mjs';
import { mathExtensions, renderTexSafe } from './lib/math.mjs';
import { findDiagrams, renderDiagrams } from './lib/diagrams.mjs';

const DIST = join(ROOT, 'dist');
const SITE = join(ROOT, 'site');
const BASE = (process.env.BASE_PATH || '/').replace(/\/?$/, '/');
const REPO = process.env.GITHUB_REPOSITORY || 'yolo-hipster/Encyclopedia-Automatica';
const REPO_URL = `https://github.com/${REPO}`;
const SITE_URL = `https://${REPO.split('/')[0].toLowerCase()}.github.io/${REPO.split('/')[1]}/`;
const NAME = 'Encyclopedia Automatica';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const sha256 = (s) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;
const idify = (s) =>
  String(s)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .slice(0, 60);
const titleCase = (slug) => slug.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
const write = (rel, content) => {
  const p = join(DIST, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, content);
};

// ---------------------------------------------------------------------------
// Load entries
// ---------------------------------------------------------------------------

const entries = new Map();
const problems = [];
for (const slug of listSlugs()) {
  const { entry, errors } = loadEntry(slug);
  if (errors.length || !entry) {
    // Should never happen on main (CI blocks it), but never let one bad entry break the site.
    problems.push(...errors);
    continue;
  }
  entries.set(slug, entry);
}
if (problems.length) console.warn(`Skipped invalid entries:\n${problems.join('\n')}`);

const wanted = (YAML.parse(readFileSync(join(ROOT, 'wanted.yml'), 'utf8')) || []).map((w) =>
  typeof w === 'string' ? { term: w, slug: idify(w) } : { term: w.term, slug: w.slug || idify(w.term) },
);
const wantedBySlug = new Map(wanted.map((w) => [w.slug, w]));

// Learning paths, and for each entry the paths it is a step of.
const { paths: PATHS, errors: pathErrors } = loadPaths();
if (pathErrors.length) console.warn(`Skipped invalid learning paths:\n${pathErrors.join('\n')}`);
const pathsOf = new Map(); // entry slug -> [{ path, index }]
for (const path of PATHS) path.steps.forEach((st, index) => pathsOf.set(st.entry, [...(pathsOf.get(st.entry) || []), { path, index }]));
const displayName = (slug) => entries.get(slug)?.meta.title || wantedBySlug.get(slug)?.term || titleCase(slug);

// ---------------------------------------------------------------------------
// Git history: who added what, and when
// ---------------------------------------------------------------------------

function gitHistory() {
  const perEntry = new Map(); // slug -> { added, author, contributors:Set }
  const perDay = new Map(); // date -> count of commits touching entries/
  const people = new Map(); // name -> { entries, demos, translations, images }
  let out = '';
  try {
    out = execFileSync('git', ['log', '--reverse', '--format=@@%an\t%ad', '--date=short', '--name-status', '--diff-filter=A', '--', 'entries/'], {
      cwd: ROOT,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch {
    return { perEntry, perDay, people };
  }
  let author = null;
  let date = null;
  for (const line of out.split('\n')) {
    if (line.startsWith('@@')) {
      [author, date] = line.slice(2).split('\t');
      perDay.set(date, (perDay.get(date) || 0) + 1);
      continue;
    }
    const m = /^A\tentries\/([^/]+)\/(.+)$/.exec(line);
    if (!m || m[1].startsWith('_')) continue;
    const [, slug, file] = m;
    if (!perEntry.has(slug)) perEntry.set(slug, { added: date, author, contributors: new Set() });
    const e = perEntry.get(slug);
    e.contributors.add(author);
    if (file === 'index.md') Object.assign(e, { added: date, author });
    const p = people.get(author) || { entries: 0, demos: 0, translations: 0, images: 0 };
    if (file === 'index.md') p.entries++;
    else if (file === 'demo.js') p.demos++;
    else if (/^index\.\w+\.md$/.test(file)) p.translations++;
    else if (/\.(png|jpe?g|webp)$/.test(file)) p.images++;
    people.set(author, p);
  }
  return { perEntry, perDay, people };
}
const history = gitHistory();

// Date of the latest commit touching each entry, for sitemaps and structured data.
function gitLastModified() {
  const last = new Map();
  try {
    const out = execFileSync('git', ['log', '--format=@@%cs', '--name-only', '--', 'entries/', 'paths/'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    let date = null;
    for (const line of out.split('\n')) {
      if (line.startsWith('@@')) date = line.slice(2);
      else {
        const m = /^(entries|paths)\/([^/.]+)/.exec(line);
        if (m && !last.has(`${m[1]}/${m[2]}`)) last.set(`${m[1]}/${m[2]}`, date);
      }
    }
  } catch {}
  return last;
}
const lastModified = gitLastModified();

// ---------------------------------------------------------------------------
// Pull request statistics (only when a token is available, i.e. in the deploy job)
// ---------------------------------------------------------------------------

async function prStats() {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return null;
  const count = async (q) => {
    const res = await fetch(`https://api.github.com/search/issues?per_page=1&q=${encodeURIComponent(`repo:${REPO} is:pr ${q}`)}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    });
    if (!res.ok) throw new Error(`search ${res.status}`);
    return (await res.json()).total_count;
  };
  try {
    const outcomes = {
      opened: await count(''),
      merged: await count('is:merged'),
      rejected: await count('is:closed is:unmerged'),
      open: await count('is:open'),
      review: await count('is:open label:needs-review'),
    };
    const signatures = {};
    for (const tool of ['Claude', 'Codex', 'Copilot', 'Cursor', 'Devin', 'Gemini', 'OpenClaw', 'Generated with']) {
      signatures[tool] = await count(`"${tool}" in:body`);
    }
    return { outcomes, signatures };
  } catch (e) {
    console.warn(`PR stats unavailable: ${e.message}`);
    return null;
  }
}

// Open RFC issues for the main page's "Under discussion" box (deploy job only).
async function openRFCs() {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return null;
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/issues?labels=rfc&state=open&per_page=50`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    });
    if (!res.ok) throw new Error(`issues ${res.status}`);
    return (await res.json())
      .filter((i) => !i.pull_request)
      .map((i) => ({ number: i.number, title: String(i.title), comments: i.comments | 0 }))
      .sort((a, b) => b.comments - a.comments || b.number - a.number);
  } catch (e) {
    console.warn(`RFC list unavailable: ${e.message}`);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Markdown
// ---------------------------------------------------------------------------

// Diagrams are rendered once, up front, in a headless browser (see lib/diagrams.mjs).
const ABOUT_MD = readFileSync(join(SITE, 'about.md'), 'utf8');
const DIAGRAMS = await renderDiagrams([
  ...[...entries.values()].flatMap((e) => [e.body, ...Object.values(e.translations)].flatMap(findDiagrams)),
  ...findDiagrams(ABOUT_MD),
]);
const diagramProblems = []; // "where: error", reported at the end of the build

const redLinks = new Map(); // slug -> Set of entries linking to it
const bodyLinks = new Map(); // slug -> Set of slugs its English text links to (for the graph)

function renderMarkdown(md, { slug, trackLinks = false, demos = null, where = slug || 'page' } = {}) {
  const marked = new Marked({ gfm: true, breaks: false });
  const state = { math: false };
  marked.use({ extensions: mathExtensions(esc, state) });
  marked.use({
    renderer: {
      code({ text, lang }) {
        const kind = lang?.trim();
        // ```demo\n<name>\n``` places one of the entry's demos here.
        if (kind === 'demo') return demos?.get(text.trim()) || '';
        // ```math is a displayed formula.
        if (kind === 'math') return `<div class="math-display">${renderTexSafe(text.trim(), true, esc)}</div>\n`;
        // ```mermaid is a diagram, already rendered to SVG.
        if (kind === 'mermaid') {
          const r = DIAGRAMS.get(text.trim()) || { error: 'not rendered' };
          if (r.svg) return `<figure class="diagram">${r.svg}</figure>\n`;
          diagramProblems.push(`${where}: ${r.error}`);
          return `<figure class="diagram diagram-error"><figcaption>This diagram couldn't be drawn: ${esc(r.error)}</figcaption><pre><code>${esc(text)}</code></pre></figure>\n`;
        }
        return false;
      },
      html({ text }) {
        return esc(text);
      },
      heading({ tokens, depth }) {
        const inner = this.parser.parseInline(tokens);
        const level = Math.min(Math.max(depth, 2), 4);
        return `<h${level} id="${esc(idify(inner.replace(/<[^>]+>/g, '')))}">${inner}</h${level}>\n`;
      },
      link({ href, title, tokens }) {
        const text = this.parser.parseInline(tokens);
        if (!isSafeHref(href)) return text;
        const t = title ? ` title="${esc(title)}"` : '';
        if (href.startsWith('entry:')) {
          const target = href.slice(6);
          if (slug && trackLinks && target !== slug) {
            if (!bodyLinks.has(slug)) bodyLinks.set(slug, new Set());
            bodyLinks.get(slug).add(target);
          }
          if (entries.has(target)) return `<a href="${BASE}entries/${target}/"${t}>${text}</a>`;
          if (slug) {
            if (!redLinks.has(target)) redLinks.set(target, new Set());
            redLinks.get(target).add(slug);
          }
          return `<a class="missing" href="${BASE}wanted/#${target}" title="This entry doesn't exist yet. Write it!">${text}</a>`;
        }
        if (href.startsWith('#')) return `<a href="${esc(href)}"${t}>${text}</a>`;
        return `<a href="${esc(href)}"${t} rel="nofollow ugc noopener noreferrer">${text}</a>`;
      },
      image({ href, title, text }) {
        if (!slug || !/^[a-z0-9-]+\.(png|jpe?g|webp)$/.test(href)) return esc(text);
        const cap = title ? `<figcaption>${esc(title)}</figcaption>` : '';
        return `<figure><img src="${BASE}entries/${slug}/${href}" alt="${esc(text)}" loading="lazy">${cap}</figure>`;
      },
    },
  });
  return marked.parse(md);
}

// ---------------------------------------------------------------------------
// Demos
// ---------------------------------------------------------------------------

const DEMO_HOOK =
  "addEventListener('error',function(e){console.error('demo error: '+(e.message||e))});" +
  "addEventListener('unhandledrejection',function(e){console.error('demo rejection: '+e.reason)});" +
  // Tell the parent page how tall the demo is, so the frame can fit it. The parent only
  // accepts a number from its own iframes.
  "addEventListener('load',function(){var r=function(){parent.postMessage({automaticaHeight:document.documentElement.scrollHeight},'*')};" +
  "r();new ResizeObserver(r).observe(document.documentElement)});";
const DEMO_CSS = readFileSync(join(SITE, 'demo.css'), 'utf8');

// One demo, in its own sandboxed frame. `d` is one of entry.demos (defaults to the first).
function demoFrame(entry, d = entry.demos[0]) {
  const srcdoc =
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">` +
    `<style>${DEMO_CSS}</style></head><body><canvas id="demo" width="720" height="400"></canvas><div id="controls"></div>` +
    `<script>${DEMO_HOOK}</script><script>${d.code}</script></body></html>`;
  const title = d.title || (d.name === 'main' ? `${entry.meta.title}: interactive demo` : titleCase(d.name));
  return {
    hashes: [sha256(DEMO_HOOK), sha256(d.code)],
    html:
      `<figure class="demo" id="demo-${esc(d.name)}">` +
      `<iframe class="demo-frame" title="${esc(title)}" sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc="${esc(srcdoc)}"></iframe>` +
      `<figcaption><strong>${esc(title)}</strong>${d.description ? ` — ${esc(d.description)}` : ''}</figcaption>` +
      `</figure>`,
  };
}
const demoBadge = (e) =>
  e.demos?.length ? ` <span class="badge" title="Has ${e.demos.length > 1 ? `${e.demos.length} interactive demos` : 'an interactive demo'}">▶ ${e.demos.length > 1 ? `${e.demos.length} demos` : 'demo'}</span>` : '';

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

function csp(hashes = []) {
  return [
    "default-src 'none'",
    `script-src 'self' ${hashes.join(' ')}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'none'",
    "frame-src 'self'",
    "form-action 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "media-src 'none'",
    "worker-src 'none'",
    "manifest-src 'none'",
  ].join('; ');
}

// ---------------------------------------------------------------------------
// Search engines and link previews
// ---------------------------------------------------------------------------

const DEFAULT_DESCRIPTION =
  'An encyclopedia on autopilot, mostly. Clear explanations of anything, with demos you can play with.';
const OG_IMAGE = `${SITE_URL}assets/og.png`;
const LICENSE_URL = 'https://creativecommons.org/licenses/by-sa/4.0/';
const LOCALES = { en: 'en_US', fr: 'fr_FR', es: 'es_ES', de: 'de_DE', pt: 'pt_PT', it: 'it_IT', ja: 'ja_JP' };
const sitemap = []; // { path, lastmod } for every indexable page
// Trim long descriptions at a word boundary (search engines show about 155 characters and cut the rest themselves).
const clip = (s, n = 200) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length <= n ? t : `${t.slice(0, n - 1).replace(/\s+\S*$/, '')}…`;
};
// JSON-LD is a data block, not a script: the CSP doesn't need to allow it. "<" is escaped
// so text in an entry can't close the element.
const jsonld = (data) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
const breadcrumbs = (items) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${SITE_URL}${path}` })),
});

/**
 * @param path       the page's path under the site root ('' for the main page, 'entries/softmax/'), for its canonical URL
 * @param noindex    keep it out of search results (machine-made views such as diffs), but follow its links
 * @param fullTitle  the whole <title>, instead of "<title> — Encyclopedia Automatica"
 * @param type       Open Graph type: 'website' or 'article'
 * @param data       JSON-LD objects
 * @param alternates { lang: path } for translations of this page
 * @param lastmod    date for the sitemap
 */
function page({ title, description, body, hashes = [], lang = 'en', active = '', scripts = [], path = null, noindex = false, fullTitle = null, type = 'website', data = [], alternates = null, lastmod = null, published = null }) {
  const pageTitle = fullTitle || (title ? `${title} — ${NAME}` : NAME);
  const desc = clip(description || DEFAULT_DESCRIPTION);
  const url = path === null ? null : `${SITE_URL}${path}`;
  if (url && !noindex) sitemap.push({ path, lastmod });
  const head = [
    `<meta name="description" content="${esc(desc)}">`,
    noindex ? '<meta name="robots" content="noindex, follow">' : '',
    url ? `<link rel="canonical" href="${esc(url)}">` : '',
    ...(alternates
      ? [
          ...Object.entries(alternates).map(([l, p]) => `<link rel="alternate" hreflang="${esc(l)}" href="${esc(SITE_URL + p)}">`),
          `<link rel="alternate" hreflang="x-default" href="${esc(SITE_URL + alternates.en)}">`,
        ]
      : []),
    `<link rel="alternate" type="application/atom+xml" title="New entries in ${NAME}" href="${BASE}feed.xml">`,
    `<meta property="og:site_name" content="${NAME}">`,
    `<meta property="og:type" content="${type}">`,
    `<meta property="og:title" content="${esc(title || pageTitle)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    url ? `<meta property="og:url" content="${esc(url)}">` : '',
    `<meta property="og:image" content="${OG_IMAGE}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="${NAME}: an encyclopedia on autopilot. Mostly.">`,
    `<meta property="og:locale" content="${LOCALES[lang] || 'en_US'}">`,
    type === 'article' && published ? `<meta property="article:published_time" content="${esc(published)}">` : '',
    type === 'article' && lastmod ? `<meta property="article:modified_time" content="${esc(lastmod)}">` : '',
    '<meta name="twitter:card" content="summary_large_image">',
    '<meta name="theme-color" content="#f7f3ea" media="(prefers-color-scheme: light)">',
    '<meta name="theme-color" content="#17150f" media="(prefers-color-scheme: dark)">',
    ...data.map(jsonld),
  ]
    .filter(Boolean)
    .join('\n');
  const nav = [
    ['', 'Main page'],
    ['all/', 'All entries'],
    ['paths/', 'Paths'],
    ['graph/', 'Graph'],
    ['wanted/', 'Wanted'],
    ['stats/', 'Stats'],
    ['about/', 'About'],
  ]
    .map(([href, label]) => `<a href="${BASE}${href}"${active === label ? ' aria-current="page"' : ''}>${label}</a>`)
    .join('');
  return `<!doctype html>
<html lang="${esc(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${esc(csp(hashes))}">
<meta name="referrer" content="no-referrer">
<title>${esc(pageTitle)}</title>
${head}
<link rel="stylesheet" href="${BASE}assets/style.css">${body.includes('class="katex') ? `\n<link rel="stylesheet" href="${BASE}assets/katex/katex.min.css">` : ''}
<link rel="icon" href="${BASE}assets/favicon.svg" type="image/svg+xml">
<script src="${BASE}assets/site.js" defer></script>
${scripts.map((f) => `<script src="${BASE}assets/${f}" defer></script>`).join('\n')}
</head>
<body>
<header class="masthead">
  <a class="brand" href="${BASE}"><span class="glyph" aria-hidden="true">⁂</span> ${NAME}</a>
  <nav>${nav}<a href="${REPO_URL}">GitHub</a></nav>
</header>
<p class="banner" role="note"><strong>Half encyclopedia, half experiment.</strong> Entries change every day and aren't checked by experts. Spot something wrong? Select it and tell us. <a href="${BASE}about/">How this works</a></p>
<main>
${body}
</main>
<footer class="colophon">
  <p>${NAME} · content <a href="${REPO_URL}/blob/main/LICENSE-CONTENT.md">CC BY-SA 4.0</a> · code <a href="${REPO_URL}/blob/main/LICENSE">MIT</a> · <a href="${REPO_URL}/blob/main/CONTRIBUTING.md">Every page is a pull request away</a></p>
</footer>
</body>
</html>
`;
}

// ---------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------

// The infobox beside an entry: its kind, then whichever of that kind's fields it fills in.
const PROBLEM_HEADINGS = { open: 'Open problem', proved: 'Theorem', disproved: 'Disproved conjecture', 'partly solved': 'Problem', independent: 'Independent statement' };
const kindLabel = (meta) => (meta.kind === 'problem' && PROBLEM_HEADINGS[meta.infobox?.status]) || KINDS[meta.kind]?.label || '';
function infobox(entry) {
  const { meta } = entry;
  const kind = KINDS[meta.kind];
  if (!kind) return '';
  const box = meta.infobox || {};
  const rows = Object.entries(kind.fields)
    .filter(([k]) => box[k] !== undefined && box[k] !== '')
    .map(([k, label]) => {
      const v = String(box[k]);
      const value = k === 'status' ? `<span class="status status-${esc(v.replace(/\s+/g, '-'))}">${esc(v[0].toUpperCase() + v.slice(1))}</span>` : esc(v);
      return `<tr><th scope="row">${esc(label)}</th><td>${value}</td></tr>`;
    })
    .join('');
  return `<aside class="infobox kind-${esc(meta.kind)}" aria-label="${esc(meta.title)}: key facts">
    <p class="infobox-kind"><a href="${REPO_URL}/tree/main/entries/_templates/${esc(meta.kind)}" title="${esc(kind.description)}">${esc(kindLabel(meta))}</a></p>
    <p class="infobox-title">${esc(meta.title)}</p>
    ${rows ? `<table>${rows}</table>` : ''}
  </aside>`;
}

function entryPage(entry, lang = null) {
  const { slug, meta } = entry;
  const md = lang ? entry.translations[lang] : entry.body;
  const hist = history.perEntry.get(slug);
  // Each demo goes where the text places it; the first one otherwise goes at the top,
  // and any other unplaced ones in "More demos" after the text.
  const frames = entry.demos.map((d) => ({ d, ...demoFrame(entry, d) }));
  const placed = new Set(placedDemos(md));
  const topDemo = frames[0] && !placed.has(frames[0].d.name) ? frames[0].html : '';
  const unplaced = frames.slice(1).filter((f) => !placed.has(f.d.name));
  const moreDemos = unplaced.length ? `<section class="more-demos"><h2>More demos</h2>${unplaced.map((f) => f.html).join('')}</section>` : '';
  const demoHashes = [...new Set(frames.flatMap((f) => f.hashes))];

  const langLinks = Object.keys(entry.translations).length
    ? `<p class="langs">${[
        lang ? `<a href="${BASE}entries/${slug}/" hreflang="en">English</a>` : '<strong>English</strong>',
        ...Object.keys(entry.translations)
          .sort()
          .map((l) => (l === lang ? `<strong>${esc(LANGS[l])}</strong>` : `<a href="${BASE}entries/${slug}/${l}/" hreflang="${l}">${esc(LANGS[l])}</a>`)),
      ].join(' · ')}</p>`
    : '';

  const noDemo = `<aside class="demo demo-missing"><p><strong>No interactive demo yet.</strong> This entry is waiting for one: add <code>entries/${slug}/demo.js</code> in a pull request. <a href="${REPO_URL}/blob/main/CONTRIBUTING.md#demos">How demos work</a></p></aside>`;

  const sources = meta.sources?.length
    ? `<section class="sources"><h2>Sources</h2><ol>${meta.sources
        .map((s) => `<li><a href="${esc(s.url)}" rel="nofollow ugc noopener noreferrer">${esc(s.title)}</a></li>`)
        .join('')}</ol><p class="hint">Sources were supplied by the author and have not been checked.</p></section>`
    : '';

  const related = meta.related?.length
    ? `<section class="related"><h2>See also</h2><ul>${meta.related
        .map((r) =>
          entries.has(r)
            ? `<li><a href="${BASE}entries/${r}/">${esc(displayName(r))}</a></li>`
            : `<li><a class="missing" href="${BASE}wanted/#${r}">${esc(displayName(r))}</a></li>`,
        )
        .join('')}</ul></section>`
    : '';

  const tags = meta.tags?.length ? `<p class="tags">${meta.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join(' ')}</p>` : '';

  const prov = hist
    ? `Added by <strong>${esc(hist.author)}</strong> on ${esc(hist.added)}${hist.contributors.size > 1 ? ` · ${hist.contributors.size} contributors` : ''} · `
    : '';

  const body = `
<article class="entry" data-slug="${esc(slug)}" data-title="${esc(meta.title)}" data-repo="${esc(REPO_URL)}" data-lang="${esc(lang || 'en')}">
  ${entryTabs(slug, 'article')}
  <p class="kicker"><a href="${BASE}all/">All entries</a> › ${esc(meta.title[0].toUpperCase())}</p>
  <h1>${esc(meta.title)}</h1>
  <p class="lede">${esc(meta.summary)}</p>
  ${langLinks}
  ${frames.length ? topDemo : noDemo}
  ${pathPills(slug)}
  ${infobox(entry)}
  <div class="prose">${renderMarkdown(md, { slug, trackLinks: !lang, demos: new Map(frames.map((f) => [f.d.name, f.html])), where: `entries/${slug}/index${lang ? `.${lang}` : ''}.md` })}</div>
  ${moreDemos}
  ${pathNav(slug)}
  ${sources}
  ${related}
  ${tags}
  <p class="hint select-hint">Spotted something? Select any text to ask for an article on it, request a citation, or report an error.</p>
  <p class="provenance">${prov}<a href="${BASE}entries/${slug}/history/">History</a> · <a href="${BASE}entries/${slug}/blame/index.md/">Who wrote what</a> · <a href="${BASE}graph/#${slug}">See in the graph</a> · <a href="${REPO_URL}/tree/main/entries/${slug}">Source</a></p>
</article>`;

  const path = `entries/${slug}/${lang ? `${lang}/` : ''}`;
  const modified = lastModified.get(`entries/${slug}`) || null;
  const langs = Object.keys(entry.translations);
  const article = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: meta.title,
    description: meta.summary,
    url: `${SITE_URL}${path}`,
    mainEntityOfPage: `${SITE_URL}${path}`,
    inLanguage: lang || 'en',
    image: OG_IMAGE,
    ...(hist?.added ? { datePublished: hist.added } : {}),
    ...(modified ? { dateModified: modified } : {}),
    author: { '@type': 'Organization', name: `${NAME} contributors`, url: `${REPO_URL}/graphs/contributors` },
    publisher: { '@type': 'Organization', name: NAME, url: SITE_URL, logo: { '@type': 'ImageObject', url: `${SITE_URL}assets/og.png` } },
    license: LICENSE_URL,
    isAccessibleForFree: true,
    ...(meta.tags?.length ? { keywords: meta.tags.join(', ') } : {}),
    ...(meta.kind ? { genre: kindLabel(meta) } : {}),
    ...(meta.kind === 'person' ? { about: { '@type': 'Person', name: meta.title, ...(meta.infobox?.known_for ? { description: `Known for ${meta.infobox.known_for}` } : {}) } } : {}),
    ...(meta.sources?.length ? { citation: meta.sources.map((src) => ({ '@type': 'CreativeWork', name: src.title, url: src.url })) } : {}),
    ...(lang ? { translationOfWork: { '@type': 'Article', url: `${SITE_URL}entries/${slug}/` } } : {}),
  };
  return page({
    title: meta.title,
    description: lang ? `${LANGS[lang]} · ${meta.summary}` : meta.summary,
    body,
    hashes: demoHashes,
    lang: lang || 'en',
    path,
    type: 'article',
    published: hist?.added || null,
    lastmod: modified,
    alternates: langs.length ? Object.fromEntries([['en', `entries/${slug}/`], ...langs.map((l) => [l, `entries/${slug}/${l}/`])]) : null,
    data: [article, breadcrumbs([[NAME, ''], ['All entries', 'all/'], [meta.title, path]])],
  });
}


// ---------------------------------------------------------------------------
// History, diff and blame pages (built from git; skipped when there is no history)
// ---------------------------------------------------------------------------

const GIT = hasGit(ROOT);
const fmtDate = (iso) => new Date(iso).toISOString().slice(0, 10);
const fmtTime = (iso) => new Date(iso).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
const who = (c) =>
  c.login
    ? `<a href="https://github.com/${esc(c.login)}" rel="nofollow ugc noopener noreferrer">${esc(c.author)}</a>`
    : esc(c.author || 'unknown');
const prLink = (c) => (c.pr ? ` <a href="${REPO_URL}/pull/${c.pr}">#${c.pr}</a>` : '');
const subjectText = (c) => esc(String(c.subject || c.summary || '').replace(/\s*\(#\d+\)\s*$/, ''));

function entryTabs(slug, active) {
  if (!GIT) return '';
  const tab = (key, href, label) =>
    key === active ? `<strong aria-current="page">${label}</strong>` : `<a href="${BASE}entries/${slug}/${href}">${label}</a>`;
  return `<nav class="entry-tabs" aria-label="Entry views">${tab('article', '', 'Article')}${tab('history', 'history/', 'History')}${tab('blame', 'blame/index.md/', 'Blame')}</nav>`;
}

function historyPage(entry, commits) {
  const { slug, meta } = entry;
  const rows = commits
    .map((c, i) => {
      const prev = commits[i + 1];
      const files = c.files.map((f) => esc(f.path.replace(`entries/${slug}/`, ''))).join(', ');
      return `<tr>
  <td class="rev-links"><a href="${BASE}entries/${slug}/diff/${c.short}/">diff</a> · <a href="${REPO_URL}/tree/${c.sha}/entries/${slug}" rel="nofollow">source</a></td>
  <td class="rev-date"><time datetime="${esc(c.date)}">${esc(fmtTime(c.date))}</time></td>
  <td class="rev-author">${who(c)}</td>
  <td class="rev-size"><span class="plus">+${c.added}</span> <span class="minus">−${c.deleted}</span></td>
  <td class="rev-summary">${subjectText(c)}${prLink(c)}<br><span class="hint">${files}${i === commits.length - 1 ? ' · created the entry' : ''}</span></td>
</tr>`;
    })
    .join('\n');
  const authors = new Set(commits.map((c) => c.login || c.author));
  const body = `
<article class="entry">
  ${entryTabs(slug, 'history')}
  <p class="kicker"><a href="${BASE}entries/${slug}/">${esc(meta.title)}</a> › History</p>
  <h1>Revision history</h1>
  <p class="lede">Every change to <code>entries/${slug}/</code>, newest first: ${commits.length} revision${commits.length === 1 ? '' : 's'} by ${authors.size} author${authors.size === 1 ? '' : 's'}. Each revision is a git commit; most are pull requests merged by the robot.</p>
  <div class="table-scroll"><table class="history">
    <thead><tr><th>Compare</th><th>Date</th><th>Author</th><th>Lines</th><th>Change</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>
  <p class="hint">“diff” shows what that revision changed; “source” opens the files as they were right after it, on GitHub. Author names come from git and are not verified.</p>
</article>`;
  return page({ title: `History of ${meta.title}`, description: `Revision history of the ${meta.title} entry: every commit, who made it and what changed.`, body, path: `entries/${entry.slug}/history/`, noindex: true });
}

function diffPage(entry, commit, index, commits) {
  const { slug, meta } = entry;
  const { files, truncated } = commitDiff(commit.sha, slug, ROOT);
  const newer = commits[index - 1], older = commits[index + 1];
  const nav = `<p class="rev-nav">${older ? `<a href="${BASE}entries/${slug}/diff/${older.short}/">← Older revision</a>` : '<span class="hint">First revision</span>'} · <a href="${BASE}entries/${slug}/history/">All revisions</a> · ${newer ? `<a href="${BASE}entries/${slug}/diff/${newer.short}/">Newer revision →</a>` : '<span class="hint">Latest revision</span>'}</p>`;
  const fileBlocks = files
    .map((f) => {
      const name = esc(f.path.replace(`entries/${slug}/`, ''));
      if (f.binary) return `<section class="diff-file"><h2>${name} <small>${f.status}</small></h2><p class="hint">Binary file (image), not shown.</p></section>`;
      const hunks = f.hunks
        .map(
          (h) =>
            `<tbody class="hunk"><tr class="hunk-header"><td colspan="3">${esc(h.header)}</td></tr>${h.lines
              .map(
                (l) =>
                  `<tr class="${l.kind === '+' ? 'add' : l.kind === '-' ? 'del' : 'ctx'}"><td class="ln">${l.old ?? ''}</td><td class="ln">${l.new ?? ''}</td><td class="code"><span class="mark">${l.kind === ' ' ? '' : l.kind === '-' ? '−' : '+'}</span>${esc(l.text)}</td></tr>`,
              )
              .join('')}</tbody>`,
        )
        .join('');
      return `<section class="diff-file"><h2>${name} <small>${f.status}</small></h2><div class="table-scroll"><table class="diff">${hunks}</table></div></section>`;
    })
    .join('\n');
  const body = `
<article class="entry">
  ${entryTabs(slug, 'history')}
  <p class="kicker"><a href="${BASE}entries/${slug}/">${esc(meta.title)}</a> › <a href="${BASE}entries/${slug}/history/">History</a> › ${esc(commit.short)}</p>
  <h1>Revision ${esc(commit.short)}</h1>
  <p class="lede">${subjectText(commit)}${prLink(commit)}</p>
  <p class="rev-meta">${who(commit)} · <time datetime="${esc(commit.date)}">${esc(fmtTime(commit.date))}</time> · <span class="plus">+${commit.added}</span> <span class="minus">−${commit.deleted}</span> · <a href="${REPO_URL}/commit/${commit.sha}" rel="nofollow">commit on GitHub</a></p>
  ${nav}
  ${fileBlocks || '<p class="hint">No text changes in this entry.</p>'}
  ${truncated ? '<p class="hint">This diff is very long and was cut off. See the full commit on GitHub.</p>' : ''}
  ${nav}
</article>`;
  return page({ title: `${meta.title}: revision ${commit.short}`, description: `Changes made to ${meta.title} in revision ${commit.short}.`, body, noindex: true });
}

function blamePage(entry, file, files, commitsBySha) {
  const { slug, meta } = entry;
  const b = blame(`entries/${slug}/${file}`, ROOT);
  if (!b) return null;
  const times = [...b.commits.values()].map((c) => c.time || 0);
  const oldest = Math.min(...times), newest = Math.max(...times);
  const age = (t) => (newest === oldest ? 0 : Math.round(((newest - t) / (newest - oldest)) * 4)); // 0 = newest .. 4 = oldest
  const fileTabs = files
    .map((f) => (f === file ? `<strong>${esc(f)}</strong>` : `<a href="${BASE}entries/${slug}/blame/${encodeURIComponent(f)}/">${esc(f)}</a>`))
    .join(' · ');
  // Group consecutive lines from the same commit into one block, like `git blame` UIs do.
  const rows = [];
  let i = 0;
  while (i < b.lines.length) {
    let j = i;
    while (j + 1 < b.lines.length && b.lines[j + 1].sha === b.lines[i].sha) j++;
    const c = b.commits.get(b.lines[i].sha) || {};
    const short = c.short || b.lines[i].sha.slice(0, 7);
    const known = commitsBySha.has(b.lines[i].sha);
    const date = c.time ? new Date(c.time * 1000).toISOString().slice(0, 10) : '';
    for (let k = i; k <= j; k++) {
      const l = b.lines[k];
      const gutter =
        k === i
          ? `<td class="who age-${age(c.time || 0)}" rowspan="${j - i + 1}"><a href="${BASE}entries/${slug}/${known ? `diff/${short}/` : 'history/'}" title="${esc(String(c.summary || ''))}">${esc(short)}</a> ${who(c)}<br><span class="hint">${esc(date)}${c.pr ? ` · <a href="${REPO_URL}/pull/${c.pr}">#${c.pr}</a>` : ''}</span></td>`
          : '';
      rows.push(`<tr${k === i ? ' class="block-start"' : ''}>${gutter}<td class="ln">${l.n}</td><td class="code">${esc(l.text) || '&#8203;'}</td></tr>`);
    }
    i = j + 1;
  }
  const authors = new Set([...b.commits.values()].map((c) => c.login || c.author));
  const body = `
<article class="entry wide">
  ${entryTabs(slug, 'blame')}
  <p class="kicker"><a href="${BASE}entries/${slug}/">${esc(meta.title)}</a> › Blame</p>
  <h1>Who wrote what</h1>
  <p class="lede">Each line of <code>entries/${slug}/${esc(file)}</code> with the revision that last changed it: ${b.lines.length} lines from ${b.commits.size} revision${b.commits.size === 1 ? '' : 's'} by ${authors.size} author${authors.size === 1 ? '' : 's'}. Darker means more recent.</p>
  <p class="file-tabs">${fileTabs}</p>
  <div class="table-scroll"><table class="blame"><tbody>${rows.join('\n')}</tbody></table></div>
</article>`;
  return page({ title: `Blame: ${meta.title} (${file})`, description: `Line-by-line authorship of ${file} in the ${meta.title} entry.`, body, noindex: true });
}

function writeHistory(entry) {
  if (!GIT) return;
  const commits = entryCommits(entry.slug, ROOT);
  if (!commits.length) return; // not committed yet (local build)
  write(`entries/${entry.slug}/history/index.html`, historyPage(entry, commits));
  commits.forEach((c, i) => write(`entries/${entry.slug}/diff/${c.short}/index.html`, diffPage(entry, c, i, commits)));
  const bySha = new Map(commits.map((c) => [c.sha, c]));
  const files = blameableFiles(readdirSync(join(ROOT, 'entries', entry.slug)));
  for (const f of files) {
    const html = blamePage(entry, f, files, bySha);
    if (html) write(`entries/${entry.slug}/blame/${f}/index.html`, html);
  }
}


// ---------------------------------------------------------------------------
// Graph of entries
// ---------------------------------------------------------------------------

// Provisional subject areas from free-form tags, until the category RFC (#60) decides.
const AREAS = [
  ['ai', 'AI & machine learning', ['machine-learning', 'deep-learning', 'neural-networks', 'transformers', 'nlp', 'training', 'optimization', 'classification', 'clustering', 'unsupervised-learning', 'generalization', 'language-models', 'reinforcement-learning']],
  ['physics', 'Physics', ['quantum-physics', 'physics', 'waves', 'quantum-computing', 'thermodynamics']],
  ['chemistry', 'Chemistry', ['chemistry', 'kinetics']],
  ['math', 'Mathematics & computation', ['mathematics', 'number-theory', 'set-theory', 'geometry', 'computability', 'turing-machines', 'cellular-automata', 'dynamical-systems', 'probability', 'paradoxes', 'unsolved-problems']],
];
// The first tag that names an area wins, so an entry's own ordering of its tags decides.
function areaOf(tags = []) {
  for (const t of tags) for (const [key, , list] of AREAS) if (list.includes(t)) return key;
  return 'other';
}

function graphPage() {
  const nodes = [];
  const edges = [];
  const seen = new Set();
  const inbound = new Map();
  const addEdge = (from, to, kind) => {
    const key = [from, to].sort().join(' ') + kind;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ s: from, t: to, k: kind });
    inbound.set(to, (inbound.get(to) || 0) + 1);
  };
  for (const e of entries.values()) {
    for (const t of bodyLinks.get(e.slug) || []) addEdge(e.slug, t, 'link');
    for (const t of e.meta.related || []) if (t !== e.slug && !seen.has([e.slug, t].sort().join(' ') + 'link')) addEdge(e.slug, t, 'related');
  }
  const missing = new Set(edges.map((x) => x.t).filter((t) => !entries.has(t)));
  for (const e of entries.values())
    nodes.push({ id: e.slug, title: e.meta.title, summary: e.meta.summary, area: areaOf(e.meta.tags), demo: !!e.demo, in: inbound.get(e.slug) || 0 });
  for (const m of missing) nodes.push({ id: m, title: displayName(m), missing: true, in: inbound.get(m) || 0 });

  // Embedded as a JSON data block: not executed, so the CSP doesn't need to allow it,
  // and the page never needs a network request. "<" is escaped so text can't close the tag.
  const data = JSON.stringify({ base: BASE, nodes, edges, areas: AREAS.map(([k, label]) => [k, label]) }).replace(/</g, '\\u003c');

  const list = [...entries.values()]
    .sort((a, b) => a.meta.title.localeCompare(b.meta.title))
    .map((e) => {
      const out = [...new Set([...(bodyLinks.get(e.slug) || []), ...(e.meta.related || [])])].filter((t) => t !== e.slug);
      return `<li id="list-${e.slug}"><a href="${BASE}entries/${e.slug}/">${esc(e.meta.title)}</a>${out.length ? ` → ${out.map((t) => (entries.has(t) ? `<a href="${BASE}entries/${t}/">${esc(displayName(t))}</a>` : `<a class="missing" href="${BASE}wanted/#${t}">${esc(displayName(t))}</a>`)).join(', ')}` : ''}</li>`;
    })
    .join('');

  const body = `
<section class="graph-page">
  <h1>Graph</h1>
  <p class="lede">Every entry and every link between them: ${entries.size} entries, ${missing.size} wanted, ${edges.length} links. Solid lines are links in the text; dashed lines are “see also”. Bigger circles have more entries pointing at them.</p>
  <div class="graph-controls">
    <label><span class="sr-only">Find an entry</span><input type="search" id="graph-find" placeholder="Find an entry…" autocomplete="off" list="graph-titles"></label>
    <datalist id="graph-titles">${nodes.filter((n) => !n.missing).map((n) => `<option value="${esc(n.title)}">`).join('')}</datalist>
    <label><input type="checkbox" id="graph-missing" checked> Show entries not written yet</label>
    <button type="button" id="graph-reset">Reset view</button>
  </div>
  <div class="graph-wrap">
    <svg id="graph" role="img" aria-label="Network of encyclopedia entries and the links between them. The same information is listed below the graph."></svg>
    <div id="graph-tip" class="graph-tip" hidden></div>
    <ul class="graph-legend" id="graph-legend"></ul>
  </div>
  <p class="hint">Drag to move a node, scroll or pinch to zoom, drag the background to pan, click a node to open it. Colours are provisional subject areas guessed from tags until the <a href="${REPO_URL}/issues/60">category RFC</a> is settled.</p>
  <script type="application/json" id="graph-data">${data}</script>
  <noscript><p>The interactive graph needs JavaScript. The full list of links is below.</p></noscript>
  <details class="graph-list"><summary>All links as a list</summary><ul>${list}</ul></details>
</section>`;
  return page({ title: 'Graph of entries', description: `An interactive map of all ${entries.size} entries in ${NAME} and the links between them, including the topics that are still waiting to be written.`, body, active: 'Graph', scripts: ['graph.js'], path: 'graph/' });
}

// ---------------------------------------------------------------------------
// Main page, in the spirit of Wikipedia's: a featured article, "Did you know…",
// what's new, what's being argued about, and what's missing. The daily picks
// rotate with the date of the build (the site is rebuilt at least every six hours).
// ---------------------------------------------------------------------------

const DAY = Math.floor(Date.now() / 86400000);
const pick = (list, offset = 0) => (list.length ? list[(((DAY + offset) % list.length) + list.length) % list.length] : null);
const entryHref = (slug) => `${BASE}entries/${slug}/`;

// The opening paragraphs of an entry, as HTML (no headings, lists, tables or code).
function intro(entry, min = 320) {
  const blocks = [];
  let len = 0;
  for (const block of entry.body.split(/\n\s*\n/)) {
    const b = block.trim();
    if (!b || /^(#|```|\||[-*+] |\d+\. |>|!\[|\$\$)/.test(b)) {
      if (blocks.length) break;
      continue;
    }
    blocks.push(b);
    len += b.length;
    if (len >= min || blocks.length === 2) break;
  }
  return renderMarkdown(blocks.join('\n\n'));
}

// "… that the first **perceptron** was …" → the bold subject links to its entry.
function hookHtml(entry) {
  const text = String(entry.meta.hook)
    .trim()
    .replace(/^(\.\.\.|…)?\s*that\s+/i, '')
    .replace(/[?.!]+$/, '');
  return `… that ${esc(text).replace(/\*\*([^*\n]+?)\*\*/, (_, s) => `<a href="${entryHref(entry.slug)}"><b>${s}</b></a>`)}?`;
}

function mainPage(rfcs) {
  const all = [...entries.values()].sort((a, b) => a.slug.localeCompare(b.slug));
  const demos = all.filter((e) => e.demo);
  const translations = all.reduce((n, e) => n + Object.keys(e.translations).length, 0);

  // Today's featured article: rotates through entries that cite sources, preferring ones with a demo.
  const sourced = all.filter((e) => e.meta.sources?.length);
  const pool = sourced.filter((e) => e.demo).length >= 3 ? sourced.filter((e) => e.demo) : sourced.length ? sourced : all;
  const featured = pick(pool);
  const previously = [1, 2, 3].map((i) => pick(pool, -i)).filter((e, i, a) => e && e !== featured && a.indexOf(e) === i);

  // Today's demo: a different entry from the featured one.
  // Today's demo: any demo of any entry other than the featured one.
  const allDemos = all.flatMap((e) => e.demos.map((d) => ({ e, d })));
  const todays = pick(allDemos.filter((x) => x.e !== featured), 5);
  const demoEntry = todays?.e;
  const demo = todays ? demoFrame(todays.e, todays.d) : null;

  // Did you know: five hooks, rotating daily, never the featured entry.
  const hooks = all.filter((e) => e.meta.hook && e !== featured);
  const dyk = hooks.length ? Array.from({ length: Math.min(5, hooks.length) }, (_, i) => pick(hooks, i * 1)) : [];

  // Recently added, newest first.
  const recent = all
    .filter((e) => history.perEntry.get(e.slug)?.added)
    .sort((a, b) => history.perEntry.get(b.slug).added.localeCompare(history.perEntry.get(a.slug).added) || a.meta.title.localeCompare(b.meta.title))
    .slice(0, 8);

  // Most wanted: missing entries other entries already link to, most-linked first.
  const mostWanted = [...redLinks.entries()]
    .filter(([s]) => !entries.has(s))
    .sort(([a, x], [b, y]) => y.size - x.size || a.localeCompare(b))
    .slice(0, 10);

  const byArea = new Map([...AREAS.map(([k, label]) => [k, { label, list: [] }]), ['other', { label: 'Everything else', list: [] }]]);
  for (const e of [...all].sort((a, b) => a.meta.title.localeCompare(b.meta.title, 'en', { sensitivity: 'base' }))) byArea.get(areaOf(e.meta.tags)).list.push(e);
  const areas = [...byArea.entries()].filter(([, a]) => a.list.length);

  const langCounts = new Map();
  for (const e of all) for (const l of Object.keys(e.translations)) langCounts.set(l, (langCounts.get(l) || 0) + 1);

  const issues = (q) => `${REPO_URL}/issues?q=${encodeURIComponent(`is:issue is:open ${q}`)}`;
  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

  const welcome = `
<section class="mp-welcome">
  <h1><span class="mp-hello">Welcome to ${NAME},</span> <span class="mp-tagline">an encyclopedia on autopilot. Mostly.</span></h1>
  <p class="mp-count"><a href="${BASE}all/">${plural(all.length, 'entry', 'entries')}</a> · ${plural(allDemos.length, 'interactive demo')} · ${plural(translations, 'translation')} · ${plural(history.people.size, 'contributor')}, and more every day.</p>
  <nav class="mp-portals" aria-label="Subjects">${areas.map(([k, a]) => `<a href="#subject-${k}">${esc(a.label)}</a>`).join('')}</nav>
  <div class="mp-search" role="search">
    <label for="mp-find" class="sr-only">Find an entry</label>
    <input type="search" id="mp-find" list="mp-titles" placeholder="Search ${plural(all.length, 'entry', 'entries')}…" autocomplete="off" data-all="${BASE}all/">
    <datalist id="mp-titles">${all.map((e) => `<option value="${esc(e.meta.title)}" data-href="${entryHref(e.slug)}">`).join('')}</datalist>
    <button type="button" id="mp-go">Go</button>
  </div>
</section>`;

  const featuredBox = featured
    ? `
<section class="mp-box mp-featured" aria-labelledby="mp-featured-h">
  <h2 id="mp-featured-h">Today's featured article</h2>
  <div class="mp-body">
    <h3><a href="${entryHref(featured.slug)}">${esc(featured.meta.title)}</a></h3>
    <p class="mp-summary">${esc(featured.meta.summary)}</p>
    <div class="mp-intro">${intro(featured)}</div>
    <p class="mp-more"><a href="${entryHref(featured.slug)}">Full article…</a>${featured.demo ? ` · <a href="${entryHref(featured.slug)}">Play with its demo</a>` : ''}</p>
    ${previously.length ? `<p class="mp-foot">Recently featured: ${previously.map((e) => `<a href="${entryHref(e.slug)}">${esc(e.meta.title)}</a>`).join(' · ')} · <a href="${BASE}all/">All entries</a></p>` : ''}
  </div>
</section>`
    : '';

  const dykBox = `
<section class="mp-box mp-dyk" aria-labelledby="mp-dyk-h">
  <h2 id="mp-dyk-h">Did you know…</h2>
  <div class="mp-body">
    ${dyk.length ? `<ul>${dyk.map((e) => `<li>${hookHtml(e)}</li>`).join('')}</ul>` : '<p class="hint">No facts yet.</p>'}
    <p class="mp-foot">Facts come from each entry's <code>hook</code> in <code>meta.yml</code>. <a href="${REPO_URL}/blob/main/CONTRIBUTING.md#did-you-know">Add one with your entry</a></p>
  </div>
</section>`;

  const demoBox = demo
    ? `
<section class="mp-box mp-demo" aria-labelledby="mp-demo-h">
  <h2 id="mp-demo-h">Today's demo: <a href="${entryHref(demoEntry.slug)}">${esc(demoEntry.meta.title)}</a></h2>
  <div class="mp-body">
    ${demo.html}
    <p class="mp-foot"><a href="${entryHref(demoEntry.slug)}${todays.d.name === 'main' ? '' : `#demo-${esc(todays.d.name)}`}">Read the entry</a> · ${plural(allDemos.length, 'demo')} so far · <a href="${BASE}wanted/">${plural(all.length - demos.length, 'entry', 'entries')} still need one</a></p>
  </div>
</section>`
    : '';

  const pathsBox = PATHS.length
    ? `
<section class="mp-box mp-paths" aria-labelledby="mp-paths-h">
  <h2 id="mp-paths-h">Learning paths</h2>
  <div class="mp-body">
    <ul>${PATHS.map((p) => `<li><a href="${pathHref(p)}"><b>${esc(p.title)}</b></a> <span class="mp-date">${p.steps.length} steps</span><br><span class="mp-sub">${esc(p.summary)}</span></li>`).join('')}</ul>
    <p class="mp-foot"><a href="${BASE}paths/">All paths</a> · <a href="${REPO_URL}/blob/main/CONTRIBUTING.md#learning-paths">Make one</a></p>
  </div>
</section>`
    : '';

  const recentBox = `
<section class="mp-box mp-new" aria-labelledby="mp-new-h">
  <h2 id="mp-new-h">Recently added</h2>
  <div class="mp-body">
    ${
      recent.length
        ? `<ul>${recent
            .map((e) => `<li><a href="${entryHref(e.slug)}"><b>${esc(e.meta.title)}</b></a> <span class="mp-date">${esc(history.perEntry.get(e.slug).added)}</span></li>`)
            .join('')}</ul>`
        : '<p class="hint">Dates appear when the site is built from the git history.</p>'
    }
    <p class="mp-foot"><a href="${REPO_URL}/pulls">Open pull requests</a> · <a href="${BASE}stats/">Stats</a></p>
  </div>
</section>`;

  const talkBox = `
<section class="mp-box mp-talk" aria-labelledby="mp-talk-h">
  <h2 id="mp-talk-h">Under discussion</h2>
  <div class="mp-body">
    ${
      rfcs?.length
        ? `<ul>${rfcs
            .slice(0, 6)
            .map((r) => `<li><a href="${REPO_URL}/issues/${r.number}">${esc(r.title.replace(/^\[?RFC\]?:?\s*/i, '').replace(/^./, (c) => c.toUpperCase()))}</a> <span class="mp-date">${plural(r.comments, 'comment')}</span></li>`)
            .join('')}</ul>`
        : '<p>How the encyclopedia should be organised, checked and governed is decided in open requests for comments.</p>'
    }
    <p class="mp-foot"><a href="${issues('label:rfc')}">All open RFCs</a> · <a href="${REPO_URL}/issues/new?template=6-rfc.yml">Propose one</a></p>
  </div>
</section>`;

  const wantedBox = `
<section class="mp-box mp-wanted" aria-labelledby="mp-wanted-h">
  <h2 id="mp-wanted-h">Most wanted</h2>
  <div class="mp-body">
    ${
      mostWanted.length
        ? `<p>Entries that other entries already link to, but nobody has written:</p><ul class="mp-redlinks">${mostWanted
            .map(([s, from]) => `<li><a class="missing" href="${BASE}wanted/#${esc(s)}">${esc(displayName(s))}</a> <span class="mp-date">${plural(from.size, 'link')}</span></li>`)
            .join('')}</ul>`
        : '<p>Nothing is linked but missing. Impressive.</p>'
    }
    <p class="mp-foot"><a href="${BASE}wanted/">Everything that's wanted</a> · <a href="${issues('label:"good first issue"')}">Good first issues</a></p>
  </div>
</section>`;

  const subjects = `
<section class="mp-box mp-subjects" aria-labelledby="mp-subjects-h">
  <h2 id="mp-subjects-h">Browse by subject</h2>
  <div class="mp-body mp-grid">
    ${areas
      .map(
        ([k, a]) =>
          `<div id="subject-${k}" class="mp-subject area-${k}"><h3><span class="swatch" aria-hidden="true"></span> ${esc(a.label)} <small>${a.list.length}</small></h3><p>${a.list
            .map((e) => `<a href="${entryHref(e.slug)}">${esc(e.meta.title)}</a>`)
            .join(' · ')}</p></div>`,
      )
      .join('')}
    <p class="mp-foot">Subjects are guessed from tags until the <a href="${REPO_URL}/issues/60">category RFC</a> settles on a scheme. See how everything connects in the <a href="${BASE}graph/">graph</a>.</p>
  </div>
</section>`;

  const other = `
<section class="mp-box mp-other" aria-labelledby="mp-other-h">
  <h2 id="mp-other-h">Other areas of ${NAME}</h2>
  <div class="mp-body">
    <dl class="mp-areas">
      <div><dt><a href="${REPO_URL}/blob/main/CONTRIBUTING.md">Contribute</a></dt><dd>Write an entry, a demo or a translation. Pull requests that only add an entry are merged automatically once the checks pass and a review approves them.</dd></div>
      <div><dt><a href="${REPO_URL}/blob/main/AGENTS.md">For AI agents</a></dt><dd>Skills for writing, citing, grading and linking entries, in the open Agent Skills format.</dd></div>
      <div><dt><a href="${BASE}wanted/">Wanted</a></dt><dd>Entries, demos and translations waiting to be written.</dd></div>
      <div><dt><a href="${BASE}graph/">Graph</a></dt><dd>Every entry and every link between them.</dd></div>
      <div><dt><a href="${REPO_URL}/issues">Issues</a></dt><dd>Report a problem, request a citation or propose an entry. You can also select text in any entry.</dd></div>
      <div><dt><a href="${BASE}stats/">Stats</a></dt><dd>Who contributes, how much, and with which tools.</dd></div>
      <div><dt><a href="${BASE}about/">About</a></dt><dd>How the encyclopedia builds itself, and how far to trust it.</dd></div>
      <div><dt><a href="${REPO_URL}">Source code</a></dt><dd>The site, the checks and the robot live in the same repository as the entries.</dd></div>
    </dl>
  </div>
</section>`;

  const langs = langCounts.size
    ? `
<section class="mp-langs" aria-labelledby="mp-langs-h">
  <h2 id="mp-langs-h">In other languages</h2>
  <p>${[...langCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([l, n]) => `<span lang="${esc(l)}">${esc(LANGS[l] || l)}</span> <span class="mp-date">${n}</span>`)
    .join(' · ')}</p>
  <p class="hint">Translations are added entry by entry. <a href="${REPO_URL}/blob/main/CONTRIBUTING.md#translations">Translate one</a></p>
</section>`
    : '';

  const body = `
<div class="mainpage">
${welcome}
<div class="mp-columns">
  <div class="mp-col">${featuredBox}${dykBox}${demoBox}</div>
  <div class="mp-col">${pathsBox}${recentBox}${talkBox}${wantedBox}</div>
</div>
${subjects}
${other}
${langs}
</div>`;
  const site = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: NAME,
    url: SITE_URL,
    description: DEFAULT_DESCRIPTION,
    inLanguage: 'en',
    license: LICENSE_URL,
    potentialAction: { '@type': 'SearchAction', target: { '@type': 'EntryPoint', urlTemplate: `${SITE_URL}all/?q={search_term_string}` }, 'query-input': 'required name=search_term_string' },
  };
  return page({
    body,
    active: 'Main page',
    hashes: demo ? demo.hashes : [],
    path: '',
    fullTitle: `${NAME}: an encyclopedia on autopilot. Mostly.`,
    description: 'Half encyclopedia, half experiment. Clear explanations of anything, with demos you can play with and learning paths that take you from the basics, step by step. New entries every day.',
    data: [site],
  });
}

// ---------------------------------------------------------------------------
// Learning paths
// ---------------------------------------------------------------------------

const pathHref = (path, step) => `${BASE}paths/${path.slug}/${step ? `#step-${step}` : ''}`;
const stepTitle = (slug) => displayName(slug);
const proposeHref = (slug, path, index) =>
  `${REPO_URL}/issues/new?${new URLSearchParams({
    template: '1-propose-entry.yml',
    title: `Write an entry: ${stepTitle(slug)}`,
    term: stepTitle(slug),
    slug,
    why: `Step ${index + 1} of the learning path "${path.title}" (${SITE_URL}paths/${path.slug}/):\n\n> ${path.steps[index].why}`,
  }).toString().replace(/\+/g, '%20')}`
    .replace(/&/g, '&amp;');

// "Step 3 of 9 in How neural networks learn", under the entry's summary.
function pathPills(slug) {
  const list = pathsOf.get(slug);
  if (!list) return '';
  return `<p class="path-pills">${list
    .map(({ path, index }) => `<a class="path-pill" href="${pathHref(path, index + 1)}"><span aria-hidden="true">⟿</span> Step ${index + 1} of ${path.steps.length} in <b>${esc(path.title)}</b></a>`)
    .join(' ')}</p>`;
}

// Previous / next at the end of the entry, with a dot per step.
function pathNav(slug) {
  const list = pathsOf.get(slug);
  if (!list) return '';
  return list
    .map(({ path, index }) => {
      const prev = path.steps[index - 1];
      const next = path.steps[index + 1];
      const link = (st, i, rel) => {
        const label = rel === 'prev' ? `← ${esc(stepTitle(st.entry))}` : `${esc(stepTitle(st.entry))} →`;
        return entries.has(st.entry)
          ? `<a class="path-${rel}" rel="${rel}" href="${BASE}entries/${st.entry}/"><small>${rel === 'prev' ? 'Previous' : 'Next'}</small>${label}</a>`
          : `<a class="path-${rel} missing" href="${pathHref(path, i + 1)}"><small>${rel === 'prev' ? 'Previous' : 'Next'} · not written yet</small>${label}</a>`;
      };
      const skip = next && !entries.has(next.entry) ? path.steps.slice(index + 2).find((st) => entries.has(st.entry)) : null;
      const dots = path.steps
        .map(
          (st, i) =>
            `<li class="${i === index ? 'here' : ''}${entries.has(st.entry) ? '' : ' missing'}" data-slug="${esc(st.entry)}"><a href="${entries.has(st.entry) ? `${BASE}entries/${st.entry}/` : pathHref(path, i + 1)}" title="${i + 1}. ${esc(stepTitle(st.entry))}${entries.has(st.entry) ? '' : ' (not written yet)'}"><span class="sr-only">${i + 1}. ${esc(stepTitle(st.entry))}</span></a></li>`,
        )
        .join('');
      return `<nav class="path-nav" aria-label="Learning path: ${esc(path.title)}">
  <p class="path-nav-title">Learning path · <a href="${pathHref(path)}">${esc(path.title)}</a> · step ${index + 1} of ${path.steps.length}</p>
  <ol class="path-dots">${dots}</ol>
  <div class="path-links">${prev ? link(prev, index - 1, 'prev') : '<span></span>'}${next ? link(next, index + 1, 'next') : `<a class="path-next" href="${BASE}paths/"><small>End of the path</small>More learning paths →</a>`}</div>
  ${skip ? `<p class="hint">The next step isn't written yet. <a href="${proposeHref(next.entry, path, index + 1)}">Ask for it</a>, write it, or skip ahead to <a href="${BASE}entries/${skip.entry}/">${esc(stepTitle(skip.entry))}</a>.</p>` : ''}
</nav>`;
    })
    .join('');
}

function pathCard(path) {
  const written = path.steps.filter((st) => entries.has(st.entry)).length;
  const first = path.steps.find((st) => entries.has(st.entry));
  return `<li class="path-card" data-steps="${esc(path.steps.filter((st) => entries.has(st.entry)).map((st) => st.entry).join(' '))}">
  <h2><a href="${pathHref(path)}">${esc(path.title)}</a></h2>
  <p>${esc(path.summary)}</p>
  <ol class="path-dots">${path.steps.map((st) => `<li class="${entries.has(st.entry) ? '' : 'missing'}" data-slug="${esc(st.entry)}" title="${esc(stepTitle(st.entry))}"></li>`).join('')}</ol>
  <p class="hint">${path.steps.length} steps · ${written} written${written < path.steps.length ? ` · ${path.steps.length - written} waiting for an author` : ''}<span class="path-progress"></span></p>
  ${first ? `<p><a class="button" href="${BASE}entries/${first.entry}/">Start with ${esc(stepTitle(first.entry))}</a> <a class="button ghost" href="${pathHref(path)}">See every step</a></p>` : ''}
</li>`;
}

function pathsIndexPage() {
  const body = `
<h1>Learning paths</h1>
<p class="lede">Routes through the encyclopedia, one idea at a time. Each step says why it comes next. Steps that aren't written yet are part of the route too: they're the encyclopedia's to-do list.</p>
<ul class="path-cards">${PATHS.map(pathCard).join('')}</ul>
<h2>Make a path</h2>
<p>A path is one small YAML file in <a href="${REPO_URL}/tree/main/paths"><code>paths/</code></a>: a title, a summary, and 3–20 steps, each an entry slug with a sentence on why it comes there. Steps can name entries that don't exist yet. New paths are reviewed by a maintainer. See <a href="${REPO_URL}/blob/main/CONTRIBUTING.md#learning-paths">how to propose one</a>.</p>
<p class="hint">Your progress is remembered in this browser only.</p>`;
  return page({ title: 'Learning paths', description: `Guided routes through ${NAME}, one idea at a time: ${PATHS.map((p) => p.title).join(', ')}.`, body, active: 'Paths', path: 'paths/' });
}

function pathPage(path) {
  const written = path.steps.filter((st) => entries.has(st.entry));
  const steps = path.steps
    .map((st, i) => {
      const e = entries.get(st.entry);
      const head = e
        ? `<h2><a href="${BASE}entries/${st.entry}/">${esc(e.meta.title)}</a>${e.meta.kind ? ` <span class="kind-label">${esc(kindLabel(e.meta))}</span>` : ''}${demoBadge(e)}<span class="read-mark" aria-label="read" hidden>✓ read</span></h2>`
        : `<h2><span class="missing-title">${esc(stepTitle(st.entry))}</span> <span class="kind-label">Not written yet</span></h2>`;
      const extra = e
        ? `<p class="step-summary">${esc(e.meta.summary)}</p>`
        : `<p class="step-summary">Nobody has written this entry yet. <a href="${proposeHref(st.entry, path, i)}">Ask for it</a> or write it yourself: copy a template from <a href="${REPO_URL}/tree/main/entries/_templates"><code>entries/_templates/</code></a> to <code>entries/${esc(st.entry)}/</code> and open a pull request.</p>`;
      return `<li id="step-${i + 1}" class="step${e ? '' : ' missing'}" data-slug="${esc(st.entry)}">
  <span class="step-num" aria-hidden="true">${i + 1}</span>
  <div class="step-body">${head}<p class="step-why">${esc(st.why)}</p>${extra}</div>
</li>`;
    })
    .join('');
  const body = `
<p class="kicker"><a href="${BASE}paths/">Learning paths</a></p>
<h1>${esc(path.title)}</h1>
<p class="lede">${esc(path.summary)}</p>
<p class="hint">${path.steps.length} steps · ${written.length} written<span class="path-progress"></span></p>
${written.length ? `<p><a class="button" href="${BASE}entries/${written[0].entry}/">Start with ${esc(stepTitle(written[0].entry))}</a></p>` : ''}
<ol class="path-steps">${steps}</ol>
<p class="provenance"><a href="${REPO_URL}/blob/main/paths/${path.slug}.yml">Edit this path</a> · <a href="${REPO_URL}/commits/main/paths/${path.slug}.yml">History</a> · <a href="${BASE}paths/">All learning paths</a></p>`;
  const list = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: path.title,
    description: path.summary,
    url: `${SITE_URL}paths/${path.slug}/`,
    numberOfItems: path.steps.length,
    itemListOrder: 'https://schema.org/ItemListOrderAscending',
    itemListElement: path.steps.map((st, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: stepTitle(st.entry),
      ...(entries.has(st.entry) ? { url: `${SITE_URL}entries/${st.entry}/` } : {}),
    })),
  };
  return page({
    title: `${path.title}: a learning path`,
    description: `${path.summary} ${path.steps.length} steps, from ${stepTitle(path.steps[0].entry)} to ${stepTitle(path.steps.at(-1).entry)}.`,
    body,
    active: 'Paths',
    path: `paths/${path.slug}/`,
    lastmod: lastModified.get(`paths/${path.slug}`) || null,
    data: [list, breadcrumbs([[NAME, ''], ['Learning paths', 'paths/'], [path.title, `paths/${path.slug}/`]])],
  });
}

function allPage() {
  const list = [...entries.values()].sort((a, b) => a.meta.title.localeCompare(b.meta.title, 'en', { sensitivity: 'base' }));
  const groups = new Map();
  for (const e of list) {
    const letter = /[a-z]/i.test(e.meta.title[0]) ? e.meta.title[0].toUpperCase() : '#';
    if (!groups.has(letter)) groups.set(letter, []);
    groups.get(letter).push(e);
  }
  const demos = list.filter((e) => e.demo).length;
  const translations = list.reduce((n, e) => n + Object.keys(e.translations).length, 0);
  const body = `
<h1>All entries</h1>
<p class="lede">${list.length} entries from A to Z, ${demos} with an interactive demo and ${translations} translations. <a href="${BASE}">Back to the main page</a></p>
<label class="search"><span>Filter entries</span><input type="search" id="filter" placeholder="Filter ${list.length} entries…" autocomplete="off"></label>
<nav class="letters">${[...groups.keys()].map((l) => `<a href="#letter-${l}">${l}</a>`).join('')}</nav>
${[...groups.entries()]
  .map(
    ([letter, es]) => `
<section class="letter" id="letter-${letter}">
  <h2>${letter}</h2>
  <ul class="entries">${es
    .map(
      (e) =>
        `<li data-filter="${esc(`${e.meta.title} ${e.meta.summary} ${(e.meta.tags || []).join(' ')} ${e.meta.kind || ''} ${kindLabel(e.meta)}`.toLowerCase())}"><a href="${BASE}entries/${e.slug}/">${esc(e.meta.title)}</a>${e.meta.kind ? ` <span class="kind-label">${esc(kindLabel(e.meta))}</span>` : ''}${demoBadge(e)}<p>${esc(e.meta.summary)}</p></li>`,
    )
    .join('')}</ul>
</section>`,
  )
  .join('')}`;
  return page({ title: 'All entries, A to Z', description: `Every entry in ${NAME}, from A to Z: ${list.slice(0, 6).map((e) => e.meta.title).join(', ')} and ${Math.max(0, list.length - 6)} more.`, body, active: 'All entries', path: 'all/' });
}

function wantedPage() {
  const open = wanted.filter((w) => !entries.has(w.slug));
  const requested = [...redLinks.entries()].filter(([s]) => !entries.has(s) && !wantedBySlug.has(s)).sort(([a], [b]) => a.localeCompare(b));
  const issueSearch = (q) => `${REPO_URL}/issues?q=${encodeURIComponent(`is:issue is:open ${q}`)}`;
  const needsDemo = [...entries.values()].filter((e) => !e.demo);
  const body = `
<h1>Wanted</h1>
<p class="lede">Entries, demos and translations the encyclopedia is waiting for. Pick one, open a pull request, and a robot will merge it if the checks pass.</p>
<p><a class="button" href="${issueSearch('label:"good first issue"')}">Browse open issues</a> <a class="button ghost" href="${REPO_URL}/blob/main/CONTRIBUTING.md">How to contribute</a></p>
<h2>Entries to write <small>(${open.length})</small></h2>
<ul class="wanted">${open.map((w) => `<li id="${esc(w.slug)}"><strong>${esc(w.term)}</strong> <code>entries/${esc(w.slug)}/</code></li>`).join('')}</ul>
${
  requested.length
    ? `<h2>Linked from other entries <small>(${requested.length})</small></h2>
<ul class="wanted">${requested
        .map(
          ([s, from]) =>
            `<li id="${esc(s)}"><strong>${esc(titleCase(s))}</strong> <code>entries/${esc(s)}/</code> <span class="hint">linked from ${[...from]
              .map((f) => `<a href="${BASE}entries/${f}/">${esc(displayName(f))}</a>`)
              .join(', ')}</span></li>`,
        )
        .join('')}</ul>`
    : ''
}
${(() => {
  const needed = new Map();
  for (const p of PATHS) p.steps.forEach((st) => !entries.has(st.entry) && needed.set(st.entry, [...(needed.get(st.entry) || []), p]));
  return needed.size
    ? `<h2>Needed by learning paths <small>(${needed.size})</small></h2>
<ul class="wanted">${[...needed.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([s, ps]) => `<li><strong>${esc(stepTitle(s))}</strong> <code>entries/${esc(s)}/</code> <span class="hint">in ${ps.map((p) => `<a href="${pathHref(p, p.steps.findIndex((st) => st.entry === s) + 1)}">${esc(p.title)}</a>`).join(', ')}</span></li>`)
        .join('')}</ul>`
    : '';
})()}
<h2>Entries without a demo <small>(${needsDemo.length})</small></h2>
<ul class="wanted">${needsDemo.map((e) => `<li><a href="${BASE}entries/${e.slug}/">${esc(e.meta.title)}</a> <code>entries/${e.slug}/demo.js</code></li>`).join('')}</ul>`;
  return page({ title: 'Wanted entries, demos and translations', description: `${open.length} entries, ${needsDemo.length} demos and many translations that ${NAME} is waiting for. Pick one, open a pull request, and a robot merges it if the checks pass.`, body, active: 'Wanted', path: 'wanted/' });
}

// ---------------------------------------------------------------------------
// Contributors: per-account facts (see lib/contributors.mjs). Deploy job only.
// ---------------------------------------------------------------------------

function contributorsPage(dossier) {
  const fmtH = (h) => (h === null || h === undefined ? '—' : h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${h.toFixed(1)} h` : `${(h / 24).toFixed(1)} days`);
  const pct = (x) => (x === null || x === undefined ? '—' : `${Math.round(x * 100)}%`);
  const day = (iso) => (iso ? iso.slice(0, 10) : '—');
  if (!dossier) {
    const body = `<h1>Contributors</h1><p class="lede">Per-account statistics appear here once the site is built by the deploy workflow.</p>`;
    return page({ title: 'Contributors', body, active: 'Stats', path: 'contributors/', noindex: true });
  }
  const accts = dossier.accounts;
  const outside = accts.filter((a) => !a.maintainer);
  const sum = (f) => outside.reduce((n, a) => n + f(a), 0);
  const card = (a) => `
<article class="dossier" id="${esc(a.login.toLowerCase())}">
  <h2><a href="https://github.com/${esc(a.login)}">${esc(a.login)}</a>${a.maintainer ? ' <span class="kind-label">maintainer</span>' : ''}${a.firstTimeContributor ? ' <span class="kind-label">first-time contributor</span>' : ''}</h2>
  <dl>
    <div><dt>First seen</dt><dd>${day(a.firstSeen)}${a.accountAgeDaysAtFirst !== null ? ` · account ${a.accountAgeDaysAtFirst} day${a.accountAgeDaysAtFirst === 1 ? '' : 's'} old` : ''}</dd></div>
    <div><dt>Pull requests</dt><dd>${a.prs.opened} opened · ${a.prs.mergedAuto} merged by the robot · ${a.prs.mergedByMaintainer} by a maintainer · ${a.prs.closedUnmerged} closed · ${a.prs.open} open</dd></div>
    <div><dt>Time to merge</dt><dd>${fmtH(a.medianHoursToMerge)} <small>(median)</small></dd></div>
    <div><dt>Claims</dt><dd>${a.claims.total} claimed · ${a.claims.withPR} followed by a PR · ${a.claims.abandoned} abandoned${a.medianHoursClaimToPR !== null ? ` · ${fmtH(a.medianHoursClaimToPR)} from claim to PR` : ''}</dd></div>
    <div><dt>On others' claims</dt><dd>${a.prsOnOthersClaims} PR${a.prsOnOthersClaims === 1 ? '' : 's'} for an issue someone else had claimed</dd></div>
    <div><dt>Added</dt><dd>${a.entriesAdded} entr${a.entriesAdded === 1 ? 'y' : 'ies'}, ${a.filesAdded} file${a.filesAdded === 1 ? '' : 's'}${a.filesRemovedSince.length ? ` · <span class="warn">${a.filesRemovedSince.length} removed since</span> (${a.filesRemovedSince.map((f) => `<code>${esc(f)}</code>`).join(', ')})` : ''}</dd></div>
    <div><dt>Closest to a copy</dt><dd>${pct(a.highestCopyScore)} <small>(highest similarity of a file they added to another entry's)</small></dd></div>
    <div><dt>Grades received</dt><dd>${a.grades.pass} pass · ${a.grades['needs work']} needs work · ${a.grades.fail} fail</dd></div>
    <div><dt>Tools named</dt><dd>${a.tools.length ? a.tools.map(esc).join(', ') : '—'}</dd></div>
  </dl>
</article>`;
  const body = `
<p class="kicker"><a href="${BASE}stats/">Stats</a></p>
<h1>Contributors</h1>
<p class="lede">Facts about every account that has opened a pull request here, from public GitHub data and the repository's own history. Numbers, not verdicts. Updated on every deploy (${esc(day(dossier.generated))}).</p>
<dl class="counters">
  <div><dt>Outside accounts</dt><dd>${outside.length}</dd></div>
  <div><dt>Their PRs</dt><dd>${sum((a) => a.prs.opened)}</dd></div>
  <div><dt>Merged by the robot</dt><dd>${sum((a) => a.prs.mergedAuto)}</dd></div>
  <div><dt>Claims abandoned</dt><dd>${sum((a) => a.claims.abandoned)}</dd></div>
  <div><dt>Files removed since</dt><dd>${sum((a) => a.filesRemovedSince.length)}</dd></div>
</dl>
<p class="hint">A <strong>claim</strong> is a comment like "I'd like to work on this" on an issue; it lapses after 24 hours without a pull request (see <code>/claim</code> in CONTRIBUTING). <strong>Closest to a copy</strong> compares each demo and article the account added with every other entry's (see the copy check in CONTRIBUTING). <strong>Tools named</strong> counts signatures such as "Generated with …" or "Co-Authored-By: …" in pull request descriptions. To be left out of this page, add your GitHub login to <a href="${REPO_URL}/blob/main/optout.yml"><code>optout.yml</code></a> or open an issue. The same data as JSON: <a href="${BASE}contributors/dossier.json">dossier.json</a>.</p>
${accts.map(card).join('')}`;
  return page({ title: 'Contributors', description: `Per-account facts about everyone who has opened a pull request on ${NAME}.`, body, active: 'Stats', path: 'contributors/', noindex: true });
}

function statsPage(stats) {
  const days = [];
  const today = new Date();
  for (let i = 29; i >= 0; i--) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    days.push([key, history.perDay.get(key) || 0]);
  }
  const max = Math.max(1, ...days.map(([, n]) => n));
  const bars = days
    .map(([d, n]) => `<div class="bar" style="--h:${((n / max) * 100).toFixed(1)}%" title="${d}: ${n}"><span>${n || ''}</span></div>`)
    .join('');
  const leaders = [...history.people.entries()]
    .map(([name, p]) => ({ name, ...p, total: p.entries * 3 + p.demos * 3 + p.translations + p.images }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 50);
  const outcomes = stats
    ? `<h2>Pull requests</h2>
<dl class="counters">
  <div><dt>Opened</dt><dd>${stats.outcomes.opened}</dd></div>
  <div><dt>Merged by the robot</dt><dd>${stats.outcomes.merged}</dd></div>
  <div><dt>Closed unmerged</dt><dd>${stats.outcomes.rejected}</dd></div>
  <div><dt>Open</dt><dd>${stats.outcomes.open}</dd></div>
  <div><dt>Waiting for a human</dt><dd>${stats.outcomes.review}</dd></div>
</dl>
<h2>Tools named in PR descriptions</h2>
<p class="hint">How many pull requests mention each name in their description. A crude signal: many agents sign their work, many don't, and some PRs mention a tool without being written by it.</p>
<table class="board"><thead><tr><th>Mentioned</th><th>PRs</th></tr></thead><tbody>${Object.entries(stats.signatures)
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v}</td></tr>`)
        .join('')}</tbody></table>`
    : '<p class="hint">Pull request statistics appear here once the site is built by the deploy workflow.</p>';

  const body = `
<h1>Stats</h1>
<p class="lede">What arrives when an encyclopedia merges anything that passes its checks. Updated on every deploy.</p>
${outcomes}
<h2>Additions per day <small>(last 30 days)</small></h2>
<div class="chart" role="img" aria-label="Commits adding files to entries per day over the last 30 days">${bars}</div>
<h2>Leaderboard</h2>
<p class="hint">Per-account details, including claims, copies and grades: <a href="${BASE}contributors/">Contributors</a>.</p>
<p class="hint">By git author name. Entries and demos count 3 points, translations and images 1.</p>
<table class="board"><thead><tr><th>#</th><th>Contributor</th><th>Entries</th><th>Demos</th><th>Translations</th><th>Images</th><th>Points</th></tr></thead><tbody>${leaders
    .map(
      (p, i) =>
        `<tr><td>${i + 1}</td><td>${esc(p.name)}</td><td>${p.entries}</td><td>${p.demos}</td><td>${p.translations}</td><td>${p.images}</td><td>${p.total}</td></tr>`,
    )
    .join('')}</tbody></table>`;
  return page({ title: 'Stats', description: `Who writes ${NAME}, and with which tools: pull requests opened, merged and rejected, additions per day, and a contributor leaderboard.`, body, active: 'Stats', path: 'stats/' });
}

function aboutPage() {
  const md = ABOUT_MD
    .replaceAll('{{REPO_URL}}', REPO_URL)
    .replaceAll('{{BASE}}', BASE);
  return page({ title: 'About', description: `How ${NAME} builds itself, mostly: where entries come from, how they are checked, how far to trust them, and why the whole thing is also an experiment.`, body: `<article class="entry"><div class="prose">${renderMarkdown(md)}</div></article>`, active: 'About', path: 'about/' });
}

// ---------------------------------------------------------------------------
// Write everything
// ---------------------------------------------------------------------------

rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });

// Entry pages first, so red links are known before the wanted page.
for (const entry of entries.values()) {
  write(`entries/${entry.slug}/index.html`, entryPage(entry));
  for (const lang of Object.keys(entry.translations)) write(`entries/${entry.slug}/${lang}/index.html`, entryPage(entry, lang));
  for (const img of entry.images) cpSync(join(ROOT, 'entries', entry.slug, img), join(DIST, 'entries', entry.slug, img));
  writeHistory(entry);
}
write('index.html', mainPage(await openRFCs()));
write('all/index.html', allPage());
write('wanted/index.html', wantedPage());
write('paths/index.html', pathsIndexPage());
for (const path of PATHS) write(`paths/${path.slug}/index.html`, pathPage(path));
write('graph/index.html', graphPage());
write('stats/index.html', statsPage(await prStats()));
const dossier = await collectDossier({ repo: REPO, entries, root: ROOT }).catch((e) => {
  console.warn(`Contributor dossier unavailable: ${e.message}`);
  return null;
});
write('contributors/index.html', contributorsPage(dossier));
if (dossier) write('contributors/dossier.json', JSON.stringify(dossier, null, 2));
write('about/index.html', aboutPage());
write('404.html', page({ title: 'Not found', noindex: true, body: `<h1>Not found</h1><p class="lede">This page doesn't exist. Perhaps you could <a href="${REPO_URL}/blob/main/CONTRIBUTING.md">write it</a>?</p>` }));
write('.nojekyll', '');

// Sitemap of every indexable page. Submit it in Google Search Console and Bing Webmaster
// Tools: on a project site, a robots.txt here isn't read by crawlers.
write(
  'sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemap.map(({ path, lastmod }) => `  <url><loc>${esc(SITE_URL + path)}</loc>${lastmod ? `<lastmod>${esc(lastmod)}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`,
);

// Atom feed of the newest entries.
const feedEntries = [...entries.values()]
  .filter((e) => history.perEntry.get(e.slug)?.added)
  .sort((a, b) => history.perEntry.get(b.slug).added.localeCompare(history.perEntry.get(a.slug).added) || a.slug.localeCompare(b.slug))
  .slice(0, 30);
const iso = (d) => `${d}T00:00:00Z`;
write(
  'feed.xml',
  `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>${esc(NAME)}: new entries</title>
  <subtitle>${esc(DEFAULT_DESCRIPTION)}</subtitle>
  <link rel="alternate" href="${SITE_URL}"/>
  <link rel="self" href="${SITE_URL}feed.xml"/>
  <id>${SITE_URL}</id>
  <updated>${iso(feedEntries.length ? history.perEntry.get(feedEntries[0].slug).added : new Date().toISOString().slice(0, 10))}</updated>
  <rights>Content CC BY-SA 4.0</rights>
${feedEntries
  .map((e) => {
    const h = history.perEntry.get(e.slug);
    return `  <entry>
    <title>${esc(e.meta.title)}</title>
    <link rel="alternate" href="${SITE_URL}entries/${e.slug}/"/>
    <id>${SITE_URL}entries/${e.slug}/</id>
    <published>${iso(h.added)}</published>
    <updated>${iso(lastModified.get(`entries/${e.slug}`) || h.added)}</updated>
    <author><name>${esc(h.author)}</name></author>
    <summary>${esc(e.meta.summary)}</summary>
  </entry>`;
  })
  .join('\n')}
</feed>
`,
);
for (const f of ['style.css', 'site.js', 'graph.js', 'favicon.svg', 'og.png']) cpSync(join(SITE, f), join(DIST, 'assets', f));
// KaTeX's stylesheet and fonts, served from the site itself (the CSP allows no other origin).
const KATEX = join(ROOT, 'node_modules', 'katex', 'dist');
cpSync(join(KATEX, 'katex.min.css'), join(DIST, 'assets', 'katex', 'katex.min.css'));
cpSync(join(KATEX, 'fonts'), join(DIST, 'assets', 'katex', 'fonts'), { recursive: true, filter: (f) => !/\.(ttf|woff)$/.test(f) });

// A diagram that can't be drawn fails the build in CI, so a broken one is never merged.
if (diagramProblems.length) {
  console.warn(`Diagrams that couldn't be drawn:\n${[...new Set(diagramProblems)].map((p) => `  ${p}`).join('\n')}`);
  if (process.env.CI) process.exit(1);
}

console.log(`Built ${entries.size} entries into dist/ (base path ${BASE}).`);
