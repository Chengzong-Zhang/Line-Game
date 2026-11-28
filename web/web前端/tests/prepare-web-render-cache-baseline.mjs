import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";

const sourceRoot = new URL("../../../local_artifacts/parallel-performance-20261022/baseline/web/", import.meta.url);
const target = new URL(".test-tmp/web-render-cache/", import.meta.url);
const expected = {
  "Renderer.js": "4c75fcd31eef9c4190f1b23687f1db6c2c8bef1217dac83c4afdd10a9b6714f4",
  "GameEngine.js": "cd2409dd18d29c81cc6cb092d9b1b65d5cdb1561eddef4e3018abfe79ed4d6bb",
};
await mkdir(target, { recursive: true });
for (const [name, hash] of Object.entries(expected)) {
  const bytes = await readFile(new URL(name, sourceRoot));
  if (createHash("sha256").update(bytes).digest("hex") !== hash) throw new Error(`Frozen baseline changed: ${name}`);
  await writeFile(new URL(name.replace(".js", ".mjs"), target), bytes.toString("utf8").replace(/\.\/GameEngine\.js\?[^\"]+/, "./GameEngine.mjs"));
}
const fixtures = await readFile(new URL("territory-render-fixtures.mjs", import.meta.url), "utf8");
await writeFile(new URL("RenderFixtures.mjs", target), fixtures.replace(/\.\.\/GameEngine\.js\?[^\"]+/, "./GameEngine.mjs"));
await writeFile(new URL("territory-v2-fixtures.mjs", target), await readFile(new URL("territory-v2-fixtures.mjs", import.meta.url)));
const { RENDER_CASES, makeRenderFixture } = await import(new URL("RenderFixtures.mjs", target));
const cases = [];
for (const spec of RENDER_CASES) {
  const { engine, actions } = makeRenderFixture(spec);
  engine._updateTerritories();
  const snapshot = engine.getSnapshot();
  cases.push({ name: spec.name, plies: actions.length, snapshot });
}
await writeFile(new URL("snapshots.json", target), JSON.stringify(cases));
console.log(JSON.stringify({ status: "BASELINE_READY", sha256: expected, cases: cases.length }));
