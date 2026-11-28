# Ultimate refusal wording follow-up

Status: `PASS_LOCAL_ULTIMATE_ADMISSION_WORDING_R2`. The r1 receipts are preserved.
Only the restored-save helper notice and Chinese/English application notice
changed after r1. They now say that Ultimate is unaccepted, AI turns are paused,
and the match/difficulty selection is preserved. They no longer imply that the
existing application can switch a saved match's AI difficulty mid-game.
No mid-game switching feature was added.

The helper, controlled UI/session and actual Node Worker refusal checks were
rerun and passed. The controlled check again covered 16 sessions and four replays;
the four real Workers again returned a typed refusal with zero READY/RESULT
messages. Other integration behavior and the r1 frozen-isolation findings are
unchanged. No model decision or browser test was run.

`ultimate-admission-integration-r2.json` records these commands, outputs and
changed-source hashes. `ultimate-admission-worker-r2.json` holds the new Worker
receipt. The earlier r1 prose about choosing another difficulty to continue an
existing match is superseded by this narrower wording.
