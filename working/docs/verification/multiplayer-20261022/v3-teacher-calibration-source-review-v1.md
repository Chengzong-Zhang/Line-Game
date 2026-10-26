# V3 teacher calibration — independent source review

Status: **STATIC REVIEW / NOT RUN / NO CALIBRATION RESULT**.
Scope: the decision draft and current source contracts. No engine, policy,
game, syntax check or test was executed. The newly delivered adapter was also
statically inspected; this note does not admit an implementation or a launch.

## Definitions resolved before implementation

1. **Three distinct policy roles.** The current full product Medium generates
   the root and its baseline candidate. In three-player size 5 this is
   `three-player-search-v4-round12`, not its linear base weights. The
   continuation retains the old teacher's contracts: the original root actor
   always uses `medium-linear`; every opponent uses either `medium-linear` or
   `simple300-linear`. This preserves the teacher-style leaf aggregation while
   making the product baseline explicit. It does not claim that three-player
   continuations are played by the full product Medium.
2. **Root clock.** The agreed replacement for “four complete rounds” is exactly
   `4 * playerCount` explicit policy actions from the canonical V3 start.
   Native automatic skips remain native and do not increment this counter.
   Record actor and action at every decision and each seat's realized count.
   `turnCount` is not this counter: it increments only on successful placements.
   Earlier terminal roots are absent strata, with no substitute state or seed.
3. **Proposal budget and meaning.** Run one `MultiplayerMinimaxAI` with depth
   `min(playerCount + 1, 6)`, `timeMs: Infinity`, `nodeBudget: 1200`,
   `pruning: true`, `allowPass: true`, default `exactScores: false`, no learned
   weights/prior/bias, requesting its entire returned ranking. `stats.nodes`
   counts recursive `visit` entries; root enumeration, legal probes and native
   terminal scoring are not 1,200 bounded work units. An independent wall
   deadline is necessary. `timedOut` can mean node exhaustion, not wall timeout.
   Preserve the ranking, completed depth, bounds, node count, cutoffs, terminal
   interruption and partial-iteration metadata. A `scoreBound: exact` is exact
   for the completed search iteration's evaluation, not an exact game value.
4. **Two actions, no refill.** Keep the full Medium first action and the first
   differently keyed action in that single minimax returned ranking. `null`
   means PASS and is an available native action in any nonterminal state.
   Do not take a second search, filter PASS away, or call an upper-bound row an
   exact second-best move. A wall-interrupted ranking is not a usable substitute.
   Later linear continuation policies choose a placement argmax; they pass only
   when there is no legal placement. A selected minimax PASS is therefore a
   legitimate candidate intervention, not a forced end-of-game procedure.
5. **Horizon clock.** The candidate is action zero. A horizon `h` contains that
   action plus at most `h` subsequent explicit continuation actions. Thus the
   old 12/24 contract means 13/25 total actions when no terminal intervenes.
   Automatic skips do not add horizon plies. Capture both horizons along the
   same deterministic continuation; do not independently replay two choices.

Source anchors: `MultiplayerRuntime.js:54–74`,
`ThreePlayerSearchOptions.js:2–8`, `ThreePlayerSearchAI.js:52–100`,
`multiplayer-fixed-teacher-v3.mjs:104–125,163–237`,
`MultiplayerSearch.js:229–353`, `GameEngine.js:2490–2553`.

## Numerical contract and interpretation

Let `N = engine.validPositions.length`, and let `p` be the original root actor.
For each surviving player `i`, the existing nonterminal teacher computes
`S_i = (15 * nodes_i + 8 * coverage_i + 20 * reach_i) / 43`, then
`H_p = exp((S_p - max S) / (N * 0.12)) / sum_i exp((S_i - max S) / (N * 0.12))`.
Its secondary margin is `(S_p - max_{i != p} S_i) / N`.
These are a heuristic preference and a strength gap. They are neither V3 area
nor a calibrated win probability. Raw minimax `relativeUtility` and terminal
`+100000 / tiedWinners` or `-100000` scores are different numerical objects;
they select a proposal and must not be substituted for the leaf preference.

At a natural terminal, recompute native V3 territory. Set `A_i` to
`cachedTerritories[i].area`, use all tied surviving area leaders, and assign
`W_p = 1 / numberOfTiedWinners` if `p` wins, otherwise zero. The area gap is
`G_p = (A_p - max_{i != p} A_i) / N`. For default size 5, `N` is 15 for the
three-player triangle and 61 for the four-to-six-player hexagon. Do not divide
by summed players' areas, triangle area, or `displayArea`. V3 area is the union
of the selected canonical closed region's covered points and all owned points;
its chosen polygon remains the one selected by the canonical V2 dispatch.

For action `a` and response `r`, retain `H_(a,r,12)` and `H_(a,r,24)` separately
and their arithmetic mean. The teacher-style aggregate is the unweighted mean
over the four response/horizon cells. Final outcome is the unweighted mean of
the **two** response-specific `W` values (and separately the two `G` values).
Final outcomes are not four independent observations merely because there are
two horizons. The two actions form one paired contrast per root/response;
two deterministic response policies are not random independent repetitions.

If natural termination occurs by a horizon, that horizon's old-teacher cell
uses `W`, not `H`. Retain that exact aggregation for contract reproduction but
tag the cell as terminal identity. An aggregate containing terminal cells is
mixed information, not a wholly nonterminal forecast. Never backfill a
12-ply forecast with a terminal outcome first reached after ply 12.

Source anchors: `multiplayer-heuristic-value-v2.mjs:5–21`,
`multiplayer-fixed-teacher-v3.mjs:208–278`,
`MultiplayerSearch.js:222–225,245–263`, `GameEngine.js:636–664,2060–2101`.

## Ranking decisions and smallest cost gate

- The agreed ranking is the original teacher order: descending mean score,
  descending mean explicitly typed margin, then coordinate order with PASS last.
  Use the original JavaScript double comparisons exactly, without a later
  tolerance chosen from results; retain the raw deltas and whether the decision
  came from score, margin or only coordinate order. Report winner-share agreement
  and area-gap agreement separately. Equal winner shares with different area
  gaps are not a win-ranking counterexample. Coordinate/PASS ordering is a
  deterministic tie break, not a substantive heuristic preference.
- Define an informative predictive contrast as both candidate prefixes still
  nonterminal at the compared horizon, with non-tied heuristic preference and
  non-tied final outcome on the named metric. Mark all-terminal identity, mixed,
  and pure-nonterminal aggregates explicitly. Report ties and censored cases
  separately; do not silently count terminal identities as forecast wins.
- The first agreed cost probe is deliberately only the fixed three-player
  size-5 root, one 1,200-visit proposal, and the Medium candidate under
  medium-linear continuation for at most 24 response actions. It cannot assess
  paired ranking alignment, four-player-count coverage, or natural-terminal
  completion for all planned units. Missing root/contrast, incomplete search,
  deadline exhaustion or early terminal is a diagnostic fact, not a reason to
  change the root recipe, search budget, response or horizon.
- Record separate cost for full Medium root generation, proposal search,
  continuation decisions/checkpoints and any native terminal scorer. A fast
  linear step alone does not admit full three-player Medium generation or a
  natural-terminal run. A valid probe may justify preparing the separately
  bounded diagnostic; it is not a teacher-quality gate.
- Before any later complete-coverage claim, the four fixed roots and all
  planned paired continuations must satisfy the predeclared coverage rule.
  A discordance would refute alignment for those actions under those frozen
  continuation policies. It would not prove the minimax optimum is wrong, that
  all old labels are wrong, or that a newly trained policy is stronger.

## Read-source identities

| File | SHA256 |
| --- | --- |
| decision draft | `4d001676cceca81bafb1c93125d3704e32e7d7d006e522aa53e0329d7a560952` |
| `MultiplayerSearch.js` | `de2b68377c3297e046d97417c94d4d0df9b5c72d75c32762fc08f9bd6a88108f` |
| `MultiplayerRuntime.js` | `2553f623db9937e56daab95c18be1d24e3784c5a775c5543d41fe0c0a4eb9b40` |
| `GameEngine.js` | `3351258b794ec9af4c09579eeb8be127900e7a7da07ed030c15aac19e4e46627` |
| `multiplayer-fixed-teacher-v3.mjs` | `2f7309cb9161fd2c3b0d93398444d7b7630d0c993eae41e1e9559393100f3bbd` |
| `multiplayer-heuristic-value-v2.mjs` | `53f1f6f6d515538d73e31393e814b7b2e02c0fde8093d30142c1aaa1222247fb` |
| `ThreePlayerSearchAI.js` | `fbef96e73a25ef7378fbc0f5e73cb1eb9f4773813bf366eec8e3caa8a974ec34` |

These identify the static read, not the complete future runtime/model closure.

## New adapter and independent short checker

The adapter `web/tools/experiments/v3-teacher-calibration-core-v1.mjs`, SHA256
`feda5c2f2dfc532c432bc136dfba3133c7e3eccedc9326cde9490eecc3c4355d`, was statically
checked against the contracts above. Its separate full-Medium proposal step,
single minimax ranking, linear continuation roles, nonbatch native commits,
explicit decision counters, terminal-area shares and preserved horizon records
match the agreed design. In particular, a terminal after horizon 12 cannot
replace that earlier nonterminal observation. No blocking contract mismatch was
identified in this read. This is not runtime or recovery evidence.

An independent checker is prepared at
`web/tools/experiments/verify-v3-teacher-calibration-core-recovery-v1.mjs`, SHA256
`e3e1c80b1e05e064540d2d9d385deda573edf9d89f58e4f70fdd5006739cb1d6`.
It requests four short cases, one per player count, with a shared first decision
saved to an fsynced JSON file. A fresh core resumes from that file and selects
only the next action; its complete checkpoint is compared with an uninterrupted
control. An independent native nonbatch replay additionally compares rule state,
ordered action counters, territory cache/revisions and snapshot legal cache.
There are twelve actual full-Medium selections in total, with no proposal search
or continuation unit. The proposed external ceiling is 45 seconds with no
automatic extension; execution still requires the root's resource window.

Any eventual PASS from this checker proves only this short root-state recovery
scope. Process-kill supervision, proposal recovery and continuation/horizon
recovery remain separate checks. Their receipt flags are explicitly false.
