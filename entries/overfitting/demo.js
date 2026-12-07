// Polynomial regression: training error vs test error as the degree rises.

const canvas = document.getElementById('demo');
const ctx = canvas.getContext('2d');
const controls = document.getElementById('controls');
const W = canvas.width, H = canvas.height;
const PLOT = { x: 20, y: 20, w: 450, h: 360 };
const CHART = { x: 520, y: 40, w: 180, h: 300 };

const truth = (x) => Math.sin(Math.PI * x) * 0.8 + 0.2 * x;
let seed = 3;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());

const s = { degree: 3, train: [], test: [], noise: 0.25 };

function newData() {
  s.train = [];
  s.test = [];
  for (let i = 0; i < 12; i++) {
    const x = -1 + (2 * (i + 0.5)) / 12 + (rand() - 0.5) * 0.08;
    s.train.push([x, truth(x) + gauss() * s.noise]);
  }
  for (let i = 0; i < 60; i++) {
    const x = -1 + 2 * rand();
    s.test.push([x, truth(x) + gauss() * s.noise]);
  }
}

// Least squares via normal equations with a tiny ridge for numerical stability.
function fit(points, degree) {
  const n = degree + 1;
  const A = Array.from({ length: n }, () => new Array(n + 1).fill(0));
  for (const [x, y] of points) {
    const pw = [1];
    for (let k = 1; k < n; k++) pw.push(pw[k - 1] * x);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) A[i][j] += pw[i] * pw[j];
      A[i][n] += pw[i] * y;
    }
  }
  for (let i = 0; i < n; i++) A[i][i] += 1e-9;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k];
    }
  }
  return A.map((row, i) => row[n] / row[i]);
}
const evalPoly = (w, x) => w.reduceRight((acc, c) => acc * x + c, 0);
const mse = (w, pts) => pts.reduce((a, [x, y]) => a + (evalPoly(w, x) - y) ** 2, 0) / pts.length;

const px = (x) => PLOT.x + ((x + 1.1) / 2.2) * PLOT.w;
const py = (y) => PLOT.y + ((1.6 - y) / 3.2) * PLOT.h;

function draw() {
  ctx.fillStyle = '#fffdf8';
  ctx.fillRect(0, 0, W, H);
  const w = fit(s.train, s.degree);

  // Axes
  ctx.strokeStyle = '#e6dfcf';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(px(-1.1), py(0)); ctx.lineTo(px(1.1), py(0));
  ctx.moveTo(px(0), py(1.6)); ctx.lineTo(px(0), py(-1.6));
  ctx.stroke();

  // True curve
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = '#9a927f';
  ctx.beginPath();
  for (let i = 0; i <= 200; i++) {
    const x = -1.1 + (2.2 * i) / 200;
    i ? ctx.lineTo(px(x), py(truth(x))) : ctx.moveTo(px(x), py(truth(x)));
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Fitted curve (clipped to the plot)
  ctx.save();
  ctx.beginPath();
  ctx.rect(PLOT.x, PLOT.y, PLOT.w, PLOT.h);
  ctx.clip();
  ctx.strokeStyle = '#b4441f';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let i = 0; i <= 300; i++) {
    const x = -1.1 + (2.2 * i) / 300;
    i ? ctx.lineTo(px(x), py(evalPoly(w, x))) : ctx.moveTo(px(x), py(evalPoly(w, x)));
  }
  ctx.stroke();
  ctx.restore();

  // Points
  for (const [x, y] of s.test) {
    ctx.fillStyle = 'rgba(28,122,130,.35)';
    ctx.beginPath(); ctx.arc(px(x), py(y), 3, 0, Math.PI * 2); ctx.fill();
  }
  for (const [x, y] of s.train) {
    ctx.fillStyle = '#1d1b17';
    ctx.beginPath(); ctx.arc(px(x), py(y), 5, 0, Math.PI * 2); ctx.fill();
  }

  ctx.font = '12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#1d1b17'; ctx.fillText('● training points', PLOT.x + 6, PLOT.y + 14);
  ctx.fillStyle = '#1c7a82'; ctx.fillText('● test points', PLOT.x + 120, PLOT.y + 14);
  ctx.fillStyle = '#9a927f'; ctx.fillText('- - true curve', PLOT.x + 210, PLOT.y + 14);
  ctx.fillStyle = '#b4441f'; ctx.fillText(`— degree ${s.degree} fit`, PLOT.x + 310, PLOT.y + 14);

  // Error chart across all degrees
  const errs = [];
  for (let d = 0; d <= 11; d++) {
    const wd = fit(s.train, d);
    errs.push([mse(wd, s.train), mse(wd, s.test)]);
  }
  const cap = 1.2;
  const cy = (e) => CHART.y + CHART.h - (Math.min(Math.log10(e + 1e-4) + 4, Math.log10(cap) + 4) / (Math.log10(cap) + 4)) * CHART.h;
  const cx = (d) => CHART.x + (d / 11) * CHART.w;
  ctx.strokeStyle = '#d9d1bf';
  ctx.strokeRect(CHART.x, CHART.y, CHART.w, CHART.h);
  ctx.fillStyle = 'rgba(180,68,31,.12)';
  ctx.fillRect(cx(s.degree) - 6, CHART.y, 12, CHART.h);
  for (const [k, colour] of [[0, '#1d1b17'], [1, '#1c7a82']]) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2;
    ctx.beginPath();
    errs.forEach((e, d) => (d ? ctx.lineTo(cx(d), cy(e[k])) : ctx.moveTo(cx(d), cy(e[k]))));
    ctx.stroke();
  }
  ctx.fillStyle = '#6b655a';
  ctx.textAlign = 'center';
  ctx.fillText('error vs degree (log)', CHART.x + CHART.w / 2, CHART.y - 10);
  ctx.fillText('0', cx(0), CHART.y + CHART.h + 14);
  ctx.fillText('11', cx(11), CHART.y + CHART.h + 14);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#1d1b17'; ctx.fillText('training', CHART.x, CHART.y + CHART.h + 32);
  ctx.fillStyle = '#1c7a82'; ctx.fillText('test', CHART.x + 70, CHART.y + CHART.h + 32);

  out.train.value = errs[s.degree][0].toFixed(3);
  out.test.value = errs[s.degree][1].toFixed(3);
}

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  Object.assign(n, props);
  kids.forEach((k) => n.append(k));
  return n;
}
const degree = el('input', { type: 'range', min: '0', max: '11', step: '1', value: '3' });
const degOut = el('output', { value: '3' });
degree.addEventListener('input', () => { s.degree = Number(degree.value); degOut.value = degree.value; draw(); });
const again = el('button', { type: 'button', textContent: 'New sample' });
again.addEventListener('click', () => { newData(); draw(); });
const out = { train: el('output'), test: el('output') };
controls.append(
  el('label', {}, 'Polynomial degree ', degree, degOut),
  again,
  el('span', {}, 'Training error ', out.train),
  el('span', {}, 'Test error ', out.test),
);

newData();
draw();
