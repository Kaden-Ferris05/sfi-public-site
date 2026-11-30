// Places each picture's city-light specks once, ahead of time, so the page doesn't at load (BUILD-GUIDE §8).
// The specks are seeded, so they fall the same way every time; placing them means testing each one against the
// river's shape, which is slow on a phone. This runs every picture's own code in a real browser, on a copy of its
// box with the light groups emptied, and saves what lands in each group to src/data/lights/<page>.json. A page
// writes that into its groups with data-baked, and the kit then leaves them alone.
//
//   npm run build && node tools/serve.mjs 5199        (in another terminal)
//   node tools/bake-lights.mjs http://127.0.0.1:5199 /customs-broker/
//
// Run it again whenever a page's pictures change. Then rebuild.
import puppeteer from 'puppeteer-core';
import * as chromeLauncher from 'chrome-launcher';
import { mkdir, writeFile } from 'node:fs/promises';

const [base = 'http://127.0.0.1:5199', ...paths] = process.argv.slice(2);
if (!paths.length) { console.error('name at least one page, e.g. /customs-broker/'); process.exit(2); }

const browser = await puppeteer.launch({ executablePath: chromeLauncher.Launcher.getInstallations()[0], headless: true });
await mkdir(new URL('../src/data/lights/', import.meta.url), { recursive: true });
try {
  for (const path of paths) {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(base + path, { waitUntil: 'load' });
    await page.waitForFunction(() => window.SFI && window.SFI.scene, { timeout: 20000 });
    const out = await page.evaluate(() => {
      const res = {};
      for (const box of document.querySelectorAll('[data-scene]')) {
        if (!box.querySelector('.lights')) continue;
        const name = box.getAttribute('data-scene');
        const copy = box.cloneNode(true);
        copy.querySelectorAll('.lights').forEach((g) => { g.removeAttribute('data-baked'); g.replaceChildren(); });
        copy.style.cssText = 'position:absolute;left:-99999px;top:0';
        document.body.appendChild(copy);
        window.SFI.scenes[name](copy);
        res[name] = [...copy.querySelectorAll('.lights')].map((g) => g.innerHTML);
        copy.remove();
      }
      return res;
    });
    const slug = path.replace(/^\/|\/$/g, '').replace(/\//g, '-') || 'home';
    await writeFile(new URL(`../src/data/lights/${slug}.json`, import.meta.url), JSON.stringify(out, null, 1) + '\n');
    for (const [k, v] of Object.entries(out)) console.log(`${path} ${k}: ${v.map((h) => (h.match(/<circle/g) || []).length + ' specks').join(', ')}`);
    await page.close();
  }
} finally {
  await browser.close();
}
