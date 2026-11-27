# Hard V2 single-file startup candidate

Prepared snapshot: `local_artifacts/multiplayer-20261023/hard-v2-startup-bundle-v1`.
Preparation identity: `33e4461e23e05a014858c5ea9a08ae5260a1b9db2845a66b9edc902bc069d67b`.

This is a separate derivative of the failed startup-v1-r2 snapshot
(`69dfc6663a62cef96411c77cf2d4ec08c6d1e8499944795c930d2fb786da088f`). The previous
40-case result remains preserved. No timing repeat, algorithm change, shortened
search budget, prewarming before cold requests or production registration is
part of this preparation.

The candidate bundles the original AIWorker input, explicit early-message queue,
minimal resource loader and reverse-derived Hard factory into a single 235458-byte
ES module. It contains 19 canonical modules, so query variants no longer create
multiple engine/AI module instances. Model-asset URLs retain each original
module's base. Three unrelated Worker strategies stay external and are outside
the accepted experiment model. The builder records the original and transformed
input hashes, every resolution, source map, compiler metadata, pinned esbuild
0.25.12 package/lock/binary hashes and all 53 served-source hashes.

Build command:

```text
node web/tools/experiments/prepare-hard-v2-startup-bundle-v1.mjs local_artifacts/multiplayer-20261023/hard-v2-startup-v1-r2 local_artifacts/multiplayer-20261023/startup-bundle-build-tools local_artifacts/multiplayer-20261023/hard-v2-startup-bundle-v1
```

The next validation order is: actual emitted bundle under a controlled Node
Worker surface; real browser native message lifecycle; the original 28 resident
and 12 newly created Worker requests; independent native legality, coverage and
latency arithmetic audit. Searches retain topN 5, 650 ms, depths 12/24 and complete
Worker-creation-to-RESULT timing. No claim of browser latency, playing strength,
universal one-second response or production readiness is made by this document.
