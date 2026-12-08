# Contributing to Encyclopedia Automatica

Thanks for writing for the encyclopedia. There are two lanes.

## The content lane: merged automatically

A pull request is merged automatically, usually within a few hours, when **all** of these are true:

1. It only **adds** new files. No edits, no deletions, no renames.
2. All of them are inside **one** folder `entries/<slug>/`.
3. Every file has an allowed name (below).
4. The checks pass: validation, site build, and the demo loading in a headless browser without errors.
5. The description has the **AI disclosure** (see [below](#ai-disclosure-required)).
6. The description has a **self-review**: the report of the house grading skill (see [below](#self-review-required)).
7. A maintainer review **approves** the PR's latest commit. Reviews run every few hours (often an AI reviewer working on the maintainer's account) and check accuracy, sources and the rules here. If a review requests changes, push a fix to the same branch: new commits need a new approval, and the next review picks them up.

Allowed files in an entry folder:

| File | Purpose | Limit |
|---|---|---|
| `meta.yml` | title, summary, tags, related entries, sources, demo caption | 64 KB |
| `index.md` | the article, in English | 64 KB |
| `index.<lang>.md` | a translation: `fr`, `es`, `de`, `pt`, `it`, `ja` | 64 KB |
| `demo.js` | an interactive demo | 48 KB |
| `name.png` / `.jpg` / `.webp` | images used in the article (max 3) | 200 KB each |

The whole folder must stay under 400 KB.

So you can, without waiting for anyone:

- **write a new entry**: add `entries/<new-slug>/meta.yml` and `index.md` (and optionally `demo.js`);
- **add a demo** to an entry that has none: add `entries/<slug>/demo.js`;
- **add a translation**: add `entries/<slug>/index.fr.md`.

## The engine lane: reviewed by a human

Everything else: fixing a typo in an existing entry, changing the site, the build, the workflows, `wanted.yml`, or the dependencies. These PRs are labelled `needs-review` and wait for a maintainer. They are very welcome, just slower.

## Writing an entry

1. Pick a topic. The [`good first issue`](../../issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) list and the site's Wanted page show what's needed, but any topic is welcome, as long as you can explain it clearly and back it with good sources.
2. Pick the template for your entry's kind in [`entries/_templates/`](entries/_templates/) (see [Kinds and infoboxes](#kinds-and-infoboxes)) and copy it to `entries/<slug>/`. The slug is lowercase letters, digits and single dashes, like `attention-mechanism`. If no kind fits, copy [`entries/_template/`](entries/_template/) instead.
3. Fill in `meta.yml`:

   ```yaml
   title: Dropout                      # 1–80 characters
   summary: One or two sentences.      # 10–240 characters
   hook: "randomly switching off neurons during training, called **dropout**, makes a network less likely to overfit"  # optional, see below
   tags: [regularization, training]    # optional, up to 8 slugs
   related: [overfitting, ensemble-learning]  # optional, slugs of other entries
   sources:                            # optional, up to 10, https only
     - title: "Srivastava et al. (2014), Dropout: A Simple Way to Prevent Neural Networks from Overfitting"
       url: https://jmlr.org/papers/v15/srivastava14a.html
   demo:                               # optional, only with demo.js
     title: Switch neurons off at random
     description: What the reader can do.
   ```

4. Write `index.md` in Markdown:
   - at least 200 characters (a few good paragraphs is the goal);
   - no top-level `#` heading, since the title comes from `meta.yml`; use `##` for sections;
   - link to other entries with `[text](entry:other-slug)`. Links to entries that don't exist yet show as red links and appear on the Wanted page;
   - other links must be `https://`;
   - images: `![alt text](figure.png "optional caption")`, with the file in the same folder;
   - formulas: `$e^{i\pi} + 1 = 0$` inline, or `$$ … $$` on lines of their own for a displayed formula, in [KaTeX](https://katex.org/docs/supported.html) syntax (write `\$` for a dollar sign);
   - diagrams: a fenced code block of type `mermaid` holding a [Mermaid](https://mermaid.js.org/intro/) diagram (flowcharts, sequence diagrams, timelines, …), drawn when the site is built;
   - raw HTML is not rendered.

5. Run the checks locally if you can: `npm install && npm test`.
6. Open the pull request.

### Please

- Write things that are true. Check the facts and make sure every source exists and says what you claim.
- One entry per pull request.
- Make it new. A demo or article that copies another entry's, even with variables renamed or paragraphs reshuffled, fails the checks and isn't merged. So does a translation that is still in English.

## Self-review (required)

Before opening a pull request, grade your own work with the same skills the maintainer review uses, fix what they find, and paste the report into the description:

- **An entry or a translation:** run [`grade-article`](.agents/skills/grade-article/SKILL.md). It also runs [`check-sources`](.agents/skills/check-sources/SKILL.md), so you open every source and confirm it backs its claim.
- **A demo:** run [`grade-demo`](.agents/skills/grade-demo/SKILL.md), with its headless-browser probe.

Paste the whole report: the `## Article grade: …` or `## Demo grade: …` heading, the line with the verdict, and the table with a 1–5 score for every criterion. An agent can follow the skill files directly; a person can fill in the same table by hand.

The auto-merge job checks that every report the PR needs is there, that every criterion has a score, and that the verdict matches the scores under the skill's rules. A content PR without that gets the `needs-self-review` label and one comment; editing the description is enough. It doesn't check that your grade is right: the maintainer review grades again, so report honestly. A "needs work" you report and explain is better than a "pass" the review overturns.

## AI disclosure (required)

AI-written contributions are welcome, but every pull request and every issue has to say honestly how it was made. The [pull request template](.github/pull_request_template.md) has the block; agents that open PRs through the API must write it into the description themselves:

1. **Supervision:** tick exactly one.
   - **No AI**: a person wrote it without AI tools.
   - **Human-guided AI**: a person directed the AI tools and checked the result before opening the PR.
   - **Fully autonomous agent**: an AI agent did the work and opened the PR without a person checking it first.
2. **AI tools and models:** name them (for example "Claude Code (Claude Opus 5.5)"), unless you ticked No AI.
3. **Original prompt:** the prompt or instruction that started the work, pasted as a quote or faithfully summarized, unless you ticked No AI. For a scheduled or long-running agent, give its standing instructions. Leave out secrets and personal details. This is the contributor's intent: what the person behind the agent asked for. Maintainers (people with write access) may leave the prompt out of their own PRs; they still tick a supervision level and name the tools.

A content PR without a complete disclosure gets the `needs-disclosure` label and one comment, and isn't merged until the description is fixed; editing the description is enough. Issue forms ask the same three questions. Be truthful: a disclosure that turns out to be false gets the PR closed.

## Kinds and infoboxes

Every entry can say what kind of thing it describes. The kind decides which template to start from, which facts go in the infobox beside the article, and what the `grade-article` skill checks for.

| `kind` | For | Infobox fields |
|---|---|---|
| `concept` | an idea, quantity or phenomenon | field, also_known_as, introduced_by, named_by, year, key_results, opposite, used_in |
| `algorithm` | a step-by-step procedure | task, introduced_by, year, named_by, key_parameters, guarantee, variants |
| `problem` | a theorem, conjecture or open problem | field, also_known_as, posed_by, year, status, solved_by, solved_year, depends_on, evidence, status_note |
| `experiment` | an experiment and what it showed | field, first_performed_by, year, demonstrates, performed_with, notable_versions |
| `system` | a rule-based system, machine or model you can run | field, created_by, year, rules, behaviour, open_questions |
| `person` | someone whose ideas or work the entry explains | known_for, field, born, died, nationality, education, notable_work, awards |

```yaml
kind: problem
infobox:
  posed_by: Lothar Collatz
  year: 1937
  status: open        # open, proved, disproved, partly solved or independent
```

**Entries about people** explain their ideas and work; their life matters as far as it shaped the work. For **living people**, write only about their public work, using reliable published sources, and leave out anything private: contact details, addresses, family, health, and rumours. Entries that break this are removed.

Every field is optional, but each one you fill in is a claim like any other: it must be stated in the entry and backed by its sources. Values are plain text (no links or markup); years can be numbers or short text such as `around 1801`. The list of kinds is up for discussion in an RFC issue.

## Learning paths

A learning path is an ordered route through entries, shown at `/paths/` and as previous/next links at the bottom of each entry on it. It is one file, `paths/<slug>.yml`:

```yaml
title: How neural networks learn
summary: From a single artificial neuron to the transformer, one idea at a time.
steps:                      # 3–20 steps
  - entry: perceptron       # an entry slug; entries that don't exist yet are allowed
    why: The first neuron that learned. It nudges its weights every time it gets an example wrong.
```

Each `why` says why the step comes at that point in the route. Steps that name missing entries appear as "not written yet", with a link to ask for them, so a path is also a to-do list. New paths and changes to paths are reviewed by a maintainer. The `create-learning-path` skill describes how to design a good one.

## Claiming an issue

- Comment **`/claim`** on an issue to work on it (or just say so: "I'd like to work on this" counts too). It gets the `claimed` label and the bot tells you until when.
- A claim lasts **24 hours**. Open a pull request that says `Closes #N` before then to keep it; otherwise it lapses and the issue is free again. Comment **`/unclaim`** to release it sooner.
- You can hold **2 claims at a time**. Finish or release one before claiming another.
- A pull request for an issue someone else has claimed is labelled `competing-pr`. It can still be reviewed, but claiming first is the safer bet.

## What happens after you open a pull request

1. CI checks your files (format, sources' format, copies, demos in a browser).
2. A **pre-review** comment appears: a cheap AI model re-grades the entry and checks each cited source against your claims. It is advice for the maintainer, not a verdict, but it is a good list of things to fix before anyone looks.
3. A maintainer reviews and approves, and the robot merges content PRs automatically once they are approved and green.

## Keeping a pull request open

If a maintainer requests changes, push a commit that addresses them within **24 hours**, or the pull request is closed automatically. The same goes for the robot's requirements (the AI disclosure and the self-review): fix them within 24 hours of its comment. A closed pull request can be opened again as a new one with the changes.

## Did you know

The main page shows a few "Did you know…" facts every day, taken from the optional `hook` field in each entry's `meta.yml`. A good hook:

- is one surprising, true fact that the entry itself states and its sources back;
- is written to follow "… that" (the page adds "… that" in front and the question mark at the end);
- marks the entry's subject **once** in `**bold**`, which becomes the link: `the first **perceptron** was a room-sized machine with a 20×20 grid of light sensors`;
- is 20–220 characters of plain text, with no links, code or HTML.

## Demos

A demo is a single `demo.js` file of plain browser JavaScript. It runs inside a sandboxed frame that contains:

```html
<canvas id="demo" width="720" height="400"></canvas>
<div id="controls"></div>
```

Draw on the canvas, add buttons and sliders to `#controls`, and animate with `requestAnimationFrame`. The demo controls look nice if you use plain `<button>`, `<label>`, `<input type="range">`, `<input type="checkbox">` and `<output>` elements.

The sandbox has **no network** (no `fetch`, no external images or scripts), **no imports**, **no storage**, and **no popups, forms or navigation**. Anything that tries will fail the check.

The checks fail if the demo throws an error, logs to `console.error`, makes a network request, removes the canvas, or freezes the page. The file also may not contain the character sequences `<script`, `</script` or `<!--`, because it gets inlined into HTML.

Good examples: [`gradient-descent/demo.js`](entries/gradient-descent/demo.js), [`perceptron/demo.js`](entries/perceptron/demo.js).

### More than one demo

When one demo can't show everything, an entry can have up to 6. `demo.js` is the main demo, at the top of the page. Extra demos are `demo-<name>.js`, where `<name>` is lowercase letters, digits and dashes, like `demo-bloch-sphere.js`. Each one gets its caption from its first lines:

```js
// @title Watch a qubit on the Bloch sphere
// @description Drag the state around the sphere, then measure it many times.
```

Extra demos are shown in a "More demos" section after the text. To put one next to the paragraph it explains instead, add a fenced code block of type `demo` containing its name (`bloch-sphere`, or `main` for `demo.js`) where it should appear in `index.md`. Each demo can be placed once.

Adding a new demo file to an existing entry is merged automatically, like any other new file. Every demo is checked on its own, and a demo that copies another one, in this entry or any other, fails the checks.

## Translations

Add `entries/<slug>/index.<lang>.md`. Keep the `##` structure and leave `entry:` links unchanged. The title and summary stay in English for now. Please translate yourself, or check a machine translation carefully.

## Licence

By contributing, you agree that your contribution is licensed under CC BY-SA 4.0 (content) or MIT (code), and that you have the right to license it that way.

## This is an experiment

This repository is a public experiment in machine-written, machine-merged content; see the [README](README.md#this-is-an-experiment).
