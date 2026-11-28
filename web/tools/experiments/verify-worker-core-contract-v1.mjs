// Reuse the frozen VM differential suite for the two-core-import candidate.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const suiteUrl = new URL("./verify-lazy-worker-contract-v1.mjs", import.meta.url);
let source = await readFile(suiteUrl, "utf8");
assert.equal(sha(source), "a7cce0b314b7b1f6f3b9d43830e999ef6db0c66a24b297978661dee6bcc64d16");
const wrapperSha256 = sha(await readFile(new URL(import.meta.url)));
function once(before, after) {
  assert.equal(source.split(before).length, 2, before);
  source = source.replace(before, after);
}
once('new URL("../../web前端/AIWorker.js", import.meta.url)', 'new URL("./AIWorkerV6Oracle.generated.mjs", import.meta.url)');
once('new URL("./AIWorkerLazy.generated.mjs", import.meta.url)', 'new URL("./AIWorkerCoreIdentity.generated.mjs", import.meta.url)');
source = source.replaceAll("06ea847818f03d1f06368000a7f4f63bdde9179d075977e519fcc72244356926", "eadbbe0d5d2ed4d69385218b5253bf591ef028e200c82987c4270706ee50b57d")
  .replaceAll("5cbc08d6fbc9db8f0ac847f0ec31f05e7eb04730f5fb6775eea0df5977ffe9ca", "c87a88edffa5ae457f141f1f9d21300b050e2ff6f6dfbf42b826c6d9c6be2c60");
once('assert.equal(expected.imports.filter(row => row.phase === "static").length, 8);',
  'assert.equal(expected.imports.filter(row => row.phase === "static").length, 3);');
once('assert.ok(old.bootError); assert.equal(selected.bootError, null);',
  'assert.equal(old.bootError, null); assert.equal(selected.bootError, null);\n  assert.deepEqual(selected.messages, old.messages); assert.deepEqual(selected.calls, old.calls);');
once('originalBootstrapFailure: true, selectedRequestScopedError: true', 'originalBootstrapFailure: false, requestScopedErrorUnchanged: true');
source = source.replaceAll("PASS_LAZY_WORKER_VM_CONTRACT", "PASS_TWO_CORE_IMPORT_VM_CONTRACT")
  .replace('originalSha256: sha(original),', `wrapperSha256: ${JSON.stringify(wrapperSha256)}, originalSha256: sha(original),`)
  .replace('"Preserves existing full module URLs; does not unify GameEngine class/prototype identity"',
    '"Only two core imports use bare URLs; multiplayer graph still has two GameEngine and two AIEngine module identities"')
  .replace('"Import failures deliberately become request-scoped ERROR; original search/model errors retain exact payloads"',
    '"Original v6 and candidate preserve request-scoped import failures and exact model/search errors"')
  .replaceAll("import.meta.url", JSON.stringify(suiteUrl.href));
await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
