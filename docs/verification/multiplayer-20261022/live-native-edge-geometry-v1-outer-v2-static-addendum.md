# Live native edge geometry v1: outer v2 static addendum

Status: **STATIC_DIFF_CLEAR_FOR_FIRST_ACTUAL_SCREEN**. Reviewer:
`multiplayer_data`; 2026-10-23. No process, syntax check or game was run by this
reviewer. The prior static audit and failed run receipt remain unchanged.

The first outer launch failed before a child process started. Receipt
`live-native-edge-geometry-v1-r1-outer.json`, SHA-256
`c9bfda6d2306ce653e5a49bb1a2e85c15ff180876e5581a0943df09c5bcbd364`,
records `FAIL_OUTER_OR_PREFLIGHT`, empty stages/cleanup/artifacts, unchanged
sources and no owned residual processes. Its Start error contains two Node
Application paths joined into one nonexistent executable path. Thus this launch
produced zero syntax checks, correctness groups or benefit pairs. Its
`elapsedBeforeReportWriteMs` is 3163.1718; this field is not a whole-wrapper
process-lifetime measurement.

The reviewed replacement is
`web/tools/experiments/run-live-native-edge-geometry-v1-screen-v2.ps1`, SHA-256
`fdb9682f7e9c4d0f86c56dbd6a95db95c1513dec2c43ae0a757f7bcf69bd63ab`.
A direct source diff against the preserved original wrapper
`b3c1a4336bc7b057a8b7302ef9b3401d06811fd3db22fce24546c7eabeced8b3`
contains only three changes: select the first Application returned by Get-Command
for the executable scalar; distinguish the receipt schema as outer v2; explicitly
project the ordered dictionary fields for the concise stdout summary.

Timeouts, source checks, fresh-path requirements, stage admission, exit-code
requirements and cleanup logic are unchanged. Experiment manifest SHA-256
`e1204d92da2c14b2ff60af582b39ffbe4ff0a339f30070025ef078c70946eef1`
is unchanged. No candidate, harness, protocol, fixture, action or gate was
modified in response to a measured game/performance outcome. Root may execute
this wrapper once with fresh r2 paths as the first actual finite screen; this
addendum supplies no runtime correctness or performance result.
