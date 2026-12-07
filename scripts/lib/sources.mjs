// Reading a cited source for the pre-review: fetch it safely, turn it into text, and pick
// the passages most likely to bear on the entry's claims.
//
// Source URLs come from strangers' pull requests, and the job runs on a GitHub runner, so
// fetching is careful: https only, every redirect checked by hand, no private or link-local
// addresses (the runner's cloud metadata service lives at 169.254.169.254), a size cap and
// a timeout.

const MAX_BYTES = 3 * 1024 * 1024;
const TIMEOUT = 20000;
const UA = 'EncyclopediaAutomatica-prereview/1.0 (+https://github.com/yolo-hipster/Encyclopedia-Automatica)';

/** Is this a host the pre-review may fetch? (Tests may allow localhost.) */
export function allowedUrl(raw, { allowLocal = process.env.PREREVIEW_ALLOW_LOCAL === '1' } = {}) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.username || u.password) return false;
  if (allowLocal && ['localhost', '127.0.0.1'].includes(u.hostname)) return u.protocol === 'http:' || u.protocol === 'https:';
  if (u.protocol !== 'https:') return false;
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.internal') || h.endsWith('.local') || !h.includes('.') && !h.includes(':')) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
    const [a, b] = h.split('.').map(Number);
    if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224) return false;
  }
  if (h.includes(':')) return false; // IPv6 literals: no legitimate source needs one
  return true;
}

export function htmlToText(html) {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || '';
  const text = String(html)
    .replace(/<(head|script|style|noscript|svg|nav|footer|header|form|iframe|template)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr|section|article|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return { title: decode(title).replace(/\s+/g, ' ').trim(), text: decode(text).replace(/[ \t\f\v ]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim() };
}

function decode(s) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', minus: '−', times: '×' };
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const cp = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(cp) && cp > 0 && cp < 0x110000 ? String.fromCodePoint(cp) : ' ';
    }
    return named[e.toLowerCase()] ?? m;
  });
}

/**
 * Fetch a source. Returns { ok, status, url, title, text, problem } where problem is one of
 * 'blocked-url', 'broken' (404/410), 'refused' (401/403/429: the site blocks automated
 * reading), 'pdf', 'not-text', 'unreachable', 'error', or null.
 */
export async function fetchSource(url) {
  let current = url;
  for (let hop = 0; hop < 6; hop++) {
    if (!allowedUrl(current)) return { ok: false, url: current, problem: 'blocked-url' };
    let res;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT);
    try {
      res = await fetch(current, { redirect: 'manual', signal: ctrl.signal, headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5' } });
    } catch {
      clearTimeout(timer);
      return { ok: false, url: current, problem: 'unreachable' };
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      clearTimeout(timer);
      current = new URL(res.headers.get('location'), current).href;
      continue;
    }
    try {
      if (res.status === 404 || res.status === 410) return { ok: false, status: res.status, url: current, problem: 'broken' };
      if ([401, 403, 429].includes(res.status)) return { ok: false, status: res.status, url: current, problem: 'refused' };
      if (!res.ok) return { ok: false, status: res.status, url: current, problem: 'error' };
      const type = (res.headers.get('content-type') || '').toLowerCase();
      if (type.includes('pdf') || /\.pdf($|\?)/i.test(current)) return { ok: false, status: res.status, url: current, problem: 'pdf' };
      if (type && !/text\/|html|xml|json/.test(type)) return { ok: false, status: res.status, url: current, problem: 'not-text' };
      const reader = res.body.getReader();
      const chunks = [];
      let size = 0;
      while (size < MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        size += value.length;
      }
      reader.cancel().catch(() => {});
      const raw = Buffer.concat(chunks).toString('utf8');
      const { title, text } = /html|xml/.test(type) || /<html|<body|<p[\s>]/i.test(raw.slice(0, 2000)) ? htmlToText(raw) : { title: '', text: raw };
      return { ok: true, status: res.status, url: current, title, text, problem: null };
    } catch {
      return { ok: false, url: current, problem: 'unreachable' };
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, url: current, problem: 'unreachable' };
}

const words = (s) => new Set((String(s).toLowerCase().match(/[\p{L}\p{N}]{4,}|\d+/gu) || []).filter((w) => !STOP.has(w)));
const STOP = new Set(['that', 'this', 'with', 'from', 'were', 'which', 'their', 'there', 'have', 'been', 'into', 'than', 'when', 'what', 'they', 'also', 'such', 'more', 'most', 'some', 'each', 'only', 'other', 'about', 'these', 'those', 'would', 'could', 'should', 'between']);

/**
 * The passages of a source most relevant to the claims, in their original order, up to
 * `max` characters. The opening (title, abstract) is always included.
 */
export function excerpts(text, claims, max = 12000) {
  const t = String(text);
  if (t.length <= max) return t;
  const passages = [];
  for (let i = 0; i < t.length; i += 700) passages.push({ i, s: t.slice(Math.max(0, i - 100), i + 800) });
  const want = words(claims.join(' '));
  for (const p of passages) {
    const w = words(p.s);
    let score = 0;
    for (const x of want) if (w.has(x)) score += /^\d+$/.test(x) ? 3 : 1;
    p.score = score;
  }
  const head = t.slice(0, 1500);
  const picked = passages.filter((p) => p.i >= 1500).sort((a, b) => b.score - a.score);
  const keep = [];
  let len = head.length;
  for (const p of picked) {
    if (len + p.s.length > max) break;
    keep.push(p);
    len += p.s.length;
  }
  return [head, ...keep.sort((a, b) => a.i - b.i).map((p) => p.s)].join('\n[…]\n');
}

// Compare letters, digits and a little punctuation only: quotes, dashes and spacing vary.
const norm = (s) => String(s).toLowerCase().replace(/[–—−]/g, '-').replace(/[^\p{L}\p{N}%.,-]+/gu, ' ').replace(/\s+/g, ' ').trim();

/** Does this quote really appear in the source text (allowing for whitespace and punctuation)? */
export function quoteInText(quote, text) {
  const q = norm(quote);
  if (q.length < 12) return false;
  return norm(text).includes(q);
}
