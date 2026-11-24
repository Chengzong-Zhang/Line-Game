// Local-only static server for the AZ play lab (127.0.0.1). Serves web/ and a local models dir.
// Usage: node serve.mjs --port 8920 --models ABS_DIR
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : d; };
const port = Number(arg('--port', 8920));
const models = resolve(arg('--models'));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };
createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path === '/') { res.writeHead(302, { Location: '/tools/az-play/index.html' }); return res.end(); }
    const base = path.startsWith('/models/') ? models : webRoot;
    const file = resolve(base, '.' + (path.startsWith('/models/') ? path.slice('/models'.length) : path));
    if (!(file === base || file.startsWith(base + sep))) throw Object.assign(new Error('forbidden'), { status: 403 });
    if (!(await stat(file)).isFile()) throw Object.assign(new Error('not found'), { status: 404 });
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(await readFile(file));
  } catch (e) { res.writeHead(e.status ?? 404); res.end(String(e.message)); }
}).listen(port, '127.0.0.1', () => console.log(`AZ play lab: http://127.0.0.1:${port}/`));
