// One-time exact integration of the independently checked isolated probe.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const searchPath=new URL("../../web前端/MultiplayerSearch.js",import.meta.url);
const rolloutPath=new URL("../../web前端/MultiplayerRollout.js",import.meta.url);
const search=await readFile(searchPath),rollout=await readFile(rolloutPath);
const probe=await readFile(new URL("./MultiplayerProbeCandidates.mjs",import.meta.url));
const generated=await readFile(new URL("./MultiplayerProbeRollout.generated.mjs",import.meta.url));
assert.equal(sha(search),"56f70bc6996c67ff341114b1a204e0e8fa4ea719af0d536d824de0a825558cda");
assert.equal(sha(rollout),"5b949da8c06fe4791a07c06c68004c604b072291597931c000626b2979d5ee67");
assert.equal(sha(probe),"36722481f4c7005cf6d541e2a652575e55f72ad7e42b52f580e55f5b0a994a3e");
assert.equal(sha(generated),"af0ada8301fa247bc9428dde211d9ff9fa91d73c76a6b6de57eabb232d596cab");
const implementation=probe.toString();
const helper=implementation.slice(implementation.indexOf("const defaultFeatures"),implementation.indexOf("export class ProbeFastMultiplayerPolicy"))
  .replaceAll("visitProbePolicyCandidates","visitPolicyCandidates").replaceAll("probePolicyCandidates","fastPolicyCandidates");
let nextSearch=search.toString();
const begin=nextSearch.indexOf("export function fastPolicyCandidates"),end=nextSearch.indexOf("export function relativeUtility",begin);
assert.ok(begin>0&&end>begin);
nextSearch=nextSearch.slice(0,begin)+helper+nextSearch.slice(end);
const candidate=generated.toString(),actionsBegin=candidate.indexOf("    const policyActions = (score, ensureOne = false) => {"),
  actionsEnd=candidate.indexOf("    const canonicalCache = new Map();",actionsBegin);
let nextRollout=rollout.toString();
const oldBegin=nextRollout.indexOf("    const policyActions = (score, ensureOne = false) => {"),oldEnd=nextRollout.indexOf("    const canonicalCache = new Map();",oldBegin);
assert.ok(actionsBegin>0&&actionsEnd>actionsBegin&&oldBegin>0&&oldEnd>oldBegin);
nextRollout=nextRollout.slice(0,oldBegin)+candidate.slice(actionsBegin,actionsEnd).replaceAll("visitProbePolicyCandidates","visitPolicyCandidates")+nextRollout.slice(oldEnd);
nextRollout=nextRollout.replace("isolatedSearchEngine, potentialMoves, multiplayerMetrics, multiplayerMoveFeatures","isolatedSearchEngine, multiplayerMetrics, visitPolicyCandidates");
await writeFile(searchPath,nextSearch);await writeFile(rolloutPath,nextRollout);
console.log(JSON.stringify({status:"INTEGRATED_EXACT_PROBE_V5_PENDING_REGRESSION",Search:sha(nextSearch),Rollout:sha(nextRollout)}));
