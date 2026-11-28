// Prepare isolated variants of frozen v5 sources. This performs no search and
// does not edit application modules. Each generated output is append-only.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const baseline={};
for(const [name,expected]of Object.entries({
  "GameEngine.js":"469b9c47377f47633589c29039ee849922ec525c17be859945209622586b8238",
  "MultiplayerSearch.js":"90f10d80fac4a8210d063eeecd0b48335bd9e80cf29df5f0c8ce1e91717195c5",
  "MultiplayerRollout.js":"7803eb76e9cb7ed35468af2ba0d9f18859ab07582091902045e5476a5372abbd",
  "MultiplayerRuntime.js":"f75b52b07bfded228413de9ff8f02259e6c0b393f7b29ee9f58f9cb9478c1914"})){
  const bytes=await readFile(new URL(`../../web前端/${name}`,import.meta.url));assert.equal(sha(bytes),expected);
  baseline[name]={source:bytes.toString(),sha256:expected};
}
const rebind=source=>source.replaceAll('from "./','from "../../web前端/');
const generated=[];
const write=async(name,source)=>{await writeFile(new URL(name,import.meta.url),source,{flag:"wx"});generated.push({name,sha256:sha(source)});};
const search=baseline["MultiplayerSearch.js"].source;
const begin=search.indexOf("export function multiplayerMetrics(engine) {"),end=search.indexOf("export function multiplayerMoveFeatures",begin);
assert.ok(begin>0&&end>begin);
const metricSearch='import { denseMultiplayerMetrics as multiplayerMetrics } from "./MultiplayerDenseMetrics.mjs";\n'
  +rebind(search.slice(0,begin)+"export { multiplayerMetrics };\n\n"+search.slice(end));
await write("MultiplayerDenseSearch.generated.mjs",metricSearch);
for(const [variant,dense,rootContext]of [["Dense",true,false],["RootContext",false,true],["Combined",true,true]]){
  let rollout=rebind(baseline["MultiplayerRollout.js"].source);
  if(dense)rollout=rollout.replace('from "../../web前端/MultiplayerSearch.js"','from "./MultiplayerDenseSearch.generated.mjs"');
  if(rootContext){
    const old='        const seen = new Set();\r\n        for (const move of completeLinearRanking ?? fallback) {';
    assert.ok(rollout.includes(old));
    rollout=rollout.replace(old,'        const seen = new Set();\r\n        const validationNodes = engine._getPlayerNodes(player), validationHashOrder = engine._getStateHashOrder();\r\n        for (const move of completeLinearRanking ?? fallback) {');
    const validation='engine._evaluateMove(move.point, player).legal';assert.ok(rollout.includes(validation));
    rollout=rollout.replace(validation,'engine._evaluateMove(move.point, player, validationNodes, validationHashOrder).legal');
  }
  await write(`Multiplayer${variant}Rollout.generated.mjs`,rollout);
  let runtime=rebind(baseline["MultiplayerRuntime.js"].source)
    .replace('from "../../web前端/MultiplayerRollout.js"',`from "./Multiplayer${variant}Rollout.generated.mjs"`)
    .replace('new URL("./assets/research-ai/multiplayer-v1/",import.meta.url)','new URL("../../web前端/assets/research-ai/multiplayer-v1/",import.meta.url)');
  if(dense)runtime=runtime.replace('from "../../web前端/MultiplayerSearch.js"','from "./MultiplayerDenseSearch.generated.mjs"');
  await write(`Multiplayer${variant}Runtime.generated.mjs`,runtime);
}
console.log(JSON.stringify({status:"PREPARED_UNTESTED_ISOLATED_EXACT_SPEED_VARIANTS",baseline:Object.fromEntries(Object.entries(baseline).map(([file,value])=>[file,value.sha256])),generated}));
