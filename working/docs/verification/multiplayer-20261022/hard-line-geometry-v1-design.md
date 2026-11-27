# Private-search line geometry cache

Status: isolated correctness and bounded native timing completed; not integrated.

Execution addendum: the first verifier stopped at a fixture assertion because
the stored diagnostic includes both action prefixes and a final state. That
failure and source remain saved. The r2 verifier uses the actual initial settings
and replays the original actions; the algorithm and manifest did not change.
`hard-line-geometry-correctness-v1-r2.json` passed 17 checks in 6.948 seconds.
`hard-line-geometry-large-latency-v1.json` completed 24 legal native decisions,
with caller/source preservation and maximum candidate time 652.952 ms. Single
pair root timings were mixed; all nine 4–6-player positions still completed zero
root comparisons. There is no demonstrated large-board strength improvement,
so the cache is not integrated. The original prepared design follows.

The bounded `policy-cost-diagnostic-v1.json` reproduced the exact native legal
candidate features in four existing size15, ply128 positions. Instrumented
enumerations took 33.5 / 144.7 / 241.3 / 190.2 ms for 3 / 4 / 5 / 6 players.
The inclusive attack handling time was 13.4 / 59.9 / 75.9 / 49.8 ms, while
metrics took 3.1 / 10.3 / 35.0 / 25.0 ms. These overlapping method timings
include instrumentation overhead and are diagnostic, not speedup evidence.

Native attack cleanup repeatedly parses the same physical line coordinates.
`SearchLineGeometryCacheV1.mjs` memoizes only the native `getLinePoints` result
inside each private search engine, with at most 2,048 entries and FIFO eviction.
It retains the native coordinate order and freezes arrays against accidental
mutation. All current internal callers read these arrays. It rejects changed
geometry or overridden geometry methods. No cache escapes to the caller's live
engine. No position, occupancy, edges, legal result, policy score, player or
Superko history is cached. Every rule probe and score still reads current state.

The generated search, fallback, rollout and adapter differ from the frozen
deferred-root candidate only by the private-engine installation and imports.
The parent and 41 dependency hashes are recorded in
`hard-line-geometry-v1.manifest.json`. Root enumeration, candidate count,
12/24 continuations, opponent policy, scoring and 650 ms deadline are unchanged.
The unoptimized native engine and existing experiments remain untouched.

Prepared verification covers exhaustive small-board geometry, sampled size15
geometry, reversal/order and eviction, all four 128-action native prefixes with
attacks, all late candidate features, changed-history Superko rejection,
fixed-work search decisions and comparison traces, terminal skip and native
territory results. Its worker has a 45-second external bound. The derived
native-decision timing harness retains the 45-second cap and original input
hashes, with frozen deferred-root Hard as the contemporary comparison.

Only completed measurements may replace the prepared status above. Equivalent
finite-work results would not establish playing strength or arbitrary-device
one-second response, and this candidate is not registered in the application.
