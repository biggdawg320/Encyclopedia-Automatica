# Setting up the repository

A checklist for the maintainer. The safety of the auto-merge depends on several of these settings, so please don't skip the ones marked **required**.

## 1. A dedicated organization (required)

Create a new GitHub organization for the project instead of using your personal account.

All GitHub Pages sites under one account share a browser origin (`<account>.github.io`). Demos are sandboxed, but keeping the encyclopedia on its own origin means a mistake in that sandbox can never reach your other sites.

Then create a **public** repository in it:

- `encyclopedia-automatica` → the site lives at `https://<org>.github.io/encyclopedia-automatica/`, or
- `<org>.github.io` → the site lives at `https://<org>.github.io/`.

Both work; the build reads the right base path from GitHub Pages.

## 2. Push the code

```sh
git remote add origin git@github.com:<org>/<repo>.git
git push -u origin main
```

## 3. GitHub Pages (required)

**Settings → Pages → Build and deployment → Source: GitHub Actions.**

The first push runs the Deploy workflow. Add the site URL to the repository's About box.

If you later use a custom domain, also add a repository variable `SITE_URL` (Settings → Secrets and variables → Actions → Variables) with the full URL, so the merge bot's comments link to the right place.

## 4. Actions settings

**Settings → Actions → General:**

- **Workflow permissions: Read repository contents and packages permissions** (required). Every workflow asks for exactly the permissions it needs.
- **Allow GitHub Actions to create and approve pull requests: off.** The bot merges; it never approves.
- **Policies → Require actions to be pinned to a full-length commit SHA: on.** Every `uses:` in this repository is pinned already; this makes GitHub reject any change that isn't.
- **Approval for running fork pull request workflows from contributors:** choose *Require approval for first-time contributors who are new to GitHub*. Any stricter option makes every newcomer's CI wait for you, which defeats the point of the experiment. CI on fork PRs gets a read-only token and no secrets, so the main cost of this choice is Actions minutes (jobs time out after 10 minutes).

## 5. Protect `main` (required)

**Settings → Rules → Rulesets → New branch ruleset**, targeting the default branch:

- **Require a pull request before merging**, with 0 required approvals.
- **Require status checks to pass:** add `check` (the job in `CI`). Leave **Require branches to be up to date before merging** off: with it on, every merge to `main` would block the auto-merge of every other open PR until it was updated. After saving, re-open the ruleset and confirm that box is still unchecked; the form has been seen to save it as on.
- **Block force pushes** and **Restrict deletions**.
- **Bypass list:** add *Repository admin* if you want to push engine changes directly; otherwise go through PRs too.

The merge bot uses the workflow's `GITHUB_TOKEN`, which is subject to these rules, so it can only merge PRs whose CI passed.

## 6. Security features

**Settings → Advanced Security:**

- **Private vulnerability reporting: Enable.** `SECURITY.md` points reporters there.
- **Secret Protection: Enable**, then turn on **Push protection**. Both are free for public repositories and stop credentials from being committed, including by contributors.

**Settings → General:** turn on **Automatically delete head branches**.

## 7. Start the issue bot

Open **Actions → Issue bot → Run workflow** once. It creates the labels and opens the first batch of issues (at most 12 per run, and at most 30 entry, 15 demo and 15 translation issues open at a time). After that it runs every hour and after every merge.

To stop a topic from ever being suggested, close its issue; the bot never reopens a task. To add topics, edit `wanted.yml`.

## 8. Optional

- Disable Wiki and Projects so contributions go through PRs.
- Add topics such as `ai`, `machine-learning`, `encyclopedia`, `good-first-issue`, `hacktoberfest` (in October) to make the repository easier to find.
- If one account floods the repo with junk, block it at the organization level (**Organization settings → Moderation → Blocked users**), or label a PR `no-automerge` to hold it.
- Content PRs merge only after someone with write access approves their latest commit (PRs opened by someone with write access need no approval). To hold a PR, request changes or label it `no-automerge`. Content PRs whose description lacks the AI disclosure (supervision level, tools, and the original prompt, which maintainers may omit from their own PRs) are labelled `needs-disclosure` and held until it's fixed; content PRs without a complete self-review (the `grade-article` / `grade-demo` report) are labelled `needs-self-review` and held the same way.
- If a merge ever seems stuck, run **Actions → Auto-merge → Run workflow**: each run checks every open PR.

## How the lanes are enforced

| Step | Runs | Token | Trusts the PR? |
|---|---|---|---|
| `CI` (`pull_request`) | the PR's code | read-only, no secrets | yes, because it can't do anything |
| `Auto-merge` (`workflow_run`, every 15 minutes, manual) | scripts on `main`, no `npm install` | contents + PRs write | no: sweeps every open PR, re-derives each lane from the API's file list, and merges only the commit whose `check` job passed and that someone with write access approved |
| `Deploy` | `main` after merge | Pages write (deploy job only) | content is sanitized and sandboxed by the build |
| `Issue bot` | `main` | issues write | no: titles come from slugs |

If you change any of these workflows, keep that table true.

## Search engines

The build writes everything search engines and link previews need: a canonical URL, description, Open Graph and Twitter tags, and JSON-LD structured data on every page (`Article` for entries, `ItemList` for learning paths, `WebSite` with a site search for the main page), `hreflang` links between translations, `sitemap.xml` and an Atom feed (`feed.xml`). History, diff and blame pages are marked `noindex` so the machine-made views don't crowd out the entries.

On a project site (`<user>.github.io/<repo>/`), crawlers don't read a `robots.txt` inside the project, so they won't find the sitemap by themselves. Submit it once:

1. **Google Search Console:** add the URL-prefix property `https://<user>.github.io/<repo>/`, verify it (the HTML-tag method works: add the `<meta name="google-site-verification">` tag to `page()` in `scripts/build.mjs`), then submit `sitemap.xml` under *Sitemaps*.
2. **Bing Webmaster Tools:** import the site from Search Console, or add it the same way. Bing also feeds DuckDuckGo and several AI search engines.

The link preview image is `site/og.png` (1200 × 630).

## Contributors page and weekly digest

- **Contributors** (`/contributors/`, linked from Stats) is built by the deploy job from public GitHub data: each account's pull requests, time to merge, issue claims, how close the files it added are to other entries', grades received and tools named. It is `noindex`, and `optout.yml` lists accounts to leave out. The same data is published as `contributors/dossier.json`.
- **The weekly digest** (`.github/workflows/digest.yml`) posts a "This week in Encyclopedia Automatica" issue every Monday at about 8 am Toronto time, labelled `digest`, and closes the previous one. Run it by hand from the Actions tab, or preview it with `GITHUB_TOKEN=… node scripts/digest.mjs --dry-run`.

## Pre-reviews

`.github/workflows/prereview.yml` posts one advisory comment on each content pull request once its CI passes, so you can approve it quickly. It shows the AI disclosure, the contributor's self-review, a re-grade, which of the entry's claims its cited sources support or contradict (with quotes that must really appear in the source), unreadable or broken sources, the copy check and related open issues. It is updated when new commits are pushed, and it never approves or blocks anything.

**No setup needed.** It uses **GitHub Models** with the workflow's own token (`models: read`), so there is no API key to add, and the default model, `openai/gpt-4.1-mini`, is in the free low-cost tier. A pull request takes one call to grade the entry and list its claims, plus one per source. The free tier allows 150 calls a day (15 a minute, 8,000 input tokens each), so about 13–15 pull requests a day; past that, the rest are reviewed after the quota resets. Prompts are trimmed to fit the per-call limit.

Options:
- Run it by hand from **Actions → Pre-review → Run workflow** (optionally with a PR number).
- Pick another GitHub Models model with a repository **variable** `PREREVIEW_MODEL` (Settings → Secrets and variables → Actions → Variables), e.g. `openai/gpt-4.1`.
- To use Claude instead (Claude Haiku, `claude-haiku-5-5`, paid per token), add an `ANTHROPIC_API_KEY` repository **secret**; it takes over from GitHub Models when present.
- Label a pull request `no-prereview` to skip it.
