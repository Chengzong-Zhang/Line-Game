// Format-only IO. Both assemblers and independent auditors may reuse this;
// no sample selection, qualification or target-validation logic lives here.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, relative, isAbsolute, dirname } from 'node:path';
import { createHash } from 'node:crypto';
export const sha = value => createHash('sha256').update(value).digest('hex');
export const jsHash = value => sha(JSON.stringify(value));
export const seal = value => ({ ...value, integrity: jsHash(value) });
export const stable = value => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value;
export const stableHash = value => jsHash(stable(value));
export const HEX = /^[a-f0-9]{64}$/;
export const safePath = (root, name) => {
  const path = resolve(root, name), child = relative(root, path);
  assert(child && !child.startsWith('..') && !isAbsolute(child), 'Unsafe artifact path'); return path;
};

// Python's sorted-key JSON and JavaScript JSON.stringify disagree on a few
// number spellings. Validate the saved number tokens without round-tripping
// through the other language. Both producer formats emit canonical strings.
function sealedBodyText(text) {
  let compact = '', quoted = false, escaped = false;
  for (const char of text.trim()) {
    if (quoted) { compact += char; if (escaped) escaped = false; else if (char === '\\') escaped = true; else if (char === '"') quoted = false; }
    else if (char === '"') { quoted = true; compact += char; }
    else if (!/\s/.test(char)) compact += char;
  }
  assert(compact[0] === '{' && compact.at(-1) === '}', 'Sealed record must be an object');
  const members = []; let start = 1, depth = 0; quoted = false; escaped = false;
  for (let i = 1; i < compact.length - 1; i++) {
    const char = compact[i];
    if (quoted) { if (escaped) escaped = false; else if (char === '\\') escaped = true; else if (char === '"') quoted = false; }
    else if (char === '"') quoted = true;
    else if (char === '{' || char === '[') depth++;
    else if (char === '}' || char === ']') depth--;
    else if (char === ',' && depth === 0) { members.push(compact.slice(start, i)); start = i + 1; }
  }
  members.push(compact.slice(start, -1));
  const seals = members.filter(item => item.startsWith('"integrity":')); assert.equal(seals.length, 1);
  return `{${members.filter(item => !item.startsWith('"integrity":')).join(',')}}`;
}

export function createReader() {
  const files = {}, forbidden = new Set();
  const block = paths => paths.forEach(path => forbidden.add(resolve(path).toLowerCase()));
  async function read(ref, { sealed = true } = {}) {
    assert(ref && typeof ref.path === 'string' && HEX.test(ref.sha256), 'Missing explicit artifact byte identity');
    const path = resolve(ref.path); assert(!forbidden.has(path.toLowerCase()), 'Heldout artifact must remain unopened');
    const raw = await readFile(path); assert.equal(sha(raw), ref.sha256, `Artifact drift: ${path}`);
    const text = raw.toString('utf8'), parsed = JSON.parse(text); files[path] = ref.sha256;
    if (!sealed) return parsed;
    const { integrity, ...body } = parsed; assert(HEX.test(integrity));
    // JS has its exact native path; raw-token validation also supports existing
    // Python replay overlays without weakening their stored integrity check.
    assert(integrity === jsHash(body) || integrity === sha(sealedBodyText(text)), `Corrupt sealed artifact: ${path}`);
    return body;
  }
  async function readPath(path, options) {
    assert(!forbidden.has(resolve(path).toLowerCase()), 'Heldout artifact must remain unopened');
    const bytes = await readFile(path); return read({ path, sha256: sha(bytes) }, options);
  }
  return { files, forbidden, block, read, readPath };
}
export async function writeNew(path, value) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(seal(value))}\n`, { flag: 'wx' });
  return { path, sha256: sha(await readFile(path)) };
}
