# First 32-game runtime screen: valid replay, failed strength gate

All 32 games reached natural terminals. Independent canonical replay validated
2,314 actions, including 28 PASS actions, every acting tier/model identity, and
the final discrete territory areas and tied winning shares. No game was
truncated. The audit is `runtime-pilot.json`; its manifest SHA-256 is
`e1294675f8e4b2c9f5dd9a0c60cb6ccf4e44342aa1bc5c481215b2c2d3902c0b`.

| Challenger / opponents | Games | Total winning share | Mean share |
| --- | ---: | ---: | ---: |
| Easy / medium | 8 | 0.5 | 6.25% |
| Hard / medium | 8 | 1.5 | 18.75% |
| Ultimate / medium | 8 | 1/3 | 4.17% |
| Ultimate / hard | 8 | 4/3 | 16.67% |

Tied winners split one point. The scheduled counts/seats have reference mean
share 23.75%. Ultimate fails all three preconfigured strength conditions: its
share against medium is below the reference, below hard's share against
medium, and its share against hard is below the reference. These results do
not support opening this candidate as a stronger ultimate tier. Successful
training and numerical export validation do not replace this playing-strength
result. This is a small development screen on size 5, not a formal ranking.

All observed decisions were below one second: maximums were 6.22 ms for easy,
91.96 ms for medium, 652.08 ms for hard, and 651.51 ms for ultimate. These are
Node decision timings under the production budgets on the evaluated machine;
they exclude asset loading and do not establish an every-device worst case.
The JSON audit retains the full per-count, per-seat and per-game breakdowns.

The 10-minute worker segment exposed a supervisor bug after 31 games and
2,301 committed actions. A signal-killed child correctly reported a null exit
code, but the supervisor substituted the clean host's zero code and stopped.
The narrow fix preserves the null child exit code. A separate recovery fixture
then survived four forced segment kills and produced the identical completed
checkpoint as its uninterrupted baseline. The original failure receipts and
old supervisor source were retained. A validated supervisor-only identity
migration preserved the worker identity, all 31 games, all 2,301 committed
actions, the final game's prefix and the original wall deadline. The last 13
actions completed without rerunning any finished game. See
`supervisor-worker-segment.json` and `runtime-pilot-supervisor-recovery.json`.

Subsequent algorithm candidates must use a new frozen run directory and
configuration. This first failed screen remains unchanged.
