import assert from "node:assert/strict";
import { compareDefensiveValues } from "../DefensiveTrainingTeacher.js";

// Freeze expectations before evaluating any of the abstract cases.
const EXPECTED = Object.freeze({
  sacrifice: Object.freeze({ teacherChoice: "retained", fullTreeChoice: "sacrifice" }),
  horizon: Object.freeze({ depthTwoChoice: "short_gain", fullTreeChoice: "setup" }),
  thirdParty: Object.freeze({ maxNChoice: "engage", paranoidChoice: "wait" }),
});
const cpuStarted = process.cpuUsage();

function paranoidRootChoice(actions) {
  return actions.reduce((best, candidate) => candidate.worstRootValue > best.worstRootValue ? candidate : best).name;
}

// Case 1: the actual teacher's vector comparator prefers retention, while the
// declared abstract full continuation has both replies lose after retention
// and both replies win after sacrifice. This tree is not a native game state.
const retained = [0, 0, 0, 0, 0, 0, 0, 4, 4];
const sacrifice = [0, -1, 0, -1, 0, 2, 5, 3, 8];
const teacherChoice = compareDefensiveValues(retained, sacrifice) > 0 ? "retained" : "sacrifice";
const sacrificeTree = [
  { name: "retained", opponentReplies: [{ rootWin: 0 }, { rootWin: 0 }] },
  { name: "sacrifice", opponentReplies: [{ rootWin: 1 }, { rootWin: 1 }] },
].map(action => ({ name: action.name, worstRootValue: Math.min(...action.opponentReplies.map(reply => reply.rootWin)) }));
const fullTreeChoice = paranoidRootChoice(sacrificeTree);
assert.deepEqual({ teacherChoice, fullTreeChoice }, EXPECTED.sacrifice);

// Case 2: shallow evaluator values a short gain at ply 2, while the explicitly
// declared six-ply terminal branch wins after setup and loses after short_gain.
const depthTwoLeafValues = Object.freeze({ setup: 0, short_gain: 5 });
const sixPlyTerminalValues = Object.freeze({ setup: { plies: 6, rootWin: 1 }, short_gain: { plies: 6, rootWin: 0 } });
const depthTwoChoice = Object.entries(depthTwoLeafValues).sort((a, b) => b[1] - a[1])[0][0];
const fullHorizonChoice = Object.entries(sixPlyTerminalValues).sort((a, b) => b[1].rootWin - a[1].rootWin)[0][0];
assert.deepEqual({ depthTwoChoice, fullTreeChoice: fullHorizonChoice }, EXPECTED.horizon);

// Case 3: explicit 1/k terminal utility. At B's node, Max-n maximizes B's
// component; paranoid backup minimizes A's component.
const wait = [1 / 3, 1 / 3, 1 / 3];
const coWin = [0.5, 0.5, 0];
const spiteCWin = [0, 0, 1];
const maxNResponse = coWin[1] > spiteCWin[1] ? coWin : spiteCWin;
const paranoidResponse = coWin[0] < spiteCWin[0] ? coWin : spiteCWin;
const maxNChoice = maxNResponse[0] > wait[0] ? "engage" : "wait";
const paranoidChoice = paranoidResponse[0] > wait[0] ? "engage" : "wait";
assert.deepEqual({ maxNChoice, paranoidChoice }, EXPECTED.thirdParty);

const cpu = process.cpuUsage(cpuStarted);
const cpuMicros = cpu.user + cpu.system;
assert.ok(cpuMicros < 2_000_000, `CPU budget exceeded: ${cpuMicros}us`);
console.log(JSON.stringify({
  expected: EXPECTED,
  actual: {
    sacrifice: { teacherChoice, fullTreeChoice, retained, sacrifice,
      fullTreeWorstRootValues: Object.fromEntries(sacrificeTree.map(action => [action.name, action.worstRootValue])) },
    horizon: { depthTwoChoice, fullTreeChoice: fullHorizonChoice, depthTwoLeafValues, sixPlyTerminalValues },
    thirdParty: { maxNChoice, paranoidChoice, wait, coWin, spiteCWin,
      maxNResponse, paranoidResponse },
  },
  cpuMicros,
  classification: "abstract-only; source method/comparator is real where explicitly named; no native LIFELINE reachability proof",
}));
