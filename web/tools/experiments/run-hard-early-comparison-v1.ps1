param(
    [Parameter(Mandatory=$true)]
    [ValidatePattern('^[0-9a-f]{64}$')]
    [string]$ManifestSha256
)
$ErrorActionPreference = 'Stop'
$clock = [Diagnostics.Stopwatch]::StartNew()
$startedUtc = [DateTime]::UtcNow.ToString('o')
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../..'))
$runId = 'hard-early-comparison-v1-r1'
$relativeOutput = 'local_artifacts/multiplayer-20261024/hard-early-comparison-v1-r1'
$runDir = Join-Path $root $relativeOutput
$manifestPath = Join-Path $root 'docs/verification/multiplayer-20261022/hard-early-comparison-v1-suite-manifest.json'
$scriptPath = Join-Path $PSScriptRoot 'hard-early-comparison-v1-suite.mjs'
$nodePath = 'C:\Program Files\nodejs\node.exe'
$receiptPath = Join-Path $runDir 'outer.json'
$writeObservationPath = Join-Path $runDir 'outer-write-observation.json'
$mutex = [Threading.Mutex]::new($false, 'Local\LIFELINE-HardEarlyComparisonV1')
$owned = $false
function Write-NewJson($path, $value, $depth) {
    $json = (ConvertTo-Json -Depth $depth $value).Replace("`r`n", "`n") + "`n"
    $bytes = [Text.UTF8Encoding]::new($false).GetBytes($json)
    $file = [IO.File]::Open($path, 'CreateNew', 'Write', 'None')
    try { $file.Write($bytes, 0, $bytes.Length); $file.Flush($true) } finally { $file.Dispose() }
}
try {
    try { $owned = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $owned = $true }
    if (-not $owned) { throw 'Another invocation owns this finite suite mutex' }
    if (Test-Path -LiteralPath $runDir) { throw 'Existing or closed run; retries are prohibited' }
    if ((Get-FileHash -LiteralPath $manifestPath -Algorithm SHA256).Hash.ToLowerInvariant() -cne $ManifestSha256) { throw 'Manifest differs from the frozen invocation hash' }
    $manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
    if ((Get-FileHash -LiteralPath $manifestPath -Algorithm SHA256).Hash.ToLowerInvariant() -cne $ManifestSha256) { throw 'Manifest changed while parsing' }
    if ($manifest.schema -cne 'lifeline-hard-early-comparison-suite-v1' -or $manifest.runId -cne $runId -or $manifest.executionAdmitted -cne $true) { throw 'Manifest is not admitted for this one run' }
    if ($manifest.retryPolicy -cne 'NOT_RETRY' -or $manifest.outputRoot -cne $relativeOutput) { throw 'Wrong output or retry policy' }
    if ($manifest.runnerPath -cne 'web/tools/experiments/hard-early-comparison-v1-suite.mjs' -or $manifest.outerPath -cne 'web/tools/experiments/run-hard-early-comparison-v1.ps1') { throw 'Wrong executor paths' }
    if ([IO.Path]::GetFullPath((Get-Process -Id $PID).Path) -ine [IO.Path]::GetFullPath($manifest.powershellPath)) { throw 'Use the pinned PowerShell executable' }
    if ([IO.Path]::GetFullPath($nodePath) -ine [IO.Path]::GetFullPath($manifest.nodePath)) { throw 'Wrong Node executable path' }
    if ($manifest.budgets.requestMs -ne 650 -or $manifest.budgets.innerMs -ne 45000 -or $manifest.budgets.outerExecutionMs -ne 48000 -or $manifest.budgets.outerReapMs -ne 49500 -or $manifest.budgets.outerMaximumMs -ne 50000) { throw 'Fixed suite boundaries changed' }
    $sourceRows = @($manifest.sources)
    if (-not $sourceRows.Count) { throw 'Missing source identities' }
    # The manifest binds this script; the invocation binds the manifest, avoiding a hash cycle.
    $selfRows = @($sourceRows | Where-Object { $_.path -ceq $manifest.outerPath })
    if ($selfRows.Count -ne 1 -or (Get-FileHash -LiteralPath $PSCommandPath -Algorithm SHA256).Hash.ToLowerInvariant() -cne $selfRows[0].sha256) { throw 'Outer script is not bound by the manifest' }
    [void][IO.Directory]::CreateDirectory($runDir)
    Write-NewJson (Join-Path $runDir 'parent.claim') ([ordered]@{
        schema='lifeline-hard-early-parent-claim-v1'; runId=$runId; status='STARTED_NOT_RETRY'; manifestSha256=$ManifestSha256;
        parentPid=$PID; parentCreationFileTimeUtc=(Get-Process -Id $PID).StartTime.ToUniversalTime().ToFileTimeUtc().ToString();
        startedUtc=$startedUtc; outputRoot=$relativeOutput; retryPolicy='NOT_RETRY'
    }) 5
    $before = @(); $after = @(); $errorText = $null; $conflicts = @()
    $proc = [Diagnostics.Process]::new()
    $childId = $null; $creationFileTime = $null; $heldHandleAcquired = $false
    $timedOut = $false; $stopped = $false; $reaped = $false; $exitCode = $null
    $exitObservedMs = $null; $killRequestedMs = $null; $killError = $null; $cleanupError = $null
    $stdoutTask = $null; $stderrTask = $null
    function Read-SourceHashes {
        $rows = @()
        foreach ($ref in $sourceRows) {
            $path = if ([IO.Path]::IsPathRooted($ref.path)) { $ref.path } else { Join-Path $root $ref.path }
            $rows += [ordered]@{ path=$ref.path; sha256=(Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant(); bytes=(Get-Item -LiteralPath $path).Length }
        }
        $rows += [ordered]@{ path=$manifestPath; sha256=(Get-FileHash -LiteralPath $manifestPath -Algorithm SHA256).Hash.ToLowerInvariant(); bytes=(Get-Item -LiteralPath $manifestPath).Length }
        return $rows
    }
    function Request-ExactChildExit {
        if (-not $childId -or $reaped) { return }
        $script:killRequestedMs = $clock.Elapsed.TotalMilliseconds
        try { $proc.Kill() } catch { $script:killError = $_.Exception.ToString() }
        try {
            $script:reaped = $proc.WaitForExit([Math]::Max(0, [int][Math]::Floor(49500 - $clock.Elapsed.TotalMilliseconds)))
            if ($script:reaped) { $script:exitObservedMs = $clock.Elapsed.TotalMilliseconds; $script:exitCode = $proc.ExitCode }
        } catch { $script:cleanupError = $_.Exception.ToString() }
    }
    try {
        $before = Read-SourceHashes
        if ($before[-1].sha256 -cne $ManifestSha256) { throw 'Frozen manifest changed during preflight' }
        for ($i=0; $i -lt $sourceRows.Count; $i++) {
            if ($before[$i].sha256 -cne $sourceRows[$i].sha256 -or $before[$i].bytes -ne $sourceRows[$i].bytes) { throw "Source identity mismatch: $($sourceRows[$i].path)" }
        }
        $observed = @(Get-CimInstance Win32_Process -Filter "Name='node.exe' OR Name='python.exe' OR Name='pythonw.exe' OR Name='dotnet.exe'")
        $conflicts = @($observed | Where-Object {
            $_.CommandLine -and $_.CommandLine -match '(multiplayer|hard-early-comparison|opponent-edge-json|guardian-v4|heuristic-training|v3-teacher|screen-.*hard)' -and
            -not ($_.ProcessId -eq 41680 -and $_.CommandLine -ceq '"C:\Program Files\nodejs\node.exe" web/tools/multiplayer-browser-server.mjs' -and $_.CreationDate.ToUniversalTime().ToFileTimeUtc().ToString() -eq '134371510447558490')
        } | Select-Object ProcessId,CreationDate,CommandLine)
        if ($conflicts.Count) { throw 'Conflicting computation; this run is closed before dispatch' }
        if ((Test-Path -LiteralPath (Join-Path $runDir 'STOP')) -or (Test-Path -LiteralPath (Join-Path $runDir 'PAUSE'))) { $stopped=$true; throw 'STOP/PAUSE before dispatch; this short suite cannot resume' }
        if ($clock.Elapsed.TotalMilliseconds -ge 48000) { throw 'Parent execution cutoff before dispatch' }
        if ((Get-FileHash -LiteralPath $manifestPath -Algorithm SHA256).Hash.ToLowerInvariant() -cne $ManifestSha256) { throw 'Frozen manifest changed before dispatch' }
        $proc.StartInfo.FileName = $nodePath
        $proc.StartInfo.WorkingDirectory = $root
        $proc.StartInfo.UseShellExecute = $false
        $proc.StartInfo.CreateNoWindow = $true
        $proc.StartInfo.RedirectStandardOutput = $true
        $proc.StartInfo.RedirectStandardError = $true
        foreach ($arg in @($scriptPath,'--manifest',$manifestPath,'--output',$runDir,'--run-id',$runId)) { $proc.StartInfo.ArgumentList.Add($arg) }
        if (-not $proc.Start()) { throw 'Node start failed' }
        $childId = $proc.Id
        $heldHandle = $proc.Handle; $heldHandleAcquired = $true
        $creationFileTime = $proc.StartTime.ToUniversalTime().ToFileTimeUtc().ToString()
        Write-NewJson (Join-Path $runDir 'dispatch.json') ([ordered]@{ runId=$runId; pid=$childId; creationFileTimeUtc=$creationFileTime; heldProcessHandle=$true; dispatchedMs=$clock.Elapsed.TotalMilliseconds }) 4
        $stdoutTask = $proc.StandardOutput.ReadToEndAsync(); $stderrTask = $proc.StandardError.ReadToEndAsync()
        while (-not $reaped) {
            $remaining = [Math]::Max(0, [int][Math]::Floor(48000 - $clock.Elapsed.TotalMilliseconds))
            if ($remaining -le 0) { $timedOut=$true; break }
            if ((Test-Path -LiteralPath (Join-Path $runDir 'STOP')) -or (Test-Path -LiteralPath (Join-Path $runDir 'PAUSE'))) { $stopped=$true; break }
            $reaped = $proc.WaitForExit([Math]::Min(100,$remaining))
        }
        if ($reaped) { $exitObservedMs=$clock.Elapsed.TotalMilliseconds; $exitCode=$proc.ExitCode } else { Request-ExactChildExit }
        if (-not $reaped) { throw 'Exact retained child exit not proved within cleanup reserve' }
        if ($exitObservedMs -gt 49500) { throw 'Held exit observed after cleanup boundary' }
    } catch { $errorText=$_.Exception.ToString() }
    finally {
        if ($childId -and -not $reaped) { Request-ExactChildExit }
        if ($reaped -and $stdoutTask -and $stderrTask) {
            # Asynchronous pipe completion can lag the retained-process exit.
            # Drain within the original cleanup boundary, never an added timeout.
            try {
                $drainRemaining = [Math]::Max(0, [int][Math]::Floor(49500 - $clock.Elapsed.TotalMilliseconds))
                $drained = [Threading.Tasks.Task]::WaitAll([Threading.Tasks.Task[]]@($stdoutTask, $stderrTask), $drainRemaining)
                if (-not $drained) { $cleanupError='Output drain incomplete within original cleanup boundary' }
                else {
                    [IO.File]::WriteAllText((Join-Path $runDir 'stdout.txt'),$stdoutTask.GetAwaiter().GetResult())
                    [IO.File]::WriteAllText((Join-Path $runDir 'stderr.txt'),$stderrTask.GetAwaiter().GetResult())
                }
            } catch { $cleanupError=$_.Exception.ToString() }
        }
        $proc.Dispose()
    }
    try { $after=Read-SourceHashes } catch { $errorText += "`nPost-source verification: $($_.Exception.ToString())" }
    $unchanged = $before.Count -gt 0 -and (ConvertTo-Json -Depth 4 -Compress $before) -ceq (ConvertTo-Json -Depth 4 -Compress $after)
    $summaryPath = Join-Path $runDir 'summary.json'
    $summaryHash = if (Test-Path -LiteralPath $summaryPath) { (Get-FileHash -LiteralPath $summaryPath -Algorithm SHA256).Hash.ToLowerInvariant() } else { $null }
    $report=[ordered]@{
        schema='lifeline-hard-early-comparison-suite-outer-v1'; runId=$runId; startedUtc=$startedUtc; manifestSha256=$ManifestSha256;
        executionCutoffMs=48000; cleanupBoundaryMs=49500; maximumMs=50000; pid=$childId; creationFileTimeUtc=$creationFileTime;
        heldProcessHandle=$heldHandleAcquired; timedOut=$timedOut; stopOrPauseObserved=$stopped; killRequestedMs=$killRequestedMs;
        killError=$killError; cleanupError=$cleanupError; reaped=$reaped; exitObservedMs=$exitObservedMs; exitCode=$exitCode;
        sourcesBefore=$before; sourcesAfter=$after; sourcesUnchanged=$unchanged; conflicts=$conflicts; preparedMs=$clock.Elapsed.TotalMilliseconds;
        error=$errorText; longJobAdmission=$false; summaryPath=$summaryPath; summarySha256=$summaryHash
    }
    Write-NewJson $receiptPath $report 10
    $receiptWriteObservedMs=$clock.Elapsed.TotalMilliseconds
    Write-NewJson $writeObservationPath ([ordered]@{
        schema='lifeline-hard-early-comparison-outer-write-observation-v1'; runId=$runId; receiptPath=$receiptPath;
        receiptSha256=(Get-FileHash -LiteralPath $receiptPath -Algorithm SHA256).Hash.ToLowerInvariant();
        receiptWriteObservedMs=$receiptWriteObservedMs; maximumMs=50000; observer='same-parent-stopwatch-after-closed-write'; independentLogger=$false
    }) 4
    $closedMs=$clock.Elapsed.TotalMilliseconds
    [pscustomobject]@{runId=$runId;exitCode=$exitCode;reaped=$reaped;timedOut=$timedOut;stopped=$stopped;sourcesUnchanged=$unchanged;receiptWriteObservedMs=$receiptWriteObservedMs;closedMs=$closedMs;receipt=$receiptPath;writeObservation=$writeObservationPath}|ConvertTo-Json -Compress
    if ($errorText -or $killError -or $cleanupError -or $stopped -or $timedOut -or -not $reaped -or $exitObservedMs -gt 49500 -or $exitCode -ne 0 -or -not $summaryHash -or -not $unchanged -or $receiptWriteObservedMs -ge 50000 -or $clock.Elapsed.TotalMilliseconds -ge 50000) { exit 1 }
} finally {
    if ($owned) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
