# Native multiplayer model metadata correction

The verified candidate inherited incorrect two-player interface descriptions. The new local assembly is `local_artifacts/multiplayer-20261022/final-output-v4-metadata`; the previous `final-output-v3` and all training/numerical reports are retained unchanged. The application manifest is not copied by this work.

Only 14 fields inside the ultimate model's `action_contract`, `browser_inference`, and `input_contract` differ. The detailed before/after values and all audited hashes are in `runtime-metadata-v4.json`.

- Point count now follows `engine.validPositions.length`: triangle `n*(n+1)/2`; hexagon `1+3*n*(n-1)`, where `n` is `gridSize`. Size 15 therefore has 120 triangle points or 631 hexagon points.
- Compatibility describes 3 players on the triangle and 4–6 players on the hexagon, for every integer size 5–15 under territory-v2.
- Coordinates use scale `n-1` for triangles and `2*(n-1)` for hexagons. Opponent features and logical relations cover all other seats. The variable-point GNN runtime does not use the inherited CNN square-padding contract.
- Model probabilities condition on legal placements. The separate PASS index is the point count; the model placement distribution does not include PASS.

The first-stage simple policy is identical, including its 300 training steps. Every ultimate field outside those three metadata blocks is identical, including weights/tensor layout, training records, parent chain, selected 475 updates, and strength-pending flags. The 252,684-byte f32 asset is byte-identical with SHA-256 `34f7129f4495d5e914b94051ba4b220d7ab0185a1620b324bda1bfad3fe4586a`.

New manifest SHA-256: `d7560db53483ab9ee2a7c423509142924545f1679ec35201b369e3b91fe161a0`.

`assemble-multiplayer-stages-v2.py` now performs this metadata normalization for future exports. Its new receipt explicitly records that the ultimate specification has metadata changes, while parameters and training remain unchanged. Historical receipts retain their old assembler hashes; they must not be misrepresented as checks of the changed exporter.

Executed verification:

`node web/web前端/tests/verify-multiplayer-runtime-metadata.mjs local_artifacts/multiplayer-20261022/final-output-v3 local_artifacts/multiplayer-20261022/final-output-v4-metadata docs/verification/multiplayer-20261022/runtime-metadata-v4.json`

PASS across 44 actual native engine/model cells: dimensions, PASS index, coordinate normalization, opponent starts/nodes, row order, legal-placement mask/probability normalization, and preserved state. Both new Python-sealed artifacts were independently rehashed with the standard-library canonical serializer. This is metadata/interface verification, not a new training run, strength result, device-speed guarantee, or deployment.
