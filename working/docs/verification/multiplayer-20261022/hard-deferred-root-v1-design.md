# Complete-ranking root validation experiment

Status: bounded correctness and native timing checks passed; strength remains unverified.
Production and the frozen Hard v2 algorithm remain unchanged.

Execution addendum: `hard-deferred-root-correctness-v1.json` now passes all
twelve checks (exit 0; worker terminated). `hard-deferred-root-large-latency-v1.json`
also completed its 24 native-checked decisions with source objects unchanged.
All twelve candidate decisions were below one second, maximum 654.8932 ms;
the contemporary v2 comparison maximum was 653.4434 ms. Both use their search
budget, so this is not a reduced whole-decision latency claim. On the nine
4–6-player positions, observed root preparation fell from 66.86–169.65 ms
to 19.60–47.81 ms, without dropping any root. These single-pair phase timings
are diagnostic only. More policy candidates were considered in eight of nine
positions, but all nine still completed zero root comparisons. The overall
comparison count rose from 8 to 10 entirely in three-player positions.
This experiment has not solved the large multiplayer strength bottleneck.
The original prepared text below records its pre-execution contract.

The v2 diagnostic on the original twelve size-15 positions completed every
decision below one second (maximum 656.394 ms). However, none of the nine
4–6-player positions completed a candidate comparison. Their linear fallback
took 184–525 ms; a subsequent complete-root preparation took another 69–193 ms
where it finished. These are single diagnostic observations, not a statistical
speed estimate. See `hard-heuristic-v2-large-latency-v1.json`.

The new isolated adapter still obtains a complete native-legal linear ranking
from `HardDeadlineFallbackV2` in the same synchronous invocation. It retains
independent native revalidation of every returnable fallback. It defers the
remaining roots' repeated pre-search legality checks to their actual native
`playMove` application, which validates the placement and complete Superko
history before a simulated result can be scored or published. No state or
legality result is cached across requests.

Only this internal complete-ranking closure enables the new flag. The v4
shortlist and interrupted linear rankings do not enable it. The fallback,
complete legal root set, tie ordering, 12/24 horizons, response policy,
heuristic/terminal evaluation, threshold and comparison publication rules are
unchanged. An externally injected malformed ranking is outside this optimized
adapter contract; even then a malformed evaluated root must fail native play.

`prepare-hard-deferred-root-v1.mjs` verifies the parent manifest and generates
the two changed modules with unique source-marker assertions. The new manifest
binds all 34 dependency files. The new verifier binds itself separately and
has a 45-second worker bound. Its twelve prepared checks cover four player
counts at identical 2,000-candidate/action budgets, returned moves and complete
comparison traces, occupied/Superko invalid roots, the real adapter's linear
versus v4 flag decision, and shared expired-budget/source-isolation behavior.

The derived latency harness retains the prior frozen diagnostic inputs,
alternating order, independent native legality checks, complete caller object
checks, 45-second group cap, per-worker caps, incremental evidence and hash
checks. Its baseline is the actual frozen Hard v2 candidate, not the older
production Hard policy, so the timing isolates this validation change.

Same-work equality is a required test, not a result yet. More work fitting a
wall-clock budget can change a time-limited decision, so this experiment alone
does not prove strength, arbitrary-state one-second latency, browser behavior
or promotion. The separate current Hard development comparison remains open.
