/* /customs-broker/'s own pictures, from the mock-up page's script, `sfi-prototype-public` at `25f864a`. Imported after the kit (site.js). */
/* This page's own pictures — the border crossing (hero) and the industries' destinations (06). The pictures it shares
   with other pages (the trust row, 02's rail, 03's route, 04's network, 07's barrier), the drawing kit and the clock
   that runs them all are site.js's (SFI.scenes, SFI.fx). */
(function () {
  'use strict';
  var FX = window.SFI.fx, S = FX.S, each = FX.each, comet = FX.comet, cycle = FX.cycle, route = FX.route, line = FX.line,
    truck = FX.truck, ride = FX.ride, pulse = FX.pulse, lit = FX.lit, cls = FX.cls, fade = FX.fade, ping = FX.ping,
    all = FX.all, flash = FX.flash, hubify = FX.hubify, okify = FX.okify, lights = FX.lights, net = FX.net;
  var SCENES = window.SFI.scenes;

  /* The hero: trucks in to Prescott and Ogdensburg; then across the bridge each way, "customs cleared" flashing as
     each reaches its check (.ok) at the bridge's far end — the U.S. end for the truck going south (data-for="po"), the
     Canadian end for the one going north ("op"), each with its own badge (.clear, its right edge the markup's
     data-right); then out from both — about five seconds. v3: then a slow loop — a light runs each road in to the two
     towns and out again, a ring at the town as one arrives; and every nine seconds a truck crosses the bridge, one way
     then the other, "customs cleared" as it reaches the far end. */
  SCENES.hero = function (box) {
    var svg = box.querySelector('svg'); hubify(svg); okify(svg);
    var R = {}; each(svg.querySelectorAll('.rt'), function (p) { R[p.getAttribute('data-r')] = route(p); });
    var extra = [];
    ['ca1', 'ca2', 'us1', 'us2', 'ca3', 'ca4', 'us3', 'us4'].forEach(function (k) { var r = R[k]; for (var s = 46; s < r.len - 30; s += 40) { var q = r.p.getPointAtLength(s); extra.push([q.x, q.y, 9, 4]); } });
    var lg = svg.querySelector('.lights'); lights(lg, 11, extra);
    var veins = [].map.call(svg.querySelectorAll('.vein'), line);
    var pre = svg.querySelector('[data-h="pre"]'), ogd = svg.querySelector('[data-h="ogd"]');
    var ok1 = svg.querySelector('.ok[data-for="po"]'), ok2 = svg.querySelector('.ok[data-for="op"]');
    var badge = svg.querySelector('.clear[data-for="po"]'), badge2 = svg.querySelector('.clear[data-for="op"]');
    FX.badge(badge, FX.num(badge, 'right', 430)); FX.badge(badge2, FX.num(badge2, 'right', 430));
    var labels = [].map.call(svg.querySelectorAll('.lbl, .region'), fade);
    var t1 = truck(svg, 1.35), t2 = truck(svg, 1.35), c1 = comet(R.po, { head: false, tail: 70 }), c2 = comet(R.op, { head: false, tail: 70 });
    var D = 1500, A = 1850, B = 2350;
    function at(r, ok) { return D * r.near(+ok.getAttribute('data-x'), +ok.getAttribute('data-y')); }
    var n1 = at(R.po, ok1), n2 = at(R.op, ok2);
    var fl1 = flash(badge), fl2 = flash(badge2);
    var steps = [
      S(0, 900, fade(lg), 'out'), S(0, 700, all(labels), 'out'),
      S(60, 1300, R.us1.draw), S(120, 1300, R.ca1.draw), S(260, 1300, R.ca2.draw), S(320, 1300, R.us2.draw),
      S(1360, 1, lit(pre)), S(1360, 900, pulse(svg, 318, 232, 30), 'out'),
      S(1620, 1, lit(ogd)), S(1620, 900, pulse(svg, 300, 372, 30), 'out'),
      S(1450, 900, all(veins), 'out'),
      S(1700, 1500, R.po.draw, 'out'), S(1750, 1500, R.op.draw, 'out'),
      S(A, D, function (k) { ride(t1, R.po, k); c1(k); }, 'lin'),
      S(B, D, function (k) { ride(t2, R.op, k); c2(k); }, 'lin'),
      S(A + n1 - 90, 950, fl1, 'lin'), S(B + n2 - 90, 950, fl2, 'lin'),
      S(A + n1 + 420, 400, fade(ok1), 'out'), S(B + n2 + 420, 400, fade(ok2), 'out'),
      S(A + D, 900, pulse(svg, 300, 372, 30), 'out'), S(B + D, 900, pulse(svg, 318, 232, 30), 'out'),
      S(A + D - 100, 1300, R.us3.draw), S(A + D + 50, 1300, R.us4.draw),
      S(B + D - 100, 1300, R.ca3.draw), S(B + D + 50, 1300, R.ca4.draw)
    ];
    /* The loop */
    var loops = [], town = { ca1: [318, 232], ca2: [318, 232], us1: [300, 372], us2: [300, 372] };
    [['ca1', 5200, 0], ['us2', 5600, 900], ['ca2', 6100, 2100], ['us1', 5400, 3000],
     ['ca3', 5800, 500], ['us4', 6000, 1500], ['ca4', 6400, 2600], ['us3', 5500, 3700]].forEach(function (a) {
      var r = R[a[0]], h = town[a[0]];
      loops.push(cycle(comet(r, { tail: 56 }), a[1], r.len / .11, a[2], h ? pulse(svg, h[0], h[1], 18) : null, 800));   // 110 units a second
    });
    var pa = pulse(svg, 300, 372, 26), pb = pulse(svg, 318, 232, 26);
    loops.push(function (u) {
      if (u < 0) return;   // before the loop starts the entrance owns the trucks and their flashes
      var x = u - 2000; if (x >= 0) x %= 9000;
      FX.crossing(x, D, R.po, t1, c1, fl1, n1 - 90, pa);
      FX.crossing(x - 4500, D, R.op, t2, c2, fl2, n2 - 90, pb);
    });
    box._loopAt = B + D + 1400;
    box._loop = all(loops);
    return steps;
  };
  /* 06 — v4: v2's destinations, smaller. The eight routes draw in the sentence's order and each pill's dot lights and
     pings as its route arrives; then one light visits the eight in turn, every seven seconds, each pill pinging as it
     arrives. */
  SCENES.industries = function (box) {
    var svg = box.querySelector('svg'); lights(svg.querySelector('.lights'), 5);
    var n = net(svg, 100), chips = [].slice.call(document.querySelectorAll('#industries .chips a'));
    var steps = n.steps.concat([S(0, 800, fade(svg.querySelector('.lights')), 'out')]), loops = [], P = 7000, end = 0;
    chips.forEach(function (a, i) {
      var r = n.R['r' + i], h = svg.querySelector('[data-h="d' + i + '"]'), x = +h.getAttribute('data-x'), y = +h.getAttribute('data-y'), t = r.t + r.d;
      end = Math.max(end, t);
      steps.push(S(t, 1, cls(a, 'lit')), S(t, 900, ping(a), 'out'));
      loops.push(cycle(comet(r, { tail: 40 }), P, 650, i * 700, all([pulse(svg, x, y, 12), ping(a)]), 900));
    });
    box._loopAt = end + 1400; box._loop = all(loops);
    return steps;
  };
})();
