/* Production copy of the mock-ups' public/assets/site.js, from `sfi-prototype-public` at `25f864a`. Loaded as a module, after the page
   is read (BUILD-GUIDE §8); it starts every picture on DOMContentLoaded, as before.
   Changes from the mock-up, each marked "Production change": the theme switch removed; the pictures start
   in a task of their own and are built in batches; light specks the build has already placed
   (tools/bake-lights.mjs) are not placed again; route() reads --cw once per picture; near() searches
   coarse to fine; the tilt, the magnet and the spotlight are off in CloudCannon's editor;
   a large heading's words can rise in turn. */
/* sfi.ca mock-ups — shared behaviour for every page. Hand-built, 2026-11-29.
   1. (The mock-up's theme switch — removed here: the theme is fixed when the site is built, BUILD-GUIDE §4.)
   2. Reveals: each [data-reveal] plays once when it enters view. No motion for reduced-motion users.
   3. The small-screen menu.
   4. The header turning solid once the page scrolls — unless the page says <body data-header-solid="page"> and turns
      it solid itself (the homepage does, when its section 1 reaches the header).
   5. The reasons panel's rail (.ticks[data-rail]): when the light reaches each tick.
   6. The closing band's two lights along its arcs.
   7. The scenes — the pictures a page draws in its [data-scene] boxes, on one clock; the ones more than one page
      draws are here (SFI.scenes), and a page adds its own.
   8. Two sections joined on the dot grid.
   9. The feel: the red calls to action are magnetic, a spotlight follows the mouse, and every card tilts toward it.
   window.SFI.fx holds the drawing helpers (travel paths, a light with a comet's tail, hubs, trucks, loops) for any
   page's own pictures to use. */
(function () {
  var root = document.documentElement;
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (reduce) { root.classList.add('reduce'); }
  var NS = 'http://www.w3.org/2000/svg';

  /* The drawing helpers */
  function mk(tag, a, parent) { var e = document.createElementNS(NS, tag); for (var k in a) e.setAttribute(k, a[k]); if (parent) parent.appendChild(e); return e; }
  function fxOf(svg) { var g = svg.querySelector(':scope > .fx'); if (!g) g = mk('g', { 'class': 'fx' }, svg); return g; }
  /* A light travelling along a path with a comet's tail, as the fly-over's routes brighten behind each vehicle.
     r is { p: the path, len: its length, cw: the core's width }; returns f(k), k from 0 to 1 along the path */
  function comet(r, opt) {
    opt = opt || {};
    var g = opt.g || fxOf(r.p.ownerSVGElement), L = opt.tail || Math.min(64, r.len * .3), tails = [];
    [[1, .16, 2.6], [.55, .4, 1.7], [.22, .95, 1.05]].forEach(function (t) {
      var q = mk('path', { d: r.p.getAttribute('d'), 'class': 'comet' }, g);
      q.style.strokeWidth = (r.cw * t[2]).toFixed(2); q.style.opacity = t[1]; q.style.visibility = 'hidden'; tails.push([q, L * t[0]]);
    });
    var head = opt.head === false ? null : mk('circle', { r: (r.cw * 1.5).toFixed(2), 'class': 'comet-head' }, g);
    if (head) head.style.opacity = 0;
    return function (k) {
      var on = k > 0 && k < 1, s = r.len * k;
      tails.forEach(function (t) {
        var q = t[0]; q.style.visibility = on ? '' : 'hidden';
        if (on) { var l = Math.min(t[1], s); q.style.strokeDasharray = l.toFixed(2) + ' ' + (r.len * 2 + 10).toFixed(1); q.style.strokeDashoffset = (l - s).toFixed(2); }
      });
      if (head) { head.style.opacity = on ? 1 : 0; if (on) { var pt = r.p.getPointAtLength(s); head.setAttribute('cx', pt.x.toFixed(2)); head.setAttribute('cy', pt.y.toFixed(2)); } }
    };
  }
  /* A loop's beat: f runs 0→1 over `dur` ms once every `per` ms, starting `off` ms in; `then` (a ring, say) runs 0→1
     over the `tail` ms after each arrival. Before `off`, both are hidden. */
  function cycle(f, per, dur, off, then, tail) {
    return function (u) {
      var x = u - off;
      if (x < 0) { f(0); if (then) then(0); return; }
      x %= per;
      f(x < dur ? x / dur : 0);
      if (then) { var y = x - dur; then(y >= 0 && y < tail ? 1 - Math.pow(1 - y / tail, 3) : 0); }
    };
  }
  /* A clock for one picture: starts when 30% of `el` is in view, runs while any of it is in view */
  function clock(el, draw) {
    var t = 0, on = false, vis = false, frozen = false, last = null, raf = 0;
    function tick(now) {
      raf = 0; var dt = last === null ? 0 : Math.min(64, now - last); last = now;
      if (on && vis && !frozen) { t += dt; draw(t); raf = requestAnimationFrame(tick); } else last = null;
    }
    function wake() { if (!raf && on && vis && !frozen) { last = null; raf = requestAnimationFrame(tick); } }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting && !on) { on = true; t = 0; wake(); } });
      }, { threshold: .3, rootMargin: '0px 0px -6% 0px' }).observe(el);
      new IntersectionObserver(function (es) { es.forEach(function (e) { vis = e.isIntersecting; wake(); }); }, { threshold: 0 }).observe(el);
    } else { on = vis = true; wake(); }
    return {
      seek: function (ms) { frozen = true; on = true; t = ms; draw(ms); },
      play: function () { frozen = false; wake(); }
    };
  }
  /* The rest of the drawing kit, for the pictures a page draws as scenes (section 7). A scene's entrance is a list of
     steps S(at, dur, f, e): f(k) is drawn with k from 0 to 1, eased by e, over dur ms from at ms */
  var EASE = {
    io: function (k) { return k < .5 ? 2 * k * k : 1 - Math.pow(2 - 2 * k, 2) / 2; },
    out: function (k) { return 1 - Math.pow(1 - k, 3); },
    lin: function (k) { return k; }
  };
  var INV = {   // each easing turned round: when the tip reaches a given fraction of its path
    io: function (f) { return f < .5 ? Math.sqrt(f / 2) : 1 - Math.sqrt(2 * (1 - f)) / 2; },
    out: function (f) { return 1 - Math.cbrt(1 - f); },
    lin: function (f) { return f; }
  };
  var still = false;   // reduced motion, read when the scenes start (the page or a check may set html.reduce)
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function num(e, k, d) { var v = e.getAttribute('data-' + k); return v === null ? d : +v; }
  function S(at, dur, f, e) { return { at: at, dur: Math.max(1, dur), f: f, e: e || 'io' }; }
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }
  function rng(seed) { return function () { seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  /* A travel path: a halo and a glow laid under the core, and a bright tip while it draws */
  var CW = new WeakMap();
  function route(p) {
    var svg = p.ownerSVGElement, len = p.getTotalLength(), parts = [], tipR = num(svg, 'tip', 7);
    /* Production change: read once per picture. Asked again after each route's paths are added, it made the browser
       recompute the page's styles every time (BUILD-GUIDE §8). */
    if (!CW.has(svg)) CW.set(svg, parseFloat(getComputedStyle(svg).getPropertyValue('--cw')) || 1.6);
    var cw = CW.get(svg);
    ['rt-halo', 'rt-glow'].forEach(function (c) { var q = mk('path', { d: p.getAttribute('d'), 'class': c }); p.parentNode.insertBefore(q, p); parts.push(q); });
    parts.push(p);
    var tip = mk('g', { 'class': 'tip' }, fxOf(svg));
    mk('circle', { r: tipR, 'class': 't-halo' }, tip); mk('circle', { r: (tipR / 3.2).toFixed(2), 'class': 't-core' }, tip);
    tip.style.opacity = 0;
    function draw(k) {
      for (var i = 0; i < parts.length; i++) {
        var q = parts[i]; q.style.visibility = k > 0 ? '' : 'hidden';
        if (k >= 1) { q.style.strokeDasharray = ''; q.style.strokeDashoffset = ''; }
        else { q.style.strokeDasharray = len.toFixed(1) + ' ' + (len + 4).toFixed(1); q.style.strokeDashoffset = (len * (1 - k)).toFixed(2); }
      }
      if (k > 0 && k < 1) { var pt = p.getPointAtLength(len * k); tip.setAttribute('transform', 'translate(' + pt.x.toFixed(2) + ' ' + pt.y.toFixed(2) + ')'); tip.style.opacity = 1; }
      else tip.style.opacity = 0;
    }
    function near(x, y) {   // the fraction of the path nearest a point
      /* Production change: coarse to fine — every 8th of the mock-up's 400 samples, then the original step either side
         of the nearest. About 66 samples instead of 400; the same answer on these short, smooth routes (checked on
         /customs-broker/, BUILD-GUIDE §17). */
      var best = 0, bd = Infinity, step = Math.max(1, len / 400), s, q, d;
      function at(s) { q = p.getPointAtLength(s); d = (q.x - x) * (q.x - x) + (q.y - y) * (q.y - y); if (d < bd) { bd = d; best = s; } }
      for (s = 0; s <= len; s += step * 8) at(s);
      var c = best;
      for (s = Math.max(0, c - step * 8); s <= Math.min(len, c + step * 8); s += step) at(s);
      return best / len;
    }
    return { p: p, len: len, cw: cw, draw: draw, near: near };
  }
  function line(p) {
    var len = p.getTotalLength();
    return function (k) {
      p.style.visibility = k > 0 ? '' : 'hidden';
      if (k >= 1) { p.style.strokeDasharray = ''; p.style.strokeDashoffset = ''; }
      else { p.style.strokeDasharray = len.toFixed(1) + ' ' + (len + 4).toFixed(1); p.style.strokeDashoffset = (len * (1 - k)).toFixed(2); }
    };
  }
  /* A truck, seen from above: SFI-red cab, white trailer — the fly-over's colours */
  function truck(svg, sc) {
    var t = mk('g', { 'class': 'truck' }, fxOf(svg)), b = mk('g', { transform: 'scale(' + sc + ')' }, t);
    mk('rect', { x: -12.5, y: -2.8, width: 16, height: 5.6, rx: .9, 'class': 'tr-trailer' }, b);
    mk('rect', { x: 4.3, y: -2.6, width: 6.2, height: 5.2, rx: 1.7, 'class': 'tr-cab' }, b);
    t.style.opacity = 0; return t;
  }
  function ride(t, r, k) {
    var on = k > 0 && k < 1; t.style.opacity = on ? 1 : 0; if (!on) return;
    var s = r.len * k, a = r.p.getPointAtLength(Math.max(0, s - 3)), b = r.p.getPointAtLength(Math.min(r.len, s + 3)), q = r.p.getPointAtLength(s);
    t.setAttribute('transform', 'translate(' + q.x.toFixed(2) + ' ' + q.y.toFixed(2) + ') rotate(' + (Math.atan2(b.y - a.y, b.x - a.x) * 57.29578).toFixed(1) + ')');
  }
  function pulse(svg, x, y, R, cls) {
    var c = mk('circle', { cx: x, cy: y, r: 3, 'class': 'pulse' + (cls ? ' ' + cls : '') }, fxOf(svg)); c.style.opacity = 0;
    return function (k) { var on = k > 0 && k < 1; c.style.opacity = on ? ((1 - k) * .85).toFixed(3) : 0; if (on) c.setAttribute('r', (3 + R * k).toFixed(2)); };
  }
  function lit(e) { return function (k) { e.classList.toggle('idle', !(k > 0)); }; }
  function cls(e, c) { return function (k) { e.classList.toggle(c, k > 0); }; }
  function fade(e) { return function (k) { e.style.opacity = k.toFixed(3); }; }
  function blink(e, c) { return function (k) { e.classList.toggle(c, k > 0 && k < 1); }; }   // on only while 0 < k < 1
  function ping(a) { return function (k) { a.style.setProperty('--pk', k > 0 && k < 1 ? k.toFixed(3) : '1'); }; }   // a pill's ring
  function all(fs) { return function (k) { fs.forEach(function (f) { f(k); }); }; }
  function flash(e) {   // the fly-over's "customs cleared": up, hold, then rise away
    return function (k) {
      var o = (k <= 0 || k >= 1) ? 0 : k < .15 ? k / .15 : k > .75 ? (1 - k) / .25 : 1;
      var dy = k < .15 ? 5 * (1 - k / .15) : k > .75 ? -7 * (k - .75) / .25 : 0;
      e.style.opacity = o.toFixed(3); e.style.transform = 'translate(0px, ' + dy.toFixed(2) + 'px)';
    };
  }
  /* A truck's run along route r, x ms into a run of D ms: the truck and its comet c; the "customs cleared" flash fl from
     `at` ms; a ring pl at its arrival */
  function crossing(x, D, r, t, c, fl, at, pl) {
    var k = x > 0 && x < D ? x / D : 0;
    ride(t, r, k); c(k);
    var f = x - at; fl(f > 0 && f < 950 ? f / 950 : 0);
    var p = x - D; pl(p > 0 && p < 900 ? 1 - Math.pow(1 - p / 900, 3) : 0);
  }
  /* The "customs cleared" badge fitted to its words, its right edge at `right` — measured again once the fonts have
     arrived, since the words are wider in the page's own font */
  function badge(g, right) {
    var t = g.querySelector('text'), b = g.querySelector('rect');
    function fit() { try { var w = t.getComputedTextLength(); b.setAttribute('width', (w + 18).toFixed(1)); b.setAttribute('x', (right - w - 18).toFixed(1)); t.setAttribute('x', (right - w - 9).toFixed(1)); } catch (e) {} }
    fit();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  }
  function hubify(svg) {
    each(svg.querySelectorAll('.hub[data-x]'), function (g) {
      if (g.childElementCount) return;
      var x = +g.getAttribute('data-x'), y = +g.getAttribute('data-y'), s = num(g, 's', 1);
      mk('circle', { cx: x, cy: y, r: 13 * s, 'class': 'h-glow' }, g); mk('circle', { cx: x, cy: y, r: 6.5 * s, 'class': 'h-ring' }, g); mk('circle', { cx: x, cy: y, r: 4 * s, 'class': 'h-dot' }, g);
    });
  }
  function okify(svg) {
    each(svg.querySelectorAll('.ok[data-x]'), function (g) {
      if (g.childElementCount) return;
      var x = +g.getAttribute('data-x'), y = +g.getAttribute('data-y'), s = num(g, 's', 1);
      mk('circle', { cx: x, cy: y, r: 7 * s }, g);
      mk('path', { d: 'M' + (x - 3.2 * s) + ',' + y + ' l' + (2.4 * s) + ',' + (2.4 * s) + ' l' + (4.4 * s) + ',' + (-4.6 * s), 'class': 'okt' }, g);
    });
  }
  /* City lights: specks scattered round each spot, never on the river (seeded, so they fall the same way each time) */
  function lights(g, seed, extra) {
    /* Production change: a group the build has already filled (data-baked, from tools/bake-lights.mjs) is left as it
       is. Placing ~650 specks clear of the river took ~0.6 s of main thread at load (BUILD-GUIDE §8). */
    if (!g || g.hasAttribute('data-baked')) return;
    var spots = (g.getAttribute('data-spots') || '').split(';').filter(Boolean).map(function (s) { return s.split(',').map(Number); }).concat(extra || []);
    var rnd = rng(seed || 7), water = g.ownerSVGElement.querySelector('.river');
    spots.forEach(function (s) {
      if (s[2] >= 20) mk('circle', { cx: s[0], cy: s[1], r: (s[2] * 1.15).toFixed(1), 'class': 'glow' }, g);   // a town's own soft glow
      for (var i = 0; i < s[3]; i++) {
        var a = rnd() * 6.2832, d = Math.pow(rnd(), 1.5) * s[2], x = s[0] + Math.cos(a) * d, y = s[1] + Math.sin(a) * d * .85;
        if (water) { try { if (water.isPointInFill(new DOMPoint(x, y))) continue; } catch (e) {} }
        mk('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: (.45 + rnd() * (d < s[2] * .4 ? 1.05 : .6)).toFixed(2), opacity: (.3 + rnd() * .65).toFixed(2) }, g);
      }
    });
  }
  /* A small network drawn from its markup: .rt paths (data-from, -to, -d, -dur, -e, -comet), .hub dots, .pass, .ok, .vein */
  function net(svg, at) {
    hubify(svg); okify(svg);
    var R = {}, first = {}, steps = [], hubs = {};
    each(svg.querySelectorAll('.hub[data-h]'), function (h) { hubs[h.getAttribute('data-h')] = h; });
    function touch(id, t) { if (id && (!(id in first) || t < first[id])) first[id] = t; }
    each(svg.querySelectorAll('.rt'), function (p, i) {
      var r = route(p), t = at + num(p, 'd', 0), d = num(p, 'dur', 1000), e = p.getAttribute('data-e') || 'io';
      r.t = t; r.d = d; r.e = e; R[p.getAttribute('data-r') || ('r' + i)] = r;
      steps.push(S(t, d, r.draw, e));
      touch(p.getAttribute('data-from'), t); touch(p.getAttribute('data-to'), t + d);
      if (p.getAttribute('data-comet')) steps.push(S(t + d * .5, +p.getAttribute('data-comet'), comet(r), 'lin'));
    });
    function when(key, x, y) { var r = R[key]; return r.t + r.d * INV[r.e](r.near(x, y)); }
    Object.keys(first).forEach(function (id) {
      var h = hubs[id]; if (!h) return;
      steps.push(S(first[id], 1, lit(h)));
      if (h.getAttribute('data-x') !== null) steps.push(S(first[id], 850, pulse(svg, +h.getAttribute('data-x'), +h.getAttribute('data-y'), num(h, 'pr', 16)), 'out'));
    });
    each(svg.querySelectorAll('.pass[data-r]'), function (e) {
      var x = +e.getAttribute('data-x'), y = +e.getAttribute('data-y'), t = when(e.getAttribute('data-r'), x, y);
      e._t = t; steps.push(S(t, 1, lit(e)), S(t, 850, pulse(svg, x, y, num(e, 'pr', 16)), 'out'));
    });
    each(svg.querySelectorAll('.ok[data-r]'), function (e) { steps.push(S(when(e.getAttribute('data-r'), +e.getAttribute('data-x'), +e.getAttribute('data-y')) + 60, 320, fade(e), 'out')); });
    each(svg.querySelectorAll('.vein'), function (v) { var f = v.getAttribute('data-from'); steps.push(S((f in first ? first[f] : at) + 80, 700, line(v), 'out')); });
    return { steps: steps, R: R, first: first };
  }

  /* The scenes more than one page draws. Each is called with its box ([data-scene="name"]) and returns its entrance's
     steps; it may set box._loop (run with the ms since box._loopAt) and box._scroll (run with how far the scroll has
     drawn it, 0 to 1). A page adds its own to SFI.scenes before the page has loaded. */
  var SCENES = {
    /* A network: data runs in from three systems, SFI's hub rings, and data runs out to three — every four and a half
       seconds after the entrance */
    systems: function (box) {
      var svg = box.querySelector('svg'), n = net(svg, 0), P = 4500, loops = [];
      [0, 1, 2].forEach(function (i) { loops.push(cycle(comet(n.R['r' + i]), P, 800, i * 220, null, 0)); });
      var hb = svg.querySelector('[data-h="sfi"]');
      loops.push(cycle(function () {}, P, 1150, 0, pulse(svg, num(hb, 'x', 260), num(hb, 'y', 170), 40), 900));
      [3, 4, 5].forEach(function (i, j) {
        var e = svg.querySelector('[data-h="e' + (j + 1) + '"]');
        loops.push(cycle(comet(n.R['r' + i]), P, 800, 1500 + j * 220, pulse(svg, +e.getAttribute('data-x'), +e.getAttribute('data-y'), 14), 800));
      });
      box._loopAt = 3200; box._loop = all(loops);
      return n.steps;
    },
    /* A notice: a route runs to the border and stops at a red barrier, the old way on faded beyond it; then a light keeps
       running to the barrier, which pulses red each time it is stopped */
    notice: function (box) {
      var svg = box.querySelector('svg'), n = net(svg, 100), r = n.R.go, end = r.t + r.d;
      n.steps.push(S(end - 60, 380, fade(svg.querySelector('.bar')), 'out'), S(end, 900, pulse(svg, 150, 50, 22, 'red'), 'out'), S(end + 250, 700, fade(svg.querySelector('.ghost')), 'out'));
      box._loopAt = end + 1400;
      box._loop = cycle(comet(r, { tail: 40 }), 4200, 1300, 0, pulse(svg, 150, 50, 20, 'red'), 900);
      return n.steps;
    },
    /* Stop cards on a rail, in order, ending in "cleared". Drawn from the page's own layout — across the top of the cards
       on wide screens (a rail along each row's tops when they wrap into rows, one row after the other), down their left
       on narrow ones — and drawn again when that changes. The rail draws in and each card lights as the tip passes;
       then a light runs it every seven seconds (a row's run longer for each further row), each card lighting as it
       passes, and the tick at the end rings. */
    duties: function (box) {
      var svg = box.querySelector('svg.rail'), lis = [].slice.call(box.querySelectorAll('.duties > li'));
      svg.innerHTML = '';
      var W = box.clientWidth, H = box.clientHeight, G = 17;
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('width', W); svg.setAttribute('height', H);
      var across = getComputedStyle(box).getPropertyValue('--rail').trim() !== 'down';
      var rows = [];
      lis.forEach(function (li) { var row = rows[rows.length - 1]; if (row && (!across || row.top === li.offsetTop)) row.lis.push(li); else rows.push({ top: li.offsetTop, lis: [li] }); });
      var D = 2400, at = 150, GAP = 300, n = rows.length, span = D + GAP, P = 7000 + (n - 1) * span, steps = [], loops = [];
      rows.forEach(function (row, k) {
        var rl = row.lis, y = k === 0 ? G : row.top - G, t0 = k * span, end = k === n - 1;
        var pts = rl.map(function (li) { var ic = li.querySelector('.ic'); return across ? [li.offsetLeft + ic.offsetLeft + ic.offsetWidth / 2, y] : [G, li.offsetTop + ic.offsetTop + ic.offsetHeight / 2]; });
        var last = rl[rl.length - 1];
        var A = across ? [5, y] : [G, 5], Z = across ? [W - 12, y] : [G, last.offsetTop + last.offsetHeight + 18];
        pts.forEach(function (q, i) { mk('path', { 'class': 'tie', d: across ? 'M' + q[0] + ',' + (y + 7) + ' V' + rl[i].offsetTop : 'M' + (G + 7) + ',' + q[1] + ' H' + rl[i].offsetLeft }, svg); });
        var p = mk('path', { 'class': 'rt', d: 'M' + A[0] + ',' + A[1] + ' L' + Z[0] + ',' + Z[1] }, svg);
        var ha = mk('g', { 'class': 'hub', 'data-x': A[0], 'data-y': A[1], 'data-s': .7 }, svg);
        var stops = pts.map(function (q) { return mk('g', { 'class': 'hub', 'data-x': q[0], 'data-y': q[1], 'data-s': .9 }, svg); });
        var ok = end ? mk('g', { 'class': 'ok', 'data-x': Z[0], 'data-y': Z[1], 'data-s': .95 }, svg) : mk('g', { 'class': 'hub', 'data-x': Z[0], 'data-y': Z[1], 'data-s': .7 }, svg);
        hubify(svg); okify(svg);
        var r = route(p), fr = pts.map(function (q) { return r.near(q[0], q[1]); });
        steps.push(S(t0, 1, lit(ha)), S(t0, 700, pulse(svg, A[0], A[1], 12), 'out'), S(at + t0, D, r.draw, 'lin'));
        if (end) steps.push(S(at + t0 + D - 40, 380, fade(ok), 'out'), S(at + t0 + D, 900, pulse(svg, Z[0], Z[1], 18, 'okp'), 'out'));
        else steps.push(S(at + t0 + D, 1, lit(ok)), S(at + t0 + D, 900, pulse(svg, Z[0], Z[1], 18), 'out'));
        loops.push(cycle(comet(r, { tail: 80 }), P, D, t0, pulse(svg, Z[0], Z[1], 16, end ? 'okp' : ''), 900));
        stops.forEach(function (h, i) {
          var t = at + t0 + D * fr[i];
          steps.push(S(t, 1, lit(h)), S(t, 850, pulse(svg, pts[i][0], pts[i][1], 18), 'out'), S(t, 1500, blink(rl[i], 'lit'), 'lin'));
          loops.push(cycle(blink(rl[i], 'lit'), P, 1500, t0 + D * fr[i]), cycle(function () {}, P, 1, t0 + D * fr[i], pulse(svg, pts[i][0], pts[i][1], 16), 850));
        });
      });
      box._loopAt = at + (n - 1) * span + D + 1800; box._loop = all(loops);
      return steps;
    },
    /* A route between a heading and its cards (the homepage's "Since 1953" route), drawn by the scroll and undrawn on
       the way back up; once whole, two lights run along it. It leaves the SFI mark, solid, at its start — or, with
       data-mark="none" on its box, a plain hub */
    band: function (box) {
      var svg = box.querySelector('svg'); svg.innerHTML = '';
      var W = box.clientWidth, H = box.clientHeight || 84, sx = W / 1200, sy = H / 90, plain = box.getAttribute('data-mark') === 'none';
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      function P(x, y) { return (x * sx).toFixed(1) + ',' + (y * sy).toFixed(1); }
      var ox = (plain ? 12 : 42) / sx;   // the route leaves the SFI mark's right-hand side, 42 px in (a plain hub, 12 px in)
      var d = 'M' + P(ox, 62) + ' C' + P(Math.max(170, ox + 80), 62) + ' ' + P(230, 18) + ' ' + P(400, 18) + ' S' + P(620, 72) + ' ' + P(790, 72) + ' S' + P(1020, 30) + ' ' + P(1192, 30);
      mk('path', { 'class': 'ghost', d: d }, svg);
      var p = mk('path', { 'class': 'rt', d: d }, svg);
      var ax = ox * sx, ay = 62 * sy, zx = 1192 * sx, zy = 30 * sy;
      var ha = mk('g', { 'class': plain ? 'hub' : 'hub at-mark', 'data-x': ax, 'data-y': ay, 'data-s': .9 }, svg), hz = mk('g', { 'class': 'hub', 'data-x': zx, 'data-y': zy, 'data-s': .9 }, svg);
      hubify(svg);
      /* the SFI mark (the sprite's mk-*) at the route's start, 40 px tall, centred 20 px in */
      if (!plain) {
        var m = mk('svg', { 'class': 'mk mk-solid', x: 4, y: (ay - 20).toFixed(1), width: 31.8, height: 40, viewBox: '4 0 86.2 108.4' }, mk('g', { 'class': 'mk-at' }, svg));
        m.innerHTML = '<use class="mk-o" href="#mk-a"/><use class="mk-o" href="#mk-b"/><use class="mk-o" href="#mk-c"/><use class="mk-o" href="#mk-d"/>' +
          '<g clip-path="url(#mk-clip)"><use class="mk-l" href="#mk-la"/><use class="mk-l" href="#mk-ld" style="--k:.12s"/><use class="mk-l" href="#mk-lb" style="--k:2s"/><use class="mk-l" href="#mk-lc" style="--k:2.12s"/></g>';
      }
      var r = route(p), T = 11000, rides = mk('g', { 'class': 'rides' }, svg), lha = lit(ha), lhz = lit(hz);
      var loops = all([0, T / 2].map(function (off) { return cycle(comet(r, { tail: 110, g: rides }), T, T - 1000, off, pulse(svg, zx, zy, 16), 850); }));
      box._scroll = function (k) {   // k: how much of the route the scroll has drawn, 0 to 1
        var was = box._k >= 1; box._k = k;
        r.draw(k); lha(k > 0 ? 1 : 0); lhz(k >= 1 ? 1 : 0);
        box.classList.toggle('started', k > 0);
        box.classList.toggle('done', k >= 1);
        if (k >= 1 && !was) box._doneT = box._t || 0;   // the lights start from the left each time it is made whole
      };
      box._scroll(still ? 1 : (box._k || 0));
      box._loopAt = 0;
      box._loop = function (u) { loops(!still && box._k >= 1 && u >= 0 ? Math.max(0, (box._t || 0) - (box._doneT || 0)) : -1); };
      return [];
    },
    /* The border crossing one way — the two shipping guides' heroes (HM78 176): /customs-broker/'s night map with every
       road running one way. Trucks come in to the near town on four roads (.rt in1–in4); one crosses the bridge (.rt x),
       "customs cleared" flashing as it reaches the check (.ok) at the bridge's far end; then four roads run out from the
       far town (out1–out4). Then a slow loop: a light runs each road, a ring at the near town as one arrives, and a truck
       crosses the bridge every four and a half seconds, always the same way. The near town is the hub at the bridge
       route's start; the badge's right edge is the markup's data-right on .clear (430 without it) */
    oneway: function (box) {
      var svg = box.querySelector('svg'); hubify(svg); okify(svg);
      var R = {}; each(svg.querySelectorAll('.rt'), function (p) { R[p.getAttribute('data-r')] = route(p); });
      function pick(ks) { return ks.map(function (k) { return R[k]; }); }
      var IN = pick(['in1', 'in2', 'in3', 'in4']), OUT = pick(['out1', 'out2', 'out3', 'out4']), X = R.x;
      var a = X.p.getPointAtLength(0), b = X.p.getPointAtLength(X.len), extra = [];
      IN.concat(OUT).forEach(function (r) { for (var s = 46; s < r.len - 30; s += 40) { var q = r.p.getPointAtLength(s); extra.push([q.x, q.y, 9, 4]); } });
      var lg = svg.querySelector('.lights'); lights(lg, 11, extra);
      var veins = [].map.call(svg.querySelectorAll('.vein'), line);
      function hubAt(pt) {
        var best = null, bd = Infinity;
        each(svg.querySelectorAll('.hub[data-x]'), function (h) { var d = Math.hypot(+h.getAttribute('data-x') - pt.x, +h.getAttribute('data-y') - pt.y); if (d < bd) { bd = d; best = h; } });
        return best;
      }
      var from = hubAt(a), to = hubAt(b), ok = svg.querySelector('.ok'), clr = svg.querySelector('.clear');
      badge(clr, num(clr, 'right', 430));
      var labels = [].map.call(svg.querySelectorAll('.lbl, .region'), fade);
      var t1 = truck(svg, 1.35), c1 = comet(X, { head: false, tail: 70 }), fl = flash(clr);
      var D = 1500, A = 1850, n1 = D * X.near(+ok.getAttribute('data-x'), +ok.getAttribute('data-y'));
      var steps = [
        S(0, 900, fade(lg), 'out'), S(0, 700, all(labels), 'out'),
        S(60, 1300, IN[0].draw), S(120, 1300, IN[1].draw), S(260, 1300, IN[2].draw), S(320, 1300, IN[3].draw),
        S(1360, 1, lit(from)), S(1360, 900, pulse(svg, a.x, a.y, 30), 'out'),
        S(1450, 900, all(veins), 'out'),
        S(1700, 1500, X.draw, 'out'),
        S(A, D, function (k) { ride(t1, X, k); c1(k); }, 'lin'),
        S(A + n1 - 90, 950, fl, 'lin'), S(A + n1 + 420, 400, fade(ok), 'out'),
        S(A + D, 1, lit(to)), S(A + D, 900, pulse(svg, b.x, b.y, 30), 'out'),
        S(A + D - 100, 1300, OUT[0].draw), S(A + D + 50, 1300, OUT[1].draw), S(A + D + 200, 1300, OUT[2].draw), S(A + D + 350, 1300, OUT[3].draw)
      ];
      /* The loop: each road's light at 110 units a second; the truck from two seconds in, every 4.5 s */
      var loops = [];
      [[5200, 0], [6100, 2100], [5600, 900], [5400, 3000]].forEach(function (c, i) { var r = IN[i]; loops.push(cycle(comet(r, { tail: 56 }), c[0], r.len / .11, c[1], pulse(svg, a.x, a.y, 18), 800)); });
      [[5800, 500], [6000, 1500], [6400, 2600], [5500, 3700]].forEach(function (c, i) { var r = OUT[i]; loops.push(cycle(comet(r, { tail: 56 }), c[0], r.len / .11, c[1], null, 0)); });
      var pb = pulse(svg, b.x, b.y, 26);
      loops.push(function (u) {   // before the loop the entrance's own truck is running: leave it be
        if (u < 0) return;
        var x = u - 2000; if (x >= 0) x %= 4500;
        crossing(x, D, X, t1, c1, fl, n1 - 90, pb);
      });
      box._loopAt = A + D + 1800;
      box._loop = all(loops);
      return steps;
    },
    /* Two ways to the same place — the two shipping guides' 03 (HM78 176), the globe page's Canadian Fulfilment map. The
       map is drawn in the markup (site.css .rmap); the motion is one light on each route (.rm-run[data-r]), running its
       legs in turn (.rm-leg, each with its own start and length in ms, data-at and data-dur), waiting at the far end and
       starting again every data-period ms (12 s). No light runs for reduced motion */
    transit: function (box) {
      var svg = box.querySelector('svg'), P = num(svg, 'period', 12000), runs = [];
      each(svg.querySelectorAll('.rm-run[data-r]'), function (g) {
        var dot = svg.querySelector('.rm-dot[data-r="' + g.getAttribute('data-r') + '"]');
        var legs = [].map.call(g.querySelectorAll('.rm-leg'), function (p) { return { p: p, len: p.getTotalLength(), at: num(p, 'at', 0), dur: num(p, 'dur', 1000) }; });
        if (!dot || !legs.length) return;
        dot.style.opacity = 0;
        runs.push(function (x) {
          if (x < 0) { dot.style.opacity = 0; return; }
          var L = legs[legs.length - 1], k = 1;
          for (var i = 0; i < legs.length; i++) if (x < legs[i].at + legs[i].dur) { L = legs[i]; k = clamp((x - L.at) / L.dur); break; }
          var q = L.p.getPointAtLength(L.len * k);
          dot.setAttribute('transform', 'translate(' + q.x.toFixed(2) + ' ' + q.y.toFixed(2) + ')'); dot.style.opacity = 1;
        });
      });
      box._loopAt = 0;
      box._loop = function (u) { runs.forEach(function (f) { f(u < 0 ? -1 : u % P); }); };
      return [];
    },
    /* The trust row (site.css's .trust): in view, it is switched on; the path, the sweep and the plates' lights are CSS,
       and loop there */
    trust: function (box) { return [S(0, 1, cls(box, 'on'))]; }
  };
  var RELAYOUT = { duties: 1, band: 1 };   // scenes drawn from the page's layout, drawn again when their box changes size

  var clocks = [];
  window.SFI = {
    fx: { mk: mk, fxOf: fxOf, comet: comet, cycle: cycle, S: S, EASE: EASE, INV: INV, clamp: clamp, num: num, each: each, rng: rng,
      route: route, line: line, truck: truck, ride: ride, pulse: pulse, lit: lit, cls: cls, fade: fade, blink: blink, ping: ping,
      all: all, flash: flash, crossing: crossing, badge: badge, hubify: hubify, okify: okify, lights: lights, net: net },
    scenes: SCENES,
    relayout: RELAYOUT,
    /* For checking without watching: SFI.seek(ms) draws the shared pictures at that moment and holds them; SFI.play() */
    seek: function (ms) { clocks.forEach(function (c) { c.seek(ms); }); },
    play: function () { clocks.forEach(function (c) { c.play(); }); }
  };

  /* 7. The scenes: one clock for the page. A scene starts when 30% of it is in view; its clock then runs while any of
     it is in view, and through the end of its entrance even if it is scrolled away. For checking without watching,
     SFI.scene.seek('name', ms) draws that moment of a scene (every scene, with no name) and holds them all still;
     SFI.scene.play() lets them run again. window.__v6 is the same, as the earlier checking notes call it. */
  function runScenes() {
    var boxes = [].slice.call(document.querySelectorAll('[data-scene]'));
    if (!boxes.length) return;
    still = root.classList.contains('reduce');
    function make(b) {
      try { b._steps = SCENES[b.getAttribute('data-scene')](b) || []; return true; }
      catch (e) { b._steps = []; b._loop = null; if (window.console) console.error('scene ' + b.getAttribute('data-scene'), e); return false; }
    }
    /* Production change: the pictures are built a few at a time, in page order (the hero's first), yielding to the
       browser between batches. The mock-up built them all in one task (BUILD-GUIDE §8, checkpoint (a), 30 Nov 2026).
       The rest of the start-up runs once every picture is built. */
    var built = 0;
    (function buildSome() {
      var t0 = performance.now();
      do {
        var b = boxes[built++];
        b._t = 0; b._on = false; b._vis = false; b._intro = true;
        make(b);
        if (!still) { b._steps.forEach(function (s) { s.f(0); }); if (b._loop) b._loop(-1); }
      } while (built < boxes.length && performance.now() - t0 < 30);
      if (built < boxes.length) setTimeout(buildSome, 0); else rest();
    })();
    function rest() {
    function redraw(b) {
      if (!make(b)) return;
      if (still) { b._steps.forEach(function (s) { s.f(1); }); return; }
      if (b._on) apply(b, b._t, true); else { b._steps.forEach(function (s) { s.f(0); }); if (b._loop) b._loop(-1); }
    }
    boxes.forEach(function (b) {
      if (!RELAYOUT[b.getAttribute('data-scene')]) return;
      var w = b.clientWidth, h = b.clientHeight;
      function check() { var W = b.clientWidth, H = b.clientHeight; if (W === w && H === h) return; w = W; h = H; redraw(b); }
      if ('ResizeObserver' in window) new ResizeObserver(check).observe(b); else window.addEventListener('resize', check);
    });
    var scrolled = boxes.filter(function (b) { return b._scroll; }), sTick = false;
    function scrollDraw() {
      sTick = false; var vh = window.innerHeight;
      scrolled.forEach(function (b) { var r = b.getBoundingClientRect(); b._scroll(still ? 1 : clamp((vh * .7 - (r.top + r.height / 2)) / (vh * .3))); });
    }
    if (scrolled.length) {
      window.addEventListener('scroll', function () { if (!sTick) { sTick = true; requestAnimationFrame(scrollDraw); } }, { passive: true });
      window.addEventListener('resize', scrollDraw);
      scrollDraw();
    }
    function apply(b, t, all) {   // draw scene b at t ms after its entrance began
      var live = false;
      for (var i = 0; i < b._steps.length; i++) {
        var s = b._steps[i]; if (s.done && !all) continue;
        var k = clamp((t - s.at) / s.dur);
        if (k > 0 || all) s.f(EASE[s.e](k));
        s.done = k >= 1; if (!s.done) live = true;
      }
      b._intro = live;
      if (b._loop) b._loop(t >= b._loopAt ? t - b._loopAt : -1);
    }
    var frozen = false;
    window.SFI.scene = window.__v6 = {
      seek: function (name, t) { frozen = true; boxes.forEach(function (b) { if (name && b.getAttribute('data-scene') !== name) return; b._on = true; b._t = t; apply(b, t, true); }); },
      play: function () { frozen = false; }
    };
    if (still) { boxes.forEach(function (b) { b._steps.forEach(function (s) { s.f(1); }); }); return; }
    if ('IntersectionObserver' in window) {
      var start = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting && !e.target._on) { e.target._on = true; e.target._t = 0; } });
      }, { threshold: .3, rootMargin: '0px 0px -6% 0px' });
      var seen = new IntersectionObserver(function (es) { es.forEach(function (e) { e.target._vis = e.isIntersecting; }); }, { threshold: 0 });
      boxes.forEach(function (b) { start.observe(b); seen.observe(b); });
    } else boxes.forEach(function (b) { b._on = b._vis = true; });
    var last = null;
    function tick(now) {
      var dt = last === null ? 0 : Math.min(64, now - last); last = now;
      if (!frozen) boxes.forEach(function (b) {
        if (!b._on || (!b._vis && !b._intro)) return;
        b._t += dt; apply(b, b._t, false);
      });
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
    } // rest()
  }

  /* 8. Two sections joined on the dot grid (a .section.grid.flush after a .section.grid): the second's dots are set on
     the first's rows, so no seam shows where they meet */
  function joinGrids() {
    var pairs = [];
    document.querySelectorAll('.section.grid.flush').forEach(function (b) { var a = b.previousElementSibling; if (a && a.matches('.section.grid')) pairs.push([a, b]); });
    if (!pairs.length) return;
    function rows() { pairs.forEach(function (p) { p[1].style.setProperty('--grid-y', (-(p[0].offsetHeight % 28)) + 'px'); }); }
    rows(); window.addEventListener('resize', rows); window.addEventListener('load', rows);
    if ('ResizeObserver' in window) pairs.forEach(function (p) { new ResizeObserver(rows).observe(p[0]); });
  }

  /* 9. The feel (Kaden, 3 Dec) — only for a mouse or touchpad (pointer events of type "mouse"; a touch never starts
     it, so a phone or a touch screen sees none of it), and none for reduced motion:
     a. every red call to action (.btn-action, and the header's Let's Talk) is magnetic: within PAD px of it, it leans
        toward the pointer (translate, a third of the way, at most 12 × 8 px) and springs back when the pointer leaves;
     b. a soft light follows the pointer (.spot, site.css), and steps back (.near) while the pointer is at a call to
        action, so the red is never washed out by it;
     c. the card under the pointer (.c3) tilts toward it — its face turns to the pointer, at most 8°, less on a big card
        so no edge rises more than LIFT px — and settles flat when the pointer leaves. An open FAQ answer, and a card
        still waiting for its reveal, stay flat. While it tilts, a card whose own transform transitions (a reveal's)
        has that one transition switched off, so the tilt follows the pointer; every other transition is kept.
     Each eases toward its target a frame at a time, and the loop stops once everything has arrived. */
  function feel() {
    /* Production change: off in CloudCannon's editor, where a card tilting under the mouse is hard to type in. */
    if (root.classList.contains('reduce') || window.inEditorMode) return;
    var PAD = 28, LIFT = 22, MAX = 8, PERSP = 1000, DEG = 180 / Math.PI;
    var px = 0, py = 0, inside = false, raf = 0, last = 0, dt = 1;
    function lim(v, m) { return v < -m ? -m : v > m ? m : v; }
    // k is the share of the way covered in one 60 Hz frame; dt (in such frames) keeps the pace the same at any refresh rate
    function ease(a, b, k) { var d = b - a; return Math.abs(d) < .04 ? b : a + d * (1 - Math.pow(1 - k, dt)); }

    var mags = [].map.call(document.querySelectorAll('.btn-action, .site-header .talk'), function (el) { return { el: el, x: 0, y: 0 }; });

    var spot = document.createElement('div'), sx = 0, sy = 0;
    spot.className = 'spot'; spot.setAttribute('aria-hidden', 'true');

    var tilts = [], active = null;
    function stateOf(el) { for (var i = 0; i < tilts.length; i++) if (tilts[i].el === el) return tilts[i]; return null; }
    function canTilt(el) {
      if (el.matches('details[open]')) return false;
      var rv = el.matches('[data-reveal]') ? el : el.parentElement && el.parentElement.matches('[data-reveal="stagger"]') ? el.parentElement : null;
      return !rv || rv.classList.contains('in');
    }
    function grab(el) {
      var t = stateOf(el);
      if (t) return;
      t = { el: el, rx: 0, ry: 0 };
      var tp = getComputedStyle(el).transitionProperty.split(/\s*,\s*/);
      if (tp.indexOf('transform') >= 0) el.style.transitionProperty = tp.map(function (p) { return p === 'transform' ? 'x-tilt' : p; }).join(', ');
      el.style.willChange = 'transform';
      tilts.push(t);
    }
    function maxAt(size) { return Math.min(MAX, Math.atan(LIFT / Math.max(1, size / 2)) * DEG); }

    function frame(now) {
      raf = 0;
      dt = last ? Math.min(6, (now - last) / 16.667) : 1; last = now;
      var busy = false;

      sx = ease(sx, px, .2); sy = ease(sy, py, .2);
      spot.style.transform = 'translate3d(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px,0)';
      if (sx !== px || sy !== py) busy = true;

      var near = false;
      mags.forEach(function (m) {
        var tx = 0, ty = 0;
        if (inside) {
          var r = m.el.getBoundingClientRect(), w = r.width, h = r.height;
          if (w) {
            var dx = px - (r.left + w / 2 - m.x), dy = py - (r.top + h / 2 - m.y);
            if (Math.abs(dx) < w / 2 + PAD && Math.abs(dy) < h / 2 + PAD) { tx = lim(dx * .3, 12); ty = lim(dy * .35, 8); near = true; }
          }
        }
        m.x = ease(m.x, tx, .18); m.y = ease(m.y, ty, .18);
        if (m.x !== tx || m.y !== ty) busy = true;
        m.el.style.translate = m.x || m.y ? m.x.toFixed(2) + 'px ' + m.y.toFixed(2) + 'px' : '';
      });
      spot.classList.toggle('near', near);   // the light steps back at a call to action, so its red stays red

      if (active && inside && canTilt(active)) grab(active);
      for (var i = tilts.length - 1; i >= 0; i--) {
        var t = tilts[i], el = t.el, trx = 0, tr_y = 0, on = el === active && inside && canTilt(el);
        if (on) {
          var b = el.getBoundingClientRect(), W = el.offsetWidth, H = el.offsetHeight;
          var nx = lim((px - (b.left + b.width / 2)) / (W / 2), 1), ny = lim((py - (b.top + b.height / 2)) / (H / 2), 1);
          trx = ny * maxAt(H); tr_y = -nx * maxAt(W);
        }
        t.rx = ease(t.rx, trx, .14); t.ry = ease(t.ry, tr_y, .14);
        if (!on && !t.rx && !t.ry) {
          el.style.transform = ''; el.style.transitionProperty = ''; el.style.willChange = '';
          tilts.splice(i, 1);
          continue;
        }
        if (t.rx !== trx || t.ry !== tr_y) busy = true;
        el.style.transform = 'perspective(' + PERSP + 'px) rotateX(' + t.rx.toFixed(2) + 'deg) rotateY(' + t.ry.toFixed(2) + 'deg)';
      }

      if (busy) wake(); else last = 0;
    }
    function wake() { if (!raf) raf = requestAnimationFrame(frame); }

    document.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') return;
      if (!spot.parentNode) { document.body.appendChild(spot); sx = e.clientX; sy = e.clientY; }
      if (!inside) { inside = true; spot.classList.add('on'); }
      px = e.clientX; py = e.clientY; wake();
    }, { passive: true });
    document.addEventListener('pointerover', function (e) {
      if (e.pointerType !== 'mouse') return;
      var c = e.target.closest ? e.target.closest('.c3') : null;
      if (c !== active) { active = c; wake(); }
    }, { passive: true });
    document.addEventListener('pointerout', function (e) {
      if (!e.relatedTarget) { inside = false; active = null; spot.classList.remove('on'); wake(); }
      else if (active && !active.contains(e.relatedTarget)) { active = null; wake(); }
    }, { passive: true });
    window.addEventListener('blur', function () { inside = false; active = null; spot.classList.remove('on'); wake(); });
    window.addEventListener('scroll', function () { if (inside) wake(); }, { passive: true });
  }


  document.addEventListener('DOMContentLoaded', function () {

    /* 3. Menu */
    var btn = document.querySelector('.menu-btn');
    var nav = document.getElementById('site-nav');
    if (btn && nav) {
      btn.addEventListener('click', function () {
        var open = nav.classList.toggle('open');
        btn.setAttribute('aria-expanded', String(open));
      });
    }

    /* 4. The header */
    var hd = document.getElementById('site-header');
    if (hd && document.body.getAttribute('data-header-solid') !== 'page') {
      var onScroll = function () { hd.classList.toggle('solid', window.scrollY > 24); };
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    }

    /* 5. The reasons panel's rail: the light reaches each tick at a time worked out from where the tick sits; the
       rail draws the first time the list is in view, and the light then runs down it every five seconds (CSS) */
    document.querySelectorAll('.ticks[data-rail]').forEach(function (ul) {
      var lis = [].slice.call(ul.children), T = 1800;
      function measure() {
        var box = ul.getBoundingClientRect(), c = lis.map(function (li) { var r = li.querySelector('svg').getBoundingClientRect(); return r.top + r.height / 2 - box.top; });
        var a = c[0], b = c[c.length - 1];
        ul.style.setProperty('--rail-a', a.toFixed(1) + 'px'); ul.style.setProperty('--rail-b', (box.height - b).toFixed(1) + 'px');
        lis.forEach(function (li, i) { li.style.setProperty('--t', Math.round(T * (c[i] - a) / Math.max(1, b - a)) + 'ms'); });
      }
      measure(); window.addEventListener('resize', measure);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
      ul.style.setProperty('--rail-t', T + 'ms');
      if (!('IntersectionObserver' in window)) { ul.classList.add('on'); return; }
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting) { measure(); ul.classList.add('on'); io.disconnect(); } });
      }, { threshold: .3, rootMargin: '0px 0px -6% 0px' });
      io.observe(ul);
    });

    /* 6. The closing band: a light with a comet's tail along the second arc every nine seconds and along the sixth
       every eleven, each at a steady speed (units a millisecond), from the band's first time in view */
    if (!reduce) document.querySelectorAll('.closing .arcs').forEach(function (svg) {
      var arcs = svg.querySelectorAll(':scope > path'), loops = [];
      [[1, 9000, .19, 600], [5, 11000, .17, 4600]].forEach(function (a) {   // [arc, every (ms), speed, first start (ms)]
        var p = arcs[a[0]]; if (!p) return;
        var len = p.getTotalLength();
        loops.push(cycle(comet({ p: p, len: len, cw: 1.7 }, { tail: 160 }), a[1], Math.min(a[1] - 600, len / a[2]), a[3]));
      });
      function draw(t) { loops.forEach(function (f) { f(t); }); }
      draw(-1);
      clocks.push(clock(svg, draw));
    });

    /* 7, 8, 9 */
    /* Production change: the pictures start in a task of their own, after the rest of the start-up (BUILD-GUIDE §8). */
    setTimeout(function () { runScenes(); joinGrids(); }, 0);
    feel();

    /* 2. Reveals */
    /* Production change: a "words" heading's words rise in turn, each in a box of its own; left alone in CloudCannon's editor */
    function wrapWords(el) {
      var i = 0;
      function rises(box) { box.classList.add('w'); box.style.setProperty('--i', i++); }
      Array.prototype.slice.call(el.childNodes).forEach(function (node) {
        if (node.nodeType === 1) { rises(node); return; }
        if (node.nodeType !== 3) return;
        var parts = document.createDocumentFragment();
        node.textContent.split(/(\s+)/).forEach(function (part) {
          if (!part) return;
          if (/^\s+$/.test(part)) { parts.appendChild(document.createTextNode(part)); return; }
          var span = document.createElement('span');
          span.textContent = part; rises(span); parts.appendChild(span);
        });
        el.replaceChild(parts, node);
      });
    }
    var items = Array.prototype.slice.call(document.querySelectorAll('[data-reveal]'));
    items.forEach(function (el) {
      if (el.getAttribute('data-reveal') === 'words' && !reduce && !window.inEditorMode) wrapWords(el);
      if (el.getAttribute('data-reveal') === 'stagger') {
        Array.prototype.forEach.call(el.children, function (c, i) { c.style.setProperty('--i', i); });
      }
      if (el.getAttribute('data-reveal') === 'draw' && !reduce) {
        el.querySelectorAll('.draw').forEach(function (p) {
          var len = Math.ceil(p.getTotalLength ? p.getTotalLength() : 1000);
          p.style.strokeDasharray = len + ' ' + len;
          p.style.strokeDashoffset = len;
        });
      }
    });
    function show(el) {
      el.classList.add('in');
      if (el.getAttribute('data-reveal') === 'draw') {
        el.querySelectorAll('.draw').forEach(function (p) { p.style.strokeDashoffset = '0'; });
      }
    }
    if (reduce || !('IntersectionObserver' in window)) { items.forEach(show); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        /* Production change: something so tall that 18% of it can never be on the screen shows as soon as it's reached, such as
           the questions under a long blog post, on a phone. */
        var tall = e.boundingClientRect.height * 0.18 > window.innerHeight * 0.9;
        if (e.isIntersecting && (tall || e.intersectionRatio >= 0.18)) { show(e.target); io.unobserve(e.target); }
      });
    }, { threshold: [0, 0.18], rootMargin: '0px 0px -6% 0px' });
    items.forEach(function (el) { io.observe(el); });
  });
})();
document.documentElement.classList.add('js');

/* The two offices' maps (partials/office-maps.html): each frame is given its address only once its box is within 300 px
   of the screen */
document.addEventListener('DOMContentLoaded', function () {
  'use strict';
  var frames = [].slice.call(document.querySelectorAll('.om-map iframe[data-src]'));
  function load(f) { if (!f.getAttribute('src')) f.setAttribute('src', f.getAttribute('data-src')); }
  if (!('IntersectionObserver' in window)) { frames.forEach(load); return; }
  var near = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { load(e.target); near.unobserve(e.target); } }); }, { rootMargin: '300px 0px' });
  frames.forEach(function (f) { near.observe(f); });
});
