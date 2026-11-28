$ErrorActionPreference = 'Stop'
$clock = [Diagnostics.Stopwatch]::StartNew()
$startedUtc = [DateTime]::UtcNow.ToString('o')
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../..'))
$runId = 'opponent-edge-json-hard-v1-r1'
$runDir = Join-Path $root "local_artifacts/multiplayer-20261023/$runId"
$summary = Join-Path $root "docs/verification/multiplayer-20261022/$runId.json"
$receipt = Join-Path $root "docs/verification/multiplayer-20261022/$runId-outer.json"
$writeObservation = Join-Path $root "docs/verification/multiplayer-20261022/$runId-outer-write-observation.json"
$manifestPath = Join-Path $root 'docs/verification/multiplayer-20261022/opponent-edge-json-hard-v1-manifest.json'
$script = Join-Path $PSScriptRoot 'screen-opponent-edge-json-hard-v1.mjs'
$node = 'C:\Program Files\nodejs\node.exe'
$manifestExpected = '3663e1dc9a6d347b66010a15a1f7b6e353f6c03c93c4f0ab7ab1648e80a2e5d7'
$mutex = [Threading.Mutex]::new($false, 'Local\LIFELINE-OpponentEdgeJSONHardV1')
$owned = $false
try {
    try { $owned = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $owned = $true }
    if (-not $owned) { throw 'Another finite Hard screen owns the mutex' }
    foreach ($path in @($runDir, $summary, $receipt, $writeObservation)) {
        if (Test-Path -LiteralPath $path) { throw "Closed or existing run; no retry: $path" }
    }
    if ((Get-FileHash -LiteralPath $manifestPath -Algorithm SHA256).Hash.ToLowerInvariant() -cne $manifestExpected) { throw 'Reviewed manifest changed or preparation incomplete' }
    $manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
    if ($manifest.runId -cne $runId -or $manifest.schema -cne 'lifeline-opponent-edge-json-hard-screen-v1') { throw 'Wrong finite run identity' }
    if ([IO.Path]::GetFullPath((Get-Process -Id $PID).Path) -ine [IO.Path]::GetFullPath($manifest.powershellPath)) { throw 'Use the pinned PowerShell executable from the manifest' }
    if ([IO.Path]::GetFullPath($node) -ine [IO.Path]::GetFullPath($manifest.nodePath)) { throw 'Node executable path differs from manifest' }
    if ($manifest.budgets.innerMs -ne 45000 -or $manifest.budgets.outerExecutionMs -ne 48000 -or $manifest.budgets.outerReapMs -ne 49500 -or $manifest.budgets.outerMaximumMs -ne 50000) { throw 'Fixed suite boundaries changed' }
    # The fixed directory and CreateNew marker are never removed, including on failure.
    [void][IO.Directory]::CreateDirectory($runDir)
    $marker = [IO.File]::Open((Join-Path $runDir 'STARTED'), 'CreateNew', 'Write', 'None')
    $marker.Dispose()
    $sourceRows = @($manifest.sources)
    $before = @(); $after = @(); $errorText = $null
    $proc = [Diagnostics.Process]::new()
    $childId = $null; $creationFileTime = $null; $heldHandleAcquired = $false
    $timedOut = $false; $stopped = $false; $reaped = $false; $exitCode = $null
    $exitObservedMs = $null; $killRequestedMs = $null; $killError = $null; $cleanupError = $null
    $stdoutTask = $null; $stderrTask = $null; $conflicts = @()
    function Read-SourceHashes {
        $rows = @()
        foreach ($ref in $sourceRows) {
            $path = if ([IO.Path]::IsPathRooted($ref.path)) { $ref.path } else { Join-Path $root $ref.path }
            $rows += [ordered]@{ path=$ref.path; sha256=(Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant(); bytes=(Get-Item -LiteralPath $path).Length }
        }
        foreach ($path in @($manifestPath, $PSCommandPath)) {
            $rows += [ordered]@{ path=$path; sha256=(Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant(); bytes=(Get-Item -LiteralPath $path).Length }
        }
        return $rows
    }
    function Write-NewJson($path, $value, $depth) {
        $json = (ConvertTo-Json -Depth $depth $value).Replace("`r`n","`n") + "`n"
        $bytes = [Text.UTF8Encoding]::new($false).GetBytes($json)
        $file = [IO.File]::Open($path, 'CreateNew', 'Write', 'None')
        try { $file.Write($bytes,0,$bytes.Length); $file.Flush($true) } finally { $file.Dispose() }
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
        for ($i=0; $i -lt $sourceRows.Count; $i++) {
            if ($before[$i].sha256 -cne $sourceRows[$i].sha256 -or $before[$i].bytes -ne $sourceRows[$i].bytes) { throw "Source identity mismatch: $($sourceRows[$i].path)" }
        }
        # Read-only process discovery precedes child dispatch. Never terminate by name/PID discovery.
        $observed = @(Get-CimInstance Win32_Process -Filter "Name='node.exe' OR Name='python.exe' OR Name='pythonw.exe' OR Name='dotnet.exe'")
        $conflicts = @($observed | Where-Object {
            $_.CommandLine -and
            $_.CommandLine -match '(multiplayer|opponent-edge-json|guardian-v4|heuristic-training|v3-teacher|screen-.*hard)' -and
            -not ($_.ProcessId -eq 41680 -and $_.CommandLine -ceq '"C:\Program Files\nodejs\node.exe" web/tools/multiplayer-browser-server.mjs' -and $_.CreationDate.ToUniversalTime().ToFileTimeUtc().ToString() -eq '134371510447558490')
        } | Select-Object ProcessId,CreationDate,CommandLine)
        if ($conflicts.Count) { throw 'Conflicting computation found; run closed before dispatch' }
        if (Test-Path -LiteralPath (Join-Path $runDir 'STOP')) { $stopped=$true; throw 'STOP before dispatch' }
        if (Test-Path -LiteralPath (Join-Path $runDir 'PAUSE')) { $stopped=$true; throw 'PAUSE before dispatch; short screen is nonresumable' }
        if ($clock.Elapsed.TotalMilliseconds -ge 48000) { throw 'Execution cutoff reached before dispatch' }
        $proc.StartInfo.FileName = $node
        $proc.StartInfo.WorkingDirectory = $root
        $proc.StartInfo.UseShellExecute = $false
        $proc.StartInfo.CreateNoWindow = $true
        $proc.StartInfo.RedirectStandardOutput = $true
        $proc.StartInfo.RedirectStandardError = $true
        foreach ($arg in @($script,$manifestPath,$summary,(Join-Path $runDir 'requests.ndjson'))) { $proc.StartInfo.ArgumentList.Add($arg) }
        if (-not $proc.Start()) { throw 'Node process start failed' }
        $childId = $proc.Id
        $heldHandle = $proc.Handle; $heldHandleAcquired = $true
        $creationFileTime = $proc.StartTime.ToUniversalTime().ToFileTimeUtc().ToString()
        $stdoutTask = $proc.StandardOutput.ReadToEndAsync(); $stderrTask = $proc.StandardError.ReadToEndAsync()
        while (-not $reaped) {
            $remaining = [Math]::Max(0, [int][Math]::Floor(48000 - $clock.Elapsed.TotalMilliseconds))
            if ($remaining -le 0) { $timedOut=$true; break }
            if ((Test-Path -LiteralPath (Join-Path $runDir 'STOP')) -or (Test-Path -LiteralPath (Join-Path $runDir 'PAUSE'))) { $stopped=$true; break }
            $reaped = $proc.WaitForExit([Math]::Min(100,$remaining))
        }
        if ($reaped) { $exitObservedMs=$clock.Elapsed.TotalMilliseconds; $exitCode=$proc.ExitCode }
        else { Request-ExactChildExit }
        if (-not $reaped) { throw 'Exact retained child exit not proved within cleanup reserve' }
        if ($exitObservedMs -gt 49500) { throw 'Held exit observed beyond fixed cleanup boundary' }
    } catch { $errorText=$_.Exception.ToString() }
    finally {
        if ($childId -and -not $reaped) { Request-ExactChildExit }
        if ($reaped -and $stdoutTask -and $stderrTask) {
            [IO.File]::WriteAllText((Join-Path $runDir 'stdout.txt'),$stdoutTask.GetAwaiter().GetResult())
            [IO.File]::WriteAllText((Join-Path $runDir 'stderr.txt'),$stderrTask.GetAwaiter().GetResult())
        }
        $proc.Dispose()
    }
    try { $after=Read-SourceHashes } catch { $errorText += "`nPost-source verification: $($_.Exception.ToString())" }
    $unchanged = $before.Count -gt 0 -and (ConvertTo-Json -Depth 4 -Compress $before) -ceq (ConvertTo-Json -Depth 4 -Compress $after)
    $preparedMs=$clock.Elapsed.TotalMilliseconds
    $report=[ordered]@{ schema='lifeline-finite-hard-edge-screen-outer-v1'; runId=$runId; startedUtc=$startedUtc; manifestSha256=$manifestExpected;
        executionCutoffMs=48000; cleanupBoundaryMs=49500; maximumMs=50000; pid=$childId; creationFileTimeUtc=$creationFileTime;
        heldProcessHandle=$heldHandleAcquired; timedOut=$timedOut; stopOrPauseObserved=$stopped; killRequestedMs=$killRequestedMs; killError=$killError; cleanupError=$cleanupError;
        reaped=$reaped; exitObservedMs=$exitObservedMs; exitCode=$exitCode; sourcesBefore=$before; sourcesAfter=$after; sourcesUnchanged=$unchanged;
        conflicts=$conflicts; preparedMs=$preparedMs; error=$errorText; longJobAdmission=$false; summaryPath=$summary; rawPath=(Join-Path $runDir 'requests.ndjson') }
    Write-NewJson $receipt $report 10
    # Observe the immutable receipt only after CreateNew/write/flush/close completed.
    $receiptWriteObservedMs=$clock.Elapsed.TotalMilliseconds
    $writeProof=[ordered]@{schema='lifeline-finite-hard-edge-outer-write-observation-v1';runId=$runId;receiptPath=$receipt;
        receiptSha256=(Get-FileHash -LiteralPath $receipt -Algorithm SHA256).Hash.ToLowerInvariant();
        receiptWriteObservedMs=$receiptWriteObservedMs;maximumMs=50000;observer='same-parent-stopwatch-after-closed-write';independentLogger=$false}
    Write-NewJson $writeObservation $writeProof 4
    $closedMs=$clock.Elapsed.TotalMilliseconds
    [pscustomobject]@{runId=$runId;exitCode=$exitCode;reaped=$reaped;timedOut=$timedOut;stopped=$stopped;sourcesUnchanged=$unchanged;receiptWriteObservedMs=$receiptWriteObservedMs;closedMs=$closedMs;receipt=$receipt;writeObservation=$writeObservation}|ConvertTo-Json -Compress
    if ($errorText -or $killError -or $cleanupError -or $stopped -or $timedOut -or -not $reaped -or $exitObservedMs -gt 49500 -or $exitCode -ne 0 -or -not $unchanged -or $receiptWriteObservedMs -ge 50000 -or $clock.Elapsed.TotalMilliseconds -ge 50000) { exit 1 }
} finally {
    if ($owned) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
