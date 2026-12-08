// Aimed nudges versus random noise, on a toy linear classifier.
// A picture is a g x g grid of grey pixels. Class A is very slightly brighter inside a central
// disc (and darker outside) than mid-grey, class B the reverse, and every pixel gets noise ten
// times larger than that hint. The classifier adds up one faint vote per pixel: it is the exact
// optimal rule for this data, and its "score" is the log-odds that the picture shows the true class.
// Simplification: pixel values are not clipped to 0..1. The drawing clips them, the score does not,
// which keeps the score exactly linear in the pixels (a real attack would clip; 1-2% of pixels are affected).

const canvas = document.getElementById('demo');
const ctx = canvas.getContext('2d');
const controls = document.getElementById('controls');
const W = canvas.width;
const H = canvas.height;

// The page lays this frame out before it has given the frame a size. While the frame is 0 pixels
// wide the controls would pile up into a column thousands of pixels tall, and the page would size
// the frame to fit. So they stay out of the layout until there is room. No scrollbar either: it
// would narrow the picture and change the height the page measures.
document.documentElement.style.overflow = 'hidden';
let waiting = !innerWidth;
if (waiting) controls.style.display = 'none';

const INK = '#1d1b17', MUTED = '#6b655a', RULE = '#d9d1bf', PAPER = '#fffdf8';
const RUST = '#b4441f', TEAL = '#1c7a82';
const CUE = 0.02; // how far each pixel leans toward its class pattern (brightness runs from 0 to 1)
const NOISE = 0.2; // standard deviation of the noise on every pixel
const WEIGHT = (2 * CUE) / (NOISE * NOISE); // weight of every pixel in the optimal rule (equal to 1)
const TRIALS = 300; // random nudge patterns tried
const SHOWN = 24; // how many of them are drawn
const EPS_MAX = 0.08;
const EPS_START = 0.04;
const PERIOD = 8; // seconds per automatic sweep of the nudge size

let seed = 7;
function rng() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gauss = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

const st = { g: 32, n: 0, v: null, x: null, y: 1, u0: 0, aim: null, rand: null, q: null, imgA: null, imgR: null, l1: 0, l2: 0, eps: EPS_START, sweeping: true };
let dirty = true;
let buf = null;
let bufCtx = null;

// Sum of the votes: the classifier's log-odds for class A. Positive means "A".
function score(img) {
  let s = 0;
  for (let i = 0; i < st.n; i++) s += st.v[i] * (img[i] - 0.5);
  return WEIGHT * s;
}

function newPicture() {
  const g = st.g;
  const n = g * g;
  st.n = n;
  st.v = new Int8Array(n);
  for (let r = 0; r < g; r++) {
    for (let c = 0; c < g; c++) {
      const dx = (c + 0.5) / g - 0.5;
      const dy = (r + 0.5) / g - 0.5;
      st.v[r * g + c] = dx * dx + dy * dy < 0.09 ? 1 : -1;
    }
  }
  st.l1 = WEIGHT * n; // sum of |weights|
  st.l2 = WEIGHT * Math.sqrt(n); // square root of the sum of squared weights
  st.x = new Float64Array(n);
  st.imgA = new Float64Array(n);
  st.imgR = new Float64Array(n);
  // Attacks are measured on pictures the model gets right to begin with.
  do {
    st.y = rng() < 0.5 ? 1 : -1;
    for (let i = 0; i < n; i++) st.x[i] = 0.5 + st.y * CUE * st.v[i] + NOISE * gauss();
    st.u0 = st.y * score(st.x);
  } while (st.u0 <= 0);

  // Fast gradient sign method: the sign of the loss gradient at every pixel,
  // for the loss -log P(true class), where P(A) = 1 / (1 + exp(-score)).
  const s0 = st.y * st.u0;
  const slope = (st.y > 0 ? -1 / (1 + Math.exp(s0)) : 1 / (1 + Math.exp(-s0))) || -st.y; // d loss / d score
  st.aim = new Int8Array(n);
  for (let i = 0; i < n; i++) st.aim[i] = Math.sign(slope * WEIGHT * st.v[i]);

  // Random nudges: TRIALS patterns of +1 and -1. The first one is drawn; for each, q is how
  // much the true-class score moves per unit of nudge size.
  st.rand = new Int8Array(n);
  st.q = new Float64Array(TRIALS);
  for (let j = 0; j < TRIALS; j++) {
    let dot = 0;
    for (let i = 0; i < n; i += 32) {
      const bits = (rng() * 4294967296) >>> 0;
      for (let k = 0; k < 32 && i + k < n; k++) {
        const r = (bits >>> k) & 1 ? 1 : -1;
        if (j === 0) st.rand[i + k] = r;
        dot += r * st.v[i + k];
      }
    }
    st.q[j] = st.y * WEIGHT * dot;
  }
  buf = document.createElement('canvas');
  buf.width = g;
  buf.height = g;
  bufCtx = buf.getContext('2d');
  dirty = true;
}

// ---- drawing --------------------------------------------------------------
const P = 140; // panel size
const PX = [50, 290, 530];
const C = { x: 80, y: 254, w: 616, h: 108 }; // chart area
// The canvas is drawn 720 pixels wide but shown as wide as its frame, so on a phone its text
// shrinks to about half. Narrow frames get larger captions and a shorter chart to make room.
const LAYOUT = {
  wide: { py: 30, title: 18, says: 19, score: 16, note: 13, saysDy: 26, scoreDy: 45, noteDy: 61, chartTitle: 15, chartY: 254, chartH: 108 },
  narrow: { py: 36, title: 25, says: 26, score: 20, note: 15, saysDy: 30, scoreDy: 54, noteDy: 71, chartTitle: 18, chartY: 272, chartH: 94 },
};
let L = LAYOUT.wide;
const fmt = (v) => (Math.abs(v) < 0.005 ? '0.00' : (v < 0 ? '−' : '+') + Math.abs(v).toFixed(Math.abs(v) < 10 ? 2 : 1));
const X = (e) => C.x + (e / EPS_MAX) * C.w;

function picture(px, py, values, nudge) {
  const g = st.g;
  const img = bufCtx.createImageData(g, g);
  for (let i = 0; i < st.n; i++) {
    const grey = Math.max(0, Math.min(255, Math.round(255 * values[i])));
    img.data[4 * i] = img.data[4 * i + 1] = img.data[4 * i + 2] = grey;
    img.data[4 * i + 3] = 255;
  }
  bufCtx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(buf, px, py, P, P);
  if (!nudge) return;
  // Inset: the nudge alone, stretched to full contrast.
  for (let i = 0; i < st.n; i++) {
    const grey = nudge[i] > 0 ? 255 : 0;
    img.data[4 * i] = img.data[4 * i + 1] = img.data[4 * i + 2] = grey;
  }
  bufCtx.putImageData(img, 0, 0);
  ctx.fillStyle = PAPER;
  ctx.fillRect(px + P - 50, py + P - 50, 50, 50);
  ctx.drawImage(buf, px + P - 46, py + P - 46, 44, 44);
}

function text(s, x, y, size, color, weight = '400', align = 'left', backing = false) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  if (backing) {
    const w = ctx.measureText(s).width;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(align === 'right' ? x - w - 3 : x - 3, y - size, w + 6, size + 4);
  }
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

let lastLabel = '';
function draw() {
  const { n, eps, u0, y, x, aim, rand, q, imgA, imgR, l1 } = st;
  L = canvas.clientWidth > 0 && canvas.clientWidth < 520 ? LAYOUT.narrow : LAYOUT.wide;
  C.y = L.chartY;
  C.h = L.chartH;
  const PY = L.py;
  for (let i = 0; i < n; i++) {
    imgA[i] = x[i] + eps * aim[i];
    imgR[i] = x[i] + eps * rand[i];
  }
  const u = [u0, y * score(imgR), y * score(imgA)]; // true-class score of the three pictures
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);

  const titles = ['Original', '+ random nudges', '+ aimed nudges'];
  const sources = [x, imgR, imgA];
  const nudges = [null, rand, aim];
  for (let k = 0; k < 3; k++) {
    const right = u[k] > 0;
    const cx = PX[k] + P / 2;
    text(titles[k], cx, PY - 9, L.title, INK, '600', 'center');
    picture(PX[k], PY, sources[k], nudges[k]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = right ? TEAL : RUST;
    ctx.strokeRect(PX[k] - 1.5, PY - 1.5, P + 3, P + 3);
    text(`says ${y * u[k] > 0 ? 'A' : 'B'}: ${right ? 'right' : 'WRONG'}`, cx, PY + P + L.saysDy, L.says, right ? TEAL : RUST, '700', 'center');
    text(`score ${fmt(u[k])}`, cx, PY + P + L.scoreDy, L.score, MUTED, '400', 'center');
  }
  text('inset: the nudge alone', PX[2] + P, PY + P + L.noteDy, L.note, MUTED, '400', 'right');

  // Chart: score for the true class against nudge size.
  text('Score for the true class against nudge size ε', 20, C.y - 8, L.chartTitle, MUTED);
  const ym = 1.25 * u0;
  const Y = (v) => C.y + C.h / 2 - (v / ym) * (C.h / 2);
  ctx.fillStyle = '#fff';
  ctx.fillRect(C.x, C.y, C.w, C.h);
  ctx.strokeStyle = RULE;
  ctx.lineWidth = 1;
  ctx.strokeRect(C.x, C.y, C.w, C.h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(C.x, C.y, C.w, C.h);
  ctx.clip();
  ctx.strokeStyle = TEAL;
  ctx.globalAlpha = 0.35;
  for (let j = 0; j < SHOWN; j++) {
    ctx.beginPath();
    ctx.moveTo(X(0), Y(u0));
    ctx.lineTo(X(EPS_MAX), Y(u0 + EPS_MAX * q[j]));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = INK;
  ctx.beginPath();
  ctx.moveTo(C.x, Y(0));
  ctx.lineTo(C.x + C.w, Y(0));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = RUST;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(X(0), Y(u0));
  ctx.lineTo(X(EPS_MAX), Y(u0 - EPS_MAX * l1));
  ctx.stroke();
  ctx.restore();
  // Cursor at the current nudge size.
  ctx.strokeStyle = MUTED;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(X(eps), C.y);
  ctx.lineTo(X(eps), C.y + C.h);
  ctx.stroke();
  for (const [v, col] of [[u[2], RUST], [u[1], TEAL]]) {
    ctx.beginPath();
    ctx.arc(X(eps), Math.max(C.y + 4, Math.min(C.y + C.h - 4, Y(v))), 5, 0, 2 * Math.PI);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  // Labels and ticks.
  const flipAt = u0 / l1; // smallest aimed nudge that flips this picture
  const half = Math.max(0.004, Math.min(flipAt / 2, EPS_MAX * 0.45));
  text('aimed', X(half) + 8, Y(u0 - half * l1) - 8, 15, RUST, '700');
  text(`random (${SHOWN} of ${TRIALS} drawn)`, C.x + C.w - 6, Y(u0) + 21, 15, TEAL, '700', 'right', true);
  text('model right', C.x + 6, Y(0) - 7, 14, MUTED);
  text('model wrong', C.x + 6, Y(0) + 18, 14, MUTED);
  if (flipAt <= EPS_MAX) text(`aimed flips it at ε = ${flipAt.toFixed(3)}`, Math.max(X(flipAt) + 10, C.x + 106), Y(0) - 7, 14, RUST, '600', 'left', true);
  for (const [v, label] of [[u0, fmt(u0)], [0, '0'], [-u0, fmt(-u0)]]) text(label, C.x - 6, Y(v) + 5, 14, MUTED, '400', 'right');
  for (let t = 0; t <= EPS_MAX + 1e-9; t += 0.02) text(t.toFixed(2), X(t), C.y + C.h + 19, 14, MUTED, '400', 'center');

  // Numbers under the sliders.
  const flips = q.reduce((c, qj) => c + (u0 + eps * qj <= 0 ? 1 : 0), 0);
  readout.lines[0].textContent = `Aimed: the score moves by ${fmt(u[2] - u0)}, which is ε × Σ|w|, ε times the total size of all the weights.`;
  readout.lines[1].textContent = `Random: the score moves by ${fmt(u[1] - u0)}; typically ±${(eps * st.l2).toFixed(2)}, which is ε × √Σw².`;
  readout.lines[2].textContent = `Smallest aimed nudge that fools this picture: ε = ${flipAt.toFixed(3)} (${(flipAt * 255).toFixed(1)} of 255 grey levels). Random patterns that fool it at the current ε: ${flips} of ${TRIALS}.`;
  const label = `Original picture: right, score ${fmt(u0)}. With random nudges: ${u[1] > 0 ? 'right' : 'wrong'}, score ${fmt(u[1])}. With aimed nudges: ${u[2] > 0 ? 'right' : 'wrong'}, score ${fmt(u[2])}. Nudge size ${eps.toFixed(3)}.`;
  if (label !== lastLabel) {
    canvas.setAttribute('aria-label', label);
    lastLabel = label;
  }
  epsOut.value = `${eps.toFixed(3)} (${(eps * 255).toFixed(1)}/255)`;
}

// ---- controls -------------------------------------------------------------
function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  kids.forEach((k) => node.append(k));
  return node;
}
const epsIn = el('input', { type: 'range', min: '0', max: String(EPS_MAX), step: '0.001', value: String(EPS_START) });
const epsOut = el('output');
const sizeIn = el('input', { type: 'range', min: '8', max: '100', step: '2', value: String(st.g) });
const sizeOut = el('output');
const readout = { box: el('div'), lines: [el('div'), el('div'), el('div')] };
readout.box.style.cssText = 'flex-basis:100%;font-size:13px;line-height:1.45;min-height:9.5em';
epsOut.style.minWidth = '9em';
sizeOut.style.minWidth = '8.5em';
readout.box.append(
  el('div', {
    textContent:
      'Toy model, not a deep network. Pictures of class A are very slightly brighter inside a central disc, class B slightly darker, with noise ten times larger on every pixel (brightness beyond the 0–1 range is drawn clipped but scored as it is). The classifier adds up one faint vote per pixel. Score = log-odds for the true class: above 0 the model is right. Pictures it gets wrong to begin with are skipped. Drag the sliders, or drag along the chart.',
  }),
  ...readout.lines,
);
canvas.setAttribute('role', 'img');

function showSize() {
  sizeOut.value = `${st.g} × ${st.g} = ${st.n.toLocaleString('en-US')}`;
}
epsIn.addEventListener('input', () => {
  st.sweeping = false;
  st.eps = Number(epsIn.value);
  dirty = true;
});
sizeIn.addEventListener('input', () => {
  st.g = Number(sizeIn.value);
  newPicture();
  showSize();
});
const again = el('button', { type: 'button', textContent: 'New picture' });
again.addEventListener('click', newPicture);
// On a narrow screen the number drops to a second line instead of squeezing the label.
function field(name, input, output) {
  const label = el('label', {}, name, input, output);
  label.style.cssText = 'flex-wrap:wrap;white-space:nowrap';
  return label;
}
controls.append(field('Nudge size ε per pixel ', epsIn, epsOut), field('Pixels ', sizeIn, sizeOut), again, readout.box);

// Dragging along the chart sets the nudge size too.
function scrub(e) {
  const r = canvas.getBoundingClientRect();
  const px = ((e.clientX - r.left) / r.width) * W;
  const py = ((e.clientY - r.top) / r.height) * H;
  if (py < C.y - 20 || py > C.y + C.h + 20) return false;
  st.sweeping = false;
  st.eps = Math.max(0, Math.min(EPS_MAX, ((px - C.x) / C.w) * EPS_MAX));
  epsIn.value = String(st.eps);
  dirty = true;
  return true;
}
let dragging = false;
canvas.addEventListener('pointerdown', (e) => {
  dragging = scrub(e);
  if (dragging) canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (dragging) scrub(e);
});
canvas.addEventListener('pointerup', () => {
  dragging = false;
});
addEventListener('resize', () => {
  dirty = true;
});

// Start in motion: the nudge size sweeps up and down a few times, then rests.
const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
st.sweeping = !reduce;
const t0 = performance.now();
function tick(now) {
  if (waiting && innerWidth) {
    waiting = false;
    controls.style.display = '';
  }
  if (st.sweeping) {
    const t = (now - t0) / 1000;
    if (t > 3 * PERIOD) {
      st.sweeping = false;
      st.eps = EPS_START;
    } else {
      st.eps = EPS_START + EPS_START * Math.sin((2 * Math.PI * t) / PERIOD);
    }
    epsIn.value = String(st.eps);
    dirty = true;
  }
  if (dirty) {
    dirty = false;
    draw();
  }
  requestAnimationFrame(tick);
}
newPicture();
showSize();
requestAnimationFrame(tick);
