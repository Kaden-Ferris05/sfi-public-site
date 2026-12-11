/* The homepage's own behaviour, from the mock-up page's script, `sfi-prototype-public` at `25f864a`. Imported after the kit (site.js).
   1. The large headings' words rise in turn.
   2. The "70" counts up once.
   3. Lights that run along the drawn routes stop while their picture is out of view.
   4. The moving fly-over, on computers: it takes the still picture's place once it is ready.
   5. The rise: the first section comes up over the fly-over, which zooms and hazes over as its words fade, and the travel
      paths draw themselves down out of it. One function of the scroll position, so scrolling up replays it backwards.
   Production changes: nothing runs until the page has loaded, or is scrolled; the travel paths are measured once, when the
   page's width changes, and not while it scrolls (BUILD-GUIDE §8); words and numbers are left alone in CloudCannon's editor. */
var root = document.documentElement;
var reduce = root.classList.contains('reduce');
var all = function (selector, el) { return Array.prototype.slice.call((el || document).querySelectorAll(selector)); };

function words() {
  all('[data-reveal="words"]').forEach(function (el) {
    var i = 0;
    Array.prototype.slice.call(el.childNodes).forEach(function (node) {
      if (node.nodeType === 1) { node.classList.add('w'); node.style.setProperty('--i', i++); return; }
      if (node.nodeType !== 3) return;
      var parts = document.createDocumentFragment();
      node.textContent.split(/(\s+)/).forEach(function (part) {
        if (!part) return;
        if (/^\s+$/.test(part)) { parts.appendChild(document.createTextNode(part)); return; }
        var span = document.createElement('span');
        span.className = 'w'; span.textContent = part; span.style.setProperty('--i', i++); parts.appendChild(span);
      });
      el.replaceChild(parts, node);
    });
  });
}

function countUp() {
  var el = document.querySelector('.ring .count'), to = el && parseInt(el.textContent, 10);
  if (!to || !('IntersectionObserver' in window)) return;
  var seen = new IntersectionObserver(function (entries) {
    if (!entries.some(function (e) { return e.isIntersecting; })) return;
    seen.disconnect();
    var start = performance.now();
    (function step(now) {
      var u = Math.min(1, Math.max(0, (now - start) / 1600));
      el.textContent = Math.round(to * (1 - Math.pow(1 - u, 3)));
      if (u < 1) requestAnimationFrame(step);
    })(start);
  }, { threshold: .4 });
  seen.observe(el);
}

function restLights() {
  if (reduce || !('IntersectionObserver' in window)) return;
  var seen = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) { e.target[e.isIntersecting ? 'unpauseAnimations' : 'pauseAnimations'](); });
  });
  all('main animateMotion').map(function (a) { return a.ownerSVGElement; })
    .filter(function (svg, i, list) { return list.indexOf(svg) === i; })
    .forEach(function (svg) { svg.pauseAnimations(); seen.observe(svg); });
}

// The moving fly-over (src/scenes/fly-over/). Phones, people who have asked for less motion or less data, and CloudCannon's
// editor keep the still, and so does a computer that cannot draw it.
var moving = null, covered = false, paused = false;
function stillOrMoving() { if (moving) moving.hold(covered || paused); }
function flyOver() {
  var fly = document.querySelector('.fly'), canvas = document.createElement('canvas');
  var computer = window.matchMedia('(min-width: 1100px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
  if (!computer.matches || reduce || window.inEditorMode || (navigator.connection && navigator.connection.saveData)) return;
  // it needs a graphics card: drawn by the processor alone, it would slow the whole computer down
  var context = canvas.getContext('webgl2', { alpha: true, antialias: true, failIfMajorPerformanceCaveat: true });
  var card = context && context.getExtension('WEBGL_debug_renderer_info');
  if (!context || (card && /swiftshader|llvmpipe|software|basic render/i.test(context.getParameter(card.UNMASKED_RENDERER_WEBGL)))) return;
  fly.prepend(canvas);
  import('../fly-over/scene.js').then(function (scene) { return scene.flyOver(fly, canvas, context); })
    .then(function (controls) {
      moving = fly.flyOver = controls;
      stillOrMoving();
      // a window made too narrow, then or while it was loading
      var fits = function () { if (!computer.matches) moving.stop(); };
      computer.addEventListener('change', fits);
      fits();
    })
    .catch(function () { canvas.remove(); });
}
function pauseButton() {
  var button = document.querySelector('.fly-pause');
  button.addEventListener('click', function () {
    paused = !paused;
    button.classList.toggle('paused', paused);
    button.setAttribute('aria-label', (paused ? 'Play' : 'Pause') + ' the moving map');
    stillOrMoving();
  });
}

function rise() {
  var header = document.getElementById('site-header'), hero = document.getElementById('hero'), sec = document.getElementById('since');
  var route = sec.querySelector('.route-line'), svg = sec.querySelector('.descent'), gauge = svg.querySelector('.gauge');
  var fly = hero.querySelector('.fly'), veil = hero.querySelector('.veil');
  var moves = [hero.querySelector('.hero-copy'), hero.querySelector('.news'), hero.querySelector('.fly-pause')];
  var fades = [hero.querySelector('.credit'), hero.querySelector('.cue')];
  var services = document.getElementById('services'), banner = document.querySelector('.news-banner');
  var tips = all('.tip', svg);
  // main, then the two smaller ones; each with its own tip
  var lines = [[2, 2], [0, 0], [1, 1]].map(function (n) {
    var g = svg.querySelectorAll('.line')[n[0]];
    return { paths: all('path', g), core: g.querySelector('.core'), tip: tips[n[1]], minor: g.classList.contains('minor') };
  });
  var G = null, ticking = false, STEP = 4;
  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function ease(t) { return t * t * (3 - 2 * t); }

  function layout() {
    var vh = window.innerHeight, sr = sec.getBoundingClientRect(), rr = route.getBoundingClientRect(), y = window.scrollY;
    var W = sr.width, H = sr.height, tideH = parseFloat(getComputedStyle(sec).paddingTop) || vh * .64;
    var HH = header.offsetHeight, gridY = sr.top - services.getBoundingClientRect().top;
    if (!rr.width) return;
    var small = W <= 900;
    // Services' dot grid carries on from this section's: its dots sit on this one's rows, 28 px apart
    services.style.setProperty('--grid-y', (((gridY % 28) + 28) % 28).toFixed(2) + 'px');
    svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    ['tr-core', 'tr-glow'].forEach(function (id) { document.getElementById(id).setAttribute('y2', tideH.toFixed(0)); });
    // the line under the heading, in the section's own pixels: its viewBox is 1200 x 90, stretched sideways only
    var rx = rr.left - sr.left, ry = rr.top - sr.top, k = rr.width / 1200;
    function P(x, y) { return (rx + x * k).toFixed(1) + ' ' + (ry + y).toFixed(1); }
    var jx = rx + 1200 * k, jy = ry + 30, Wr = 1200 * k;
    // that line, run backwards: from its right end, where the paths arrive, to its left
    var back = ' C ' + P(1020, 30) + ', ' + P(960, 72) + ', ' + P(790, 72) +
               ' C ' + P(620, 72) + ', ' + P(570, 18) + ', ' + P(400, 18) +
               ' C ' + P(230, 18) + ', ' + P(170, 62) + ', ' + P(0, 62);
    var room = W - jx - 14, hook = Math.max(26, Math.min(150, room * 2));
    function down(sx, sy, swing, bend) {
      return 'M ' + sx.toFixed(1) + ' ' + sy.toFixed(1) +
             ' C ' + (sx + swing).toFixed(1) + ' ' + (sy + (jy - sy) * .42).toFixed(1) + ', ' +
             (jx + hook * bend).toFixed(1) + ' ' + jy.toFixed(1) + ', ' + jx.toFixed(1) + ' ' + jy.toFixed(1);
    }
    var a = tideH * .78;
    var d0 = down(jx - Math.min(.26 * Wr, 320), a, Math.min(.1 * Wr, 120), 1);                                    // from up and left: becomes the route
    var d1 = down(jx - Math.min(.4 * Wr, 480), a + tideH * .05, Math.min(.24 * Wr, 290), .85);                    // from further left, a wide sweep
    var d2 = down(Math.min(W - 16, jx + Math.min(.14 * Wr, 170)), a - tideH * .03, -Math.min(.12 * Wr, 150), .6); // from the right
    var ds = [d0 + back, d1, d2];
    gauge.setAttribute('d', d0);
    var lenDown = gauge.getTotalLength();
    lines.forEach(function (L, i) {
      L.off = small && L.minor;
      if (L.off) return;
      L.paths.forEach(function (p) { p.setAttribute('d', ds[i]); });
      L.len = L.core.getTotalLength(); L.down = i === 0 ? lenDown : L.len;
      L.paths.forEach(function (p) { p.style.strokeDasharray = L.len.toFixed(1) + ' ' + (L.len + 2).toFixed(1); });
      // where it is, every few pixels along it. Its way down only ever goes down, so a height there gives one length
      L.pts = [];
      for (var s = 0; s <= L.len; s += STEP) { var q = L.core.getPointAtLength(s); L.pts.push([q.x, q.y]); }
      L.n = Math.min(L.pts.length - 1, Math.floor(L.down / STEP));
    });
    var top = sr.top + y, line = vh * .7;
    G = {
      vh: vh, top: top, lenDown: lenDown, tideH: tideH,
      line: line,                             // every tip is drawn 70% of the way down the screen, so it is always seen
      routeAt: top + jy - line,               // the paths reach the route's end there...
      routeEnd: top + jy - line + vh * .3,    // ...then the route itself draws over the next 30% of a screen
      coverAt: top + tideH * .74,             // the tide is solid at the top of the screen
      solidAt: top + tideH * .62 - HH,        // the tide reaches the header
      solidAtLight: (top + tideH * .74) * .4  // ...or, in the light theme, the pale haze has closed so far that white words on it would be lost
    };
    frame();
  }

  // How far along a path its tip is when the tip is at the section's height Y
  function lengthAt(L, Y) {
    var pts = L.pts, lo = 0, hi = L.n;
    if (Y <= pts[0][1]) return 0;
    if (Y >= pts[hi][1]) return L.down;
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (pts[m][1] < Y) lo = m; else hi = m; }
    return Math.min(L.down, (lo + (Y - pts[lo][1]) / ((pts[hi][1] - pts[lo][1]) || 1)) * STEP);
  }
  function pointAt(L, s) {
    var i = Math.min(L.pts.length - 2, Math.floor(s / STEP)), u = Math.min(1, s / STEP - i), p = L.pts[i], q = L.pts[i + 1];
    return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
  }

  function draw(y) {
    var Y = y + G.line - G.top;
    lines.forEach(function (L, i) {
      if (L.off) return;
      var drawn = reduce ? L.len : lengthAt(L, Y);
      if (!reduce && i === 0 && y > G.routeAt) drawn = G.lenDown + clamp((y - G.routeAt) / (G.routeEnd - G.routeAt)) * (L.len - G.lenDown);
      if (i === 0) svg.classList.toggle('done', drawn >= L.len - .5);
      if (drawn === L.drawn) return;
      L.drawn = drawn;
      L.paths.forEach(function (p) { p.style.strokeDashoffset = (L.len - drawn).toFixed(1); });
      if (reduce || drawn <= 0 || drawn >= L.len - .5) { L.tip.style.opacity = 0; return; }
      var pt = pointAt(L, drawn);
      L.tip.setAttribute('transform', 'translate(' + pt[0].toFixed(1) + ' ' + pt[1].toFixed(1) + ')');
      // it fades in with its path, and out as it reaches its end
      L.tip.style.opacity = Math.min(clamp((pt[1] - G.tideH * .78) / (G.tideH * .12)), clamp((L.len - drawn) / 40)).toFixed(2);
    });
  }

  function frame() {
    ticking = false;
    if (!G) { layout(); return; }
    var y = window.scrollY, e = ease(clamp(y / G.coverAt)), c = clamp(y / (G.vh * .42));
    if (!reduce) {
      fly.style.transform = y > 0 ? 'scale(' + (1 + .2 * e).toFixed(4) + ')' : '';
      veil.style.opacity = Math.min(1, e * 1.2).toFixed(3);
      moves.forEach(function (el) {
        el.style.opacity = y > 0 ? (1 - ease(c)).toFixed(3) : '';
        el.style.transform = y > 0 ? 'translateY(-' + (c * c * 120).toFixed(1) + 'px)' : '';
      });
      hero.classList.toggle('gone', c >= 1);
    }
    var f = (1 - clamp(y / (G.vh * .12))).toFixed(3);
    fades.forEach(function (el) { el.style.opacity = y > 0 ? f : ''; });
    var solid = y > (root.getAttribute('data-theme') === 'light' ? G.solidAtLight : G.solidAt);
    header.classList.toggle('solid', solid); banner.classList.toggle('solid', solid);
    covered = y > G.coverAt;
    stillOrMoving();
    draw(y);
  }

  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(frame); } }, { passive: true });
  // a keyboard reader who comes back up to the hero's links once they have faded out is taken back to them
  hero.addEventListener('focusin', function () { if (hero.classList.contains('gone')) window.scrollTo(0, 0); });
  var wait;
  function again() { clearTimeout(wait); wait = setTimeout(layout, 120); }
  function begin() {
    window.addEventListener('resize', again);
    if ('ResizeObserver' in window) new ResizeObserver(again).observe(sec); else layout();
  }
  if (window.scrollY > 0) layout();
  if (document.readyState === 'complete') setTimeout(begin, 200); else window.addEventListener('load', function () { setTimeout(begin, 200); });
}

document.addEventListener('DOMContentLoaded', function () {
  if (!window.inEditorMode && !reduce) { words(); countUp(); }
  restLights();
  pauseButton();
  rise();
});
window.addEventListener('load', function () {
  (window.requestIdleCallback || function (f) { setTimeout(f, 1000); })(flyOver, { timeout: 4000 });
});
