// A ⇌ B: molecules flip at random with temperature-dependent rates.
// The forward reaction absorbs heat (endothermic), so heating shifts the mix toward B.

const canvas = document.getElementById('demo');
const ctx = canvas.getContext('2d');
const controls = document.getElementById('controls');
const W = canvas.width, H = canvas.height;
const BOX = { x: 14, y: 14, w: 400, h: 372 };
const CHART = { x: 450, y: 30, w: 250, h: 300 };
const CA = '#d9622b', CB = '#1c7a82';

const s = { T: 300, mols: [], history: [], frame: 0 };

// Arrhenius rates. Forward barrier is higher than reverse, so the forward step is endothermic.
const rates = () => ({ kf: 60 * Math.exp(-3000 / s.T), kr: 60 * Math.exp(-2400 / s.T) * 0.15 });

function add(n, type) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = 0.6 + Math.random() * 0.8;
    s.mols.push({
      x: BOX.x + 8 + Math.random() * (BOX.w - 16),
      y: BOX.y + 8 + Math.random() * (BOX.h - 16),
      vx: Math.cos(a) * v, vy: Math.sin(a) * v, type, flash: 0,
    });
  }
}
function reset() {
  s.mols = [];
  s.history = [];
  add(160, 'A');
}

function tick() {
  const { kf, kr } = rates();
  const speed = Math.sqrt(s.T / 300);
  for (const m of s.mols) {
    m.x += m.vx * speed;
    m.y += m.vy * speed;
    if (m.x < BOX.x + 5 || m.x > BOX.x + BOX.w - 5) m.vx *= -1;
    if (m.y < BOX.y + 5 || m.y > BOX.y + BOX.h - 5) m.vy *= -1;
    m.x = Math.max(BOX.x + 5, Math.min(BOX.x + BOX.w - 5, m.x));
    m.y = Math.max(BOX.y + 5, Math.min(BOX.y + BOX.h - 5, m.y));
    const p = m.type === 'A' ? kf : kr;
    if (Math.random() < p) {
      m.type = m.type === 'A' ? 'B' : 'A';
      m.flash = 12;
    }
    if (m.flash) m.flash--;
  }
  if (s.frame++ % 4 === 0) {
    const a = s.mols.filter((m) => m.type === 'A').length;
    s.history.push([a, s.mols.length - a]);
    if (s.history.length > CHART.w) s.history.shift();
  }
}

function draw() {
  ctx.fillStyle = '#fffdf8';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#1d1b17';
  ctx.lineWidth = 2;
  ctx.strokeRect(BOX.x, BOX.y, BOX.w, BOX.h);
  for (const m of s.mols) {
    ctx.fillStyle = m.type === 'A' ? CA : CB;
    ctx.beginPath();
    if (m.type === 'A') ctx.arc(m.x, m.y, 4.5, 0, Math.PI * 2);
    else ctx.rect(m.x - 4.5, m.y - 4.5, 9, 9);
    ctx.fill();
    if (m.flash) {
      ctx.strokeStyle = `rgba(29,27,23,${m.flash / 12})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(m.x, m.y, 9, 0, Math.PI * 2); ctx.stroke();
    }
  }

  // Chart of counts over time
  const max = Math.max(10, ...s.history.map(([a, b]) => Math.max(a, b)));
  ctx.strokeStyle = '#d9d1bf';
  ctx.lineWidth = 1;
  ctx.strokeRect(CHART.x, CHART.y, CHART.w, CHART.h);
  for (const [k, col] of [[0, CA], [1, CB]]) {
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.beginPath();
    s.history.forEach((h, i) => {
      const x = CHART.x + i, y = CHART.y + CHART.h - (h[k] / max) * CHART.h;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    });
    ctx.stroke();
  }
  const { kf, kr } = rates();
  const K = kf / kr;
  const a = s.mols.filter((m) => m.type === 'A').length, b = s.mols.length - a;
  ctx.font = '13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = CA; ctx.fillText(`● A: ${a}`, CHART.x, CHART.y - 10);
  ctx.fillStyle = CB; ctx.fillText(`■ B: ${b}`, CHART.x + 80, CHART.y - 10);
  ctx.fillStyle = '#1d1b17';
  ctx.fillText(`Q = [B]/[A] = ${a ? (b / a).toFixed(2) : '∞'}`, CHART.x, CHART.y + CHART.h + 22);
  ctx.fillText(`K at ${Math.round(s.T)} K = ${K.toFixed(2)}`, CHART.x, CHART.y + CHART.h + 42);
  ctx.fillStyle = '#6b655a';
  ctx.fillText(a && Math.abs(b / a - K) / K < 0.15 ? 'At equilibrium (Q ≈ K)' : b / a < K ? 'Q < K: net reaction A → B' : 'Q > K: net reaction B → A', CHART.x, CHART.y + CHART.h + 62);
}

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  Object.assign(n, props);
  kids.forEach((x) => n.append(x));
  return n;
}
const button = (label, fn) => {
  const b = el('button', { type: 'button', textContent: label });
  b.addEventListener('click', fn);
  return b;
};
const temp = el('input', { type: 'range', min: '250', max: '450', step: '5', value: '300' });
const tOut = el('output', { value: '300 K' });
temp.addEventListener('input', () => { s.T = Number(temp.value); tOut.value = `${temp.value} K`; });
controls.append(
  el('label', {}, 'Temperature ', temp, tOut),
  button('Add 60 A', () => add(60, 'A')),
  button('Remove half the B', () => {
    let n = Math.floor(s.mols.filter((m) => m.type === 'B').length / 2);
    s.mols = s.mols.filter((m) => !(m.type === 'B' && n-- > 0));
  }),
  button('Reset', reset),
);

reset();
function frame() {
  tick();
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
