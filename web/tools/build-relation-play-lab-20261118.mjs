// Build an isolated local preview; does not alter source or product routing.
// prepareRelationAssets invokes Python candidate-seal verification when run.
import { createHash } from 'node:crypto';
import { lstat, mkdir, open, readFile, readdir, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareRelationAssets } from './relation-arena-adapter-20261118.mjs';

const self = fileURLToPath(import.meta.url), root = resolve(dirname(self), '../..');
const web = resolve(root, 'web/web前端'), lab = resolve(root, 'web/tools/relation-play-lab-20261118');
const templates = resolve(root, 'web/tools/offline-preview-20261118');
const scratch = resolve(root, 'working/tmp'), outputBase = resolve(scratch, 'high-level-ai-20261117/relation-play-lab');
const sha = data => createHash('sha256').update(data).digest('hex');
const check = (ok, message) => { if (!ok) throw new Error(message); };
const norm = p => process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p);
const inside = (p, parent) => norm(p).startsWith(`${norm(parent)}${sep}`);
const args = process.argv.slice(2);
check(args.length === 8 && ['--candidate', '--fit-receipt', '--dataset-manifest', '--python'].every(flag => args.filter(x => x === flag).length === 1),
  'Usage: node build-relation-play-lab-20261118.mjs --candidate ABS --fit-receipt ABS --dataset-manifest ABS --python ABS');
const get = flag => { const value = args[args.indexOf(flag) + 1]; check(isAbsolute(value ?? ''), `Use absolute ${flag}`); return resolve(value); };
const candidatePath = get('--candidate'), receiptPath = get('--fit-receipt'), manifestPath = get('--dataset-manifest'), pythonPath = get('--python');
const profile = { strategy: 'relation-policy-g11-v1', timeLimitMs: 10000, candidatePath, fitReceiptPath: receiptPath,
  datasetManifestPath: manifestPath, pythonPath };
const adapterPath = resolve(root, 'web/tools/relation-arena-adapter-20261118.mjs');
const selfHash = sha(await readFile(self)), adapterHash = sha(await readFile(adapterPath)), nodeHash = sha(await readFile(process.execPath));
const assets = await prepareRelationAssets({ profiles: [profile] }), selected = assets.byProfile[0];
const observed = new Map([[adapterPath, adapterHash], [process.execPath, nodeHash]]), files = new Map();
async function source(path) {
  const info = await lstat(path); check(info.isFile() && !info.isSymbolicLink(), `Expected ordinary source file: ${path}`);
  const data = await readFile(path), old = observed.get(path);
  check(!old || old === sha(data), `Source changed while reading: ${path}`); observed.set(path, sha(data)); return data;
}
function add(name, data) {
  check(!files.has(name) && !name.startsWith('/') && !name.split('/').some(x => x === '..' || !x), `Invalid or duplicate path: ${name}`);
  files.set(name, data);
}
const packageBytes = await source(resolve(root, 'web/package.json'));
check(JSON.parse(packageBytes).type === 'module', 'Web package must declare type=module');
add('web/package.json', packageBytes);
for (const entry of (await readdir(web, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
  if (!/\.(?:js|mjs)$/i.test(entry.name)) continue;
  check(entry.isFile() && !entry.isSymbolicLink(), `Unexpected Web source: ${entry.name}`);
  add(`web/web前端/${entry.name}`, await source(resolve(web, entry.name)));
}
for (const name of ['defensive-neural-encoder-v1.mjs', 'defensive-neural-inference-v1.mjs'])
  add(`web/tools/${name}`, await source(resolve(root, 'web/tools', name)));
for (const name of ['index.html', 'app.mjs', 'state.mjs', 'decision.mjs', 'worker.mjs'])
  add(`web/tools/relation-play-lab-20261118/${name}`, await source(resolve(lab, name)));
const candidateBytes = await source(candidatePath);
check(sha(candidateBytes) === selected.candidateSha256, 'Candidate changed after validation');
add('web/assets/candidate.json', candidateBytes);
const settings = { gridSize: 11, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
  rootMode: 'classic', rootRulesVersion: 'root-v1', protectionRule: 'duel-first-unprotected-v1', startPlayer: 'BLACK' };
const config = { candidateSha256: selected.candidateSha256, candidateIdentity: selected.identity,
  candidateURL: '../../assets/candidate.json', receiptSha256: selected.receiptSha256, manifestSha256: selected.manifestSha256, settings };
add('web/tools/relation-play-lab-20261118/config.mjs', Buffer.from(`export const LAB_CONFIG = Object.freeze(${JSON.stringify(config)});\n`));

const workerTemplate = await source(resolve(templates, 'worker.js.txt'));
let status = (await source(resolve(templates, 'status.js.txt'))).toString('utf8');
for (const [before, after] of [["new URL('./offline-worker.js', location.href)", "new URL('../../../offline-worker.js', location.href)"],
  ["register('./offline-worker.js', { scope: './' })", "register('../../../offline-worker.js', { scope: '../../../' })"],
  ["new URL('./', location.href).pathname", "new URL('../../../', location.href).pathname"]]) {
  check(status.split(before).length === 2, `Unexpected offline status template: ${before}`); status = status.replace(before, after);
}
for (const [before, after] of [
  ["const fail = () => { badge.textContent = '离线资源尚未就绪；请检查连接与存储后重新加载。'; };",
    "const fail = () => { badge.textContent = '离线资源尚未就绪；请检查连接与存储后重新加载。'; globalThis.__RELATION_LAB_OFFLINE_READY__ = false; globalThis.dispatchEvent(new Event('relation-lab-offline-failed')); };"],
  ["badge.textContent = '离线资源已就绪（仅限已打包资源）';",
    "badge.textContent = '离线资源已就绪（仅限已打包资源）'; globalThis.__RELATION_LAB_OFFLINE_READY__ = true; globalThis.dispatchEvent(new Event('relation-lab-offline-ready'));"],
]) {
  check(status.split(before).length === 2, 'Unexpected offline status notification template'); status = status.replace(before, after);
}
add('web/tools/relation-play-lab-20261118/offline-status.js', Buffer.from(status));
const entryName = 'web/tools/relation-play-lab-20261118/index.html', html = files.get(entryName).toString('utf8');
check(/<script\b[^>]*\bsrc=["']\.\/offline-status\.js["']/i.test(html), 'Lab entry must include ./offline-status.js');
for (const match of html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)=["']([^"']+)["']/gi)) {
  const url = match[1]; check(!/^(?:https?:)?\/\//i.test(url), 'External script or stylesheet is not offline');
  if (url.startsWith('./') || url.startsWith('../')) {
    const target = posix.normalize(posix.join(posix.dirname(entryName), url.split(/[?#]/)[0]));
    check(files.has(target), `Missing entry resource: ${target}`);
  }
}
// Follow literal relative imports from the lab entrypoints. The other root Web
// modules are packaged but not automatically claimed to be functional routes.
const seen = new Set(), pending = ['web/tools/relation-play-lab-20261118/app.mjs', 'web/tools/relation-play-lab-20261118/worker.mjs'];
while (pending.length) {
  const name = pending.shift(); if (seen.has(name)) continue; seen.add(name);
  const data = files.get(name); check(data, `Missing imported resource: ${name}`);
  const code = data.toString('utf8');
  const imports = /\b(?:import|export)\s+(?:[^;"']*?\s+from\s*)?["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/gs;
  for (const match of code.matchAll(imports)) {
    const specifier = match[1] ?? match[2];
    check(specifier.startsWith('.'), `Nonlocal module import: ${specifier} in ${name}`);
    const target = posix.normalize(posix.join(posix.dirname(name), specifier.split(/[?#]/)[0]));
    check(!target.startsWith('../') && files.has(target), `Missing packaged import: ${target}`); pending.push(target);
  }
}
const list = [...files].sort(([a], [b]) => a.localeCompare(b, 'en')).map(([name, data]) => ({ path: name, size: data.length, sha256: sha(data) }));
const version = sha(Buffer.from(JSON.stringify({ schema: 'lifeline-relation-play-lab-v1', files: list, workerTemplateSha256: sha(workerTemplate) })));
let workerText = workerTemplate.toString('utf8');
check(workerText.split('__VERSION__').length === 2 && workerText.split('__FILES__').length === 2, 'Unexpected offline worker template');
workerText = workerText.replace('__VERSION__', JSON.stringify(version)).replace('__FILES__', JSON.stringify(list));
const worker = Buffer.from(workerText), manifest = { schema: 'lifeline-relation-play-lab-v1', version, files: list,
  worker: { path: 'offline-worker.js', size: worker.length, sha256: sha(worker), template_sha256: sha(workerTemplate) },
  note: 'Isolated experimental preview. Manifest and worker are not in the precache list; no runtime admission.' };

// Keep useful source provenance without putting absolute paths or trajectories in the served package.
const labeledSources = {};
for (const [path, hash] of Object.entries(assets.sourceHashes)) {
  const absolute = resolve(path); let label;
  if (norm(absolute) === norm(candidatePath)) label = 'input/candidate.json';
  else if (norm(absolute) === norm(receiptPath)) label = 'input/fit-receipt.json';
  else if (norm(absolute) === norm(manifestPath)) label = 'input/dataset-manifest.json';
  else if (norm(absolute) === norm(pythonPath)) label = 'input/python-executable';
  else if (inside(absolute, dirname(manifestPath))) label = `dataset/${relative(dirname(manifestPath), absolute).split(sep).join('/')}`;
  else if (inside(absolute, root)) label = `repository/${relative(root, absolute).split(sep).join('/')}`;
  else throw new Error('Unrecognized external source in candidate provenance');
  check(!Object.hasOwn(labeledSources, label), `Duplicate provenance label: ${label}`); labeledSources[label] = hash;
}
check(!Object.hasOwn(labeledSources, 'repository/web/tools/relation-arena-adapter-20261118.mjs'), 'Duplicate adapter provenance');
labeledSources['repository/web/tools/relation-arena-adapter-20261118.mjs'] = adapterHash;
const sourcePaths = [...new Set([...observed.keys(), ...Object.keys(assets.sourceHashes), self])].sort();
async function verifySources() {
  for (const path of sourcePaths) {
    const actual = sha(await readFile(path)), observedHash = observed.get(path), verifiedHash = assets.sourceHashes[path];
    check((observedHash || verifiedHash || path === self) && (!observedHash || actual === observedHash)
      && (!verifiedHash || actual === verifiedHash) && (path !== self || actual === selfHash), `Source drift: ${path}`);
  }
}
await verifySources();

// Walk the intended scratch components physically; refuse junction redirects.
const actualRoot = await realpath(root), actualScratch = await realpath(scratch);
check(norm(actualScratch) === norm(resolve(actualRoot, 'working/tmp')), 'Scratch root resolves outside checkout');
let actualBase = actualScratch;
for (const part of ['high-level-ai-20261117', 'relation-play-lab']) {
  const next = resolve(actualBase, part);
  try { await mkdir(next); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  const actual = await realpath(next); check(norm(actual) === norm(next), 'Scratch component is a junction'); actualBase = actual;
}
check(norm(actualBase) === norm(outputBase), 'Unexpected output base');
const out = resolve(actualBase, version); await mkdir(out);
check(norm(await realpath(out)) === norm(out), 'Output directory is a junction');
async function exclusive(path, data) { const f = await open(path, 'wx'); try { await f.writeFile(data); await f.sync(); } finally { await f.close(); } }
for (const [name, data] of files) {
  const target = resolve(out, ...name.split('/')); check(inside(target, out), 'Output escapes package');
  await mkdir(dirname(target), { recursive: true });
  check(norm(await realpath(dirname(target))) === norm(dirname(target)), 'Output parent is a junction');
  await exclusive(target, data);
}
await exclusive(resolve(out, 'offline-manifest.json'), Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`));
const receipt = { schema: 'lifeline-relation-play-lab-build-v1', version, candidate_sha256: selected.candidateSha256,
  candidate_identity: selected.identity, fit_receipt_sha256: selected.receiptSha256, dataset_manifest_sha256: selected.manifestSha256,
  sources: labeledSources, builder_sha256: selfHash, node_executable_sha256: nodeHash, node_version: process.version,
  packaged_resources: list.length, entry_path: entryName,
  scope: 'Isolated experimental preview; no product routing, strength verification or admission.' };
await exclusive(resolve(out, 'build-receipt.json'), Buffer.from(`${JSON.stringify({ ...receipt, integrity: sha(JSON.stringify(receipt)) }, null, 2)}\n`));
await verifySources();
for (const entry of list) {
  const data = await readFile(resolve(out, ...entry.path.split('/')));
  check(data.length === entry.size && sha(data) === entry.sha256, `Packaged resource drift: ${entry.path}`);
}
// Installing the offline worker is impossible until all package files and checks complete.
await exclusive(resolve(out, 'offline-worker.js'), worker);
console.log(JSON.stringify({ status: 'BUILT_NOT_RUNTIME_VERIFIED', dir: out, version,
  entry_path: resolve(out, ...entryName.split('/')), entry_url_relative: entryName, entry_relative_to_base: `${version}/${entryName}`,
  candidate_sha256: selected.candidateSha256, resources: list.length }));
