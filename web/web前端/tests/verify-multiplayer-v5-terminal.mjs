// Run the original minimax terminal assertions directly against minimax. The
// historical hard-runtime route now uses rollout and has different statistics.
// Retain every assertion and write a new receipt, never historical fixed paths.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
assert.ok(process.argv[2]);
const testUrl=new URL("./verify-multiplayer-terminal-deadline.mjs",import.meta.url);
let source=await readFile(testUrl,"utf8");
const originalSha256=sha(source),wrapperSha256=sha(await readFile(fileURLToPath(import.meta.url)));
const fixed='new URL("../../../docs/verification/multiplayer-20261022/terminal-deadline.json", import.meta.url)';
assert.ok(source.includes(fixed));
source=source.replace(fixed,`new URL(${JSON.stringify(pathToFileURL(resolve(process.argv[2])).href)})`)
  .replace('const {ai} = await loadMultiplayerRuntime("multiplayer-hard-v1", engine);',
    'const ai = new MultiplayerMinimaxAI({depth:Math.min(engine.playerCount+1,6),timeMs:650});')
  .replace(/from "(\.[^\"]*)"/g,(_,path)=>`from ${JSON.stringify(new URL(path,testUrl).href)}`)
  .replaceAll("import.meta.url",JSON.stringify(testUrl.href))
  .replace('node: process.version, sourceHashes,',`node: process.version, sourceHashes, testedRoute:"direct-minimax-original-terminal-contract", originalTestSha256:${JSON.stringify(originalSha256)}, wrapperSha256:${JSON.stringify(wrapperSha256)}, actualCommand:${JSON.stringify([process.execPath,...process.argv.slice(1)])},`)
  .replace('await writeFile(reportUrl, JSON.stringify(report, null, 2) + "\\n");',
    'await writeFile(reportUrl, JSON.stringify(report, null, 2) + "\\n", {flag:"wx"});');
const originalFetch=globalThis.fetch;
globalThis.fetch=async input=>new Response(await readFile(fileURLToPath(input instanceof URL?input:new URL(input))));
try{await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);}
finally{globalThis.fetch=originalFetch;}
