import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { claimIntent, currentClaim, claimMarker, releaseMarker } from '../scripts/lib/claims.mjs';

test('claim intent, from commands and from words', () => {
  assert.equal(claimIntent('/claim'), 'claim');
  assert.equal(claimIntent('  /unclaim'), 'unclaim');
  assert.equal(claimIntent("I'd like to work on this issue."), 'natural');
  assert.equal(claimIntent('Me and a friend are working on this together'), 'natural');
  assert.equal(claimIntent('Great entry, thanks!'), null);
  assert.equal(claimIntent('> /claim\n(quoted)'), null);
  assert.equal(claimIntent('```\n/claim\n```'), null);
});

test('the current claim comes from the bot markers', () => {
  const bot = { login: 'github-actions[bot]' };
  assert.equal(currentClaim([]), null);
  assert.deepEqual(currentClaim([{ user: bot, body: `${claimMarker('ann', '2026-12-07T10:00:00Z')} claimed` }]), { login: 'ann', at: '2026-12-07T10:00:00Z' });
  assert.equal(currentClaim([{ user: bot, body: claimMarker('ann', '2026-12-07T10:00:00Z') }, { user: bot, body: releaseMarker('ann', '2026-12-07T11:00:00Z', 'released') }]), null);
  // A marker typed by a person counts for nothing.
  assert.equal(currentClaim([{ user: { login: 'mallory' }, body: claimMarker('mallory', '2026-12-07T10:00:00Z') }]), null);
});

// ---------------------------------------------------------------------------
// The bot against a fake GitHub
// ---------------------------------------------------------------------------
const BOT = { login: 'github-actions[bot]', type: 'Bot' };
function world() {
  return { issues: {}, comments: {}, prs: [], events: {}, reviews: {}, commits: {}, calls: [] };
}
async function run(w, { now, event } = {}) {
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const p = req.url.split('?')[0];
      const q = new URLSearchParams(req.url.split('?')[1] || '');
      const data = body ? JSON.parse(body) : null;
      w.calls.push({ method: req.method, path: p, body: data });
      const json = (code, d) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(d));
      let m;
      if (req.method === 'GET' && p === '/repos/o/r/issues') {
        const label = q.get('labels');
        return json(200, Object.values(w.issues).filter((i) => i.state === 'open' && (!label || i.labels.some((l) => l.name === label))));
      }
      if (req.method === 'GET' && p === '/repos/o/r/pulls') return json(200, w.prs);
      if ((m = /^\/repos\/o\/r\/issues\/(\d+)\/comments$/.exec(p))) {
        const n = m[1];
        w.comments[n] ||= [];
        if (req.method === 'GET') return json(200, w.comments[n]);
        w.comments[n].push({ user: BOT, body: data.body });
        return json(201, {});
      }
      if ((m = /^\/repos\/o\/r\/issues\/(\d+)\/labels(?:\/(.+))?$/.exec(p))) {
        const target = w.issues[m[1]] || w.prs.find((x) => x.number === Number(m[1]));
        if (req.method === 'POST') target.labels.push(...data.labels.map((name) => ({ name })));
        if (req.method === 'DELETE') target.labels = target.labels.filter((l) => l.name !== decodeURIComponent(m[2]));
        return json(200, {});
      }
      if ((m = /^\/repos\/o\/r\/issues\/(\d+)\/assignees$/.exec(p))) return json(201, {});
      if ((m = /^\/repos\/o\/r\/issues\/(\d+)\/events$/.exec(p))) return json(200, w.events[m[1]] || []);
      if ((m = /^\/repos\/o\/r\/pulls\/(\d+)\/reviews$/.exec(p))) return json(200, w.reviews[m[1]] || []);
      if ((m = /^\/repos\/o\/r\/pulls\/(\d+)\/commits$/.exec(p))) return json(200, w.commits[m[1]] || []);
      if ((m = /^\/repos\/o\/r\/pulls\/(\d+)$/.exec(p)) && req.method === 'PATCH') {
        w.prs.find((x) => x.number === Number(m[1])).state = data.state;
        return json(200, {});
      }
      return json(404, {});
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const env = { PATH: process.env.PATH, GITHUB_TOKEN: 't', GITHUB_REPOSITORY: 'o/r', GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`, CLAIMS_NOW: now };
  if (event) {
    const dir = mkdtempSync(join(tmpdir(), 'claims-'));
    writeFileSync(join(dir, 'event.json'), JSON.stringify(event));
    Object.assign(env, { GITHUB_EVENT_NAME: 'issue_comment', GITHUB_EVENT_PATH: join(dir, 'event.json') });
  }
  try {
    return await new Promise((resolve) => execFile('node', ['scripts/claims.mjs'], { env }, (err, stdout, stderr) => resolve({ code: err?.code || 0, stdout, stderr })));
  } finally {
    server.close();
  }
}
const issue = (n, extra = {}) => ({ number: n, state: 'open', title: `Write an entry: Topic ${n}`, labels: [{ name: 'entry' }], ...extra });
const said = (w, n) => (w.comments[n] || []).map((c) => c.body).join('\n');
const commentEvent = (n, login, body, assoc = 'NONE') => ({ issue: { ...issue(n), labels: [] }, comment: { body, user: { login, type: 'User' }, author_association: assoc } });

test('a claim is recorded, a third is refused, a held issue is refused, /unclaim releases', async () => {
  const w = world();
  for (const n of [1, 2, 3]) w.issues[n] = issue(n);
  const T = '2026-12-07T10:00:00.000Z';
  let r = await run(w, { now: T, event: commentEvent(1, 'ann', '/claim') });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(w.issues[1].labels.some((l) => l.name === 'claimed'));
  assert.match(said(w, 1), /claimed by ann until \*\*2026-12-08 10:00 UTC\*\*/);
  await run(w, { now: T, event: commentEvent(2, 'ann', "I'd like to work on this") });
  assert.match(said(w, 2), /Sounds like you want to work on this/);
  await run(w, { now: T, event: commentEvent(3, 'ann', '/claim') });
  assert.match(said(w, 3), /already hold 2 open claims \(#1, #2\)/);
  assert.ok(!w.issues[3].labels.some((l) => l.name === 'claimed'));
  await run(w, { now: T, event: commentEvent(1, 'bob', '/claim') });
  assert.match(said(w, 1), /already claimed by ann/);
  await run(w, { now: T, event: commentEvent(1, 'ann', '/unclaim') });
  assert.ok(!w.issues[1].labels.some((l) => l.name === 'claimed'));
  assert.match(said(w, 1), /Released/);
  // Maintainers have no limit.
  await run(w, { now: T, event: commentEvent(3, 'sophie', '/claim', 'OWNER') });
  assert.match(said(w, 3), /claimed by sophie/);
});

test('claims lapse after 24 hours without a PR, survive with one, and competing PRs are flagged', async () => {
  const w = world();
  const T0 = '2026-12-07T10:00:00.000Z';
  w.issues[1] = issue(1, { labels: [{ name: 'claimed' }] });
  w.issues[2] = issue(2, { labels: [{ name: 'claimed' }] });
  w.comments[1] = [{ user: BOT, body: claimMarker('ann', T0) }];
  w.comments[2] = [{ user: BOT, body: claimMarker('cat', T0) }];
  w.prs = [
    { number: 10, state: 'open', title: 'Add entry', body: 'Closes #2', user: { login: 'cat' }, author_association: 'CONTRIBUTOR', created_at: '2026-12-07T12:00:00Z', labels: [] },
    { number: 11, state: 'open', title: 'Topic 2 entry', body: 'Closes #2', user: { login: 'dan' }, author_association: 'CONTRIBUTOR', created_at: '2026-12-07T13:00:00Z', labels: [] },
  ];
  // 12 hours on: nothing lapses, the competing PR is flagged once.
  await run(w, { now: '2026-12-07T22:00:00.000Z' });
  assert.ok(w.issues[1].labels.some((l) => l.name === 'claimed'));
  assert.ok(w.prs[1].labels.some((l) => l.name === 'competing-pr'));
  assert.match(said(w, 11), /#2 was claimed by cat/);
  const flagged = said(w, 11);
  // 25 hours on: ann's claim lapses; cat's survives thanks to PR #10.
  await run(w, { now: '2026-12-08T11:00:00.000Z' });
  assert.ok(!w.issues[1].labels.some((l) => l.name === 'claimed'));
  assert.match(said(w, 1), /claim by ann lapsed after 24 hours/);
  assert.ok(w.issues[2].labels.some((l) => l.name === 'claimed'));
  assert.equal(said(w, 11), flagged, 'flagged only once');
});

test('pull requests with unaddressed requested changes are warned, then closed after 24 hours', async () => {
  const w = world();
  const pr = (n, extra) => ({ number: n, state: 'open', title: 't', body: '', user: { login: 'eve' }, author_association: 'CONTRIBUTOR', created_at: '2026-12-06T00:00:00Z', labels: [], ...extra });
  w.prs = [
    pr(20, {}), // changes requested, nothing since
    pr(21, {}), // changes requested, then a commit
    pr(22, { labels: [{ name: 'needs-disclosure' }] }), // the robot's requirement, unmet
    pr(23, { author_association: 'OWNER', labels: [{ name: 'needs-self-review' }] }), // a maintainer's: never closed
  ];
  const review = { id: 99, user: { login: 'sophie' }, author_association: 'OWNER', state: 'CHANGES_REQUESTED', submitted_at: '2026-12-07T10:00:00Z' };
  w.reviews[20] = [review];
  w.reviews[21] = [review];
  w.commits[20] = [{ commit: { committer: { date: '2026-12-07T09:00:00Z' } } }];
  w.commits[21] = [{ commit: { committer: { date: '2026-12-07T15:00:00Z' } } }];
  w.events[22] = [{ event: 'labeled', label: { name: 'needs-disclosure' }, created_at: '2026-12-07T10:00:00Z' }];
  w.events[23] = [{ event: 'labeled', label: { name: 'needs-self-review' }, created_at: '2026-12-01T10:00:00Z' }];

  await run(w, { now: '2026-12-07T20:00:00.000Z' });
  assert.match(said(w, 20), /Push a commit that addresses them by \*\*2026-12-08 10:00 UTC\*\*/);
  assert.equal(w.prs[0].state, 'open');
  await run(w, { now: '2026-12-07T21:00:00.000Z' });
  assert.equal(said(w, 20).match(/Push a commit/g).length, 1, 'one notice per review');

  await run(w, { now: '2026-12-08T11:00:00.000Z' });
  assert.equal(w.prs[0].state, 'closed');
  assert.match(said(w, 20), /Closing this pull request: the changes sophie requested/);
  assert.equal(w.prs[1].state, 'open', 'a commit after the review counts as addressing it');
  assert.equal(w.prs[2].state, 'closed');
  assert.match(said(w, 22), /AI disclosure is still missing/);
  assert.equal(w.prs[3].state, 'open', "maintainers' PRs are never closed");
});

test('comments from bots and comments on closed issues are ignored', async () => {
  const w = world();
  w.issues[1] = issue(1);
  await run(w, { now: '2026-12-07T10:00:00.000Z', event: { issue: { ...issue(1), labels: [] }, comment: { body: '/claim', user: BOT } } });
  await run(w, { now: '2026-12-07T10:00:00.000Z', event: { issue: { ...issue(1), state: 'closed', labels: [] }, comment: { body: '/claim', user: { login: 'ann' } } } });
  assert.equal(said(w, 1), '');
});
