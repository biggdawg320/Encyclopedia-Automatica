// Curse of dimensionality: distances from one random point to 500 others
// bunch together as the number of dimensions grows.

const canvas = document.getElementById('demo');
const ctx = canvas.getContext('2d');
const controls = document.getElementById('controls');
const W = canvas.width;
const H = canvas.height;

const C = {
  bg: '#fffdf8', ink: '#1d1b17', muted: '#6b655a', rule: '#d9d1bf',
  rust: '#b4441f', teal: '#1c7a82', gold: '#d4a72c', violet: '#7b6fa8',
};

const N = 500;          // data points
const BINS = 50;        // histogram bins over [0, 1]
const DIMS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 70, 100, 150, 200, 300, 500, 700, 1000];
const TRIALS = 5;       // samples averaged for the right-hand curve

// Distances from a random query to N random points in the unit cube [0,1]^d,
// divided by sqrt(d) so the longest possible distance (the cube's diagonal) is 1.
function sampleDistances(d) {
  const q = new Float64Array(d);
  for (let j = 0; j < d; j++) q[j] = Math.random();
  const out = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    let s = 0;
    for (let j = 0; j < d; j++) {
      const t = Math.random() - q[j];
      s += t * t;
    }
    out[i] = Math.sqrt(s / d);
  }
  return out;
}

function stats(dist) {
  let mn = Infinity, mx = 0, sum = 0;
  for (const v of dist) { if (v < mn) mn = v; if (v > mx) mx = v; sum += v; }
  mn = Math.max(mn, 1e-9);
  return { min: mn, max: mx, mean: sum / dist.length, ratio: mx / mn };
}

// Precompute the average farthest/nearest ratio for every dimension (geometric mean of trials).
const curve = DIMS.map((d) => {
  let logSum = 0;
  for (let t = 0; t < TRIALS; t++) logSum += Math.log(stats(sampleDistances(d)).ratio);
  return Math.exp(logSum / TRIALS);
});

const s = {
  idx: 0, dist: null, st: null, bars: new Float64Array(BINS), target: new Float64Array(BINS),
  sweep: true, lastStep: 0,
};

function resample() {
  const d = DIMS[s.idx];
  s.dist = sampleDistances(d);
  s.st = stats(s.dist);
  s.target.fill(0);
  for (const v of s.dist) s.target[Math.min(BINS - 1, Math.floor(v * BINS))] += 1;
  dimOut.value = String(d);
  ratioOut.value = s.st.ratio.toFixed(s.st.ratio < 10 ? 2 : 0);
}

// ---------- controls ----------
function el(tag, props, parent) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  (parent || controls).appendChild(e);
  return e;
}
const lab = el('label', { textContent: 'Dimensions d ' });
const slider = el('input', { type: 'range', min: '0', max: String(DIMS.length - 1), step: '1', value: '0' }, lab);
slider.setAttribute('aria-label', 'Number of dimensions');
const dimOut = el('output', { value: '1' }, lab);
const resBtn = el('button', { type: 'button', textContent: 'New random points' });
const swLab = el('label', { textContent: ' Sweep through dimensions' });
const swBox = el('input', { type: 'checkbox', checked: true });
swLab.prepend(swBox);
const rLab = el('label', { textContent: 'Farthest ÷ nearest: ' });
const ratioOut = el('output', { value: '' }, rLab);

slider.addEventListener('input', () => {
  s.idx = Number(slider.value);
  s.sweep = false;
  swBox.checked = false;
  resample();
});
resBtn.addEventListener('click', resample);
swBox.addEventListener('change', () => { s.sweep = swBox.checked; s.lastStep = performance.now(); });

// ---------- drawing ----------
const HL = { x: 50, y: 70, w: 360, h: 236 };   // histogram panel
const PR = { x: 490, y: 70, w: 210, h: 236 };  // ratio-vs-d panel
const LOG_D_MAX = Math.log10(1000);
const LOG_R_MAX = 4; // ratio axis 1 .. 10^4

function text(str, x, y, colour, font, align) {
  ctx.fillStyle = colour || C.ink;
  ctx.font = font || '12px system-ui, sans-serif';
  ctx.textAlign = align || 'left';
  ctx.fillText(str, x, y);
}

function drawHistogram() {
  const { x, y, w, h } = HL;
  const d = DIMS[s.idx];
  text(`Distances from one random point to ${N} others, d = ${d}`, x - 30, 28, C.ink, '600 15px Georgia, serif');
  text('Uniform random points in a unit cube; distance ÷ √d, so the cube diagonal = 1', x - 30, 48, C.muted);

  let peak = 1;
  for (let i = 0; i < BINS; i++) peak = Math.max(peak, s.bars[i]);
  const bw = w / BINS;
  ctx.fillStyle = C.violet;
  for (let i = 0; i < BINS; i++) {
    const bh = (s.bars[i] / peak) * (h - 10);
    ctx.fillRect(x + i * bw + 0.5, y + h - bh, Math.max(1, bw - 1), bh);
  }

  // axes
  ctx.strokeStyle = C.rule; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x, y + h); ctx.lineTo(x + w, y + h); ctx.moveTo(x, y); ctx.lineTo(x, y + h); ctx.stroke();
  for (let t = 0; t <= 5; t++) {
    const tx = x + (t / 5) * w;
    text((t / 5).toFixed(1), tx, y + h + 16, C.muted, '11px system-ui, sans-serif', 'center');
  }
  text('scaled distance', x + w / 2, y + h + 32, C.muted, '12px system-ui, sans-serif', 'center');
  ctx.save(); ctx.translate(x - 12, y + h / 2); ctx.rotate(-Math.PI / 2);
  text('how many points', 0, 0, C.muted, '12px system-ui, sans-serif', 'center'); ctx.restore();

  // nearest and farthest markers, with shape (line style) and label, not just colour
  const mark = (v, colour, label, dash, row) => {
    const mx = x + Math.min(1, v) * w;
    ctx.strokeStyle = colour; ctx.lineWidth = 2; ctx.setLineDash(dash);
    ctx.beginPath(); ctx.moveTo(mx, y - 4); ctx.lineTo(mx, y + h); ctx.stroke(); ctx.setLineDash([]);
    const right = mx > x + w - 90;
    text(label, mx + (right ? -4 : 4), y + 8 + row * 14, colour, '600 12px system-ui, sans-serif', right ? 'right' : 'left');
  };
  mark(s.st.min, C.teal, `nearest ${s.st.min.toFixed(3)}`, [], 0);
  mark(s.st.max, C.rust, `farthest ${s.st.max.toFixed(3)}`, [6, 4], 1);
}

function drawRatioPlot() {
  const { x, y, w, h } = PR;
  text('Farthest ÷ nearest vs d', x - 20, y - 14, C.ink, '600 13px system-ui, sans-serif');
  const px = (d) => x + (Math.log10(d) / LOG_D_MAX) * w;
  const py = (r) => y + h - (Math.min(LOG_R_MAX, Math.log10(Math.max(1, r))) / LOG_R_MAX) * h;

  ctx.strokeStyle = C.rule; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + h); ctx.lineTo(x + w, y + h); ctx.stroke();
  for (let k = 0; k <= LOG_R_MAX; k++) {
    const ty = py(Math.pow(10, k));
    ctx.beginPath(); ctx.moveTo(x - 3, ty); ctx.lineTo(x + w, ty); ctx.strokeStyle = k === 0 ? C.ink : C.rule; ctx.stroke();
    text(['1', '10', '100', '1000', '10⁴'][k], x - 6, ty + 4, C.muted, '11px system-ui, sans-serif', 'right');
  }
  for (const d of [1, 10, 100, 1000]) text(String(d), px(d), y + h + 16, C.muted, '11px system-ui, sans-serif', 'center');
  text('dimensions d (log scale)', x + w / 2, y + h + 32, C.muted, '12px system-ui, sans-serif', 'center');

  // averaged curve
  ctx.strokeStyle = C.gold; ctx.lineWidth = 2;
  ctx.beginPath();
  DIMS.forEach((d, i) => { const X = px(d), Y = py(curve[i]); if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); });
  ctx.stroke();
  ctx.fillStyle = C.gold;
  DIMS.forEach((d, i) => { ctx.beginPath(); ctx.arc(px(d), py(curve[i]), 2.5, 0, Math.PI * 2); ctx.fill(); });

  // current sample: ring marker
  const cx = px(DIMS[s.idx]), cy = py(s.st.ratio);
  ctx.strokeStyle = C.ink; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.stroke();
  text('● average of 5 samples   ○ this sample', x - 20, y + h + 54, C.muted, '11px system-ui, sans-serif');
  text('A ratio near 1 means the nearest point', x - 20, y + h + 70, C.muted, '11px system-ui, sans-serif');
  text('is barely nearer than the farthest.', x - 20, y + h + 85, C.muted, '11px system-ui, sans-serif');
}

function frame(now) {
  if (s.sweep && now - s.lastStep > 900) {
    s.lastStep = now;
    s.idx = (s.idx + 1) % DIMS.length;
    slider.value = String(s.idx);
    resample();
  }
  for (let i = 0; i < BINS; i++) s.bars[i] += (s.target[i] - s.bars[i]) * 0.2;

  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  drawHistogram();
  drawRatioPlot();
  text(`mean ${s.st.mean.toFixed(3)}`, HL.x + HL.w, HL.y + HL.h + 52, C.muted, '11px system-ui, sans-serif', 'right');
  requestAnimationFrame(frame);
}

resample();
s.bars.set(s.target);
s.lastStep = performance.now();
requestAnimationFrame(frame);
