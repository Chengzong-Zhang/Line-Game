// Generates an isolated comparison module; never edits the application source.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const input = new URL("../../web前端/MultiplayerRollout.js", import.meta.url);
const output = new URL("./MultiplayerProbeRollout.generated.mjs", import.meta.url);
const bytes = await readFile(input), sha = value => createHash("sha256").update(value).digest("hex");
assert.equal(sha(bytes), "5b949da8c06fe4791a07c06c68004c604b072291597931c000626b2979d5ee67", "v4 input must remain frozen");
let source = bytes.toString().replaceAll('from "./', 'from "../../web前端/');
source = `// GENERATED ISOLATED EXPERIMENT from v4 Rollout ${sha(bytes)}.\n`
  + 'import { visitProbePolicyCandidates } from "./MultiplayerProbeCandidates.mjs";\n' + source;
source = source.replace("export class MultiplayerRolloutAI", "export class MultiplayerProbeRolloutAI");
const begin = source.indexOf("    const policyActions = (score, ensureOne = false) => {"), end = source.indexOf("    const canonicalCache = new Map();", begin);
assert.ok(begin > 0 && end > begin);
source = source.slice(0, begin) + `    const policyActions = (score, ensureOne = false) => {
      const actor = engine.currentPlayer, candidates = [];
      visitProbePolicyCandidates(engine, actor, candidate => {
        const value = score(candidate.features), point = candidate.point;
        if (!Number.isFinite(value)) throw new Error("Nonfinite rollout policy score");
        candidates.push({ point, baseScore: value });
        if (ensureOne && (!fallback.length || value > fallback[0].score
          || (value === fallback[0].score && order({ point }, fallback[0]) < 0)))
          fallback = [{ type: "move", point: [...point], score: value, baseScore: value, visits: 1 }];
      }, { beforeCandidate: () => {
        if (!ensureOne || candidates.length) check();
        stats.policyCandidates++;
      } });
      return candidates.sort((a, b) => b.baseScore - a.baseScore || order(a, b));
    };
` + source.slice(end);
await writeFile(output, source, { flag: "wx" });
console.log(JSON.stringify({ status: "GENERATED_ISOLATED_PROBE_ROLLOUT", inputSha256: sha(bytes), outputSha256: sha(source) }));
