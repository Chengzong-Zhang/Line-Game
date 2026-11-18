// Pure synthetic aggregation: no model inference, search, training or games.
import assert from 'node:assert/strict';
import { createNativePvMetricAccumulator } from '../../tools/compare-native-pv-fit-candidates-v1.mjs';

const aggregate = createNativePvMetricAccumulator();
const scores = value => ({ logits: [Math.log(3), 0], probabilities: [.75, .25], value });
const row = (actor, target_kind, policy_target, value_target) => ({ actor, target_kind, legal_mask: [true, true],
  policy_mask: policy_target !== null, policy_target, value_mask: value_target !== null, value_target });
aggregate.add(row('BLACK', 'native_search_policy-v1', [1, 0], null), scores(.8));
aggregate.add(row('WHITE', 'native_search_policy-v1', [0, 1], -1), scores(-.5));
aggregate.add(row('BLACK', 'native_terminal_value', null, 1), scores(.5));
aggregate.add(row('WHITE', 'native_terminal_value', null, 0), scores(-.25));
const metrics = aggregate.result(), total = metrics.overall;
assert.equal(total.rows, 4); assert.equal(total.policy_count, 2); assert.equal(total.value_count, 3);
assert.ok(Math.abs(total.policy_ce - (-Math.log(.75) - Math.log(.25)) / 2) < 1e-12);
assert.equal(total.target_entropy, 0); assert.equal(total.visit_mode_hits, 1);
assert.ok(Math.abs(total.value_mse - .1875) < 1e-12);
assert.ok(Math.abs(total.value_prediction_mean + 1 / 12) < 1e-12);
assert.equal(total.value_by_label['-1'].count, 1); assert.equal(total.value_by_label['1'].count, 1);
assert.equal(total.value_by_label['0'].count, 1);
assert.equal(metrics.by_actor.BLACK.rows, 2); assert.equal(metrics.by_actor.BLACK.value_count, 1);
assert.equal(metrics.by_kind['native_terminal_value'].policy_count, 0);
assert.equal(metrics.by_kind['native_terminal_value'].policy_ce, null);
assert.equal(metrics.by_actor_kind.WHITE['native_search_policy-v1'].value_count, 1);
const bad = createNativePvMetricAccumulator();
assert.throws(() => bad.add(row('BLACK', 'native_terminal_value', null, 2), scores(.5)), /value target/);
console.log(JSON.stringify({ status: 'PASS_MASK_AWARE_NATIVE_PV_AGGREGATION',
  scope: 'synthetic scores and masks only; no model inference or strength evidence' }));
