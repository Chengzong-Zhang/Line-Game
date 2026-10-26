# V3 teacher calibration: static decision draft

Status: **DRAFT / NOT FROZEN / NOT RUN**. This is a proposed new diagnostic,
not permission to start a job. No source, existing protocol, trained model,
completed game or product admission is changed by this document.

## The single gap

The current nonterminal teacher preference has not been calibrated against
natural `territory-v3` outcomes. Improving its conditional policy loss does
not yet show that its preferred moves improve the actual V3 result.

This is an evidence gap, not a finding that all old-model labels are wrong.
`multiplayer-fixed-teacher-v3.mjs` is algorithm version 3 but its source and
leaf contracts explicitly require `territory-v2`. Its nonterminal score is
expressly typed as a heuristic, not territory or win probability. Assembly
and `policy_losses` preserve the conditional target over compared placements;
there is no observed conversion of that target into a fake terminal result.

There is a concrete reason to test alignment. `MultiplayerSearch.js` counts
each touched empty component in every adjacent player's reach. The leaf then
uses only node, occupied-point and reach counts. `GameEngine.js` V3 instead
scores the union of canonical closed territory and all owned points. The
dual-rule scoring receipt demonstrates different native terminal winners
under V2/V3 for the same physical open-chain position. Those fixtures are
contract cases, not identified bad labels in the training set.

Known limits remain visible: all 296 fixed-trial cells were nonterminal;
the old natural-terminal qualification failed with 10/48 natural terminals.
The compact full 109-label assembly receipts do not give a terminal-cell
count, so this draft does not assert that all 1,872 union cells are
nonterminal. The completed fit changed the backbone using placement CE plus
parent KL; PASS-winning labels are omitted and value/PASS head parameters
are frozen. This is not supervised V3 outcome or stop-decision training.

## Smallest useful new diagnostic

The minimax teacher below is `MultiplayerSearch.MultiplayerMinimaxAI`, used
through the fixed-teacher runtime. `AIEngine.js` supplies state save/restore
helpers on this path; it does not call the ordinary two-player `MinimaxAI`.
The separate two-player defense calibration at AIEngine hash `e4305b1f…`
therefore neither qualifies nor disqualifies this multiplayer teacher. Its
own old V2 qualification evidence and the missing V3 calibration remain the
relevant boundaries.

Propose four fresh, fixed V3 development roots: native 3, 4, 5 and 6 players,
size 5, default starting points. For each, use the state after exactly four
complete rounds of the frozen current Medium policy from the canonical start.
Freeze the full source/model closure and generation recipe before observing
any outcomes. If a game ends before that root, record the missing stratum;
do not choose a replacement or read old heldout bodies.

At each root compare exactly two legal actions: Medium's first choice and
the first distinct action in one frozen 1,200-node minimax completed ranking
(PASS is an action). Keep the ranking's bound/depth metadata; a later ranked
action is not asserted to be an exact second-best minimax move. If no distinct
candidate exists, record no contrast without adding another policy or state.

Continue each candidate under the two existing response contracts: the root
actor always uses Medium; opponents use either Medium or Simple. This gives
at most **4 roots x 2 candidates x 2 responses = 16 continuation units**.
Reuse each unit's exact prefix to capture the existing 12/24-ply heuristic
values, then continue the same trajectory to a natural V3 terminal. No
forced PASS, resignation, heuristic adjudication or timeout-result label.

For each response and player count, compare the two actions' mean 12/24
preference with their final native V3 winner shares and normalized area gaps.
Also report the exact teacher-style mean over both horizons and responses
against the mean final outcome, and retain the two horizons separately.
If a prefix has already ended,
report it as a terminal identity check, not predictive calibration. Report
ties, equal outcomes, absent contrasts and censored units explicitly. The
unit of comparison is a root/response pair, not each time step as an
independent observation.

## Stop and interpretation rules

Before launch, an isolated V3 adapter must preserve the existing heuristic,
response and native-terminal contracts, and pass bounded interruption/resume,
duplicate-worker, source-corruption and STOP/PAUSE checks. Persist every move
and completed unit; resumes must not restart finished units. Freeze the
V3 adapter/protocol identities separately; do not relax old V2 assertions or
reinterpret completed V2 records. Freeze absolute budgets after a separately
authorized cost check; suggested ceilings for
review are 256 continuation plies, 30 seconds per unit and 600 seconds total,
with no budget refund or extension. These are proposed ceilings, not measured
costs or a launch instruction.

A usable diagnostic requires all planned units to finish naturally and at
least one informative nonterminal forecast/outcome comparison per player
count. A missing contrast, censored unit or tied-only stratum makes that
coverage claim inconclusive; do not refill from convenient roots. Stop on
source/evidence corruption and do not retry lack of coverage with a new seed.

Discordant rankings would provide a concrete V3 target-alignment counterexample
for the next algorithm design. Agreement would justify broader independent
V3 calibration only. Sixteen small-board continuations cannot qualify a
teacher, prove stronger play, establish large-board latency or promote
Ultimate. No fitting is part of this diagnostic.

## Existing evidence retained

- `heuristic-v2-fit-result-20261023.md`: 3,431 samples / 129 episodes,
  400 updates, fixed validation-selected update 325; no repeated fitting.
- `heuristic-strength-v2-results-r1.md` and
  `heuristic-strength-v3-results-r1.md`: both completed 32-game comparisons
  retain their failed promotion gates; algorithm version is distinct from
  the V2 game rule used in those comparisons.
- `hard-dual-rules-node-r3.json`: native terminal contract evidence.
- `teacher-qualification-v3-summary.json`: the original failed qualification.
- Existing four admission flags remain false / false / false / true.
