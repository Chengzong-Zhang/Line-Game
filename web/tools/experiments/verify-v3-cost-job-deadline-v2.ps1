param(
    [Parameter(Mandatory=$true)][string]$RunRoot,
    [Parameter(Mandatory=$true)][string]$Out,
    [Parameter(Mandatory=$true)][string]$Manifest,
    [Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{64}$')][string]$ExpectedManifestSha256,
    [Parameter(Mandatory=$true)][long]$AbsoluteDeadlineEpochMs
)
# STATIC CANDIDATE: not executed or admitted. Mechanism fixtures only.
# An independent wrapper must start its 60s clock before this process, retain
# this process handle, kill its owned tree at +55s, and observe CLOSED + exit.
$suiteOrigin = [Diagnostics.Stopwatch]::GetTimestamp()
$suiteEpoch = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$ErrorActionPreference = 'Stop'
$suiteTotalMs = 60000
$caseTotalMs = 6000
$finalReserveMs = 3000
$frequency = [Diagnostics.Stopwatch]::Frequency
$utf8 = [Text.UTF8Encoding]::new($false)
$caseResults = [Collections.Generic.List[object]]::new()
$liveGuardians = [Collections.Generic.List[object]]::new()
$suiteStatus = 'FAIL_NOT_STARTED'
$suiteError = $null
$suiteDirectoryCreated = $false
$manifestData = $null
$sourceHashesBefore = [ordered]@{}

function Elapsed([long]$Origin) { return ([Diagnostics.Stopwatch]::GetTimestamp()-$Origin)*1000.0/$frequency }
function Canonical([string]$Path) {
    if (-not [IO.Path]::IsPathFullyQualified($Path)) { throw "Absolute path required: $Path" }
    return [IO.Path]::GetFullPath($Path)
}
function Same-Path([string]$Left,[string]$Right) {
    return [string]::Equals((Canonical $Left),(Canonical $Right),[StringComparison]::OrdinalIgnoreCase)
}
function Hash-File([string]$Path) { return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() }
function Hash-Text([string]$Value) {
    return [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($utf8.GetBytes($Value))).ToLowerInvariant()
}
function Json([object]$Value) { return ConvertTo-Json -InputObject $Value -Depth 40 -Compress }
function Write-Fresh([string]$Path,[object]$Value) {
    $bytes = $utf8.GetBytes((Json $Value)+"`n")
    $stream = [IO.File]::Open($Path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::Read)
    try { $stream.Write($bytes,0,$bytes.Length); $stream.Flush($true) } finally { $stream.Dispose() }
}
function Append-Journal([object]$Case,[string]$Kind,[object]$Value) {
    $row = [ordered]@{sequence=$Case.journalSequence+1;kind=$Kind;elapsedMs=(Elapsed $Case.origin);previous=$Case.journalPrevious;value=$Value}
    $row.sha256 = Hash-Text (Json $row)
    $bytes = $utf8.GetBytes((Json $row)+"`n")
    $stream = [IO.File]::Open($Case.journal,[IO.FileMode]::Append,[IO.FileAccess]::Write,[IO.FileShare]::Read)
    try { $stream.Write($bytes,0,$bytes.Length); $stream.Flush($true) } finally { $stream.Dispose() }
    $Case.journalSequence = $row.sequence
    $Case.journalPrevious = $row.sha256
}
function Assert-True([bool]$Value,[string]$Message) { if (-not $Value) { throw $Message } }
function Remaining-Suite {
    return [Math]::Min($suiteTotalMs-(Elapsed $suiteOrigin),$AbsoluteDeadlineEpochMs-[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())
}
function Assert-CaseTime([object]$Case) {
    if ((Elapsed $Case.origin) -ge $caseTotalMs -or (Remaining-Suite) -le 0) { throw 'Immutable case or external suite deadline exhausted' }
}
function New-Token { return [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant() }
function New-Request([string]$Directory,[string]$Mode,[string]$Token) {
    [void][IO.Directory]::CreateDirectory($Directory)
    $request = [ordered]@{
        schema='lifeline-v3-cost-job-mechanism-request-v2';fixture=$true;mode=$Mode;
        runRoot=$Directory;repoRoot=$repoRoot;entryPath=$entryPath;nodePath=$nodePath;
        launchToken=$Token;sourceHashes=$manifestData.sourceHashes;
        expectedMembers=$(if ($Mode -in @('normal','before-resume')) {1} else {3});
        createdEpochMs=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    }
    return $request
}
function New-Case([string]$Id,[string]$Mode) {
    if ((Remaining-Suite) -lt ($caseTotalMs+$finalReserveMs)) { throw 'No complete six-second case plus fixed final reserve remains' }
    $directory = Join-Path $RunRoot $Id
    Assert-True (-not [IO.Directory]::Exists($directory)) 'Case output must be fresh'
    [void][IO.Directory]::CreateDirectory($directory)
    $case = @{
        id=$Id;mode=$Mode;directory=$directory;journal=(Join-Path $directory 'journal.ndjson');
        journalSequence=0;journalPrevious=$null;events=[Collections.Generic.List[object]]::new();
        handles=[Collections.Generic.List[object]]::new();guardians=[Collections.Generic.List[object]]::new();
        status='FAIL_NOT_FINISHED';error=$null;origin=0L;originEpochMs=0L;resultPath=(Join-Path $directory 'result.json');
        fixtureEvidence=$null;negativeResults=[Collections.Generic.List[object]]::new();duplicateResult=$null;
        forcedCleanup=[Collections.Generic.List[object]]::new()
    }
    # Request/source preparation is charged to the enclosing suite. The case
    # origin is set once immediately before its first guardian is spawned.
    return $case
}
function Start-Guardian([object]$Case,[string]$Directory,[string]$Mode,[string]$Token,[string]$Report,[string]$Tag) {
    if ($Case.origin -eq 0) {
        $Case.origin = [Diagnostics.Stopwatch]::GetTimestamp()
        $Case.originEpochMs = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    }
    Assert-CaseTime $Case
    $info = [Diagnostics.ProcessStartInfo]::new()
    $info.FileName=$pwshPath; $info.WorkingDirectory=$repoRoot
    $info.UseShellExecute=$false; $info.CreateNoWindow=$true
    $info.RedirectStandardInput=$true; $info.RedirectStandardOutput=$true; $info.RedirectStandardError=$true
    $arguments = @('-NoLogo','-NoProfile','-NonInteractive','-File',$guardianPath,
        '-NodePath',$nodePath,'-EntryPath',$entryPath,'-RepoRoot',$repoRoot,'-RunRoot',$Directory,
        '-RequestPath',(Join-Path $Directory 'request.json'),'-LaunchToken',$Token,
        '-OriginEpochMs',[string]$Case.originEpochMs,'-OriginTimestamp',[string]$Case.origin,
        '-TimestampFrequency',[string]$frequency,'-TotalRemainingMs',[string][Math]::Max(1,[Math]::Floor($caseTotalMs-(Elapsed $Case.origin))),
        '-TotalMs','6000','-Mode',$Mode,'-Out',$Report)
    foreach ($argument in $arguments) { $info.ArgumentList.Add([string]$argument) }
    $process = [Diagnostics.Process]::new(); $process.StartInfo=$info
    $item = @{process=$process;safeHandle=$null;witness=$null;timer=$null;stdoutTask=$null;stderrTask=$null;
        directory=$Directory;report=$Report;tag=$Tag;token=$Token;arguments=$arguments;
        events=[Collections.Generic.List[object]]::new();stdoutDone=$false;exitObservedMs=$null;
        reportClosedObservedMs=$null;fallbackError=$null;disposed=$false;stderr=$null;launchError=$null}
    $Case.guardians.Add($item); $liveGuardians.Add($item)
    try {
        Assert-True ($process.Start()) 'Guardian process did not start'
        # Retain the spawn handle before any line parsing, report read or audit.
        $item.safeHandle = $process.SafeHandle
        $creation = $process.StartTime.ToUniversalTime().ToFileTimeUtc().ToString()
        $item.witness = [Lifeline.V3JobV2.HandleWitness]::OpenVerified($process.Id,$creation,$pwshPath,$true)
        $item.timer = $item.witness.ArmKillAt($Case.origin,5000)
        $item.stdoutTask = $process.StandardOutput.ReadLineAsync()
        $item.stderrTask = $process.StandardError.ReadToEndAsync()
        Append-Journal $Case 'guardian-spawn-bound' @{tag=$Tag;pid=$process.Id;creationFileTime=$creation;imagePath=$pwshPath;fallbackTargetMs=5000}
    } catch {
        $item.launchError=$_.Exception.Message
        # The Process object still holds its exact handle if witness setup failed.
        if ($item.safeHandle -and -not $process.HasExited) {
            $action=@{target='guardian-spawn-handle';tag=$Tag;pid=$process.Id;elapsedMs=(Elapsed $Case.origin);reason='witness-setup-failed';creationFileTime=$creation}
            $Case.forcedCleanup.Add($action); Append-Journal $Case 'forced-cleanup-attempt' $action
            $process.Kill()
        }
        throw
    }
    return $item
}
function Send-Ack([object]$Guardian,[string]$Kind) {
    $Guardian.process.StandardInput.WriteLine("$Kind $($Guardian.token)")
    $Guardian.process.StandardInput.Flush()
}
function Receive-Events([object]$Case,[object]$Guardian) {
    $new = [Collections.Generic.List[object]]::new()
    while (-not $Guardian.stdoutDone -and $Guardian.stdoutTask.IsCompleted) {
        $line = $Guardian.stdoutTask.GetAwaiter().GetResult()
        if ($null -eq $line) { $Guardian.stdoutDone=$true; break }
        $row = $line | ConvertFrom-Json -AsHashtable
        Assert-True ([bool]$row.event) 'Guardian emitted a non-protocol stdout line'
        Assert-True ($row.token -ceq $Guardian.token) 'Guardian event token differs from its exact invocation'
        $observed = [ordered]@{tag=$Guardian.tag;observerElapsedMs=(Elapsed $Case.origin);event=$row}
        $Guardian.events.Add($observed); $Case.events.Add($observed); $new.Add($row)
        if ($row.event -eq 'REPORT_CLOSED') {
            Assert-True (Same-Path $row.path $Guardian.report) 'Guardian closed an unexpected report'
            $Guardian.reportClosedObservedMs=$observed.observerElapsedMs
        }
        $Guardian.stdoutTask=$Guardian.process.StandardOutput.ReadLineAsync()
        Append-Journal $Case 'guardian-event' $observed
    }
    if ($Guardian.witness.Wait(0) -and $null -eq $Guardian.exitObservedMs) {
        $Guardian.exitObservedMs=Elapsed $Case.origin
        Append-Journal $Case 'guardian-exit-observed' @{tag=$Guardian.tag;exitCode=$Guardian.witness.ExitCode;elapsedMs=$Guardian.exitObservedMs}
    }
    return ,$new.ToArray()
}
function Bind-Member([object]$Case,[object]$Event) {
    Assert-True ($Event.jobMembership -eq $true) 'Guardian did not prove exact Job membership'
    Assert-True (Same-Path $Event.imagePath $nodePath) 'Fixture image differs from frozen Node'
    Assert-True ([string]$Event.creationFileTime -match '^\d+$') 'Missing process creation FILETIME'
    foreach ($held in $Case.handles) { Assert-True ($held.pid -ne [int]$Event.pid) 'Duplicate PID binding in fixed tree' }
    $witness = [Lifeline.V3JobV2.HandleWitness]::OpenVerified([int]$Event.pid,[string]$Event.creationFileTime,$nodePath,$true)
    $member = @{witness=$witness;pid=[int]$Event.pid;creationFileTime=[string]$Event.creationFileTime;imagePath=$nodePath;
        guardianRole=$Event.role;boundAtMs=(Elapsed $Case.origin);exitObservedMs=$null;exitCode=$null}
    $Case.handles.Add($member)
    Append-Journal $Case 'independent-member-handle-bound' @{pid=$member.pid;creationFileTime=$member.creationFileTime;imagePath=$member.imagePath;boundAtMs=$member.boundAtMs}
}
function Observe-MemberExits([object]$Case) {
    foreach ($member in $Case.handles) {
        if ($null -eq $member.exitObservedMs -and $member.witness.Wait(0)) {
            $member.exitObservedMs=Elapsed $Case.origin; $member.exitCode=$member.witness.ExitCode
            Append-Journal $Case 'independent-member-exit' @{pid=$member.pid;creationFileTime=$member.creationFileTime;exitCode=$member.exitCode;elapsedMs=$member.exitObservedMs}
        }
    }
}
function Read-Sealed([string]$Path) {
    $row = Get-Content -LiteralPath $Path -Raw | ConvertFrom-Json -AsHashtable
    $seal=$row.sha256; [void]$row.Remove('sha256')
    Assert-True ($seal -cmatch '^[a-f0-9]{64}$' -and (Hash-Text (Json $row)) -ceq $seal) "Invalid sealed fixture record: $Path"
    return $row
}
function Verify-Fixture([object]$Case,[object]$Guardian,[string]$Mode,[string]$RequestHash) {
    $fixture=Join-Path $Guardian.directory 'fixture'
    if ($Mode -eq 'before-resume') {
        Assert-True (-not (Test-Path -LiteralPath $fixture)) 'Suspended root performed fixture work before Resume'
        return @{stepCount=0;readyCount=0;noDispatch=$true}
    }
    $expectedRoles = if ($Mode -eq 'normal') {@('root')} else {@('root','child','grandchild')}
    $readyRows=[Collections.Generic.List[object]]::new()
    foreach ($role in $expectedRoles) {
        $path=Join-Path $fixture "$role-ready.json"
        $row=Read-Sealed $path
        Assert-True ($row.schema -eq 'lifeline-job-fixture-member-ready-v2' -and $row.role -eq $role) 'Fixture role schema differs'
        Assert-True ($row.launchToken -ceq $Guardian.token -and $row.requestSha256 -ceq $RequestHash) 'Fixture ready record binding differs'
        Assert-True ($row.entrySha256 -ceq $manifestData.sourceHashes[$entryPath] -and $row.mode -eq $Mode) 'Fixture entry or mode differs'
        $matches=@($Case.handles | Where-Object { $_.pid -eq $row.pid })
        Assert-True ($matches.Count -eq 1) 'Fixture role lacks its independent held process handle'
        $readyRows.Add($row)
    }
    if ($expectedRoles.Count -eq 3) {
        Assert-True ($readyRows[1].parentPid -eq $readyRows[0].pid -and $readyRows[2].parentPid -eq $readyRows[1].pid) 'Fixed fixture parent chain differs'
    }
    $count=if ($Mode -eq 'normal') {3} else {1}
    $previous=$null; $hashes=[ordered]@{}
    for ($sequence=1;$sequence -le $count;$sequence++) {
        $path=Join-Path $fixture "steps/$sequence.json"
        $row=Read-Sealed $path
        Assert-True ($row.schema -eq 'lifeline-job-fixture-step-v2' -and $row.sequence -eq $sequence -and $row.syntheticOnly -eq $true) 'Synthetic prefix sequence differs'
        Assert-True ($row.previous -ceq $previous -and $row.launchToken -ceq $Guardian.token -and $row.requestSha256 -ceq $RequestHash) 'Synthetic prefix identity or hash chain differs'
        $previous=Hash-File $path; $hashes[[string]$sequence]=$previous
    }
    $steps=@(Get-ChildItem -LiteralPath (Join-Path $fixture 'steps') -File)
    Assert-True ($steps.Count -eq $count) 'Unexpected trailing or extra fixture step'
    $checkpoint=Read-Sealed (Join-Path $fixture 'checkpoint.json')
    Assert-True ($checkpoint.schema -eq 'lifeline-job-fixture-checkpoint-v2' -and $checkpoint.sequence -eq $count -and $checkpoint.latestStepSha256 -ceq $previous -and $checkpoint.launchToken -ceq $Guardian.token -and $checkpoint.syntheticOnly -eq $true) 'Fixture checkpoint differs from durable prefix'
    return @{stepCount=$count;readyCount=$expectedRoles.Count;stepHashes=$hashes;checkpointSha256=(Hash-File (Join-Path $fixture 'checkpoint.json'));roles=@($readyRows.ToArray());completedOutcome=$false}
}
function Require-GuardianReport([object]$Case,[object]$Guardian,[string]$Status,[string]$RequestHash) {
    Assert-True ($null -ne $Guardian.reportClosedObservedMs -and $Guardian.reportClosedObservedMs -lt 6000) 'No on-time externally observed guardian report close'
    Assert-True ($null -ne $Guardian.exitObservedMs -and $Guardian.exitObservedMs -lt 6000 -and $Guardian.witness.ExitCode -eq 0) 'Guardian did not exit successfully inside original case limit'
    $row=Get-Content -LiteralPath $Guardian.report -Raw | ConvertFrom-Json -AsHashtable
    Assert-True ($row.schema -eq 'lifeline-v3-cost-job-guardian-v2' -and $row.status -eq $Status -and $row.token -ceq $Guardian.token -and $row.requestSha256 -ceq $RequestHash) 'Guardian report binding or final status differs'
    Assert-True ($row.fixture -eq $true -and $row.realCostAdmitted -eq $false -and $row.arbitraryTreeCoverage -eq $false -and $row.timingGuarantee -eq $false) 'Guardian widened evidence scope'
    Assert-True ($row.atomicJobListRequired -eq $true -and $row.jobFlags -eq 8192 -and $row.jobHandleInheritable -eq $false) 'Atomic Job or handle protection differs'
    Assert-True ($row.jobCloseAttempted -eq $true -and $row.jobCloseSucceeded -eq $true) 'Guardian did not verify closing its sole Job handle'
    Assert-True ($row.lastActiveProcesses -eq 0 -and $row.lastTotalProcesses -eq $Case.handles.Count) 'Job accounting does not match fixed acknowledged tree'
    Assert-True ($row.rootCreated -eq $true -and $row.entryResumed -eq $true -and $row.resumeAccepted -eq $true -and $row.observerRootHandleAck -eq $true) 'Root creation/Resume lacks independent acknowledgement'
    Assert-True ($row.bindings.Count -eq $Case.handles.Count -and $row.heldHandleExits.Count -eq $Case.handles.Count) 'Guardian handle evidence is incomplete'
    foreach ($member in $Case.handles) {
        $exits=@($row.heldHandleExits | Where-Object { $_.pid -eq $member.pid -and $_.creationFileTime -ceq $member.creationFileTime -and $_.signaled -eq $true })
        Assert-True ($exits.Count -eq 1 -and $exits[0].exitCode -eq $member.exitCode) 'Guardian and independent held-handle exit evidence differ'
    }
    return $row
}
function Finish-Guardian([object]$Guardian) {
    if ($Guardian.disposed) { return }
    if ($Guardian.timer) { $Guardian.timer.Dispose() }
    if ($Guardian.witness) { $Guardian.witness.Dispose() }
    if ($Guardian.process) { $Guardian.process.Dispose() }
    $Guardian.disposed=$true
}
function Cleanup-Case([object]$Case) {
    # Cleanup authority is limited to exact handles obtained by this invocation.
    # Never discover a target by PID, command substring, CIM or a directory scan.
    foreach ($guardian in $Case.guardians) {
        try {
            if ($guardian.witness -and -not $guardian.witness.Wait(0)) {
                $action=@{target='guardian';tag=$guardian.tag;pid=$guardian.witness.Pid;creationFileTime=$guardian.witness.CreationFileTime;elapsedMs=(Elapsed $Case.origin);reason='failed-case-cleanup'}
                $Case.forcedCleanup.Add($action); Append-Journal $Case 'forced-cleanup-attempt' $action
                [void]$guardian.witness.Terminate(3758096390)
            }
        } catch { $guardian.fallbackError=$_.Exception.Message }
    }
    foreach ($member in $Case.handles) {
        try {
            if (-not $member.witness.Wait(0)) {
                $action=@{target='fixture-member';pid=$member.pid;creationFileTime=$member.creationFileTime;elapsedMs=(Elapsed $Case.origin);reason='failed-case-cleanup'}
                $Case.forcedCleanup.Add($action); Append-Journal $Case 'forced-cleanup-attempt' $action
                [void]$member.witness.Terminate(3758096390)
            }
        } catch { $Case.error += "; exact-handle cleanup: $($_.Exception.Message)" }
    }
    foreach ($guardian in $Case.guardians) {
        try {
            if ($guardian.witness) { [void]$guardian.witness.Wait(50) }
            if ($guardian.stderrTask -and $guardian.stderrTask.IsCompleted) { $guardian.stderr=$guardian.stderrTask.GetAwaiter().GetResult() }
        } catch { $guardian.fallbackError=$_.Exception.Message }
    }
    Observe-MemberExits $Case
    if ($Case.status -eq 'PASS' -and $Case.forcedCleanup.Count -ne 0) { $Case.status='FAIL'; $Case.error='Observer forced cleanup cannot count as Job lifecycle success' }
}
function Close-Case([object]$Case) {
    $members=@($Case.handles | ForEach-Object { @{pid=$_.pid;creationFileTime=$_.creationFileTime;imagePath=$_.imagePath;boundAtMs=$_.boundAtMs;exitObservedMs=$_.exitObservedMs;exitCode=$_.exitCode} })
    $guardians=@($Case.guardians | ForEach-Object { @{tag=$_.tag;token=$_.token;arguments=$_.arguments;
        exitObservedMs=$_.exitObservedMs;reportClosedObservedMs=$_.reportClosedObservedMs;
        fallbackFired=$(if ($_.timer) {$_.timer.Fired} else {$null});fallbackFiredAtMs=$(if ($_.timer) {$_.timer.FiredAtMs} else {$null});
        fallbackError=$(if ($_.timer -and $_.timer.Error) {$_.timer.Error} else {$_.fallbackError});launchError=$_.launchError;stderr=$_.stderr} })
    $row=[ordered]@{schema='lifeline-v3-cost-job-deadline-case-v2';caseId=$Case.id;mode=$Case.mode;status=$Case.status;error=$Case.error;
        manifestSha256=$ExpectedManifestSha256;originTimestamp=[string]$Case.origin;originEpochMs=$Case.originEpochMs;timestampFrequency=$frequency;
        deadlineMs=6000;stopTargetMs=2000;jobKillTargetMs=4000;guardianKillTargetMs=5000;
        elapsedBeforeReportWriteMs=(Elapsed $Case.origin);events=@($Case.events.ToArray());members=$members;guardians=$guardians;
        fixtureEvidence=$Case.fixtureEvidence;negativeResults=@($Case.negativeResults.ToArray());duplicateResult=$Case.duplicateResult;forcedCleanup=@($Case.forcedCleanup.ToArray());
        journalSequence=$Case.journalSequence;journalFinalHash=$Case.journalPrevious;
        mechanismOnly=$true;realCostAdmitted=$false;trainingExecuted=$false;strengthClaim=$false;timingGuarantee=$false;arbitraryTreeCoverage=$false}
    Write-Fresh $Case.resultPath $row
    $closedAt=Elapsed $Case.origin
    $resultHash=Hash-File $Case.resultPath
    $ack=[ordered]@{event='CASE_CLOSED';caseId=$Case.id;path=$Case.resultPath;sha256=$resultHash;status=$Case.status;
        caseOriginTimestamp=[string]$Case.origin;caseOriginEpochMs=$Case.originEpochMs;timestampFrequency=$frequency;elapsedAfterCloseMs=$closedAt}
    [Console]::Out.WriteLine((Json $ack)); [Console]::Out.Flush()
    $Case.closeObservedLocallyMs=$closedAt
    $caseResults.Add(@{caseId=$Case.id;status=$Case.status;path=$Case.resultPath;sha256=$resultHash;originTimestamp=[string]$Case.origin;
        closedAtMs=$closedAt;externalCloseAndExitVerified=$false})
    foreach ($guardian in $Case.guardians) { Finish-Guardian $guardian }
    foreach ($member in $Case.handles) { $member.witness.Dispose() }
    if ($Case.status -ne 'PASS' -or (Elapsed $Case.origin) -ge 6000) { throw "Case $($Case.id) failed or closed late: $($Case.error)" }
}

try {
    Assert-True ($PSVersionTable.PSVersion -ge [Version]'7.3' -and $IsWindows) 'Windows and PowerShell 7.3+ required for ordered sealed-JSON parsing'
    Assert-True ($AbsoluteDeadlineEpochMs -gt $suiteEpoch -and $AbsoluteDeadlineEpochMs -le ($suiteEpoch+60000)) 'An original external deadline within 60 seconds is required'
    $RunRoot=Canonical $RunRoot; $Out=Canonical $Out; $Manifest=Canonical $Manifest
    Assert-True (-not (Test-Path -LiteralPath $RunRoot) -and -not (Test-Path -LiteralPath $Out)) 'Fresh suite directory and report are required'
    Assert-True ((Hash-File $Manifest) -ceq $ExpectedManifestSha256) 'Frozen manifest identity differs'
    $manifestData=Get-Content -LiteralPath $Manifest -Raw | ConvertFrom-Json -AsHashtable
    Assert-True ($manifestData.schema -eq 'lifeline-v3-cost-job-deadline-manifest-v2' -and $manifestData.scope -eq 'mechanism-only' -and $manifestData.fixture -eq $true -and $manifestData.realCostAdmitted -eq $false) 'Only the mechanism-only fixture manifest is accepted'
    foreach ($binding in @(@('suiteTotalMs',60000),@('suiteKillAtMs',55000),@('caseTotalMs',6000),@('stopAtMs',2000),@('jobKillAtMs',4000),@('observerKillAtMs',5000),@('finalReserveMs',3000))) {
        Assert-True ($manifestData[$binding[0]] -eq $binding[1]) "Frozen budget differs: $($binding[0])"
    }
    $repoRoot=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../..')).Path
    Assert-True (Same-Path $manifestData.repoRoot $repoRoot) 'Manifest repository differs'
    $nodePath=Canonical $manifestData.nodePath; $pwshPath=Canonical $manifestData.pwshPath
    Assert-True (Same-Path $pwshPath ([Diagnostics.Process]::GetCurrentProcess().MainModule.FileName)) 'Checker PowerShell image differs from frozen manifest'
    $guardianPath=Join-Path $PSScriptRoot 'v3-cost-job-guardian-v2.ps1'
    $guardianSource=Join-Path $PSScriptRoot 'v3-cost-job-guardian-v2.cs'
    $entryPath=Join-Path $PSScriptRoot 'v3-cost-job-controlled-entry-v2.mjs'
    $outerPath=Join-Path $PSScriptRoot 'run-v3-cost-job-deadline-gate-v2.ps1'
    $protocolPath=Join-Path $repoRoot 'docs/verification/multiplayer-20261022/v3-cost-job-deadline-v2-protocol-draft.md'
    Assert-True ($manifestData.sourceHashes.Count -gt 0) 'Complete frozen source map required'
    foreach ($required in @($PSCommandPath,$guardianPath,$guardianSource,$entryPath,$outerPath,$protocolPath,$nodePath,$pwshPath)) {
        Assert-True ($manifestData.sourceHashes.ContainsKey($required)) "Frozen source map omits dependency: $required"
    }
    foreach ($entry in $manifestData.sourceHashes.GetEnumerator()) {
        Assert-True ($entry.Value -cmatch '^[a-f0-9]{64}$' -and (Canonical $entry.Key) -ceq $entry.Key) 'Exact canonical source map required'
        $sourceHashesBefore[$entry.Key]=Hash-File $entry.Key
        Assert-True ($sourceHashesBefore[$entry.Key] -ceq $entry.Value) "Frozen source identity changed: $($entry.Key)"
    }
    Assert-True ((Remaining-Suite) -gt 9000) 'No complete fixture window after preflight'
    [void][IO.Directory]::CreateDirectory($RunRoot); $suiteDirectoryCreated=$true
    # This one-time helper compilation is inside both the suite clock and the
    # independent no-compilation wrapper's original +55/+60-second envelope.
    Add-Type -Path $guardianSource
    foreach ($spec in @(@('01-normal','normal'),@('02-stress','stress'),@('03-host-before-resume','before-resume'),@('04-host-after-resume','host-death'))) {
        $case=New-Case $spec[0] $spec[1]
        $run=Join-Path $case.directory 'run'; $token=New-Token
        $request=New-Request $run $spec[1] $token
        Write-Fresh (Join-Path $run 'request.json') $request
        $requestHash=Hash-File (Join-Path $run 'request.json')
        $guardian=$null; $duplicate=$null; $treeBound=$false; $treeAcked=$false; $treeObserved=$false; $hostKilled=$false
        try {
            $guardian=Start-Guardian $case $run $spec[1] $token (Join-Path $run 'guardian.json') 'primary'
            while ($true) {
                Assert-CaseTime $case
                foreach ($event in (Receive-Events $case $guardian)) {
                    switch ($event.event) {
                        'READY' {
                            Assert-True ($event.jobFlags -eq 8192 -and $event.jobHandleInheritable -eq $false -and $event.atomicJobListRequired -eq $true -and $event.deadlineArmed -eq $true -and $event.requestSha256 -ceq $requestHash) 'Guardian READY protection or request binding differs'
                            Assert-True ($event.stopAtMs -eq 2000 -and $event.killAtMs -eq 4000 -and $event.totalMs -eq 6000) 'Guardian rebased fixed schedule'
                            Send-Ack $guardian 'ACK_READY'
                        }
                        'ROOT_BOUND' {
                            Bind-Member $case $event
                            if ($spec[1] -eq 'before-resume') {
                                Assert-True ($guardian.witness.Terminate(3758096387)) 'Before-resume guardian had already exited; abrupt death was not injected'
                                $hostKilled=$true
                                Append-Journal $case 'forced-guardian-death-before-resume' @{elapsedMs=(Elapsed $case.origin);rootHandleBound=$true;ackRootSent=$false}
                            } else { Send-Ack $guardian 'ACK_ROOT' }
                        }
                        'MEMBER_BOUND' { Bind-Member $case $event }
                        'TREE_BOUND' {
                            if ($spec[1] -in @('stress','host-death')) {
                                Assert-True ($event.expectedMembers -eq 3 -and $event.boundMembers -eq 3 -and $case.handles.Count -eq 3) 'Fixed tree binding is incomplete'
                                $treeBound=$true
                            }
                        }
                        'TREE_OBSERVED' {
                            Assert-True ($treeAcked -and $event.observerAllHandlesAck -eq $true -and $event.boundMembers -eq 3) 'Guardian tree acknowledgement differs'
                            $treeObserved=$true
                            if ($spec[1] -in @('stress','host-death')) {
                                if ($spec[1] -eq 'host-death') {
                                    Assert-True ($guardian.witness.Terminate(3758096388)) 'Running-tree guardian had already exited; abrupt death was not injected'
                                    $hostKilled=$true
                                    Append-Journal $case 'forced-guardian-death-after-tree-ack' @{elapsedMs=(Elapsed $case.origin);boundHandles=3;readyRecords=3}
                                } else {
                                    $duplicate=Start-Guardian $case $run 'stress' $token (Join-Path $run 'duplicate-guardian.json') 'active-duplicate'
                                }
                            }
                        }
                        'GUARDIAN_SETUP_REJECTED' { throw "Guardian setup rejected without dispatch: $($event.error)" }
                    }
                }
                if ($treeBound -and -not $treeAcked) {
                    $allReady=$true
                    foreach ($role in @('root','child','grandchild')) {
                        if (-not (Test-Path -LiteralPath (Join-Path $run "fixture/$role-ready.json"))) { $allReady=$false }
                    }
                    if ($allReady) {
                        $case.fixtureEvidence=Verify-Fixture $case $guardian $spec[1] $requestHash
                        Send-Ack $guardian 'ACK_TREE'; $treeAcked=$true
                    }
                }
                if ($duplicate) { [void](Receive-Events $case $duplicate) }
                Observe-MemberExits $case
                $membersExited=($case.handles.Count -gt 0 -and @($case.handles | Where-Object {$null -eq $_.exitObservedMs}).Count -eq 0)
                $duplicateDone=(-not $duplicate -or ($duplicate.witness.Wait(0) -and $duplicate.stdoutDone))
                if ($guardian.witness.Wait(0) -and $guardian.stdoutDone -and $membersExited -and $duplicateDone) { break }
                if ($guardian.witness.Wait(0) -and $guardian.stdoutDone -and $case.handles.Count -eq 0) { throw 'Cold preparation failed with zero fixture dispatch' }
                Start-Sleep -Milliseconds 2
            }
            Assert-True ($case.handles.Count -eq $(if ($spec[1] -in @('normal','before-resume')) {1} else {3})) 'Missing fixed fixture handle set'
            Assert-True (@($case.handles | Where-Object { $null -eq $_.exitObservedMs -or $_.exitObservedMs -ge 6000 }).Count -eq 0) 'A prebound fixture handle did not exit inside its original case limit'
            Assert-True ($null -ne $guardian.exitObservedMs -and $guardian.exitObservedMs -lt 6000) 'Guardian exit lacked on-time held-handle evidence'
            Assert-True (-not $guardian.timer.Error -and -not $guardian.timer.Fired) 'External fallback fired or failed; primary mechanism did not satisfy this case'
            if ($spec[1] -eq 'normal') {
                $report=Require-GuardianReport $case $guardian 'NORMAL_FIXED_FIXTURE_JOB_EMPTY' $requestHash
                Assert-True ($report.terminateJobCalled -eq $false -and $case.handles[0].exitCode -eq 0) 'Normal fixture used forced termination'
            } elseif ($spec[1] -eq 'stress') {
                $report=Require-GuardianReport $case $guardian 'STRESS_FIXED_FIXTURE_JOB_EMPTY' $requestHash
                Assert-True ($treeAcked -and $treeObserved -and $report.observerTreeHandlesAck -eq $true) 'Stress tree handle ACK missing'
                Assert-True ($report.terminateJobCalled -eq $true -and $report.terminateJobSucceeded -eq $true -and $report.terminateAtMs -ge 4000 -and $report.terminateAtMs -lt 5000) 'Job termination missed its frozen trigger interval'
                Assert-True ($report.syntheticBlockedStopHandler -eq $true -and $report.stopHandlerStarted -eq $true -and $report.stopHandlerAtMs -ge 2000 -and $report.stopHandlerAtMs -lt $report.terminateAtMs -and $report.stopAttempted -eq $false -and $report.stopWritten -eq $false) 'Synthetic STOP-handler delay was not entered and still incomplete at cleanup'
                Assert-True ($report.syntheticSlowAudit -eq $true -and $report.syntheticAuditStarted -eq $true -and $report.auditHandlerAtMs -lt $report.terminateAtMs -and $report.syntheticAuditCompleted -eq $false) 'Synthetic audit delay was not entered and still incomplete at cleanup'
                Assert-True ($null -ne $duplicate) 'Active duplicate invocation was not exercised'
                Assert-True ($null -ne $duplicate.exitObservedMs -and $duplicate.exitObservedMs -lt 6000 -and -not $duplicate.timer.Fired -and -not $duplicate.timer.Error) 'Active duplicate did not exit independently inside the original envelope'
                $rejects=@($duplicate.events | Where-Object { $_.event.event -eq 'GUARDIAN_SETUP_REJECTED' -and $_.event.duplicate -eq $true })
                Assert-True ($rejects.Count -eq 1 -and $duplicate.witness.ExitCode -ne 0) 'Active duplicate lacks explicit run-mutex rejection'
                $rejection=$rejects[0].event
                Assert-True ($rejection.rootCreated -eq $false -and $rejection.entryResumed -eq $false -and $rejection.stopSent -eq $false) 'Duplicate invocation acquired a controlled process or changed the live run'
                Assert-True (@($duplicate.events | Where-Object {$_.event.event -in @('READY','ROOT_BOUND','ROOT_RESUMED','MEMBER_BOUND')}).Count -eq 0 -and -not (Test-Path -LiteralPath $duplicate.report)) 'Duplicate dispatched work or wrote an owned-run report'
                Assert-True (-not (Test-Path -LiteralPath (Join-Path $run 'STOP'))) 'Stress/duplicate unexpectedly wrote STOP'
                $case.duplicateResult=@{status='REJECTED_BEFORE_OWNERSHIP';event=$rejection;exitObservedMs=$duplicate.exitObservedMs}
            } else {
                Assert-True ($hostKilled -and $guardian.witness.ExitCode -ne 0) 'Guardian death injection was not an abrupt held-handle termination'
                Assert-True (-not (Test-Path -LiteralPath $guardian.report)) 'Killed guardian unexpectedly produced a final receipt'
                if ($spec[1] -eq 'before-resume') {
                    Assert-True (@($guardian.events | Where-Object {$_.event.event -eq 'ROOT_RESUMED'}).Count -eq 0) 'Before-resume case was resumed'
                } else { Assert-True ($treeAcked -and $treeObserved) 'Running-tree death happened before complete independent acknowledgements' }
            }
            $case.fixtureEvidence=Verify-Fixture $case $guardian $spec[1] $requestHash
            $case.status='PASS'
        } catch { $case.error=$_.Exception.Message; $case.status='FAIL' }
        finally { Cleanup-Case $case }
        Close-Case $case
    }
    $case=New-Case '05-admission-rejections' 'negative-table'
    try {
        foreach ($negative in @('source-hash','launch-token','existing-output')) {
            $run=Join-Path $case.directory $negative; $token=New-Token
            $request=New-Request $run 'normal' $token; $invokedToken=$token
            if ($negative -eq 'source-hash') {
                $wrong=[ordered]@{}; foreach ($entry in $manifestData.sourceHashes.GetEnumerator()) {$wrong[$entry.Key]=$entry.Value}
                $wrong[$entryPath]='0'*64; $request.sourceHashes=$wrong
            }
            if ($negative -eq 'launch-token') { $invokedToken=New-Token }
            Write-Fresh (Join-Path $run 'request.json') $request
            $reportPath=Join-Path $run 'guardian.json'; $sentinelHash=$null
            if ($negative -eq 'existing-output') { Write-Fresh $reportPath @{existingEvidence='must-remain-unchanged';fixture=$true}; $sentinelHash=Hash-File $reportPath }
            $guardian=Start-Guardian $case $run 'normal' $invokedToken $reportPath $negative
            while (-not ($guardian.witness.Wait(0) -and $guardian.stdoutDone)) {
                Assert-CaseTime $case; [void](Receive-Events $case $guardian); Start-Sleep -Milliseconds 2
            }
            [void](Receive-Events $case $guardian)
            $rejections=@($guardian.events | Where-Object {$_.event.event -eq 'GUARDIAN_SETUP_REJECTED'})
            Assert-True ($rejections.Count -eq 1 -and $guardian.witness.ExitCode -ne 0) 'Admission negative did not explicitly reject'
            $rejection=$rejections[0].event
            Assert-True ($rejection.rootCreated -eq $false -and $rejection.entryResumed -eq $false -and $rejection.stopSent -eq $false -and $rejection.duplicate -eq $false -and $rejection.realCostAdmitted -eq $false) 'Rejected invocation claimed dispatch, duplicate ownership, STOP or real cost'
            $expectedError=switch ($negative) {
                'source-hash' { "Frozen mechanism source differs: $entryPath" }
                'launch-token' { 'Controlled request identity differs' }
                'existing-output' { 'Fresh guardian receipt required' }
            }
            Assert-True ([string]::Equals([string]$rejection.error,$expectedError,[StringComparison]::Ordinal)) 'Admission negative rejected for the wrong cause; elapsed STOP is not this evidence'
            Assert-True (@($guardian.events | Where-Object {$_.event.event -in @('READY','ROOT_BOUND','ROOT_RESUMED','MEMBER_BOUND')}).Count -eq 0) 'Negative admission obtained a controlled child'
            Assert-True (-not (Test-Path -LiteralPath (Join-Path $run 'fixture')) -and -not (Test-Path -LiteralPath (Join-Path $run 'STOP'))) 'Negative admission changed fixture or STOP state'
            if ($sentinelHash) { Assert-True ((Hash-File $reportPath) -ceq $sentinelHash) 'Existing evidence was modified' }
            else { Assert-True (-not (Test-Path -LiteralPath $reportPath)) 'Rejected setup wrote a guardian result' }
            Assert-True (-not $guardian.timer.Fired -and -not $guardian.timer.Error) 'Negative case needed fallback termination'
            $case.negativeResults.Add(@{kind=$negative;status='REJECTED_ZERO_DISPATCH';event=$rejections[0].event;exitObservedMs=$guardian.exitObservedMs;existingOutputHash=$sentinelHash})
            Append-Journal $case 'negative-complete' $case.negativeResults[$case.negativeResults.Count-1]
        }
        $case.status='PASS'
    } catch { $case.error=$_.Exception.Message; $case.status='FAIL' }
    finally { Cleanup-Case $case }
    Close-Case $case
    Assert-True ($caseResults.Count -eq 5) 'Exactly five cases are required'
    foreach ($entry in $manifestData.sourceHashes.GetEnumerator()) { Assert-True ((Hash-File $entry.Key) -ceq $entry.Value) "Frozen source changed during suite: $($entry.Key)" }
    Assert-True ((Remaining-Suite) -gt 0) 'Suite exhausted original external deadline before its final report'
    $suiteStatus='PASS_V3_JOB_DEADLINE_MECHANISM_ONLY'
} catch { $suiteStatus='FAIL_MECHANISM'; $suiteError=$_.Exception.Message }
finally {
    foreach ($guardian in $liveGuardians) {
        if (-not $guardian.disposed) {
            try { if ($guardian.witness -and -not $guardian.witness.Wait(0)) { [void]$guardian.witness.Terminate(3758096390) } } catch { $suiteError += "; cleanup: $($_.Exception.Message)" }
            try { Finish-Guardian $guardian } catch { $suiteError += "; handle-close: $($_.Exception.Message)"; $suiteStatus='FAIL_MECHANISM' }
        }
    }
}
$summary=[ordered]@{schema='lifeline-v3-cost-job-deadline-suite-v2';status=$suiteStatus;error=$suiteError;
    manifestPath=$Manifest;manifestSha256=$ExpectedManifestSha256;sourceHashesBefore=$sourceHashesBefore;
    originTimestamp=[string]$suiteOrigin;originEpochMs=$suiteEpoch;absoluteDeadlineEpochMs=$AbsoluteDeadlineEpochMs;timestampFrequency=$frequency;
    suiteTotalMs=60000;externalKillAtMs=55000;caseTotalMs=6000;finalReserveMs=3000;
    elapsedBeforeReportWriteMs=(Elapsed $suiteOrigin);completedCases=$caseResults.Count;cases=@($caseResults.ToArray());
    mechanismOnly=$true;realCostAdmitted=$false;businessRecoveryRerun=$false;gameDispatchCount=0;trainingExecuted=$false;
    strengthClaim=$false;timingGuarantee=$false;unsupportedNativeAbiVerified=$false;arbitraryTreeCoverage=$false;
    externalCloseAndExitVerified=$false;executions=1}
try {
    if (-not $suiteDirectoryCreated) { throw 'Admission failed before fresh suite ownership; no requested output is modified' }
    Write-Fresh $Out $summary
    [Console]::Out.WriteLine((Json @{event='SUITE_CLOSED';path=$Out;sha256=(Hash-File $Out);status=$suiteStatus;
        elapsedAfterCloseMs=(Elapsed $suiteOrigin);originTimestamp=[string]$suiteOrigin;originEpochMs=$suiteEpoch;absoluteDeadlineEpochMs=$AbsoluteDeadlineEpochMs}))
    [Console]::Out.Flush()
} catch {
    [Console]::Error.WriteLine("Suite report not closed: $($_.Exception.Message)")
    $suiteStatus='FAIL_MECHANISM'
}
if ($suiteStatus -ne 'PASS_V3_JOB_DEADLINE_MECHANISM_ONLY' -or (Remaining-Suite) -le 0) { exit 1 }
exit 0
