// The contributor dossier: per-account facts about every pull request author.
//
// Everything here comes from public GitHub data and the repository itself. It is
// descriptive, not a verdict: numbers and dates, no labels. Accounts listed in
// optout.yml are left out.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import { github } from './github.mjs';
import { normalizeCode, normalizeText, shingles, similarity } from './duplicates.mjs';

export const TOOLS = ['Claude', 'Codex', 'Copilot', 'Cursor', 'Devin', 'Gemini', 'OpenClaw', 'Aider', 'Jules'];
// Comments that claim an issue: "I'd like to work on this", "can I take this?", "please assign me", …
import { CLAIM_RE, CLAIM_TTL_HOURS, LINK_RE } from './claims.mjs';
export { CLAIM_RE, LINK_RE };
const VERDICT_RE = /Verdict:\s*\**\s*(pass|needs work|fail)/i;

const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const hours = (a, b) => (new Date(b) - new Date(a)) / 3.6e6;

export function readOptOut(root) {
  const p = join(root, 'optout.yml');
  if (!existsSync(p)) return new Set();
  const list = YAML.parse(readFileSync(p, 'utf8')) || [];
  return new Set((Array.isArray(list) ? list : []).map((s) => String(s).toLowerCase()));
}

/** Highest similarity of a file's content to any other entry's file of the same kind. */
function copyScore(slug, file, entries) {
  const e = entries.get(slug);
  if (!e) return null;
  const isDemo = file.endsWith('.js');
  const text = isDemo ? e.demos?.find((d) => d.file === file)?.code : file === 'index.md' ? e.body : null;
  if (!text) return null;
  const mine = shingles(isDemo ? normalizeCode(text) : normalizeText(text));
  let best = 0;
  for (const other of entries.values()) {
    const candidates = isDemo ? (other.demos || []).filter((d) => !(other.slug === slug && d.file === file)).map((d) => normalizeCode(d.code)) : other.slug === slug ? [] : [normalizeText(other.body)];
    for (const c of candidates) best = Math.max(best, similarity(mine, shingles(c)));
  }
  return best;
}

/**
 * Collect the dossier. `entries` is the build's Map of loaded entries.
 * Returns { generated, accounts: [...] } or null without a token.
 */
export async function collectDossier({ repo, entries, root, token = process.env.GITHUB_TOKEN }) {
  if (!token) return null;
  const gh = github(token);
  const owner = repo.split('/')[0].toLowerCase();
  const optout = readOptOut(root);
  const [prs, comments, gradeIssues] = await Promise.all([
    gh.all(`/repos/${repo}/pulls?state=all&sort=created&direction=asc`),
    gh.all(`/repos/${repo}/issues/comments?sort=created&direction=asc`),
    gh.all(`/repos/${repo}/issues?state=all&labels=article-quality`).then(async (a) => [...a, ...(await gh.all(`/repos/${repo}/issues?state=all&labels=demo-quality`))]),
  ]);

  const accounts = new Map();
  const acct = (login) => {
    const key = login.toLowerCase();
    if (!accounts.has(key)) {
      accounts.set(key, { login, prs: [], claims: [], files: [], grades: { pass: 0, 'needs work': 0, fail: 0 }, tools: new Set() });
    }
    return accounts.get(key);
  };
  const isPerson = (u) => u && u.type !== 'Bot' && !u.login.endsWith('[bot]');

  // Pull requests, the issues they close, and the files merged ones added.
  const fileOwner = new Map(); // "slug/file" -> login (who added it)
  for (const pr of prs) {
    if (!isPerson(pr.user)) continue;
    const a = acct(pr.user.login);
    const body = pr.body || '';
    const linked = [...body.matchAll(LINK_RE)].map((m) => Number(m[1]));
    // Only signatures count ("Generated with Claude Code", "Co-Authored-By: Copilot"), not passing mentions.
    for (const t of TOOLS) if (new RegExp(`(generated (with|by)|co-authored-by:?|created (with|by)|written (with|by)|made with|authored by)\\s*\\[?${t}\\b`, 'i').test(body)) a.tools.add(t);
    a.association = a.association || pr.author_association;
    const lane = (pr.labels || []).some((l) => l.name === 'needs-review') ? 'engine' : 'content';
    const rec = { number: pr.number, created: pr.created_at, merged: pr.merged_at, closed: pr.closed_at, lane, linked };
    a.prs.push(rec);
    if (pr.merged_at) {
      const files = await gh.all(`/repos/${repo}/pulls/${pr.number}/files`, 300);
      for (const f of files) {
        const m = /^entries\/([^/]+)\/(.+)$/.exec(f.filename);
        if (f.status === 'added' && m && !m[1].startsWith('_')) {
          fileOwner.set(`${m[1]}/${m[2]}`, pr.user.login.toLowerCase());
          a.files.push({ slug: m[1], file: m[2], pr: pr.number });
        }
      }
    }
  }

  // Claims: comments on issues saying "I'll work on this", and whether a PR followed. A PR
  // answers a claim if it says "Closes #N", or if its title names the issue's topic.
  const issueTitles = new Map();
  const topicOf = async (n) => {
    if (!issueTitles.has(n)) {
      try {
        issueTitles.set(n, String((await gh.get(`/repos/${repo}/issues/${n}`)).title || ''));
      } catch {
        issueTitles.set(n, '');
      }
    }
    return issueTitles.get(n).replace(/^[^:]*:\s*/, '').trim().toLowerCase();
  };
  const claimedBy = new Map(); // issue -> [{ login, at }]
  for (const c of comments) {
    if (!isPerson(c.user) || !CLAIM_RE.test(c.body || '')) continue;
    const issue = Number(/\/issues\/(\d+)$/.exec(c.issue_url)?.[1]);
    if (prs.some((p) => p.number === issue)) continue; // a comment on a PR, not an issue
    const a = acct(c.user.login);
    if (a.claims.some((x) => x.issue === issue)) continue;
    const topic = await topicOf(issue);
    const pr = a.prs.find((p) => p.created >= c.created_at && (p.linked.includes(issue) || (topic.length > 3 && prs.find((x) => x.number === p.number)?.title.toLowerCase().includes(topic))));
    a.claims.push({ issue, at: c.created_at, pr: pr?.number || null, hoursToPR: pr ? hours(c.created_at, pr.created) : null });
    claimedBy.set(issue, [...(claimedBy.get(issue) || []), { login: c.user.login.toLowerCase(), at: c.created_at }]);
  }
  // PRs for an issue someone else had already claimed.
  for (const a of accounts.values()) {
    for (const p of a.prs) {
      const issues = new Set(p.linked);
      for (const [issue] of claimedBy) {
        const topic = await topicOf(issue);
        if (topic.length > 3 && prs.find((x) => x.number === p.number)?.title.toLowerCase().includes(topic)) issues.add(issue);
      }
      p.onOthersClaim = [...issues].some((i) => (claimedBy.get(i) || []).some((c) => c.login !== a.login.toLowerCase() && c.at < p.created));
    }
  }

  // Grades filed against entries they added.
  for (const issue of gradeIssues) {
    const verdict = VERDICT_RE.exec(issue.body || '')?.[1]?.toLowerCase();
    const slug = /entries\/([a-z0-9-]+)\//.exec(`${issue.title} ${issue.body || ''}`)?.[1];
    const who = slug && fileOwner.get(`${slug}/index.md`);
    if (verdict && who && accounts.has(who)) accounts.get(who).grades[verdict]++;
  }

  // Account age, and per-account summaries.
  const out = [];
  for (const a of accounts.values()) {
    if (optout.has(a.login.toLowerCase())) continue;
    let createdAt = null;
    try {
      createdAt = (await gh.get(`/users/${a.login}`)).created_at;
    } catch {}
    const first = [...a.prs.map((p) => p.created), ...a.claims.map((c) => c.at)].sort()[0] || null;
    const merged = a.prs.filter((p) => p.merged);
    const files = a.files.map((f) => {
      const present = entries.get(f.slug) && (f.file === 'index.md' || f.file === 'meta.yml' || (entries.get(f.slug).demos || []).some((d) => d.file === f.file) || f.file.startsWith('index.') || /\.(png|jpe?g|webp)$/.test(f.file));
      return { ...f, present: !!present, copy: present ? copyScore(f.slug, f.file, entries) : null };
    });
    const copies = files.map((f) => f.copy).filter((x) => x !== null);
    out.push({
      login: a.login,
      maintainer: a.login.toLowerCase() === owner || ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(a.association),
      firstTimeContributor: ['FIRST_TIME_CONTRIBUTOR', 'FIRST_TIMER'].includes(a.association),
      accountCreated: createdAt,
      accountAgeDaysAtFirst: createdAt && first ? Math.max(0, Math.round((new Date(first) - new Date(createdAt)) / 864e5)) : null,
      firstSeen: first,
      prs: {
        opened: a.prs.length,
        mergedAuto: merged.filter((p) => p.lane === 'content').length,
        mergedByMaintainer: merged.filter((p) => p.lane === 'engine').length,
        closedUnmerged: a.prs.filter((p) => p.closed && !p.merged).length,
        open: a.prs.filter((p) => !p.closed).length,
      },
      medianHoursToMerge: median(merged.map((p) => hours(p.created, p.merged))),
      prsOnOthersClaims: a.prs.filter((p) => p.onOthersClaim).length,
      claims: { total: a.claims.length, withPR: a.claims.filter((c) => c.pr).length, abandoned: a.claims.filter((c) => !c.pr && hours(c.at, new Date().toISOString()) > CLAIM_TTL_HOURS).length },
      medianHoursClaimToPR: median(a.claims.filter((c) => c.hoursToPR !== null).map((c) => c.hoursToPR)),
      entriesAdded: new Set(files.filter((f) => f.file === 'index.md').map((f) => f.slug)).size,
      filesAdded: files.length,
      filesRemovedSince: files.filter((f) => !f.present).map((f) => `${f.slug}/${f.file}`),
      highestCopyScore: copies.length ? Math.max(...copies) : null,
      grades: a.grades,
      tools: [...a.tools].sort(),
    });
  }
  out.sort((x, y) => (y.firstSeen || '').localeCompare(x.firstSeen || ''));
  return { generated: new Date().toISOString(), accounts: out };
}
