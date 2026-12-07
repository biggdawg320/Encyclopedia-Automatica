// Langton's ant and its multi-colour generalisations.

const canvas = document.getElementById('demo');
const ctx = canvas.getContext('2d');
const controls = document.getElementById('controls');
const W = canvas.width, H = canvas.height;
const CELL = 3;
const GW = Math.floor(W / CELL), GH = Math.floor(H / CELL);
const PALETTE = [[255, 253, 248], [29, 27, 23], [180, 68, 31], [28, 122, 130], [212, 167, 44], [123, 111, 168], [46, 139, 87], [192, 80, 122], [74, 111, 165], [138, 90, 43], [154, 146, 127], [217, 98, 43]];
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

const s = { rule: 'RL', grid: new Uint8Array(GW * GH), x: 0, y: 0, dir: 0, steps: 0, running: true, speed: 20, stopped: '' };
const img = ctx.createImageData(GW * CELL, GH * CELL);

function reset(rule = s.rule) {
  s.rule = rule;
  s.grid.fill(0);
  s.x = GW - 40;
  s.y = 30;
  s.dir = 0;
  s.steps = 0;
  s.stopped = '';
  s.running = true;
  for (let i = 0; i < img.data.length; i += 4) {
    img.data[i] = PALETTE[0][0]; img.data[i + 1] = PALETTE[0][1]; img.data[i + 2] = PALETTE[0][2]; img.data[i + 3] = 255;
  }
}

function paint(cx, cy, c) {
  const [r, g, b] = PALETTE[c % PALETTE.length];
  for (let dy = 0; dy < CELL; dy++) {
    let i = ((cy * CELL + dy) * GW * CELL + cx * CELL) * 4;
    for (let dx = 0; dx < CELL; dx++, i += 4) { img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; }
  }
}

function step(k) {
  const n = s.rule.length;
  for (let i = 0; i < k; i++) {
    const idx = s.y * GW + s.x;
    const c = s.grid[idx];
    s.dir = (s.dir + (s.rule[c] === 'R' ? 1 : 3)) % 4;
    const nc = (c + 1) % n;
    s.grid[idx] = nc;
    paint(s.x, s.y, nc);
    s.x += DIRS[s.dir][0];
    s.y += DIRS[s.dir][1];
    s.steps++;
    if (s.x < 0 || s.y < 0 || s.x >= GW || s.y >= GH) {
      s.running = false;
      s.stopped = 'The ant walked off the edge of the grid.';
      s.x = Math.max(0, Math.min(GW - 1, s.x));
      s.y = Math.max(0, Math.min(GH - 1, s.y));
      return;
    }
  }
}

function phase() {
  if (s.rule !== 'RL') return '';
  if (s.steps < 500) return 'simple patterns';
  if (s.steps < 9977) return 'chaos';
  return 'highway!';
}

function draw() {
  ctx.putImageData(img, 0, 0);
  ctx.fillStyle = '#d9622b';
  ctx.fillRect(s.x * CELL - 1, s.y * CELL - 1, CELL + 2, CELL + 2);
  ctx.fillStyle = 'rgba(255,253,248,.88)';
  ctx.fillRect(6, 6, 300, 22);
  ctx.fillStyle = '#1d1b17';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  const p = phase();
  ctx.fillText(`rule ${s.rule} · step ${s.steps.toLocaleString('en')}${p ? ` · ${p}` : ''}`, 12, 22);
  if (s.stopped) {
    ctx.fillStyle = 'rgba(255,253,248,.9)';
    ctx.fillRect(6, H - 30, 320, 22);
    ctx.fillStyle = '#b4441f';
    ctx.fillText(s.stopped, 12, H - 14);
  }
  runBtn.textContent = s.running ? 'Pause' : 'Run';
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
const runBtn = button('Pause', () => { if (!s.stopped) s.running = !s.running; });
const speed = el('input', { type: 'range', min: '0', max: '3', step: '0.1', value: String(Math.log10(20)) });
speed.addEventListener('input', () => { s.speed = Math.round(10 ** Number(speed.value)); });
const custom = el('input', { type: 'text', value: 'RL', size: 12, pattern: '[LRlr]{2,12}', title: '2 to 12 letters, L or R' });
custom.addEventListener('change', () => {
  const r = custom.value.toUpperCase().replace(/[^LR]/g, '').slice(0, 12);
  if (r.length >= 2) reset(r);
});
controls.append(
  runBtn,
  button('Restart', () => reset()),
  el('label', {}, 'Speed ', speed),
  ...['RL', 'LLRR', 'LRRRRRLLR', 'RRLLLRLLLRRR'].map((r) => button(r, () => { custom.value = r; reset(r); })),
  el('label', {}, 'Rule ', custom),
);

reset('RL');
function frame() {
  if (s.running) step(s.speed);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
