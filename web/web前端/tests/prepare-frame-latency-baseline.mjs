import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

// Frozen pre-optimization rule engine; generated sources stay ignored/local.
const ref = "19221448d92798d88877b3b9a9c955c2da2a22bd";
const source = execFileSync("git", ["show", `${ref}:web/web前端/GameEngine.js`]);
const sha256 = createHash("sha256").update(source).digest("hex");
if (sha256 !== "513e0cbc99ec6d25614a4487b1ac1b5860a50b13af2472b7f5c79bcd2240c639") {
  throw new Error("Unexpected baseline engine bytes");
}
const directory = new URL(".test-tmp/frame-latency/", import.meta.url);
await mkdir(directory, { recursive: true });
await writeFile(new URL("GameEngine.mjs", directory), source);
console.log(JSON.stringify({ ref, sha256, status: "BASELINE_READY" }));
