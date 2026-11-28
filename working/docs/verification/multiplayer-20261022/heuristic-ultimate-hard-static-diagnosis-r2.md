# Existing Ultimate/Hard trajectory diagnosis

This is a static description of the eight completed Ultimate/Hard games from
`heuristic-strength-v2-real-r1`. It does not run a model, native replay, search,
or a counterfactual game. The initial serial all-game read stopped at its
20-second bound; that failed attempt is preserved separately in
`heuristic-uh-static-r1-timeout.json`. The separately authorized narrow read
used eight threads, read only these eight games and their 411 action files,
verified their step-reference hashes, and completed in 1.204 seconds. Per-game
compact output and the complete summary are in
`local_artifacts/multiplayer-20261023/heuristic-uh-static-r2/`.

The observed failure is not explained by an inability to complete even one
search phase. All 77 Ultimate decisions completed the 12-ply phase, 68 also
completed 24 plies, and 40 completed 36 plies. All 77 selected evaluations are
`complete-response-prefix`; none is `fallback-only`. There were 983 completed
root comparisons. Thirty-seven decisions reached the common time budget, of
which eight published an improvement from a partly completed later phase and
29 discarded that later phase. Earlier complete comparisons remained valid.

The selected action equals the GNN placement fallback on 28 of 77 decisions;
49 selected a different action through completed comparisons. The 28 retained
points therefore must not be described as 28 decisions where search did no
work. In the first up-to-three Ultimate turns of each game, six of 23 actions
retain the GNN point and 17 change it; none is PASS. In both five-player and
six-player games, all first three Ultimate actions change the GNN proposal.

| Challenger seat | Decisions | GNN point retained | Budget reached | At least 24 plies | Complete 36 plies | Points / games |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| First | 39 | 15 | 18 | 34 | 21 | 1 / 4 |
| Last | 38 | 13 | 19 | 34 | 19 | 0 / 4 |

The last-seat losses are not accompanied by more GNN retention or a loss of
12/24-ply coverage in these records. This descriptive comparison does not
identify the cause of the seat effect.

All nine Ultimate PASS actions were chosen by completed comparisons while
the GNN fallback proposed a legal placement. Eight had complete 36-ply
phases; one had a complete 12-ply phase and an interrupted 24-ply phase.
None was a deadline-generated PASS or a no-legal-placement fallback.

The following paths are relative to
`local_artifacts/multiplayer-20261023/heuristic-strength-v2-real-r1/` and refer
to the unchanged, already audited trajectories:

- `games/ultimate-vs-hard-p3-seat2/steps/00002.json`: the first Ultimate action
  retains GNN point `[2,0]`. All four roots are evaluated at each of 12, 24 and
  36 plies, with incumbent and selected score zero in every phase. This is
  complete search retaining the incumbent, not a time-budget fallback. The
  game ends with areas BLACK=5, WHITE=5, PURPLE=4.
- `games/ultimate-vs-hard-p5-seat4/steps/00004.json`: the first Ultimate action
  starts from GNN `[5,3]`, changes to `[4,4]` after the complete 12-ply phase,
  then `[0,5]` after the complete 24-ply phase. The 36-ply phase evaluates one
  root and does not publish another improvement. This illustrates a search
  and horizon effect on the selected opening; it does not establish that the
  changed move caused the eventual loss.
- `games/ultimate-vs-hard-p6-seat0/steps/00018.json`: two legal roots are fully
  compared at all three horizons. The 12-ply phase keeps `[3,3]`; the 24-ply
  phase chooses PASS, scoring 0.1329188619593522 versus the placement
  incumbent's 0.07233721534366944. The 36-ply phase keeps PASS. This is an
  explicit search choice while a placement remains available.
- `games/ultimate-vs-hard-p4-seat3/steps/00015.json`: PASS replaces GNN
  `[3,5]` after all ten roots complete at 12 plies. The 24-ply phase evaluates
  nine of ten roots and finds no new improvement; the recorded action remains
  the complete 12-ply choice.

These logs demonstrate that GNN incumbent retention, root ordering and
multi-horizon search all participate in the observed decisions. They do not
separate their causal effects. No matched parent-versus-step-325 predictions
were computed, so this read cannot establish training forgetting. It also
cannot establish that removing the GNN, changing the incumbent, changing
ordering, or reducing horizons would improve the outcome. The separately
proposed Hard-anchored GNN ordering route is a new algorithm, not a
single-factor causal diagnosis of this failed v2 run.

The static read process exited normally and the exclusive resource window was
returned. No original trajectory, trained asset, runtime or gate was modified.
