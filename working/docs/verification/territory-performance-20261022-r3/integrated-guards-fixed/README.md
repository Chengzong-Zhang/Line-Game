# Integrated native-guard compatibility repair

The initial integrated candidate
`11e14dd9f028abbde57edb56718cbcab2fb18a04b6cae2947daa07b8b6aee105`
failed the scalar suite's original `_pointToIndex` override call-count check.
The failure was investigated without removing the assertion. The preserved
candidate is `local_artifacts/territory-performance-20261022-r3/candidates/integrated/pre-compatibility-11e14dd9.js`;
the independent failure report is `../integrated-guards-initial/verification.json`.

For the repeated-ring fixture, the raw scorer returned the same territory under
a transparent override, but called `_pointToIndex` 208 times versus the frozen
baseline's 272. An override throwing on call 271 then produced a real observable
exception difference: the baseline threw while the initial candidate returned
normally. This was not treated as merely an obsolete implementation assertion.

The repaired candidate
`469b9c47377f47633589c29039ee849922ec525c17be859945209622586b8238`
separates the old six-method envelope guard from the stricter guard for the new
area bounds, shared wall memo, side propagation and scalar queries. If the new
guard fails, the old envelope, OR short-circuit order, full coverage queries,
per-round wall memo and ordinary path generation remain active exactly as
before. The strengthened optimization receives an explicit private shared
context; a generator without that context retains the original behavior.

`verification.json` passes eight instance/prototype transparent-override checks
and eight stateful exception checks for point indexing, wall keys, boundary
cycles and contour construction. Both result/error and complete argument-trace
hashes match the frozen baseline. Six warm-cache checks verify that rewriting
either new flood helper or public coverage bypasses raw and BFS memo hits and
still returns the exact baseline result. Removing the override is also checked.

The full scalar suite also passes under `../integrated-scalar-fixed/`, including
the unchanged 278-versus-278 point-index assertion (six calls from the direct
coverage query plus 272 calls from the raw scorer). No product source, timing
benchmark or prior accepted candidate evidence was changed by this repair.

Commands used:

```powershell
node --unhandled-rejections=strict 'web/web前端/tests/verify-territory-native-guards-r3.mjs' --label integrated-guards-initial
node --unhandled-rejections=strict 'web/web前端/tests/verify-territory-native-guards-r3.mjs' --label integrated-guards-fixed
node --unhandled-rejections=strict 'web/web前端/tests/verify-territory-flood-scalar-r3.mjs' --candidate 'local_artifacts/territory-performance-20261022-r3/candidates/integrated/GameEngine.js' --label integrated-scalar-fixed
```

The first command ran against the preserved initial candidate and exited 1;
the latter two ran after the repair and exited 0. Later integration must record
its own candidate hash and independent output labels.
