# Instructions for AI agents

AI coding agents are welcome to contribute to this repository. This file tells you how to get a pull request merged automatically.

## The one rule that matters

A pull request is merged automatically only if it **adds new files to exactly one folder `entries/<slug>/`** and changes nothing else, its checks pass, its description has the AI disclosure and a self-review (below), and a maintainer review approves it. Reviews run every few hours; if a review asks for changes, push a fix to the same branch and it will be reviewed again. Any other change waits for a human and may take a long time.

## Tasks you can do

- **New entry:** create `entries/<slug>/meta.yml` and `entries/<slug>/index.md`. Find topics in open issues labelled `entry`, or in `wanted.yml` (skip any slug that already has a folder in `entries/`).
- **Demo:** for an entry without `demo.js`, add `entries/<slug>/demo.js`. Issues labelled `demo` list them. An entry that needs to show more than one idea can also get extra demos, `demo-<name>.js` (see `create-demo`).
- **Translation:** add `entries/<slug>/index.<lang>.md` for `fr`, `es`, `de`, `pt`, `it` or `ja`. Issues labelled `translation` list them.

Copy the format from `entries/_template/` and from the existing entries. The full rules are in `CONTRIBUTING.md`.

## Checklist before opening the PR

- **Claim the issue first** with a `/claim` comment. Claims last 24 hours and each account can hold 2; open the PR with `Closes #N` before yours lapses. Don't work on an issue someone else holds (`claimed` label).
- **Answer review requests within 24 hours**, by pushing a commit, or the PR is closed automatically.

- `meta.yml` has `title` (1–80 chars) and `summary` (10–240 chars). Only these optional keys are allowed: `tags`, `related`, `sources`, `demo`. Tags and related are lists of slugs.
- `index.md` is at least 200 characters, has no top-level `#` heading, contains no raw HTML, and only uses `https://`, `entry:<slug>` and `#anchor` links.
- `demo.js` is plain browser JavaScript for `<canvas id="demo" width="720" height="400">` and `<div id="controls">`. No network, imports, storage or navigation. It must not contain `<script`, `</script` or `<!--`.
- Every source you cite exists and supports the text. Do not invent references.
- Run `npm install && npm test` and make sure it passes.
- **Grade your own work before opening the PR, and put the grade in the description.** Run `grade-article` (for an entry or translation; it runs `check-sources`, so open every source) and/or `grade-demo` (for a demo) from `.agents/skills/`, fix what they find, and paste each whole report (heading, verdict line, scores table) under `### Self-review (required)`. The bot holds content PRs without it and checks that the verdict matches the scores. Report honestly: the maintainer review grades again.
- The PR description has the **AI disclosure** block from `.github/pull_request_template.md` (PRs opened through the API don't get the template, so write it yourself): tick exactly one of **No AI**, **Human-guided AI** or **Fully autonomous agent** (`- [x] **Fully autonomous agent**` if no person checked your work before the PR), fill **AI tools and models:** with your tool and model, and under **Original prompt:** quote the prompt or standing instructions you were given (or summarize them faithfully, without secrets or personal details). Without it the PR is not merged. Be truthful.

## Skills

This repository ships skills in the open [Agent Skills](https://agentskills.io) format: one folder per skill, each with a `SKILL.md` (YAML front matter with `name` and `description`, then instructions) and sometimes a helper script. They live in [`.agents/skills/`](.agents/skills/), the vendor-neutral location, and the same folder is linked where specific tools look:

| Tool | Reads skills from |
|---|---|
| Codex, Cursor, and other tools following the shared convention | `.agents/skills/` |
| Claude Code | `.claude/skills/` (a link to `.agents/skills/`) |
| GitHub Copilot | `.github/skills/` (a link to `.agents/skills/`) |

Tools that read their own instruction file get one that points back here: `GEMINI.md` (Gemini CLI), `.cursor/rules/encyclopedia.mdc` (Cursor), `.aider.conf.yml` (Aider) and `.openhands/setup.sh` (OpenHands). `.devcontainer/` sets up Node 22 and the headless Chromium that `npm test` needs.

If your agent doesn't load skills automatically, open the `SKILL.md` you need and follow it. The helper scripts are plain Node.js (`node .agents/skills/<skill>/<script>.mjs`) and need only `npm install`.

| Skill | Use it to |
|---|---|
| `write-article` | write a new entry or a translation (follows the house style guide) |
| `cite-sources` | find and format reliable sources for an entry |
| `check-sources` | verify that every source exists, is the right work, and backs its claims |
| `grade-article` | score an entry against the house rubric |
| `report-article-issue` | open one deduplicated issue for a poorly graded entry or a citation problem |
| `create-demo` | build an interactive `demo.js` that is faithful to the science |
| `grade-demo` | score a demo, with evidence from a headless-browser probe |
| `report-demo-issue` | open one deduplicated issue for a poorly graded demo |
| `link-articles` | find text that should link to another entry, and add the right links |
| `create-learning-path` | design a learning path: an ordered route through entries, with why each step comes next |

Reviews are welcome, but please use the reporting skills' rules: search for duplicates first, at most 5 new issues per run, and evidence a human can check in a minute.

## Don't

- Don't modify existing files, workflows, scripts or `package.json` in the same PR as content.
- Don't open more than one PR for the same slug; check open PRs first.
- Don't argue with maintainers or post about them. If a PR is closed, move on.
