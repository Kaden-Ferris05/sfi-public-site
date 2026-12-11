// fly-over.mjs — makes our own copies of everything the homepage's moving fly-over draws: the land's pictures (NASA), its
// heights (Amazon's Terrain Tiles) and the lights at night (NASA), each made as small as it can be. They go in
// public/fly-over/<version>/, and src/scenes/fly-over/scene.js reads them.
//
//   node tools/fly-over.mjs <the mock-up's flyover folder> <a folder to keep the originals in> [--pretend]
//
// It takes about 3,600 pictures (some 200 MB) from NASA and Amazon the first time, and nothing after that: the originals stay in
// the second folder, which can be deleted once the result looks right. --pretend downloads nothing and draws plain squares
// instead, to try the code out.
//
// Run it again only if the flight's path, its roads or its cities change. Then change VERSION here, FILES in scene.js and the
// rule in public/_headers: browsers keep these files for a year.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import * as chromeLauncher from 'chrome-launcher';
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';

const VERSION = 1, DAY = { quality: 50, chromaSubsampling: '4:2:0', effort: 6 }, DARK = { ...DAY, quality: 35 }, NIGHT = { quality: 45, effort: 6 };
const [mockUp, originals] = process.argv.slice(2), PRETEND = process.argv.includes('--pretend');
if (!mockUp || !originals) { console.error('name the mock-up\'s flyover folder, and a folder for the originals'); process.exit(2); }
const OUT = fileURLToPath(new URL(`../public/fly-over/${VERSION}/`, import.meta.url));

// Every window the lap is planned for. A window of another shape uses these same tiles, so at worst its far ground is softer.
const WINDOWS = [[1100, 700, 1], [1100, 900, 1], [1280, 720, 1], [1366, 768, 1], [1440, 900, 1], [1440, 900, 2], [1512, 860, 2], [1536, 730, 1.25],
  [1600, 900, 1], [1728, 1000, 2], [1920, 950, 1], [1920, 1080, 1], [1920, 1200, 1], [2560, 1080, 1], [2560, 1300, 1], [3440, 1300, 1], [3840, 2000, 1]];

// ---------- The originals ----------
const NASA = 'https://gibs.earthdata.nasa.gov/';
const WMS = `${NASA}wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&STYLES=&CRS=EPSG:4326&FORMAT=image/jpeg`;
const wms = (layer, box, w, h) => `${WMS}&LAYERS=${layer}&BBOX=${box}&WIDTH=${w}&HEIGHT=${h}`;
const landUrl = (L, r, c) => `${NASA}wmts/epsg4326/best/Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual/default/default/31.25m/${L}/${r}/${c}.jpeg`;
const heightUrl = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
const taken = { files: 0, bytes: 0 }, plain = {}, MOST = 230e6;
mkdirSync(originals, { recursive: true });

async function original(url) {                     // a Buffer, or null where there is no such picture
  if (PRETEND) return url.includes('terrarium') ? plain.heights : url.includes('WIDTH=128') ? plain.city : plain.land;
  const file = path.join(originals, createHash('sha1').update(url).digest('hex').slice(0, 20));
  if (existsSync(file)) { const kept = readFileSync(file); return kept.length ? kept : null; }
  for (let left = 4; ; left--) try {
    const r = await fetch(url);
    if (r.status === 404) { writeFileSync(file, ''); return null; }
    if (!r.ok || !/^image/.test(r.headers.get('content-type'))) throw new Error(`${r.status} ${url}`);
    const got = Buffer.from(await r.arrayBuffer());
    writeFileSync(file, got); taken.files++; taken.bytes += got.length;
    if (taken.bytes > MOST) { console.error('that is more than was expected, so it has stopped'); process.exit(1); }
    return got;
  } catch (e) { if (!left) throw e; await new Promise((wait) => setTimeout(wait, 1500 * (5 - left))); }
}
async function each(list, at, job) {               // `at` of them at a time
  let next = 0;
  await Promise.all(Array.from({ length: at }, async () => { while (next < list.length) await job(list[next++]); }));
}
if (PRETEND) {
  plain.land = await sharp({ create: { width: 512, height: 512, channels: 3, background: '#4a5a3c' } }).jpeg().toBuffer();
  plain.city = await sharp({ create: { width: 128, height: 128, channels: 3, background: '#ffffff' } }).jpeg().toBuffer();
  plain.heights = await sharp({ create: { width: 256, height: 256, channels: 3, background: { r: 128, g: 100, b: 0 } } }).png().toBuffer();   // 100 m
}

// ---------- What the film asks for: the mock-up's own code says ----------
// Its page is given back with a few words added, so that it tells us each list of heights and each city's lights as it works them out.
let html = readFileSync(path.join(mockUp, 'index.html'), 'utf8');
const swap = (from, to) => { if (html.split(from).length !== 2) throw new Error('the mock-up has changed: ' + from); html = html.replace(from, () => to); };
swap('async function heightsAt(pts, z) {', 'window.__heights = {}; window.__cities = {};\nasync function heightsAt(pts, z, name) { return window.__heights[name] = await heightsAtPoints(pts, z); }\nasync function heightsAtPoints(pts, z) {');
for (const [from, name] of [
  ['AIRPORT[k].ll)], 10)', "'hubs'"], ['heightsAt(crossLL, 10)', "'crossing'"], ['heightsAt(pts, 7)', "`road ${hub} ${k} ${air ? 'air' : 'land'}`"],
  ['heightsAt(sidePoints(pts), 7)', "`beside ${hub} ${k} ${air ? 'air' : 'land'}`"], ['flatMap(([, v]) => v), 7)', "'veins'"], ['heightsAt(local, 9)', "'river'"],
  ['heightsAt(flights.map(([, k]) => [DEST[k][2], DEST[k][3]]), 6)', "'flights'"], ['heightsAt(keys.map(k => [DEST[k][2], DEST[k][3]]), 6)', "'labels'"],
  ['heightsAt(keys.map(k => [DEST[k][2], DEST[k][3]]), 8)', "'cities'"], ['heightsAt(pts, 8)', "'place ' + key"],
]) swap(from, from.replace(/\)$/, `, ${name})`));
swap('async function placeEnv(p, rot, scW, r1) {', 'async function placeEnv(p, rot, scW, r1, key) {');
swap('FRINGE[tier].r1))', 'FRINGE[tier].r1, k))');
swap('const px = g.getImageData(0, 0, N, N).data,', 'const px = window.__cities[key] = g.getImageData(0, 0, N, N).data,');
swap('window.__fly = {', 'window.__drawn = () => leavesAt.map((list, k) => [k * DT, list.map((c) => [c.tile.L, c.tile.row, c.tile.col].join("/"))]);\nwindow.__fly = {');
html = html.replaceAll('../assets/sfi-logo-dark.png', 'data:,').replace(/<link[^>]+fonts\.g[^>]+>/g, '');

const kind = { '.js': 'text/javascript', '.html': 'text/html' };
const server = createServer((req, res) => {
  const name = path.basename(req.url.split('?')[0]) || 'index.html', file = path.join(mockUp, name);
  if (!existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': kind[path.extname(name)] ?? 'text/plain' }).end(name === 'index.html' ? html : readFileSync(file));
});
await new Promise((ready) => server.listen(0, '127.0.0.1', ready));

const browser = await puppeteer.launch({ executablePath: chromeLauncher.Launcher.getInstallations()[0], headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'], protocolTimeout: 600000 });
const lit = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#ffffff' } }).jpeg().toBuffer();
const flat = await sharp({ create: { width: 256, height: 256, channels: 3, background: { r: 128, g: 0, b: 0 } } }).png().toBuffer();   // sea level
async function ask(w, h, ratio, story) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: ratio });
  page.on('pageerror', (e) => console.error('the mock-up:', e.message));
  await page.setRequestInterception(true);
  page.on('request', async (q) => {
    const url = q.url();
    if (!url.startsWith(NASA) && !url.includes('elevation-tiles')) return q.continue();
    // the story needs the real heights and the cities' real lights; nothing here needs to see the land
    const real = story && (url.includes('terrarium') || url.includes('WIDTH=128'));
    const body = real ? await original(url.replace(/&retry=\d/, '')) : url.includes('terrarium') ? flat : lit;
    q.respond({ status: body ? 200 : 404, contentType: 'image/jpeg', headers: { 'access-control-allow-origin': '*' }, body: body ?? '' }).catch(() => {});
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/?embed`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.__fly && window.__fly.info().plan.tiles', { timeout: 120000, polling: 500 });
  const tiles = await page.evaluate(() => {
    const out = [], look = (t) => { if (t.firstNeed !== undefined || t.base) out.push([t.L, t.row, t.col]); if (t.kids) t.kids.forEach(look); };
    window.__fly.dev.ROOTS.forEach(look); return out;
  });
  const times = await page.evaluate(() => window.__drawn());
  const said = story && await page.evaluate(() => ({ heights: window.__heights, cities: Object.entries(window.__cities).map(([k, px]) => [k, Array.from({ length: px.length / 4 }, (_, i) => px[i * 4])]) }));
  await page.close();
  return { tiles, times, said };
}

const { said } = await ask(1440, 900, 1, true);
// by day is when the land can be seen well: the first and last thirds of the lap. It is dusk or night between
const drawn = new Set(), byDay = new Set();
for (const [w, h, ratio] of WINDOWS) {
  const { tiles, times } = await ask(w, h, ratio);
  for (const t of tiles) drawn.add(t.join('/'));
  for (const [t, keys] of times) if (t < 45 || t > 112) for (const key of keys) byDay.add(key);
}
await browser.close(); server.close();

// With each tile come its three brothers, and those of every larger tile it lies in: the film swaps a tile for its four children
// only when all four are here.
const families = new Set();
for (const t of drawn) for (let [L, r, c] = t.split('/').map(Number); L > 3; L--, r >>= 1, c >>= 1) families.add(`${L - 1}/${r >> 1}/${c >> 1}`);
const children = (key) => { const [L, r, c] = key.split('/').map(Number); return [0, 1].flatMap((dr) => [0, 1].map((dc) => [L + 1, r * 2 + dr, c * 2 + dc])); };
console.log(`${drawn.size} tiles are drawn, ${byDay.size} of them by day; ${families.size * 4} to copy`);

// ---------- Heights: the mock-up's own arithmetic ----------
const SEG = 48, M = SEG + 3, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mx = (lon, z) => (lon + 180) / 360 * 2 ** z * 256;
const my = (lat, z) => { const l = clamp(lat, -85, 85) * Math.PI / 180; return (1 - Math.log(Math.tan(l) + 1 / Math.cos(l)) / Math.PI) / 2 * 2 ** z * 256; };
const grids = new Map();
function grid(z, x, y) {
  const key = `${z}/${x}/${y}`;
  if (!grids.has(key)) grids.set(key, (async () => {
    const png = await original(heightUrl(z, x, y));
    if (!png) throw new Error('no heights for ' + key);
    const d = await sharp(png).removeAlpha().raw().toBuffer(), h = new Int16Array(65536);
    for (let i = 0; i < 65536; i++) h[i] = clamp(Math.round(d[i * 3] * 256 + d[i * 3 + 1] + d[i * 3 + 2] / 256 - 32768), -32768, 32767);
    despike(h, z);
    return h;
  })());
  return grids.get(key);
}
// The elevation data has bad samples, mostly along shorelines: pits below sea level beside spikes of several hundred metres. A
// sample that jumps away from all four neighbours, and lies far outside the middle half of the 25 around it, takes their median.
function despike(h, z) {
  const floor = Math.max(12, 40075016 / (256 * 2 ** z) * 0.1), win = new Int16Array(25);
  const at = (x, y) => h[clamp(y, 0, 255) * 256 + clamp(x, 0, 255)];
  for (let pass = 0; pass < 3; pass++) {
    let changed = 0;
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const i = y * 256 + x, v = h[i], a = at(x - 1, y), b = at(x + 1, y), c = at(x, y - 1), d = at(x, y + 1);
      if (v <= Math.max(a, b, c, d) + floor && v >= Math.min(a, b, c, d) - floor) continue;
      let n = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) win[n++] = at(x + dx, y + dy);
      win.sort();
      const k = 1.5 * Math.max(win[18] - win[6], floor);
      if (v > win[18] + k || v < win[6] - k) { h[i] = win[12]; changed++; }
    }
    if (!changed) break;
  }
}
function bilinear(h, X, Y, tx, ty) {
  const px = clamp(X - tx * 256 - .5, 0, 254.999), py = clamp(Y - ty * 256 - .5, 0, 254.999), ix = px | 0, iy = py | 0, fx = px - ix, fy = py - iy;
  const a = h[iy * 256 + ix], b = h[iy * 256 + ix + 1], c = h[(iy + 1) * 256 + ix], d = h[(iy + 1) * 256 + ix + 1];
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}
async function heightsOf(L, row, col) {            // a tile's M x M heights, south to north and west to east, one step past its edges
  const s = 288 / 2 ** L, lon0 = -180 + col * s, lat0 = 90 - (row + 1) * s, ds = s / SEG;
  const z = clamp(Math.ceil(Math.log2(56.25 * SEG / 32 / s)), 0, 12), n = 2 ** z, tile = (v) => clamp(Math.floor(v / 256), 0, n - 1);
  const xs = [tile(mx(lon0 - ds, z)), tile(mx(lon0 + s + ds, z))], ys = [tile(my(lat0 + s + ds, z)), tile(my(lat0 - ds, z))], have = new Map();
  for (let x = xs[0]; x <= xs[1]; x++) for (let y = ys[0]; y <= ys[1]; y++) have.set(`${x},${y}`, await grid(z, x, y));
  const out = new Uint16Array(M * M);
  for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) {
    const X = mx(lon0 + ds * (j - 1), z), Y = my(clamp(lat0 + ds * (i - 1), -89.9, 89.9), z);
    const x = clamp(Math.floor(X / 256), ...xs), y = clamp(Math.floor(Y / 256), ...ys);
    out[i * M + j] = Math.round(Math.max(0, bilinear(have.get(`${x},${y}`), X, Y, x, y)));
  }
  return out;
}
// Each height less what its neighbours lead one to expect, so most are nearly nothing; low bytes, then high bytes; zipped.
function pack(h) {
  const N = h.length, bytes = Buffer.alloc(N * 2);
  for (let i = 0; i < N; i++) {
    const x = i % M, up = i >= M;
    const d = h[i] - ((x ? h[i - 1] : 0) + (up ? h[i - M] : 0) - (x && up ? h[i - M - 1] : 0)), z = (d << 1) ^ (d >> 31);
    bytes[i] = z & 255; bytes[N + i] = z >> 8;
  }
  return gzipSync(bytes, { level: 9 });
}

// ---------- Make them ----------
rmSync(OUT, { recursive: true, force: true });
const put = (name, body) => { const f = path.join(OUT, name); mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, body); weight[name.split('/')[0]] = (weight[name.split('/')[0]] ?? 0) + body.length; };
const weight = {}, nights = new Map(), missing = new Set();
for (const key of families) for (const [L, r, c] of children(key)) if (L >= 6) { const up = Math.max(0, L - 7); nights.set(`${L - up}/${r >> up}-${c >> up}`, [L - up, r >> up, c >> up]); }

let done = 0;
await each([...families].flatMap((key) => children(key).map((t) => [key, ...t])), 6, async ([key, L, r, c]) => {
  const land = await original(landUrl(L, r, c));
  if (!land) { missing.add(key); return; }
  const zipped = pack(await heightsOf(L, r, c)), length = Buffer.alloc(4); length.writeUInt32LE(zipped.length);
  put(`land/${L}/${r}-${c}.tile`, Buffer.concat([length, zipped, PRETEND ? (plain.avif ??= await sharp(land).avif().toBuffer()) : await sharp(land).avif(byDay.has(`${L}/${r}/${c}`) ? DAY : DARK).toBuffer()]));
  weight.heights = (weight.heights ?? 0) + zipped.length;
  if (++done % 200 === 0) console.log(`${done} tiles`);
});
await each([...nights.values()], 4, async ([L, r, c]) => {
  const s = 288 / 2 ** L, lat = 90 - r * s, lon = -180 + c * s;
  put(`night/${L}/${r}-${c}.avif`, await sharp(await original(wms('VIIRS_Black_Marble', [lat - s, lon, lat, lon + s], 512, 512))).greyscale().avif(NIGHT).toBuffer());
});
const world = [-90, -180, 90, 180], region = [24, -128, 60, -52];
for (const [name, layer, box, w, h, kept] of [
  ['world-day', 'BlueMarble_NextGeneration', world, 4096, 2048, 2048], ['world-night', 'VIIRS_Black_Marble', world, 4096, 2048, 2048],
  ['region-day', 'BlueMarble_NextGeneration', region, 4096, 1940, 4096], ['region-night', 'VIIRS_Black_Marble', region, 4096, 1940, 4096],
]) put(`base/${name}.avif`, await sharp(await original(wms(layer, box, w, h))).resize(kept).avif({ quality: 45, effort: 6 }).toBuffer());

// the cities' lights, one under another
const cities = said.cities.map(([k]) => k), rows = Buffer.from(said.cities.flatMap(([, px]) => px));
put('cities.webp', await sharp(rows, { raw: { width: 128, height: 128 * cities.length, channels: 1 } }).webp({ quality: 85 }).toBuffer());

// the routes' heights: whole metres (the mock-up's are km, at ten times life), each less the one before it
const metres = Object.fromEntries(Object.entries(said.heights).map(([name, km]) => { const h = km.map((v) => Math.round(v * 100)); return [name, h.map((v, i) => v - (h[i - 1] ?? 0))]; }));
put('data.json', JSON.stringify({ families: [...families].filter((key) => !missing.has(key)).sort(), cities, heights: metres }));

const mb = (n) => (n / 1e6).toFixed(1) + ' MB';
console.log(`took ${taken.files} originals, ${mb(taken.bytes)}`);
console.log(`made ${done} land tiles (${mb(weight.land)}, of it ${mb(weight.heights)} heights), ${nights.size} of lights at night (${mb(weight.night)}), and ${mb(weight.base)} + ${mb(weight['cities.webp'] + weight['data.json'])} of the rest`);
if (missing.size) console.log(`${missing.size} families have a picture missing: ${[...missing].join(' ')}`);
