// Prepare only; does not start an arena, model fit, or supervisor.
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { isAbsolute, resolve } from 'node:path';
import { GameEngine } from '../web前端/GameEngine.js';
import { serializeEngineState } from '../web前端/AIStateProtocol.js';
import { prepareRelationAssets } from './relation-arena-adapter-20261118.mjs';

const args = process.argv.slice(2);
function option(name) {
  const index = args.indexOf(name), value = args[index + 1];
  if (index < 0 || !value || !isAbsolute(value)) throw Error(`Required absolute ${name}`);
  return resolve(value);
}
const profile = { strategy: 'relation-policy-g11-v1', timeLimitMs: 10000,
  candidatePath: option('--candidate'), fitReceiptPath: option('--fit-receipt'),
  datasetManifestPath: option('--dataset-manifest'), pythonPath: option('--python') };
const settings = { gridSize: 11, playerCount: 2, boardShape: 'triangle', rulesVersion: 'territory-v3',
  rootMode: 'classic', deferTerritoryUpdates: true, protectionRule: 'duel-first-unprotected-v1' };
const opening = (id, black, white) => ({ id, actions: [{ type: 'move', actor: 'BLACK', point: black },
  { type: 'move', actor: 'WHITE', point: white }] });
const openings = [opening('c', [0, 1], [9, 1]), opening('d', [0, 2], [8, 2])];
const profiles = [profile, { strategy: 'minimax', depth: 3, timeLimitMs: 5000 },
  { strategy: 'model-free', modelId: 'gail-all-sizes', timeLimitMs: 5000 },
  { strategy: 'greedy', timeLimitMs: 5000 },
  { strategy: 'mcts', simulations: 200, rolloutDepth: 24, seed: 20261118, timeLimitMs: 5000 }];
const schedule = openings.flatMap(item => [1, 2, 3, 4].flatMap(opponent => [[0, opponent], [opponent, 0]]
  .map(([black, white]) => ({ id: `opening-${item.id}-black-${black}-white-${white}`,
    openingId: item.id, blackProfileIndex: black, whiteProfileIndex: white }))));
const config = { schema: 'lifeline-baseline-arena-v5-relation',
  description: 'development evaluation draft; not blind testing, strength verification or product admission',
  settings, profiles, timeoutMs: 10000, maxPlies: 200, openings, schedule };
const sha = value => createHash('sha256').update(value).digest('hex');
const digest = value => sha(JSON.stringify(value));
const base = resolve('working/tmp/high-level-ai-20261117/arena');
await mkdir(base, { recursive: true });
const directory = await mkdtemp(resolve(base, 'relation-development-plan-'));
const checks = [];
for (const item of openings) {
  const engine = new GameEngine(settings); engine._isReplayingBatch = true;
  const steps = []; let error = null;
  for (const action of item.actions) {
    if (engine.gameOver || engine.currentPlayer !== action.actor) { error = 'unexpected actor or terminal state'; break; }
    const before = digest(serializeEngineState(engine));
    const result = engine.playMove(action.point);
    steps.push({ action, before, success: !!result?.success,
      reason: result?.error ?? result?.reason ?? null, after: digest(serializeEngineState(engine)) });
    if (!result?.success) { error = 'illegal opening action'; break; }
  }
  if (!error && engine.gameOver) error = 'terminal opening';
  checks.push({ id: item.id, steps, stateHash: digest(serializeEngineState(engine)), error });
}
await writeFile(resolve(directory, 'opening-check.json'), JSON.stringify({ schema: 'relation-development-opening-check-v1',
  status: checks.some(item => item.error) ? 'INVALID_OPENING' : 'OPENINGS_REPLAYED', settings, checks }, null, 2) + '\n', { flag: 'wx' });
if (checks.some(item => item.error)) throw Error(`Opening replay failed; see ${directory}`);
if (checks[0].stateHash === checks[1].stateHash) throw Error(`Duplicate opening state; see ${directory}`);
const assets = await prepareRelationAssets(config);
const bytes = Buffer.from(JSON.stringify(config, null, 2) + '\n');
await writeFile(resolve(directory, 'config.json'), bytes, { flag: 'wx' });
await writeFile(resolve(directory, 'plan.json'), JSON.stringify({ schema: 'relation-development-plan-v1',
  status: 'DRAFT_NOT_FROZEN', configSha256: sha(bytes), openings: checks,
  candidate: assets.byProfile[0], sourceHashes: assets.sourceHashes,
  limits: ['Development evaluation, not blind testing or strength admission.',
    'Requires g11 JS/Python parity, interruption/recovery validation and independent review before execution.',
    'Terminal, truncated and failed games must remain separate.'] }, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ directory, status: 'DRAFT_NOT_FROZEN', games: schedule.length, configSha256: sha(bytes) }));
