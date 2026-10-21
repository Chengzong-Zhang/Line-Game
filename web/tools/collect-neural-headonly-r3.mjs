// Collect compact evidence without changing any frozen experiment artifact.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const base = resolve(root, 'local_artifacts/neural-terminal-headonly-r3-20261021');
const output = resolve(root, 'docs/verification/neural-terminal-headonly-r3');
const sha = b => createHash('sha256').update(b).digest('hex');
const bytes = p => readFile(p);
const read = async p => JSON.parse(await bytes(p));
const optional = async p => { try { return await read(p); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
function unseal(value) { const { integrity, ...body } = value; assert.equal(integrity, sha(JSON.stringify(body))); return body; }
const budget = await read(resolve(base, 'arena-budget.json'));
const recovery = await read(resolve(base, 'checkout-recovery.json'));
const old = resolve(base, 'dev'), dev = resolve(base, 'dev-checkout-recovery');
const final = resolve(base, 'final'), verify = resolve(base, 'final-verification');
const oldCpBytes = await bytes(resolve(old, 'checkpoint.json')), oldCp = unseal(JSON.parse(oldCpBytes));
assert.equal(sha(oldCpBytes), recovery.checkpointSha256);
const devCp = unseal(await read(resolve(dev, 'checkpoint.json')));
assert.equal(devCp.identity, recovery.scientificIdentity);
assert.deepEqual(devCp.completed.slice(0, oldCp.completed.length), oldCp.completed);
for (const ref of oldCp.completed) {
  assert.equal(sha(await bytes(resolve(old, ref.path))), ref.sha256);
  assert.equal(sha(await bytes(resolve(dev, ref.path))), ref.sha256);
}
if (oldCp.current) {
  const resumed = await read(resolve(dev, `games/${oldCp.current.id}.json`));
  assert.deepEqual(resumed.actions.slice(0, oldCp.current.actions.length), oldCp.current.actions);
}
assert.equal(recovery.deadlineEpochMs, budget.deadlineEpochMs);
const finalCp = unseal(await read(resolve(final, 'checkpoint.json')));
const finalState = unseal(await read(resolve(final, 'supervisor-state.json')));
assert.notEqual(finalState.status, 'RUNNING', 'Wait for the final worker to stop');
assert.equal(finalState.worker_identity, finalCp.identity);
const verifyStateRaw = await optional(resolve(verify, 'supervisor-state.json'));
const verifyState = verifyStateRaw ? unseal(verifyStateRaw) : null;
assert.notEqual(verifyState?.status, 'RUNNING', 'Wait for the verifier to stop');
const assessment = await optional(resolve(final, 'confirmation-assessment.json'));
const assessmentExecution = await optional(resolve(final, 'assessment-execution.json'));
const verification = await optional(resolve(final, 'verification.json'));
const verificationExecution = await optional(resolve(verify, 'verification-execution.json'));
const freeze = await read(resolve(final, 'assessment-freeze.json'));
const complete = finalState.status === 'COMPLETE' && verifyState?.status === 'COMPLETE'
  && assessment?.status === 'PASS_CONFIRMATION_ASSESSMENT' && assessmentExecution?.exitCode === 0;
if (complete) {
  assert.equal(finalCp.completed.length, 120); assert.equal(finalCp.current, null);
  assert.equal(assessment.games, 120); assert.equal(assessment.modelCount, 2);
  assert.equal(assessment.arenaIdentity, finalCp.identity);
  assert.equal(verification.status, 'PASS_APPLICATION_SCREEN_REPLAY');
  assert.equal(verification.identity, finalCp.identity); assert.equal(verification.games, 120);
  assert.equal(verificationExecution.verifier_exit_code, 0);
  assert.equal(verificationExecution.arena_identity, finalCp.identity);
  assert.equal(verifyState.worker_identity, verificationExecution.identity);
  assert.equal(verificationExecution.verification_sha256, sha(await bytes(resolve(final, 'verification.json'))));
  assert.equal(assessmentExecution.assessmentSha256, sha(await bytes(resolve(final, 'confirmation-assessment.json'))));
  assert.equal(assessmentExecution.assessorSha256, freeze.assessmentSha256);
  assert.ok(finalState.updated_epoch_ms <= budget.deadlineEpochMs);
  assert.ok(verifyState.updated_epoch_ms <= budget.deadlineEpochMs);
  assert.ok(assessmentExecution.endedEpochMs <= budget.deadlineEpochMs);
  for (const [path, hash] of Object.entries(assessment.inputHashes)) assert.equal(sha(await bytes(path)), hash, path);
}
await mkdir(output, { recursive: true });
await writeFile(resolve(output, '.gitattributes'), '*.json -text\n', { flag: 'wx' });
const evidence = {};
async function copy(source, name, required = true) {
  let data; try { data = await bytes(source); } catch (e) { if (!required && e.code === 'ENOENT') return; throw e; }
  await writeFile(resolve(output, name), data, { flag: 'wx' });
  evidence[name] = { source: relative(root, source).replaceAll('\\', '/'), sha256: sha(data), bytes: data.length };
}
for (const [source, prefix, names] of [
  [base, '', ['arena-budget.json', 'checkout-recovery.json', 'checkout-byte-diagnosis.json']],
  [old, 'dev-original.', ['identity.json', 'supervisor-state.json']],
  [dev, 'dev.', ['identity.json', 'summary.json', 'verification.json', 'job.json', 'supervisor-state.json', 'absolute-deadline-exit.json']],
  [final, 'final.', ['identity.json', 'summary.json', 'verification.json', 'job.json', 'supervisor-state.json', 'absolute-deadline-exit.json',
    'selection-receipt.json', 'assessment-freeze.json', 'confirmation-assessment.json', 'assessment-execution.json']],
  [verify, 'final-verification.', ['job.json', 'supervisor-state.json', 'verification-execution.json', 'absolute-deadline-exit.json']],
]) for (const name of names) await copy(resolve(source, name), prefix + name, false);
const oldDocs = resolve(root, 'docs/verification/ai-improvement-round2-20261021');
for (const name of ['neural-terminal-r3-training-delivery.json', 'neural-terminal-r3-training-verification.json',
  'neural-terminal-r3-training-verification-execution.json', 'neural-terminal-r3-data-verification.json']) await copy(resolve(oldDocs, name), name);
const localDirs = await readdir(resolve(root, 'local_artifacts'));
for (const [prefix, name] of [['neural-headonly-assessment-tests-', 'assessment-tests.json'], ['neural-deadline-test-', 'deadline-test.json']]) {
  const candidates = localDirs.filter(p => p.startsWith(prefix)).sort().reverse();
  for (const candidate of candidates) {
    const path = resolve(root, 'local_artifacts', candidate, 'receipt.json'), report = await optional(path);
    if (report && (name !== 'assessment-tests.json' || report.source_hashes?.['web/tools/assess-neural-headonly-r3.mjs'] === freeze.assessmentSha256)) {
      await copy(path, name); break;
    }
  }
}
const summaries = { dev: await optional(resolve(dev, 'summary.json')), final: await optional(resolve(final, 'summary.json')) };
const receipt = {
  schema: 'lifeline-neural-headonly-r3-delivery-v1', createdUtc: new Date().toISOString(),
  status: complete ? 'COMPLETE_INDEPENDENTLY_VERIFIED' : 'INCOMPLETE_NO_PROMOTION',
  training: { routes: 2, updates: 240, stages: 6, sourceManifestSha256: freeze.sourceManifestSha256,
    scope: 'Prior frozen training and optimizer/RNG/export parity evidence copied unchanged; no training rerun.' },
  development: { plannedGames: 72, completedGames: devCp.completed.length, identity: devCp.identity,
    originalCompletedGamesPreserved: oldCp.completed.length, originalInFlightActionsPreserved: oldCp.current?.actions.length ?? 0 },
  final: { plannedGames: 120, completedGames: finalCp.completed.length, identity: finalCp.identity,
    supervisorStatus: finalState.status, verifierStatus: verifyState?.status ?? 'NOT_STARTED',
    terminalGames: summaries.final?.terminalGames ?? null, truncatedGames: summaries.final?.truncatedGames ?? null },
  selectedIds: freeze.selectedIds, eligibleModelIds: complete ? assessment.eligibleModelIds : [],
  models: complete ? assessment.models : null,
  budget: { ...budget, extended: false, assessmentEndedEpochMs: assessmentExecution?.endedEpochMs ?? null },
  defaultsChanged: false, deployed: false,
  limitations: ['Two-player application confirmation only; not the three-player search model.',
    'Scoped to sizes 5/7/9, the corresponding original parent models, and PUCT-16.',
    'Upstream verification rechecks first/middle neural policy decisions, not every policy decision.',
    'No browser latency, human-play, deployment or general-strength claim.'],
  evidence, collectorSha256: sha(await bytes(fileURLToPath(import.meta.url))),
};
await writeFile(resolve(output, 'delivery-receipt.json'), JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
const row = (r) => `| ${r.id.startsWith('padded-cnn') ? 'CNN' : 'Grid GNN'} | ${r.terminalGames}/${r.plannedGames} | ${r.meanScore?.toFixed(4) ?? '未完整'} | ${r.holm?.adjustedP?.toFixed(6) ?? '未核验'} | ${r.promotionPass ? '通过' : '不通过'} |`;
const report = `# 双人策略头第三轮：独立确认与交付记录\n\n状态：${receipt.status}。本轮没有替换网页默认模型，也没有部署。\n\n` +
  `已有两路线共 240 次更新、六个阶段模型的训练及独立复算证据保持原样。全新 DEV 完成 ${devCp.completed.length}/72 局，按固定规则两条路线均选择 s040；FINAL 完成 ${finalCp.completed.length}/120 局。\n\n` +
  (complete ? `独立核验重放 ${verification.actions} 个行动，复算 ${verification.sampledPolicyDecisions} 个首步/中间策略决定，所有汇总字段通过。\n\n| 路线 | 自然终局 | 平均得分 | Holm 校正 p | 晋级门 |\n|---|---:|---:|---:|---|\n${assessment.models.map(row).join('\n')}\n\n` :
    `最终监督状态为 ${finalState.status}，核验状态为 ${verifyState?.status ?? 'NOT_STARTED'}；证据不完整，不作晋级判定。\n\n`) +
  `DEV 曾因共享 checkout 瞬时移除协议文件而停止。恢复精确匹配原始科学身份和全部来源字节，在新目录沿用原 ${oldCp.completed.length} 局与在途 ${oldCp.current?.actions.length ?? 0} 步；旧 FATAL 目录保留。\n\n` +
  `总预算仍为 1800 秒，绝对截止 ${new Date(budget.deadlineEpochMs).toISOString()}，没有延长。绝对截止守卫测试只证明监督器终止后回收 worker 并保留已提交进度；不声称守卫自身崩溃恢复。\n\n` +
  `确认范围仅为双人 5/7/9 路、对应原父模型及 PUCT-16。Bootstrap 区间为描述性区间，晋级采用固定两项 Holm 门。没有真实人类或全对手棋力结论。\n\n` +
  `原始局面、逐步检查点和日志留在 local_artifacts；这里仅保存协议相关收据、摘要与哈希。确切命令及退出信息见 final-verification.verification-execution.json、final.assessment-execution.json 和各阶段监督收据。\n`;
await writeFile(resolve(output, 'RESULTS.md'), report, { flag: 'wx' });
console.log(JSON.stringify({ status: receipt.status, output, games: finalCp.completed.length, eligibleModelIds: receipt.eligibleModelIds }));
