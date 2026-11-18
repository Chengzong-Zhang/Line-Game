import { serializeEngineState } from '../../web前端/AIStateProtocol.js';

// The caller suppresses feedback/persistence while this synchronous tentative
// action runs. Failed or late work is replayed back to its exact original rule
// state before control returns to the event loop.
export function applyTimedLabAction({ controller, actions, settings, point, deadline, now, isCurrent, setRestoring, commit }) {
  if (!(Number.isFinite(deadline) && now() < deadline && isCurrent())) throw Error('Action deadline expired');
  const before = JSON.stringify(serializeEngineState(controller.engine));
  const savedActions = structuredClone(actions), actor = controller.engine.currentPlayer;
  const converted = savedActions.map(row => row.type === 'skip'
    ? { type:'player_skip' } : { type:'player_move', point:[...row.point] });
  setRestoring(true);
  try {
    const result = point === null ? controller.skipTurn() : controller.applyRemoteMove(point);
    if (!result?.success) throw Error('Native action rejected');
    if (!(now() < deadline && isCurrent())) throw Error('Action deadline expired');
    commit({ actor, result });
    if (!(now() < deadline && isCurrent())) throw Error('Action deadline expired');
    return result;
  } catch (error) {
    actions.splice(0, actions.length, ...savedActions);
    try {
      const restored = controller.restoreMatchState({ settings, actions:converted });
      if (!restored?.success || JSON.stringify(serializeEngineState(controller.engine)) !== before)
        throw Error('Restored state differs from the pre-action state');
    } catch (rollbackError) {
      const failure = new Error('Unable to restore the complete pre-action state', { cause:rollbackError });
      failure.code = 'LAB_ROLLBACK_FAILED';
      throw failure;
    }
    throw error;
  } finally { setRestoring(false); }
}
