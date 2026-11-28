import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";

const sourceRoot = new URL("../../../local_artifacts/parallel-performance-20261022-r2/baseline/web/", import.meta.url);
const target = new URL(".test-tmp/web-render-r2/", import.meta.url);
const baselineRenderer = await readFile(new URL("Renderer.js", sourceRoot));
const hash = value => createHash("sha256").update(value).digest("hex");
if (hash(baselineRenderer) !== "098137d623c5d3e9140f46ada435e7aa5fe083bbfb38b5c463e0d00fba1912a4") throw new Error("Unexpected R2 baseline Renderer");
const snapshots = await readFile(new URL(".test-tmp/web-render-cache/snapshots.json", import.meta.url));
if (hash(snapshots) !== "6774a0099ae988d0491b93adaa380bd297358a84d722b8c6660a0d01bbb8cedc") throw new Error("Unexpected frozen render fixtures");
const engine = await readFile(new URL("GameEngine.js", sourceRoot));
await mkdir(target, { recursive: true });
await writeFile(new URL("Renderer.mjs", target), baselineRenderer.toString("utf8").replace(/\.\/GameEngine\.js\?[^\"]+/, "./GameEngine.mjs"));
await writeFile(new URL("GameEngine.mjs", target), engine);
await writeFile(new URL("snapshots.json", target), snapshots);
console.log(JSON.stringify({ status: "BASELINE_READY", renderer: hash(baselineRenderer), engine: hash(engine), snapshots: hash(snapshots) }));
