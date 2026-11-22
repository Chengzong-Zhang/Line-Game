# Parent-opponent supplement display hold; no model or task recovery. Original 00:30 deadline.
[CmdletBinding()]
param([string]$WindowPath, [string]$ExpectedWindowSha256, [switch]$SelfTest)

# Temporary per-process request for this one already-authorized compute window.
$ErrorActionPreference = 'Stop'
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
function Get-PinnedFileSha256([string]$Path) {
    $stream = [IO.File]::OpenRead($Path)
    $algorithm = [Security.Cryptography.SHA256]::Create()
    try { return ([BitConverter]::ToString($algorithm.ComputeHash($stream))).Replace('-','').ToLowerInvariant() }
    finally { $algorithm.Dispose(); $stream.Dispose() }
}
function Get-GuardDecision([long]$Now, [long]$Deadline, [bool]$Stopped) {
    if ($Stopped) { return 'STOP_REQUESTED' }
    if ($Now -ge $deadline) { return 'DEADLINE_REACHED' }
    return 'HOLD'
}
if ($SelfTest) {
    $deadline = [long]1800000000000
    if ((Get-GuardDecision ($deadline-1) $deadline $false) -ne 'HOLD' -or
        (Get-GuardDecision $deadline $deadline $false) -ne 'DEADLINE_REACHED' -or
        (Get-GuardDecision ($deadline-1) $deadline $true) -ne 'STOP_REQUESTED') { throw 'Condition self-test failed.' }
    [pscustomobject]@{status='SELF_TEST_PASS';cases=3;deadline_epoch_ms=$deadline} | ConvertTo-Json -Compress
    exit 0
}
if (-not [IO.Path]::IsPathRooted($WindowPath) -or $ExpectedWindowSha256 -cnotmatch '^[a-f0-9]{64}$') { throw 'Expected absolute window and lowercase SHA-256.' }
$windowFile = [IO.Path]::GetFullPath($WindowPath)
$root = Split-Path -Parent $windowFile
$scratch = [IO.Path]::GetFullPath((Join-Path $repo 'working/tmp/high-level-ai-20261117'))
if (-not $root.StartsWith($scratch.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase) -or
    [IO.Path]::GetFileName($windowFile) -ine 'compute-window.json') { throw 'Invalid window location.' }
foreach ($item in @($root,$windowFile)) {
    if (((Get-Item -LiteralPath $item -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'Reparse points are not accepted in the window path.' }
}
if ((Get-PinnedFileSha256 $windowFile) -ne $ExpectedWindowSha256) { throw 'Window SHA-256 mismatch.' }
$window = Get-Content -LiteralPath $windowFile -Raw -Encoding UTF8 | ConvertFrom-Json
$start = [long]$window.start_epoch_ms; $deadline = [long]$window.deadline_epoch_ms; $wall = [long]$window.max_wall_ms
$now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
if ($window.schema -ne 'lifeline-authorized-compute-window-v1' -or $window.scope -cne 'native-pv-generalization-v3' -or
    $start -gt $now -or $wall -le 0 -or $wall -gt 36000000 -or $deadline -ne ($start+$wall)) { throw 'Invalid authorized window.' }
$stopPath = Join-Path $root 'ALLOW-SLEEP'
$parentRoot = Join-Path $root 'parent-d0-supplement-20261122'
$statusPath = Join-Path $parentRoot 'display-guard-status.json'
$loopRoot = Join-Path $root 'generalization-loop-v4-recovery'
$originalFinal = Join-Path $root 'final-transfer-v3-20261122'
$parentA = Join-Path $parentRoot 'batch-a'
$parentB = Join-Path $parentRoot 'batch-b'
$planPath = Join-Path $parentRoot 'plan.json'
if ((Get-PinnedFileSha256 $planPath) -cne '7d9d576134f81468f4f2fe5baf18ab8d45a767562541b14c8105b47d3d5046c2') { throw 'Frozen parent plan changed.' }
if ($start -ne 1795329000000 -or $deadline -ne 1795365000000) { throw 'Unexpected original window.' }
function Get-LoopStopReason {
    foreach ($directory in @($root,$loopRoot,$originalFinal,$parentRoot,$parentA,$parentB)) {
        foreach ($name in @('STOP','PAUSE')) {
            if (Test-Path -LiteralPath (Join-Path $directory $name)) { return "EXPLICIT_$name" }
        }
    }
    $allComplete = $true
    foreach ($directory in @($parentA,$parentB)) {
        $supFile=Join-Path $directory 'supervisor-state.json';$progressFile=Join-Path $directory 'progress.json'
        if (-not (Test-Path -LiteralPath $supFile) -or -not (Test-Path -LiteralPath $progressFile)) { $allComplete=$false;continue }
        try { $sup=Get-Content -Raw -LiteralPath $supFile -Encoding UTF8|ConvertFrom-Json;$progress=Get-Content -Raw -LiteralPath $progressFile -Encoding UTF8|ConvertFrom-Json }
        catch { return 'UNREADABLE_PARENT_STATE' }
        if ($sup.schema -cne 'lifeline-supervisor-state-v1' -or ($sup.worker_identity -and $sup.worker_identity -cne $progress.identity)) { return 'PARENT_IDENTITY_MISMATCH' }
        if ($sup.status -in @('FATAL','RETRY_EXHAUSTED','BUDGET_EXHAUSTED','STOPPED','PAUSED')) { return ('PARENT_'+$sup.status) }
        if ($sup.status -ne 'COMPLETE' -or $progress.status -ne 'COMPLETE' -or $null -ne $sup.worker_pid) { $allComplete=$false }
    }
    if ($allComplete) { return 'ALL_PARENT_COMPLETE' }
    return $null
}
if ((Get-GuardDecision $now $deadline (Test-Path -LiteralPath $stopPath)) -ne 'HOLD') {
    throw 'The window is over or the user requested sleep.'
}

$code = @'
using System;
using System.Runtime.InteropServices;
public static class LifelineTemporaryPowerRequest {
    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
    public struct REASON_CONTEXT {
        public uint Version;
        public uint Flags;
        [MarshalAs(UnmanagedType.LPWStr)] public string Reason;
    }
    [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)]
    public static extern IntPtr PowerCreateRequest(ref REASON_CONTEXT context);
    [DllImport("kernel32.dll", SetLastError=true)]
    [return: MarshalAs(UnmanagedType.Bool)] public static extern bool PowerSetRequest(IntPtr handle, int requestType);
    [DllImport("kernel32.dll", SetLastError=true)]
    [return: MarshalAs(UnmanagedType.Bool)] public static extern bool PowerClearRequest(IntPtr handle, int requestType);
    [DllImport("kernel32.dll", SetLastError=true)]
    [return: MarshalAs(UnmanagedType.Bool)] public static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll", SetLastError=true)]
    public static extern uint SetThreadExecutionState(uint flags);
}
'@
Add-Type -TypeDefinition $code -Language CSharp
$mutex = New-Object Threading.Mutex($false, ('Local\LIFELINE-PARENT-SUPPLEMENT-DISPLAY-' + $ExpectedWindowSha256.Substring(0,16)))
$ownsMutex = $false
$handle = [IntPtr]::Zero
$systemSet = $false
$displaySet = $false
$executionSet = $false
$fallbackSet = $false
$reason = 'LIFELINE parent-opponent supplement display and system request until original 00:30 deadline'
$state = [ordered]@{schema='lifeline-temporary-awake-guard-v1';pid=$PID;status='INITIALIZING';
    started_at=[DateTimeOffset]::Now.ToString('o');deadline_epoch_ms=$deadline;stop_path=$stopPath;
    system_required=$false;execution_required=$false;thread_system_display=$false;
    display_required=$false;reason=$reason}
function Write-GuardStatus {
    $temp = "$statusPath.$PID.tmp"
    [IO.File]::WriteAllText($temp, (($state | ConvertTo-Json -Depth 5) + "`n"), (New-Object Text.UTF8Encoding($false)))
    Move-Item -LiteralPath $temp -Destination $statusPath -Force
}
try {
    try { $ownsMutex = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $ownsMutex = $true }
    if (-not $ownsMutex) { throw 'A guard for this window is already running.' }
    $context = New-Object LifelineTemporaryPowerRequest+REASON_CONTEXT
    $context.Version = 0; $context.Flags = 1; $context.Reason = $reason
    $handle = [LifelineTemporaryPowerRequest]::PowerCreateRequest([ref]$context)
    if ($handle -ne [IntPtr]::Zero -and $handle -ne [IntPtr]::new(-1)) {
        # POWER_REQUEST_TYPE: display=0, system=1, away=2, execution=3.
        $displaySet = [LifelineTemporaryPowerRequest]::PowerSetRequest($handle, 0)
        if (-not $displaySet) { $state.display_error = [Runtime.InteropServices.Marshal]::GetLastWin32Error() }
        $systemSet = [LifelineTemporaryPowerRequest]::PowerSetRequest($handle, 1)
        if (-not $systemSet) { $state.system_error = [Runtime.InteropServices.Marshal]::GetLastWin32Error() }
        $executionSet = [LifelineTemporaryPowerRequest]::PowerSetRequest($handle, 3)
        if (-not $executionSet) { $state.execution_error = [Runtime.InteropServices.Marshal]::GetLastWin32Error() }
    } else { $state.create_error = [Runtime.InteropServices.Marshal]::GetLastWin32Error() }
    # ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED, always requested.
    $fallbackSet = [LifelineTemporaryPowerRequest]::SetThreadExecutionState([uint32]2147483651) -ne 0
    if (-not $fallbackSet) { $state.fallback_error = [Runtime.InteropServices.Marshal]::GetLastWin32Error() }
    if ((-not $systemSet -or -not $displaySet) -and -not $fallbackSet) { throw 'Unable to establish both display and system requests.' }
    $state.system_required = $systemSet; $state.execution_required = $executionSet
    $state.display_required = $displaySet; $state.thread_system_display = $fallbackSet
    $stopReason = Get-LoopStopReason
    if ($stopReason) { $state.status=$stopReason; return }
    $state.status = 'ACTIVE'; Write-GuardStatus
    while ($true) {
        $decision = Get-GuardDecision ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()) $deadline (Test-Path -LiteralPath $stopPath)
        if ($decision -ne 'HOLD') { $state.status = $decision; break }
        $stopReason=Get-LoopStopReason
        if ($stopReason) { $state.status=$stopReason; break }
        Start-Sleep -Seconds 1
    }
} catch {
    $state.status = 'ERROR'; $state.error = $_.Exception.Message
    throw
} finally {
    if ($displaySet) { $state.display_clear_succeeded = [LifelineTemporaryPowerRequest]::PowerClearRequest($handle, 0) }
    if ($executionSet) { $state.execution_clear_succeeded = [LifelineTemporaryPowerRequest]::PowerClearRequest($handle, 3) }
    if ($systemSet) { $state.system_clear_succeeded = [LifelineTemporaryPowerRequest]::PowerClearRequest($handle, 1) }
    if ($fallbackSet) { $state.thread_clear_succeeded = [LifelineTemporaryPowerRequest]::SetThreadExecutionState([uint32]2147483648) -ne 0 }
    if ($handle -ne [IntPtr]::Zero -and $handle -ne [IntPtr]::new(-1)) { [void][LifelineTemporaryPowerRequest]::CloseHandle($handle) }
    $state.ended_at = [DateTimeOffset]::Now.ToString('o')
    try { if ($ownsMutex) { Write-GuardStatus; $mutex.ReleaseMutex() } } finally { $mutex.Dispose() }
}
