// Rebind the frozen runtime to isolated exact candidate probes, never application files.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const sha = value => createHash("sha256").update(value).digest("hex");
const bytes = await readFile(new URL("../../web前端/MultiplayerRuntime.js", import.meta.url));
assert.equal(sha(bytes), "f75b52b07bfded228413de9ff8f02259e6c0b393f7b29ee9f58f9cb9478c1914");
let source = bytes.toString().replaceAll('from "./', 'from "../../web前端/');
source = source.replace("import { fastPolicyCandidates, isolatedSearchEngine", "import { isolatedSearchEngine");
source = source.replace('import { MultiplayerRolloutAI } from "../../web前端/MultiplayerRollout.js";',
  'import { MultiplayerProbeRolloutAI as MultiplayerRolloutAI } from "./MultiplayerProbeRollout.generated.mjs";');
source = source.replace('new URL("./assets/research-ai/multiplayer-v1/",import.meta.url)',
  'new URL("../../web前端/assets/research-ai/multiplayer-v1/",import.meta.url)');
source = `// GENERATED ISOLATED EXPERIMENT from v4 Runtime ${sha(bytes)}.\n`
  + 'import { probePolicyCandidates as fastPolicyCandidates } from "./MultiplayerProbeCandidates.mjs";\n' + source;
await writeFile(new URL("./MultiplayerProbeRuntime.generated.mjs", import.meta.url), source, { flag:"wx" });
console.log(JSON.stringify({ status:"GENERATED_ISOLATED_PROBE_RUNTIME", inputSha256:sha(bytes), outputSha256:sha(source) }));
