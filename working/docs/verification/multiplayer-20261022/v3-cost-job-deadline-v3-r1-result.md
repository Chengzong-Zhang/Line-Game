# V3 shared-build deadline gate: failed before controlled dispatch

Date: 2026-10-23. Status: **FAIL / CLOSED / NO RETRY**.

The unique `v3-cost-job-deadline-v3-r1` synthetic mechanism gate completed
one shared compilation successfully, then rejected its first normal case
at the unchanged two-second admission boundary. No controlled Node root
was created. Zero of five cases passed; one failed case closed and the
remaining four cases did not run. This is not a mechanism acceptance.

## What changed and what was actually exercised

V3 explicitly compiled the C# helper once inside the original 60-second suite
envelope. Each guardian still started as a fresh PowerShell process and had
to validate the complete input identity before loading that suite's DLL.
The original case STOP / Job kill / observer fallback / close boundaries
remained 2 / 4 / 5 / 6 seconds. V2's per-case source-compilation contract and
failed result remain unchanged; this result cannot be called a V2 pass.

The frozen manifest binds 183 sources, including 173 selected compiler and
reference inputs (167 explicit reference DLLs), and eight byte-identical
text snapshots. The exact runtime and in-process Roslyn compiler are recorded.
This is an explicit-input/compiler binding, not an independently enumerated
internal Roslyn reference collection or complete OS/runtime closure.

The checker invoked `Add-Type` exactly once, completed compilation, checked
the output, loaded the DLL and closed its build receipt. The DLL is 37,888
bytes, SHA256 `3c16a09bae8e10f860757de25cf6d683db469741eec274cc8b29804c424322dc`.
The independent outer bound this build to the held checker process and later
observed that process exit. The checker did use the helper's native witness
and cleanup functions. The guardian never reached its DLL load or
`Guardian.Run`; atomic Job creation, the fixed Node tree, blocked-handler
termination, host-death and admission-negative cases were not exercised.

## Phase and exit evidence

Times in this table use the first case's original monotonic clock.

| Observation | Elapsed milliseconds |
| --- | ---: |
| First guardian script marker | 737.7671 |
| Preflight starts / ends | 984.2745 / 1138.6996 |
| Request check ends | 1239.6036 |
| Build receipt check ends | 1300.2273 |
| Manifest check ends | 1352.8101 |
| Complete source sweep starts | 1353.4161 |
| Item 156 of 183 finishes | 2000.1858 |
| Setup rejection event emitted | 2021.0369 |
| Failed-case termination observation recorded | 2100.8085 |
| Guardian exit observed / independent witness record | 2132.2006 / 2142.9685 |
| Case self-reported close | 2236.7400 |
| Case close received by independent outer | 2278.0925 |

The cutoff followed successful completion of the item for
`System.Threading.Overlapped.dll`; it was not a hash mismatch. Saved progress
reports 156 completed items and 646.8992 ms for that partial source-sweep
group. This includes control, path and policy checks, file reading, hashing,
output and scheduling. It is not a pure SHA benchmark. The largest completed
item interval was `node.exe`, 234.1194 ms, with the same interpretation limit.
The earlier 246.5074 ms between first marker and preflight includes marker
serialization/output and scheduling; it cannot all be called process startup.

Failed-case cleanup recorded `TERMINATE_REQUEST_ACCEPTED`, native success and
no original Win32 failure. The independently held guardian witness then
recorded a signaled handle and exit code 3758096390. This closes the missing
failure-exit-evidence path seen in V2. It does not test the native-error branch,
UNKNOWN fallback, or natural completion. No late suite-cleanup record was
needed, and the case's sealed journal was not changed afterwards.

The outer's Stopwatch fields observed build close at +6054.6654 ms, suite
close at +8459.6879 ms and checker exit 1 at +8751.3531 ms. Its separately
captured original QPC precedes Stopwatch startup by about 3.85 ms: recomputing
the received event QPCs gives +6058.5172 and +8463.5259 ms respectively. These
clocks are not silently mixed. The unique Add-Type before/after phase interval
is 1426.9105 ms; the larger build interval also includes checks and loading.
The returned
`OUTER_CLOSED` event reports +9629.4323 ms and the execution tool reports exit
1. The final tool observation is a root transcription, not a second independent
raw logger. Outer forced stop was false. A later process snapshot found no
run-specific worker and retained the pre-existing static server PID 41680;
that snapshot is separate from the saved held-handle exit evidence.

## Reproducibility and disposition

The exact invocation and tool-origin distinction are recorded in
`v3-cost-job-deadline-v3-r1-execution-observation.json`. Use the frozen manifest
and local `sources` copies for inspection; do not rerun this closed execution
or edit its expected identities to accommodate new source bytes.

| Compact evidence | SHA256 |
| --- | --- |
| Manifest | `da87184aa3040488a5a9e2aee7a738033a3cd404da34d0adcb843187f814d0c0` |
| Original suite envelope | `d8caa4cb7fcea3cce5cf46e67595c279612505c95feaf40c39718b1cb4cc4c90` |
| Build receipt | `7bf80a9386d04263d9502d1bcf0416a18c8635acbec5ddde73f6951d001e8f3e` |
| Checker receipt | `ac40199463212daa46daf6ee7fe1adcfa38364fdf6e96adaa79344fa3bc285ca` |
| Normal-case receipt | `4f6d4ce0d78c6067d597d901620a898b0b41d8c13c54c2da9f7f7cfeffefa394` |
| Outer receipt | `9b1453232f783b7afc17ce34f2ffb057da80b7b6df83038595174b9158a03064` |
| Transcribed execution observation | `27d324f54d7b269460d9a9cd83c841b2116dd1f36597a2fd5e1bc7d486a05b6e` |

The independent audit is `v3-cost-job-deadline-v3-r1-independent-audit.json`,
SHA256 `77ef3057fc9d5c87b9afdae4097b389fe1ced54a2d4bc1271918f1f3b9a7c34f`.
Its 29 of 29 evidence checks agree with the failed mechanism result. These
are evidence checks, not five successful mechanism cases.
The bounded static follow-up is
`v3-cost-job-deadline-v3-r1-failure-static-analysis.md`. Neither runs another
case. The local execution tree, journals, logs and DLL remain local; compact
receipts and the six sources, protocol and review are versioned. The
transcribed observation's original CRLF bytes are explicitly preserved.

Real cost probes: **0**. V3 continuation units: **0**. New training updates:
**0**. Product/model/search-budget changes: **0**. No new strength, universal
subsecond, browser or release claim. Ultimate stays unqualified. The product
remains v6-defense with GameEngine `3351258b…`, AIEngine `e4305b1f…` and
MultiplayerSearch `de2b6837…`. Both authorized chats received the window
release. The next mechanism requires its own reviewed contract and frozen
execution identity, with the existing deadlines and identity checks intact;
even a future mechanism pass will still need real business-recovery binding.
