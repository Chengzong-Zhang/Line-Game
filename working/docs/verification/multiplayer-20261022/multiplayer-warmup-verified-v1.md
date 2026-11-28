# Multiplayer resource warmup verification v1

Status: `PASS_RESOURCE_ONLY_WARMUP_MOCK_AND_VM_CONTRACT` and `PASS_RESOURCE_ONLY_WARMUP_NATIVE_WORKER`.

This candidate only warms actual multiplayer AI seat resources during an eligible human turn in a started local 3–6 player match. It sends geometry/model descriptors without board/history, performs no search, and leaves formal COMPUTE state creation and response checks unchanged. Its failure handling drops only an idle matching prewarmed Worker and preserves an already scheduled AI turn.

## Executed checks

```text
node --experimental-vm-modules web/tools/experiments/verify-multiplayer-warmup-v1.mjs docs/verification/multiplayer-20261022/multiplayer-warmup-v1-contract.json
node web/tools/experiments/verify-multiplayer-warmup-native-v1.mjs docs/verification/multiplayer-20261022/multiplayer-warmup-native-v1.json
```

Both exited 0. The VM suite has 15 cases, covering eligibility, resource-only behavior, fresh formal state/runtime, COMPUTE overlap, identity failures and idle/active Worker recovery. The real Node Worker suite has 8 cases, covering actual model assets, a held asset fetch with duplicate warmup and concurrent COMPUTE, one fresh nonterminal Easy request for each of 3–6 players, Ultimate terminal routing, and fetch failure/retry. Every returned Easy candidate is independently native-legal; semantic replies and non-timing statistics exactly match the unmodified Worker oracle. The 3-player case legitimately returns 4 candidates for topN 5; other cases return 5.

Across repeated warmups and formal requests in one Worker, the multiplayer manifest was read twice: once for Easy and once for Ultimate. Each underlying three-player v4, three-player v1, hex policy and Ultimate binary was read once. Injecting one initial fetch failure yielded only WARMUP_FAILED, then a new formal request succeeded using the fresh native state. All test Workers were terminated.

## Frozen identities

| File | SHA-256 |
| --- | --- |
| multiplayer-warmup-v1-contract.json | 99b3feaf1d7d498472bb76bc154615f3ef62cafc837b9a6a2a2afd7e0a76963a |
| multiplayer-warmup-native-v1.json | 39b98407718bc00bd504fa307ddb3c6a1dec8b86bb6462d78ce726de65e2a44a |
| verify-multiplayer-warmup-native-v1.mjs | 9d53b77277b4ad045cc7566260c756ffe31b3e97fe89ca38df475b081b29642e |
| AIWorkerWarmup.production.js | d27211d121c3e17fdfaa94bf6a52ab1c94a323c0077748a4414f942fc69d961a |
| OnlineAppWarmup.production.js | e31fceeb27aefa674313c28271e5b60a9369f58a2121ec9058a362884f2c7fb3 |
| MultiplayerAIWarmup.production.js | af0919c63fdd466077c95c4424888ace0820d87203053b14c689fa0216bd1078 |

The original preparation manifest and all generated oracle/candidate files remain frozen. Its `PREPARED_NOT_RUN` status describes preparation and is not rewritten. The root task subsequently copied the three production-shaped candidates to `AIWorker.js`, `OnlineApp.js` and new `MultiplayerAIWarmup.js`; an independent read confirmed the three production hashes equal the candidate hashes above. The verifier deliberately binds the preintegration source hashes, so after this integration it is historical evidence and must not be rerun by editing its pinned identities.

## Static integration/diagnostic review

The integrated source matches the tested candidates byte for byte. Static review found no blocker in `tests/multiplayer-warmup-game.html` / `.mjs`: it records actual application-generated Worker requests, identifies matching earlier prewarm on the same Worker, reconstructs the serialized state with native edge/history handling, verifies READY/RESULT identity, and applies every returned candidate to a separate reconstructed native engine. The recorder's timestamp is RESULT receipt, before application move handling. It does not prove UI application or warmup resource completion, and its source snapshot warms HTTP cache. Those boundaries are explicitly included in its saved report.

This review does not execute the browser diagnostic. Do not use hint/comparison controls in that diagnostic session: those also create AIWorker instances and are outside its required same-prewarmed-gameplay-Worker contract. Use a human-start multiplayer match with actual AI seats, then verify actual UI moves separately.

## Evidence limits

- These are Node/mock correctness results, not browser/network/cache or device timing acceptance.
- Nonterminal native computations use Easy; Medium/Hard are resource-loaded only and Ultimate is computed only on a terminal state. No strength promotion or nonterminal search acceptance is established here.
- The helper does not modify 2-player strategies or ModelFreeAI. Ultimate availability remains governed separately by LocalAIModes.
- No universal one-second response guarantee, production deployment, commit or push is claimed.
