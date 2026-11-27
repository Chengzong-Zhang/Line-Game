// Observation only: record real controls, controller transitions and this
// game's named local save. No synthetic input, search or storage mutation.
export function observeApplicationLifecycle({ GameController, serializeEngineState, rows, workers }) {
  const storageKey = 'lifeline-local-game-session-v1';
  const controls = [], transitions = [], observerErrors = [];
  let controller = null;
  const copy = value => {
    // Vue can supply a Proxy as settings. JSON reads its public data without
    // requiring a structured-cloneable object or changing the original call.
    try { return JSON.parse(JSON.stringify(value)); }
    catch (error) { observerErrors.push(String(error.message)); return null; }
  };
  const session = () => {
    try { const raw = localStorage.getItem(storageKey); return raw === null ? null : JSON.parse(raw); }
    catch (error) { observerErrors.push(String(error.message)); return null; }
  };
  const state = instance => {
    try { return instance?.engine ? serializeEngineState(instance.engine) : null; }
    catch (error) { observerErrors.push(String(error.message)); return null; }
  };
  const pending = () => rows.filter(row => !row.result && !row.error && !row.cancelled)
    .map(row => ({ workerId: row.workerId, requestId: row.request.requestId }));
  const initialSession = session();
  const navigationType = performance.getEntriesByType('navigation')[0]?.type ?? null;
  for (const type of ['click', 'change']) document.addEventListener(type, event => {
    const target = event.target instanceof Element ? event.target.closest('#app button, #app input, #app select') : null;
    if (!target) return;
    controls.push({ id: controls.length + 1, type, trusted: event.isTrusted, atMs: performance.now(),
      tag: target.tagName, elementId: target.id, text: target.textContent.trim().slice(0, 200),
      value: 'value' in target ? target.value : null, checked: 'checked' in target ? target.checked : null,
      pending: pending(), state: state(controller), session: session() });
  }, true);
  for (const method of ['restoreMatchState', 'resetGame', 'setGameConfig', '_applyMove', 'skipTurn']) {
    const original = GameController.prototype[method];
    if (typeof original !== 'function') throw new Error('Missing lifecycle method ' + method);
    GameController.prototype[method] = function(...args) {
      controller = this;
      const transition = { id: transitions.length + 1, method, atMs: performance.now(),
        recentControlId: controls.at(-1)?.id ?? null, pending: pending(), before: state(this), args: copy(args) };
      transitions.push(transition);
      try { const result = original.apply(this, args); transition.success = result?.success ?? null; return result; }
      catch (error) { transition.error = String(error.message); throw error; }
      finally { transition.after = state(this); transition.finishedMs = performance.now(); }
    };
  }
  return { captureReport() {
    return { schema: 'lifeline-actual-application-lifecycle-observer-v1', navigationType, initialSession,
      finalSession: session(), finalState: state(controller), controls: structuredClone(controls),
      transitions: structuredClone(transitions), observerErrors: [...observerErrors],
      activeWorkers: workers.filter(worker => worker.terminatedMs === null).map(worker => worker.id),
      limits: ['Control records are real DOM events; recentControlId records temporal association, not an injected operation.',
        'Only the named local game save is read. Reload identity and restored actions require independent replay.',
        'The observer does not decide when to pause, resume, reset, undo, reload or play.'] };
  } };
}
