# Tech design: a personal feed on a static site

Status: implemented in this pull request · Page: `/feed/` · Owner: maintainers (engine lane)

## Summary

`/feed/` is an endless, scrollable list of entry cards, ordered for each reader by a recommendation algorithm. The site is static and its Content-Security-Policy forbids every network request, so the work is split in two:

- **At build time** the site computes everything that is the same for all readers: how similar entries are to each other, and how much each entry deserves a place before anything is known about the reader.
- **In the browser** a small ranker combines that index with what this browser remembers about the reader (what they opened, lingered on, and marked "more" or "less") and picks the next cards.

Nothing about a reader ever leaves their browser.

## Goals

1. A feed that feels personal after two or three interactions, and is still good for a first-time visitor.
2. No server, no third-party service, no network request from the page. The existing CSP (`connect-src 'none'`) stays as it is.
3. The reader can see what the feed knows about them and erase it.
4. Deterministic, unit-tested ranking: given an index, a profile and a seed, the order is fixed.
5. Give unwritten entries some of the feed's attention, since the site wants contributions.

## Non-goals

- **Collaborative filtering** ("readers of X also read Y"). There is no shared state between readers. See [Later](#later) for the batch version.
- **Following a reader across devices or browsers.**
- **Live trends.** Anything global changes only when the site is rebuilt (on every merge, and every six hours).
- **Demos playing inside cards.** Each demo needs its script hash in the page's CSP; see [Later](#later).

## Constraints

| Constraint | Consequence |
|---|---|
| GitHub Pages serves files only | All personalisation runs in the browser |
| CSP `connect-src 'none'` | No `fetch`. Data is embedded in the page as a JSON data block, as the graph does |
| CSP `script-src 'self'` plus hashes | No inline scripts. The feed is two files in `assets/` |
| Entry text is written by strangers | Cards are built with `textContent`, never `innerHTML` |
| `localStorage` can be full, blocked or edited by hand | Every read and write is guarded; a stored profile is validated field by field, and anything unexpected starts a new one |

## Architecture

```mermaid
flowchart LR
  subgraph Build["Build (GitHub Actions)"]
    E[entries/, paths/, wanted.yml, git history] --> L[scripts/lib/feed.mjs]
    L --> I[index: items, neighbours, priors, wanted]
  end
  I -->|JSON data block in /feed/| R
  subgraph Browser
    S[(localStorage: automatica-feed, automatica-read)] --> R[site/feed-rank.js]
    R --> U[site/feed.js: cards, scrolling, buttons]
    U -->|opens, time on screen, more / less| S
  end
```

| File | Role |
|---|---|
| `scripts/lib/feed.mjs` | Pure functions that build the index. No file system, no clock |
| `scripts/build.mjs` (`feedPage`) | Gathers the inputs, embeds the index, writes `/feed/` |
| `site/feed-rank.js` | The ranker. Pure, no DOM. Loaded by the page and by the unit tests |
| `site/feed.js` | The page: cards, endless scrolling, tracking what is seen, the "what it knows" panel |
| `test/feed.test.mjs` | Unit tests for the index and the ranker |

## The index (build time)

One item per entry:

| Key | Meaning |
|---|---|
| `s`, `t`, `d` | slug, title, summary |
| `h` | the "Did you know" hook, if any |
| `k`, `a`, `g` | kind label, subject area, up to 6 tags |
| `m` | number of demos |
| `n` | the day the entry was added (days since 1970), from git |
| `q` | prior, 0 to 1 |
| `r` | up to 8 most similar entries, as `[item index, similarity]` |

**Similarity** between two entries is the cosine of their TF-IDF vectors, plus editorial signals:

- The vector's terms are the words of the title (weight 3), tags (3), summary (2) and body (1). Code, formulas, link targets and stop words are dropped, and plurals folded.
- A link in the text between the two adds 0.15, a "See also" adds 0.15, and sharing a learning path adds 0.1. The total is capped at 1, and similarities under 0.05 are dropped.

TF-IDF was chosen over embeddings because it needs no model, no download and no API key in the build, it is reproducible, and at this size the editorial links carry most of the meaning anyway.

**Prior** `q` = 0.35 if it has a demo + 0.25 × (links in ÷ 5, at most 1) + 0.15 if it has a hook + 0.15 if it is a step of a learning path + 0.1 × (sources ÷ 3, at most 1).

**Wanted** is up to 60 unwritten entries (from `wanted.yml` and from red links), the most linked-to first.

Size: about 680 bytes per entry (15 KB for 22 entries). See [Scaling](#scaling).

## The profile (in the browser)

Stored under `automatica-feed`:

```json
{ "v": 1, "items": { "<slug>": { "o": 1, "i": 3, "d": 12.4, "m": 1, "t": 20795 } } }
```

`o` opens from the feed, `i` times shown without being opened, `d` seconds on screen, `m` 1 for "more like this" and -1 for "less like this", `t` the day it was last touched. At most 400 entries are kept; the least recently touched are dropped first.

The feed also reads `automatica-read`, the list of entries read that `site.js` already keeps for learning paths, so reading anywhere on the site teaches the feed.

A card counts as **seen** once 60% of it has been on screen for a second. Time on screen is capped at 120 seconds per visit to a card.

## Ranking (in the browser)

**Interest** in each entry the reader has touched: +1 if opened or read, +0.3 if lingered on for 8 seconds or more, +2 for "more like this"; "less like this" sets it to -2.

**Score** of a candidate entry:

```
score = 1.2 × tanh(Σ interest(j) × similarity(candidate, j))    similar to what you engaged with
      + 0.5 × share of your interest that is in its subject     generalises past the 8 neighbours
      + 0.6 × prior
      + 0.5 × exp(−age in days ÷ 14)                            new entries
      − 0.25 × times shown and skipped (at most 4)
      + 0.15 × random                                           two visits don't look the same
```

**Choosing cards**, one at a time:

1. Every 7th card is the next **wanted** entry.
2. Every 5th card, once the reader has a history, is **exploration**: a random unread entry that their history does not point to, from the subject they have seen least.
3. Otherwise, the unread entry with the best score after a **diversity** penalty (−0.6 × its similarity to the closest of the last three cards), skipping any entry that would make three cards in a row from one subject unless no other subject has an unread entry left.
4. When no unread entry is left, entries already read follow, best first, labelled as read. Then the feed says it has ended.

Entries marked "less like this" are not shown again. After a "more" or "less", the cards not yet on screen are ranked again.

Each card says **why** it is there: "Because you read X", "More like X", "New this week", "Something different", "Has a demo to play with", "Many entries point here" or "You've read this one".

All weights are constants at the top of `site/feed-rank.js`.

## Privacy

- The page cannot make network requests, so the profile cannot be sent anywhere, by this code or by a later mistake.
- The page has a panel that shows what is stored, in words, and a button that deletes it.
- The About page says what the site keeps in the browser.
- No identifier is created. The random seed lives for one page view.

## Accessibility and fallbacks

- The feed is an ordered list of `<article>`s with headings. Endless scrolling is an extra: a "Show more" button does the same and moves focus to the first new card.
- "More" and "less" are toggle buttons (`aria-pressed`), and a polite live region confirms each one.
- Without JavaScript the page lists twelve entries by prior and links to the full list.
- Without `IntersectionObserver` or `localStorage` the feed still works; it just doesn't scroll endlessly or learn.

## Scaling

| Entries | What to do |
|---|---|
| Up to about 1,500 | Nothing. The index is under 1 MB in the page, and ranking takes milliseconds |
| Above that | Move the index out of the page into `assets/feed/index-N.js` files that call a function with their data, loaded with `<script src>` (allowed by `script-src 'self'`; `fetch` is not). Load summaries and hooks per shard, as the reader scrolls |
| Build | Similarity compares every pair of entries: fine to a few thousand. Past that, compare only entries that share a tag or a rare term |

The index is rebuilt in every build and adds no workflow run, so GitHub's limit of builds per hour is not affected.

## Testing

`npm test` runs `test/feed.test.mjs`: tokenising, similarity, boosts, priors, profile validation and the 400-entry cap, and for the ranker a cold start, determinism by seed, "because you read", "more" and "less", exploration, diversity, skipped cards, new entries, and exclusion of cards on screen. The page was also checked in headless Chromium for console and CSP errors, in light and dark, on a wide and a narrow screen.

## Later

- **Popularity and "also read", in batches.** A scheduled workflow could read page views from a privacy-respecting analytics service and write them into the index. It would need a `connect-src` exception for the counter, which is a real cost for this site's safety story; not proposed here.
- **Demos in cards.** Embed a demo's sandboxed frame when its card scrolls into view. Needs the demo script hashes in the feed page's CSP, and a limit on how many run at once.
- **Embeddings** instead of TF-IDF, computed in the build, if similarity starts to feel shallow as subjects multiply.
- **Subject filter** on the page, once the category RFC (#60) settles the subjects.
- **Export and import** of the profile as a file, for readers who want it on another device.
