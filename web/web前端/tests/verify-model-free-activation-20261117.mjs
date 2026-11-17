import assert from "node:assert/strict";
import { GameEngine } from "../GameEngine.js";
import { createModelFreeModel, ModelFreeAI } from "../ModelFreeAI.js";
import { serializeEngineState } from "../AIStateProtocol.js";

const engine = new GameEngine({
  gridSize: 11,
  playerCount: 2,
  boardShape: "triangle",
  rulesVersion: "territory-v3",
  rootMode: "classic",
  deferTerritoryUpdates: true,
});
const selectedPoint = engine.getLegalMoves()[0].point;
const selectedIndex = engine._keyToIdx.get(selectedPoint.join(","));
const stateBefore = JSON.stringify(serializeEngineState(engine));

function syntheticModel(family) {
  const first = family === "dqn" ? "layers.0" : "body.0";
  const second = family === "dqn" ? "layers.2" : "body.2";
  const head = family === "dqn" ? "layers.4" : family === "sac" ? "head" : "policy";
  const shapes = [
    [`${first}.weight`, [512, 842]],
    [`${first}.bias`, [512]],
    [`${second}.weight`, [512, 512]],
    [`${second}.bias`, [512]],
    [`${head}.weight`, [121, 512]],
    [`${head}.bias`, [121]],
  ];
  let offset = 0;
  const tensors = shapes.map(([name, shape]) => {
    const length = shape.reduce((product, size) => product * size, 1);
    const tensor = { name, shape, offset, length };
    offset += length;
    return tensor;
  });
  const values = new Float32Array(offset);
  const findOffset = (name) => tensors.find((tensor) => tensor.name === name).offset;
  // The negative first hidden unit distinguishes both activation layers.
  values[findOffset(`${first}.bias`)] = -1;
  values[findOffset(`${second}.weight`)] = 1;
  values[findOffset(`${second}.bias`)] = 0.25;
  values[findOffset(`${head}.weight`) + selectedIndex * 512] = 1;
  const spec = {
    id: `activation-regression-${family}`,
    model_family: family,
    float_count: values.length,
    tensors,
  };
  return { spec, values, model: createModelFreeModel(spec, values.buffer) };
}

const results = [];
for (const family of ["dqn", "ppo", "sac", "gail", "gan"]) {
  const { model } = syntheticModel(family);
  const usesTanh = ["ppo", "gail", "gan"].includes(family);
  const firstHidden = usesTanh ? Math.fround(Math.tanh(-1)) : 0;
  const secondInput = Math.fround(firstHidden + 0.25);
  const hidden = usesTanh ? Math.fround(Math.tanh(secondInput)) : secondInput;
  const state = new Float32Array(842);
  const logits = model.logits(state);
  assert.ok(Math.abs(logits[selectedIndex] - hidden) < 1e-7, `${family} activation`);
  for (let index = 0; index < logits.length; index++) {
    if (index !== selectedIndex) assert.equal(logits[index], 0);
  }

  const evaluation = model.evaluate(engine);
  const chosen = evaluation.priors.find((prior) => prior.actionIndex === selectedIndex);
  const expected = Math.exp(hidden) / (Math.exp(hidden) + evaluation.priors.length - 1);
  assert.ok(Math.abs(chosen.prior - expected) < 1e-12, `${family} legal prior`);
  assert.equal(evaluation.priors.at(-1).actionIndex, 66);
  assert.equal(evaluation.priors.at(-1).type, "pass");
  assert.equal(evaluation.priors.at(-1).point, null);
  assert.ok(Math.abs(evaluation.priors.reduce((sum, prior) => sum + prior.prior, 0) - 1) < 1e-12);
  const moves = new ModelFreeAI(model).getTopMoves(engine, engine.currentPlayer, 67);
  assert.equal(moves.length, evaluation.priors.length);
  assert.equal(JSON.stringify(serializeEngineState(engine)), stateBefore);
  results.push({ family, activation: usesTanh ? "tanh" : "relu", checkedPrior: chosen.prior });
}

const known = syntheticModel("ppo");
assert.throws(() => createModelFreeModel({ ...known.spec, model_family: "unknown" }, known.values.buffer),
  /模型族不受支持/);
console.log(JSON.stringify({ status: "PASS", boardPoints: 66, passIndex: 66, results }));
