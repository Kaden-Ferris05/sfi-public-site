// Lighthouse in its mobile setting (a mid-range phone on slowed 4G, simulated), N runs per page, the median reported
// (BUILD-GUIDE §3). Run against tools/serve.mjs, which serves dist/ compressed, as Cloudflare would.
//   node tools/lighthouse.mjs [base] [runs] [path …]
//   node tools/lighthouse.mjs http://127.0.0.1:5191 3 /customs-broker/
// Writes each run's full report to reports/ (git-ignored).
import lighthouse from 'lighthouse';
import * as chromeLauncher from 'chrome-launcher';
import { mkdir, writeFile } from 'node:fs/promises';

const [base = 'http://127.0.0.1:5191', runsArg = '3', ...paths] = process.argv.slice(2);
const RUNS = Number(runsArg);
const PAGES = paths.length ? paths : ['/customs-broker/'];
const CATS = ['performance', 'accessibility', 'best-practices', 'seo'];
const METRICS = { FCP: 'first-contentful-paint', LCP: 'largest-contentful-paint', TBT: 'total-blocking-time', CLS: 'cumulative-layout-shift', SI: 'speed-index' };
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

await mkdir(new URL('../reports/', import.meta.url), { recursive: true });
const chrome = await chromeLauncher.launch({ chromeFlags: ['--headless=new', '--no-first-run'] });
let failed = false;
try {
  for (const p of PAGES) {
    const runs = [];
    for (let i = 0; i < RUNS; i++) {
      const { lhr } = await lighthouse(base + p, { port: chrome.port, output: 'json', onlyCategories: CATS, logLevel: 'error' });
      await writeFile(new URL(`../reports/${p.replace(/\W+/g, '_')}run${i + 1}.json`, import.meta.url), JSON.stringify(lhr));
      runs.push(lhr);
    }
    const score = (c) => median(runs.map((r) => Math.round((r.categories[c].score ?? 0) * 100)));
    const metric = (id) => median(runs.map((r) => r.audits[id].numericValue));
    const row = Object.fromEntries(CATS.map((c) => [c, score(c)]));
    const m = Object.fromEntries(Object.entries(METRICS).map(([k, id]) => [k, metric(id)]));
    const lcpOk = m.LCP < 2500, clsOk = m.CLS < 0.1, tbtOk = m.TBT < 200, allOk = CATS.every((c) => row[c] >= 90);
    if (!(lcpOk && clsOk && tbtOk && allOk)) failed = true;
    console.log(`${p}  median of ${RUNS}`);
    console.log(`  scores  ${CATS.map((c) => `${c} ${row[c]}`).join(' · ')}  ${allOk ? 'PASS' : 'FAIL'} (90+ in all four)`);
    console.log(`  metrics FCP ${(m.FCP / 1000).toFixed(2)} s · LCP ${(m.LCP / 1000).toFixed(2)} s ${lcpOk ? '✓' : '✗'} · TBT ${Math.round(m.TBT)} ms ${tbtOk ? '✓' : '✗'} · CLS ${m.CLS.toFixed(3)} ${clsOk ? '✓' : '✗'} · SI ${(m.SI / 1000).toFixed(2)} s`);
    const last = runs[runs.length - 1];
    const el = last.audits['largest-contentful-paint-element']?.details?.items?.[0]?.items?.[0]?.node?.snippet;
    if (el) console.log(`  LCP element ${el.slice(0, 140)}`);
    const weak = Object.values(last.audits).filter((a) => a.score !== null && a.score < 0.9 && ['binary', 'numeric', 'metricSavings'].includes(a.scoreDisplayMode));
    if (weak.length) console.log(`  flagged ${weak.map((a) => a.title + (a.displayValue ? ` (${a.displayValue})` : '')).join(' · ')}`);
  }
} finally {
  await chrome.kill();
}
process.exitCode = failed ? 1 : 0;
