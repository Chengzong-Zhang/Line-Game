import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const root = new URL("../../../", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("docs/verification/territory-performance-20261022-r3/baseline.json", root), "utf8"));
const output = new URL(".test-tmp/performance-r3/baseline/", import.meta.url);
await mkdir(output, { recursive: true });
for (const entry of manifest.files) {
  const name = entry.path.split("/").at(-1);
  const bytes = await readFile(new URL(`local_artifacts/territory-performance-20261022-r3/baseline/web/${name}`, root));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), entry.sha256, `Frozen file changed: ${name}`);
  await writeFile(new URL(name, output), bytes);
}
console.log(JSON.stringify({ status: "ROUND3_BASELINE_READY", files: manifest.files.length }));
