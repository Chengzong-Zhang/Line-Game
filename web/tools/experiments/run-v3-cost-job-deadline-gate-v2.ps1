param(
    [Parameter(Mandatory=$true)][string]$RunRoot,
    [Parameter(Mandatory=$true)][string]$Out,
    [Parameter(Mandatory=$true)][string]$Manifest,
    [Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{64}$')][string]$ExpectedManifestSha256
)
# Independent, uncompiled bootstrap for one synthetic-only gate; no retry/resume.
$ErrorActionPreference = 'Stop'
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
    schema='lifeline-v3-cost-job-deadline-outer-v2'; status='PREFLIGHT'; fixture=$true
    run=$run; startedEpochMs=$startedEpoch; originalDeadlineEpochMs=$deadlineEpoch
    maximumTotalMs=60000; forcedStopAtMs=55000; manifestSha256=$ExpectedManifestSha256
    realCostAdmitted=$false; calibrationComplete=$false; teacherQualified=$false
    strengthVerified=$false; productionPromoted=$false; processDispatched=$false
}
function Hash-File([string]$Path) { return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() }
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
        $parsed = $Line | ConvertFrom-Json -AsHashtable
        if ($parsed.event -in @('CASE_CLOSED','SUITE_CLOSED','GUARDIAN_SPAWNED')) {
            $events.Add(@{ receivedAtOuterMs=$clock.Elapsed.TotalMilliseconds; receivedEpochMs=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(); receivedTimestamp=[string][Diagnostics.Stopwatch]::GetTimestamp(); timestampFrequency=[Diagnostics.Stopwatch]::Frequency; payload=$parsed })
        }
    } catch { }
}
try {
    $runKey = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($run.ToLowerInvariant()))).ToLowerInvariant()
    $mutex = [Threading.Mutex]::new($false,('Local\LifelineV3JobGate-' + $runKey))
    try { $held = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $held = $true }
    if (-not $held) { throw 'Another gate owns this run; no dispatch or STOP' }
    if (Test-Path -LiteralPath (Join-Path $run 'gate-envelope.json')) { throw 'Completed or interrupted gate cannot restart' }
    if ((Hash-File $manifestPath) -cne $ExpectedManifestSha256) { throw 'Unexpected manifest identity' }
    $manifestData = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json -AsHashtable
    if ($manifestData.schema -ne 'lifeline-v3-cost-job-deadline-manifest-v2' -or $manifestData.scope -ne 'mechanism-only' -or $manifestData.fixture -ne $true -or $manifestData.realCostAdmitted -ne $false) { throw 'Only the fixed synthetic mechanism gate is allowed' }
    foreach ($pair in @(@('suiteTotalMs',60000),@('suiteKillAtMs',55000),@('caseTotalMs',6000),@('stopAtMs',2000),@('jobKillAtMs',4000),@('observerKillAtMs',5000),@('finalReserveMs',3000))) {
        if ($manifestData[$pair[0]] -ne $pair[1]) { throw "Frozen budget differs: $($pair[0])" }
    }
    if ($manifestData.repoRoot -ne $repo) { throw 'Repository identity differs' }
    foreach ($required in @($PSCommandPath,(Join-Path $PSScriptRoot 'verify-v3-cost-job-deadline-v2.ps1'),(Join-Path $PSScriptRoot 'v3-cost-job-guardian-v2.cs'),(Join-Path $PSScriptRoot 'v3-cost-job-guardian-v2.ps1'),(Join-Path $PSScriptRoot 'v3-cost-job-controlled-entry-v2.mjs'),(Join-Path $repo 'docs/verification/multiplayer-20261022/v3-cost-job-deadline-v2-protocol-draft.md'),$manifestData.nodePath,$manifestData.pwshPath)) {
        if (-not $manifestData.sourceHashes.ContainsKey($required)) { throw "Frozen source closure omits $required" }
    }
    Assert-Inputs
    $envelope = @{ schema='lifeline-v3-job-gate-original-budget-v2'; originEpochMs=$startedEpoch; deadlineEpochMs=$deadlineEpoch; totalMs=60000; forcedStopAtMs=55000; noResume=$true; manifestSha256=$ExpectedManifestSha256 }
    [IO.File]::WriteAllText((Join-Path $run 'gate-envelope.json'),(($envelope|ConvertTo-Json -Compress)+"`n"),[Text.UTF8Encoding]::new($false))
    $info = [Diagnostics.ProcessStartInfo]::new()
    $info.FileName = $manifestData.pwshPath
    $info.UseShellExecute=$false; $info.CreateNoWindow=$true; $info.WorkingDirectory=$repo
    $info.RedirectStandardOutput=$true; $info.RedirectStandardError=$true
    foreach ($arg in @('-NoLogo','-NoProfile','-NonInteractive','-File',(Join-Path $PSScriptRoot 'verify-v3-cost-job-deadline-v2.ps1'),'-RunRoot',(Join-Path $run 'cases'),'-Out',(Join-Path $run 'gate-result.json'),'-Manifest',$manifestPath,'-ExpectedManifestSha256',$ExpectedManifestSha256,'-AbsoluteDeadlineEpochMs',[string]$deadlineEpoch)) { $info.ArgumentList.Add($arg) }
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
    $gate=Get-Content -LiteralPath $gatePath -Raw | ConvertFrom-Json -AsHashtable
    $result.gateReceiptSha256=Hash-File $gatePath
    $result.checkerStatus=$gate.status
    $closed=@($events | Where-Object { $_.payload.event -eq 'SUITE_CLOSED' })
    if ($closed.Count -ne 1 -or $forced -or $child.ExitCode -ne 0 -or $gate.status -ne 'PASS_V3_JOB_DEADLINE_MECHANISM_ONLY') { throw 'Mechanism checker did not pass and close exactly once' }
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
    $result.status='PASS_V3_JOB_DEADLINE_OUTER_MECHANISM_ONLY'
} catch {
    $result.status='FAIL_V3_JOB_DEADLINE_OUTER'; $result.error=$_.Exception.Message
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
if ($clock.ElapsedMilliseconds -ge 60000) { $result.status='FAIL_V3_JOB_DEADLINE_OUTER_TOTAL_BOUNDARY' }
$stream=[IO.File]::Open($outPath,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write)
try { $bytes=[Text.UTF8Encoding]::new($false).GetBytes((($result|ConvertTo-Json -Depth 30)-replace "`r`n","`n")+"`n"); $stream.Write($bytes,0,$bytes.Length); $stream.Flush($true) }
finally { $stream.Dispose() }
[Console]::Out.WriteLine((@{ event='OUTER_CLOSED'; status=$result.status; elapsedAfterReportCloseMs=$clock.Elapsed.TotalMilliseconds; path=$outPath }|ConvertTo-Json -Compress))
if ($result.status -like 'FAIL*' -or $clock.ElapsedMilliseconds -ge 60000) { exit 1 }
