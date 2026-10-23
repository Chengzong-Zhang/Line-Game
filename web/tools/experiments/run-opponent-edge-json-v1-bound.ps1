$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../..'))
$runId = 'opponent-edge-json-v1-r1'
$runDir = Join-Path $root "local_artifacts/multiplayer-20261023/$runId"
$summary = Join-Path $root "docs/verification/multiplayer-20261022/$runId.json"
$receipt = Join-Path $root "docs/verification/multiplayer-20261022/$runId-outer.json"
$script = Join-Path $root 'web/tools/experiments/screen-opponent-edge-json-v1.mjs'
$node = 'C:\Program Files\nodejs\node.exe'
foreach ($path in @($runDir, $summary, $receipt)) {
    if (Test-Path -LiteralPath $path) { throw "Closed or existing run: $path" }
}
if ((Get-FileHash -LiteralPath $script -Algorithm SHA256).Hash.ToLowerInvariant() -ne '30fe6166073e95b6ee14debae5c9ae7fe11d399182419fac797f16e9f53b0045') { throw 'Reviewed script changed' }
if ((Get-FileHash -LiteralPath (Join-Path $PSScriptRoot 'opponent-edge-json-v1-patch.mjs') -Algorithm SHA256).Hash.ToLowerInvariant() -ne '6255458e9405d75497fae0e02057c92eb9514805f16a45d8f834d2de4aa93e2d') { throw 'Reviewed patch changed' }
# A unique directory/marker prevents this fixed run from being started twice.
[void](New-Item -ItemType Directory -Path $runDir)
$marker = [IO.File]::Open((Join-Path $runDir 'STARTED'), 'CreateNew', 'Write', 'None')
$marker.Dispose()
$clock = [Diagnostics.Stopwatch]::StartNew()
$startedUtc = [DateTime]::UtcNow.ToString('o')
$sources = @($script, $PSCommandPath, (Join-Path $root 'docs/verification/multiplayer-20261022/opponent-edge-json-v1-protocol.md'), $node)
$sources += @('GameEngine.js','AIEngine.js','AIStateProtocol.js','MultiplayerSearch.js','MultiplayerNativeGeometry.js','MultiplayerHardRollout.js','OnlineApp.js') | ForEach-Object { Join-Path $root "web/web前端/$_" }
function Hash-Sources { $rows = @(); foreach ($path in $sources) { $rows += [ordered]@{ path=$path; sha256=(Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant() } }; return $rows }
$sources += Join-Path $root 'web/tools/experiments/opponent-edge-json-v1-patch.mjs'
$before = Hash-Sources
$proc = [Diagnostics.Process]::new()
$proc.StartInfo.FileName = $node
$proc.StartInfo.WorkingDirectory = $root
$proc.StartInfo.UseShellExecute = $false
$proc.StartInfo.CreateNoWindow = $true
$proc.StartInfo.RedirectStandardOutput = $true
$proc.StartInfo.RedirectStandardError = $true
foreach ($arg in @($script, $summary, (Join-Path $runDir 'cases.ndjson'))) { $proc.StartInfo.ArgumentList.Add($arg) }
$timedOut = $false; $reaped = $false; $exitCode = $null; $errorText = $null
$childId = $null; $creationFileTime = $null; $exitObservedMs = $null; $killRequestedMs = $null
try {
    if ($clock.Elapsed.TotalMilliseconds -ge 23000) { throw 'Execution cutoff reached before dispatch' }
    if (-not $proc.Start()) { throw 'Process start failed' }
    $heldHandle = $proc.Handle
    $childId = $proc.Id
    $creationFileTime = $proc.StartTime.ToUniversalTime().ToFileTimeUtc().ToString()
    $stdout = $proc.StandardOutput.ReadToEndAsync(); $stderr = $proc.StandardError.ReadToEndAsync()
    $remaining = [Math]::Max(0, [int][Math]::Floor(23000 - $clock.Elapsed.TotalMilliseconds))
    $reaped = $proc.WaitForExit($remaining)
    if (-not $reaped) {
        $timedOut = $true; $killRequestedMs = $clock.Elapsed.TotalMilliseconds
        $proc.Kill()
        $reaped = $proc.WaitForExit([Math]::Max(0, [int][Math]::Floor(24500 - $clock.Elapsed.TotalMilliseconds)))
    }
    if (-not $reaped) { throw 'Retained child did not exit within cleanup reserve' }
    $exitObservedMs = $clock.Elapsed.TotalMilliseconds; $exitCode = $proc.ExitCode
    [IO.File]::WriteAllText((Join-Path $runDir 'stdout.txt'), $stdout.GetAwaiter().GetResult())
    [IO.File]::WriteAllText((Join-Path $runDir 'stderr.txt'), $stderr.GetAwaiter().GetResult())
} catch { $errorText = $_.Exception.ToString() }
finally {
    if ($childId -and -not $reaped) {
        try { $proc.Kill(); $reaped = $proc.WaitForExit([Math]::Max(0, [int][Math]::Floor(24500 - $clock.Elapsed.TotalMilliseconds))); if ($reaped) { $exitObservedMs=$clock.Elapsed.TotalMilliseconds; $exitCode=$proc.ExitCode } }
        catch { $errorText += "`nCleanup: $($_.Exception.Message)" }
    }
    $proc.Dispose()
}
$after = Hash-Sources
$unchanged = (ConvertTo-Json -Depth 4 -Compress $before) -ceq (ConvertTo-Json -Depth 4 -Compress $after)
$closedMs = $clock.Elapsed.TotalMilliseconds
$report = [ordered]@{ schema='lifeline-finite-opponent-edge-screen-outer-v1'; runId=$runId; startedUtc=$startedUtc; executionCutoffMs=23000; maximumMs=25000; pid=$childId; creationFileTimeUtc=$creationFileTime; heldProcessHandle=$true; timedOut=$timedOut; killRequestedMs=$killRequestedMs; reaped=$reaped; exitObservedMs=$exitObservedMs; exitCode=$exitCode; sourcesBefore=$before; sourcesAfter=$after; sourcesUnchanged=$unchanged; closedMs=$closedMs; error=$errorText; longJobAdmission=$false; summaryPath=$summary; rawPath=(Join-Path $runDir 'cases.ndjson') }
[IO.File]::WriteAllText($receipt, (ConvertTo-Json -Depth 8 $report) + "`n")
[pscustomobject]@{ runId=$runId; exitCode=$exitCode; reaped=$reaped; timedOut=$timedOut; sourcesUnchanged=$unchanged; closedMs=$closedMs; receipt=$receipt } | ConvertTo-Json -Compress
if ($errorText -or $timedOut -or -not $reaped -or $exitCode -ne 0 -or -not $unchanged -or $closedMs -ge 25000) { exit 1 }
