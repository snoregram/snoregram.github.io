/* The tape: a real recording of snoring drawn as a spectrogram and played in real time. Time runs down, frequency
   runs right, and the white line is now. The pictures and the lists of snores come from tools/tape.py; the sound is
   only fetched when the person asks to hear it. Which recording plays depends on the part of the page on screen. */
(function () {
  var root = document.documentElement;
  var canvas = document.getElementById('tape');
  var SCENES = window.SCENES;
  if (!canvas || !canvas.getContext || !SCENES) return;
  var ctx = canvas.getContext('2d');
  root.classList.add('live');
  var head = document.getElementById('head');
  var clock = document.getElementById('clock');
  var level = document.getElementById('level');
  var buttons = [].slice.call(document.querySelectorAll('[data-sound]'));
  var PPS = 26, ROWS = 25, BINS = 150;
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function mod(a, n) { return ((a % n) + n) % n; }
  function seconds(s) { var p = String(s).split(':'); return (+p[0]) * 3600 + (+p[1]) * 60 + (+(p[2] || 0)); }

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

  /* ---- the pictures ---- */
  var strips = {};
  function strip(name) {
    if (strips[name]) return strips[name];
    var s = strips[name] = { ready: false, canvas: document.createElement('canvas') };
    var img = new Image();
    img.onload = function () {
      var c = s.canvas, x = c.getContext('2d');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      x.drawImage(img, 0, 0);
      var d = x.getImageData(0, 0, c.width, c.height), p = d.data;
      for (var i = 0; i < p.length; i += 4) { var v = p[i] * 3; p[i] = palette[v]; p[i + 1] = palette[v + 1]; p[i + 2] = palette[v + 2]; p[i + 3] = 255; }
      x.putImageData(d, 0, 0);
      s.ready = true;
      root.classList.add('taped');
    };
    img.src = '/assets/tape/' + name + '.webp';
    return s;
  }

  /* ---- the parts of the page: each names its recording and the time of night it stands for ---- */
  var parts = [].map.call(document.querySelectorAll('[data-scene]'), function (el) {
    return { el: el, name: el.getAttribute('data-scene'), base: seconds(el.getAttribute('data-clock')) };
  });
  if (!parts.length) return;
  parts.forEach(function (p) { strip(p.name); });

  // What is playing: a recording, the time of night at its start, and where in it we are.
  function play(part, at) { return { part: part, name: part.name, scene: SCENES[part.name], at: at, from: at, since: performance.now() }; }
  var cur = play(parts[0], 0.4), old = null, changed = 0, dir = 1;
  var SWAP = 650;

  function pos(p, now) { return p.at + (still ? 0 : (now - p.since) / 1000); }
  function night(p, now) { return p.part.base + pos(p, now) - p.from; }

  /* ---- drawing ---- */
  var W = 0, H = 0, ratio = 1, headY = 0, zoom = 1, laneW = 5;
  function size() {
    var r = canvas.getBoundingClientRect();
    ratio = Math.min(window.devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * ratio); canvas.height = Math.round(H * ratio);
    headY = head.getBoundingClientRect().top;
    zoom = W < 220 ? 1.55 : 1;  // a narrow tape shows fewer of the high bands, so a snore still reads as a bar
    laneW = W < 220 ? 4 : 5;
  }

  var unit = null;
  try { unit = new Intl.NumberFormat(root.lang || 'en', { style: 'unit', unit: 'second', unitDisplay: 'short', maximumFractionDigits: 0 }); } catch (e) {}

  // One recording down the whole canvas, shifted by `shift` pixels, the moment `t` under the playhead.
  function paint(p, t, shift, alpha) {
    var s = strips[p.name], sc = p.scene, L = sc.length;
    if (!s || !s.ready) return;
    var x0 = laneW + 4, w = W - x0, top = t - (headY - shift) / PPS;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#121212'; ctx.fillRect(0, 0, laneW, H);
    var y = 0, at = top;
    while (H - y > 0.25) {
      var ph = mod(at, L), left = L - ph;
      if (left < 0.002) { at += left + 0.0001; continue; }  // at the very end of the loop: step over it
      var chunk = Math.min(left, (H - y) / PPS);
      ctx.drawImage(s.canvas, 0, ph * ROWS, BINS / zoom, Math.max(1, chunk * ROWS), x0, y, w, chunk * PPS);
      y += chunk * PPS; at += chunk;
    }
    // The lane along the edge: a tick for every snore, coloured by loudness, and the pauses in the cold colour.
    var first = Math.floor(top / L), last = Math.floor((top + H / PPS) / L);
    for (var k = first; k <= last; k++) {
      sc.snores.forEach(function (e) {
        var a = (k * L + e[0] - top) * PPS, b = (k * L + e[1] - top) * PPS;
        if (b < 0 || a > H) return;
        ctx.fillStyle = CLASS[klass(e[2])]; ctx.fillRect(0, a, laneW, b - a);
      });
      sc.pauses.forEach(function (e) {
        var a = (k * L + e[0] - top) * PPS + 3, b = (k * L + e[1] - top) * PPS - 3;
        if (b < 0 || a > H) return;
        var right = W * (W < 220 ? 0.96 : 0.86), r = 10;
        ctx.fillStyle = COLD; ctx.fillRect(0, a, laneW, b - a);
        ctx.fillStyle = 'rgba(115,199,255,0.05)'; ctx.fillRect(laneW, a, right - laneW, b - a);
        ctx.strokeStyle = COLD; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(laneW, a + 0.5); ctx.lineTo(right - r, a + 0.5); ctx.arcTo(right, a + 0.5, right, a + r, r);
        ctx.lineTo(right, b - r); ctx.arcTo(right, b - 0.5, right - r, b - 0.5, r); ctx.lineTo(laneW, b - 0.5); ctx.stroke();
        var label = unit ? unit.format(Math.round(e[1] - e[0])) : Math.round(e[1] - e[0]) + ' s';
        var ly = Math.max(a + 18, Math.min(b - 18, Math.max(headY + 44, Math.min(H - 30, (a + b) / 2))));
        ctx.fillStyle = COLD; ctx.font = '600 ' + (W < 220 ? 10 : 11.5) + 'px ui-monospace, "SF Mono", Menlo, Consolas, monospace';
        ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
        ctx.fillText(label, right - 8, ly);
      });
    }
    ctx.globalAlpha = 1;
  }

  /* ---- the clock and the loudness at the playhead ---- */
  var lang = root.lang || 'en', fmt = null;
  try { fmt = new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit', second: '2-digit', timeZone: 'UTC' }); } catch (e) {}
  function text(t) {
    t = mod(Math.floor(t), 86400);
    if (fmt) return fmt.format(new Date(t * 1000));
    var h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60;
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  var shownClock = '', shownLevel = -1;
  function readout(time, snore) {
    var s = text(time);
    if (s !== shownClock) { clock.textContent = s; shownClock = s; }
    var db = snore ? snore[2] : 0;
    if (db !== shownLevel) {
      shownLevel = db;
      head.classList.toggle('on', !!db);
      if (db) { level.textContent = '≈ ' + (level.getAttribute('data-db') || '{n} dB').replace('{n}', db); level.style.color = CLASS[klass(db)]; }
    }
  }
  function snoreAt(p, t) {
    var m = mod(t, p.scene.length), list = p.scene.snores;
    for (var i = 0; i < list.length; i++) if (m >= list[i][0] && m <= list[i][1]) return list[i];
    return null;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (!W) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    follow(now);
    var t = pos(cur, now), time = night(cur, now);
    if (old) {
      // Another part of the night: the tape runs on fast, one recording out and the other in.
      var p = clamp((now - changed) / SWAP), e = p * p * (3 - 2 * p), far = H * 1.15;
      paint(old, old.at, -dir * e * far, 1 - e);
      paint(cur, t, dir * (1 - e) * far, e);
      time = old.night + (time - old.night) * e;
      if (p >= 1) old = null;
    } else paint(cur, t, 0, 1);
    readout(time, old ? null : snoreAt(cur, t));
  }

  /* ---- which part of the page is at the playhead ---- */
  function choose() {
    var pick = parts[0];
    for (var i = 0; i < parts.length; i++) if (parts[i].el.getBoundingClientRect().top <= headY + 40) pick = parts[i];
    if (pick === cur.part) return;
    if (pick.name === cur.name && pick.base === cur.part.base) { cur.part = pick; return; }
    var now = performance.now();
    dir = parts.indexOf(pick) > parts.indexOf(cur.part) ? 1 : -1;
    old = { name: cur.name, scene: cur.scene, at: pos(cur, now), night: night(cur, now) };
    cur = play(pick, pick.name === old.name ? mod(old.at + 9, old.scene.length) : 0.4);
    changed = now;
    if (sound) tune();
  }

  /* ---- the sound ---- */
  var audio = null, sound = false;
  function tune() {
    var src = '/assets/sound/' + cur.name + '.mp3';
    if (audio.getAttribute('src') !== src) { audio.setAttribute('src', src); audio.load(); }
    var start = function () {
      audio.removeEventListener('loadedmetadata', start);
      try { audio.currentTime = mod(pos(cur, performance.now()), cur.scene.length); } catch (e) {}
      var q = audio.play();
      if (q && q.catch) q.catch(function () { set(false); });
    };
    if (audio.readyState >= 1) start(); else audio.addEventListener('loadedmetadata', start);
  }
  // While it sounds, the tape follows the sound, not the other way round.
  function follow(now) {
    if (!sound || !audio || audio.paused || audio.seeking || audio.readyState < 3 || old) return;
    var L = cur.scene.length;
    var err = mod(audio.currentTime - mod(pos(cur, now), L) + L / 2, L) - L / 2;
    var step = Math.abs(err) > 0.35 ? err : err * 0.06;
    cur.at += step; cur.from += step;
  }
  function set(on) {
    sound = on;
    buttons.forEach(function (b) {
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      var word = b.getAttribute(on ? 'data-stop' : 'data-listen'), label = b.querySelector('span');
      if (label) label.textContent = word; else b.setAttribute('aria-label', word);
    });
    root.classList.toggle('sounding', on);
    if (!on) { if (audio) audio.pause(); return; }
    if (!audio) { audio = new Audio(); audio.loop = true; audio.preload = 'auto'; }
    if (still) { still = false; cur.since = performance.now(); }  // asked to hear it: then it has to move
    tune();
    // the other recordings, so that a change of part does not wait for the network
    Object.keys(SCENES).forEach(function (n) { if (n !== cur.name && window.fetch) fetch('/assets/sound/' + n + '.mp3').catch(function () {}); });
  }
  buttons.forEach(function (b) { b.addEventListener('click', function () { set(!sound); }); });

  // A tab that was away goes on from where the tape stopped, not from where the clock ran to.
  var seen = performance.now();
  setInterval(function () { if (!document.hidden) seen = performance.now(); }, 400);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { if (audio && sound) audio.pause(); return; }
    var now = performance.now();
    if (!still) { cur.at = pos(cur, seen); cur.since = now; }
    seen = now;
    if (sound && audio) tune();
  });

  var queued = false;
  window.addEventListener('scroll', function () { if (!queued) { queued = true; requestAnimationFrame(function () { queued = false; choose(); }); } }, { passive: true });
  window.addEventListener('resize', function () { size(); choose(); });
  window.addEventListener('load', function () { size(); choose(); });
  size(); choose();
  requestAnimationFrame(frame);

  /* ---- the text comes in as it is reached ---- */
  var rising = [].slice.call(document.querySelectorAll('.rise'));
  if (window.IntersectionObserver && !still) {
    var watch = new IntersectionObserver(function (list) {
      list.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); watch.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -10% 0px' });
    rising.forEach(function (el) { watch.observe(el); });
  } else rising.forEach(function (el) { el.classList.add('in'); });
})();
