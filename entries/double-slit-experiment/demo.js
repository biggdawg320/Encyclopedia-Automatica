// Two-slit interference: wave field, intensity on the screen, and particle hits.

const canvas = document.getElementById('demo');
const ctx = canvas.getContext('2d');
const controls = document.getElementById('controls');
const W = canvas.width, H = canvas.height;

const BARRIER = 170, SCREEN = 560, HIST = 600;
const CELL = 4;
const s = { lambda: 18, d: 60, a: 6, which: false, single: false, t: 0, hits: new Array(H).fill(0), total: 0, firing: false };

function slits() {
  const c = H / 2;
  return s.single ? [c] : [c - s.d / 2, c + s.d / 2];
}

// Probability of landing at screen height y (unnormalised).
function intensity(y) {
  const k = (2 * Math.PI) / s.lambda;
  let re = 0, im = 0, incoherent = 0;
  for (const sy of slits()) {
    const dx = SCREEN - BARRIER, dy = y - sy;
    const r = Math.hypot(dx, dy);
    const sinT = dy / r;
    const beta = (Math.PI * s.a * sinT) / s.lambda;
    const env = beta === 0 ? 1 : Math.sin(beta) / beta;
    const amp = env / Math.sqrt(r);
    re += amp * Math.cos(k * r);
    im += amp * Math.sin(k * r);
    incoherent += amp * amp;
  }
  return s.which ? incoherent : re * re + im * im;
}

let profile = [], maxI = 1;
function recompute() {
  profile = [];
  for (let y = 0; y < H; y++) profile.push(intensity(y));
  maxI = Math.max(...profile);
  s.hits.fill(0);
  s.total = 0;
}

function fire(n) {
  const sum = profile.reduce((a, b) => a + b, 0);
  for (let i = 0; i < n; i++) {
    let r = Math.random() * sum, y = 0;
    while (y < H - 1 && r > profile[y]) r -= profile[y++];
    s.hits[y]++;
    s.total++;
    dots.push([SCREEN + 4 + Math.random() * 28, y]);
  }
  if (dots.length > 4000) dots.splice(0, dots.length - 4000);
}
const dots = [];

function draw() {
  const k = (2 * Math.PI) / s.lambda;
  const img = ctx.createImageData(W, H);
  const put = (x, y, v) => {
    // v in [-1, 1] -> teal (crest) / cream / deep (trough)
    const i = (y * W + x) * 4;
    const t = (v + 1) / 2;
    img.data[i] = 20 + t * 230;
    img.data[i + 1] = 60 + t * 190;
    img.data[i + 2] = 80 + t * 160;
    img.data[i + 3] = 255;
  };
  for (let y = 0; y < H; y += CELL) {
    for (let x = 0; x < SCREEN; x += CELL) {
      let v;
      if (x < BARRIER) v = Math.cos(k * x - s.t);
      else {
        let sum = 0;
        for (const sy of slits()) {
          const r = Math.hypot(x - BARRIER, y - sy);
          sum += Math.cos(k * r + k * BARRIER - s.t) / Math.sqrt(1 + r / 40);
        }
        v = Math.max(-1, Math.min(1, s.single ? sum : sum * 0.7));
        if (s.which) v *= 0.55;
      }
      for (let dy = 0; dy < CELL; dy++) for (let dx = 0; dx < CELL; dx++) put(x + dx, y + dy, v);
    }
  }
  ctx.putImageData(img, 0, 0);

  // Barrier with slits
  ctx.fillStyle = '#1d1b17';
  let top = 0;
  for (const sy of slits()) {
    ctx.fillRect(BARRIER - 4, top, 8, sy - s.a / 2 - top);
    top = sy + s.a / 2;
  }
  ctx.fillRect(BARRIER - 4, top, 8, H - top);
  if (s.which) {
    for (const sy of slits()) {
      ctx.fillStyle = '#d4a72c';
      ctx.beginPath(); ctx.arc(BARRIER + 12, sy, 6, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Screen area
  ctx.fillStyle = '#fffdf8';
  ctx.fillRect(SCREEN, 0, W - SCREEN, H);
  ctx.fillStyle = '#1d1b17';
  ctx.fillRect(SCREEN, 0, 3, H);
  ctx.fillStyle = 'rgba(180,68,31,.85)';
  for (const [x, y] of dots) ctx.fillRect(x, y, 2, 2);

  // Predicted intensity
  ctx.strokeStyle = '#1c7a82';
  ctx.lineWidth = 2;
  ctx.beginPath();
  profile.forEach((p, y) => {
    const x = HIST + (p / maxI) * (W - HIST - 10);
    y ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.stroke();

  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = '#6b655a';
  ctx.textAlign = 'right';
  ctx.fillText('predicted', W - 6, 14);
  ctx.fillText(`${s.total} hits`, W - 6, H - 8);
  ctx.textAlign = 'left';
  ctx.font = '600 12px system-ui, sans-serif';
  const label = s.which ? 'Detectors at the slits: no interference' : s.single ? 'One slit: diffraction only' : 'Two slits: interference';
  ctx.fillStyle = 'rgba(255,253,248,.92)';
  ctx.fillRect(6, 6, ctx.measureText(label).width + 12, 20);
  ctx.fillStyle = '#1d1b17';
  ctx.fillText(label, 12, 20);
}

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  Object.assign(n, props);
  kids.forEach((x) => n.append(x));
  return n;
}
const slider = (label, min, max, value, key) => {
  const input = el('input', { type: 'range', min: String(min), max: String(max), step: '1', value: String(value) });
  const o = el('output', { value: String(value) });
  input.addEventListener('input', () => { s[key] = Number(input.value); o.value = input.value; recompute(); dots.length = 0; });
  return el('label', {}, label, ' ', input, o);
};
const toggle = (label, key) => {
  const box = el('input', { type: 'checkbox' });
  box.addEventListener('change', () => { s[key] = box.checked; recompute(); dots.length = 0; });
  return el('label', {}, box, ' ', label);
};
const fireBtn = el('button', { type: 'button', textContent: 'Fire particles' });
fireBtn.addEventListener('click', () => { s.firing = !s.firing; fireBtn.textContent = s.firing ? 'Stop' : 'Fire particles'; });
const clear = el('button', { type: 'button', textContent: 'Clear screen' });
clear.addEventListener('click', () => { dots.length = 0; s.hits.fill(0); s.total = 0; });
controls.append(
  slider('Wavelength', 8, 32, s.lambda, 'lambda'),
  slider('Slit spacing', 20, 140, s.d, 'd'),
  toggle('One slit only', 'single'),
  toggle('Watch which slit', 'which'),
  fireBtn,
  clear,
);

recompute();
function frame() {
  s.t += 0.18;
  if (s.firing) fire(3);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
