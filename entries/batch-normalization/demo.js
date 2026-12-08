// One feature of a layer, seen through a mini-batch, before and after batch normalization.
// The layer's values x come from a normal distribution (cut at 3 standard deviations) with a mean
// ("drift") and a standard deviation ("spread") chosen with the sliders, and are fed to a sigmoid.
//   normalize:  xhat = (x - mu) / sqrt(var + eps)     with the batch mean mu and batch variance var (divided by m)
//   sigmoid slope: s(x) * (1 - s(x)), at most 0.25 (at x = 0)
// Simplifications, all stated on the page: one feature, no training, gamma = 1 and beta = 0, eps = 1e-5.
// The slider values are whole tenths held as integers, and every number in the table, the status line and
// the canvas is computed from the same values that the code uses. The canvas text is only a picture of them.

const canvas = document.getElementById('demo');
const ctx = canvas.getContext('2d');
const controls = document.getElementById('controls');
controls.style.minWidth = '280px';

const INK = '#1d1b17', MUTED = '#6b655a', RULE = '#d9d1bf', RUST = '#b4441f', TEAL = '#1c7a82', PAPER = '#fffdf8';
const FONT = 'system-ui, sans-serif';

const EPS = 1e-5;
const MAXM = 64; // largest batch
const KEEP = 6; // batches remembered for the pinned example
const XMIN = -15, XMAX = 15; // |drift| <= 5 and spread <= 3 with values cut at 3 spreads keep every value inside this range

// ---------- A small seeded generator, so that the first view is the same every time ----------

let seed = 20150211;
function rand() { // mulberry32
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function normal() { // standard normal by Box-Muller, redrawn when it falls beyond 3
  for (let k = 0; k < 100; k++) {
    const z = Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
    if (Math.abs(z) <= 3) return z;
  }
  return 0;
}
// One draw: the first value is the "pinned" example, always one spread above the drift (z = 1).
function newDraw() {
  const z = [1];
  while (z.length < MAXM) z.push(normal());
  return z;
}

// ---------- The model ----------

const sigmoid = (x) => 1 / (1 + Math.exp(-x));
const slope = (x) => { const v = sigmoid(x); return v * (1 - v); };

function stats(values) {
  const n = values.length;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const variance = values.reduce((a, b) => a + (b - mean) * (b - mean), 0) / n;
  const avgSlope = values.reduce((a, b) => a + slope(b), 0) / n;
  return { mean, variance, sd: Math.sqrt(variance), avgSlope };
}

const state = { driftT: 40, spreadT: 15, m: 8, draws: [newDraw()] }; // driftT and spreadT are in tenths

function batchOf(z) {
  const drift = state.driftT / 10, spread = state.spreadT / 10;
  const xs = [];
  for (let i = 0; i < state.m; i++) xs.push(drift + spread * z[i]);
  const before = stats(xs);
  const xh = xs.map((x) => (x - before.mean) / Math.sqrt(before.variance + EPS));
  return { xs, xh, before, after: stats(xh) };
}

// ---------- Number formats ----------

const minus = (s) => s.replace('-', '−');
const fix = (v, d) => { const s = v.toFixed(d); return minus(/^-0\.?0*$/.test(s) ? s.slice(1) : s); };
const f1 = (v) => fix(v, 1), f2 = (v) => fix(v, 2), f4 = (v) => fix(v, 4);
const signed1 = (v) => (v > 0 ? '+' : '') + f1(v);

// ---------- Controls ----------

function addSlider(text, min, max, step, value, format, onInput) {
  const input = Object.assign(document.createElement('input'), { type: 'range', min: String(min), max: String(max), step: String(step), value: String(value) });
  const out = document.createElement('output');
  const label = document.createElement('label');
  out.style.minWidth = '3.5em';
  label.append(text + ' ', input, out);
  const show = () => { const t = format(Number(input.value)); out.value = t; input.setAttribute('aria-valuetext', t); };
  input.addEventListener('input', () => { show(); onInput(Number(input.value)); });
  show();
  controls.append(label);
  return input;
}

addSlider('Drift: centre the values are drawn around', -50, 50, 5, state.driftT, (v) => signed1(v / 10), (v) => { state.driftT = v; refresh(); });
addSlider('Spread: scale of the values drawn', 5, 30, 1, state.spreadT, (v) => f1(v / 10), (v) => { state.spreadT = v; refresh(); });
addSlider('Batch size', 2, MAXM, 1, state.m, (v) => String(v), (v) => { state.m = v; state.draws = [state.draws[state.draws.length - 1]]; refresh(); });

const drawButton = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Draw a new batch' });
drawButton.addEventListener('click', () => {
  state.draws.push(newDraw());
  if (state.draws.length > KEEP) state.draws.shift(); // drops the oldest draw, never the new one
  refresh();
});
controls.append(drawButton);

const status = document.createElement('output');
status.style.flexBasis = '100%';
status.style.display = 'block';
controls.append(status);

const table = document.createElement('table');
table.style.fontSize = '14px';
const caption = document.createElement('caption');
caption.style.textAlign = 'left';
const thead = document.createElement('thead');
thead.innerHTML = '<tr><th scope="col">Values</th><th scope="col">Mean</th><th scope="col">Std. dev.</th><th scope="col">Average sigmoid slope</th></tr>';
const tbody = document.createElement('tbody');
const rows = ['Before', 'After (γ = 1, β = 0)'].map((name) => {
  const tr = document.createElement('tr');
  const th = Object.assign(document.createElement('th'), { textContent: name });
  th.scope = 'row';
  const tds = [0, 1, 2].map(() => document.createElement('td'));
  tr.append(th, ...tds);
  tbody.append(tr);
  return tds;
});
table.append(caption, thead, tbody);
const tableBox = document.createElement('div');
tableBox.style.flexBasis = '100%';
tableBox.append(table);
controls.append(tableBox);

const note = document.createElement('p');
note.style.flexBasis = '100%';
note.style.fontSize = '13px';
note.textContent = 'Toy model: one feature, no training, ε = 0.00001. Drift and spread set where the values are drawn from; the table shows what the batch actually contains. The slope is the sigmoid’s derivative, at most 0.25. The pinned example (diamond) is always one spread above the drift. Moving drift or spread shifts the top plot but leaves the bottom plot almost unchanged.';
controls.append(note);

// ---------- Drawing (decorative; every result is also in the controls) ----------

const L = 56, R = 690, TOP1 = 34, TOP2 = 214, H = 112; // plot frames
const px = (x) => L + ((x - XMIN) / (XMAX - XMIN)) * (R - L);
const py = (v, top) => top + H * (1 - v);

function text(s, x, y, size, color, align, weight) {
  ctx.fillStyle = color;
  ctx.font = `${weight || 400} ${size}px ${FONT}`;
  ctx.textAlign = align || 'left';
  ctx.fillText(s, x, y);
}

function drawPanel(top, title, values, mean, pinned) {
  text(title, L, top - 10, 14, INK, 'left', 700);
  ctx.strokeStyle = RULE; ctx.lineWidth = 1;
  ctx.strokeRect(L, top, R - L, H);
  ctx.beginPath();
  ctx.moveTo(L, py(0.5, top)); ctx.lineTo(R, py(0.5, top));
  ctx.stroke();
  // the sigmoid
  ctx.strokeStyle = MUTED; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let k = 0; k <= 150; k++) {
    const x = XMIN + (k / 150) * (XMAX - XMIN);
    if (k === 0) ctx.moveTo(px(x), py(sigmoid(x), top)); else ctx.lineTo(px(x), py(sigmoid(x), top));
  }
  ctx.stroke();
  // the batch mean
  ctx.setLineDash([4, 4]); ctx.strokeStyle = INK; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(px(mean), top); ctx.lineTo(px(mean), top + H); ctx.stroke();
  ctx.setLineDash([]);
  text('mean', Math.min(px(mean) + 5, R - 34), top + H - 6, 12, INK, 'left', 600);
  // the values, as dots on the curve
  ctx.globalAlpha = 0.85; // the dots blend to about 3.8:1 against the background
  ctx.fillStyle = TEAL;
  values.slice(1).forEach((x) => { ctx.beginPath(); ctx.arc(px(x), py(sigmoid(x), top), 4.5, 0, Math.PI * 2); ctx.fill(); });
  ctx.globalAlpha = 1;
  const cx = px(pinned), cy = py(sigmoid(pinned), top);
  ctx.fillStyle = RUST; ctx.strokeStyle = PAPER; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(cx, cy - 8); ctx.lineTo(cx + 8, cy); ctx.lineTo(cx, cy + 8); ctx.lineTo(cx - 8, cy); ctx.closePath();
  ctx.stroke(); ctx.fill();
  // ticks
  for (let x = XMIN; x <= XMAX; x += 5) text(f1(x).replace('.0', ''), px(x), top + H + 15, 12, MUTED, 'center');
  text('1', L - 8, top + 5, 12, MUTED, 'right');
  text('0', L - 8, top + H, 12, MUTED, 'right');
  text('sigmoid', 4, top + H / 2 - 2, 12, MUTED, 'left');
  text('output', 4, top + H / 2 + 12, 12, MUTED, 'left');
}

function draw(b) {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawPanel(TOP1, 'Before: values x that the layer feeds to a sigmoid', b.xs, b.before.mean, b.xs[0]);
  drawPanel(TOP2, 'After normalization (γ = 1, β = 0): x̂ = (x − mean) / √(variance + ε)', b.xh, b.after.mean, b.xh[0]);
  text('teal dots: examples in the batch     diamond: the pinned example     dashed line: mean', L, 392, 12, MUTED, 'left');
}

// ---------- Refresh: runs once per user input, never per frame ----------

function refresh() {
  const draws = state.draws;
  const b = batchOf(draws[draws.length - 1]);
  draw(b);
  [[b.before], [b.after]].forEach(([st], i) => {
    rows[i][0].textContent = f2(st.mean);
    rows[i][1].textContent = f2(st.sd);
    rows[i][2].textContent = f4(st.avgSlope);
  });
  caption.textContent = `Measured on this batch of ${state.m} values (it differs a little from the drift and spread set above)`;
  const history = draws.map((z) => f2(batchOf(z).xh[0]));
  status.value = `Pinned example: ${f1(b.xs[0])} before, ${f2(b.xh[0])} after normalization. Its normalized value in the last ${draws.length} batch${draws.length === 1 ? '' : 'es'} of ${state.m}, oldest first: ${history.join(', ')}.`;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label',
    `Two plots of a batch of ${state.m} values on a sigmoid curve. Before: mean ${f2(b.before.mean)}, standard deviation ${f2(b.before.sd)}, average sigmoid slope ${f4(b.before.avgSlope)}. ` +
    `After normalization: mean ${f2(b.after.mean)}, standard deviation ${f2(b.after.sd)}, average sigmoid slope ${f4(b.after.avgSlope)}. ` +
    `The pinned example moves from ${f1(b.xs[0])} to ${f2(b.xh[0])}.`);
}

refresh();
