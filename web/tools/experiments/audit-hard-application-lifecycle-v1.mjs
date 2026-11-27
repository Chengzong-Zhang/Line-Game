// Independent native replay for the supplemental real-control observations.
// No UI, Worker, search policy or observer module is imported by this auditor.
import assert from 'node:assert/strict';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const [rootName, outName, coreAuditName] = process.argv.slice(2);
assert(rootName && outName && coreAuditName);
const root = resolve(rootName), sha = bytes => createHash('sha256').update(bytes).digest('hex');
const plain = async path => JSON.parse(await readFile(path));
const { integrity, ...prep } = await plain(resolve(root, 'preparation.json'));
assert.equal(integrity, sha(JSON.stringify(prep)));
for (const row of prep.sources) assert.equal(sha(await readFile(row.path)), row.sha256);
const core = await plain(resolve(coreAuditName));
assert.equal(core.preparationIdentity, integrity);
assert(['PASS_APPLICATION_GAME_REPLAY_AND_REQUIRED_COVERAGE', 'PASS_RECORDED_APPLICATION_REPLAY_COVERAGE_INCOMPLETE'].includes(core.status));
const source = name => prep.sources.find(row => row.name === 'frozen/web/web前端/' + name).path;
const [{ GameEngine }, { serializeEngineState, deserializeEngineEdges }, { restoreState }] = await Promise.all([
  import(pathToFileURL(source('GameEngine.js'))), import(pathToFileURL(source('AIStateProtocol.js'))), import(pathToFileURL(source('AIEngine.js'))),
]);
const fromState = state => {
  const engine = new GameEngine({ ...state, deferTerritoryUpdates: true });
  restoreState(engine, { ...state, grid: new Map(state.gridEntries), edges: deserializeEngineEdges(state, engine.activePlayers),
    historyHashes: new Set(state.historyHashes), resignedPlayers: new Set(state.resignedPlayers), cachedTerritories: engine.cachedTerritories });
  engine._isReplayingBatch = true; return engine;
};
const replay = (settings, actions, expected) => {
  const engine = new GameEngine({ ...settings, deferTerritoryUpdates: true });
  const result = engine.replayBatch(candidate => {
    for (const action of actions) {
      const result = action.type === 'player_move' ? candidate.playMove(action.point)
        : action.type === 'player_skip' ? candidate.skipTurn()
          : action.type === 'player_resign' ? candidate.resignPlayer(action.color) : null;
      assert(result?.success, 'Invalid recorded restoration action');
    }
    return { success: true };
  });
  assert(result.success); assert.deepEqual(serializeEngineState(engine), expected);
};
const reports = [], pages = new Map();
for (const name of (await readdir(resolve(root, 'game-reports'))).filter(name => name.endsWith('.json')).sort()) {
  const path = resolve(root, 'game-reports', name), report = await plain(path);
  assert.equal(report.preparationIdentity, integrity);
  assert.equal(report.status, 'PASS_ACTUAL_APPLICATION_REQUESTS_CANCELLATION_AND_REPLAYED_MOVES');
  assert.equal(report.lifecycle?.schema, 'lifeline-actual-application-lifecycle-observer-v1');
  assert.deepEqual(report.lifecycle.observerErrors, []); assert.deepEqual(report.lifecycle.activeWorkers, []);
  const previous = pages.get(report.startedAt);
  if (previous) {
    assert.deepEqual(report.lifecycle.controls.slice(0, previous.lifecycle.controls.length), previous.lifecycle.controls);
    assert.deepEqual(report.lifecycle.transitions.slice(0, previous.lifecycle.transitions.length), previous.lifecycle.transitions);
  }
  pages.set(report.startedAt, report);
  reports.push({ path, sha256: sha(await readFile(path)), page: report.startedAt });
}
assert(reports.length);
const coverage = { nativeHumanHardApplied: false, pauseThenResumeApplied: false, pendingUndoCancelledAndReplayed: false,
  pendingSameContextRestartCancelledAndApplied: false, pageReloadRestoredSavedMatchAndApplied: false };
let verifiedTransitions = 0;
const sessionIdentity = session => session ? JSON.stringify([session.settings, session.actions, session.match?.players, session.match?.undo]) : null;
const sameContext = (a, b) => a && b && ['playerCount', 'boardShape', 'gridSize', 'rulesVersion'].every(key => a[key] === b[key]);
for (const report of pages.values()) {
  const { lifecycle: life, rows } = report;
  const cancelled = control => control.pending.length > 0 && control.pending.every(ref => rows.some(row =>
    row.workerId === ref.workerId && row.request.requestId === ref.requestId && row.cancelled && !row.application));
  const laterApplied = time => rows.some(row => row.application && row.sentMs > time);
  for (const transition of life.transitions) {
    assert(!transition.error); assert(transition.finishedMs >= transition.atMs);
    if (transition.method === 'restoreMatchState' && transition.success) {
      replay(transition.args[0].settings, transition.args[0].actions ?? [], transition.after); verifiedTransitions++;
    } else if (['resetGame', 'setGameConfig'].includes(transition.method) && transition.after.turnCount === 0) {
      replay(transition.after, [], transition.after); verifiedTransitions++;
    } else if (['_applyMove', 'skipTurn'].includes(transition.method) && transition.success) {
      const engine = fromState(transition.before);
      assert((transition.method === '_applyMove' ? engine.playMove(transition.args[0]) : engine.skipTurn()).success);
      assert.deepEqual(serializeEngineState(engine), transition.after); verifiedTransitions++;
    }
  }
  for (const control of life.controls.filter(control => control.type === 'click' && control.trusted)) {
    const associated = life.transitions.filter(transition => transition.recentControlId === control.id && transition.atMs >= control.atMs);
    if (/暂停\s*AI|Pause\s*AI/i.test(control.text) && cancelled(control)) {
      const resume = life.controls.find(item => item.type === 'click' && item.trusted && item.atMs > control.atMs && /继续\s*AI|Resume\s*AI/i.test(item.text));
      if (resume && laterApplied(resume.atMs)) coverage.pauseThenResumeApplied = true;
    }
    if (/悔棋|Undo/i.test(control.text) && cancelled(control) && associated.some(transition =>
      transition.method === 'restoreMatchState' && transition.success && transition.after.turnCount < transition.before.turnCount
      && laterApplied(transition.finishedMs)))
      coverage.pendingUndoCancelledAndReplayed = true;
    if (/重置棋盘|开始对局|Reset|Start/i.test(control.text) && cancelled(control) && associated.some(transition =>
      ['resetGame', 'setGameConfig'].includes(transition.method) && sameContext(transition.before, transition.after)
      && transition.after.turnCount === 0 && laterApplied(transition.finishedMs)))
      coverage.pendingSameContextRestartCancelledAndApplied = true;
  }
  const playerChoices = life.finalSession?.match?.players;
  if (playerChoices && Object.values(playerChoices).some(player => player.choice === 'human')
    && rows.some(row => row.application && row.request.modelId === 'multiplayer-hard-v1'
      && row.request.serializedState.playerCount >= 3
      && row.request.serializedState.boardShape === (row.request.serializedState.playerCount === 3 ? 'triangle' : 'hexagon'))
    && life.transitions.some(transition => transition.method === '_applyMove' && transition.success
      && playerChoices[transition.before.currentPlayer]?.choice === 'human'
      && !rows.some(row => row.application && row.application.atMs >= transition.atMs
        && row.application.atMs <= transition.finishedMs))) coverage.nativeHumanHardApplied = true;
  if (life.navigationType === 'reload' && life.initialSession) {
    const before = [...pages.values()].filter(page => page.startedAt < report.startedAt).sort((a, b) => b.startedAt - a.startedAt)
      .find(page => sessionIdentity(page.lifecycle.finalSession) === sessionIdentity(life.initialSession));
    const restore = life.transitions.find(transition => transition.method === 'restoreMatchState' && transition.success
      && sameContext(transition.args[0].settings, life.initialSession.settings)
      && transition.args[0].settings.startPlayer === life.initialSession.settings.startPlayer
      && JSON.stringify(transition.args[0].actions) === JSON.stringify(life.initialSession.actions));
    if (before && restore && laterApplied(restore.finishedMs)
      && JSON.stringify(life.finalSession?.match?.players) === JSON.stringify(life.initialSession.match?.players))
      coverage.pageReloadRestoredSavedMatchAndApplied = true;
  }
}
const complete = Object.values(coverage).every(Boolean);
const result = { schema: 'lifeline-actual-application-lifecycle-independent-v1',
  status: complete ? 'PASS_APPLICATION_LIFECYCLE_EXTENSION' : 'PASS_RECORDED_LIFECYCLE_REPLAY_COVERAGE_INCOMPLETE',
  preparationIdentity: integrity, bundleSha256: prep.bundleSha256, coverage, verifiedTransitions, pages: pages.size, rawReports: reports,
  coreReplayAudit: { path: resolve(coreAuditName), sha256: sha(await readFile(resolve(coreAuditName))), status: core.status },
  command: process.argv, auditorSha256: sha(await readFile(fileURLToPath(import.meta.url))),
  limits: ['Supplemental real controls and state replay only; missing coverage remains explicit.',
    'Same-context restart and undo require a request pending at the trusted click, its recorded cancellation, and independent native replay.',
    'Reload requires the same saved match across two page lifetimes, restoration and a later applied request; no universal latency or strength claim.'] };
await writeFile(resolve(outName), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: result.status, coverage, verifiedTransitions, pages: pages.size }));
