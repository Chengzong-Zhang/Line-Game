# Current V3 hash hotspot diagnostic

2026-10-23. Fixed short diagnostic; no candidate implementation or product change.

Reuse the eight already generated native V3 size-15 states: players 3–6,
turns 96 and 128. Verify the original fixture receipt, four raw files and action
identities separately from the current code identities. Do not change old hashes,
regenerate trajectories or use the old frozen verifier to bless changed sources.
Restore full board, edges, history, seat, skips, resignations and revisions;
mark unavailable territory caches pending.

Per state, use separate private engines for one ordinary enumeration and one
instrumented enumeration. Compare complete legal candidate order and all
features; verify source and logical state isolation. The native hasher stays
unchanged. Time its original call before the existing outer feature reader runs.
Within that call, count edge reads and set sizes, split by attacking/nonattacking
probe and acting/other player. Preserve method descriptors on exit.

There are exactly eight cases, with durable completed-case rows, no retries,
an internal 20-second boundary and an independent retained-process parent with
a 23-second execution cutoff plus cleanup within 25 seconds. This finite check
does not qualify supervision or recovery for long experiments.

Accept the diagnostic only if all eight complete with equal candidates/features,
unchanged sources/states and a clean observed process exit. Instrumented timings
include hooks and scheduling; they are hotspot clues, not application latency
or speedup evidence. No product promotion threshold is decided by this run.

The proposed later optimization would reuse nonacting players' sorted edge JSON
within one controlled enumeration. Native nonattacks preserve those edges, but
attacks, arbitrary callback mutation and custom rule/hash methods require a
safe fallback or a separate explicit contract. Do not cache by Set identity;
native rollback replaces Sets. Preserve complete board/actor/resignation/next
player serialization and the full Superko membership check.

Only after this current-source diagnostic supports the mechanism, define a new
finite correctness and paired-benefit screen before implementing a candidate.
Do not reopen any closed metrics, live-geometry, crawl or supervision experiment.
