// What keeps the main thread busy while a page starts, with the CPU slowed 4× (roughly a mid-range phone) — each long
// animation frame and the scripts in it, by function, with the forced style and layout inside each.
// Real timings on this machine, so compare runs with each other, not with PageSpeed.
//   node tools/profile-start.mjs http://127.0.0.1:5199/customs-broker/ [cpu slowdown, default 4]
import puppeteer from 'puppeteer-core';
import * as chromeLauncher from 'chrome-launcher';

const [url, slow = '4'] = process.argv.slice(2);
const browser = await puppeteer.launch({ executablePath: chromeLauncher.Launcher.getInstallations()[0], headless: true });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 412, height: 823, deviceScaleFactor: 1.75, isMobile: true, hasTouch: true });
  const cdp = await page.createCDPSession();
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(slow) });
  await page.evaluateOnNewDocument(() => {
    window.__loaf = []; window.__lt = [];
    new PerformanceObserver((l) => window.__loaf.push(...l.getEntries())).observe({ type: 'long-animation-frame', buffered: true });
    new PerformanceObserver((l) => window.__lt.push(...l.getEntries())).observe({ type: 'longtask', buffered: true });
  });
  await page.goto(url, { waitUntil: 'load' });
  await new Promise((r) => setTimeout(r, 6000));
  const r = await page.evaluate(() => ({
    fcp: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime || 0),
    dcl: Math.round(performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd),
    tbtAfterFcp: (() => { const f = performance.getEntriesByName('first-contentful-paint')[0]?.startTime || 0; return Math.round(window.__lt.filter((t) => t.startTime >= f).reduce((s, t) => s + Math.max(0, t.duration - 50), 0)); })(),
    longtasks: window.__lt.map((t) => [Math.round(t.startTime), Math.round(t.duration)]),
    frames: window.__loaf.filter((f) => f.duration > 50).map((f) => ({
      at: Math.round(f.startTime), ms: Math.round(f.duration), blocking: Math.round(f.blockingDuration),
      render: Math.round(f.renderStart ? f.startTime + f.duration - f.renderStart : 0),
      scripts: f.scripts.map((s) => ({ fn: s.sourceFunctionName || '(anon)', file: (s.sourceURL || '').split('/').pop(), via: s.invokerType + ' ' + (s.invoker || '').slice(0, 40), ms: Math.round(s.duration), layout: Math.round(s.forcedStyleAndLayoutDuration) })),
    })),
  }));
  console.log(`CPU ${slow}x · FCP ${r.fcp} ms · DOMContentLoaded done ${r.dcl} ms · long tasks after FCP, over 50 ms: ${r.tbtAfterFcp} ms`);
  console.log('long tasks', JSON.stringify(r.longtasks));
  for (const f of r.frames) {
    console.log(`frame at ${f.at} ms: ${f.ms} ms (blocking ${f.blocking}, render ${f.render})`);
    for (const s of f.scripts) console.log(`   ${s.ms} ms  ${s.fn} in ${s.file}  [${s.via}]  forced layout ${s.layout} ms`);
  }
} finally {
  await browser.close();
}
