/* The tape: one made-up night drawn down the whole page as a spectrogram. Time runs down, frequency runs right.
   Inside a chapter a second of the night is PPS pixels; between chapters the tape runs fast, the way the overview
   strip of the app squeezes hours into a few pixels. Nothing here is a recording: the night is computed. */
(function () {
  var root = document.documentElement;
  var tape = document.getElementById('tape');
  if (!tape || !document.createElement('canvas').getContext) return;
  var gap = document.getElementById('gap');
  var head = document.getElementById('head');
  var clock = document.getElementById('clock');
  var PPS = 18, BINS = 150, ROW = 2, ZOOM = 1;

  function seconds(s) { var p = String(s).split(':'); return (+p[0]) * 3600 + (+p[1]) * 60 + (+(p[2] || 0)); }
  function hash(n) { n = Math.sin(n * 12.9898 + 4.1414) * 43758.5453; return n - Math.floor(n); }
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }

  /* ---- the night ---- */
  var T = {};
  [].forEach.call(document.querySelectorAll('.ch[data-t]'), function (el) { T[el.id] = seconds(el.getAttribute('data-t')); });
  var STOP = T.morning + 22, START = T.tonight;

  // Runs of snoring: start, end, period of breathing, loudness in dB, and optionally a function of the time that
  // gives the loudness. A run is placed so that a snore is centred `at` seconds after `ref`.
  var runs = [];
  function run(s, e, p, db, ref, at, f) {
    var len = p * 0.4;
    if (ref != null) s = ref + at - len / 2 - Math.ceil((ref + at - s) / p) * p;
    runs.push({ s: s, e: e, p: p, len: len, db: db, f: f, id: runs.length + 1 });
  }
  run(T.hero - 900, T.hero + 1100, 3.9, 56, T.hero, 2.2);
  run(T.picture - 1600, T.picture + 34, 3.7, 59, T.picture, 2, function (t) { return 60 - Math.max(0, t - (T.picture - 4)) * 0.62; });
  run(T.numbers - 1400, T.numbers + 800, 4, 58, T.numbers, 2, function (t) {
    var d = t - T.numbers;
    return d < -60 ? 52 : d < 12 ? 46 : d < 28 ? 56.5 : d < 60 ? 67 : 61;
  });
  run(T.pause - 1150, T.pause + 15.5, 3.8, 55, T.pause, 13.2);
  run(T.pause + 38.5, T.pause + 1300, 3.8, 53, T.pause, 39.9, function (t) { return t < T.pause + 42 ? 66 : 53; });
  run(T.room + 1500, T.room + 3300, 4.2, 50);
  var PAUSE = [T.pause + 15.2, T.pause + 38.6];

  // Sounds that are not breathing: [start, length, level, kind]
  var noises = [
    [T.room + 3.0, 0.2, 0.85, 'click'], [T.room + 3.6, 0.14, 0.6, 'click'],
    [T.room + 7, 11, 0.78, 'car'],
    [T.room + 21, 4.5, 0.62, 'rustle'],
    [T.room + 30.0, 0.34, 0.85, 'bark'], [T.room + 30.7, 0.3, 0.95, 'bark'], [T.room + 32.3, 0.34, 0.75, 'bark'],
    [T.morning + 7, 9.2, 0.95, 'alarm'],
    [T.morning + 14.5, 5, 0.5, 'rustle'],
    [T.morning + 20.6, 0.16, 0.9, 'click'],
    [START + 0.8, 0.16, 0.9, 'click'], [START + 2, 5, 0.45, 'rustle'], [START + 8.4, 0.14, 0.6, 'click'],
    [START + 19, 2.2, 0.3, 'rustle']
  ];

  function recorded(t) { return t <= STOP || t >= START; }
  function quiet(t) { return t > PAUSE[0] && t < PAUSE[1]; }

  // The snore sounding at the time t: { env, db, k } or null.
  function snore(t) {
    for (var i = 0; i < runs.length; i++) {
      var r = runs[i];
      if (t < r.s || t >= r.e) continue;
      var k = Math.floor((t - r.s) / r.p), ph = t - r.s - k * r.p;
      if (ph >= r.len) return null;
      var db = (r.f ? r.f(r.s + k * r.p) : r.db) + (hash(k * 7.3 + r.id * 131) - 0.5) * (r.f ? 2 : 5);
      var edge = Math.min(t - r.s, r.e - t);
      if (!r.f && edge < 40) db -= (40 - edge) * 0.3;
      if (db < 40) return null;
      return { env: Math.pow(Math.sin(Math.PI * ph / r.len), 0.5), db: db, k: k + r.id * 1000 };
    }
    return null;
  }
  function inRun(t) {
    for (var i = 0; i < runs.length; i++) if (t >= runs[i].s && t < runs[i].e) return runs[i];
    return null;
  }

  var row = new Float32Array(BINS), acc = new Float32Array(BINS), top = new Float32Array(BINS);

  // One instant of the night into `row`: brightness 0…1 for every frequency band.
  function sample(t, salt) {
    var b, x, i;
    for (b = 0; b < BINS; b++) row[b] = 0;
    if (!recorded(t)) return;
    var s = quiet(t) ? null : snore(t);
    if (s) {
      var a = clamp((s.db - 40) / 30), A = (0.6 + 0.6 * a) * s.env;
      var ext = (0.2 + 0.5 * a) * (0.93 + 0.14 * hash(s.k * 3.7)) * ZOOM;
      for (b = 0; b < BINS; b++) {
        x = (b + 0.5) / BINS;
        var u = x / ext;
        var core = u < 0.68 ? 1 : u < 1.25 ? 1 - (u - 0.68) / 0.57 * 0.82 : 0.18 * Math.exp(-(u - 1.25) * 4.5);
        var ripple = 0.96 + 0.04 * Math.cos(b * 0.09 + s.k * 1.7);
        row[b] = A * core * ripple * (b < 2 ? 0.55 : 1) + 0.1 * a * s.env * Math.exp(-x * 2.6);
      }
    } else if (!quiet(t)) {
      // Breathing you can hardly hear: a soft hiss, in and out.
      var p = 3.7, ph = (t % p) / p;
      var env = ph < 0.34 ? Math.sin(Math.PI * ph / 0.34) : ph > 0.48 && ph < 0.86 ? 0.55 * Math.sin(Math.PI * (ph - 0.48) / 0.38) : 0;
      var B = (inRun(t) ? 0.3 : 0.24) * env;
      if (B > 0.01) for (b = 0; b < BINS; b++) { x = (b + 0.5) / BINS; row[b] = B * Math.exp(-Math.pow((x / ZOOM - 0.23) / 0.15, 2)); }
    }
    for (i = 0; i < noises.length; i++) {
      var n = noises[i], d = t - n[0];
      if (d < 0 || d > n[1]) continue;
      var q = d / n[1], v = n[2], kind = n[3];
      for (b = 0; b < BINS; b++) {
        x = (b + 0.5) / BINS;
        var w = 0;
        if (kind === 'click') w = v * (1 - 0.55 * x) * Math.sin(Math.PI * q);
        else if (kind === 'rustle') w = v * (0.35 + 0.65 * hash(Math.floor(t * 9) * 3.1 + b * 0.37 + salt)) * Math.sin(Math.PI * q) * (1 - 0.4 * x) * (0.5 + 0.5 * hash(Math.floor(t * 2.3) + 9));
        else if (kind === 'car') w = v * Math.pow(Math.sin(Math.PI * q), 2) * Math.exp(-x * 3.4 / ZOOM) * (0.8 + 0.2 * hash(b * 1.7 + Math.floor(t * 6)));
        else if (kind === 'bark') w = v * Math.sin(Math.PI * q) * (Math.exp(-Math.pow((x - 0.2) / 0.05, 2)) + 0.8 * Math.exp(-Math.pow((x - 0.4) / 0.05, 2)) + 0.5 * Math.exp(-Math.pow((x - 0.6) / 0.06, 2)) + 0.12);
        else if (kind === 'alarm') {
          var beat = d % 2.3;
          var on = beat < 1.5 && (beat % 0.38) < 0.2;
          if (on) w = v * (Math.exp(-Math.pow((x - 0.47) / 0.012, 2)) + 0.6 * Math.exp(-Math.pow((x - 0.705) / 0.012, 2)) + 0.3 * Math.exp(-Math.pow((x - 0.94) / 0.012, 2)));
        }
        if (w > row[b]) row[b] = w;
      }
    }
  }

  /* ---- the colours of the app's spectrogram: black, indigo, magenta, orange, pale yellow ---- */
  var stops = [[0, 0, 0, 0], [0.2, 0.13, 0.05, 0.3], [0.45, 0.55, 0.1, 0.42], [0.7, 0.93, 0.36, 0.2], [0.88, 1, 0.71, 0.33], [1, 1, 0.96, 0.8]];
  var palette = new Uint8Array(256 * 3);
  (function () {
    for (var i = 0; i < 256; i++) {
      var x = i / 255, k = 0;
      while (k < stops.length - 2 && x > stops[k + 1][0]) k++;
      var a = stops[k], b = stops[k + 1], f = clamp((x - a[0]) / (b[0] - a[0]));
      for (var c = 0; c < 3; c++) palette[i * 3 + c] = Math.round((a[c + 1] + (b[c + 1] - a[c + 1]) * f) * 255);
    }
  })();
  var CLASS = ['#b84585', '#f27340', '#ffcc73'], COLD = '#73c7ff';
  function klass(db) { return db < 50 ? 0 : db < 60 ? 1 : 2; }

  /* ---- where on the page a moment of the night is ---- */
  var anchors = [];  // [y, t, kind]: inside a chapter time runs evenly, between two chapters it runs fast
  function measure() {
    anchors = [];
    var scroll = window.pageYOffset;
    [].forEach.call(document.querySelectorAll('.ch[data-t]'), function (el) {
      var r = el.getBoundingClientRect(), t = T[el.id];
      anchors.push([r.top + scroll, t], [r.bottom + scroll, t + r.height / PPS]);
    });
  }
  function ease(u) { return u * u * u * (u * (u * 6 - 15) + 10); }
  function timeAt(y) {
    var n = anchors.length, i;
    if (!n) return 0;
    if (y <= anchors[0][0]) return anchors[0][1] + (y - anchors[0][0]) / PPS;
    for (i = 0; i < n - 1; i++) {
      var a = anchors[i], b = anchors[i + 1];
      if (y > b[0]) continue;
      if (i % 2 === 0) return a[1] + (y - a[0]) / PPS;
      var G = b[0] - a[0], span = b[1] - a[1];
      if (G <= 0) return b[1];
      var u = (y - a[0]) / G, e = Math.min(1, (G / PPS) / span);
      return a[1] + span * (e * u + (1 - e) * ease(u));
    }
    return anchors[n - 1][1] + (y - anchors[n - 1][0]) / PPS;
  }
  function yAt(t) {  // only needed for the two ends of the day, found by bisection
    var lo = 0, hi = root.scrollHeight;
    for (var i = 0; i < 40; i++) { var mid = (lo + hi) / 2; if (timeAt(mid) < t) lo = mid; else hi = mid; }
    return lo;
  }

  /* ---- drawing ---- */
  // The tape is laid out in tiles: one very tall canvas is more than some browsers will draw.
  var TILE = 1400, drawnFor = '', turn = 0;
  function canvas(cls, y, w, h, cssHeight) {
    var c = document.createElement('canvas');
    c.className = cls; c.width = w; c.height = h;
    c.style.top = y + 'px'; c.style.height = cssHeight + 'px';
    tape.appendChild(c);
    return c;
  }
  function draw() {
    measure();
    var H = Math.ceil(root.scrollHeight), W = tape.clientWidth;
    var key = H + 'x' + W;
    if (key === drawnFor) return;
    drawnFor = key;
    ZOOM = W < 220 ? 1.55 : 1;  // a narrow tape shows fewer of the high bands, so a snore still reads as a bar
    [].forEach.call(tape.querySelectorAll('canvas'), function (c) { tape.removeChild(c); });
    var g0 = yAt(STOP), g1 = yAt(START);
    gap.style.top = g0 + 'px'; gap.style.height = Math.max(0, g1 - g0) + 'px';
    root.classList.add('taped');
    tick();
    // One tile at a time, the ones on screen first, so the page is never held up by the drawing.
    var mine = ++turn, first = Math.floor(window.pageYOffset / TILE) * TILE, order = [];
    for (var y = first; y < H; y += TILE) order.push(y);
    for (y = first - TILE; y >= 0; y -= TILE) order.push(y);
    (function next() {
      if (mine !== turn || !order.length) return;
      tile(order.shift(), H);
      setTimeout(next, 0);
    })();
  }
  function tile(y0, H) {
    var scale = Math.min(window.devicePixelRatio || 1, 2), b, j;
    {
      var h = Math.min(TILE, H - y0), rows = Math.ceil(h / ROW);
      var ctx = canvas('t', y0, BINS, rows, rows * ROW).getContext('2d'), img = ctx.createImageData(BINS, rows), px = img.data;
      for (var q = 0; q < rows; q++) {
        var r = y0 / ROW + q;
        var t0 = timeAt(r * ROW), t1 = timeAt((r + 1) * ROW), dt = t1 - t0;
        var count = dt < 0.5 ? 1 : Math.min(14, Math.ceil(dt / 0.35));
        for (b = 0; b < BINS; b++) { acc[b] = 0; top[b] = 0; }
        for (j = 0; j < count; j++) {
          sample(t0 + dt * (count === 1 ? 0.5 : (j + hash(r * 17.3 + j * 5.1)) / count), r);
          for (b = 0; b < BINS; b++) { acc[b] += row[b]; if (row[b] > top[b]) top[b] = row[b]; }
        }
        var rec = recorded(t0 + dt / 2);
        for (b = 0; b < BINS; b++) {
          // Many moments in one row: halfway between the loudest and the average, as the app does.
          var v = count === 1 ? top[b] : (top[b] + acc[b] / count) / 2;
          var grain = hash(r * 91.7 + b * 13.3);
          v += (grain - 0.5) * 0.09 * v;
          if (rec && grain > 0.9965) v = Math.max(v, 0.1 + 0.16 * hash(r + b * 7.7));
          var c = Math.round(clamp(v) * 255) * 3, o = (q * BINS + b) * 4;
          px[o] = palette[c]; px[o + 1] = palette[c + 1]; px[o + 2] = palette[c + 2]; px[o + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);

      // The lane along the edge: a tick for every snore, coloured by loudness, and the pause in the cold colour.
      var lane = canvas('l', y0, Math.round(5 * scale), Math.round(h * scale), h), lx = lane.getContext('2d');
      lx.fillStyle = '#121212'; lx.fillRect(0, 0, lane.width, lane.height);
      var startY = -1, colour = '';
      for (var y = 0; y <= h; y++) {
        var now = '';
        if (y < h) {
          var a = timeAt(y0 + y), step = timeAt(y0 + y + 1) - a;
          if (!recorded(a)) now = '#000';
          else if (quiet(a)) now = COLD;
          else if (step < 0.5) { var s = snore(a); if (s && s.env > 0.2) now = CLASS[klass(s.db)]; }
          else { var rr = inRun(a); if (rr) now = CLASS[klass(rr.f ? rr.f(a) : rr.db)]; }
        }
        if (now !== colour) {
          if (startY >= 0) { lx.fillStyle = colour; lx.fillRect(0, startY * scale, lane.width, Math.max(1, (y - startY) * scale)); }
          startY = now ? y : -1; colour = now;
        }
      }
    }
  }

  /* ---- the playhead and its clock ---- */
  var lang = root.lang || 'en', fmt = null, mins = null;
  try {
    fmt = new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit', second: '2-digit', timeZone: 'UTC' });
    mins = new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
  } catch (e) {}
  function text(f, t) {
    t = ((Math.floor(t) % 86400) + 86400) % 86400;
    if (f) return f.format(new Date(t * 1000));
    var h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60;
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  [].forEach.call(document.querySelectorAll('time[data-clock]'), function (el) { el.textContent = text(mins, seconds(el.getAttribute('data-clock'))); });
  try {
    var unit = new Intl.NumberFormat(lang, { style: 'unit', unit: 'second', unitDisplay: 'short' });
    [].forEach.call(document.querySelectorAll('[data-seconds]'), function (el) { el.textContent = unit.format(+el.getAttribute('data-seconds')); });
  } catch (e) {}

  var queued = false, shown = '';
  function tick() {
    queued = false;
    var t = timeAt(window.pageYOffset + head.getBoundingClientRect().top);
    var s = text(fmt, t);
    if (s !== shown) { clock.textContent = s; shown = s; }
    head.classList.toggle('off', !recorded(t));
  }
  window.addEventListener('scroll', function () { if (!queued) { queued = true; requestAnimationFrame(tick); } }, { passive: true });

  var timer = 0;
  function later() { clearTimeout(timer); timer = setTimeout(draw, 160); }
  window.addEventListener('resize', later);
  window.addEventListener('load', later);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(later);
  [].forEach.call(document.images, function (im) { if (!im.complete) im.addEventListener('load', later); });
  draw();
})();
