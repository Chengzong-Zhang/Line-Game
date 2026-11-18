# Native terminal value extraction v1

This is an isolated engineering draft under the new terminal-value route. It does not generate search-policy targets, invoke the defensive teacher, train a model, or grant product admission. The original rules and teacher datasets remain unchanged. The native engine currently permits grid sizes 5–15, so this version deliberately allows **g5 fixtures and g11** and rejects g3; it does not create a modified small-board rules engine.

Input schema `lifeline-native-terminal-trajectory-v1` contains `run_id`, `game_id`, and `source` with generator name, `config_sha256` and `generator_source_sha256`. Those source fields are declared provenance, not authentication of how the data was produced. `settings` explicitly fixes two players, triangle, g5/g11, `territory-v3`, `classic`, `root-v1`, `duel-first-unprotected-v1`, and `startPlayer`; optional turn order and initial positions/roots are passed to the native constructor. `initial_state` is the complete `serializeEngineState` object, and `initial_state_sha256` is SHA-256 of its exact `JSON.stringify` bytes.

This first version requires the supplied complete initial state to match the native **freshly constructed genesis**, including roots and Superko history. An arbitrary midgame state plus a self-reported history is rejected, even if a valid suffix could be replayed; a later resumable prefix format needs its own authenticated ancestry contract. Each action has the actual `actor`, `type` (`move` or `pass`), `point` (null for PASS), and exact `before_sha256`/`after_sha256` for complete serialized states. Resignation is unsupported and rejected. The engine applies automatic skips itself; an automatic skip is not inserted as a synthetic action.

`result.kind` is `natural_terminal`, `truncated`, `error`, `timeout`, or `cancelled`, always with `final_state_sha256`. A natural terminal additionally supplies the exact native discrete `area` per player and ordered `leaders`. The extractor checks real native game-over and force-refreshes native terminal territory before comparing the result. For a natural terminal, every recorded decision gets `value_mask=true` and +1/0/−1 using the **actual actor**, with gamma 1. For any supported incomplete result, the engine must remain nonterminal, a reason is required, no winner/area is accepted, and every value target is null with `value_mask=false`. A false terminal, illegal or out-of-turn action, or state/result hash mismatch throws. `policy_mask=false` throughout; no approximate visit-count policy is implied.

The output `lifeline-native-terminal-value-records-v1` contains complete decision states, native legal masks including PASS, actions, actors, hashes, target masks, source claims, and terminal outcome. CLI output additionally binds input bytes and the extractor/engine/state-protocol/package hashes in an integrity-sealed document. Raw trajectory and state records remain local by default. This is a native replay check under the current implementation, not an independent rules proof, policy-quality result, recovery-tested long job, or strength claim.

Commands, to run only in the designated CPU window:

```powershell
node web/web前端/tests/verify-terminal-selfplay-targets-v1.mjs
node web/tools/terminal-selfplay-targets-v1.mjs --input '<ABS_TRAJECTORY_JSON>' --output '<ABS_NEW_LOCAL_OUTPUT_JSON>'
```

The output parent must already exist under `working/tmp` or `working/local_artifacts`, resolve without a junction, and the output file must not exist. A fixture PASS is limited to its explicit test cases and does not certify whole-game coverage or g11 strength. No long self-play or model fitting is launched by either command.
