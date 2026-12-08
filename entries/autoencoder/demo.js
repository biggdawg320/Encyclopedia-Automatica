// Squeeze 2-D points through one number: a tiny autoencoder (2 -> 8 -> 1 -> 8 -> 2) trained live in the browser.
// Toy setting: 120 synthetic points, full-batch Adam, a fixed number of steps. Errors are on the training points.

const canvas = document.getElementById('demo');
const ctx = canvas.getContext('2d');
const controls = document.getElementById('controls');
const W = canvas.width;
const H_PX = canvas.height;

const INK = '#1d1b17', MUTED = '#6b655a', RULE = '#d9d1bf', RUST = '#b4441f', TEAL = '#1c7a82', BG = '#fffdf8';

const N = 120; // training points
const HID = 8; // hidden units on each side of the code
const STEPS = 2400; // training steps per run
const PER_FRAME = 12; // steps per animation frame
const HIST_EVERY = 20; // loss history sampling
const LR_START = 0.02, LR_END = 0.002;

// ---------- Data ----------
function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(rand) {
  let u = 0;
  while (u === 0) u = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

const SIGMA = 0.04; // noise around each curve
const DATASETS = {
  line: { label: 'Straight line', word: 'a straight line', f: (t) => [-1 + 2 * t, 0.6 * (-1 + 2 * t)] },
  arc: {
    label: 'Arc',
    word: 'an arc',
    f: (t) => {
      const th = Math.PI * (0.1 + 0.8 * t);
      return [0.9 * Math.cos(th), 0.9 * Math.sin(th) - 0.2];
    },
  },
  wave: { label: 'Wave', word: 'a wave', f: (t) => [-1 + 2 * t, 0.7 * Math.sin(Math.PI * (-1 + 2 * t))] },
};
const dataCache = {};
function getData(key) {
  if (dataCache[key]) return dataCache[key];
  const rand = mulberry32(7 + key.length);
  const pts = [];
  for (let i = 0; i < N; i++) {
    const [x, y] = DATASETS[key].f((i + 0.5) / N);
    pts.push([x + SIGMA * gauss(rand), y + SIGMA * gauss(rand)]);
  }
  // Best one-number straight-line summary (PCA): its mean squared error per point is the smaller
  // eigenvalue of the data's covariance matrix (sum over both coordinates, mean over points).
  let mx = 0, my = 0;
  pts.forEach(([x, y]) => { mx += x; my += y; });
  mx /= N; my /= N;
  let a = 0, b = 0, c = 0;
  pts.forEach(([x, y]) => { a += (x - mx) ** 2; b += (x - mx) * (y - my); c += (y - my) ** 2; });
  a /= N; b /= N; c /= N;
  const pcaMse = Math.max(0, (a + c) / 2 - Math.sqrt(((a - c) / 2) ** 2 + b * b));
  dataCache[key] = { pts, pcaMse };
  return dataCache[key];
}

// ---------- The network ----------
const SHAPES = { W1: HID * 2, b1: HID, W2: HID, b2: 1, W3: HID, b3: HID, W4: HID * 2, b4: 2 };
const KEYS = Object.keys(SHAPES);
const SCALE = { W1: 0.7, W2: 0.5, W3: 0.7, W4: 0.5 };
const zeros = () => Object.fromEntries(KEYS.map((k) => [k, new Float64Array(SHAPES[k])]));

let net, grad, m1, m2, a1buf, a3buf;
function initNet(seed) {
  const rand = mulberry32(seed * 7919 + 13);
  net = zeros();
  KEYS.forEach((k) => {
    if (SCALE[k]) for (let i = 0; i < net[k].length; i++) net[k][i] = SCALE[k] * gauss(rand);
  });
  grad = zeros();
  m1 = zeros();
  m2 = zeros();
  a1buf = new Float64Array(HID);
  a3buf = new Float64Array(HID);
}

const state = { data: 'arc', act: 'tanh', seed: 1, step: 0, running: true, hist: [], dirty: true, evalAt: -1, ev: null };
const actFn = () => (state.act === 'linear' ? (z) => z : Math.tanh);
const dactFn = () => (state.act === 'linear' ? () => 1 : (a) => 1 - a * a);

// Forward pass for one point: fills a1buf and a3buf, returns the code; the output goes in `out`.
function forward(x, y, act, out) {
  const { W1, b1, W2, b2, W3, b3, W4, b4 } = net;
  let h = b2[0];
  for (let j = 0; j < HID; j++) {
    const a = act(W1[2 * j] * x + W1[2 * j + 1] * y + b1[j]);
    a1buf[j] = a;
    h += W2[j] * a;
  }
  let o0 = b4[0], o1 = b4[1];
  for (let j = 0; j < HID; j++) {
    const a = act(W3[j] * h + b3[j]);
    a3buf[j] = a;
    o0 += W4[j] * a;
    o1 += W4[HID + j] * a;
  }
  out[0] = o0;
  out[1] = o1;
  return h;
}

const out = [0, 0];
// One full-batch Adam step. Returns the mean squared error before the update.
function trainStep() {
  const act = actFn(), dact = dactFn();
  const pts = getData(state.data).pts;
  KEYS.forEach((k) => grad[k].fill(0));
  const { W2, W3, W4 } = net;
  let sse = 0;
  for (const [x, y] of pts) {
    const h = forward(x, y, act, out);
    const e0 = out[0] - x, e1 = out[1] - y;
    sse += e0 * e0 + e1 * e1;
    const d0 = (2 * e0) / N, d1 = (2 * e1) / N;
    grad.b4[0] += d0;
    grad.b4[1] += d1;
    let dh = 0;
    for (let j = 0; j < HID; j++) {
      grad.W4[j] += d0 * a3buf[j];
      grad.W4[HID + j] += d1 * a3buf[j];
      const da = (d0 * W4[j] + d1 * W4[HID + j]) * dact(a3buf[j]);
      grad.b3[j] += da;
      grad.W3[j] += da * h;
      dh += da * W3[j];
    }
    grad.b2[0] += dh;
    for (let j = 0; j < HID; j++) {
      grad.W2[j] += dh * a1buf[j];
      const da = dh * W2[j] * dact(a1buf[j]);
      grad.b1[j] += da;
      grad.W1[2 * j] += da * x;
      grad.W1[2 * j + 1] += da * y;
    }
  }
  const t = state.step + 1;
  const lr = LR_END + (LR_START - LR_END) * (1 - state.step / STEPS);
  const c1 = 1 - 0.9 ** t, c2 = 1 - 0.999 ** t;
  KEYS.forEach((k) => {
    const p = net[k], g = grad[k], a = m1[k], b = m2[k];
    for (let i = 0; i < p.length; i++) {
      a[i] = 0.9 * a[i] + 0.1 * g[i];
      b[i] = 0.999 * b[i] + 0.001 * g[i] * g[i];
      p[i] -= (lr * (a[i] / c1)) / (Math.sqrt(b[i] / c2) + 1e-8);
    }
  });
  return sse / N;
}

const netIsFinite = () => KEYS.every((k) => net[k].every(Number.isFinite));

// Codes, reconstructions and mean squared error for the current weights (cached per step).
function evaluate() {
  if (state.ev && state.evalAt === state.step) return state.ev;
  const act = actFn();
  const pts = getData(state.data).pts;
  const codes = new Array(N), recon = new Array(N);
  let sse = 0, hmin = Infinity, hmax = -Infinity;
  for (let i = 0; i < N; i++) {
    const [x, y] = pts[i];
    const h = forward(x, y, act, out);
    codes[i] = h;
    recon[i] = [out[0], out[1]];
    sse += (out[0] - x) ** 2 + (out[1] - y) ** 2;
    if (h < hmin) hmin = h;
    if (h > hmax) hmax = h;
  }
  // The decoder's output curve over the range of codes the data actually uses.
  const curve = [];
  const { W3, b3, W4, b4 } = net;
  for (let s = 0; s <= 60; s++) {
    const h = hmin + ((hmax - hmin) * s) / 60;
    let o0 = b4[0], o1 = b4[1];
    for (let j = 0; j < HID; j++) {
      const a = act(W3[j] * h + b3[j]);
      o0 += W4[j] * a;
      o1 += W4[HID + j] * a;
    }
    curve.push([o0, o1]);
  }
  state.ev = { codes, recon, curve, mse: sse / N };
  state.evalAt = state.step;
  return state.ev;
}

// ---------- Drawing ----------
const PX = 46, PY = 32, PS = 322; // data plot: left, top, side
const LIM = 1.25;
const sx = (x) => PX + ((x + LIM) / (2 * LIM)) * PS;
const sy = (y) => PY + ((LIM - y) / (2 * LIM)) * PS;
const LX = 506, LY = 56, LW = 192, LH = 150; // loss plot
const LOG_HI = Math.log10(4), LOG_LO = -4;
const ly = (v) => LY + ((LOG_HI - Math.log10(Math.min(4, Math.max(1e-4, v)))) / (LOG_HI - LOG_LO)) * LH;
const lx = (step) => LX + (Math.min(step, STEPS) / STEPS) * LW;

function text(str, x, y, size, colour, align, weight) {
  ctx.fillStyle = colour;
  ctx.font = `${weight || ''} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align || 'left';
  ctx.fillText(str, x, y);
}

function draw() {
  const ev = evaluate();
  const { pts, pcaMse } = getData(state.data);
  ctx.clearRect(0, 0, W, H_PX);
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H_PX);

  text('Data and what the one-number code can rebuild', PX, 22, 14, INK, 'left', '600');

  // Data plot frame and axes.
  ctx.strokeStyle = RULE;
  ctx.lineWidth = 1;
  ctx.strokeRect(PX, PY, PS, PS);
  ctx.beginPath();
  ctx.moveTo(PX, sy(0));
  ctx.lineTo(PX + PS, sy(0));
  ctx.moveTo(sx(0), PY);
  ctx.lineTo(sx(0), PY + PS);
  ctx.stroke();
  [-1, 0, 1].forEach((v) => {
    text(String(v), sx(v), PY + PS + 15, 12, MUTED, 'center');
    text(String(v), PX - 7, sy(v) + 4, 12, MUTED, 'right');
  });
  text('x (first number)', PX + PS / 2, PY + PS + 31, 12, MUTED, 'center');
  text('y', PX - 28, PY + 12, 12, MUTED, 'center');

  ctx.save();
  ctx.beginPath();
  ctx.rect(PX, PY, PS, PS);
  ctx.clip();
  // Error segments.
  ctx.strokeStyle = 'rgba(107,101,90,0.6)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < N; i++) {
    ctx.moveTo(sx(pts[i][0]), sy(pts[i][1]));
    ctx.lineTo(sx(ev.recon[i][0]), sy(ev.recon[i][1]));
  }
  ctx.stroke();
  // Decoder curve.
  ctx.strokeStyle = TEAL;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ev.curve.forEach(([x, y], i) => (i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y))));
  ctx.stroke();
  // Data (circles) and reconstructions (squares).
  ctx.fillStyle = INK;
  for (let i = 0; i < N; i++) {
    ctx.beginPath();
    ctx.arc(sx(pts[i][0]), sy(pts[i][1]), 3, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.fillStyle = RUST;
  for (let i = 0; i < N; i++) ctx.fillRect(sx(ev.recon[i][0]) - 2.5, sy(ev.recon[i][1]) - 2.5, 5, 5);
  ctx.restore();

  // Loss plot.
  text('Error while training (log scale)', LX - 40, 22, 13, INK, 'left', '600');
  ctx.strokeStyle = RULE;
  ctx.lineWidth = 1;
  ctx.strokeRect(LX, LY, LW, LH);
  [1, 0.01, 0.0001].forEach((v) => {
    ctx.beginPath();
    ctx.moveTo(LX, ly(v));
    ctx.lineTo(LX + LW, ly(v));
    ctx.stroke();
    text(String(v), LX - 6, ly(v) + 4, 11, MUTED, 'right');
  });
  text('0', LX, LY + LH + 15, 11, MUTED, 'center');
  text(`${STEPS} steps`, LX + LW, LY + LH + 15, 11, MUTED, 'right');
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(LX, ly(pcaMse));
  ctx.lineTo(LX + LW, ly(pcaMse));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = RUST;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  state.hist.forEach((v, i) => (i ? ctx.lineTo(lx(i * HIST_EVERY), ly(v)) : ctx.moveTo(lx(0), ly(v))));
  ctx.stroke();

  // Legend.
  const gx = LX - 40;
  let gy = 262;
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(gx + 5, gy - 4, 3, 0, 2 * Math.PI);
  ctx.fill();
  text('data point', gx + 20, gy, 12, MUTED);
  ctx.fillStyle = RUST;
  ctx.fillRect(gx + 128, gy - 7, 6, 6);
  text('its rebuilt copy', gx + 142, gy, 12, MUTED);
  gy += 20;
  ctx.strokeStyle = 'rgba(107,101,90,0.9)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(gx, gy - 4);
  ctx.lineTo(gx + 12, gy - 4);
  ctx.stroke();
  text('error of that point', gx + 20, gy, 12, MUTED);
  gy += 20;
  ctx.strokeStyle = TEAL;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(gx, gy - 4);
  ctx.lineTo(gx + 12, gy - 4);
  ctx.stroke();
  text('decoder output over the data codes', gx + 20, gy, 12, MUTED);
  gy += 20;
  ctx.strokeStyle = RUST;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(gx, gy - 4);
  ctx.lineTo(gx + 12, gy - 4);
  ctx.stroke();
  text('autoencoder error', gx + 20, gy, 12, MUTED);
  gy += 20;
  ctx.setLineDash([4, 3]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(gx, gy - 4);
  ctx.lineTo(gx + 12, gy - 4);
  ctx.stroke();
  ctx.setLineDash([]);
  text('best straight line (PCA)', gx + 20, gy, 12, MUTED);
  text('Toy setting: 120 points, 2-8-1-8-2 network.', gx, 372, 11, MUTED);
  text('Errors are on the training points.', gx, 387, 11, MUTED);
}

// ---------- Controls and readout ----------
function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  kids.forEach((k) => node.append(k));
  return node;
}
const fmt = (v) => (Number.isFinite(v) ? v.toPrecision(3) : 'n/a');

const dataSelect = el('select');
dataSelect.setAttribute('aria-label', 'Shape of the data');
Object.entries(DATASETS).forEach(([k, d]) => dataSelect.append(el('option', { value: k, textContent: d.label })));
dataSelect.value = state.data;

const actButtons = {};
[['linear', 'Linear'], ['tanh', 'Tanh (bends)']].forEach(([key, label]) => {
  actButtons[key] = el('button', { type: 'button', textContent: label });
});
const pauseBtn = el('button', { type: 'button', textContent: 'Pause' });
const restartBtn = el('button', { type: 'button', textContent: 'Restart with new random weights' });

const cellAe = el('td');
const cellPca = el('td');
const rowAeHead = el('th', { scope: 'row' });
const table = el(
  'table',
  {},
  el('caption', { textContent: 'Mean squared reconstruction error per point' }),
  el('tbody', {}, el('tr', {}, rowAeHead, cellAe), el('tr', {}, el('th', { scope: 'row', textContent: 'Best straight line (PCA)' }), cellPca)),
);
const status = el('p', { role: 'status' });
const readout = el('div', {}, table, status);
readout.style.flexBasis = '100%';
table.style.borderCollapse = 'collapse';
[rowAeHead, cellAe, cellPca].forEach((c) => (c.style.padding = '2px 12px 2px 0'));
table.querySelectorAll('th').forEach((c) => { c.style.textAlign = 'left'; c.style.fontWeight = '400'; c.style.padding = '2px 12px 2px 0'; });
table.querySelector('caption').style.cssText = 'text-align:left;color:#6b655a;padding-bottom:2px';
status.style.margin = '4px 0 0';

function refreshButtons() {
  Object.entries(actButtons).forEach(([key, b]) => {
    const on = key === state.act;
    b.setAttribute('aria-pressed', String(on));
    b.style.background = on ? RUST : '#fff';
    b.style.color = on ? '#fff' : RUST;
  });
  pauseBtn.textContent = state.running ? 'Pause' : 'Resume';
  pauseBtn.disabled = state.step >= STEPS;
}

// Numbers in the table: always computed from the same evaluation as the drawing.
function updateNumbers() {
  const ev = evaluate();
  rowAeHead.textContent = `Autoencoder with a 1-number code, step ${state.step} of ${STEPS}`;
  cellAe.textContent = fmt(ev.mse);
  cellPca.textContent = fmt(getData(state.data).pcaMse);
}

// Sentence for the live region and the canvas description. Only set on user input and when a run ends.
function describe(prefix) {
  const ev = evaluate();
  const pca = getData(state.data).pcaMse;
  const a = fmt(ev.mse), p = fmt(pca);
  let verdict;
  if (state.running && state.step < STEPS) verdict = '';
  else if (state.step < STEPS) verdict = `Error so far ${a}; the best straight line gives ${p}.`;
  else if (ev.mse < pca * 0.8) verdict = `Final error ${a} is below the best straight line's ${p}, so the code is doing better than a straight-line summary.`;
  else if (ev.mse > pca * 1.2) verdict = `Final error ${a} is above the best straight line's ${p}; this run did not reach it. Try restarting.`;
  else verdict = `Final error ${a} is about the same as the best straight line's ${p}.`;
  status.textContent = `${prefix} ${verdict}`.trim();
  canvas.setAttribute(
    'aria-label',
    `Scatter plot of 120 points along ${DATASETS[state.data].word}, with the autoencoder's rebuilt copies and a chart of error against training step. ${status.textContent}`,
  );
}

function start(prefix) {
  state.step = 0;
  state.hist = [];
  state.running = true;
  state.ev = null;
  state.evalAt = -1;
  state.dirty = true;
  initNet(state.seed);
  lastReadout = performance.now();
  refreshButtons();
  updateNumbers();
  describe(prefix || `Training on ${DATASETS[state.data].word} with ${state.act === 'linear' ? 'linear' : 'tanh'} hidden units.`);
}

dataSelect.addEventListener('change', () => {
  state.data = dataSelect.value;
  start();
});
Object.entries(actButtons).forEach(([key, b]) =>
  b.addEventListener('click', () => {
    state.act = key;
    start();
  }),
);
pauseBtn.addEventListener('click', () => {
  state.running = !state.running;
  refreshButtons();
  updateNumbers();
  describe(state.running ? 'Resumed.' : `Paused at step ${state.step}.`);
});
restartBtn.addEventListener('click', () => {
  state.seed += 1;
  start('Restarted with new random weights.');
});

controls.append(
  el('label', {}, 'Data ', dataSelect),
  el('span', {}, 'Hidden units:'),
  actButtons.linear,
  actButtons.tanh,
  pauseBtn,
  restartBtn,
  readout,
);

// Hide the controls until the frame has a width (the page can report a height while the frame is 0 px wide).
let shown = false;
function checkWidth() {
  if (!shown && canvas.getBoundingClientRect().width > 0) {
    shown = true;
    controls.style.display = '';
  }
}
controls.style.display = 'none';
if (typeof ResizeObserver === 'function') new ResizeObserver(checkWidth).observe(document.documentElement);

// ---------- Loop ----------
let lastReadout = 0;
function frame() {
  checkWidth();
  if (state.running && state.step < STEPS) {
    let mse = NaN;
    for (let i = 0; i < PER_FRAME && state.step < STEPS; i++) {
      mse = trainStep();
      if (state.step % HIST_EVERY === 0) state.hist.push(mse);
      state.step += 1;
    }
    if (!netIsFinite()) {
      // Should not happen with these settings; start again from other weights rather than show NaN.
      state.seed += 1;
      start('Training restarted from new random weights.');
    } else {
      state.dirty = true;
      const now = performance.now();
      if (state.step >= STEPS) {
        state.running = false;
        refreshButtons();
        updateNumbers();
        describe('Training finished.');
      } else if (now - lastReadout > 400) {
        lastReadout = now;
        updateNumbers();
      }
    }
  }
  if (state.dirty) {
    draw();
    state.dirty = false;
  }
  requestAnimationFrame(frame);
}

refreshButtons();
start();
requestAnimationFrame(frame);
