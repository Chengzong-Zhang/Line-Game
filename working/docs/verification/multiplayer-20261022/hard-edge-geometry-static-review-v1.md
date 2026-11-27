# Hard edge geometry v1 independent static review

Status: `PASS_STATIC_DERIVATION_AND_CORRECTNESS_RECEIPT_AUDIT`.

The independent file-only audit is reproducible with:

```text
node web/tools/experiments/audit-hard-edge-geometry-static-v1.mjs <fresh-output.json>
```

The adjacent JSON receipt records all source and evidence hashes. The audit does not execute a game, search, benchmark, browser, or training worker.

## Scope and derivation

All 42 manifest source hashes match current bytes. Generated search differs from its native source only by import relocation and installation of the edge geometry cache on each freshly created private search engine. The generated fallback and deferred-root rollout differ only in their search import. The runtime differs only in its two experimental imports and candidate ID. Its shared deadline, horizons, root ordering, full-ranking qualification and completed-comparison publication remain unchanged.

The source generator permits the live Runtime admission patch only after removing its exact known additions reconstructs the frozen parent Runtime hash. The actual imported Runtime retains that admission patch; the manifest binds its current bytes and the admission helper. Medium's original factory is unchanged.

## Semantic review

The cache retains edge endpoints and line coordinate keys. Cleanup reads live occupancy for every point; connectivity reconstructs adjacency from current explicit edges on every call. BFS keeps neighbor insertion order, and the returned Set retains native node/line insertion order. Grid, edge membership, connectivity, legal moves and Superko results are not retained in the cache. State restore changes grid, edges and history but does not change board geometry.

The supported scope is a freshly constructed private `isolatedSearchEngine` with immutable geometry. Native `getLinePoints` depends on `positionKeys`; the current guard does not fully detect external replacement or in-place mutation of that Set. No such mutation occurs in the reviewed private engine lifecycle. Arbitrary external geometry reset is outside this contract. The verifier's geometry rejection check covers changed grid size and method replacement and must not be described as covering every possible geometry mutation.

## Execution evidence audited

Both original receipts remain intact. The first attempt failed before recording a case because fixture construction used `f.settings` where these fixtures store settings in `f.state`. Exact hash reconstruction confirms the successful verifier changed only its two construction expressions to `f.settings ?? f.state`. Candidate, parent and production bytes did not change between attempts.

The successful receipt contains all 17 expected checks: 512 native replay actions; full candidate/feature equality at 12 positions covering 1,029 policy candidates; FIFO cache hits and eviction; caller state/reference preservation; exception restoration; complete Superko history; live occupancy, broken edges and missing roots; fixed-work rollout output and trace equality with 42 complete root comparisons; and terminal territory equality. Source and fixture hashes agree with both receipts. The successful verifier finished in 10.328 seconds, which is verification duration rather than AI response latency.

## Performance protocol review

The prepared throughput script compares native and cached `visitPolicyCandidates` under the same full work, checking exact ordered candidates/features and unchanged state. It records one first enumeration separately for each variant, then seven alternating paired measurements. Its preset gates require at least a 1.10 paired median ratio and six of seven wins for 4–6 players, plus no more than 5% median regression for all four positions. It has a 45-second outer worker limit. No timing result exists in this review.

The adapter's `baseline-hard` still refers to the earlier V1 runtime. A runtime algorithm comparison must explicitly use the deferred-root candidate as its parent; the prepared direct policy benchmark avoids that ambiguity.

These checks support the scoped implementation and the recorded correctness cases. They do not establish all-state correctness, faster end-to-end response, preserved playing strength, browser/device acceptance, production integration, or a universal one-second bound.
