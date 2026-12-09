// The feed's ranking: pure functions, no DOM, no storage, no network. It is loaded by the
// feed page before feed.js, and by the unit tests in Node (test/feed.test.mjs), which is
// why it hangs its API on globalThis instead of exporting it. See docs/design/feed.md.
(() => {
  const VERSION = 1;
  const MAX_ITEMS = 400; // entries remembered per browser; the least recently touched go first

  // Weights of the score. Tuned by hand; change them here and in the design note together.
  const W = {
    affinity: 1.2, // similar to what the reader engaged with
    area: 0.5, // in a subject the reader engages with
    prior: 0.6, // demo, links in, hook, in a learning path, sources
    fresh: 0.5, // added recently
    freshDays: 14, // how fast "recent" fades
    skip: 0.25, // each time it was shown and not opened (up to 4)
    jitter: 0.15, // random spread, so two visits don't look the same
    similarToRecent: 0.6, // diversity: too close to the last cards picked
    exploreEvery: 5, // every n-th card is picked from outside the reader's interests
    wantedEvery: 7, // every n-th card is an entry nobody has written yet
  };
  // What each kind of evidence says about the reader's interest in an entry.
  const SIGNAL = { open: 1, dwell: 0.3, more: 2, less: -2 };
  const DWELL_SECONDS = 8;

  const emptyProfile = () => ({ v: VERSION, items: {} });

  /** Accept only a profile of the shape we wrote; anything else (old, edited, corrupt) starts over. */
  function loadProfile(raw) {
    try {
      const p = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!p || p.v !== VERSION || typeof p.items !== 'object' || p.items === null || Array.isArray(p.items)) return emptyProfile();
      const items = {};
      for (const [slug, r] of Object.entries(p.items)) {
        if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || !r || typeof r !== 'object') continue;
        const num = (x, max) => (Number.isFinite(x) && x > 0 ? Math.min(x, max) : 0);
        items[slug] = { o: num(r.o, 99), i: num(r.i, 99), d: num(r.d, 3600), m: r.m === 1 || r.m === -1 ? r.m : 0, t: num(r.t, 1e6) };
      }
      return { v: VERSION, items };
    } catch {
      return emptyProfile();
    }
  }

  /**
   * Record one event. `event` is 'open', 'seen', 'more', 'less', 'neutral' or ['dwell', seconds].
   * `day` is today's day number (days since 1970). Mutates and returns the profile.
   */
  function record(profile, slug, event, day) {
    const r = (profile.items[slug] ||= { o: 0, i: 0, d: 0, m: 0, t: 0 });
    r.t = day;
    if (event === 'open') r.o = Math.min(r.o + 1, 99);
    else if (event === 'seen') r.i = Math.min(r.i + 1, 99);
    else if (event === 'more') r.m = 1;
    else if (event === 'less') r.m = -1;
    else if (event === 'neutral') r.m = 0;
    else if (Array.isArray(event) && event[0] === 'dwell') r.d = Math.min(Math.round((r.d + Math.max(0, event[1])) * 10) / 10, 3600);
    const slugs = Object.keys(profile.items);
    if (slugs.length > MAX_ITEMS) {
      slugs.sort((a, b) => profile.items[a].t - profile.items[b].t);
      for (const s of slugs.slice(0, slugs.length - MAX_ITEMS)) delete profile.items[s];
    }
    return profile;
  }

  /** How interested the reader has shown to be in each entry: Map(slug -> weight, negative for "less"). */
  function interests(profile, read = []) {
    const w = new Map();
    for (const slug of read) w.set(slug, SIGNAL.open);
    for (const [slug, r] of Object.entries(profile.items)) {
      let x = 0;
      if (r.o > 0 || w.has(slug)) x += SIGNAL.open;
      if (r.d >= DWELL_SECONDS) x += SIGNAL.dwell;
      if (r.m === 1) x += SIGNAL.more;
      if (r.m === -1) x = SIGNAL.less;
      if (x !== 0) w.set(slug, x);
    }
    return w;
  }

  /** A small seeded random generator (mulberry32), so a session can be replayed in tests. */
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * A ranking session over one index.
   *
   * @param data     { items, wanted } from scripts/lib/feed.mjs
   * @param profile  from loadProfile()
   * @param opts     { read: slugs read on entry pages, day: today's day number, seed,
   *                   exclude: slugs already on screen (used when re-ranking after feedback) }
   * @returns { next(n) -> cards, remaining() }
   *   A card is { type: 'entry', item, why: { kind, title? }, read } or { type: 'wanted', wanted }.
   *   why.kind: 'because' (similar to why.title), 'more' (asked for more like why.title), 'new',
   *   'explore', 'demo', 'linked', 'again' (already read) or 'pick'.
   */
  function session(data, profile, { read = [], day = 0, seed = 1, exclude = [] } = {}) {
    const out = new Set(exclude);
    const items = data.items;
    const random = rng(seed);
    const bySlug = new Map(items.map((it, i) => [it.s, i]));
    const readSet = new Set(read);
    for (const [slug, r] of Object.entries(profile.items)) if (r.o > 0) readSet.add(slug);
    const like = interests(profile, read);

    // Interest per subject area, as a share of all positive interest.
    const areaW = new Map();
    let total = 0;
    for (const [slug, w] of like) {
      const it = items[bySlug.get(slug)];
      if (!it) continue;
      areaW.set(it.a, (areaW.get(it.a) || 0) + w);
      if (w > 0) total += w;
    }

    const base = items.map((it) => {
      let aff = 0;
      let best = null; // the engaged entry that speaks most for this one
      for (const [j, s] of it.r) {
        const other = items[j];
        const w = other && like.get(other.s);
        if (!w) continue;
        aff += w * s;
        if (w > 0 && (!best || w * s > best.x)) best = { x: w * s, title: other.t, more: profile.items[other.s]?.m === 1 };
      }
      const age = it.n ? Math.max(0, day - it.n) : Infinity;
      const fresh = Math.exp(-age / W.freshDays);
      const area = total ? Math.max(-1, Math.min(1, (areaW.get(it.a) || 0) / total)) : 0;
      const seen = profile.items[it.s]?.i || 0;
      const parts = {
        affinity: W.affinity * Math.tanh(aff),
        area: W.area * area,
        prior: W.prior * it.q,
        fresh: W.fresh * fresh,
        skip: -W.skip * Math.min(seen, 4),
      };
      const score = parts.affinity + parts.area + parts.prior + parts.fresh + parts.skip + W.jitter * random();
      let why = { kind: 'pick' };
      if (best && parts.affinity >= 0.25) why = { kind: best.more ? 'more' : 'because', title: best.title };
      else if (age <= 7) why = { kind: 'new' };
      else if (it.m > 0) why = { kind: 'demo' };
      else if (it.q >= 0.4) why = { kind: 'linked' };
      return { it, score, why, parts };
    });

    // Three queues: unread, already read (shown last), and "less like this" (never shown).
    const hidden = (c) => out.has(c.it.s) || profile.items[c.it.s]?.m === -1;
    const fresh = base.filter((c) => !readSet.has(c.it.s) && !hidden(c));
    const again = base.filter((c) => readSet.has(c.it.s) && !hidden(c)).sort((a, b) => b.score - a.score);
    const wanted = (data.wanted || []).filter((w) => !out.has(w.s));
    const picked = []; // entry cards so far, for diversity
    let count = 0; // cards so far, of any type

    const neighbour = (a, b) => {
      for (const [j, s] of a.r) if (items[j] === b) return s;
      return 0;
    };
    const streakSubject = () => {
      const lastTwo = picked.slice(-2);
      return lastTwo.length === 2 && lastTwo[0].a === lastTwo[1].a ? lastTwo[0].a : null;
    };
    const takeBest = () => {
      const recent = picked.slice(-3);
      const streak = streakSubject();
      const skipStreak = streak && fresh.some((c) => c.it.a !== streak);
      let bi = -1;
      let bv = -Infinity;
      fresh.forEach((c, i) => {
        if (skipStreak && c.it.a === streak) return; // would make three in a row while another subject is unread
        let v = c.score;
        let close = 0;
        for (const p of recent) close = Math.max(close, neighbour(c.it, p), neighbour(p, c.it));
        v -= W.similarToRecent * close;
        if (v > bv) [bi, bv] = [i, v];
      });
      return bi < 0 ? null : fresh.splice(bi, 1)[0];
    };
    // Exploration: something the reader's history doesn't point to, from the subject they have seen least.
    const takeExplore = () => {
      const streak = streakSubject();
      const skipStreak = streak && fresh.some((c) => c.it.a !== streak);
      const pool = fresh.filter((c) => c.parts.affinity < 0.25 && !(skipStreak && c.it.a === streak));
      if (!pool.length) return null;
      const shown = new Map();
      for (const p of picked) shown.set(p.a, (shown.get(p.a) || 0) + 1);
      const least = Math.min(...pool.map((c) => (shown.get(c.it.a) || 0) + Math.max(0, areaW.get(c.it.a) || 0)));
      const rare = pool.filter((c) => (shown.get(c.it.a) || 0) + Math.max(0, areaW.get(c.it.a) || 0) === least);
      const c = rare[Math.floor(random() * rare.length)];
      fresh.splice(fresh.indexOf(c), 1);
      return { ...c, why: { kind: 'explore' } };
    };

    function one() {
      count++;
      if (wanted.length && count % W.wantedEvery === 0 && (fresh.length || again.length)) return { type: 'wanted', wanted: wanted.shift() };
      let c = null;
      if (like.size && count % W.exploreEvery === 0) c = takeExplore();
      c ||= takeBest();
      if (c) {
        picked.push(c.it);
        return { type: 'entry', item: c.it, why: c.why, read: false };
      }
      c = again.shift();
      if (c) return { type: 'entry', item: c.it, why: { kind: 'again' }, read: true };
      return null;
    }

    return {
      next(n) {
        const cards = [];
        while (cards.length < n) {
          const card = one();
          if (!card) break;
          cards.push(card);
        }
        return cards;
      },
      remaining: () => fresh.length + again.length,
    };
  }

  /** What the profile says, for the "what this feed knows" panel. */
  function summary(data, profile, read = []) {
    const like = interests(profile, read);
    const areas = new Map();
    let opened = 0;
    let more = 0;
    let less = 0;
    const readSet = new Set(read);
    for (const [slug, w] of like) {
      const it = data.items.find((x) => x.s === slug);
      if (readSet.has(slug) || profile.items[slug]?.o > 0) opened++;
      if (profile.items[slug]?.m === 1) more++;
      if (w < 0) less++;
      if (it && w > 0) areas.set(it.a, (areas.get(it.a) || 0) + w);
    }
    return { opened, more, less, shown: Object.values(profile.items).filter((r) => r.i > 0).length, areas: [...areas.entries()].sort((a, b) => b[1] - a[1]) };
  }

  globalThis.AutomaticaFeed = { VERSION, W, SIGNAL, emptyProfile, loadProfile, record, interests, rng, session, summary };
})();
