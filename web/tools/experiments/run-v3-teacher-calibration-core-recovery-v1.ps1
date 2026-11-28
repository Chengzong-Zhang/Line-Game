param(
    [Parameter(Mandatory = $true)][string]$RunRoot,
    [Parameter(Mandatory = $true)][ValidatePattern('^[a-f0-9]{64}$')][string]$ExpectedProtocolSha256,
    [Parameter(Mandatory = $true)][ValidatePattern('^[a-z0-9-]+$')][string]$RunName
)
# PS7 only. This outer runs one frozen checker, never preparation or a cost probe.
# A new source container and evidence paths are required on every invocation.
$ErrorActionPreference = 'Stop'
$clock = [System.Diagnostics.Stopwatch]::StartNew()
$maximumTotalWallMs = 45000
$cleanupReserveMs = 5000
$repoRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../..')).Path
$container = (Resolve-Path -LiteralPath $RunRoot).Path
$protocolPath = Join-Path $container 'protocol.json'
$checkerPath = Join-Path $repoRoot 'web/tools/experiments/verify-v3-teacher-calibration-core-recovery-v1.mjs'
$expectedCheckerSha256 = 'e3e1c80b1e05e064540d2d9d385deda573edf9d89f58e4f70fdd5006739cb1d6'
$rawDirectory = Join-Path $repoRoot "local_artifacts/multiplayer-20261023/$RunName"
$outerPath = Join-Path $repoRoot "docs/verification/multiplayer-20261022/$RunName-outer.json"
$receiptPath = Join-Path $repoRoot "docs/verification/multiplayer-20261022/$RunName-core.json"
$checkpointDirectory = Join-Path $container 'real-core-short-recovery'
$stdoutPath = Join-Path $rawDirectory 'checker.stdout.log'
$stderrPath = Join-Path $rawDirectory 'checker.stderr.log'
$nodePath = @(Get-Command node -CommandType Application)[0].Source
$expected = [ordered]@{}
$process = $null
$stdoutTask = $null
$stderrTask = $null
$processClock = $null
$report = [ordered]@{
    schema = 'lifeline-v3-calibration-core-recovery-outer-v1'
    status = 'PREFLIGHT'
    startedUtc = [DateTime]::UtcNow.ToString('o')
    maximumTotalWallMs = $maximumTotalWallMs
    cleanupReserveMs = $cleanupReserveMs
    workingDirectory = $repoRoot
    container = $container
    expectedProtocolSha256 = $ExpectedProtocolSha256
    expectedCheckerSha256 = $expectedCheckerSha256
    wrapperSha256 = (Get-FileHash -LiteralPath $PSCommandPath -Algorithm SHA256).Hash.ToLowerInvariant()
    checker = $null
    sourceHashesUnchanged = $false
    scope = 'One short real-core recovery checker only; no proposal, continuation, cost probe, training or promotion.'
    receiptIntegrityIndependentlyVerified = $false
    processKillRecoveryVerified = $false
    proposalRecoveryVerified = $false
    continuationRecoveryVerified = $false
    timingClaim = $false
    strengthClaim = $false
    calibrationComplete = $false
    teacherQualified = $false
    productionPromoted = $false
}
function Hash-File([string]$path) {
    return (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()
}
function Add-Expected([string]$path, [string]$hash) {
    $full = [System.IO.Path]::GetFullPath($path)
    if ($hash -notmatch '^[a-f0-9]{64}$') { throw "Invalid expected hash: $full" }
    if ($expected.Contains($full) -and $expected[$full] -ne $hash) { throw "Conflicting source identity: $full" }
    $expected[$full] = $hash
}
function Source-Snapshot {
    $hashes = [ordered]@{}
    $failures = @()
    foreach ($entry in $expected.GetEnumerator()) {
        try {
            $actual = Hash-File $entry.Key
            $hashes[$entry.Key] = $actual
            if ($actual -ne $entry.Value) { $failures += "Source hash differs: $($entry.Key)" }
        } catch {
            $hashes[$entry.Key] = $null
            $failures += "Cannot hash $($entry.Key): $($_.Exception.Message)"
        }
    }
    return @{ hashes = $hashes; failures = @($failures); matches = ($failures.Count -eq 0) }
}
function Active-Computation {
    return @(Get-CimInstance Win32_Process | Where-Object {
        $_.Name -match '^(node|python)(\.exe)?$' -and
        $_.CommandLine -match '(--test|web[/\\](tools|web[^ ]*[/\\]tests)|heuristic.*(fit|run|supervis))' -and
        $_.CommandLine -notmatch 'kernel\.js|trusted-worker\.js' -and
        -not ($_.ProcessId -eq 41680 -and $_.CommandLine -match 'web/tools/multiplayer-browser-server\.mjs$')
    } | Select-Object ProcessId, ParentProcessId, CommandLine)
}
function Write-Fresh([string]$path, [string]$content) {
    $bytes = [System.Text.UTF8Encoding]::new($false).GetBytes($content)
    $stream = [System.IO.File]::Open($path, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::Read)
    try { $stream.Write($bytes, 0, $bytes.Length); $stream.Flush($true) } finally { $stream.Dispose() }
}
foreach ($path in @($outerPath, $receiptPath, $rawDirectory, $checkpointDirectory)) {
    if (Test-Path -LiteralPath $path) { throw "Fresh evidence paths required: $path" }
}
New-Item -ItemType Directory -Path $rawDirectory | Out-Null
try {
    if ($PSVersionTable.PSVersion.Major -lt 7) { throw 'PowerShell 7 is required for ArgumentList and process-tree termination' }
    if ((Hash-File $protocolPath) -ne $ExpectedProtocolSha256) { throw 'Prepared protocol identity differs from approved bytes' }
    if ((Hash-File $checkerPath) -ne $expectedCheckerSha256) { throw 'Frozen checker identity changed' }
    $protocol = Get-Content -LiteralPath $protocolPath -Raw | ConvertFrom-Json -AsHashtable
    if ($protocol.schema -ne 'lifeline-v3-calibration-cost-protocol-v1' -or
        $protocol.config.recoveryFixture -ne $true -or $protocol.config.scope -ne 'synthetic-supervision-only') {
        throw 'Only a prepared synthetic container may supply the frozen source snapshot'
    }
    Add-Expected $protocolPath $ExpectedProtocolSha256
    Add-Expected $checkerPath $expectedCheckerSha256
    Add-Expected $PSCommandPath $report.wrapperSha256
    foreach ($section in @('files', 'implementations', 'runtimeSourceHashes')) {
        if (-not $protocol[$section] -or $protocol[$section].Count -eq 0) { throw "Missing protocol source map: $section" }
        foreach ($entry in $protocol[$section].GetEnumerator()) { Add-Expected $entry.Key $entry.Value }
    }
    $frozenRoot = [System.IO.Path]::GetFullPath((Join-Path $container 'frozen'))
    $frozenPrefix = $frozenRoot.TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
    if (-not $protocol.frozen -or $protocol.frozen.Count -eq 0) { throw 'Missing frozen snapshot map' }
    foreach ($entry in $protocol.frozen.GetEnumerator()) {
        $frozenPath = [System.IO.Path]::GetFullPath((Join-Path $frozenRoot $entry.Key))
        if (-not $frozenPath.StartsWith($frozenPrefix, [System.StringComparison]::OrdinalIgnoreCase)) { throw 'Frozen snapshot path escapes container' }
        Add-Expected $frozenPath $entry.Value
    }
    $before = Source-Snapshot
    $report.sourceHashesBefore = $before.hashes
    $report.sourceFailuresBefore = $before.failures
    if (-not $before.matches) { throw 'Source preflight failed; checker not launched' }
    $report.competingComputationBefore = @(Active-Computation)
    if ($report.competingComputationBefore.Count -gt 0) { throw 'Competing computation detected; checker not launched' }
    $limitMs = $maximumTotalWallMs - [int]$clock.ElapsedMilliseconds - $cleanupReserveMs
    if ($limitMs -le 0) { throw 'Total wall budget exhausted during preflight' }
    $arguments = @($checkerPath, '--run-root', $container, '--out', $receiptPath)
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
    $processClock = [System.Diagnostics.Stopwatch]::StartNew()
    $report.checker = [ordered]@{
        executable = $nodePath; arguments = $arguments; pid = $null
        startedUtc = [DateTime]::UtcNow.ToString('o'); maximumProcessWallMs = $limitMs
        timedOut = $false; exited = $false; reaped = $false; exitCode = $null
        stdout = $stdoutPath; stderr = $stderrPath
    }
    if (-not $process.Start()) { throw 'Could not start frozen checker' }
    $report.checker.pid = $process.Id
    $stdoutTask = $process.StandardOutput.ReadToEndAsync()
    $stderrTask = $process.StandardError.ReadToEndAsync()
    if (-not $process.WaitForExit($limitMs)) {
        $report.checker.timedOut = $true
        $report.status = 'TIMEOUT_REAL_V3_CORE_RECOVERY'
    } else {
        $process.Refresh()
        $report.checker.exited = $true
        $report.checker.exitCode = $process.ExitCode
        $report.status = if ($process.ExitCode -eq 0) { 'CHECKER_EXIT_ZERO_PENDING_EVIDENCE' } else { 'FAIL_CHECKER_EXIT' }
    }
} catch {
    $report.status = 'FAIL_OUTER_OR_PREFLIGHT'
    $report.error = $_.Exception.Message
} finally {
    if ($process -and $report.checker -and $null -ne $report.checker.pid) {
        $cleanup = [ordered]@{ pid = $report.checker.pid; forced = $false; reaped = $false; exitCode = $null }
        try {
            if (-not $process.HasExited) {
                $cleanup.forced = $true
                $process.Kill($true)
            }
            $waitMs = [Math]::Max(1, [Math]::Min(1000, $maximumTotalWallMs - [int]$clock.ElapsedMilliseconds - 2000))
            $cleanup.reaped = $process.WaitForExit($waitMs)
            $process.Refresh()
            $report.checker.exited = $process.HasExited
            $report.checker.reaped = $cleanup.reaped
            if ($process.HasExited) {
                $cleanup.exitCode = $process.ExitCode
                $report.checker.exitCode = $process.ExitCode
            }
            if (-not $cleanup.reaped) { $report.status = 'FAIL_CHECKER_REAP' }
        } catch {
            $cleanup.error = $_.Exception.Message
            $report.status = 'FAIL_CHECKER_CLEANUP'
        }
        $processClock.Stop()
        $report.checker.elapsedToCleanupMs = $processClock.Elapsed.TotalMilliseconds
        $report.checker.cleanupFinishedUtc = [DateTime]::UtcNow.ToString('o')
        $report.cleanup = $cleanup
        try {
            $drainMs = [Math]::Max(1, [Math]::Min(500, $maximumTotalWallMs - [int]$clock.ElapsedMilliseconds - 1500))
            $drained = $stdoutTask.Wait($drainMs) -and $stderrTask.Wait($drainMs)
            $report.checker.outputDrained = $drained
            if ($drained) {
                Write-Fresh $stdoutPath ($stdoutTask.GetAwaiter().GetResult())
                Write-Fresh $stderrPath ($stderrTask.GetAwaiter().GetResult())
            } else { $report.status = 'FAIL_CHECKER_OUTPUT_DRAIN' }
        } catch { $report.status = 'FAIL_CHECKER_OUTPUT'; $report.outputError = $_.Exception.Message }
        $process.Dispose()
    }
    if ($expected.Count -gt 0) {
        $after = Source-Snapshot
        $report.sourceHashesAfter = $after.hashes
        $report.sourceFailuresAfter = $after.failures
        $report.sourceHashesUnchanged = ($before -and $before.matches -and $after.matches)
        if (-not $after.matches) { $report.status = 'FAIL_SOURCE_AFTER_RUN' }
    }
}
try {
    $report.remainingMatchingProcesses = @(Get-CimInstance Win32_Process | Where-Object {
        $_.Name -match '^(node|python)(\.exe)?$' -and (
            ($report.checker -and $_.ProcessId -eq $report.checker.pid) -or
            ($_.CommandLine -and $_.CommandLine.Contains($container))
        )
    } | Select-Object ProcessId, ParentProcessId, CommandLine)
    if ($report.remainingMatchingProcesses.Count -gt 0) { $report.status = 'FAIL_CHECKER_RESIDUALS' }
} catch { $report.status = 'FAIL_RESIDUAL_INSPECTION'; $report.residualInspectionError = $_.Exception.Message }
$report.artifacts = [ordered]@{}
foreach ($path in @($receiptPath, $stdoutPath, $stderrPath)) {
    if (Test-Path -LiteralPath $path) { $report.artifacts[$path] = @{ sha256 = (Hash-File $path); bytes = (Get-Item -LiteralPath $path).Length } }
}
if ($report.status -eq 'CHECKER_EXIT_ZERO_PENDING_EVIDENCE') {
    try {
        $receipt = Get-Content -LiteralPath $receiptPath -Raw | ConvertFrom-Json -AsHashtable
        $report.checkerReceiptStatus = $receipt.status
        if ($receipt.status -ne 'PASS_REAL_V3_CORE_SHORT_RECOVERY' -or $receipt.fixture -ne $false -or
            $receipt.sourceHashesUnchanged -ne $true -or $receipt.verifierSha256 -ne $expectedCheckerSha256 -or
            (($receipt.playerCounts -join ',') -ne '3,4,5,6') -or $receipt.cases.Count -ne 4 -or
            -not $report.sourceHashesUnchanged) { throw 'Checker receipt does not meet the fixed short-recovery scope' }
        $report.status = 'PASS_REAL_V3_CORE_RECOVERY_OUTER'
    } catch { $report.status = 'FAIL_CHECKER_RECEIPT'; $report.receiptError = $_.Exception.Message }
}
$report.elapsedBeforeReportWriteMs = $clock.Elapsed.TotalMilliseconds
$report.finishedUtc = [DateTime]::UtcNow.ToString('o')
if ($clock.ElapsedMilliseconds -ge $maximumTotalWallMs) { $report.status = 'FAIL_TOTAL_BOUNDARY' }
Write-Fresh $outerPath (($report | ConvertTo-Json -Depth 30) + "`n")
Write-Output (@{ status = $report.status; elapsedBeforeReportWriteMs = $report.elapsedBeforeReportWriteMs;
    checker = $report.checker; outer = $outerPath; core = $receiptPath } | ConvertTo-Json -Depth 5 -Compress)
if ($report.status -ne 'PASS_REAL_V3_CORE_RECOVERY_OUTER') { exit 1 }
