# Settled nonattack crawl: correct in scope, full performance gate failed

This experiment starts from EdgeGeometry, not the rejected dependency-table
probe-crawl. Before one complete native candidate enumeration it checks that
the actor's nearest visible own-node pairs already have their explicit edges.
For a nonattack probe, native `_addNode` connects the new point to every visible
own node and removes no obstacle. Existing nearest-node pairs either remain
unchanged or meet the new point first, whose edge has already been created.
The subsequent actor crawl therefore has no additions to make. Attacks and a
baseline failing that witness use the full native crawl.

Scope is the private wrapper around `visitPolicyCandidates`, which passes the
complete native source-node list. Arbitrary callbacks with incomplete
`sourceNodes` are unsupported: native crawl could repair an edge omitted by
such a list. This helper is not a public general-purpose `_addNode` replacement.

`hard-settled-crawl-correctness-v1.json` passed the 17 inherited rule/feature and
fixed-work checks in 9.056 seconds. The supplemental
`hard-settled-crawl-witness-v1.json` passed all four 15-road/turn128 positions in
1.336 seconds. It observed 5/16/91/74 skipped nonattack crawls for 3/4/5/6
players while 6/13/18/17 attacks retained native work. Removing a currently
visible edge disabled the shortcut, and the complete candidate features still
matched the parent; exceptions restored method descriptors and state.

The first prescribed paired performance run nevertheless failed the full gate:

| Players | Edge baseline median ms | Candidate median ms | Median paired ratio | Faster pairs |
| --- | ---: | ---: | ---: | ---: |
| 3 | 9.322 | 8.356 | 1.028 | 4/7 |
| 4 | 32.225 | 35.665 | 1.039 | 4/7 |
| 5 | 82.027 | 72.396 | 1.137 | 6/7 |
| 6 | 70.492 | 63.299 | 1.114 | 6/7 |

Five/six-player rows met the predefined local threshold, but four-player did
not and its marginal median regressed beyond 5%. Ratios are medians of pairs,
not ratios of the marginal medians. Raw pairs, immutable source hashes and the
exact command are in `hard-settled-crawl-throughput-v1.json` (exit 1).

No production integration, full-decision or browser claim follows. In
particular, do not choose a five/six-player dispatch rule using these same
measurements and then count them as independent confirmation. A future narrower
experiment would need an explicit new protocol and other diagnostic states.
Do not rerun this unchanged four-position experiment to select a faster result.
