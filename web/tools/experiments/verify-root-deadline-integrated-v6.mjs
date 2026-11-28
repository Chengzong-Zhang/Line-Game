// Use the saved scheduling suite against live integration, while its expected
// implementation remains the immutable v5 rollout file with a fixed hash.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const suiteUrl = new URL('./verify-root-deadline-v1.mjs',import.meta.url);
let source = await readFile(suiteUrl,'utf8');
const old = "import { MultiplayerRolloutAI as Candidate } from './MultiplayerRootDeadlineRollout.generated.mjs';";
assert(source.includes(old));
source = source.replace(old,"import { MultiplayerRolloutAI as Candidate } from '../../web前端/MultiplayerRollout.js';")
  .replace("const files = ['../../web前端/GameEngine.js',", "const files = ['../../web前端/AIEngine.js', '../../web前端/GameEngine.js',")
  .replace("'./MultiplayerRootDeadlineRollout.generated.mjs', './verify-root-deadline-v1.mjs'", "'../../web前端/MultiplayerRollout.js', './verify-root-deadline-v1.mjs', './verify-root-deadline-integrated-v6.mjs'")
  .replace('PASS_ROOT_DEADLINE_SCHEDULING','PASS_INTEGRATED_V6_ROOT_SCHEDULING_VS_FROZEN_V5')
  .replace(/from '(\.[^']*)'/g,(_,relative)=>`from ${JSON.stringify(new URL(relative,suiteUrl).href)}`)
  .replaceAll('import.meta.url',JSON.stringify(suiteUrl.href));
await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
