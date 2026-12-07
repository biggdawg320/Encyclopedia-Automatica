// Collatz trajectories and stopping times.

const canvas = document.getElementById('demo');
const ctx = canvas.getContext('2d');
const controls = document.getElementById('controls');
const W = canvas.width, H = canvas.height;
const L = { x: 46, y: 30, w: 330, h: 320 };
const R = { x: 430, y: 30, w: 270, h: 320 };
const N = 10000;

function path(n) {
  const out = [n];
  while (n !== 1 && out.length < 2000) {
    n = n % 2 === 0 ? n / 2 : 3 * n + 1;
    out.push(n);
  }
  return out;
}

const steps = new Int32Array(N + 1);
let maxSteps = 0;
for (let n = 1; n <= N; n++) {
  let x = n, c = 0;
  while (x !== 1) {
    x = x % 2 === 0 ? x / 2 : 3 * x + 1;
    c++;
  }
  steps[n] = c;
  if (c > maxSteps) maxSteps = c;
}

const s = { n: 27, shown: 0, p: path(27) };

function setN(n) {
  n = Math.max(1, Math.min(1e12, Math.floor(n) || 1));
  s.n = n;
  s.p = path(n);
  s.shown = 0;
  input.value = String(n);
}

function draw() {
  ctx.fillStyle = '#fffdf8';
  ctx.fillRect(0, 0, W, H);
  const p = s.p;
  const peak = Math.max(...p);
  const logMax = Math.log10(Math.max(peak, 10));
  const lx = (i) => L.x + (i / Math.max(1, p.length - 1)) * L.w;
  const ly = (v) => L.y + L.h - (Math.log10(v) / logMax) * L.h;

  // Left: trajectory, log scale
  ctx.strokeStyle = '#d9d1bf';
  ctx.lineWidth = 1;
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = '#9a927f';
  ctx.textAlign = 'right';
  for (let e = 0; e <= Math.ceil(logMax); e++) {
    if (e > logMax) break;
    const y = ly(10 ** e);
    ctx.beginPath(); ctx.moveTo(L.x, y); ctx.lineTo(L.x + L.w, y); ctx.stroke();
    ctx.fillText(e === 0 ? '1' : `10${e === 1 ? '' : String(e).replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d])}`, L.x - 6, y + 4);
  }
  const k = Math.min(p.length, s.shown);
  ctx.strokeStyle = '#b4441f';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < k; i++) (i ? ctx.lineTo(lx(i), ly(p[i])) : ctx.moveTo(lx(i), ly(p[i])));
  ctx.stroke();
  if (k) {
    ctx.fillStyle = '#b4441f';
    ctx.beginPath(); ctx.arc(lx(k - 1), ly(p[k - 1]), 4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#1d1b17';
  ctx.textAlign = 'left';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText(`Start ${s.n.toLocaleString('en')}: ${p.length - 1} steps, peak ${peak.toLocaleString('en')}`, L.x, L.y - 12);
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = '#6b655a';
  if (k) ctx.fillText(`now at ${p[k - 1].toLocaleString('en')}`, L.x, L.y + L.h + 20);

  // Right: stopping time scatter
  ctx.fillStyle = '#1d1b17';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText('Steps to reach 1, for 1 to 10,000', R.x, R.y - 12);
  ctx.strokeStyle = '#d9d1bf';
  ctx.strokeRect(R.x, R.y, R.w, R.h);
  ctx.fillStyle = 'rgba(28,122,130,.45)';
  for (let n = 1; n <= N; n++) {
    ctx.fillRect(R.x + (n / N) * R.w, R.y + R.h - (steps[n] / maxSteps) * R.h, 1.2, 1.2);
  }
  if (s.n <= N) {
    const x = R.x + (s.n / N) * R.w, y = R.y + R.h - (steps[s.n] / maxSteps) * R.h;
    ctx.strokeStyle = '#b4441f';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = '#9a927f';
  ctx.textAlign = 'left';
  ctx.fillText('click to pick a start', R.x, R.y + R.h + 16);
  ctx.textAlign = 'right';
  ctx.fillText(`max ${maxSteps} steps`, R.x + R.w, R.y + R.h + 16);
}

canvas.addEventListener('pointerdown', (e) => {
  const r = canvas.getBoundingClientRect();
  const x = ((e.clientX - r.left) / r.width) * W;
  if (x >= R.x && x <= R.x + R.w) setN(((x - R.x) / R.w) * N);
});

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
const input = el('input', { type: 'number', min: '1', max: '1000000000000', value: '27', style: 'width:9em' });
input.addEventListener('change', () => setN(Number(input.value)));
controls.append(
  el('label', {}, 'Start at ', input),
  button('27', () => setN(27)),
  button('97', () => setN(97)),
  button('871', () => setN(871)),
  button('Random', () => setN(1 + Math.floor(Math.random() * 1e6))),
  button('n + 1', () => setN(s.n + 1)),
);

function frame() {
  if (s.shown < s.p.length) s.shown += Math.max(1, Math.ceil(s.p.length / 90));
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
