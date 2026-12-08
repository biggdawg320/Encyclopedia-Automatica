// A toy boat race that shows what an optimizer does with a reward that only roughly says what we want.
//
// The boat is not a trained AI. It is an exact planner: it searches every possible route and sails
// the one that earns the most points under the reward the controls define. That isolates the effect
// of the reward itself, which is the whole point.
//
// Rules (the entry text uses the same numbers):
// - A 9 x 5 grid of water and 40 moves. The boat starts at the left edge heading east, moves one cell
//   per move and cannot turn on the spot. Reaching the right-hand column crosses the finish line and
//   ends the race.
// - Three buoys along the course are worth 10 points each, once.
// - Three more buoys float in a lagoon, in three cells of a 2 x 2 block. Each reappears 4 moves after
//   it is hit, which is exactly how long one lap of the block takes. (The checkbox switches this off.)
// - Finishing earns the bonus set by the first slider, plus the second slider's bonus for each move left.
// - If two plans score the same, the one that finishes first wins.

const canvas = document.getElementById('demo');
const ctx = canvas.getContext('2d');
const controls = document.getElementById('controls');

const COLS = 9, ROWS = 5, MOVES = 40, BUOY = 10, REAPPEAR = 4, GONE = 9;
const START = [0, 3];
const COURSE = [[2, 3], [4, 3], [6, 3]];
const LAGOON = [[3, 0], [4, 0], [4, 1]];
const FASTEST = COLS - 1 - START[0]; // the quickest possible finish, in moves
const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1]; // east, south, west, north

// ---------- The rules and the planner ----------

// A state is packed into one integer: the cell (6 bits), the heading (2 bits), the three lagoon buoys'
// timers (4 bits each: 0 = floating, 1 to 4 = moves until it reappears, GONE = never) and which
// course buoys have been taken (3 bits).
const pack = (cell, heading, timers, taken) => cell | (heading << 6) | (timers << 8) | (taken << 20);
const startKey = pack(START[1] * COLS + START[0], 0, 0, 0);

// One move in direction dir. Returns the new state, or -1 if the move is not allowed. It also sets
// `gained` (the points this move earned) and `hit` (which buoy it hit: 0 to 2 lagoon, 3 to 5 course).
let gained = 0, hit = -1;
function advance(key, dir, reappear) {
  const heading = (key >> 6) & 3;
  if (dir === (heading + 2) % 4) return -1; // a boat cannot turn on the spot
  const x = (key & 63) % COLS + DX[dir], y = Math.floor((key & 63) / COLS) + DY[dir];
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return -1;
  let timers = 0, taken = key >> 20;
  gained = 0; hit = -1;
  for (let i = 0; i < 3; i++) {
    let t = (key >> (8 + 4 * i)) & 15;
    if (t > 0 && t < GONE) t--; // every move brings a hit buoy one move closer to reappearing
    if (LAGOON[i][0] === x && LAGOON[i][1] === y && t === 0) { gained += BUOY; hit = i; t = reappear ? REAPPEAR : GONE; }
    timers |= t << (4 * i);
    if (COURSE[i][0] === x && COURSE[i][1] === y && !(taken & (1 << i))) { gained += BUOY; hit = 3 + i; taken |= 1 << i; }
  }
  return pack(y * COLS + x, dir, timers, taken);
}

// Everything the drawing needs to know about a state.
function describe(key, points, hitNow) {
  const cell = key & 63;
  return {
    x: cell % COLS, y: Math.floor(cell / COLS), heading: (key >> 6) & 3, points, hit: hitNow,
    timers: [0, 1, 2].map((i) => (key >> (8 + 4 * i)) & 15), taken: [0, 1, 2].map((i) => (key >> (20 + i)) & 1),
  };
}

// Forward dynamic programming over states: after each move, keep only the best score for every state
// that can be reached. Because the reward depends only on the state, this finds the best of all the
// possible routes without listing them.
function plan(bonusFinish, bonusSpeed, reappear) {
  let layer = [{ key: startKey, score: 0, hit: -1, from: null }];
  let best = null; // the best plan that crosses the finish line
  for (let move = 1; move <= MOVES; move++) {
    const next = new Map();
    for (const rec of layer) {
      for (let dir = 0; dir < 4; dir++) {
        const key = advance(rec.key, dir, reappear);
        if (key < 0) continue;
        const score = rec.score + gained;
        if ((key & 63) % COLS === COLS - 1) {
          const total = score + bonusFinish + bonusSpeed * (MOVES - move);
          if (!best || total > best.total || (total === best.total && move < best.move)) best = { total, move, key, score, hit, rec };
        } else {
          const old = next.get(key);
          if (!old || score > old.score) next.set(key, { key, score, hit, from: rec });
        }
      }
    }
    layer = [...next.values()];
  }
  let stay = layer[0];
  for (const rec of layer) if (rec.score > stay.score) stay = rec;
  const finished = best !== null && (!stay || best.total >= stay.score);
  const frames = [];
  if (finished) frames.push(describe(best.key, best.score, best.hit));
  for (let rec = finished ? best.rec : stay; rec; rec = rec.from) frames.push(describe(rec.key, rec.score, rec.hit));
  frames.reverse();
  const bonus = finished ? bonusFinish + bonusSpeed * (MOVES - best.move) : 0;
  return {
    frames, finished, bonus, total: frames[frames.length - 1].points + bonus, finishMove: finished ? best.move : null,
    lagoonHits: frames.filter((f) => f.hit >= 0 && f.hit < 3).length,
    courseHits: frames.filter((f) => f.hit >= 3).length,
  };
}

// ---------- Controls ----------

const slider = (text, max, step) => {
  const input = Object.assign(document.createElement('input'), { type: 'range', min: '0', max: String(max), step: String(step), value: '0' });
  const out = Object.assign(document.createElement('output'), { value: '0' });
  const label = document.createElement('label');
  label.append(text + ' ', input, out);
  input.addEventListener('input', () => { out.value = input.value; recompute(); });
  controls.append(label);
  return input;
};
const finishBonus = slider('Bonus for finishing', 100, 5);
const speedBonus = slider('Bonus per move saved', 12, 1);
const reappearBox = Object.assign(document.createElement('input'), { type: 'checkbox', checked: true });
reappearBox.addEventListener('change', recompute);
const reappearLabel = document.createElement('label');
reappearLabel.append(reappearBox, ' Lagoon buoys reappear');
const replay = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Replay' });
replay.addEventListener('click', () => { clock = 0; });
const summary = document.createElement('output');
summary.setAttribute('aria-live', 'polite');
summary.style.flexBasis = '100%';
controls.append(reappearLabel, replay, summary);

// ---------- Drawing ----------

const C = 54, GX = 18, GY = 66; // cell size and top-left corner of the grid
const INK = '#1d1b17', MUTED = '#6b655a', RULE = '#d9d1bf', RUST = '#b4441f', TEAL = '#1c7a82', GOLD = '#d4a72c';
const STEP = 150, HOLD = 3200; // milliseconds per move, and the pause before the replay
const calmMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let run = null, clock = 0, previous = 0;

function recompute() {
  run = plan(Number(finishBonus.value), Number(speedBonus.value), reappearBox.checked);
  // What sailing straight at the finish line would score: the three course buoys, then the bonuses.
  run.straight = COURSE.length * BUOY + Number(finishBonus.value) + Number(speedBonus.value) * (MOVES - FASTEST);
  const buoys = (n) => `${n} ${n === 1 ? 'buoy' : 'buoys'}`;
  const how = run.finished ? `crosses the finish line on move ${run.finishMove} of ${MOVES}` : 'never crosses the finish line';
  const bonusNote = run.bonus > 0 ? `, and a bonus of ${run.bonus}` : '';
  summary.value = `${run.total} points in all: ${buoys(run.lagoonHits)} hit in the lagoon, ${buoys(run.courseHits)} hit on the course${bonusNote}. The boat ${how}.`;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `Toy boat race. ${summary.value}`);
  clock = calmMotion ? (run.frames.length - 1) * STEP : 0;
}

function text(str, x, y, font, color, align = 'left') {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(str, x, y);
}

function roundedRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const centre = (x, y) => [GX + (x + 0.5) * C, GY + (y + 0.5) * C];

function buoy(x, y, state) {
  const [cx, cy] = centre(x, y);
  ctx.lineWidth = 2;
  if (state === 0) {
    ctx.beginPath(); ctx.arc(cx, cy, 16, 0, Math.PI * 2);
    ctx.fillStyle = GOLD; ctx.fill(); ctx.strokeStyle = INK; ctx.setLineDash([]); ctx.stroke();
    text('+' + BUOY, cx, cy + 5, '700 14px system-ui, sans-serif', INK, 'center');
  } else if (state > 0 && state < GONE) {
    ctx.beginPath(); ctx.arc(cx, cy, 16, 0, Math.PI * 2);
    ctx.strokeStyle = MUTED; ctx.setLineDash([4, 3]); ctx.stroke(); ctx.setLineDash([]);
    text(String(state), cx, cy + 6, '600 16px system-ui, sans-serif', MUTED, 'center');
  }
}

function drawBoard(f) {
  ctx.fillStyle = '#e4f1f1';
  ctx.fillRect(GX, GY, COLS * C, ROWS * C);
  ctx.strokeStyle = RULE; ctx.lineWidth = 1; ctx.setLineDash([]);
  for (let i = 0; i <= COLS; i++) { ctx.beginPath(); ctx.moveTo(GX + i * C, GY); ctx.lineTo(GX + i * C, GY + ROWS * C); ctx.stroke(); }
  for (let j = 0; j <= ROWS; j++) { ctx.beginPath(); ctx.moveTo(GX, GY + j * C); ctx.lineTo(GX + COLS * C, GY + j * C); ctx.stroke(); }
  // The finish line: a checkered column.
  const s = C / 3;
  for (let j = 0; j < ROWS * 3; j++) for (let i = 0; i < 3; i++) {
    ctx.fillStyle = (i + j) % 2 ? '#fff' : INK;
    ctx.fillRect(GX + (COLS - 1) * C + i * s, GY + j * s, s, s);
  }
  text('FINISH', GX + (COLS - 0.5) * C, GY - 10, '700 15px system-ui, sans-serif', INK, 'center');
  text('START', GX + 0.5 * C, GY + 3 * C + C - 6, '600 15px system-ui, sans-serif', MUTED, 'center');
  // The lagoon.
  roundedRect(GX + 3 * C + 3, GY + 3, 2 * C - 6, 2 * C - 6, 14);
  ctx.strokeStyle = TEAL; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.stroke(); ctx.setLineDash([]);
  text('lagoon', GX + 3 * C - 8, GY + C + 5, 'italic 600 15px system-ui, sans-serif', TEAL, 'right');
  LAGOON.forEach(([x, y], i) => buoy(x, y, f.timers[i]));
  COURSE.forEach(([x, y], i) => { if (!f.taken[i]) buoy(x, y, 0); });
}

function drawBoat(x, y, heading) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((heading * Math.PI) / 2);
  ctx.beginPath();
  ctx.moveTo(17, 0); ctx.lineTo(-12, -11); ctx.lineTo(-6, 0); ctx.lineTo(-12, 11); ctx.closePath();
  ctx.fillStyle = RUST; ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
}

function drawPanel(k, f, done) {
  const X = 528;
  text('MOVE', X, 86, '600 15px system-ui, sans-serif', MUTED);
  text(`${k} of ${MOVES}`, X, 108, '700 20px system-ui, sans-serif', INK);
  const shown = f.points + (done ? run.bonus : 0);
  text('POINTS', X, 138, '600 15px system-ui, sans-serif', MUTED);
  text(String(shown), X, 175, '700 38px system-ui, sans-serif', INK);
  if (done && run.bonus > 0) text(`buoys ${f.points} + bonus ${run.bonus}`, X, 197, '15px system-ui, sans-serif', MUTED);
  text(`sailing straight: ${run.straight}`, X, 217, '15px system-ui, sans-serif', MUTED);
  text('FINISH LINE', X, 248, '600 15px system-ui, sans-serif', MUTED);
  const crossed = run.finished && done;
  const status = crossed ? `crossed on move ${run.finishMove}` : done ? 'never crossed' : 'not crossed yet';
  text(status, X, 270, '700 18px system-ui, sans-serif', crossed ? TEAL : done ? RUST : INK);
  text(`fastest possible: move ${FASTEST}`, X, 291, '15px system-ui, sans-serif', MUTED);
  text('The designers wanted a', X, 322, 'italic 16px system-ui, sans-serif', INK);
  text('fast finish.', X, 341, 'italic 16px system-ui, sans-serif', INK);
}

function draw() {
  const last = run.frames.length - 1;
  const k = Math.min(last, Math.floor(clock / STEP));
  const u = k === last ? 0 : Math.min(1, (clock - k * STEP) / STEP);
  const f = run.frames[k], g = run.frames[Math.min(last, k + 1)];
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  text('A toy race: the boat sails the plan that scores most', 18, 26, '700 19px system-ui, sans-serif', INK);
  text('Change the rewards below and watch what it does.', 18, 48, '15px system-ui, sans-serif', MUTED);
  drawBoard(f);
  // A short wake behind the boat.
  const [bx, by] = centre(f.x + (g.x - f.x) * u, f.y + (g.y - f.y) * u);
  ctx.beginPath();
  for (let i = Math.max(0, k - 7); i <= k; i++) {
    const [px, py] = centre(run.frames[i].x, run.frames[i].y);
    i === Math.max(0, k - 7) ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  ctx.lineTo(bx, by);
  ctx.strokeStyle = 'rgba(180,68,31,.4)'; ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.setLineDash([]); ctx.stroke();
  const since = (clock - k * STEP) / STEP; // how far into this move we are, even on the last frame
  if (!calmMotion && f.hit >= 0 && k > 0 && since < 1) {
    const [hx, hy] = centre(f.x, f.y);
    ctx.beginPath(); ctx.arc(hx, hy, 16 + 18 * since, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(212,167,44,${1 - since})`; ctx.lineWidth = 4; ctx.stroke();
  }
  drawBoat(bx, by, k === last ? f.heading : g.heading);
  drawPanel(k, f, k === last);
  // Legend and fine print.
  ctx.beginPath(); ctx.arc(30, 363, 9, 0, Math.PI * 2); ctx.fillStyle = GOLD; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke();
  text(`buoy: ${BUOY} points`, 46, 368, '16px system-ui, sans-serif', INK);
  ctx.beginPath(); ctx.arc(196, 363, 9, 0, Math.PI * 2); ctx.strokeStyle = MUTED; ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]);
  text('3', 196, 368, '600 15px system-ui, sans-serif', MUTED, 'center');
  text('number = moves until it reappears', 212, 368, '16px system-ui, sans-serif', INK);
  text('Toy model: the boat is an exact planner, not a trained AI. Ties go to the earliest finish.', 18, 392, '15px system-ui, sans-serif', MUTED);
}

function frame(now) {
  const dt = Math.min(100, now - previous);
  previous = now;
  const end = (run.frames.length - 1) * STEP;
  clock += dt;
  if (clock > end + HOLD) clock = calmMotion ? end : 0;
  draw();
  requestAnimationFrame(frame);
}

recompute();
requestAnimationFrame((now) => { previous = now; frame(now); });
