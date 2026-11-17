import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// No destructive cleanup. Run only after the owning Web source has frozen.
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const web = path.join(repo, 'web/web前端');
const templates = path.join(repo, 'web/tools/offline-preview-20261118');
const mobile = 'C:/Users/zcz/.codex/worktrees/lifeline-mobile/line game/mobile';
const outputBase = path.join(repo, 'working/tmp/high-level-ai-20261117/offline-preview');
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const files = new Map();
const add = (name, bytes) => {
  if (files.has(name) || name.startsWith('/') || name.split('/').includes('..')) throw new Error(`Invalid/duplicate path ${name}`);
  files.set(name, bytes);
};
async function collect(dir, prefix, omitTests = false) {
  const entries = await readdir(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name, 'en'));
  for (const entry of entries) {
    if (entry.isSymbolicLink()) throw new Error(`Symlink is not allowed: ${path.join(dir, entry.name)}`);
    if (omitTests && !prefix && entry.name === 'tests') continue;
    const name = prefix ? `${prefix}/${entry.name}` : entry.name;
    const source = path.join(dir, entry.name);
    if (entry.isDirectory()) await collect(source, name, false);
    else if (entry.isFile()) add(name, await readFile(source));
    else throw new Error(`Unsupported file type: ${source}`);
  }
}
await collect(web, '', true);
const vuePackage = JSON.parse(await readFile(path.join(mobile, 'node_modules/vue/package.json')));
const mathPackage = JSON.parse(await readFile(path.join(mobile, 'node_modules/mathjax/package.json')));
if (vuePackage.version !== '3.5.44' || mathPackage.version !== '3.2.2') throw new Error('Unexpected vendor version; inspect provenance before building.');
add('vendor/vue.global.prod.js', await readFile(path.join(mobile, 'node_modules/vue/dist/vue.global.prod.js')));
await collect(path.join(mobile, 'node_modules/mathjax/es5'), 'vendor/mathjax/es5');
for (const name of ['vue.txt', 'mathjax.txt']) add(`legal/${name}`, await readFile(path.join(mobile, 'legal/licenses', name)));
add('offline-status.js', await readFile(path.join(templates, 'status.js.txt')));
let index = files.get('index.html').toString('utf8');
const originalMath = '<script defer src="https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-chtml.js"></script>';
const mainTag = '<script type="module" src="./main.js?v=20261114-geometric-space-r1"></script>';
if (index.split(originalMath).length !== 2 || index.split(mainTag).length !== 2 || index.split('</body>').length !== 2) throw new Error('Unexpected Web entry; review preview transformation.');
index = index.replace(originalMath, '<script defer src="./vendor/mathjax/es5/tex-chtml.js"></script>')
  .replace(mainTag, `<script src="./vendor/vue.global.prod.js"></script>\n    ${mainTag}`)
  .replace('</body>', '  <script src="./offline-status.js"></script>\n  </body>');
files.set('index.html', Buffer.from(index));

// Check each model manifest that declares an asset hash. Unavailable models
// remain unavailable; never manufacture weights or silently alter manifests.
const checkedModels = [], missingModels = [];
for (const manifestPath of ['assets/research-ai/manifest.json', 'assets/research-ai/model-free-manifest.json', 'assets/research-ai/transfer-v1/manifest.json', 'assets/research-ai/multiplayer-v1/manifest.json']) {
  const manifest = JSON.parse(files.get(manifestPath));
  for (const model of manifest.models || []) {
    if (!model.asset) continue;
    const prefix = manifestPath.includes('multiplayer-v1/') ? 'assets/research-ai/multiplayer-v1/' : 'assets/research-ai/';
    const modelPath = prefix + model.asset;
    const bytes = files.get(modelPath);
    if (!bytes) { missingModels.push({ id: model.id, path: modelPath }); continue; }
    if (model.asset_sha256 && sha(bytes) !== model.asset_sha256) throw new Error(`Model hash mismatch: ${modelPath}`);
    checkedModels.push({ id: model.id, path: modelPath, sha256: sha(bytes) });
  }
}
const list = [...files].sort(([a], [b]) => a.localeCompare(b, 'en')).map(([name, bytes]) => ({ path: name, size: bytes.length, sha256: sha(bytes) }));
const workerTemplate = await readFile(path.join(templates, 'worker.js.txt'), 'utf8');
const version = sha(Buffer.from(JSON.stringify({ schema: 1, files: list, workerTemplateSha256: sha(Buffer.from(workerTemplate)) })));
const worker = Buffer.from(workerTemplate.replace('__VERSION__', JSON.stringify(version)).replace('__FILES__', JSON.stringify(list)));
const manifest = { schema: 'lifeline-offline-preview-v1', version, files: list, worker: { path: 'offline-worker.js', size: worker.length, sha256: sha(worker), templateSha256: sha(Buffer.from(workerTemplate)) }, vendor: { vue: vuePackage.version, mathjax: mathPackage.version }, checkedModels, missingModels, note: 'The manifest excludes its own hash; worker hash is recorded separately. Preview only.' };

// Guard against junctions redirecting scratch outside the selected checkout.
const actualRepo = await realpath(repo);
const scratch = path.join(repo, 'working/tmp');
const expectedScratch = path.resolve(actualRepo, 'working/tmp');
if (path.resolve(await realpath(scratch)).toLowerCase() !== expectedScratch.toLowerCase()) throw new Error('Scratch root resolves outside the checkout or through a link.');
// Verify every existing component before creating its child, including junctions.
let actualBase = expectedScratch;
for (const component of ['high-level-ai-20261117', 'offline-preview']) {
  const next = path.join(actualBase, component);
  try { await mkdir(next); } catch (error) { if (error.code !== 'EEXIST') throw error; }
  const resolved = await realpath(next);
  if (path.resolve(resolved).toLowerCase() !== path.resolve(next).toLowerCase()) throw new Error('Scratch component is a link.');
  actualBase = resolved;
}
if (path.resolve(actualBase).toLowerCase() !== path.resolve(outputBase).toLowerCase()) throw new Error('Unexpected scratch base.');
const out = path.join(actualBase, version);
await mkdir(out); // fails if candidate already exists; never overwrite it
for (const [name, bytes] of files) {
  const destination = path.join(out, ...name.split('/'));
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, bytes, { flag: 'wx' });
}
await writeFile(path.join(out, 'offline-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
// Write registration target last; a partially copied bundle cannot install.
await writeFile(path.join(out, 'offline-worker.js'), worker, { flag: 'wx' });
console.log(JSON.stringify({ path: out, version, resources: list.length, bytes: list.reduce((sum, f) => sum + f.size, 0), checkedModels: checkedModels.length, missingModels }, null, 2));
