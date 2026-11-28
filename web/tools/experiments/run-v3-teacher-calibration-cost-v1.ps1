param(
    [Parameter(Mandatory = $true)][string]$RunRoot,
    [Parameter(Mandatory = $true)][ValidatePattern('^[a-f0-9]{64}$')][string]$ExpectedProtocolSha256,
    [Parameter(Mandatory = $true)][string]$Out,
    [switch]$Fixture
)
$ErrorActionPreference = 'Stop'
$clock = [System.Diagnostics.Stopwatch]::StartNew()
$started = [DateTime]::UtcNow
$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../..')).Path
$run = (Resolve-Path -LiteralPath $RunRoot).Path
$outPath = [System.IO.Path]::GetFullPath($Out, $repo)
if (Test-Path -LiteralPath $outPath) { throw 'Fresh outer output required; old evidence is immutable' }
$protocolPath = Join-Path $run 'protocol.json'
$limitMs = if ($Fixture) { 6000 } else { 60000 }
$stopMs = if ($Fixture) { 2000 } else { 50000 }
$killMs = if ($Fixture) { 4000 } else { 57000 }
$owned = [System.Collections.Generic.Dictionary[int, object]]::new()
$launcher = $null
$stdoutTask = $null
$stderrTask = $null
$expected = $null
$stopSent = $false
$forced = $false
$dispatched = $false
$mutex = $null
$mutexHeld = $false
$discoveryErrors = [System.Collections.Generic.List[string]]::new()
$cleanupErrors = [System.Collections.Generic.List[string]]::new()
$report = [ordered]@{
    schema = 'lifeline-v3-calibration-cost-outer-v1'; fixture = [bool]$Fixture
    status = 'PREFLIGHT'; run = $run; startedUtc = $started.ToString('o')
    maximumTotalWallMs = $limitMs; stopAtMs = $stopMs; forcedReapAtMs = $killMs
    expectedProtocolSha256 = $ExpectedProtocolSha256
    outerSha256 = (Get-FileHash -LiteralPath $PSCommandPath -Algorithm SHA256).Hash.ToLowerInvariant()
    costObservationOnly = $true; calibrationComplete = $false; teacherQualified = $false
    strengthVerified = $false; productionPromoted = $false; forcedReap = $false
}
function Hash-File([string]$Path) { return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() }
function Assert-Sources {
    foreach ($entry in $expected.GetEnumerator()) {
        if ($clock.ElapsedMilliseconds -ge $limitMs - 500) { throw 'Total envelope leaves no time for source verification' }
        if ((Hash-File $entry.Key) -ne $entry.Value) { throw "Frozen input drift: $($entry.Key)" }
    }
    if ((Hash-File $protocolPath) -ne $ExpectedProtocolSha256) { throw 'Protocol changed' }
    if ((Hash-File $PSCommandPath) -ne $report.outerSha256) { throw 'Outer changed during run' }
}
function Read-State {
    $path = Join-Path $run 'supervisor-state.json'
    if (-not (Test-Path -LiteralPath $path)) { return $null }
    return (Get-Content -LiteralPath $path -Raw | ConvertFrom-Json)
}
function Command-OwnsRun([string]$Command) {
    $normalized = $Command.Replace('/', '\').ToLowerInvariant()
    $pattern = '(?:^|[\s"])' + [regex]::Escape($run.Replace('/', '\').ToLowerInvariant()) + '(?:\\supervised-job\.json)?(?=[\s"]|$)'
    return $normalized -match $pattern
}
function Register-Owned([int]$Id, [string]$Role) {
    if ($owned.ContainsKey($Id)) { return }
    $current = Get-Process -Id $Id -ErrorAction SilentlyContinue
    if (-not $current) { return }
    try {
        $created = $current.StartTime.ToUniversalTime()
        if ($created -lt $started) { return }
        $row = Get-CimInstance Win32_Process -Filter "ProcessId = $Id" -ErrorAction Stop
        $command = [string]$row.CommandLine
        if ($row.Name -notmatch '^node(\.exe)?$') { return }
        if (-not (Command-OwnsRun $command)) { return }
        if ($command -notmatch 'v3-teacher-calibration-probe-launch-v1\.mjs|v3-teacher-calibration-probe-v1\.mjs|multiplayer-fixed-teacher-launch-v1\.mjs|supervise-three-player-job\.mjs|multiplayer-data-deadline-guard\.mjs') { return }
        $owned.Add($Id, @{ Process = $current; CreationTicks = $created.Ticks; Role = $Role })
    } catch {
        $current.Refresh()
        if (-not $current.HasExited) { throw }
    }
}
function Collect-Owned {
    try {
        $state = Read-State
        if ($state -and $state.supervisor_pid) { Register-Owned ([int]$state.supervisor_pid) 'supervisor' }
    } catch { $discoveryErrors.Add($_.Exception.Message) }
    $guardPath = Join-Path $run 'original-deadline-guard.json'
    if (Test-Path -LiteralPath $guardPath) {
        try {
            $guard = Get-Content -LiteralPath $guardPath -Raw | ConvertFrom-Json
            if ([System.IO.Path]::GetFullPath($guard.run) -ne $run) { throw 'Guard receipt belongs to another run' }
            Register-Owned ([int]$guard.pid) 'guard'
        } catch { $discoveryErrors.Add($_.Exception.Message) }
    }
    foreach ($path in Get-ChildItem -LiteralPath $run -File -Filter 'worker-*.launch.json') {
        try {
            $launch = Get-Content -LiteralPath $path.FullName -Raw | ConvertFrom-Json
            Register-Owned ([int]$launch.host_pid) 'worker-host'
            Register-Owned ([int]$launch.worker_pid) 'worker'
        } catch { $discoveryErrors.Add($_.Exception.Message) }
    }
    # A failed launch may lack a receipt. Restrict discovery to this exact run,
    # known scripts, and a process born after this outer invocation.
    try {
        foreach ($row in Get-CimInstance Win32_Process -Filter "Name = 'node.exe'") {
            if ([string]$row.CommandLine -and (Command-OwnsRun ([string]$row.CommandLine))) {
                try { Register-Owned ([int]$row.ProcessId) 'scoped-launch-descendant' }
                catch { $discoveryErrors.Add($_.Exception.Message) }
            }
        }
    } catch { $discoveryErrors.Add($_.Exception.Message) }
}
function Live-Owned {
    $result = @()
    foreach ($entry in $owned.GetEnumerator()) {
        $current = Get-Process -Id $entry.Key -ErrorAction SilentlyContinue
        if (-not $current) { continue }
        try {
            # A recycled PID is never this invocation's process.
            if ($current.StartTime.ToUniversalTime().Ticks -ne $entry.Value.CreationTicks) { continue }
            if (-not $current.HasExited) { $result += $current }
        } catch { if (-not $current.HasExited) { throw } }
    }
    return $result
}
function Send-Stop {
    if (-not $script:stopSent) {
        [System.IO.File]::AppendAllText((Join-Path $run 'STOP'), "Outer absolute envelope stop.`n", [System.Text.UTF8Encoding]::new($false))
        $script:stopSent = $true
    }
}
function Reap-Owned {
    try { Collect-Owned } catch { $discoveryErrors.Add($_.Exception.Message) }
    # A malformed receipt cannot prevent killing already-identified processes.
    foreach ($entry in $owned.GetEnumerator()) {
        try {
            $current = Get-Process -Id $entry.Key -ErrorAction SilentlyContinue
            if ($current -and $current.StartTime.ToUniversalTime().Ticks -eq $entry.Value.CreationTicks -and -not $current.HasExited) { $current.Kill() }
        } catch { $cleanupErrors.Add($_.Exception.Message) }
    }
}
try {
    $lockBytes = [System.Text.Encoding]::UTF8.GetBytes($run.ToLowerInvariant())
    $lockHash = [System.Security.Cryptography.SHA256]::Create()
    try { $lockName = [BitConverter]::ToString($lockHash.ComputeHash($lockBytes)).Replace('-', '').ToLowerInvariant() }
    finally { $lockHash.Dispose() }
    $mutex = [System.Threading.Mutex]::new($false, ('Local\LifelineV3CostOuter-' + $lockName))
    try { $mutexHeld = $mutex.WaitOne(0) }
    catch [System.Threading.AbandonedMutexException] { $mutexHeld = $true }
    if (-not $mutexHeld) { throw 'Another outer owns this run; no process dispatched or stopped' }
    if ((Hash-File $protocolPath) -ne $ExpectedProtocolSha256) { throw 'Protocol does not match admitted identity' }
    $protocol = Get-Content -LiteralPath $protocolPath -Raw | ConvertFrom-Json -AsHashtable
    if ($protocol.schema -ne 'lifeline-v3-calibration-cost-protocol-v1') { throw 'Wrong cost protocol' }
    if ([bool]$protocol.config.recoveryFixture -ne [bool]$Fixture) { throw 'Outer fixture/real identity mismatch' }
    if (-not $Fixture -and ($protocol.config.maxWallSeconds -ne 60 -or $protocol.config.stopNewStepsAfterSeconds -ne 52)) { throw 'Real budget is fixed' }
    if ((Test-Path -LiteralPath (Join-Path $run 'absolute-budget.json')) -or (Test-Path -LiteralPath (Join-Path $run 'supervisor-state.json'))) { throw 'Outer requires fresh unlaunched run' }
    $expected = [ordered]@{}
    foreach ($field in @('files', 'implementations', 'runtimeSourceHashes')) {
        foreach ($entry in $protocol[$field].GetEnumerator()) { $expected[$entry.Key] = $entry.Value }
    }
    foreach ($entry in $protocol.frozen.GetEnumerator()) { $expected[(Join-Path (Join-Path $run 'frozen') $entry.Key)] = $entry.Value }
    Assert-Sources
    $info = [System.Diagnostics.ProcessStartInfo]::new()
    $info.FileName = (@(Get-Command node -CommandType Application)[0]).Source
    $info.WorkingDirectory = $repo; $info.UseShellExecute = $false; $info.CreateNoWindow = $true
    $info.RedirectStandardOutput = $true; $info.RedirectStandardError = $true
    $info.ArgumentList.Add((Join-Path $repo 'web/tools/experiments/v3-teacher-calibration-probe-launch-v1.mjs'))
    $info.ArgumentList.Add('--root'); $info.ArgumentList.Add($run)
    if ($clock.ElapsedMilliseconds -ge $stopMs) { throw 'No launch admitted after outer stop threshold' }
    $launcher = [System.Diagnostics.Process]::new(); $launcher.StartInfo = $info
    if (-not $launcher.Start()) { throw 'Cost launcher did not start' }
    $dispatched = $true
    $owned.Add($launcher.Id, @{ Process = $launcher; CreationTicks = $launcher.StartTime.ToUniversalTime().Ticks; Role = 'launcher' })
    $stdoutTask = $launcher.StandardOutput.ReadToEndAsync(); $stderrTask = $launcher.StandardError.ReadToEndAsync()
    while ($clock.ElapsedMilliseconds -lt $killMs) {
        Collect-Owned
        if ($discoveryErrors.Count -gt 0) { throw 'Process ownership discovery failed; known owned processes will be reaped' }
        if ($clock.ElapsedMilliseconds -ge $stopMs) { Send-Stop }
        $state = Read-State
        if ($state -and $state.status -in @('COMPLETE', 'STOPPED', 'BUDGET_EXHAUSTED', 'FATAL', 'RETRY_EXHAUSTED')) {
            if ($launcher.HasExited -and @(Live-Owned).Count -eq 0) { break }
        }
        if ($launcher.HasExited -and $launcher.ExitCode -ne 0) { throw 'Launcher failed; prefix retained' }
        Start-Sleep -Milliseconds 100
    }
    if (@(Live-Owned).Count -gt 0) {
        Send-Stop; $forced = $true; Reap-Owned
    }
    while (@(Live-Owned).Count -gt 0 -and $clock.ElapsedMilliseconds -lt $limitMs - 750) { Start-Sleep -Milliseconds 25 }
    Assert-Sources; $report.sourcesUnchanged = $true
    $state = Read-State
    $report.supervisorStatus = if ($state) { $state.status } else { $null }
    if ($state -and $state.status -in @('FATAL', 'RETRY_EXHAUSTED')) { throw "Supervisor $($state.status)" }
    $cpPath = Join-Path $run 'checkpoint.json'
    $report.savedProgress = if (Test-Path -LiteralPath $cpPath) { (Get-Content -LiteralPath $cpPath -Raw | ConvertFrom-Json).sequence } else { 0 }
    if ($Fixture -and -not $forced -and (-not $state -or $state.status -ne 'COMPLETE')) { throw 'Synthetic normal outer lacks COMPLETE supervisor' }
    if ($Fixture -and $forced -and $report.savedProgress -le 0) { throw 'Synthetic forced outer lacks a durable prefix' }
    $report.status = if ($Fixture) {
        if ($forced) { 'STOPPED_SYNTHETIC_OUTER_WITH_PREFIX' } else { 'COMPLETE_SYNTHETIC_OUTER' }
    } elseif ($state.status -eq 'COMPLETE') { 'COMPLETE_V3_COST_OBSERVATION' } else { 'STOPPED_V3_COST_PROBE_WITH_PREFIX' }
} catch {
    $report.status = 'FAIL_V3_COST_OUTER'; $report.error = $_.Exception.Message
    if ($dispatched) {
        Send-Stop
        try { Reap-Owned } catch { $report.cleanupError = $_.Exception.Message }
    }
} finally {
    try {
        if ($dispatched -and @(Live-Owned).Count -gt 0) { Send-Stop; $forced = $true; Reap-Owned }
        while (@(Live-Owned).Count -gt 0 -and $clock.ElapsedMilliseconds -lt $limitMs - 500) { Start-Sleep -Milliseconds 25 }
        $report.residualPids = @((Live-Owned) | ForEach-Object { $_.Id })
    } catch { $report.residualCheckError = $_.Exception.Message; $report.residualPids = @(-1) }
    if ($launcher -and $launcher.HasExited) {
        [System.IO.File]::WriteAllText((Join-Path $run 'outer-launch.stdout.log'), $stdoutTask.GetAwaiter().GetResult(), [System.Text.UTF8Encoding]::new($false))
        [System.IO.File]::WriteAllText((Join-Path $run 'outer-launch.stderr.log'), $stderrTask.GetAwaiter().GetResult(), [System.Text.UTF8Encoding]::new($false))
        $report.launchExitCode = $launcher.ExitCode
    }
    if ($mutexHeld) { $mutex.ReleaseMutex() }
    if ($mutex) { $mutex.Dispose() }
}
$report.stopSent = $stopSent; $report.forcedReap = $forced
$report.dispatched = $dispatched
$report.ownedProcesses = @($owned.GetEnumerator() | ForEach-Object { @{ pid = $_.Key; creationUtcTicks = $_.Value.CreationTicks; role = $_.Value.Role } })
$report.residualCount = $report.residualPids.Count
$report.discoveryErrors = @($discoveryErrors.ToArray()); $report.cleanupErrors = @($cleanupErrors.ToArray())
$report.elapsedBeforeReportWriteMs = $clock.Elapsed.TotalMilliseconds
if ($report.residualCount -gt 0) { $report.status = 'FAIL_V3_COST_OUTER_RESIDUALS' }
if ($discoveryErrors.Count -gt 0 -or $cleanupErrors.Count -gt 0) { $report.status = 'FAIL_V3_COST_OUTER_OWNERSHIP_OR_CLEANUP' }
if ($clock.ElapsedMilliseconds -ge $limitMs) { $report.status = 'FAIL_V3_COST_OUTER_TOTAL_BOUNDARY' }
$report.finishedUtc = [DateTime]::UtcNow.ToString('o')
$text = (($report | ConvertTo-Json -Depth 20) -replace "`r`n", "`n") + "`n"
$stream = [System.IO.File]::Open($outPath, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write)
try {
    $bytes = [System.Text.UTF8Encoding]::new($false).GetBytes($text)
    $stream.Write($bytes, 0, $bytes.Length); $stream.Flush($true)
} finally { $stream.Dispose() }
Write-Output (@{ status = $report.status; fixture = $report.fixture; elapsedBeforeReportWriteMs = $report.elapsedBeforeReportWriteMs;
    residualCount = $report.residualCount; savedProgress = $report.savedProgress } | ConvertTo-Json -Compress)
if ($report.status -like 'FAIL*') { exit 1 }
