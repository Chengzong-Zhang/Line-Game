import { createServer } from 'node:http';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const base = resolve(repo, 'working/tmp/high-level-ai-20261117/native-pv-play-lab-v3');
const packages = [
  '71927bf10eb955c748a9925cc1936fc73093ac5de3adabab1a9753eb8ddc0fa3',
  '73b2639d540dd1bbe510dd2cac01c134daaf6d2f18b9bb213fc3a7ff6384dd33',
];
const expectedCandidates = ['bfc28d6156cc3fc835ed2fc6f18050104061cd42f30c36fd353ac9d8137f0e7a','d0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15'];
const entry = 'web/tools/relation-play-lab-20261118/index.html';
export const landing = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>对局比较</title><style>body{font:17px/1.7 system-ui;margin:3rem auto;padding:0 1.2rem;max-width:42rem;color:#24302b}a{display:inline-block;background:#245e45;color:white;padding:.55rem 1rem;margin:.2rem;border-radius:.5rem}li{margin:.4rem 0}</style><h1>两位对手，四局比较</h1><p>建议依次完成以下四局，在每局开局时手动选择你的先后手：</p><ol><li>对手 A：你先手</li><li>对手 B：你后手</li><li>对手 B：你先手</li><li>对手 A：你后手</li></ol><p><a href="/a/">进入对手 A</a><a href="/b/">进入对手 B</a></p><p>请在棋盘页面自行选择先后手并开始新局；这里不会自动设置。完成后可使用原有导出功能，或在聊天中反馈每局结果与体验。</p></html>`;
export function route(raw, lists, session = "test-session") {
  let path;
  try { path = decodeURIComponent(raw.split('?')[0]); } catch { return null; }
  if (path === '/') return { kind: 'landing' };
  if (path.includes('\\') || path.includes('\0') || path.split('/').some(x => x === '.' || x === '..')) return null;
  if (path === '/a' || path === '/a/' || path === '/b' || path === '/b/') return { kind: 'redirect', location: `/s/${session}/${path[1]}/${entry}` };
  const prefix = `/s/${session}/`;
  if (!path.startsWith(prefix)) return null;
  const m = /^(a|b)(?:\/(.*))?$/.exec(path.slice(prefix.length));
  if (!m) return null;
  const [, label, file = ''] = m;
  if (!file) return { kind: 'redirect', location: `/s/${session}/${label}/${entry}` };
  if (!lists[label].has(file)) return null;
  return { kind: 'file', label, file };
}
export function adaptWorker(text, label) {
  const pattern = /const VERSION = "[a-f0-9]{64}";/;
  if (!pattern.test(text)) throw new Error('Unexpected offline worker format');
  return text.replace(pattern, `const VERSION = "${label}";`);
}
export async function verifyPackage(root, version, candidate) {
  const fail = () => { throw new Error('Package integrity check failed'); };
  const sha = b => createHash('sha256').update(b).digest('hex');
  const read = p => readFile(resolve(root, ...p.split('/')));
  const manifest = JSON.parse(await read('offline-manifest.json'));
  const receipt = JSON.parse(await read('build-receipt.json'));
  if (manifest.schema !== 'lifeline-native-pv-play-lab-v3' || receipt.schema !== 'lifeline-native-pv-play-lab-build-v3' || manifest.version !== version || receipt.version !== version || receipt.candidate_sha256 !== candidate || !Array.isArray(manifest.files) || receipt.packaged_resources !== manifest.files.length) fail();
  const seen = new Set();
  for (const file of manifest.files) {
    if (typeof file.path !== 'string' || file.path.startsWith('/') || file.path.includes('\\') || file.path.split('/').some(x => !x || x === '.' || x === '..') || seen.has(file.path)) fail();
    seen.add(file.path);
    const bytes = await read(file.path);
    if (bytes.length !== file.size || sha(bytes) !== file.sha256) fail();
  }
  if (manifest.files.find(f => f.path === 'web/assets/candidate.json')?.sha256 !== candidate) fail();
  const worker = manifest.worker;
  if (worker?.path !== 'offline-worker.js') fail();
  const bytes = await read(worker.path), source = bytes.toString('utf8');
  if (bytes.length !== worker.size || sha(bytes) !== worker.sha256 || !source.includes(`const VERSION = ${JSON.stringify(version)};`) || !source.includes(`const FILES = ${JSON.stringify(manifest.files)};`)) fail();
  return manifest;
}
async function start(port) {
  const roots = packages.map(p => resolve(base, p));
  const manifests = await Promise.all(roots.map((root,i) => verifyPackage(root, packages[i], expectedCandidates[i])));
  const flip = randomInt(2);
  const session = randomUUID();
  const selected = { a: roots[flip], b: roots[1-flip] };
  const lists = Object.fromEntries(['a','b'].map((label,i) => [label, new Set([...manifests[i === 0 ? flip : 1-flip].files.map(x => x.path), 'offline-worker.js'])]));
  const saveDir = resolve(repo, 'working/local_artifacts/high-level-ai-20261117/blind-mappings');
  await mkdir(saveDir, { recursive: true });
  await writeFile(resolve(saveDir, `${session}.json`), JSON.stringify({sessionId: session, created: new Date().toISOString(), a: packages[flip], b: packages[1-flip]}, null, 2), {flag:'wx', mode:0o600});
  const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.css':'text/css; charset=utf-8'};
  createServer(async (req,res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
      const r = route(req.url, lists, session);
      if (!r) { res.writeHead(404); return res.end('Not found'); }
      if (r.kind === 'redirect') { res.writeHead(302,{Location:r.location,'Cache-Control':'no-store'}); return res.end(); }
      let data = r.kind === 'landing' ? Buffer.from(landing) : await readFile(resolve(selected[r.label], r.file));
      if (r.kind === 'file' && r.file === 'offline-worker.js') data = Buffer.from(adaptWorker(data.toString('utf8'),r.label));
      res.writeHead(200, {'Content-Type': r.kind === 'landing' ? types['.html'] : (types[extname(r.file)] || 'application/octet-stream'), 'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch { res.writeHead(500); res.end('Local resource unavailable'); }
  }).listen(port, '127.0.0.1', () => console.log(`匿名对局入口：http://127.0.0.1:${port}/`));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2]);
  if (!Number.isInteger(port) || port < 1024 || port > 65535 || port === 8917) throw new Error('Provide an unused local port other than 8917');
  start(port).catch(() => { console.error('无法启动本地入口'); process.exitCode=1; });
}
