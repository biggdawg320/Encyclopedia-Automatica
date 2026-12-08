// Minimax versus alpha-beta pruning on a small invented game tree.
// The root is Deep Blue's turn (it picks the highest score); the next level is the
// opponent's turn (lowest score); and so on. Alpha-beta finds the same root value
// while skipping branches that cannot change the decision.

const canvas = document.getElementById('demo');
const ctx = canvas.getContext('2d');
const controls = document.getElementById('controls');
const W = canvas.width;
const H = canvas.height;

const INK = '#1d1b17', MUTED = '#6b655a', RULE = '#d9d1bf', BG = '#fffdf8';
const TEAL = '#1c7a82', RUST = '#b4441f', GOLD = '#d4a72c';
const B = 3; // moves per position

const s = { depth: 3, order: 'generated', seed: 7, tree: null, events: [], step: 0, last: 0 };

// Small seeded random generator, so a tree can be redrawn identically.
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

// Build a uniform tree with distinct leaf scores between -99 and 99.
function buildTree(depth, seed) {
  const rand = rng(seed);
  const pool = [];
  for (let v = -99; v <= 99; v++) pool.push(v);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
  }
  let k = 0;
  function make(level) {
    const node = { level, max: level % 2 === 0, children: [], value: null };
    if (level === depth) node.value = pool[k++];
    else for (let i = 0; i < B; i++) node.children.push(make(level + 1));
    return node;
  }
  return make(0);
}

// Full minimax value of every node (what a complete search would find).
function minimax(node) {
  if (!node.children.length) { node.true = node.value; return node.value; }
  const vals = node.children.map(minimax);
  node.true = node.max ? Math.max(...vals) : Math.min(...vals);
  return node.true;
}

// Order of children that alpha-beta will try, per the chosen move ordering.
function orderChildren(node) {
  if (!node.children.length) return;
  node.ordered = node.children.slice();
  if (s.order !== 'generated') {
    const bestFirst = s.order === 'best';
    node.ordered.sort((a, b) => {
      const d = node.max ? b.true - a.true : a.true - b.true; // best for the side to move first
      return bestFirst ? d : -d;
    });
  }
  node.ordered.forEach(orderChildren);
}

// Lay out nodes left to right in search order.
function layout(root, depth) {
  const leaves = Math.pow(B, depth);
  const left = 52, right = W - 16, top = 90, bottom = 282;
  const dx = (right - left) / leaves;
  let k = 0;
  function place(node) {
    node.y = top + (node.level / depth) * (bottom - top);
    if (!node.ordered) { node.x = left + dx * (k + 0.5); k++; return; }
    node.ordered.forEach(place);
    node.x = (node.ordered[0].x + node.ordered[node.ordered.length - 1].x) / 2;
  }
  place(root);
  s.dx = dx;
}

// Fail-soft alpha-beta, recording each leaf scored, each node finished and each cut.
function alphaBeta(node, alpha, beta, events) {
  if (!node.ordered) { events.push({ type: 'leaf', node }); return node.value; }
  const alpha0 = alpha, beta0 = beta;
  let best = node.max ? -Infinity : Infinity;
  for (let i = 0; i < node.ordered.length; i++) {
    const v = alphaBeta(node.ordered[i], alpha, beta, events);
    if (node.max) { best = Math.max(best, v); alpha = Math.max(alpha, best); }
    else { best = Math.min(best, v); beta = Math.min(beta, best); }
    if (alpha >= beta) {
      for (let j = i + 1; j < node.ordered.length; j++) events.push({ type: 'prune', node: node.ordered[j], by: node });
      break;
    }
  }
  // Fail-soft bounds: a result at or outside the window is only a bound on the true value.
  const bound = best <= alpha0 ? '≤' : best >= beta0 ? '≥' : '';
  events.push({ type: 'done', node, value: best, bound });
  return best;
}

function resetState(node) {
  node.state = 'unseen'; node.shown = null;
  if (node.ordered) node.ordered.forEach(resetState);
}
function markPruned(node) {
  node.state = 'pruned';
  if (node.ordered) node.ordered.forEach(markPruned);
}

function rebuild(newTree) {
  if (newTree || !s.tree || s.tree.depthBuilt !== s.depth) {
    s.tree = buildTree(s.depth, s.seed);
    s.tree.depthBuilt = s.depth;
    minimax(s.tree);
  }
  orderChildren(s.tree);
  layout(s.tree, s.depth);
  replay();
}

function replay() {
  resetState(s.tree);
  s.events = [];
  s.abValue = alphaBeta(s.tree, -Infinity, Infinity, s.events);
  s.leavesScored = s.events.filter((e) => e.type === 'leaf').length;
  s.step = 0;
  s.last = performance.now();
  updateReadout();
}

function applyEvent(e) {
  if (e.type === 'leaf') { e.node.state = 'scored'; e.node.shown = e.node.value; }
  else if (e.type === 'prune') markPruned(e.node);
  else { e.node.state = 'scored'; e.node.shown = e.bound + e.value; }
}

const minimal = () => Math.pow(B, Math.ceil(s.depth / 2)) + Math.pow(B, Math.floor(s.depth / 2)) - 1;

// ---------- drawing ----------
function drawNode(node, showLabels) {
  const r = showLabels ? 12 : (s.depth >= 4 ? 4 : 7);
  const pruned = node.state === 'pruned';
  const done = node.state === 'scored';
  ctx.globalAlpha = pruned ? 0.35 : 1;
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = pruned ? MUTED : INK;
  ctx.fillStyle = done ? (node.ordered ? GOLD : TEAL) : BG;
  ctx.beginPath();
  if (!node.ordered) {
    ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
  } else if (node.max) { // triangle up: the side that wants a high score
    ctx.moveTo(node.x, node.y - r * 1.2); ctx.lineTo(node.x + r * 1.2, node.y + r * 0.8); ctx.lineTo(node.x - r * 1.2, node.y + r * 0.8); ctx.closePath();
  } else { // triangle down: the side that wants a low score
    ctx.moveTo(node.x, node.y + r * 1.2); ctx.lineTo(node.x + r * 1.2, node.y - r * 0.8); ctx.lineTo(node.x - r * 1.2, node.y - r * 0.8); ctx.closePath();
  }
  ctx.fill(); ctx.stroke();
  if (pruned && !node.ordered && !showLabels) {
    ctx.beginPath();
    ctx.moveTo(node.x - r, node.y - r); ctx.lineTo(node.x + r, node.y + r);
    ctx.moveTo(node.x + r, node.y - r); ctx.lineTo(node.x - r, node.y + r);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Value labels: leaves when there is room, inner nodes once finished.
  ctx.textAlign = 'center';
  if (!node.ordered && showLabels) {
    ctx.font = '9.5px system-ui, sans-serif';
    ctx.fillStyle = pruned ? MUTED : (done ? '#ffffff' : INK);
    ctx.fillText(pruned ? '×' : String(node.value), node.x, node.y + 3.5);
  } else if (node.ordered && node.shown !== null && (showLabels || node.level < 2)) {
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillStyle = INK;
    ctx.textAlign = 'left';
    ctx.fillText(String(node.shown), node.x + r * 1.3 + 6, node.y + 4);
  }
}

function drawEdges(node) {
  if (!node.ordered) return;
  node.ordered.forEach((c) => {
    ctx.strokeStyle = c.state === 'pruned' ? RULE : (c.state === 'scored' ? INK : '#b9b09c');
    ctx.setLineDash(c.state === 'pruned' ? [4, 4] : []);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(node.x, node.y); ctx.lineTo(c.x, c.y); ctx.stroke();
    drawEdges(c);
  });
  ctx.setLineDash([]);
}

function drawNodes(node, showLabels) {
  drawNode(node, showLabels);
  if (node.ordered) node.ordered.forEach((c) => drawNodes(c, showLabels));
}

function draw() {
  ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  ctx.font = '600 15px Georgia, serif';
  ctx.fillText('Alpha-beta search on a toy game tree (invented scores, 3 moves per position)', 20, 24);
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = MUTED;
  ctx.fillText('▲ your turn: take the highest score    ▼ opponent: takes the lowest    ● position scored    × skipped (pruned)', 20, 44);
  ctx.fillText('Number beside a node: its value. ≥ or ≤ marks only a bound, because the search there stopped early.', 20, 61);

  const showLabels = Math.pow(B, s.depth) <= 27;
  drawEdges(s.tree);
  drawNodes(s.tree, showLabels);

  // Level labels on the left.
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = MUTED;
  ctx.textAlign = 'left';
  for (let l = 0; l <= s.depth; l++) {
    const y = 90 + (l / s.depth) * 192;
    ctx.fillText(`ply ${l}`, 6, y + 4);
  }

  // Counters.
  const scoredNow = s.events.slice(0, s.step).filter((e) => e.type === 'leaf').length;
  const total = Math.pow(B, s.depth);
  const y0 = 330;
  ctx.textAlign = 'left';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = INK;
  ctx.fillText(`Full minimax scores every final position: ${total} (3^${s.depth}).`, 20, y0);
  ctx.fillStyle = TEAL;
  ctx.fillText(`Alpha-beta has scored ${scoredNow} of them so far` + (s.step >= s.events.length ? `, ${s.leavesScored} in all.` : '…'), 20, y0 + 20);
  ctx.fillStyle = MUTED;
  ctx.fillText(`Fewest possible, with the best move always tried first: 3^${Math.ceil(s.depth / 2)} + 3^${Math.floor(s.depth / 2)} − 1 = ${minimal()}.`, 20, y0 + 40);
  if (s.order === 'best') {
    ctx.fillStyle = RUST;
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('Cheat: uses the true scores. A real program can only guess the best move.', W - 20, H - 6);
    ctx.textAlign = 'left';
    ctx.font = '13px system-ui, sans-serif';
  }
  if (s.step >= s.events.length) {
    ctx.fillStyle = INK;
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(`Value of the root: minimax ${s.tree.true}, alpha-beta ${s.abValue}. Same answer.`, 20, y0 + 60);
  }
  // Bar comparing the two counts.
  const bx = 524, bw = 180, by = y0 - 12;
  ctx.fillStyle = RULE; ctx.fillRect(bx, by, bw, 12);
  ctx.fillStyle = TEAL; ctx.fillRect(bx, by + 20, bw * (scoredNow / total), 12);
  ctx.strokeStyle = MUTED; ctx.strokeRect(bx, by + 20, bw * (s.leavesScored / total), 12);
  ctx.font = '11px system-ui, sans-serif'; ctx.fillStyle = MUTED; ctx.textAlign = 'right';
  ctx.fillText('minimax', bx - 6, by + 10); ctx.fillText('alpha-beta', bx - 6, by + 30);
  ctx.textAlign = 'left';
}

function updateReadout() {
  const total = Math.pow(B, s.depth);
  out.value = `Depth ${s.depth}: alpha-beta scores ${s.leavesScored} of ${total} final positions ` +
    `(minimum possible ${minimal()}); both searches give the root value ${s.tree.true}.`;
}

function frame(t) {
  const interval = s.depth <= 2 ? 450 : s.depth === 3 ? 220 : 110;
  while (s.step < s.events.length && t - s.last >= interval) {
    applyEvent(s.events[s.step]);
    s.step++;
    s.last += interval;
  }
  if (s.step >= s.events.length) s.last = t;
  draw();
  requestAnimationFrame(frame);
}

// ---------- controls ----------
function el(tag, props, parent) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  if (parent) parent.appendChild(e);
  return e;
}

const depthLabel = el('label', { textContent: 'Depth (plies) ' }, controls);
const depthInput = el('input', { type: 'range', min: '2', max: '4', step: '1', value: String(s.depth) }, depthLabel);
const depthOut = el('output', { value: String(s.depth) }, depthLabel);
depthInput.addEventListener('input', () => {
  s.depth = Number(depthInput.value);
  depthOut.value = String(s.depth);
  rebuild(false);
});

const orderLabel = el('label', { textContent: ' Move order ' }, controls);
const orderSelect = el('select', {}, orderLabel);
[['generated', 'as generated'], ['best', 'best move first'], ['worst', 'worst move first']].forEach(([v, t]) => {
  el('option', { value: v, textContent: t }, orderSelect);
});
orderSelect.addEventListener('change', () => { s.order = orderSelect.value; rebuild(false); });

el('button', { type: 'button', textContent: 'New tree' }, controls).addEventListener('click', () => {
  s.seed = (s.seed * 48271 + 11) % 2147483647;
  rebuild(true);
});
el('button', { type: 'button', textContent: 'Replay' }, controls).addEventListener('click', replay);

const out = el('output', {}, controls);
out.style.display = 'block';
out.setAttribute('aria-live', 'polite');

rebuild(true);
requestAnimationFrame(frame);
