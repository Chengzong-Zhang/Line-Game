# V4d: remove the observed conflicting runtime option

This is one separately frozen revision of the synthetic compiled-host gate,
not a rerun or resume of closed V4c r1. The native host rejected the V4c
runtimeconfig because rollForward and applyPatches were both present.

## Evidence and minimal change

Immediate parent: v3-cost-compiled-host-v4c-r1-manifest.json, SHA256
12e274e253ae1bf6f71bd0358ac4f293b10cb694d1589ecd42d2b008e79bd865.
Retain its complete 393 source identities and roles and the original V3
183-entry retainedBaseline. Derive the new union from metadata preparation;
an expected count is not an observed count.

Supporting analysis: v3-cost-compiled-host-v4c-r1-failure-static-analysis.md,
SHA256 38e79c982ea4499cbbddcdbeb4202f6deb99f3a11dcfee34da97337f06053d1f.
The rejection is directly observed. Successful launch with the replacement
configuration is not yet established by this static explanation.

Add the separate source template v3-cost-compiled-host-v4d.runtimeconfig.json.
It contains exactly one root object property, runtimeOptions, with exactly
three properties: string tfm=net8.0, a two-property framework object with
string name=Microsoft.NETCore.App and version=8.0.21, and string
rollForward=Disable. Remove applyPatches only from this new template and new
strict expected contract. Do not accept old/new forms as alternatives.

Keep recursive duplicate-key rejection, JSON kind/type checks, root and
framework cardinality, whole-object equivalence, leased source identity,
and byte-exact output/template hashes. The existing Main compares the
manifest contract generically, so its original bytes remain unchanged.

Unchanged files and SHA256:

- v3-cost-compiled-host-v4.cs:
  57c5e2a601ecfb8b00b79aace13c0f182234c4153e9c5913ee1158b8e3fe30ce
- v3-cost-job-guardian-v3.cs:
  823a6262c3001f108252427d5a51db6fb2ac87cff2114b23b1f40ca898eaaa97
- v3-cost-job-controlled-entry-v3.mjs:
  4b1cb98489ea79d12e69e6c45733f5763f485363da8c95f99e818c1f6972e24a
- Old v3-cost-compiled-host-v4.runtimeconfig.json:
  fee8ef7fcb8eb5d7fab9c6ad012678afd7cb5cc7612a7b976ce24e1173c88ce8

Keep generated output names guardian-v4.dll, guardian-v4.runtimeconfig.json,
and build-receipt.json, inner V4 schemas, assembly/entry identities and source
paths. The new source template name does not change the generated slot.

## Preserved execution contract

Preserve exact target .NET 8.0.21 checks, CoreLib path/hash/MVID, target
directory inventory, native hostfxr/hostpolicy/CoreCLR observations and the
approved resolver environment. Parent .NET 10 helper load cannot substitute
for actual child runtime evidence. Preserve all compiler/runtime/reference
inputs, the single options constructor/Compilation/GetEntryPoint/Emit path,
display call accounting, explicit module-name repair, 20 actual option
observations and before/after input checking. No signing-option edits.

Keep fresh guardian per case, original 191-file bootstrap work measured from
the case origin, full source checking in Main, same-stream leases, exact
process creation/image/held-handle identities, sealed phase journals,
independent exit observations, UNKNOWN hold and negative rejection causes.
Retain all five cases and shared mutex Local\LifelineV4CompiledHostGate-.

Original STOP/Job/observer/closure boundaries remain 2/4/5/6 seconds. Outer
cleanup/total remain 55/60 seconds, with the original 3-second final reserve.
The one shared build and all compiler preparation remain within the outer
suite budget. No warmup, preliminary dotnet/config trial, alternate compiler
or runtime, extra Emit, retry, resume or deadline extension is permitted.

## New identity, review and one execution

Use new prepare-v3-cost-compiled-host-v4d.ps1,
verify-v3-cost-compiled-host-v4d.ps1 and
run-v3-cost-compiled-host-gate-v4d.ps1. Set a distinct mechanismRevision and
outer/checker envelope/case/suite labels. Use only
local_artifacts/multiplayer-20261023/v3-cost-compiled-host-v4d-r1 and compact
receipts with the same prefix. All previous runs and frozen bytes stay closed.

Independent static review must resolve must-fix findings before metadata-only
prepare freezes source hashes, roles, paths and copies. Preparation does not
execute the candidate, compiler or fixtures. Root verifies the source union,
active processes and coordinated serial computation window before the unique
gate. Any failure closes the run without retry. Preserve partial outputs and
raw bytes; diagnosis and compact archival remain allowed.

Acceptance requires the unique build to pass, build closure independently
received before case origins, all five cases passed and closed with original
deadlines, exact held-process exit proofs and unchanged source identities.
Successful compilation, host launch or timely failure closure alone is not
mechanism acceptance. Report actual invocation counts and each unrun case.
Keep case QPC, outer Stopwatch and root tool transcriptions distinct.

## Scope after the mechanism

Even a full synthetic PASS does not admit real cost or training. Separately
bind the real core and cover real kill/proposal/continuation recovery first;
V1 prepare continues to reject these mechanism-only receipts. This revision
does not modify product, models, search budgets, Ultimate qualification or
deployed assets. It supports no AI strength or universal one-second claim.
