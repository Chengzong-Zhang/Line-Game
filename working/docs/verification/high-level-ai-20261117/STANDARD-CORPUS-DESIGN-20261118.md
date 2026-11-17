# Standard-game unlabelled corpus preparation, 2026-11-18

## Scope and frozen selection rule

The sole source is the 20 previously observed development games in `screening-v2-duel-M1UPbq/checkpoint.json`, SHA-256 `4515c01a39662ff84378fba1df526bd5d7ac51e2c4e66c792815a1275cce9e2e`, with native replay receipt SHA-256 `eab8ec89f2ab40a078230cd5061046fdeccb2ef666afc144bcdbec16d880154e`. This is the two-player, 66-point triangular g11 board, `territory-v3`, `classic`, `duel-first-unprotected-v1`. These games and their outcomes have already been observed: validation is only a development fitting check. A final blind assessment needs new independent sources.

Pair each game with its seat swap by `(opening, non-5 profile)`. Validation groups are **a-4 and b-4**; all eight other groups are training. This fixed rule precedes extraction and does not use the eight-state pilot results, game winner, estimated difficulty, or teacher feasibility. Both seats stay together. We do not claim this small convenience sample represents the wider game distribution.

Replay from a fresh native engine, capturing both nonterminal pre-opening states and each state before the recorded post-opening actions. Check each opening and game action's actor, before/after hashes and legality, exact complete opening state, profile seat, natural terminal, and exact discrete area and leaders. Each captured state is restored through the existing defensive input contract and checked against its complete serialization, including history, actor, logical edges and roots. The two opening steps are shared, not 40 independent games.

Canonical identity recursively sorts object keys, preserving array order. All occurrences of a state appearing in both splits are excluded. Within one split only the lexicographically first game/prefix ID is retained; all exclusions include IDs, reasons, hashes and retained ID where applicable. This is byte-structure identity, not proof that states with differently ordered but equivalent set arrays are distinct rule positions. No labels or game results are used for selection.

Phase is defined in advance by post-opening accepted-action prefix: early <= 5, middle 6–11, late >= 12; the two pre-opening positions count as early. Within each split, sort IDs inside each phase/actor stratum, interleave the six strata in early/middle/late and BLACK/WHITE order, then assign sequentially round-robin to four cohorts. Retain every nonduplicate position; absent strata are reported by their absence in the distribution and must not be represented as balanced. Each cohort is a complete ordered `{id, split, state}` array suitable as input to the existing serial campaign. A possible future target of 16 train and 4 validation labels per cohort is a proposal, not a selection, launch, or guarantee: feasibility and the overall eight-hour limit need separate assessment. Stop and review if cohorts lack either split.

## Outputs and execution boundary

Run only after the ongoing CPU comparison has finished and the owner requests it:

```powershell
node web/tools/verify-defensive-standard-corpus-20261118.mjs
node web/tools/prepare-defensive-standard-corpus-20261118.mjs --prepare 'C:/Users/zcz/.codex/worktrees/lifeline-alignment-20261031/line game/working/tmp/high-level-ai-20261117/standard-corpus-RUN'
```

Replace the illustrative output path with a new absolute path below this checkout's `working/tmp/high-level-ai-20261117`. The output directory must not exist. Four cohort files and an integrity-sealed preparation receipt record all selected and excluded state hashes and metadata, game groups, phase/actor counts, source closure, runtime executable and original evidence hashes. A failed/incomplete directory is evidence and is never overwritten. The tool sets no deadline and creates no campaign plan, job, label, model or evaluation. Later labeling must use the existing defensive teacher and producer; insufficient teacher budget yields no label. Training, recovery, assessment, blind evidence and product admission remain separate.
