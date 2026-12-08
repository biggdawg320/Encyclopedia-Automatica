// The claims bot: issue claims with limits and a 24-hour expiry, and closing pull requests
// whose requested changes go unaddressed for 24 hours.
//
// Claims
// - "/claim" in a comment on an open issue, or a claim in words ("I'd like to work on this"),
//   records a claim: the `claimed` label and a bot comment saying until when.
// - An account can hold at most 2 open claims (maintainers aren't limited). A claim on an
//   issue someone else holds is refused with a note. "/unclaim" releases one.
// - A claim lapses 24 hours after it was made unless the claimer has opened a pull request
//   that says "Closes #N" (or whose title names the issue's topic). The issue is then free.
// - A pull request from someone else for an issue with a live claim gets `competing-pr`.
//
// Stale pull requests (not maintainers')
// - A maintainer requested changes and no commit has been pushed since: a notice is posted,
//   and 24 hours after the review the pull request is closed.
// - It has carried `needs-disclosure` or `needs-self-review` (the robot's requirements) for
//   24 hours: it is closed.
//
// Security: runs from main (issue_comment, schedule and workflow_dispatch always use the
// default branch), runs no PR code, and only reads comments as data. No dependencies.
//
// Inputs (environment): GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_EVENT_NAME, GITHUB_EVENT_PATH,
// CLAIMS_NOW (tests), DRY_RUN=1 (log instead of acting).

import { readFileSync } from 'node:fs';
import { client } from './lib/github.mjs';
import {
  CLAIM_TTL_HOURS,
  MAINTAINERS,
  MAX_CLAIMS,
  STALE_LABELS,
  STALE_PR_HOURS,
  UNCLAIMABLE,
  claimIntent,
  claimMarker,
  currentClaim,
  hoursBetween,
  linkedIssues,
  releaseMarker,
} from './lib/claims.mjs';

const gh = client();
const now = () => process.env.CLAIMS_NOW || new Date().toISOString();
const DRY = process.env.DRY_RUN === '1';
const log = (...a) => console.log(...a);
const isBot = (u) => !u || u.type === 'Bot' || /\[bot\]$/.test(u.login);
const fmt = (iso) => new Date(iso).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
const plus = (iso, h) => new Date(new Date(iso).getTime() + h * 3.6e6).toISOString();
const topic = (title) => String(title || '').replace(/^[^:]*:\s*/, '').trim().toLowerCase();

async function call(method, path, body) {
  if (DRY && method !== 'GET') {
    log(`[dry run] ${method} ${path}${body ? ` ${JSON.stringify(body).slice(0, 160)}` : ''}`);
    return { ok: true, data: {} };
  }
  const res = await gh.request(method, path, body);
  if (!res.ok && method !== 'GET' && res.status !== 404 && res.status !== 422) throw new Error(`${method} ${path}: ${res.status}`);
  return res;
}
const comment = (n, body) => call('POST', `/repos/{repo}/issues/${n}/comments`, { body });
const addLabel = (n, name) => call('POST', `/repos/{repo}/issues/${n}/labels`, { labels: [name] });
const removeLabel = (n, name) => call('DELETE', `/repos/{repo}/issues/${n}/labels/${encodeURIComponent(name)}`);
const assign = (n, login) => call('POST', `/repos/{repo}/issues/${n}/assignees`, { assignees: [login] });
const unassign = (n, login) => call('DELETE', `/repos/{repo}/issues/${n}/assignees`, { assignees: [login] });

/** Every open issue with a live claim, and who holds it. */
async function liveClaims() {
  const issues = (await gh.paginate('/repos/{repo}/issues?state=open&labels=claimed', 1000)).filter((i) => !i.pull_request);
  const out = [];
  for (const issue of issues) {
    const claim = currentClaim(await gh.paginate(`/repos/{repo}/issues/${issue.number}/comments`, 1000));
    if (claim) out.push({ issue, claim });
  }
  return out;
}

/** Does this PR answer this issue? It says "Closes #N", or its title names the issue's topic. */
function answers(pr, issue) {
  if (linkedIssues(pr.body).includes(issue.number)) return true;
  const t = topic(issue.title);
  return t.length > 3 && String(pr.title || '').toLowerCase().includes(t);
}

// ---------------------------------------------------------------------------
// A new comment on an issue
// ---------------------------------------------------------------------------
async function onComment(event) {
  const { comment: c, issue } = event;
  if (!c || !issue || issue.pull_request || issue.state !== 'open' || isBot(c.user)) return;
  const intent = claimIntent(c.body);
  if (!intent) return;
  const login = c.user.login;
  const n = issue.number;
  const labels = new Set((issue.labels || []).map((l) => l.name));
  const comments = await gh.paginate(`/repos/{repo}/issues/${n}/comments`, 1000);
  const claim = currentClaim(comments);
  const mine = claim && claim.login.toLowerCase() === login.toLowerCase();

  if (intent === 'unclaim') {
    if (!mine) return;
    await removeLabel(n, 'claimed');
    await unassign(n, login);
    await comment(n, `${releaseMarker(login, now(), 'released')}🤖 Released. This issue is free for anyone to take.`);
    log(`#${n}: ${login} released their claim`);
    return;
  }
  if ([...labels].some((l) => UNCLAIMABLE.has(l))) return; // nothing to claim in a discussion
  if (mine) return; // already theirs; claiming again doesn't extend it

  const isMaintainer = MAINTAINERS.has(c.author_association);
  if (claim && hoursBetween(claim.at, now()) < CLAIM_TTL_HOURS) {
    await comment(
      n,
      `🤖 Thanks for offering! This issue is already claimed by ${claim.login} until ${fmt(plus(claim.at, CLAIM_TTL_HOURS))}. If no pull request arrives by then, it will be free to claim again. In the meantime, [plenty of other issues](https://github.com/${gh.repo}/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22+-label%3Aclaimed) are open.`,
    );
    log(`#${n}: ${login} tried to claim, held by ${claim.login}`);
    return;
  }
  if (!isMaintainer) {
    const held = (await liveClaims()).filter((x) => x.claim.login.toLowerCase() === login.toLowerCase() && hoursBetween(x.claim.at, now()) < CLAIM_TTL_HOURS);
    if (held.length >= MAX_CLAIMS) {
      await comment(
        n,
        `🤖 Thanks! You already hold ${held.length} open claims (${held.map((x) => `#${x.issue.number}`).join(', ')}), the most an account can have at once. Open a pull request for one of them, or comment \`/unclaim\` on one, and then claim this one.`,
      );
      log(`#${n}: ${login} is at the claim limit`);
      return;
    }
  }
  const at = now();
  await addLabel(n, 'claimed');
  await assign(n, login); // works for collaborators; for others the label and comment are the record
  await comment(
    n,
    `${claimMarker(login, at)}🤖 ${intent === 'natural' ? 'Sounds like you want to work on this, so ' : ''}${intent === 'natural' ? 'it' : 'This issue'} is now claimed by ${login} until **${fmt(plus(at, CLAIM_TTL_HOURS))}**. ` +
      `Open a pull request that says \`Closes #${n}\` before then to keep it; otherwise the claim lapses and the issue is free again. ` +
      `Comment \`/unclaim\` to release it sooner. (Each account can hold ${MAX_CLAIMS} claims at a time.)`,
  );
  log(`#${n}: claimed by ${login}`);
}

// ---------------------------------------------------------------------------
// The hourly sweep
// ---------------------------------------------------------------------------
async function sweep() {
  const prs = await gh.paginate('/repos/{repo}/pulls?state=all&sort=updated&direction=desc', 300);
  const openPRs = prs.filter((p) => p.state === 'open');

  // Claims: lapse, or note a competing pull request.
  for (const { issue, claim } of await liveClaims()) {
    const n = issue.number;
    const byClaimer = prs.filter((p) => p.user?.login.toLowerCase() === claim.login.toLowerCase() && p.created_at >= claim.at && (p.state === 'open' || p.merged_at) && answers(p, issue));
    if (!byClaimer.length && hoursBetween(claim.at, now()) >= CLAIM_TTL_HOURS) {
      await removeLabel(n, 'claimed');
      await unassign(n, claim.login);
      await comment(n, `${releaseMarker(claim.login, now(), 'expired')}🤖 The claim by ${claim.login} lapsed after ${CLAIM_TTL_HOURS} hours without a pull request. This issue is free for anyone to take: comment \`/claim\`.`);
      log(`#${n}: claim by ${claim.login} expired`);
      continue;
    }
    if (hoursBetween(claim.at, now()) >= CLAIM_TTL_HOURS && byClaimer.length) continue; // kept by their PR
    for (const p of openPRs) {
      if (p.user?.login.toLowerCase() === claim.login.toLowerCase() || isBot(p.user) || p.created_at < claim.at) continue;
      if (!answers(p, issue) || (p.labels || []).some((l) => l.name === 'competing-pr')) continue;
      await addLabel(p.number, 'competing-pr');
      await comment(
        p.number,
        `🤖 Heads-up: #${n} was claimed by ${claim.login} at ${fmt(claim.at)}, before this pull request was opened. Both can still be reviewed; the maintainer decides. Next time, comment \`/claim\` on an issue first: an unclaimed one is a safer bet.`,
      );
      log(`#${p.number}: competing with ${claim.login}'s claim on #${n}`);
    }
  }

  // Stale pull requests.
  for (const pr of openPRs) {
    if (MAINTAINERS.has(pr.author_association) || isBot(pr.user)) continue;
    const n = pr.number;
    const labels = new Set((pr.labels || []).map((l) => l.name));
    if (labels.has('keep-open')) continue;
    let reason = null;

    // a) The robot's requirements, left unmet.
    const waiting = STALE_LABELS.filter((l) => labels.has(l));
    if (waiting.length) {
      const events = await gh.paginate(`/repos/{repo}/issues/${n}/events`, 1000);
      const since = waiting.map((l) => events.filter((e) => e.event === 'labeled' && e.label?.name === l).map((e) => e.created_at).sort().at(-1)).filter(Boolean).sort()[0];
      if (since && hoursBetween(since, now()) >= STALE_PR_HOURS) {
        reason = waiting.includes('needs-disclosure') ? 'the AI disclosure is still missing from its description' : 'the self-review (the grading skill\'s report) is still missing from its description';
      }
    }

    // b) A maintainer's requested changes, with no commit since.
    if (!reason) {
      const reviews = await gh.paginate(`/repos/{repo}/pulls/${n}/reviews`, 1000);
      const latest = new Map();
      for (const r of reviews) {
        if (!r.user || !MAINTAINERS.has(r.author_association) || r.user.login === pr.user?.login) continue;
        if (['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(r.state)) latest.set(r.user.login, r);
      }
      const asked = [...latest.values()].filter((r) => r.state === 'CHANGES_REQUESTED').sort((a, b) => a.submitted_at.localeCompare(b.submitted_at)).at(-1);
      if (asked) {
        const commits = await gh.paginate(`/repos/{repo}/pulls/${n}/commits`, 250);
        const lastCommit = commits.map((c) => c.commit?.committer?.date || c.commit?.author?.date).filter(Boolean).sort().at(-1);
        if (!lastCommit || lastCommit <= asked.submitted_at) {
          const age = hoursBetween(asked.submitted_at, now());
          if (age >= STALE_PR_HOURS) reason = `the changes ${asked.user.login} requested on ${fmt(asked.submitted_at)} haven't been addressed (no commits since)`;
          else {
            const comments = await gh.paginate(`/repos/{repo}/issues/${n}/comments`, 1000);
            const mark = `<!-- stale-notice:${asked.id} -->`;
            if (!comments.some((c) => (c.body || '').includes(mark))) {
              await comment(n, `${mark}🤖 Changes were requested on this pull request. Push a commit that addresses them by **${fmt(plus(asked.submitted_at, STALE_PR_HOURS))}**, or it will be closed automatically. (Questions about the review are welcome here in the meantime.)`);
              log(`#${n}: stale notice posted`);
            }
          }
        }
      }
    }

    if (reason) {
      await comment(n, `🤖 Closing this pull request: ${reason}, ${STALE_PR_HOURS} hours on. Thank you for the work so far. You're welcome to open a new pull request with the changes, or ask here and a maintainer can reopen this one.`);
      await addLabel(n, 'closed-stale');
      await call('PATCH', `/repos/{repo}/pulls/${n}`, { state: 'closed' });
      log(`#${n}: closed as stale (${reason})`);
    }
  }
}

async function main() {
  if (process.env.GITHUB_EVENT_NAME === 'issue_comment' && process.env.GITHUB_EVENT_PATH) {
    await onComment(JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')));
  }
  await sweep();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
