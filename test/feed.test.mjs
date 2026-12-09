import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFeedIndex, cosine, tokens, vectors, NEIGHBOURS } from '../scripts/lib/feed.mjs';
import '../site/feed-rank.js';

const F = globalThis.AutomaticaFeed;
const DAY = 20000;

// A small library: three AI entries, three physics entries, one loner.
const entry = (slug, area, body, extra = {}) => ({ slug, title: slug.replace(/-/g, ' '), summary: `About ${slug.replace(/-/g, ' ')}.`, body, tags: [area], kind: 'Concept', area, demos: 0, hook: null, sources: 0, added: '2024-01-01', ...extra });
const LIBRARY = [
  entry('gradient-descent', 'ai', 'Training a neural network by following the gradient of the loss downhill with a learning rate.', { demos: 1 }),
  entry('adam-optimizer', 'ai', 'An optimizer for training a neural network: gradient steps with momentum and an adaptive learning rate.'),
  entry('overfitting', 'ai', 'When training a neural network memorises its data and the loss on new data rises.'),
  entry('double-slit', 'physics', 'Light and electrons pass two slits and make an interference pattern of waves on a screen.', { demos: 1 }),
  entry('snells-law', 'physics', 'Light bends at a boundary; the refraction angle of the waves follows from the two speeds.'),
  entry('rayleigh-scattering', 'physics', 'Why the sky is blue: short waves of light scatter more from air molecules.'),
  entry('sourdough', 'other', 'Bread raised by wild yeast and bacteria kept alive in a starter of flour and water.'),
];
const index = (over = {}) => buildFeedIndex({ entries: LIBRARY, wanted: [{ slug: 'backpropagation', term: 'Backpropagation', from: 3 }, { slug: 'photon', term: 'Photon', from: 1 }], ...over });
const slugs = (cards) => cards.filter((c) => c.type === 'entry').map((c) => c.item.s);

test('tokens: drops code, formulas, link targets and stop words, folds plurals', () => {
  assert.deepEqual(tokens('The **Gradients** of [a loss](https://example.com/loss) `x = 1` and $x^2$ are\n```js\nlet secret;\n```\nuseful.'), ['gradient', 'loss', 'useful']);
  assert.deepEqual(tokens('Schrödinger’s cat'), ['schrodinger', 'cat']);
  assert.deepEqual(tokens(null), []);
});

test('vectors: unit length, and similar texts are closer than unrelated ones', () => {
  const v = vectors(LIBRARY);
  for (const x of v) assert.ok(Math.abs(cosine(x, x) - 1) < 1e-9);
  assert.ok(cosine(v[0], v[1]) > cosine(v[0], v[6]));
  assert.ok(cosine(v[3], v[4]) > cosine(v[3], v[2]));
});

test('index: neighbours are sorted, capped, symmetric and never the entry itself', () => {
  const { items } = index();
  items.forEach((it, i) => {
    assert.ok(it.r.length <= NEIGHBOURS);
    assert.ok(it.r.every(([j]) => j !== i));
    assert.deepEqual(it.r.map(([, s]) => s), it.r.map(([, s]) => s).sort((a, b) => b - a));
    assert.ok(it.r.every(([, s]) => s > 0 && s <= 1));
  });
  const [gd, adam] = [items[0], items[1]];
  assert.equal(items[gd.r[0][0]].s, 'adam-optimizer');
  assert.equal(gd.r.find(([j]) => j === 1)[1], adam.r.find(([j]) => j === 0)[1]);
});

test('index: links, "see also" and shared paths pull entries together', () => {
  const plain = index().items[6].r.find(([j]) => j === 0)?.[1] || 0;
  const linked = index({ links: new Map([['sourdough', new Set(['gradient-descent', 'not-written'])]]) }).items[6].r.find(([j]) => j === 0)[1];
  const all = index({
    links: new Map([['sourdough', new Set(['gradient-descent'])]]),
    related: new Map([['gradient-descent', ['sourdough']]]),
    paths: [{ steps: [{ entry: 'sourdough' }, { entry: 'missing' }, { entry: 'gradient-descent' }] }],
  }).items[6].r.find(([j]) => j === 0)[1];
  assert.ok(Math.abs(linked - plain - 0.15) < 0.002);
  assert.ok(Math.abs(all - plain - 0.4) < 0.002);
});

test('index: the prior rewards demos, links in, hooks, paths and sources; wanted is sorted and deduplicated', () => {
  const { items, wanted } = buildFeedIndex({
    entries: [entry('a-one', 'ai', 'alpha', { demos: 2, hook: 'x **a** y', sources: 3 }), entry('b-two', 'ai', 'beta')],
    links: new Map([['b-two', new Set(['a-one'])]]),
    paths: [{ steps: [{ entry: 'a-one' }] }],
    wanted: [{ slug: 'zeta', term: 'Zeta', from: 1 }, { slug: 'a-one', term: 'A one', from: 9 }, { slug: 'eta', term: 'Eta', from: 4 }],
  });
  assert.equal(items[0].q, 0.8); // 0.35 demo + 0.05 one link in + 0.15 hook + 0.15 path + 0.1 sources
  assert.equal(items[1].q, 0);
  assert.equal(items[0].h, 'x **a** y');
  assert.ok(!('h' in items[1]));
  assert.deepEqual(wanted, [{ s: 'eta', t: 'Eta', f: 4 }, { s: 'zeta', t: 'Zeta', f: 1 }]);
});

test('profile: loading rejects anything that is not ours', () => {
  assert.deepEqual(F.loadProfile(null), F.emptyProfile());
  assert.deepEqual(F.loadProfile('{not json'), F.emptyProfile());
  assert.deepEqual(F.loadProfile('{"v":99,"items":{}}'), F.emptyProfile());
  assert.deepEqual(F.loadProfile('{"v":1,"items":[]}'), F.emptyProfile());
  const p = F.loadProfile(JSON.stringify({ v: 1, items: { 'ok-slug': { o: 2, i: -5, d: 1e9, m: 7, t: 3 }, '<script>': { o: 1 }, __proto__x: null } }));
  assert.deepEqual(p.items, { 'ok-slug': { o: 2, i: 0, d: 3600, m: 0, t: 3 } });
});

test('profile: record counts events and forgets the oldest entries', () => {
  const p = F.emptyProfile();
  F.record(p, 'a', 'open', 1);
  F.record(p, 'a', 'seen', 2);
  F.record(p, 'a', ['dwell', 5], 2);
  F.record(p, 'a', 'more', 3);
  assert.deepEqual(p.items.a, { o: 1, i: 1, d: 5, m: 1, t: 3 });
  F.record(p, 'a', 'neutral', 3);
  assert.equal(p.items.a.m, 0);
  for (let i = 0; i < 450; i++) F.record(p, `s${i}`, 'seen', 10 + i);
  assert.equal(Object.keys(p.items).length, 400);
  assert.ok(!('a' in p.items) && 's449' in p.items);
});

test('interests: opening, lingering and "more" add up; "less" overrides', () => {
  const p = F.emptyProfile();
  F.record(p, 'a', 'open', 1);
  F.record(p, 'b', ['dwell', 9], 1);
  F.record(p, 'c', 'open', 1);
  F.record(p, 'c', 'more', 1);
  F.record(p, 'd', 'open', 1);
  F.record(p, 'd', 'less', 1);
  F.record(p, 'e', 'seen', 1);
  const w = F.interests(p, ['z']);
  assert.deepEqual([...w.entries()].sort(), [['a', 1], ['b', 0.3], ['c', 3], ['d', -2], ['z', 1]]);
});

test('session: a new reader gets every entry once, demos early, then the end', () => {
  const s = F.session(index(), F.emptyProfile(), { day: DAY, seed: 7 });
  const cards = s.next(100);
  assert.deepEqual(slugs(cards).sort(), LIBRARY.map((e) => e.slug).sort());
  assert.equal(cards.filter((c) => c.type === 'wanted').length, 1); // one every 7 cards
  assert.equal(cards[6].type, 'wanted');
  assert.equal(cards[6].wanted.s, 'backpropagation'); // most linked-to first
  assert.ok(slugs(cards).slice(0, 3).includes('gradient-descent') || slugs(cards).slice(0, 3).includes('double-slit'));
  assert.equal(s.remaining(), 0);
  assert.deepEqual(s.next(5), []);
});

test('session: the same seed gives the same feed, another seed may not', () => {
  const run = (seed) => slugs(F.session(index(), F.emptyProfile(), { day: DAY, seed }).next(100)).join(' ');
  assert.equal(run(3), run(3));
});

test('session: reading about AI brings AI entries up, and says why', () => {
  const p = F.emptyProfile();
  F.record(p, 'gradient-descent', 'open', DAY);
  for (let seed = 1; seed <= 20; seed++) {
    const cards = F.session(index(), p, { day: DAY, seed }).next(100);
    const order = slugs(cards);
    assert.ok(order.indexOf('adam-optimizer') < order.indexOf('sourdough'), `seed ${seed}`);
    assert.ok(order.indexOf('adam-optimizer') <= 1, `seed ${seed}`);
    const adam = cards.find((c) => c.item?.s === 'adam-optimizer');
    assert.deepEqual(adam.why, { kind: 'because', title: 'gradient descent' });
    // What was read comes last, marked as read.
    assert.equal(order.at(-1), 'gradient-descent');
    assert.equal(cards.findLast((c) => c.type === 'entry').why.kind, 'again');
  }
});

test('session: "more like this" is named as the reason, "less like this" hides the entry and lowers its neighbours', () => {
  const p = F.emptyProfile();
  F.record(p, 'double-slit', 'more', DAY);
  F.record(p, 'gradient-descent', 'less', DAY);
  const data = index({ related: new Map([['double-slit', ['snells-law', 'rayleigh-scattering']]]) });
  for (let seed = 1; seed <= 20; seed++) {
    const cards = F.session(data, p, { day: DAY, seed }).next(100);
    const order = slugs(cards);
    assert.ok(!order.includes('gradient-descent'));
    assert.ok(order.includes('double-slit')); // liked but not read yet: still shown
    const physics = cards.find((c) => c.item?.s === 'snells-law' || c.item?.s === 'rayleigh-scattering');
    assert.equal(physics.why.kind, 'more');
    assert.ok(order.indexOf('snells-law') < order.indexOf('adam-optimizer'), `seed ${seed}`);
  }
});

test('session: every fifth card explores outside the reader’s interests', () => {
  const p = F.emptyProfile();
  F.record(p, 'gradient-descent', 'open', DAY);
  F.record(p, 'gradient-descent', 'more', DAY);
  const cards = F.session(index({ wanted: [] }), p, { day: DAY, seed: 5 }).next(100);
  assert.equal(cards[4].why.kind, 'explore');
  assert.notEqual(cards[4].item.a, 'ai');
});

test('session: no more than two cards in a row from one subject while others are left', () => {
  const many = [];
  for (let i = 0; i < 6; i++) many.push(entry(`ai-${i}`, 'ai', `neural network training loss gradient topic${i}`, { demos: 1 }));
  for (let i = 0; i < 6; i++) many.push(entry(`phys-${i}`, 'physics', `light waves interference photon subject${i}`));
  const cards = F.session(buildFeedIndex({ entries: many }), F.emptyProfile(), { day: DAY, seed: 11 }).next(8);
  const areas = cards.map((c) => c.item.a);
  for (let i = 2; i < areas.length; i++) assert.ok(!(areas[i] === areas[i - 1] && areas[i] === areas[i - 2]), areas.join(' '));
});

test('session: no three cards in a row from one subject for a reader with history', () => {
  const many = [];
  for (let i = 0; i < 6; i++) many.push(entry(`ai-${i}`, 'ai', `neural network training loss gradient topic${i}`, { demos: 1 }));
  for (let i = 0; i < 6; i++) many.push(entry(`phys-${i}`, 'physics', `light waves interference photon subject${i}`));
  const data = buildFeedIndex({ entries: many });
  for (let seed = 1; seed <= 20; seed++) {
    const cards = F.session(data, F.emptyProfile(), { day: DAY, seed, read: ['phys-0', 'phys-1'] }).next(8);
    const areas = cards.map((c) => c.item.a);
    for (let i = 2; i < areas.length; i++) assert.ok(!(areas[i] === areas[i - 1] && areas[i] === areas[i - 2]), `seed ${seed}: three in a row ${areas.join(' ')}`);
  }
});

test('session: exploration does not extend a two-card streak into three', () => {
  // Two subjects, three entries each, all unrelated to each other and to the one liked
  // (but unread) entry that turns exploration on — so every one of them stays eligible for
  // the explore pool, and a same-subject pair landing right before an explore pick is possible.
  const lib = [
    entry('x-alpha', 'x', 'zebra kangaroo volcano canyon'),
    entry('x-beta', 'x', 'giraffe meteor desert dune'),
    entry('x-gamma', 'x', 'octopus glacier tundra fjord'),
    entry('y-delta', 'y', 'turnip cathedral asteroid bridge'),
    entry('y-epsilon', 'y', 'walrus pyramid avalanche tower'),
    entry('y-zeta', 'y', 'mongoose comet plateau harbor'),
    entry('decoy-topic', 'decoy', 'quantum lullaby xylophone orchard'),
  ];
  const data = buildFeedIndex({ entries: lib });
  for (let seed = 1; seed <= 150; seed++) {
    const cards = F.session(data, F.emptyProfile(), { day: DAY, seed, read: ['decoy-topic'] }).next(6);
    const areas = cards.map((c) => c.item.a);
    for (let i = 2; i < areas.length; i++) assert.ok(!(areas[i] === areas[i - 1] && areas[i] === areas[i - 2]), `seed ${seed}: three in a row ${areas.join(' ')}`);
  }
});

test('session: cards shown and skipped sink, new entries rise, excluded ones are left out', () => {
  const lib = [entry('old-one', 'other', 'apples'), entry('new-one', 'other', 'oranges', { added: new Date((DAY - 1) * 86400000).toISOString().slice(0, 10) }), entry('skipped', 'other', 'pears')];
  const p = F.emptyProfile();
  for (let i = 0; i < 4; i++) F.record(p, 'skipped', 'seen', DAY);
  const cards = F.session(buildFeedIndex({ entries: lib }), p, { day: DAY, seed: 2 }).next(10);
  assert.deepEqual(slugs(cards), ['new-one', 'old-one', 'skipped']);
  assert.equal(cards[0].why.kind, 'new');
  const rest = F.session(buildFeedIndex({ entries: lib }), p, { day: DAY, seed: 2, exclude: ['new-one'] }).next(10);
  assert.deepEqual(slugs(rest), ['old-one', 'skipped']);
});

test('summary: counts what the panel shows', () => {
  const p = F.emptyProfile();
  F.record(p, 'gradient-descent', 'open', DAY);
  F.record(p, 'double-slit', 'more', DAY);
  F.record(p, 'sourdough', 'less', DAY);
  F.record(p, 'overfitting', 'seen', DAY);
  const s = F.summary(index(), p, ['adam-optimizer']);
  assert.deepEqual({ opened: s.opened, more: s.more, less: s.less, shown: s.shown }, { opened: 2, more: 1, less: 1, shown: 1 });
  assert.deepEqual(s.areas.map(([a]) => a), ['ai', 'physics']);
});
