# Local product Ultimate admission

Status: `PASS_LOCAL_ULTIMATE_ADMISSION_INTEGRATION`. This supersedes the earlier
helper-only preparation status. It is a local source change, not a production
deployment or model promotion.

The official Ultimate branch now checks the reviewed release registry after
loading and verifying the asset and before any model inference or rollout.
The registry is empty because no Ultimate candidate has passed strength and
release acceptance. Therefore a direct product request, including one caused
by an old saved selection, returns a typed refusal before READY or RESULT.
There is no experiment bypass switch on the product loader.

The existing error path pauses AI and saves the match. It now displays a short
Chinese/English message explaining that Ultimate is unaccepted and that the
match and selected difficulty are preserved. Existing choices, session format,
stored actions, model manifest and its false strength status were not changed.
The user must choose another difficulty explicitly; no save is removed and no
difficulty is silently replaced. Retrying an unchanged Ultimate selection is
refused again.

Source changes cover the new admission helper, the Runtime gate, Worker error
code forwarding, the existing application error notice and its translations.
Only the changed Worker/runtime/warmup/application/bootstrap import chain was
given cache revision `20261023-admission1`; unrelated UI imports stay unchanged.

Four short checks passed: the pure admission helper, runtime/resource loading
for 3-6 players, 16 controlled UI/save sessions with four replay checks, and four
actual Node Workers refusing Ultimate with zero READY/RESULT messages. The
runtime check loads Easy/Medium/Hard successfully without calling getTopMoves
or model.evaluate. The existing scheduler test now expects unqualified Ultimate
refusal while retaining its scheduler checks; only its syntax was checked here.
No AI decisions, performance measurements or browser tests were run.

Exact commands, compact outputs, source hashes and the Worker receipt hash are
in `ultimate-admission-integration-r1.json`. The actual Node Worker receipt is
`ultimate-admission-worker-r1.json`. File-only post-change verification confirmed
all 11 active-label tool implementations, 28 label frozen runtime/resources,
the original label protocol hash, and all 38 prepared Hard browser resources
still match their original bindings. The prepared browser will test its original
copied Worker bytes; the live product gate does not change that experiment.
