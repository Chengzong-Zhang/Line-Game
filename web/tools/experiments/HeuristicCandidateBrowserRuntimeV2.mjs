// Served only at the isolated MultiplayerRuntime.js URL. Product routing and
// the original AIWorker bytes are untouched by this experiment adapter.
export { createMediumRuntime } from './MultiplayerRuntime.oracle.js';
import { createMultiplayerModel } from './MultiplayerModel.js';
import { loadHeuristicCandidateRuntime } from '../tools/experiments/MultiplayerHeuristicCandidateRuntimeV2.mjs';

const MODEL_ID = 'multiplayer-ultimate-heuristic-unqualified-v2-experiment';
const check = (value, message) => { if (!value) throw new Error(message); };
const hash = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
  .map(value => value.toString(16).padStart(2,'0')).join('');
let packagePromise;
async function loadPackage() {
  if (!packagePromise) packagePromise = (async () => {
    const get = async url => { const response = await fetch(url, { cache: 'no-store' }); check(response.ok, 'Candidate resource unavailable'); return response; };
    const context = await (await get('/__candidate/context')).json();
    check(context.modelId === MODEL_ID && context.candidateIdentity.candidateOnly === true
      && context.candidateIdentity.productionPromoted === false, 'Wrong isolated candidate context');
    const manifestBytes = await (await get('/candidate/manifest.json')).arrayBuffer();
    check(await hash(manifestBytes) === context.candidateIdentity.outputManifestSha256, 'Candidate manifest bytes changed');
    const manifest = JSON.parse(new TextDecoder().decode(manifestBytes));
    check(manifest.models?.length === 1, 'Expected one candidate model');
    const spec = manifest.models[0];
    check(/^[-a-z\d]+\.f32$/.test(spec.asset) && spec.asset_sha256 === context.candidateIdentity.assetSha256,
      'Candidate asset identity changed');
    const bytes = await (await get('/candidate/' + spec.asset)).arrayBuffer();
    check(await hash(bytes) === context.candidateIdentity.assetSha256, 'Candidate weight bytes changed');
    return { context, model: createMultiplayerModel(spec, bytes) };
  })();
  return packagePromise;
}
export async function loadMultiplayerRuntime(id, engine) {
  check(id === MODEL_ID, 'The isolated browser accepts only the exact heuristic candidate experiment');
  const { context, model } = await loadPackage();
  return loadHeuristicCandidateRuntime(engine, { model, candidateIdentity: context.candidateIdentity,
    experimentIdentity: context.experimentIdentity, variant: 'heuristic' });
}
