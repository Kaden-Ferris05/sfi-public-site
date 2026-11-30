// Serves dist/ the way Cloudflare does in the respects Lighthouse measures: Brotli or gzip, directory indexes, a
// trailing-slash redirect, the 404 page. Used for measuring (tools/lighthouse.mjs); `npm run dev` is for building.
//   node tools/serve.mjs [port]      (default 5191)
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, gzipSync, constants } from 'node:zlib';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const PORT = Number(process.argv[2] || 5191);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};
const TEXT = new Set(['.html', '.css', '.js', '.json', '.xml', '.txt', '.svg']);

async function file(p) { try { return (await stat(p)).isFile() ? p : null; } catch { return null; } }

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const path = normalize(decodeURIComponent(url.pathname)).replace(/\\/g, '/');
  if (path.includes('..')) { res.writeHead(400).end(); return; }
  let f = await file(join(DIST, path));
  if (!f && !path.endsWith('/') && !extname(path) && await file(join(DIST, path, 'index.html'))) {
    res.writeHead(308, { Location: path + '/' + url.search }).end(); return;
  }
  if (!f) f = await file(join(DIST, path, 'index.html'));
  let status = 200;
  if (!f) { f = join(DIST, '404.html'); status = 404; }
  const ext = extname(f);
  let body = await readFile(f);
  const headers = { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Vary': 'Accept-Encoding' };
  headers['Cache-Control'] = path.startsWith('/_astro/') ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate';
  const enc = req.headers['accept-encoding'] || '';
  if (TEXT.has(ext) && /\bbr\b/.test(enc)) {
    body = brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }); headers['Content-Encoding'] = 'br';
  } else if (TEXT.has(ext) && /\bgzip\b/.test(enc)) { body = gzipSync(body, { level: 9 }); headers['Content-Encoding'] = 'gzip'; }
  res.writeHead(status, headers).end(body);
}).listen(PORT, '127.0.0.1', () => console.log(`dist/ on http://127.0.0.1:${PORT}/`));
