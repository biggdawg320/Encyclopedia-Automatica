// Where AlexNet keeps its weights and where it does its work.
// Layer sizes follow Krizhevsky, Sutskever & Hinton (2012), Sections 3.5 and 4.1.
(function () {
  var canvas = document.getElementById('demo');
  var ctx = canvas.getContext('2d');
  var controls = document.getElementById('controls');
  var W = canvas.width;
  var H = canvas.height;

  var INK = '#1d1b17', MUTED = '#6b655a', RULE = '#d9d1bf', BG = '#fffdf8';
  var RUST = '#b4441f', TEAL = '#1c7a82', HILITE = '#f3ecd9';

  // Five convolutional layers, then three fully connected ones.
  // "groups: 2" means that, in the two-GPU design, each filter sees only half of the
  // input maps (the ones on its own GPU). The padding is an assumption: the paper does
  // not state it, but these values give the 55, 27 and 13 pixel maps of its Figure 2.
  var LAYERS = [
    { name: 'conv1', kind: 'conv', filters: 96, k: 11, depth: 3, groups: 1, stride: 4, pad: 0, pool: true },
    { name: 'conv2', kind: 'conv', filters: 256, k: 5, depth: 96, groups: 2, stride: 1, pad: 2, pool: true },
    { name: 'conv3', kind: 'conv', filters: 384, k: 3, depth: 256, groups: 1, stride: 1, pad: 1, pool: false },
    { name: 'conv4', kind: 'conv', filters: 384, k: 3, depth: 384, groups: 2, stride: 1, pad: 1, pool: false },
    { name: 'conv5', kind: 'conv', filters: 256, k: 3, depth: 384, groups: 2, stride: 1, pad: 1, pool: true },
    { name: 'fc6', kind: 'fc', units: 4096 },
    { name: 'fc7', kind: 'fc', units: 4096 },
    { name: 'fc8', kind: 'fc', units: 1000 }
  ];
  var INPUT_SIZE = 227; // The paper says 224, but 11x11 filters with stride 4 only fit 227 evenly.

  var selected = 5;
  var split = true;
  var stats = null;

  function grp(n) {
    var s = String(Math.round(n));
    var out = '';
    for (var i = 0; i < s.length; i++) {
      if (i > 0 && (s.length - i) % 3 === 0) out += ',';
      out += s.charAt(i);
    }
    return out;
  }

  // Percentage with one decimal; bar lengths and labels both use this same number.
  function pct(part, total) {
    return Math.round(1000 * part / total) / 10;
  }

  function f1(p) {
    return p.toFixed(1);
  }

  function compute() {
    var size = INPUT_SIZE;
    var list = [];
    var flat = 0;
    var i, L, r, inputs, g, outSize, w, m;
    for (i = 0; i < LAYERS.length; i++) {
      L = LAYERS[i];
      r = { layer: L };
      if (L.kind === 'conv') {
        g = split ? L.groups : 1;
        outSize = Math.floor((size + 2 * L.pad - L.k) / L.stride) + 1;
        inputs = L.k * L.k * (L.depth / g);
        w = L.filters * inputs + L.filters;
        m = outSize * outSize * L.filters * inputs;
        r.seen = L.depth / g;
        r.outSize = outSize;
        r.shape = outSize + '×' + outSize + '×' + L.filters;
        size = outSize;
        if (L.pool) {
          size = Math.floor((size - 3) / 2) + 1;
          r.pooledSize = size;
        }
        flat = size * size * L.filters;
      } else {
        inputs = flat;
        w = inputs * L.units + L.units;
        m = inputs * L.units;
        r.inputs = inputs;
        r.shape = L.units + ' units';
        flat = L.units;
      }
      r.weights = w;
      r.macs = m;
      list.push(r);
    }
    var tw = 0, tm = 0, cw = 0, cm = 0;
    for (i = 0; i < list.length; i++) {
      tw += list[i].weights;
      tm += list[i].macs;
      if (list[i].layer.kind === 'conv') { cw += list[i].weights; cm += list[i].macs; }
    }
    for (i = 0; i < list.length; i++) {
      list[i].wShare = pct(list[i].weights, tw);
      list[i].mShare = pct(list[i].macs, tm);
    }
    var convW = pct(cw, tw), convM = pct(cm, tm);
    stats = { rows: list, totalW: tw, totalM: tm, convW: convW, convM: convM,
              fcW: Math.round((100 - convW) * 10) / 10, fcM: Math.round((100 - convM) * 10) / 10 };
  }

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    var k;
    for (k in attrs) { if (Object.prototype.hasOwnProperty.call(attrs, k)) e.setAttribute(k, attrs[k]); }
    if (text) e.textContent = text;
    return e;
  }

  var sliderLabel = el('label', {}, 'Layer ');
  var slider = el('input', { type: 'range', min: '1', max: '8', step: '1', value: String(selected + 1), 'aria-label': 'Layer to inspect, 1 to 8' });
  var sliderOut = el('output', {});
  sliderLabel.appendChild(slider);
  sliderLabel.appendChild(sliderOut);
  controls.appendChild(sliderLabel);

  var splitLabel = el('label', {});
  var splitBox = el('input', { type: 'checkbox' });
  splitBox.checked = true;
  splitLabel.appendChild(splitBox);
  splitLabel.appendChild(document.createTextNode(' Two-GPU split, as in the paper'));
  controls.appendChild(splitLabel);

  var note = el('p', {}, 'A toy count from the paper’s layer sizes: 227×227 input, biases included, one multiply-add per weight use. ' +
    'Pooling, normalisation and ReLU add no weights and are left out of the work. With the split on, conv2, conv4 and conv5 filters see only the input maps on their own GPU.');
  note.style.fontSize = '13px';
  note.style.color = MUTED;
  note.style.margin = '6px 0 0';
  controls.appendChild(note);

  function text(s, x, y, color, bold, align) {
    ctx.font = (bold ? 'bold ' : '') + '14px sans-serif';
    ctx.fillStyle = color;
    ctx.textAlign = align || 'left';
    ctx.fillText(s, x, y);
  }

  var ROW_TOP = 74, ROW_H = 33, BAR_X = 232, BAR_SCALE = 4.4; // 100% = 440 px

  function draw() {
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = 'alphabetic';
    var rows = stats.rows;

    text('Whole network: ' + grp(stats.totalW) + ' weights; ' + grp(stats.totalM) + ' multiply-adds per image', 12, 20, INK, true);
    text('Conv 1–5: ' + f1(stats.convW) + '% of weights, ' + f1(stats.convM) + '% of work  ·  ' +
      'Fully connected 6–8: ' + f1(stats.fcW) + '% of weights, ' + f1(stats.fcM) + '% of work', 12, 42, INK, false);

    // Legend: a filled bar for weights, a hollow outlined bar for work, plus words on every row.
    ctx.fillStyle = RUST;
    ctx.fillRect(12, 52, 22, 10);
    text('weights stored', 40, 62, MUTED, false);
    ctx.strokeStyle = TEAL;
    ctx.lineWidth = 2;
    ctx.strokeRect(173, 53, 20, 8);
    text('work done (multiply-adds)', 200, 62, MUTED, false);

    var i, r, y, wLen, mLen;
    for (i = 0; i < rows.length; i++) {
      r = rows[i];
      y = ROW_TOP + i * ROW_H;
      if (i === selected) {
        ctx.fillStyle = HILITE;
        ctx.fillRect(4, y - 2, W - 8, ROW_H - 1);
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.moveTo(6, y + 9);
        ctx.lineTo(6, y + 21);
        ctx.lineTo(13, y + 15);
        ctx.closePath();
        ctx.fill();
      }
      text(r.layer.name, 18, y + 20, INK, true);
      text(r.shape, 74, y + 20, MUTED, false);

      wLen = Math.max(1, r.wShare * BAR_SCALE);
      mLen = Math.max(1, r.mShare * BAR_SCALE);
      ctx.fillStyle = RUST;
      ctx.fillRect(BAR_X, y + 2, wLen, 11);
      ctx.strokeStyle = TEAL;
      ctx.lineWidth = 2;
      ctx.strokeRect(BAR_X + 1, y + 17, Math.max(1, mLen - 2), 9);
      text(f1(r.wShare) + '% of weights', BAR_X + wLen + 8, y + 13, INK, false);
      text(f1(r.mShare) + '% of work', BAR_X + mLen + 8, y + 27, INK, false);
    }

    ctx.strokeStyle = RULE;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(4, ROW_TOP + 8 * ROW_H + 3);
    ctx.lineTo(W - 4, ROW_TOP + 8 * ROW_H + 3);
    ctx.stroke();

    // Details of the selected layer.
    var s = rows[selected], L = s.layer, l1, l2;
    if (L.kind === 'conv') {
      l1 = L.name + ': ' + L.filters + ' filters of ' + L.k + '×' + L.k + '×' + s.seen +
        ', output ' + s.shape + (L.pool ? ', max-pooled to ' + s.pooledSize + '×' + s.pooledSize : '');
    } else {
      l1 = L.name + ': ' + L.units + ' units, each connected to all ' + grp(s.inputs) + ' inputs';
    }
    l2 = grp(s.weights) + ' weights (' + f1(s.wShare) + '%) and ' + grp(s.macs) + ' multiply-adds (' + f1(s.mShare) + '%)';
    text(l1, 12, ROW_TOP + 8 * ROW_H + 24, INK, true);
    text(l2, 12, ROW_TOP + 8 * ROW_H + 44, INK, false);

    sliderOut.textContent = (selected + 1) + ' of 8: ' + L.name;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Bar chart of AlexNet layers. Convolutional layers hold ' + f1(stats.convW) +
      ' percent of the weights and do ' + f1(stats.convM) + ' percent of the work. Selected: ' + l1 + '; ' + l2 + '.');
  }

  function update() {
    compute();
    draw();
  }

  slider.addEventListener('input', function () {
    selected = Math.max(0, Math.min(7, parseInt(slider.value, 10) - 1));
    draw();
  });
  splitBox.addEventListener('change', function () {
    split = splitBox.checked;
    update();
  });
  canvas.addEventListener('click', function (e) {
    var rect = canvas.getBoundingClientRect();
    var y = (e.clientY - rect.top) * (H / rect.height);
    var i = Math.floor((y - ROW_TOP + 2) / ROW_H);
    if (i >= 0 && i < 8) {
      selected = i;
      slider.value = String(i + 1);
      draw();
    }
  });

  update();
})();
