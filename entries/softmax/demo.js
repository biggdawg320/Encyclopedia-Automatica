// Softmax with temperature: drag the scores, watch the probabilities, sample words.

const canvas = document.getElementById('demo');
const ctx = canvas.getContext('2d');
const controls = document.getElementById('controls');
const W = canvas.width;
const H = canvas.height;

const prompt = 'The cat sat on the';
const words = ['mat', 'sofa', 'roof', 'keyboard', 'moon'];
const colours = ['#b4441f', '#d9622b', '#1c7a82', '#3d9aa1', '#7b6fa8'];
const s = { logits: [3.2, 2.4, 1.5, 0.6, -0.8], T: 1, counts: [0, 0, 0, 0, 0], samples: 0, drag: -1 };

// Layout: scores on the left, probabilities on the right.
const PANEL_TOP = 70, PANEL_BOTTOM = H - 46, PANEL_H = PANEL_BOTTOM - PANEL_TOP;
const L = { x: 30, w: 310 }, R = { x: 390, w: 310 };
const MIN = -4, MAX = 6;
const barX = (panel, i) => panel.x + 12 + i * (panel.w / words.length);
const barW = (panel) => panel.w / words.length - 18;
const logitY = (z) => PANEL_TOP + ((MAX - z) / (MAX - MIN)) * PANEL_H;
const yToLogit = (y) => Math.max(MIN, Math.min(MAX, MAX - ((y - PANEL_TOP) / PANEL_H) * (MAX - MIN)));

function softmax(z, T) {
  const scaled = z.map((v) => v / T);
  const m = Math.max(...scaled);
  const e = scaled.map((v) => Math.exp(v - m));
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / sum);
}

function draw() {
  const p = softmax(s.logits, s.T);
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#fffdf8';
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#1d1b17';
  ctx.font = '600 17px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(`“${prompt} …”`, L.x, 30);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = '#6b655a';
  ctx.fillText('Scores (logits): drag the bars', L.x, 56);
  ctx.fillText(`Probabilities after softmax, T = ${s.T.toFixed(2)}`, R.x, 56);

  // Zero line for scores.
  ctx.strokeStyle = '#d9d1bf';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(L.x, logitY(0));
  ctx.lineTo(L.x + L.w, logitY(0));
  ctx.moveTo(R.x, PANEL_BOTTOM);
  ctx.lineTo(R.x + R.w, PANEL_BOTTOM);
  ctx.stroke();

  words.forEach((w, i) => {
    // Score bar, from zero to the score.
    const x = barX(L, i), bw = barW(L), y0 = logitY(0), y1 = logitY(s.logits[i]);
    ctx.fillStyle = colours[i];
    ctx.globalAlpha = s.drag === i ? 1 : 0.85;
    ctx.fillRect(x, Math.min(y0, y1), bw, Math.max(2, Math.abs(y1 - y0)));
    ctx.globalAlpha = 1;
    // Handle
    ctx.fillStyle = '#1d1b17';
    ctx.fillRect(x - 2, y1 - 2, bw + 4, 4);
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(s.logits[i].toFixed(1), x + bw / 2, s.logits[i] >= 0 ? y1 - 8 : y1 + 16);
    ctx.fillText(w, x + bw / 2, PANEL_BOTTOM + 18);

    // Probability bar
    const px = barX(R, i), ph = p[i] * PANEL_H;
    ctx.fillStyle = colours[i];
    ctx.fillRect(px, PANEL_BOTTOM - ph, bw, ph);
    ctx.fillStyle = '#1d1b17';
    ctx.fillText(`${(p[i] * 100).toFixed(p[i] < 0.1 ? 1 : 0)}%`, px + bw / 2, PANEL_BOTTOM - ph - 6);
    ctx.fillText(w, px + bw / 2, PANEL_BOTTOM + 18);

    // Sampled frequency marker
    if (s.samples) {
      const fy = PANEL_BOTTOM - (s.counts[i] / s.samples) * PANEL_H;
      ctx.strokeStyle = '#1d1b17';
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(px - 4, fy);
      ctx.lineTo(px + bw + 4, fy);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  });

  if (s.samples) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#6b655a';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(`dashed lines: share of ${s.samples} samples`, R.x, H - 8);
  }
}

function pointer(e) {
  const r = canvas.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
}
canvas.addEventListener('pointerdown', (e) => {
  const [x, y] = pointer(e);
  for (let i = 0; i < words.length; i++) {
    const bx = barX(L, i);
    if (x >= bx - 6 && x <= bx + barW(L) + 6 && y >= PANEL_TOP - 10 && y <= PANEL_BOTTOM + 10) {
      s.drag = i;
      s.logits[i] = yToLogit(y);
      resetSamples();
      canvas.setPointerCapture(e.pointerId);
      draw();
      return;
    }
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (s.drag < 0) return;
  s.logits[s.drag] = yToLogit(pointer(e)[1]);
  draw();
});
canvas.addEventListener('pointerup', () => {
  s.drag = -1;
  draw();
});

function resetSamples() {
  s.counts = words.map(() => 0);
  s.samples = 0;
  out.sample.value = '';
}
function sample(n) {
  const p = softmax(s.logits, s.T);
  let last = '';
  for (let k = 0; k < n; k++) {
    let r = Math.random(), i = 0;
    while (i < p.length - 1 && r >= p[i]) r -= p[i++];
    s.counts[i]++;
    last = words[i];
  }
  s.samples += n;
  out.sample.value = n === 1 ? `→ “${prompt} ${last}”` : '';
  draw();
}

function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  kids.forEach((k) => node.append(k));
  return node;
}
const temp = el('input', { type: 'range', min: '-1.3', max: '0.7', step: '0.01', value: '0' });
const tempOut = el('output', { value: '1.00' });
temp.addEventListener('input', () => {
  s.T = 10 ** Number(temp.value);
  tempOut.value = s.T.toFixed(2);
  resetSamples();
  draw();
});
const button = (label, fn) => {
  const b = el('button', { type: 'button', textContent: label });
  b.addEventListener('click', fn);
  return b;
};
const out = { sample: el('output') };
controls.append(
  el('label', {}, 'Temperature ', temp, tempOut),
  button('Sample 1 word', () => sample(1)),
  button('Sample 100', () => sample(100)),
  button('Reset', () => {
    s.logits = [3.2, 2.4, 1.5, 0.6, -0.8];
    s.T = 1;
    temp.value = '0';
    tempOut.value = '1.00';
    resetSamples();
    draw();
  }),
  out.sample,
);

draw();
