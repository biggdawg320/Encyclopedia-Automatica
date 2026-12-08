// Build a curve from hidden units: what each activation function lets a one-hidden-layer network draw.
// Toy setting: the hidden units sit on an even grid and only the output weights are solved (least squares).

const canvas = document.getElementById('demo');
const ctx = canvas.getContext('2d');
const controls = document.getElementById('controls');
const W = canvas.width;
const H = canvas.height;

const INK = '#1d1b17', MUTED = '#6b655a', RULE = '#d9d1bf', RUST = '#b4441f', TEAL = '#1c7a82';

// Normal CDF through the Abramowitz-Stegun erf approximation (error below 2e-7).
function erf(x) {
  const sign = x < 0 ? -1 : 1;
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const poly = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  return sign * (1 - poly * Math.exp(-a * a));
}
const Phi = (z) => 0.5 * (1 + erf(z / Math.SQRT2));

// "slope" sets how sharp the hidden units are: sigmoid and GELU units get sharper as there are more of them.
const ACTS = {
  linear: { label: 'Linear', f: (z) => z, slope: () => 1, ramp: true, note: 'f(z) = z' },
  step: { label: 'Step', f: (z) => (z > 0 ? 1 : 0), slope: () => 1, ramp: false, note: 'f(z) = 1 if z > 0, else 0' },
  sigmoid: { label: 'Sigmoid', f: (z) => 1 / (1 + Math.exp(-z)), slope: (n) => 4 * n, ramp: false, note: 'f(z) = 1 / (1 + e^-z)' },
  relu: { label: 'ReLU', f: (z) => Math.max(0, z), slope: () => 1, ramp: true, note: 'f(z) = max(0, z)' },
  gelu: { label: 'GELU', f: (z) => z * Phi(z), slope: (n) => n, ramp: true, note: 'f(z) = z · Φ(z)' },
};
const TARGETS = {
  wave: { label: 'Wave', f: (x) => 0.8 * Math.sin(2 * Math.PI * x) },
  bump: { label: 'Bump', f: (x) => Math.exp(-10 * x * x) },
  jump: { label: 'Jump', f: (x) => (x < 0 ? -0.6 : 0.6) },
};

const state = { act: 'relu', target: 'wave', n: 5, showUnits: false };

// Plot geometry.
const PX = 52, PY = 54, PW = 480, PH = 262;
const YMIN = -1.3, YMAX = 1.3;
const sx = (x) => PX + ((x + 1) / 2) * PW;
const sy = (y) => PY + ((YMAX - y) / (YMAX - YMIN)) * PH;

// Sample grid for fitting and drawing.
const M = 161;
const xs = Array.from({ length: M }, (_, i) => -1 + (2 * i) / (M - 1));

// Solve A p = b by Gaussian elimination with partial pivoting. Returns null if it breaks down.
function solve(A, b) {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]];
    [b[i], b[p]] = [b[p], b[i]];
    if (Math.abs(A[i][i]) < 1e-14) return null;
    for (let r = i + 1; r < n; r++) {
      const f = A[r][i] / A[i][i];
      for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
      b[r] -= f * b[i];
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c];
    x[i] = s / A[i][i];
  }
  return x;
}

// Fit y = a0 + sum_i a_i * f(k (x - c_i)) / scale to the target by ridge-regularised least squares.
function fit() {
  const act = ACTS[state.act];
  const n = state.n;
  const k = act.slope(n);
  // Ramp-like units (ReLU, GELU, linear) are divided by k so every unit has the same scale.
  const scale = act.ramp ? k : 1;
  // Switch-on points on an even grid; the smooth, saturating units are shifted to cell centres.
  const centres = Array.from({ length: n }, (_, i) => -1 + (2 * i) / n + (act.ramp ? 0 : 1 / n));
  const feats = (x) => [1, ...centres.map((c) => act.f(k * (x - c)) / scale)];
  const F = xs.map(feats);
  const y = xs.map(TARGETS[state.target].f);
  const P = n + 1;
  const A = Array.from({ length: P }, () => new Array(P).fill(0));
  const b = new Array(P).fill(0);
  for (let m = 0; m < M; m++) {
    for (let i = 0; i < P; i++) {
      b[i] += F[m][i] * y[m];
      for (let j = 0; j < P; j++) A[i][j] += F[m][i] * F[m][j];
    }
  }
  const trace = A.reduce((s, row, i) => s + row[i], 0) / P;
  for (let i = 0; i < P; i++) A[i][i] += 1e-8 * trace + 1e-12;
  let a = solve(A, b);
  if (!a || a.some((v) => !Number.isFinite(v))) a = new Array(P).fill(0);
  const pred = F.map((row) => row.reduce((s, v, i) => s + v * a[i], 0));
  const rms = Math.sqrt(pred.reduce((s, p, m) => s + (p - y[m]) ** 2, 0) / M);
  return { a, F, pred, y, rms, centres };
}

function line(points, colour, width, dash) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.setLineDash(dash || []);
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawInset(act) {
  const ix = 566, iy = 74, size = 130, range = 3;
  const tx = (z) => ix + ((z + range) / (2 * range)) * size;
  const ty = (v) => iy + ((range - v) / (2 * range)) * size;
  ctx.fillStyle = INK;
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('The activation function', ix, iy - 22);
  ctx.fillStyle = MUTED;
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillText(act.note, ix, iy - 8);
  ctx.strokeStyle = RULE;
  ctx.lineWidth = 1;
  ctx.strokeRect(ix, iy, size, size);
  ctx.beginPath();
  ctx.moveTo(ix, ty(0));
  ctx.lineTo(ix + size, ty(0));
  ctx.moveTo(tx(0), iy);
  ctx.lineTo(tx(0), iy + size);
  ctx.stroke();
  const pts = [];
  for (let i = 0; i <= 120; i++) {
    const z = -range + (2 * range * i) / 120;
    const v = Math.max(-range, Math.min(range, act.f(z)));
    pts.push([tx(z), ty(v)]);
  }
  line(pts, RUST, 2.5);
  ctx.fillStyle = MUTED;
  ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('z and f(z), both from −3 to 3', ix + size / 2, iy + size + 15);
}

function draw() {
  const act = ACTS[state.act];
  const r = fit();
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#fffdf8';
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = INK;
  ctx.font = '600 16px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(`${state.n} hidden unit${state.n === 1 ? '' : 's'}, ${act.label} activation`, PX, 28);
  ctx.fillStyle = MUTED;
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText('Can the network draw the dashed target?', PX, 44);

  // Axes.
  ctx.strokeStyle = RULE;
  ctx.lineWidth = 1;
  ctx.strokeRect(PX, PY, PW, PH);
  ctx.beginPath();
  ctx.moveTo(PX, sy(0));
  ctx.lineTo(PX + PW, sy(0));
  ctx.stroke();
  ctx.fillStyle = MUTED;
  ctx.font = '12px system-ui, sans-serif';
  ctx.textAlign = 'right';
  [-1, 0, 1].forEach((v) => ctx.fillText(String(v), PX - 6, sy(v) + 4));
  ctx.textAlign = 'center';
  [-1, -0.5, 0, 0.5, 1].forEach((v) => ctx.fillText(String(v), sx(v), PY + PH + 16));
  ctx.fillText('input x', PX + PW / 2, PY + PH + 34);

  ctx.save();
  ctx.beginPath();
  ctx.rect(PX, PY, PW, PH);
  ctx.clip();
  if (state.showUnits) {
    for (let i = 0; i < state.n; i++) {
      const pts = xs.map((x, m) => [sx(x), sy(r.a[i + 1] * r.F[m][i + 1])]);
      line(pts, TEAL, 1, []);
    }
  }
  line(xs.map((x, m) => [sx(x), sy(r.y[m])]), INK, 2, [6, 4]);
  line(xs.map((x, m) => [sx(x), sy(r.pred[m])]), RUST, 3);
  ctx.restore();

  // Where each hidden unit switches on.
  ctx.fillStyle = TEAL;
  r.centres.forEach((c) => {
    const x = sx(c);
    ctx.beginPath();
    ctx.moveTo(x - 4, PY + PH);
    ctx.lineTo(x + 4, PY + PH);
    ctx.lineTo(x, PY + PH - 7);
    ctx.fill();
  });

  // Legend.
  const ly = PY + PH + 54;
  line([[PX, ly], [PX + 28, ly]], INK, 2, [6, 4]);
  line([[PX + 150, ly], [PX + 178, ly]], RUST, 3);
  ctx.fillStyle = MUTED;
  ctx.font = '12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('target', PX + 34, ly + 4);
  ctx.fillText('network output', PX + 184, ly + 4);
  ctx.fillStyle = TEAL;
  ctx.beginPath();
  ctx.moveTo(PX + 300, ly + 4);
  ctx.lineTo(PX + 308, ly + 4);
  ctx.lineTo(PX + 304, ly - 3);
  ctx.fill();
  ctx.fillStyle = MUTED;
  ctx.fillText(state.showUnits ? 'unit position; teal lines: each unit’s contribution' : 'where each unit switches', PX + 314, ly + 4);

  drawInset(act);

  // Error readout and message.
  ctx.fillStyle = INK;
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`Error (RMS): ${r.rms.toFixed(3)}`, 566, 246);
  ctx.fillStyle = MUTED;
  ctx.font = '12px system-ui, sans-serif';
  wrap(NOTES[state.act], 566, 266, 148, 15);
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillText('Toy fit: unit positions fixed, output weights solved by least squares, no gradient training.', PX, ly + 24);
}

const NOTES = {
  linear: 'Always a straight line: stacked linear layers collapse into one linear map.',
  step: 'A staircase, flat between jumps, so smooth curves need many units.',
  sigmoid: 'Smooth S-shaped steps added together.',
  relu: 'Straight pieces, bent where each unit switches on.',
  gelu: 'Like ReLU, but with smooth bends.',
};

// Draw text wrapped to a pixel width.
function wrap(text, x, y, maxWidth, lineHeight) {
  let row = '';
  let yy = y;
  text.split(' ').forEach((word) => {
    const trial = row ? `${row} ${word}` : word;
    if (row && ctx.measureText(trial).width > maxWidth) {
      ctx.fillText(row, x, yy);
      yy += lineHeight;
      row = word;
    } else {
      row = trial;
    }
  });
  if (row) ctx.fillText(row, x, yy);
}

function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  kids.forEach((k) => node.append(k));
  return node;
}

const actButtons = {};
function refreshButtons() {
  Object.entries(actButtons).forEach(([key, b]) => {
    const on = key === state.act;
    b.setAttribute('aria-pressed', String(on));
    b.style.background = on ? RUST : '#fff';
    b.style.color = on ? '#fff' : RUST;
  });
}
Object.entries(ACTS).forEach(([key, a]) => {
  const b = el('button', { type: 'button', textContent: a.label });
  b.addEventListener('click', () => {
    state.act = key;
    refreshButtons();
    draw();
  });
  actButtons[key] = b;
});

const nRange = el('input', { type: 'range', min: '1', max: '20', step: '1', value: String(state.n) });
nRange.setAttribute('aria-label', 'Number of hidden units');
const nOut = el('output', { value: String(state.n) });
nRange.addEventListener('input', () => {
  state.n = Number(nRange.value);
  nOut.value = String(state.n);
  draw();
});

const targetSelect = el('select');
targetSelect.setAttribute('aria-label', 'Target curve');
Object.entries(TARGETS).forEach(([key, t]) => targetSelect.append(el('option', { value: key, textContent: t.label })));
targetSelect.value = state.target;
targetSelect.addEventListener('change', () => {
  state.target = targetSelect.value;
  draw();
});

const unitsBox = el('input', { type: 'checkbox' });
unitsBox.addEventListener('change', () => {
  state.showUnits = unitsBox.checked;
  draw();
});

controls.append(
  el('span', {}, 'Activation:'),
  ...Object.values(actButtons),
  el('label', {}, 'Hidden units ', nRange, nOut),
  el('label', {}, 'Target ', targetSelect),
  el('label', {}, unitsBox, 'Show each unit'),
);

refreshButtons();
draw();
