// Merge every open content-lane pull request whose CI passed and that a maintainer approved.
//
// Runs from .github/workflows/automerge.yml with write access: after each CI run,
// every 15 minutes, and on demand. Each run sweeps ALL open PRs rather than only the
// one that triggered it, because GitHub cancels queued runs in a concurrency group
// during bursts; a sweep makes any cancelled run harmless.
//
// It runs the code on main (never a PR's code), installs nothing, decides the lane
// from the GitHub API's list of changed files, and merges only the exact commit
// whose `check` job passed.
//
// A content-lane PR also needs an approving review of that exact commit from someone with
// write access (see `approved` below). An approval is a separate event from CI, so the
// 15-minute schedule is what picks up a freshly approved PR.
//
// Every content-lane PR must also carry the AI disclosure from the PR template (which AI
// tools, and how much a person supervised them); see scripts/lib/disclosure.mjs. A PR
// without it gets the `needs-disclosure` label and one comment, and is merged once its
// description is fixed.
//
// It must also carry a self-review: the grade-article and/or grade-demo report for what it
// adds (scripts/lib/selfreview.mjs). Missing or inconsistent ones get `needs-self-review`.
//
// Inputs (environment): GITHUB_TOKEN, GITHUB_REPOSITORY, SITE_URL (optional), MAX_MERGES (optional)

import { classifyPR } from './lib/rules.mjs';
import { client } from './lib/github.mjs';
import { parseDisclosure, DISCLOSURE_TEMPLATE } from './lib/disclosure.mjs';
import { checkSelfReview, RUBRICS } from './lib/selfreview.mjs';

const gh = client();
const [OWNER, NAME] = gh.repo.split('/');
const SITE_URL = (process.env.SITE_URL || `https://${OWNER.toLowerCase()}.github.io/${NAME}/`).replace(/\/?$/, '/');
const MAX_MERGES = Number(process.env.MAX_MERGES || 25);
const SKIP_LABELS = new Set(['no-automerge', 'needs-review']);
const log = (...a) => console.log(...a);
const clean = (s) => String(s).replace(/[\r\n]/g, ' ').slice(0, 300);
const comment = (n, body) => gh.request('POST', `/repos/{repo}/issues/${n}/comments`, { body });
const addLabel = (n, name) => gh.request('POST', `/repos/{repo}/issues/${n}/labels`, { labels: [name] });
const removeLabel = (n, name) => gh.request('DELETE', `/repos/{repo}/issues/${n}/labels/${encodeURIComponent(name)}`);

/** Did the `check` job from GitHub Actions pass on exactly this commit? */
async function ciPassed(sha) {
  const res = await gh.request('GET', `/repos/{repo}/commits/${sha}/check-runs?check_name=check&filter=latest&per_page=20`);
  if (!res.ok) return false;
  const runs = (res.data.check_runs || []).filter((r) => r.app?.slug === 'github-actions');
  return runs.length > 0 && runs.every((r) => r.status === 'completed' && r.conclusion === 'success');
}

// People with write access to the repository. Their reviews count, and their own PRs need no
// approval: they could merge them by hand, and GitHub won't let anyone approve their own PR.
const MAINTAINERS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);

/**
 * Has a maintainer approved exactly this commit, with no maintainer's changes request
 * outstanding? Each reviewer's latest APPROVED / CHANGES_REQUESTED / DISMISSED review
 * counts; plain comments don't change it. An approval of an older commit doesn't count,
 * so pushing new commits after an approval needs a new one.
 */
async function approved(pr) {
  if (MAINTAINERS.has(pr.author_association)) return true;
  const reviews = await gh.paginate(`/repos/{repo}/pulls/${pr.number}/reviews`, 1000);
  const latest = new Map();
  for (const r of reviews) {
    if (!r.user || r.user.login === pr.user?.login) continue;
    if (!MAINTAINERS.has(r.author_association)) continue;
    if (!['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(r.state)) continue;
    latest.set(r.user.login, r); // the API lists reviews oldest first
  }
  const states = [...latest.values()];
  if (states.some((r) => r.state === 'CHANGES_REQUESTED')) return false;
  return states.some((r) => r.state === 'APPROVED' && r.commit_id === pr.head.sha);
}

async function handle(pr) {
  const n = pr.number;
  const labels = new Set(pr.labels.map((l) => l.name));
  if (pr.draft || pr.base.ref !== pr.base.repo.default_branch) return 'skipped';
  if ([...labels].some((l) => SKIP_LABELS.has(l))) return 'skipped';
  if (!(await ciPassed(pr.head.sha))) return 'waiting';

  const files = await gh.paginate(`/repos/{repo}/pulls/${n}/files`, 3000);
  const lane = classifyPR(files.map((f) => ({ filename: f.filename, status: f.status })));

  if (lane.lane !== 'content') {
    log(`#${n}: engine lane`);
    await addLabel(n, 'needs-review');
    await comment(
      n,
      `🤖 Thanks! This pull request can't be merged automatically, so it will wait for a human maintainer.\n\n` +
        lane.reasons.slice(0, 15).map((r) => `- ${clean(r)}`).join('\n') +
        (lane.reasons.length > 15 ? `\n- …and ${lane.reasons.length - 15} more.` : '') +
        `\n\nAutomatic merges only **add new files to a single \`entries/<slug>/\` folder**. ` +
        `If you meant to add an entry, a demo or a translation, see [CONTRIBUTING.md](https://github.com/${gh.repo}/blob/main/CONTRIBUTING.md).`,
    );
    return 'engine';
  }

  // Wait for GitHub to compute mergeability.
  let state = pr;
  for (let i = 0; i < 6 && (state.mergeable === null || state.mergeable === undefined); i++) {
    await new Promise((r) => setTimeout(r, 3000));
    state = (await gh.request('GET', `/repos/{repo}/pulls/${n}`)).data;
  }
  if (state.head.sha !== pr.head.sha) return 'waiting'; // updated meanwhile; the next run handles it
  if (state.mergeable === false) {
    if (!labels.has('merge-conflict')) {
      await addLabel(n, 'merge-conflict');
      await comment(
        n,
        `🤖 This pull request conflicts with \`main\`, most likely because \`entries/${lane.slug}/\` already has a file with the same name. Pick another entry from the [wanted list](${SITE_URL}wanted/) or add something it is missing.`,
      );
    }
    return 'conflict';
  }
  if (labels.has('merge-conflict')) await removeLabel(n, 'merge-conflict');

  // Maintainers disclose supervision and tools but not their prompts.
  const disclosure = parseDisclosure(pr.body, { requirePrompt: !MAINTAINERS.has(pr.author_association) });
  if (!disclosure.ok) {
    if (!labels.has('needs-disclosure')) {
      await addLabel(n, 'needs-disclosure');
      await comment(
        n,
        `🤖 Thanks! Before this can be merged, the description needs the **AI disclosure**: how much a person supervised the work, which AI tools were used, if any, and the original prompt that started it. ` +
          `Edit the pull request description and add this block, with exactly one box ticked:\n\n` +
          '```markdown\n' + DISCLOSURE_TEMPLATE + '\n```' +
          `\n\nAI-written contributions are welcome here; the disclosure just has to be honest. ` +
          `Nothing else needs to change: the next check picks up the edit. **If it's still missing 24 hours after this comment, the pull request is closed automatically**; you can open a new one with the disclosure. See [CONTRIBUTING.md](https://github.com/${gh.repo}/blob/main/CONTRIBUTING.md#ai-disclosure-required).`,
      );
    }
    return 'needs-disclosure';
  }
  if (labels.has('needs-disclosure')) await removeLabel(n, 'needs-disclosure');

  const review = checkSelfReview(pr.body, files.map((f) => f.filename));
  if (!review.ok) {
    if (!labels.has('needs-self-review')) {
      await addLabel(n, 'needs-self-review');
      const how = review.required
        .map((k) => `- run the \`${RUBRICS[k].skill}\` skill and paste its whole "${RUBRICS[k].heading}" report`)
        .join('\n');
      await comment(
        n,
        `🤖 Thanks! Before this can be merged, the description needs a **self-review**: the grade report from the house grading skill, run on this PR's files before review.\n\n` +
          `${how}\n\n` +
          `What's missing now:\n${review.problems.map((p) => `- ${p}`).join('\n')}\n\n` +
          `The skills are in [\`.agents/skills/\`](https://github.com/${gh.repo}/tree/main/.agents/skills). An honest "needs work" is fine to report, but fixing what the grade finds before review is quicker for everyone. ` +
          `Editing the description is enough: the next check picks up the change. **If it's still missing 24 hours after this comment, the pull request is closed automatically**; you can open a new one with the report. See [CONTRIBUTING.md](https://github.com/${gh.repo}/blob/main/CONTRIBUTING.md#self-review-required).`,
      );
    }
    return 'needs-self-review';
  }
  if (labels.has('needs-self-review')) await removeLabel(n, 'needs-self-review');
  if (!(await approved(pr))) return 'awaiting-approval';

  const merge = await gh.request('PUT', `/repos/{repo}/pulls/${n}/merge`, {
    sha: pr.head.sha, // only merge exactly what CI checked
    merge_method: 'squash',
    commit_title: `entries/${lane.slug}: ${files.map((f) => f.filename.split('/')[2]).join(', ')} (#${n})`,
    commit_message: 'Merged automatically by the content lane.',
  });
  if (!merge.ok) {
    log(`#${n}: merge failed: ${merge.status} ${JSON.stringify(merge.data)}`);
    return merge.status === 405 || merge.status === 409 ? 'waiting' : 'failed';
  }
  log(`#${n}: merged as ${merge.data.sha}`);
  await comment(
    n,
    `🤖 Merged automatically. It will be live at ${SITE_URL}entries/${lane.slug}/ in a few minutes.\n\nThis repository is an open experiment in machine-written, machine-merged content; see the [about page](${SITE_URL}about/).`,
  );
  return 'merged';
}

// Oldest first, so a burst is merged in the order it arrived.
const open = await gh.paginate('/repos/{repo}/pulls?state=open&sort=created&direction=asc', 1000);
const tally = {};
let merged = 0;
for (const pr of open) {
  if (merged >= MAX_MERGES) {
    log(`Reached ${MAX_MERGES} merges in this run; the next run continues.`);
    break;
  }
  let result;
  try {
    result = await handle(pr);
  } catch (e) {
    result = 'failed';
    log(`#${pr.number}: ${e.message}`);
  }
  tally[result] = (tally[result] || 0) + 1;
  if (result === 'merged') merged++;
}
log(`Open PRs: ${open.length}. ${JSON.stringify(tally)}`);

// Merges made with GITHUB_TOKEN don't trigger push workflows, so start the deploy and issue bot.
if (merged) {
  const ref = open[0]?.base.repo.default_branch || 'main';
  for (const wf of ['deploy.yml', 'issues.yml']) {
    const res = await gh.request('POST', `/repos/{repo}/actions/workflows/${wf}/dispatches`, { ref });
    log(`dispatch ${wf}: ${res.status}`);
  }
}
if (tally.failed) process.exitCode = 1;
