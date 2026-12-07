// K-means: assign points to the nearest centre, move centres to the mean.

const canvas = document.getElementById('demo');
const ctx = canvas.getContext('2d');
const controls = document.getElementById('controls');
const W = canvas.width, H = canvas.height;
const COLOURS = ['#b4441f', '#1c7a82', '#d4a72c', '#7b6fa8', '#2e8b57', '#c0507a', '#4a6fa5', '#8a5a2b'];

let seed = 11;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());

const s = { points: [], centres: [], k: 3, phase: 'assign', iter: 0, running: false, done: false, trails: [] };

function blobs() {
  s.points = [];
  const blobsAt = [[180, 130], [520, 120], [360, 300], [600, 310]];
  for (const [cx, cy] of blobsAt) for (let i = 0; i < 45; i++) s.points.push({ x: cx + gauss() * 45, y: cy + gauss() * 38, c: -1 });
  restart();
}
function rings() {
  s.points = [];
  for (let i = 0; i < 160; i++) {
    const a = rand() * Math.PI * 2, r = i % 2 ? 60 + gauss() * 8 : 165 + gauss() * 8;
    s.points.push({ x: 360 + Math.cos(a) * r * 1.3, y: 200 + Math.sin(a) * r, c: -1 });
  }
  restart();
}
function restart() {
  const pool = [...s.points];
  s.centres = [];
  for (let i = 0; i < s.k && pool.length; i++) {
    const p = pool.splice(Math.floor(rand() * pool.length), 1)[0];
    s.centres.push({ x: p.x, y: p.y });
  }
  s.trails = s.centres.map((c) => [[c.x, c.y]]);
  s.points.forEach((p) => (p.c = -1));
  s.phase = 'assign';
  s.iter = 0;
  s.done = false;
}

function step() {
  if (s.done || !s.centres.length) return;
  if (s.phase === 'assign') {
    let changed = false;
    for (const p of s.points) {
      let best = 0, bd = Infinity;
      s.centres.forEach((c, i) => {
        const d = (p.x - c.x) ** 2 + (p.y - c.y) ** 2;
        if (d < bd) { bd = d; best = i; }
      });
      if (p.c !== best) { changed = true; p.c = best; }
    }
    if (!changed && s.iter > 0) { s.done = true; s.running = false; }
    s.phase = 'update';
  } else {
    s.centres.forEach((c, i) => {
      const mine = s.points.filter((p) => p.c === i);
      if (mine.length) {
        c.x = mine.reduce((a, p) => a + p.x, 0) / mine.length;
        c.y = mine.reduce((a, p) => a + p.y, 0) / mine.length;
      }
      s.trails[i].push([c.x, c.y]);
    });
    s.phase = 'assign';
    s.iter++;
  }
}

function inertia() {
  return s.points.reduce((a, p) => (p.c < 0 ? a : a + (p.x - s.centres[p.c].x) ** 2 + (p.y - s.centres[p.c].y) ** 2), 0);
}

function draw() {
  ctx.fillStyle = '#fffdf8';
  ctx.fillRect(0, 0, W, H);
  for (const p of s.points) {
    ctx.fillStyle = p.c < 0 ? '#9a927f' : COLOURS[p.c % COLOURS.length];
    ctx.globalAlpha = 0.8;
    ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  s.centres.forEach((c, i) => {
    const col = COLOURS[i % COLOURS.length];
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    s.trails[i].forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = col;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(c.x - 9, c.y - 9); ctx.lineTo(c.x + 9, c.y + 9);
    ctx.moveTo(c.x + 9, c.y - 9); ctx.lineTo(c.x - 9, c.y + 9);
    ctx.stroke();
  });
  ctx.fillStyle = '#6b655a';
  ctx.font = '13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  const next = s.done ? 'Converged: no point changed cluster.' : s.phase === 'assign' ? 'Next: assign each point to its nearest centre' : 'Next: move each centre to the mean of its points';
  ctx.fillText(next, 12, H - 12);
  out.iter.value = String(s.iter);
  out.inertia.value = s.points.some((p) => p.c >= 0) ? Math.round(inertia()).toLocaleString('en') : '–';
  runBtn.textContent = s.running ? 'Pause' : 'Run';
}

canvas.addEventListener('pointerdown', (e) => {
  const r = canvas.getBoundingClientRect();
  s.points.push({ x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H, c: -1 });
  s.done = false;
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
const k = el('input', { type: 'range', min: '1', max: '8', step: '1', value: '3' });
const kOut = el('output', { value: '3' });
k.addEventListener('input', () => { s.k = Number(k.value); kOut.value = k.value; restart(); });
const runBtn = button('Run', () => { s.running = !s.running; });
const out = { iter: el('output'), inertia: el('output') };
controls.append(
  el('label', {}, 'k ', k, kOut),
  button('Step', () => { s.running = false; step(); }),
  runBtn,
  button('New start', restart),
  button('Blobs', blobs),
  button('Rings', rings),
  button('Clear', () => { s.points = []; restart(); }),
  el('span', {}, 'Rounds ', out.iter),
  el('span', {}, 'Total squared distance ', out.inertia),
);

blobs();
let last = 0;
function frame(t) {
  if (s.running && t - last > 450) { step(); last = t; }
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
