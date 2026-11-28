# Conditional v2 launch verification

Latest execution status: `PASS_CONDITIONAL_V2_LAUNCH_FIXTURE`, r2, twelve
checks, 63.722 seconds, exit 0; see `conditional-launch-v2-r2.json`. The actual
outer timeout was 210 seconds. The r2 run used the allocated exclusive CPU
window; it was not a performance or playing-strength measurement. Post-run
inspection found no process whose exact command referenced the r2 run root.
The main supervisor was `COMPLETE` and its original-deadline guard was
`COMPLETE_BEFORE_ORIGINAL_DEADLINE`; the lost-ack supervisor was `STOPPED` and
its guard was `TERMINAL_SUPERVISOR`, with no active worker PID in either root.

The earlier r1 receipt and run directory remain unchanged. That attempt failed
after 33.188 seconds because the fixture read a mutable supervisor state twice
across an atomic replacement and treated two valid versions as artifact drift.
The old launcher and verifier bytes are archived under `web/tools/experiments/`.
The r2 fix reads each mutable state once and validates that byte snapshot's full
seal; immutable artifact checks retain their strict read/identity behavior.
The primitive progress counter is polled until paused/completed checkpoints can
be read strictly. The worker, loader, recovery verifier and shared supervisor
were unchanged. The r1 run shared CPU with the separately authorized append
evaluation; neither run supplies latency or strength evidence.

The original preparation notes follow for provenance. Their `NOT_RUN` status
describes preparation time and is superseded only by the bounded synthetic r2
result above; no real fitting or full-model numerical verification was run.

Status: `STATIC_IMPLEMENTED_NOT_RUN`. The CPU/CUDA recovery receipts remain valid
for their unchanged worker, loader, core, network, recovery verifier and supervisor
sources. This new fixture and the launcher are not in that recovery source list.
The launcher now has a fixture-only lost-ack injection that exercises its existing
fail-closed STOP path. Real protocols reject that test flag.

`verify-multiplayer-conditional-launch-v2.mjs` requires the current CPU recovery
receipt and exactly the same independently audited synthetic assembly. It reuses
the recovery fixture's saved parent model and configuration, performs twelve small
CPU updates with a deliberate delay for pause observation, and uses the actual
prepare → detached dispatcher → supervisor → worker → deadline guard chain.

The bounded cases cover preparation without launch, actual new supervisor/worker
acknowledgement, duplicate rejection without stopping the existing job, pause and
worker exit, resumed new PID with identical original-deadline bytes, completion,
byte-preserving completed relaunch, candidate corruption rejection, resealed stale
recovery-proof rejection, expired original budget rejection, STOP before dispatch,
and lost acknowledgement after dispatch followed by worker/guard termination.
The expired-budget negative uses a separately prepared synthetic root; no original
deadline or earlier evidence is edited. Temporary candidate corruption is restored
in a `finally` block and belongs only to the new fixture.

The fixture has a 180-second internal wall cap and a STOP/child cleanup finalizer.
The proposed outer cap is 210 seconds. This is a requested limit, not a measured
runtime or a recovery PASS. Child stdout/stderr and exit codes persist locally.
The main recovery verifier and trainer are not edited or rerun by this fixture.

Prepared invocation, only after resource handoff:

```powershell
node web/tools/verify-multiplayer-conditional-launch-v2.mjs --root local_artifacts/multiplayer-20261023/conditional-launch-v2-r1 --output docs/verification/multiplayer-20261022/conditional-launch-v2-r1.json --recovery-verification docs/verification/multiplayer-20261022/conditional-recovery-v2-cpu-r2.json --python C:/Users/zcz/anaconda3/envs/rl310/python.exe --data-root local_artifacts/multiplayer-20261023/conditional-append-fixture-v1-r1/positive/assembled --assembly-audit local_artifacts/multiplayer-20261023/conditional-append-fixture-v1-r1/positive/audit.json --cost-exclusions local_artifacts/multiplayer-20261023/conditional-assembly-fixture-v3-r3/cost-exclusions.json
```

Neither this test nor the prior CPU/CUDA synthetic recovery proves real full-model
numerics, teacher qualification, completed training, strength, browser behavior,
production acceptance or the ordering of the four AI difficulty tiers.
