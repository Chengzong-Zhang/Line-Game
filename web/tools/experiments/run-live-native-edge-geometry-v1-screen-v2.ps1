param(
    [Parameter(Mandatory = $true)][string]$ExpectedManifestSha256,
    [Parameter(Mandatory = $true)][ValidatePattern('^[a-z0-9-]+$')][string]$RunName
)
$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../..')).Path
Set-Location -LiteralPath $repoRoot
$clock = [System.Diagnostics.Stopwatch]::StartNew()
$startedUtc = [DateTime]::UtcNow.ToString('o')
$manifestPath = 'web/tools/experiments/live-native-edge-geometry-v1-screen.manifest.json'
$scriptPath = 'web/tools/experiments/screen-live-native-edge-geometry-v1.mjs'
$candidatePath = 'web/tools/experiments/LiveNativeEdgeGeometryV1.mjs'
$outerPath = "docs/verification/multiplayer-20261022/$RunName-outer.json"
$correctnessPath = "docs/verification/multiplayer-20261022/$RunName-correctness.json"
$benefitPath = "docs/verification/multiplayer-20261022/$RunName-benefit.json"
$rawDirectory = "local_artifacts/multiplayer-20261023/$RunName"
$nodePath = @(Get-Command node -CommandType Application)[0].Source
$report = [ordered]@{
    schema = 'lifeline-live-native-edge-geometry-outer-v2'
    startedUtc = $startedUtc
    workingDirectory = $repoRoot
    maximumTotalWallMs = 58000
    maximumStageWallMs = @{ syntaxTotal = 3000; correctness = 25000; benefit = 30000 }
    manifestPath = $manifestPath
    expectedManifestSha256 = $ExpectedManifestSha256
    wrapperSha256 = (Get-FileHash -LiteralPath $PSCommandPath -Algorithm SHA256).Hash.ToLowerInvariant()
    status = 'PREFLIGHT'
    stages = @()
    productChanged = $false
    performanceAcceptance = $false
}
$ownedIds = [System.Collections.Generic.List[int]]::new()
$ownedProcesses = [System.Collections.Generic.List[System.Diagnostics.Process]]::new()
$expected = $null
function Hash-File([string]$path) {
    return (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()
}
function Assert-Sources($expected) {
    $actual = [ordered]@{}
    foreach ($entry in $expected.GetEnumerator()) {
        $digest = Hash-File $entry.Key
        if ($digest -ne $entry.Value) { throw "Source/input changed: $($entry.Key)" }
        $actual[$entry.Key] = $digest
    }
    return $actual
}
function Active-Computation {
    return @(Get-CimInstance Win32_Process | Where-Object {
        $_.Name -match '^(node|python)(\.exe)?$' -and
        $_.CommandLine -match '(--test|web[/\\]tools|heuristic.*(fit|run|supervis))' -and
        $_.CommandLine -notmatch 'kernel\.js|trusted-worker\.js' -and
        -not ($_.ProcessId -eq 41680 -and $_.CommandLine -match 'web/tools/multiplayer-browser-server\.mjs$')
    } | Select-Object ProcessId, ParentProcessId, CommandLine)
}
function Run-Stage([string]$name, [string[]]$arguments, [int]$limitMs) {
    $remaining = 58000 - [int]$clock.ElapsedMilliseconds - 1500
    if ($remaining -le 0) { throw 'Original total deadline exhausted before stage launch' }
    $limitMs = [Math]::Min($limitMs, $remaining)
    if ($limitMs -le 0) { throw "Stage deadline exhausted before $name launch" }
    $info = [System.Diagnostics.ProcessStartInfo]::new()
    $info.FileName = $nodePath
    $info.WorkingDirectory = $repoRoot
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    foreach ($argument in $arguments) { $info.ArgumentList.Add($argument) }
    $process = [System.Diagnostics.Process]::new()
    $process.StartInfo = $info
    $timer = [System.Diagnostics.Stopwatch]::StartNew()
    $stageStartedUtc = [DateTime]::UtcNow.ToString('o')
    if (-not $process.Start()) { throw "Failed to start $name" }
    $ownedIds.Add($process.Id)
    $ownedProcesses.Add($process)
    $stdoutTask = $process.StandardOutput.ReadToEndAsync()
    $stderrTask = $process.StandardError.ReadToEndAsync()
    $timedOut = -not $process.WaitForExit($limitMs)
    if ($timedOut) {
        try { if (-not $process.HasExited) { $process.Kill($true) } }
        catch { if (-not $process.HasExited) { throw } }
        if (-not $process.WaitForExit(1000)) { throw "Could not reap timed-out $name within reserved cleanup interval" }
    }
    $timer.Stop()
    $stdoutPath = "$rawDirectory/$name.stdout.log"
    $stderrPath = "$rawDirectory/$name.stderr.log"
    [System.IO.File]::WriteAllText((Join-Path $repoRoot $stdoutPath), $stdoutTask.GetAwaiter().GetResult(), [System.Text.UTF8Encoding]::new($false))
    [System.IO.File]::WriteAllText((Join-Path $repoRoot $stderrPath), $stderrTask.GetAwaiter().GetResult(), [System.Text.UTF8Encoding]::new($false))
    $result = [ordered]@{
        name = $name; executable = $nodePath; arguments = $arguments; pid = $process.Id
        startedUtc = $stageStartedUtc; exitedUtc = [DateTime]::UtcNow.ToString('o')
        maximumProcessWallMs = $limitMs; elapsedMs = $timer.Elapsed.TotalMilliseconds
        timedOut = $timedOut; exitCode = $process.ExitCode; reaped = $process.HasExited
        stdout = $stdoutPath; stderr = $stderrPath
    }
    $report.stages += $result
    return $result
}
if ((Test-Path -LiteralPath $outerPath) -or (Test-Path -LiteralPath $correctnessPath) -or
    (Test-Path -LiteralPath $benefitPath) -or (Test-Path -LiteralPath $rawDirectory)) {
    throw 'Fresh run paths required; completed or failed evidence cannot be replaced'
}
New-Item -ItemType Directory -Path $rawDirectory | Out-Null
try {
    if ((Hash-File $manifestPath) -ne $ExpectedManifestSha256) { throw 'Manifest does not match preapproved identity' }
    $manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json -AsHashtable
    $expected = $manifest.sourceAndInputHashes
    $report.sourceAndInputHashesBefore = Assert-Sources $expected
    $competing = @(Active-Computation)
    $report.competingComputationBefore = $competing
    if ($competing.Count -gt 0) { throw 'Competing computation detected; no test launched' }
    $syntaxClock = [System.Diagnostics.Stopwatch]::StartNew()
    foreach ($file in @($candidatePath, $scriptPath)) {
        $syntax = Run-Stage ('syntax-' + [System.IO.Path]::GetFileNameWithoutExtension($file)) @('--check', $file) (3000 - [int]$syntaxClock.ElapsedMilliseconds)
        if ($syntax.timedOut -or $syntax.exitCode -ne 0) { throw 'Syntax stage failed; no game/benefit stage launched' }
    }
    $report.syntaxTotalMs = $syntaxClock.Elapsed.TotalMilliseconds
    if ($report.syntaxTotalMs -gt 3000) { throw 'Syntax total boundary exceeded' }
    $correctness = Run-Stage 'correctness' @($scriptPath, 'correctness', $correctnessPath, "$rawDirectory/correctness.jsonl", "$rawDirectory/prepared-roots") 25000
    $correctnessReport = if (Test-Path -LiteralPath $correctnessPath) { Get-Content -LiteralPath $correctnessPath -Raw | ConvertFrom-Json } else { $null }
    if ($correctness.timedOut -or $correctness.exitCode -ne 0 -or $correctnessReport.status -ne 'PASS_LIVE_NATIVE_GEOMETRY_CORRECTNESS_ONLY') {
        $report.status = 'STOPPED_AFTER_CORRECTNESS_FAILURE'
    } else {
        $report.competingComputationBetween = @(Active-Computation)
        if ($report.competingComputationBetween.Count -gt 0) { throw 'Competing computation detected before benefit; no benefit launched' }
        $benefit = Run-Stage 'benefit' @($scriptPath, 'benefit', $benefitPath, "$rawDirectory/benefit.jsonl", $correctnessPath) 30000
        $benefitReport = if (Test-Path -LiteralPath $benefitPath) { Get-Content -LiteralPath $benefitPath -Raw | ConvertFrom-Json } else { $null }
        $report.status = if ($benefit.timedOut) { 'BENEFIT_OUTER_TIMEOUT' }
            elseif ($benefitReport.status -eq 'PASS_LIVE_NATIVE_GEOMETRY_POTENTIAL_ONLY' -and $benefit.exitCode -ne 0) { 'FAIL_PASS_REPORT_WITH_NONZERO_EXIT' }
            elseif ($benefitReport) { $benefitReport.status } else { 'BENEFIT_NO_REPORT' }
    }
    $report.sourceAndInputHashesAfter = Assert-Sources $expected
    if ((Hash-File $manifestPath) -ne $ExpectedManifestSha256) { throw 'Manifest changed during screen' }
    $report.sourcesUnchanged = $true
} catch {
    $report.status = 'FAIL_OUTER_OR_PREFLIGHT'
    $report.error = $_.Exception.Message
} finally {
    $report.cleanup = @()
    foreach ($process in $ownedProcesses) {
        $cleanup = [ordered]@{ pid = $process.Id; forced = $false; reaped = $false }
        try {
            if (-not $process.HasExited) {
                $cleanup.forced = $true
                $process.Kill($true)
                $waitMs = [Math]::Max(1, [Math]::Min(1000, 58000 - [int]$clock.ElapsedMilliseconds))
                $null = $process.WaitForExit($waitMs)
            }
            $cleanup.reaped = $process.HasExited
            if ($process.HasExited) { $cleanup.exitCode = $process.ExitCode }
        } catch { $cleanup.error = $_.Exception.Message }
        if (-not $cleanup.reaped) { $report.status = 'FAIL_OWNED_PROCESS_CLEANUP' }
        $report.cleanup += $cleanup
        $process.Dispose()
    }
    if ($expected) {
        try {
            $report.sourceAndInputHashesAfter = Assert-Sources $expected
            if ((Hash-File $manifestPath) -ne $ExpectedManifestSha256) { throw 'Manifest changed during screen' }
            if ((Hash-File $PSCommandPath) -ne $report.wrapperSha256) { throw 'Outer wrapper changed during screen' }
            $report.sourcesUnchanged = $true
        } catch {
            $report.sourcesUnchanged = $false
            $report.sourceVerificationError = $_.Exception.Message
            $report.status = 'FAIL_SOURCE_AFTER_RUN'
        }
    }
}
$report.remainingOwnedProcesses = @(Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -in $ownedIds } | Select-Object ProcessId, ParentProcessId, CommandLine)
if ($report.remainingOwnedProcesses.Count -gt 0) { $report.status = 'FAIL_OWNED_PROCESS_RESIDUALS' }
$report.artifacts = [ordered]@{}
foreach ($path in @($correctnessPath, $benefitPath)) {
    if (Test-Path -LiteralPath $path) { $report.artifacts[$path] = @{ sha256 = (Hash-File $path); bytes = (Get-Item -LiteralPath $path).Length } }
}
$report.elapsedBeforeReportWriteMs = $clock.Elapsed.TotalMilliseconds
$report.finishedUtc = [DateTime]::UtcNow.ToString('o')
if ($clock.ElapsedMilliseconds -ge 58000) { $report.status = 'FAIL_TOTAL_BOUNDARY' }
$json = ($report | ConvertTo-Json -Depth 20) -replace "`r`n", "`n"
[System.IO.File]::WriteAllText((Join-Path $repoRoot $outerPath), $json + "`n", [System.Text.UTF8Encoding]::new($false))
Write-Output (@{ status=$report.status; elapsedBeforeReportWriteMs=$report.elapsedBeforeReportWriteMs; remainingOwnedProcesses=$report.remainingOwnedProcesses } | ConvertTo-Json -Compress -Depth 5)
if ($report.status -ne 'PASS_LIVE_NATIVE_GEOMETRY_POTENTIAL_ONLY') { exit 1 }
