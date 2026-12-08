// Claims on issues, and stale pull requests: the rules, shared by the claims bot
// (scripts/claims.mjs) and the contributors page. No dependencies: privileged jobs import it
// without npm install.

export const CLAIM_TTL_HOURS = 24; // a claim lapses this long after it was made, without a PR
export const MAX_CLAIMS = 2; // open claims per account (maintainers aren't limited)
export const STALE_PR_HOURS = 24; // requested changes left unaddressed this long close the PR
export const STALE_LABELS = ['needs-disclosure', 'needs-self-review']; // requirements the robot asks for
export const UNCLAIMABLE = new Set(['rfc', 'digest', 'discussion']); // nothing to "work on"
export const MAINTAINERS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);

// Natural-language claims: "I'd like to work on this", "can I take this?", "we're working on it"…
export const CLAIM_RE =
  /\b(work on (this|it)|take (this|it)( on)?|pick (this|it) up|assign (it to )?me|assigned to me|i'?ll (do|write|handle|take|work)|i (would|'d) like to (work|contribute|write|take)|can i (work|take|do)|(i'?m|i am|we'?re|we are|are) (now )?working on (this|it)|(would )?love to (contribute|work on|help with|take)|('ll|will) open (a|the) (pr|pull request)|happy to (help|work) (with|on) (this|it)|teaming up on)\b/i;
export const LINK_RE = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+#(\d+)/gi;

/** What a comment asks: 'claim' (/claim), 'unclaim' (/unclaim), 'natural' (a claim in words) or null. */
export function claimIntent(body) {
  const text = String(body || '').replace(/```[\s\S]*?```/g, '').replace(/^>.*$/gm, '');
  const cmd = /^[ \t]*\/(claim|unclaim)\b/im.exec(text);
  if (cmd) return cmd[1].toLowerCase();
  return CLAIM_RE.test(text) ? 'natural' : null;
}

export const claimMarker = (login, at) => `<!-- claim:${login}:${at} -->`;
export const releaseMarker = (login, at, why) => `<!-- claim-release:${login}:${at}:${why} -->`;

/** The current claim on an issue, from the bot's markers in its comments: { login, at } or null. */
export function currentClaim(comments) {
  let current = null;
  for (const c of comments) {
    if (!c.user || !/\[bot\]$/.test(c.user.login)) continue;
    for (const m of String(c.body || '').matchAll(/<!-- claim(-release)?:([\w-]+):([0-9TZ:.-]+)(?::[\w-]+)? -->/g)) {
      if (m[1]) {
        if (current && current.login.toLowerCase() === m[2].toLowerCase()) current = null;
      } else current = { login: m[2], at: m[3] };
    }
  }
  return current;
}

/** Issue numbers a PR says it closes. */
export function linkedIssues(body) {
  return [...String(body || '').matchAll(LINK_RE)].map((m) => Number(m[1]));
}

export const hoursBetween = (a, b) => (new Date(b) - new Date(a)) / 3.6e6;
