import assert from 'node:assert/strict';
await import('../TopologyGameEngine.js');
const noop = () => {};
const watchers = [];
globalThis.localStorage = { getItem: () => null, setItem: noop, removeItem: noop };
globalThis.location = new URL('http://localhost:8876/');
globalThis.document = { body: { classList: { add: noop, remove: noop, toggle: noop } } };
globalThis.addEventListener = noop;
globalThis.removeEventListener = noop;
globalThis.fetch = async () => ({ ok: false });
globalThis.Vue = {
  ref: value => ({ value }), shallowRef: value => ({ value }),
  computed: read => ({ get value() { return read(); } }),
  watch: (source, callback) => { watchers.push({ source, callback }); },
  nextTick: async () => {}, onMounted: noop, onBeforeUnmount: noop,
};
globalThis.Worker = class { postMessage() {} terminate() {} };
const { default: App } = await import('../OnlineApp.js');
const app = App.setup();
app.language.value = 'zh';
app.actionFeedback.value = '旧操作提示';
app.actionFeedbackTone.value = 'error';
app.localGameResumeNotice.value = '已恢复棋局';
app.localGameActions.value = [{ type: 'move', player: 'BLACK', point: [1,1] }];
const match = structuredClone({ state: app.gameState.value, actions: app.localGameActions.value });
app.language.value = 'en';
for (const watcher of watchers.filter(w => w.source === app.language)) await watcher.callback('en', 'zh');
assert.equal(app.actionFeedback.value, '');
assert.equal(app.actionFeedbackTone.value, 'neutral');
assert.equal(app.localGameResumeNotice.value, '');
assert.deepEqual({ state: app.gameState.value, actions: app.localGameActions.value }, match);
console.log('PASS: language change clears transient notices without changing the match');
