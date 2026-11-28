# Round 3: poles, paths and surface presets

2026-10-29. Scope: local Web source, Node worker and independent Python compiler; no browser, server deployment or device acceptance is claimed in this report.

## Rule and compatibility

The round-2 atlas already allowed a move to terminate at a special vertex and a later move to depart from each actual incident sector, but a single ray stops on entry where straight continuation is not unique. This is still `specialVertexPolicy: stop`. It is deterministic, requires no path-choice UI, does not permit automatic turning through a pole, and all copies represent one canonical vertex. Exhaustively tested each pole's incident edge in both directions on both new presets for every size 5–15.

The example image has no action log, so no exact replay is claimed. The independent counterexample instead shows a real rules cause: the earlier Web topology enumerator removes all friendly coverage except the target while tracing; the original ordinary GameEngine also only blocks enemy coverage. Consequently an own line can cross an existing own line or pass through another own node. A rendering-only change cannot fix that behavior.

New preset/editor/random definitions use `movementStrategy: simple-rays-v2`, while serialized v1 definitions retain their version, hash and previous behavior. V2 forbids a new ray's interior from passing existing friendly line points or nodes and forbids self-intersection. If several candidate rays from a placement intersect away from endpoints, stable path ID ordering selects a nonintersecting set. Distinct routes may share endpoints. This explicitly differs from the original ordinary-board friendly-crossing behavior and is a product rule change; the choice among intersecting candidates is deterministic, not a claim that it is the sole mathematically natural continuation. Enemy lines block interiors; placement on an actual enemy line remains a cut endpoint and the three-point cut exception remains tested. Restore reconstructs exact individual geometry and rejects intersecting v2 path interiors, rather than reapplying placement-time candidate selection to a one-path reconstruction.

## Topology and geometry

- `cone`: three triangular sectors glued along radial sides; one 3-valent manifold pole, Euler characteristic 1, one real boundary component; all boundary vertices map to the base ring in the 3D embedding.
- `sphere`: a tetrahedral triangulation radially projected to a unit sphere; four 3-valent manifold poles, Euler characteristic 2, no real boundary. This is a sphere mesh, not a collapsed latitude grid.
- `tetrahedron`: retains the 3D regular tetrahedron and now generates v2 definitions. Its exact previous definition remains valid as v1.
- Sizes 5–15 are accepted; as with the prior tetrahedron construction, even requested sizes use the next lower odd mesh. The compiler verifies triangular faces, vertex links and seam identification. All canonical copies agree in 3D. Curved surface tessellation, software depth sorting and territory polygons remain display approximations, not replacements for discrete scores.
- 3D samples union overlapping same-player polygons; competing owners remain neutral rather than arbitrarily overwriting one another.

## Verification

- `node web/web前端/tests/verify-topology-round3-poles.mjs`: PASS, all sizes 5–15, links/Euler/boundary, each pole entry and exit, stop at pole, real cone and unit sphere geometry and all glued copies, real v1/v2 crossing counterexample, enemy cut exception, save/restore, generated editor/random v2. Tests run without browser.
- `node web/web前端/tests/verify-topology-round3-poles-worker.mjs`: PASS. Actual topology-generic Node worker, depth 1, two-player size 5 games to completion; cone 5 actions score 4:5, sphere 4 actions score 4:4. Exact state round-trip at action 2 and game end. Bounded mechanics smoke, not a strength claim.
- `C:/Users/zcz/anaconda3/python.exe -m pytest 'core algorithm/test_topology_round3_poles.py' -q -p no:cacheprovider`: PASS (one pytest configuration warning). Python and Web independently agree on definition/hash/vertex links/Euler/boundary for new and other surface presets plus editor and random definitions; backend canonicalization agrees. Python `TopologyMatch` explicitly rejects v2 and special-link games; Python is not a v2 game arbiter.
- Additional PASS: `verify-board-paths-v1.mjs`, `verify-board-topology-v1.mjs`, `verify-topology-rule-parity-v1.mjs`, `verify-topology-round2-complex.mjs`, `verify-topology-round2-roots.mjs` (old hash fixture explicitly v1), `verify-topology-tetrahedron-3d.mjs`, `verify-topology-state-v1.mjs`, `verify-topology-persistence-v1.mjs`, `verify-topology-app-persistence-v1.mjs`, `verify-topology-ai-v1.mjs`, `verify-topology-ai-search-v1.mjs`, `verify-topology-controller-render-v1.mjs`, `verify-topology-surface-visual-v1.mjs`, `verify-topology-round3-territory.mjs`, and Python `test_topology_round2_cross_language.py`.

## Opening constraints

Initial legal moves depend on root layout and all opponents' distance-1 protection. For default one-root layouts, size 5/6 cone and sphere have openings for 2–3 players, but none for 4–6; at size 7/8, default 2–4 have openings, while some 5–6 seats have none. At 9 and 15, tested defaults give all 2–6 seats at least one opening. For default two-root layouts, size 5 has no opening for 2–5 and insufficient distinct vertices for 6; at size 9 cone 2–3 and sphere 2–4 are all playable but higher seat counts can lack openings; size 15 has openings for 2–6 in both. These are checks of the specified defaults, not a proof about every possible multiroot layout.

Separate exhaustive enumeration of size-5 single-root layouts finds ten cone four-seat layouts where every player has at least one opening, but none when requiring roots to be pairwise nonadjacent. Cone 5–6 players and sphere 4–6 have no layouts in which every seat has an opening. New-game UI should inspect each actual candidate's `getLegalMoves(player)`, explain failures and recommend increasing size or reducing players; this check must not reject legitimate PASS in an active game or old-state restore.
