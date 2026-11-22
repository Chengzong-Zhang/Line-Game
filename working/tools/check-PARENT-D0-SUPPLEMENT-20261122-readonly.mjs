import assert from 'node:assert/strict';import {resolve} from 'node:path';import {validatePrepared} from './run-PARENT-D0-SUPPLEMENT-20261122-checked.mjs';
const b=resolve('working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000/parent-d0-supplement-20261122/binding.json'),h='1a8c0a7bd42a8c18efaadd4cc79e36e97ecc9cbc2f724b0e1d55068e8b54f9ac';
await assert.rejects(()=>validatePrepared(b,h,'a',1795365000000));
await assert.rejects(()=>validatePrepared(b,'0'.repeat(64),'a'));
await assert.rejects(()=>validatePrepared(b,h,'z'));
await assert.rejects(()=>validatePrepared(b,h,'a'),/Primary audit failed|COMPLETE_RULE_REPLAY_NOT_ADMISSION/);
console.log('GATE_FAIL_CLOSED_PASS 4; original incomplete; no receipt or worker');


