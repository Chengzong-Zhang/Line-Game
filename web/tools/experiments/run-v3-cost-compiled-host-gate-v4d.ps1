param(
    [Parameter(Mandatory=$true)][string]$RunRoot,
    [Parameter(Mandatory=$true)][string]$Out,
    [Parameter(Mandatory=$true)][string]$Manifest,
    [Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{64}$')][string]$ExpectedManifestSha256
)
# V4d independent outer: separate three-field runtime configuration contract.
# All preparation/one Emit remains inside the original 60-second envelope.
# Each case includes its bootstrap leases/hashes before spawn; no retry/resume.
$ErrorActionPreference = 'Stop'
$outerOriginTimestamp=[Diagnostics.Stopwatch]::GetTimestamp()
$clock = [Diagnostics.Stopwatch]::StartNew()
$startedEpoch = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$deadlineEpoch = $startedEpoch + 60000
$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../..')).Path
$run = (Resolve-Path -LiteralPath $RunRoot).Path
$manifestPath = (Resolve-Path -LiteralPath $Manifest).Path
$outPath = [IO.Path]::GetFullPath($Out,$repo)
if (Test-Path -LiteralPath $outPath) { throw 'Fresh immutable outer receipt required' }
$child = $null; $childStarted = $false; $forced = $false
$held = $false; $mutex = $null; $stdoutTask = $null; $stderrTask = $null
$lines = [Collections.Generic.List[string]]::new()
$events = [Collections.Generic.List[object]]::new()
$manifestData = $null
$result = [ordered]@{
    schema='lifeline-v3-cost-compiled-host-outer-v4d'; mechanismRevision='runtime-config-v4d'; status='PREFLIGHT'; fixture=$true
    run=$run; startedEpochMs=$startedEpoch; originalDeadlineEpochMs=$deadlineEpoch
    originTimestamp=[string]$outerOriginTimestamp;timestampFrequency=[Diagnostics.Stopwatch]::Frequency
    maximumTotalMs=60000; forcedStopAtMs=55000; manifestSha256=$ExpectedManifestSha256
    realCostAdmitted=$false; calibrationComplete=$false; teacherQualified=$false
    compilerContract='one-direct-roslyn-emit-inside-original-suite-envelope'; coldContract='fresh-dotnet-process-no-entry-warmup'
    strengthVerified=$false; productionPromoted=$false; processDispatched=$false
}
function Hash-File([string]$Path) { return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() }
function Hash-Text([string]$Text) { return [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($Text))).ToLowerInvariant() }
function Assert-UniqueJsonKeys([System.Text.Json.JsonElement]$Element) {
    if ($Element.ValueKind -eq [System.Text.Json.JsonValueKind]::Object) {
        $keys=[Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
        foreach ($property in $Element.EnumerateObject()) {
            if (-not $keys.Add($property.Name)) { throw "Duplicate JSON key: $($property.Name)" }
            Assert-UniqueJsonKeys $property.Value
        }
    } elseif ($Element.ValueKind -eq [System.Text.Json.JsonValueKind]::Array) {
        foreach ($item in $Element.EnumerateArray()) { Assert-UniqueJsonKeys $item }
    }
}
function Read-StrictJson([string]$Text) {
    $document=[System.Text.Json.JsonDocument]::Parse($Text,[System.Text.Json.JsonDocumentOptions]::new())
    try { Assert-UniqueJsonKeys $document.RootElement }
    finally { $document.Dispose() }
    return ($Text | ConvertFrom-Json -AsHashtable)
}
function Assert-Equivalent([object]$Expected,[object]$Actual,[string]$Location) {
    if ($Expected -is [Collections.IDictionary]) {
        if ($Actual -isnot [Collections.IDictionary] -or $Expected.Count -ne $Actual.Count) { throw "Object shape differs: $Location" }
        foreach ($key in $Expected.Keys) {
            if (-not $Actual.Contains($key)) { throw "Missing field: $Location.$key" }
            Assert-Equivalent $Expected[$key] $Actual[$key] "$Location.$key"
        }
    } elseif ($Expected -is [array]) {
        if ($Actual -isnot [array] -or $Expected.Count -ne $Actual.Count) { throw "Array shape differs: $Location" }
        for ($i=0;$i -lt $Expected.Count;$i++) { Assert-Equivalent $Expected[$i] $Actual[$i] "$Location[$i]" }
    } elseif ($null -eq $Expected) {
        if($null -ne $Actual){throw "Expected null: $Location"}
    } elseif ($null -eq $Actual -or $Expected.GetType() -ne $Actual.GetType() -or $Expected -cne $Actual) { throw "Typed value differs: $Location" }
}
function Assert-Inputs {
    if ((Hash-File $manifestPath) -cne $ExpectedManifestSha256) { throw 'Frozen manifest changed' }
    foreach ($entry in $manifestData.sourceHashes.GetEnumerator()) {
        if ($clock.ElapsedMilliseconds -ge 59000) { throw 'Original total budget leaves no audit reserve' }
        if ((Hash-File $entry.Key) -cne $entry.Value) { throw "Frozen source changed: $($entry.Key)" }
    }
}
function Record-Line([string]$Line) {
    if ($null -eq $Line) { return }
    $lines.Add($Line)
    try {
        $parsed = Read-StrictJson $Line
        if ($parsed.event -in @('CASE_CLOSED','SUITE_CLOSED','GUARDIAN_SPAWNED','BUILD_PHASE','BUILD_CLOSED')) {
            $events.Add(@{ receivedAtOuterMs=$clock.Elapsed.TotalMilliseconds; receivedEpochMs=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(); receivedTimestamp=[string][Diagnostics.Stopwatch]::GetTimestamp(); timestampFrequency=[Diagnostics.Stopwatch]::Frequency; payload=$parsed })
        }
    } catch { }
}
try {
    $runKey = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($run.ToLowerInvariant()))).ToLowerInvariant()
    $mutex = [Threading.Mutex]::new($false,('Local\LifelineV4CompiledHostGate-' + $runKey))
    try { $held = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $held = $true }
    if (-not $held) { throw 'Another gate owns this run; no dispatch or STOP' }
    if (Test-Path -LiteralPath (Join-Path $run 'gate-envelope.json')) { throw 'Completed or interrupted gate cannot restart' }
    if ((Hash-File $manifestPath) -cne $ExpectedManifestSha256) { throw 'Unexpected manifest identity' }
    $manifestData = Read-StrictJson ([IO.File]::ReadAllText($manifestPath))
    if ($manifestData.mechanismRevision -cne 'runtime-config-v4d' -or $manifestData.id -cne 'v3-cost-compiled-host-v4d-r1' -or [IO.Path]::GetFileName($run) -cne $manifestData.id) { throw 'Only the unique V4d revision/run is accepted' }
    if ($manifestData.schema -ne 'lifeline-v3-cost-compiled-host-manifest-v4' -or $manifestData.scope -ne 'mechanism-only' -or $manifestData.fixture -ne $true -or $manifestData.realCostAdmitted -ne $false) { throw 'Only the fixed synthetic mechanism gate is allowed' }
    foreach ($pair in @(@('suiteTotalMs',60000),@('suiteKillAtMs',55000),@('caseTotalMs',6000),@('stopAtMs',2000),@('jobKillAtMs',4000),@('observerKillAtMs',5000),@('finalReserveMs',3000))) {
        if ($manifestData[$pair[0]] -ne $pair[1]) { throw "Frozen budget differs: $($pair[0])" }
    }
    if ($manifestData.repoRoot -ne $repo) { throw 'Repository identity differs' }
    if ($manifestData.runRoot -cne $run) { throw 'Frozen run identity differs' }
    if ($manifestData.compilerContract -cne 'one-direct-roslyn-emit-inside-original-suite-envelope' -or $manifestData.coldContract -cne 'fresh-dotnet-process-no-entry-warmup') { throw 'Only the new V4 compiled-host contract is allowed' }
    foreach ($required in @($PSCommandPath,(Join-Path $PSScriptRoot 'verify-v3-cost-compiled-host-v4.ps1'),(Join-Path $PSScriptRoot 'v3-cost-job-guardian-v3.cs'),(Join-Path $PSScriptRoot 'v3-cost-compiled-host-v4.cs'),(Join-Path $PSScriptRoot 'v3-cost-compiled-host-v4.runtimeconfig.json'),(Join-Path $PSScriptRoot 'v3-cost-job-controlled-entry-v3.mjs'),(Join-Path $PSScriptRoot 'prepare-v3-cost-compiled-host-v4.ps1'),(Join-Path $repo 'docs/verification/multiplayer-20261022/v3-cost-compiled-host-v4-design-draft.md'),(Join-Path $repo 'docs/verification/multiplayer-20261022/v3-cost-compiled-host-v4-design-review.md'),(Join-Path $repo 'docs/verification/multiplayer-20261022/v3-cost-compiled-host-v4-implementation-review.md'),$manifestData.nodePath,$manifestData.pwshPath,$manifestData.dotnetPath)) {
        if (-not $manifestData.sourceHashes.ContainsKey($required)) { throw "Frozen source closure omits $required" }
    }
    foreach ($required in @((Join-Path $PSScriptRoot 'verify-v3-cost-compiled-host-v4d.ps1'),(Join-Path $PSScriptRoot 'prepare-v3-cost-compiled-host-v4d.ps1'),(Join-Path $PSScriptRoot 'v3-cost-compiled-host-v4d.runtimeconfig.json'),(Join-Path $repo 'docs/verification/multiplayer-20261022/v3-cost-compiled-host-v4d-protocol.md'),(Join-Path $repo 'docs/verification/multiplayer-20261022/v3-cost-compiled-host-v4d-implementation-static-review.json'))) {
        if (-not $manifestData.sourceHashes.ContainsKey($required)) { throw "V4d source closure omits $required" }
    }
    $parent=$manifestData.parentRevision
    if($parent.id -cne 'v3-cost-compiled-host-v4c-r1' -or $parent.sourceCount -ne 393 -or $parent.manifestSha256 -cne '12e274e253ae1bf6f71bd0358ac4f293b10cb694d1589ecd42d2b008e79bd865' -or (Hash-File $parent.manifestPath) -cne $parent.manifestSha256 -or $manifestData.sourceHashes[$parent.manifestPath] -cne $parent.manifestSha256){throw 'Closed V4c parent identity differs'}
    $parentData=Read-StrictJson ([IO.File]::ReadAllText($parent.manifestPath))
    if($parentData.sourceHashes.Count -ne 393 -or $parentData.identityRoles.Count -ne 393){throw 'Complete V4c parent source closure required'}
    foreach($entry in $parentData.sourceHashes.GetEnumerator()) {
        if($manifestData.sourceHashes[$entry.Key] -cne $entry.Value){throw 'A closed V4c identity was removed or changed'}
        foreach($role in $parentData.identityRoles[$entry.Key]){if($manifestData.identityRoles[$entry.Key] -cnotcontains $role){throw 'A closed V4c identity role was removed'}}
    }
    if($manifestData.sourceHashes.Count -ne 401 -or $manifestData.identityRoles.Count -ne 401){throw 'Expected complete 401-entry V4d source/role union'}
    if (-not $manifestData.buildSpec -or -not $manifestData.compilerInputs -or $manifestData.compilerInputs.Count -eq 0) { throw 'Shared build specification or compiler identity closure missing' }
    foreach ($entry in $manifestData.compilerInputs.GetEnumerator()) {
        if (-not $manifestData.sourceHashes.ContainsKey($entry.Key) -or $manifestData.sourceHashes[$entry.Key] -cne $entry.Value) { throw 'Compiler input is not bound by complete source checks' }
    }
    if ($manifestData.retainedBaseline.manifestSha256 -cne 'da87184aa3040488a5a9e2aee7a738033a3cd404da34d0adcb843187f814d0c0' -or (Hash-File $manifestData.retainedBaseline.manifestPath) -cne $manifestData.retainedBaseline.manifestSha256) { throw 'Original V3 provenance identity differs' }
    $baseline=Read-StrictJson ([IO.File]::ReadAllText($manifestData.retainedBaseline.manifestPath))
    if ($baseline.sourceHashes.Count -ne 183) { throw 'Original 183-entry baseline is required' }
    Assert-Equivalent $baseline.sourceHashes $manifestData.retainedBaseline.sourceHashes 'retainedBaseline.sourceHashes'
    foreach($entry in $baseline.sourceHashes.GetEnumerator()) { if($manifestData.sourceHashes[$entry.Key] -cne $entry.Value){throw 'A retained baseline identity was removed or changed'} }
    if ((Hash-Text $manifestData.hostSpecJson) -cne $manifestData.hostSpecSha256) { throw 'Host specification byte-string hash differs' }
    Assert-Equivalent (Read-StrictJson $manifestData.hostSpecJson) $manifestData.hostSpec 'hostSpec'
    if($manifestData.compilerSpec.referenceMode -cne 'explicit-net8-runtime-implementation-assemblies' -or $manifestData.compilerSpec.references.Count -ne 168 -or $manifestData.targetRuntime.files.Count -ne 184 -or $manifestData.hostSpec.bootstrapFiles.Count -ne 186) { throw 'Inventoried V4 compiler/host closure differs' }
    Assert-Inputs
    $envelope = @{ schema='lifeline-v3-compiled-host-original-budget-v4d'; mechanismRevision='runtime-config-v4d'; originEpochMs=$startedEpoch; deadlineEpochMs=$deadlineEpoch; totalMs=60000; forcedStopAtMs=55000; noResume=$true; manifestSha256=$ExpectedManifestSha256 }
    [IO.File]::WriteAllText((Join-Path $run 'gate-envelope.json'),(($envelope|ConvertTo-Json -Compress)+"`n"),[Text.UTF8Encoding]::new($false))
    $info = [Diagnostics.ProcessStartInfo]::new()
    $info.FileName = $manifestData.pwshPath
    $info.UseShellExecute=$false; $info.CreateNoWindow=$true; $info.WorkingDirectory=$repo
    $info.RedirectStandardOutput=$true; $info.RedirectStandardError=$true
    foreach ($arg in @('-NoLogo','-NoProfile','-NonInteractive','-File',(Join-Path $PSScriptRoot 'verify-v3-cost-compiled-host-v4d.ps1'),'-RunRoot',(Join-Path $run 'cases'),'-Out',(Join-Path $run 'gate-result.json'),'-Manifest',$manifestPath,'-ExpectedManifestSha256',$ExpectedManifestSha256,'-AbsoluteDeadlineEpochMs',[string]$deadlineEpoch)) { $info.ArgumentList.Add($arg) }
    if ($clock.ElapsedMilliseconds -ge 5000) { throw 'Bootstrap consumed its fixed pre-dispatch reserve' }
    $child=[Diagnostics.Process]::new(); $child.StartInfo=$info
    if (-not $child.Start()) { throw 'Checker did not start' }
    $childStarted=$true; $result.processDispatched=$true
    $result.checkerPid=$child.Id; $result.checkerCreationFileTime=[string]$child.StartTime.ToUniversalTime().ToFileTimeUtc()
    $null=$child.Handle # Keep the exact process handle; never reopen a saved PID.
    $stdoutTask=$child.StandardOutput.ReadLineAsync(); $stderrTask=$child.StandardError.ReadToEndAsync()
    while (-not $child.HasExited -and $clock.ElapsedMilliseconds -lt 55000) {
        while ($null -ne $stdoutTask -and $stdoutTask.IsCompleted) {
            if ($clock.ElapsedMilliseconds -ge 55000) { break }
            $line=$stdoutTask.GetAwaiter().GetResult()
            if ($null -eq $line) { $stdoutTask=$null; break }
            Record-Line $line; $stdoutTask=$child.StandardOutput.ReadLineAsync()
        }
        $null=$child.WaitForExit(20)
    }
    if (-not $child.HasExited) { $forced=$true; $child.Kill($true) }
    $remaining=[Math]::Max(0,58500-$clock.ElapsedMilliseconds)
    if (-not $child.WaitForExit([int]$remaining)) { throw 'Owned checker did not exit within original cleanup reserve' }
    $result.checkerExitObservedAtMs=$clock.Elapsed.TotalMilliseconds
    $result.checkerExitCode=$child.ExitCode
    while ($null -ne $stdoutTask -and $clock.ElapsedMilliseconds -lt 59000) {
        if (-not $stdoutTask.Wait([int][Math]::Max(1,59000-$clock.ElapsedMilliseconds))) { throw 'Checker stdout close exceeded original reserve' }
        $line=$stdoutTask.GetAwaiter().GetResult()
        if ($null -eq $line) { $stdoutTask=$null; break }
        Record-Line $line; $stdoutTask=$child.StandardOutput.ReadLineAsync()
    }
    if (-not $stderrTask.Wait([int][Math]::Max(1,59000-$clock.ElapsedMilliseconds))) { throw 'Checker stderr close exceeded original reserve' }
    [IO.File]::WriteAllText((Join-Path $run 'gate.stdout.log'),(($lines -join "`n")+"`n"),[Text.UTF8Encoding]::new($false))
    [IO.File]::WriteAllText((Join-Path $run 'gate.stderr.log'),$stderrTask.GetAwaiter().GetResult(),[Text.UTF8Encoding]::new($false))
    Assert-Inputs; $result.sourcesUnchanged=$true
    $gatePath=Join-Path $run 'gate-result.json'
    if (-not (Test-Path -LiteralPath $gatePath)) { throw 'Checker final receipt missing; partial evidence retained' }
    $gate=Read-StrictJson ([IO.File]::ReadAllText($gatePath))
    $result.gateReceiptSha256=Hash-File $gatePath
    $result.checkerStatus=$gate.status
    $buildEvents=@($events | Where-Object {$_.payload.event -eq 'BUILD_CLOSED'})
    $result.buildCloseEventCount=$buildEvents.Count
    if ($buildEvents.Count -eq 1) {
        $buildPath=Join-Path $run 'build/build-receipt.json'
        $assemblyPath=Join-Path $run 'build/guardian-v4.dll'
        $runtimeConfigPath=Join-Path $run 'build/guardian-v4.runtimeconfig.json'
        $buildEvent=$buildEvents[0].payload
        if ($buildEvent.path -cne $buildPath -or (Hash-File $buildPath) -cne $buildEvent.sha256) { throw 'Build close event does not bind the unique current-run receipt' }
        $build=Read-StrictJson ([IO.File]::ReadAllText($buildPath))
        if($build.mechanismRevision -cne 'runtime-config-v4d'){throw 'Build is not the current V4d checker revision'}
        $result.buildReceiptSha256=$buildEvent.sha256
        $result.buildSucceeded=$build.buildSucceeded
        $result.buildInProcess=$build.buildInProcess
        $result.emitInvoked=$build.emitInvoked
        $result.actualEmitCount=$build.actualEmitCount
        $result.actualEmitInvocations=$build.actualEmitInvocations
        if ($build.schema -cne 'lifeline-v3-cost-compiled-host-build-v4' -or $build.buildMethod -cne 'roslyn-direct-emit' -or $build.buildTaskCount -ne 1 -or $build.actualEmitCount -notin @(0,1) -or $build.actualEmitInvocations -ne $build.actualEmitCount -or $build.emitInvoked -isnot [bool] -or [int]$build.emitInvoked -ne $build.actualEmitCount -or $build.manifestSha256 -cne $ExpectedManifestSha256 -or $build.runToken -cne $buildEvent.runToken -or $build.runToken -cne $manifestData.runToken -or $build.suiteRunRoot -cne $run) { throw 'V4 direct-Emit identity or one-build contract differs' }
        if ($build.builder.pid -ne $result.checkerPid -or $build.builder.creationFileTime -cne $result.checkerCreationFileTime -or $build.builder.imagePath -cne $manifestData.pwshPath -or $build.builder.imageSha256 -cne $manifestData.sourceHashes[$manifestData.pwshPath] -or $build.buildInProcess -ne $true -or $build.compilerProcessSpawned -ne $false) { throw 'In-process builder differs from independently owned checker' }
        Assert-Equivalent $manifestData.compilerInputs $build.compilerInputs 'build.compilerInputs'
        foreach($name in @('compilerSpec','compilerRuntime','observerRuntime','targetRuntime','buildSpec')) { Assert-Equivalent $manifestData[$name] $build[$name] "build.$name" }
        Assert-Equivalent $manifestData.buildSpec.sources $build.sources 'build.sources'
        if($build.hostSpecSha256 -cne $manifestData.hostSpecSha256){throw 'Build host specification identity differs'}
        if ($build.absoluteDeadlineEpochMs -ne $deadlineEpoch -or $build.originTimestamp -cne $gate.originTimestamp -or $build.buildStartedTimestamp -cne $buildEvent.buildStartedTimestamp -or $build.buildFinishedTimestamp -cne $buildEvent.buildFinishedTimestamp -or [long]$build.buildStartedTimestamp -lt $outerOriginTimestamp -or [long]$build.buildFinishedTimestamp -lt [long]$build.buildStartedTimestamp) { throw 'Build moved outside the original suite clock or changed its recorded interval' }
        if ($build.buildSucceeded) {
            $optionsObservation=$build.compilationOptionsObservation
            if($optionsObservation -isnot [Collections.IDictionary] -or $optionsObservation.stage -cne 'before-unique-compilation-create' -or $null -ne $optionsObservation.error -or $optionsObservation.values -isnot [Collections.IDictionary] -or $optionsObservation.values.moduleName -isnot [string] -or $optionsObservation.values.moduleName -cne $manifestData.buildSpec.assemblyFileName){throw 'Successful build lacks the constructed module-name observation'}
            $display=$build.entryPointDisplay; $method=$display.method
            if($display.attemptCount -ne 1 -or $display.actualInvocationCount -ne 1 -or $display.returned -isnot [bool] -or -not $display.returned -or $display.result -isnot [string] -or ($display.result+'.Main') -cne $build.entryPoint -or $null -ne $display.error){throw 'Successful build lacks the unique explicit interface display result'}
            if($method.declaringType -cne 'Microsoft.CodeAnalysis.ISymbol' -or $method.name -cne 'ToDisplayString' -or $method.metadataToken -le 0 -or $method.returnType -cne 'System.String' -or $method.parameterTypes.Count -ne 1 -or $method.parameterTypes[0] -cne 'Microsoft.CodeAnalysis.SymbolDisplayFormat' -or $method.assemblyPath -cne $manifestData.compilerSpec.codeAnalysis.path -or $method.assemblySha256 -cne $manifestData.compilerSpec.codeAnalysis.sha256 -or $method.mvid -cne $manifestData.compilerSpec.codeAnalysis.mvid){throw 'Selected explicit ISymbol method identity differs'}
            if ($build.assemblyPath -cne $assemblyPath -or $buildEvent.assemblyPath -cne $assemblyPath -or $build.assemblySha256 -cne $buildEvent.assemblySha256 -or (Hash-File $assemblyPath) -cne $build.assemblySha256) { throw 'Fresh assembly bytes differ from their unique build receipt' }
            if($build.emitInvoked -ne $true -or $build.emitCompleted -ne $true -or $build.actualEmitCount -ne 1 -or $build.assemblyLoaded -ne $true -or $null -ne $build.error){throw 'Successful build lacks a single completed Emit and checker load'}
            if($build.runtimeConfigPath -cne $runtimeConfigPath -or $buildEvent.runtimeConfigPath -cne $runtimeConfigPath -or $build.runtimeConfigSha256 -cne $buildEvent.runtimeConfigSha256 -or (Hash-File $runtimeConfigPath) -cne $build.runtimeConfigSha256 -or $build.runtimeConfigSha256 -cne $manifestData.buildSpec.runtimeConfigTemplate.sha256){throw 'Fresh runtime configuration differs from frozen template and build'}
            Assert-Equivalent $manifestData.targetRuntime.configContract $build.runtimeConfigContract 'build.runtimeConfigContract'
            Assert-Equivalent $manifestData.compilerSpec.references $build.observedCompilationReferences 'observedCompilationReferences'
            Assert-Equivalent @($manifestData.compilerSpec.references|ForEach-Object {$_.path}) $build.observedCompilationReferencePaths 'observedCompilationReferencePaths'
            if($build.entryPoint -cne $manifestData.buildSpec.entryPoint -or $build.assemblyIdentity.name -cne $manifestData.buildSpec.assemblyName -or $build.assemblyEntryPointToken -le 0){throw 'Actual assembly or entry point differs'}
            if($build.entryPointSignature.isStatic -isnot [bool] -or $build.entryPointSignature.isStatic -ne $true -or $build.entryPointSignature.returnType -cne 'System.Int32' -or $build.entryPointSignature.parameterTypes.Count -ne 1 -or $build.entryPointSignature.parameterTypes[0] -cne 'System.String[]'){throw 'Observed Main signature differs'}
            if((Get-Item -LiteralPath $assemblyPath).Length -ne $build.assemblyIdentity.bytes -or (Get-Item -LiteralPath $runtimeConfigPath).Length -ne $build.runtimeConfigIdentity.bytes){throw 'Generated output byte counts differ'}
            foreach($case in $gate.cases) {
                if ([long]$case.originTimestamp -le [long]$build.buildFinishedTimestamp -or [long]$case.originTimestamp -le [long]$buildEvents[0].receivedTimestamp) { throw 'Case began before build completion and independently received close' }
            }
        }
        $result.builderExitIndependentlyObserved=$result.checkerExited -or $child.HasExited
        $result.assemblySha256=$build.assemblySha256
    }
    $closed=@($events | Where-Object { $_.payload.event -eq 'SUITE_CLOSED' })
    if ($closed.Count -ne 1 -or $forced -or $child.ExitCode -ne 0 -or $gate.status -ne 'PASS_V4D_COMPILED_HOST_MECHANISM_ONLY' -or $gate.mechanismRevision -cne 'runtime-config-v4d') { throw 'Mechanism checker did not pass and close exactly once' }
    if ($buildEvents.Count -ne 1 -or $result.buildSucceeded -ne $true -or $result.builderExitIndependentlyObserved -ne $true) { throw 'Unique shared compilation lacks successful closed receipt and independent builder exit' }
    if ($closed[0].payload.path -ne $gatePath -or $closed[0].payload.sha256 -cne $result.gateReceiptSha256 -or $closed[0].payload.status -ne $gate.status) { throw 'Suite close event does not bind the final receipt' }
    $caseEvents=@($events | Where-Object { $_.payload.event -eq 'CASE_CLOSED' })
    $caseIds=@('01-normal','02-stress','03-host-before-resume','04-host-after-resume','05-admission-rejections')
    if ($caseEvents.Count -ne 5 -or $gate.completedCases -ne 5 -or $gate.cases.Count -ne 5) { throw 'Five complete case-close records are required' }
    foreach ($id in $caseIds) {
        $matches=@($caseEvents | Where-Object {$_.payload.caseId -ceq $id})
        $refs=@($gate.cases | Where-Object {$_.caseId -ceq $id})
        if ($matches.Count -ne 1 -or $refs.Count -ne 1 -or $matches[0].payload.status -ne 'PASS' -or $refs[0].status -ne 'PASS' -or $matches[0].payload.path -cne $refs[0].path -or $matches[0].payload.sha256 -cne $refs[0].sha256 -or $matches[0].payload.caseOriginTimestamp -cne $refs[0].originTimestamp) { throw 'Case identity, close event or success status differs' }
        if ((Hash-File $refs[0].path) -cne $refs[0].sha256) { throw 'Closed case receipt changed' }
    }
    foreach ($event in $caseEvents) {
        if (-not $event.payload.caseOriginTimestamp) { throw 'Case-close acknowledgement lacks original QPC identity' }
        $caseElapsed=([long]$event.receivedTimestamp-[long]$event.payload.caseOriginTimestamp)*1000.0/[Diagnostics.Stopwatch]::Frequency
        if ($caseElapsed -lt 0 -or $caseElapsed -ge 6000) { throw 'Case-close acknowledgement arrived after its unchanged deadline' }
    }
    $result.status='PASS_V4D_COMPILED_HOST_OUTER_MECHANISM_ONLY'
} catch {
    $result.status='FAIL_V4D_COMPILED_HOST_OUTER'; $result.error=$_.Exception.Message
} finally {
    if ($childStarted -and -not $child.HasExited) {
        $forced=$true
        try { $child.Kill($true); $null=$child.WaitForExit([int][Math]::Max(0,59000-$clock.ElapsedMilliseconds)) }
        catch { $result.cleanupError=$_.Exception.Message }
    }
    $result.checkerExited=if($childStarted){$child.HasExited}else{$null}
    if($childStarted -and $child.HasExited){$result.checkerExitCode=$child.ExitCode}
    if ($held) { $mutex.ReleaseMutex() }
    if ($mutex) { $mutex.Dispose() }
}
$result.forcedStop=$forced; $result.externalEvents=@($events.ToArray())
$result.elapsedBeforeReportWriteMs=$clock.Elapsed.TotalMilliseconds
if ($clock.ElapsedMilliseconds -ge 60000) { $result.status='FAIL_V4D_COMPILED_HOST_OUTER_TOTAL_BOUNDARY' }
$stream=[IO.File]::Open($outPath,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write)
try { $bytes=[Text.UTF8Encoding]::new($false).GetBytes((($result|ConvertTo-Json -Depth 30)-replace "`r`n","`n")+"`n"); $stream.Write($bytes,0,$bytes.Length); $stream.Flush($true) }
finally { $stream.Dispose() }
[Console]::Out.WriteLine((@{ event='OUTER_CLOSED'; status=$result.status; elapsedAfterReportCloseMs=$clock.Elapsed.TotalMilliseconds; path=$outPath }|ConvertTo-Json -Compress))
if ($result.status -like 'FAIL*' -or $clock.ElapsedMilliseconds -ge 60000) { exit 1 }
