# V4 compiled guardian host: independent implementation review

Status: **STATIC_REVIEW_COMPLETE / NO_REMAINING_MUST_FIX / NOT_EXECUTION_ADMISSION**.
Reviewer: `multiplayer_data`. Date: 2026-10-23.

This review covers only the exact source bytes below. The reviewer read the
new implementation, the accepted V4 design and the relevant unchanged V3
interfaces, then independently hashed the final files. No candidate source
was submitted to a syntax parser or compiler. No preparer, host, fixture,
model, game, training job or timing probe was executed by this review.
Repository status, branch and remote were inspected; unrelated local changes
were preserved. The reviewer changed only this new document.

## Reviewed snapshot

Paths in the first seven rows are relative to `web/tools/experiments/`.
The final two are relative to this document's directory. Byte counts are file
lengths, and SHA256 values bind raw file bytes.

| File | Bytes | SHA256 |
| --- | ---: | --- |
| `prepare-v3-cost-compiled-host-v4.ps1` | 16275 | `68d764cb606fd565695dd47a221bdb39b3dfa38650b29bc23c444b4281d65fe0` |
| `run-v3-cost-compiled-host-gate-v4.ps1` | 22614 | `286e0e77b09c356daaa2e10062c339e3715597a10ba0ce004da6b2b0799f8aa9` |
| `verify-v3-cost-compiled-host-v4.ps1` | 87410 | `73927e3a5d9b9d9180a36dd0dd9d52dad2eab69f0ca14b67c4a11dadb9c3b079` |
| `v3-cost-compiled-host-v4.cs` | 45490 | `57c5e2a601ecfb8b00b79aace13c0f182234c4153e9c5913ee1158b8e3fe30ce` |
| `v3-cost-compiled-host-v4.runtimeconfig.json` | 198 | `fee8ef7fcb8eb5d7fab9c6ad012678afd7cb5cc7612a7b976ce24e1173c88ce8` |
| `v3-cost-job-guardian-v3.cs` (unchanged) | 41278 | `823a6262c3001f108252427d5a51db6fb2ac87cff2114b23b1f40ca898eaaa97` |
| `v3-cost-job-controlled-entry-v3.mjs` (unchanged) | 3961 | `4b1cb98489ea79d12e69e6c45733f5763f485363da8c95f99e818c1f6972e24a` |
| `v3-cost-compiled-host-v4-design-draft.md` | 24255 | `4331d42eb4efc018ca2736cb1bdb54922e08ab3a5cbbddf9d5ed35d10929f017` |
| `v3-cost-compiled-host-v4-design-review.md` | 10294 | `c708d894454fdb1cf4dc3fad00e3f63767d66273f1abc26757afe47d65ffe9d2` |

Raw-byte verification uses `Get-FileHash -LiteralPath <file> -Algorithm SHA256`
and `(Get-Item -LiteralPath <file>).Length`. These read-only observations are
not preparation or execution receipts. Any subsequent implementation change
invalidates this snapshot and requires an updated review before freezing.

## Static contract findings

1. **Preparation retains the old evidence.** The preparer requires the fixed
   V3 r1 manifest hash and all 183 original source identities. It augments that
   map with V4 sources, contracts, the explicit JSON parser dependency and
   selected target-host/runtime files. Provenance roles do not exempt retained
   entries from the Main source sweep. Full-union counts are computed from the
   map rather than inferred from the baseline. The unchanged product hashes
   are checked against the baseline. Fresh source copies and manifest writes
   use a new run directory; there is no compiler or process launch in this
   preparer.
2. **One explicit build path is present.** The checker reads the unchanged
   core and new Main as two syntax trees, with 168 sorted selected .NET 8
   implementation references plus six compiler inputs. Its intended options
   are C# 12, X64, ConsoleApplication, Release, deterministic, unsafe disabled
   and nullable disabled. The final code supplies the 27 constructor arguments
   explicitly. It records actual `Compilation.References`, the static
   `int Main(string[])` signature and the emitted PE entry token. It contains
   one selected eleven-argument Roslyn Emit invocation and no alternate
   compiler, Add-Type path, retry or warmup invocation.
3. **Build failure counts are separated.** `emitAttempted`/`emitAttemptCount`
   describe reaching the sole reflection call. A returned call or an exception
   chain containing `TargetInvocationException` records target entry; a
   binding failure keeps `emitInvoked=false` and both actual invocation counts
   at zero. A successful receipt additionally requires completed successful
   Emit, exact output identities and the checker helper load. The checker
   inspects entry metadata and helper types without calling Main or
   `Guardian.Run`. No effectful module initializer or static initializer is
   present in the new Main.
4. **Host trust begins in the parent.** The case origin is established before
   per-case inventory and bootstrap validation. The parent opens each selected
   execution file with read access and `FileShare.Read`, hashes that same held
   stream, then starts the exact dotnet image. Its 191-file bootstrap consists
   of the 186 selected host/runtime files plus the current DLL, runtimeconfig,
   manifest, build receipt and raw request. Leases survive until independently
   observed guardian exit. Main's later self-observation supplements this
   parent trust chain; it is not treated as prior authorization to execute.
5. **Runtime roles and resolver selection remain distinct.** Compiler and
   observer descriptors refer to the existing PowerShell runtime. Main checks
   the actual target CoreLib against the .NET 8 target descriptor. The exact
   runtimeconfig pins `net8.0`, framework 8.0.21, disabled roll-forward and
   `applyPatches=false`. Installed framework/hostfxr version inventories are
   compared without claiming that only one version is installed. Resolver
   prefixes include `COREHOST_` as well as `DOTNET_`, `CORECLR_`, `COR_` and
   `COMPlus_`; allowed values are set and checked explicitly. Main records
   required native modules, and the parent independently observes the retained
   process's selected modules before acknowledging READY.
6. **JSON and suite identities cross the language boundary explicitly.** The
   preparer creates `hostSpecJson` once. Consumers hash its original UTF-8
   string, reject duplicate JSON keys and compare the parsed structure with
   `hostSpec`; they do not reserialize it to obtain the expected hash. The
   runtimeconfig booleans are type-checked. Main checks the exact CLI set,
   original request bytes, current manifest/build tuple, ordered references,
   output hashes, entry signature and token. The checker now requires the
   host observation's manifest/run/request/invocation fields and explicitly
   matches the embedded V3 core report's assembly, build receipt, manifest and
   suite token to the current V4 run. Keeping the inner V3 schema does not
   admit an old V3 receipt.
7. **Negative cases reach the intended owner.** Parent bootstrap checks raw
   request bytes and execution artifacts without preempting wrong-source,
   wrong-token or existing-output semantics. Main retains the exact-run mutex
   before its STOP rejection, so an active duplicate can reject for ownership.
   The checker requires each negative's exact original error and zero dispatch;
   a timeout rejection cannot substitute for the intended negative result.
8. **Original clocks and closure checks are preserved.** The wrapper/core
   combination retains +2/+4/+5/+6-second behavior, with the native
   ownership/ACK semantics in the unchanged core.
   The outer retains its original +55/+60-second envelope, and the checker
   retains the three-second final reserve. There is no rebased per-case clock
   for duplicate or negative invocations. The outer independently checks that
   receiving `BUILD_CLOSED` precedes each case origin, without a new ACK
   protocol, and requires five closed successful cases and checker exit.
9. **Unknown exit remains failure.** The parent arms the original +5-second
   fallback after obtaining the guardian's exact spawn identity. Failed setup
   and cleanup preserve per-call termination observations separately from
   held-handle wait/exit evidence. Cleanup uses the existing +5500 ms bounded
   observation window. An unknown exit does not cancel the timer, dispose its
   witness or release execution leases; it produces failed sealed evidence and
   enters the original outer fail-safe hold. Late cleanup uses a separate
   suite journal instead of modifying sealed case evidence.

## Review issues closed in this snapshot

- The preparer's runtimeconfig type checks and duplicate-key rejection were
  made explicit; the parser dependency and X64/environment contract are bound.
- The outer now rejects duplicate JSON keys at its manifest, host-spec,
  baseline, receipt and external-event consumption points. Its JSON parse call
  supplies the options argument explicitly.
- The checker now validates the complete current V4 tuple in host observations
  and embedded core reports. Main supplies the corresponding invocation root.
- Emit attempt and actual target invocation are no longer conflated on a
  reflection binding failure, and the compilation-options constructor no
  longer relies on PowerShell filling C# optional arguments.

No remaining must-fix issue was identified in the final static snapshot.
This is a bounded source review, not a proof that every possible defect has
been excluded.

## Unproven behavior and admission boundary

Compilation success, PowerShell-to-Roslyn binding, loading the .NET 8 artifact
for helper types inside the .NET 10 checker, fresh dotnet startup, actual native
module presence, negative timing and all native lifecycle cases remain
unexecuted for these V4 bytes. In particular, neither bootstrap duration nor
the `BUILD_CLOSED` receive ordering has been measured. The runtime selection
checks have the design's local, non-hostile-update drift scope; they do not
prove the complete Windows/native CLR/JIT dependency universe.

The original V3 r1 failure remains unchanged: admission stopped during its
first source sweep before any controlled Node dispatch. This V4 static review
does not turn that failure into success. It does not qualify a teacher, admit
real-cost work, complete calibration or training, verify AI strength or a
one-second response bound, promote a model, or publish a product change.

The new implementation is ready for the parent's final source-identity and
authorization decision. This document itself grants no permission to prepare,
compile, execute, retry or extend a deadline. Any separately authorized unique
gate must freeze these reviewed bytes and preserve its original result,
including a failure, without changing the old evidence.
