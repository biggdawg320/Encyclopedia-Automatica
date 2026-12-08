// Combinatorial explosion: why a computer a thousand times faster searches only a few steps deeper.
// Toy model: a search tries every sequence of d choices with b options each, so it must examine b^d sequences.
// The baseline machine can examine 10^6 sequences in the time allowed; "speed-up" multiplies that budget.

const canvas = document.getElementById('demo');
const ctx = canvas.getContext('2d');
const controls = document.getElementById('controls');
const W = canvas.width;
const H = canvas.height;

const BASE_LOG = 6; // log10 of the sequences the baseline machine can examine
const MAX_SPEED = 9; // log10 of the largest speed-up shown (a billion times faster)
const MAX_DEPTH = 50;
const MAX_LOG = 40; // top of the left chart: 10^40 sequences
const INK = '#1d1b17', MUTED = '#6b655a', RULE = '#d9d1bf', RUST = '#b4441f', TEAL = '#1c7a82', GOLD = '#d4a72c', VIOLET = '#7b6fa8';

const s = { b: 10, speed: 0, playing: true, dir: 1 };

// The deepest search that finishes: the largest d with b^d <= 10^(BASE_LOG + speed).
// A tiny epsilon keeps exact powers (such as 10^9 with b = 10) from rounding down.
function depthFor(b, speed) {
  return Math.floor((BASE_LOG + speed) / Math.log10(b) + 1e-9);
}
function fmtSpeed(speed) {
  const x = Number(Math.pow(10, speed).toPrecision(2)); // two significant figures
  return '×' + x.toLocaleString('en-US');
}

// Left chart: log10 of the work needed against search depth.
const A = { x: 62, y: 62, w: 300, h: 250 };
const ax = (d) => A.x + (d / MAX_DEPTH) * A.w;
const ay = (v) => A.y + A.h - (Math.min(v, MAX_LOG) / MAX_LOG) * A.h;
// Right chart: deepest reachable search against the speed-up.
const B = { x: 440, y: 62, w: 250, h: 250 };
const bx = (sp) => B.x + (sp / MAX_SPEED) * B.w;
const by = (d) => B.y + B.h - (Math.min(d, MAX_DEPTH) / MAX_DEPTH) * B.h;

function text(str, x, y, font, colour, align) {
  ctx.font = font;
  ctx.fillStyle = colour;
  ctx.textAlign = align || 'left';
  ctx.fillText(str, x, y);
}

function frame(box) {
  ctx.strokeStyle = RULE;
  ctx.lineWidth = 1;
  ctx.strokeRect(box.x, box.y, box.w, box.h);
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#fffdf8';
  ctx.fillRect(0, 0, W, H);

  const b = s.b, lb = Math.log10(b);
  const dNow = depthFor(b, s.speed), dBase = depthFor(b, 0);
  const budget = BASE_LOG + s.speed;

  text('Work needed to search d steps deep', A.x, 24, '600 14px system-ui, sans-serif', INK);
  text(`${b} options at each step: ${b}^d sequences`, A.x, 42, '12px system-ui, sans-serif', MUTED);
  text('Deepest search that finishes', B.x, 24, '600 14px system-ui, sans-serif', INK);
  text('as the computer gets faster', B.x, 42, '12px system-ui, sans-serif', MUTED);

  // ---- Left chart ----
  frame(A);
  for (let v = 0; v <= MAX_LOG; v += 10) {
    ctx.strokeStyle = RULE;
    ctx.beginPath();
    ctx.moveTo(A.x, ay(v));
    ctx.lineTo(A.x + A.w, ay(v));
    ctx.stroke();
    text('10^' + v, A.x - 6, ay(v) + 4, '11px system-ui, sans-serif', MUTED, 'right');
  }
  for (let d = 0; d <= MAX_DEPTH; d += 10) text(String(d), ax(d), A.y + A.h + 16, '11px system-ui, sans-serif', MUTED, 'center');
  text('search depth d (steps)', A.x + A.w / 2, A.y + A.h + 34, '12px system-ui, sans-serif', INK, 'center');
  ctx.save();
  ctx.translate(14, A.y + A.h / 2);
  ctx.rotate(-Math.PI / 2);
  text('sequences to examine', 0, 0, '12px system-ui, sans-serif', INK, 'center');
  ctx.restore();

  // Work needed: b^d is a straight line on a log scale, with slope log10(b).
  ctx.strokeStyle = RUST;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let d = 0; d <= MAX_DEPTH; d++) {
    const v = d * lb;
    const x = ax(d), y = ay(v);
    if (d === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
    if (v >= MAX_LOG) break;
  }
  ctx.stroke();

  // Budget lines: dashed for the baseline machine, solid for the faster one.
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = MUTED;
  ctx.beginPath();
  ctx.moveTo(A.x, ay(BASE_LOG));
  ctx.lineTo(A.x + A.w, ay(BASE_LOG));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = TEAL;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(A.x, ay(budget));
  ctx.lineTo(A.x + A.w, ay(budget));
  ctx.stroke();
  text('1× machine', A.x + A.w - 4, ay(BASE_LOG) + 14, '11px system-ui, sans-serif', MUTED, 'right');
  text(`${fmtSpeed(s.speed)} machine`, A.x + A.w - 4, ay(budget) - 6, '600 11px system-ui, sans-serif', TEAL, 'right');

  // Where each machine runs out of time: square for the baseline, circle for the faster machine.
  ctx.fillStyle = MUTED;
  ctx.fillRect(ax(dBase) - 5, ay(dBase * lb) - 5, 10, 10);
  ctx.fillStyle = TEAL;
  ctx.beginPath();
  ctx.arc(ax(dNow), ay(dNow * lb), 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1;
  ctx.stroke();

  // ---- Right chart ----
  frame(B);
  for (let d = 0; d <= MAX_DEPTH; d += 10) {
    ctx.strokeStyle = RULE;
    ctx.beginPath();
    ctx.moveTo(B.x, by(d));
    ctx.lineTo(B.x + B.w, by(d));
    ctx.stroke();
    text(String(d), B.x - 6, by(d) + 4, '11px system-ui, sans-serif', MUTED, 'right');
  }
  for (let sp = 0; sp <= MAX_SPEED; sp += 3) text('×10^' + sp, bx(sp), B.y + B.h + 16, '11px system-ui, sans-serif', MUTED, 'center');
  text('speed-up of the computer', B.x + B.w / 2, B.y + B.h + 34, '12px system-ui, sans-serif', INK, 'center');
  ctx.save();
  ctx.translate(B.x - 36, B.y + B.h / 2);
  ctx.rotate(-Math.PI / 2);
  text('deepest search (steps)', 0, 0, '12px system-ui, sans-serif', INK, 'center');
  ctx.restore();

  // Reference curves for the fewest and most options, then the chosen one.
  const curve = (bb, colour, width, dash) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.beginPath();
    for (let i = 0; i <= 90; i++) {
      const sp = (i / 90) * MAX_SPEED;
      const x = bx(sp), y = by(depthFor(bb, sp));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  };
  if (b !== 2) curve(2, VIOLET, 1.5, [3, 3]);
  if (b !== 20) curve(20, GOLD, 1.5, [3, 3]);
  curve(b, RUST, 2.5, []);
  if (b !== 2) text('2 options', B.x + 6, by(depthFor(2, 0)) - 6, '11px system-ui, sans-serif', VIOLET);
  if (b !== 20) text('20 options', B.x + B.w - 6, by(depthFor(20, MAX_SPEED)) + 14, '11px system-ui, sans-serif', '#8a6a10', 'right');
  text(`${b} options`, B.x + B.w - 6, by(depthFor(b, MAX_SPEED)) - 6, '600 11px system-ui, sans-serif', RUST, 'right');

  ctx.fillStyle = TEAL;
  ctx.beginPath();
  ctx.arc(bx(s.speed), by(dNow), 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1;
  ctx.stroke();

  // ---- Readout ----
  const gained = dNow - dBase;
  const verdict = gained === 0 ? `At ${fmtSpeed(s.speed)}: depth ${dNow}, the same as the 1× machine.` : `At ${fmtSpeed(s.speed)}: depth ${dNow} instead of ${dBase}, only ${gained} more step${gained === 1 ? '' : 's'}.`;
  text(verdict, W / 2, H - 22, '600 14px system-ui, sans-serif', INK, 'center');
  text('Toy model: the 1× machine can examine 10^6 sequences. Every ×10 buys only 1/log10(' + b + ') = ' + (1 / lb).toFixed(2) + ' extra steps.', W / 2, H - 6, '11px system-ui, sans-serif', MUTED, 'center');
  readout.value = `Speed ${fmtSpeed(s.speed)}; search depth ${dNow} (was ${dBase}); ${gained} extra steps`;
}

// ---- Controls ----
function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  Object.assign(e, props || {});
  e.append(...kids);
  return e;
}
const bIn = el('input', { type: 'range', min: 2, max: 20, step: 1, value: s.b });
const bOut = el('output', { value: String(s.b) });
const sIn = el('input', { type: 'range', min: 0, max: MAX_SPEED, step: 0.1, value: s.speed });
const sOut = el('output', { value: fmtSpeed(s.speed) });
const playBtn = el('button', { type: 'button' }, 'Pause');
const readout = el('output', { value: '' });
readout.setAttribute('aria-live', 'polite');
bIn.setAttribute('aria-label', 'Options at each step');
sIn.setAttribute('aria-label', 'Speed-up of the computer, as a power of ten');

bIn.addEventListener('input', () => {
  s.b = Number(bIn.value);
  bOut.value = String(s.b);
  draw();
});
sIn.addEventListener('input', () => {
  s.speed = Number(sIn.value);
  s.playing = false;
  playBtn.textContent = 'Play';
  sOut.value = fmtSpeed(s.speed);
  draw();
});
playBtn.addEventListener('click', () => {
  s.playing = !s.playing;
  playBtn.textContent = s.playing ? 'Pause' : 'Play';
});

controls.append(
  el('label', {}, 'Options per step ', bIn, ' ', bOut),
  el('label', {}, 'Computer speed-up ', sIn, ' ', sOut),
  playBtn,
);
const hidden = el('span', { className: 'sr-only' }, readout);
hidden.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);';
controls.append(hidden);

// ---- Animation: the computer gets faster, slowly, then starts over ----
let last = 0;
function tick(t) {
  const dt = Math.min(0.05, (t - last) / 1000 || 0);
  last = t;
  if (s.playing) {
    s.speed += s.dir * dt * 0.5; // a factor of ten about every two seconds
    if (s.speed >= MAX_SPEED) { s.speed = MAX_SPEED; s.dir = -1; }
    if (s.speed <= 0) { s.speed = 0; s.dir = 1; }
    sIn.value = String(s.speed);
    sOut.value = fmtSpeed(s.speed);
    draw();
  }
  requestAnimationFrame(tick);
}
draw();
requestAnimationFrame(tick);
