# Independent display/system companion to the frozen v3 awake guard; bounded by the same window and task state.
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
$statusPath = Join-Path $root 'display-guard-status.json'
$loopRoot = Join-Path $root 'generalization-loop-v3'
function Get-LoopStopReason {
    foreach ($name in @('STOP','PAUSE')) {
        if (Test-Path -LiteralPath (Join-Path $loopRoot $name)) { return "LOOP_$name" }
    }
    try {
        $supervisor = Get-Content -Raw -LiteralPath (Join-Path $loopRoot 'supervisor-state.json') -Encoding UTF8 | ConvertFrom-Json
        $cycle = Get-Content -Raw -LiteralPath (Join-Path $loopRoot 'cycle-checkpoint.json') -Encoding UTF8 | ConvertFrom-Json
        $terminal = @('STOPPING','STOPPED','PAUSING','PAUSED','COMPLETE','FATAL','FAILED','RETRY_EXHAUSTED','BUDGET_EXHAUSTED','INTERRUPTED','DATA_INCOMPLETE')
        if ($supervisor.status -in $terminal) { return "SUPERVISOR_$($supervisor.status)" }
        if ($cycle.status -in $terminal) { return "CYCLE_$($cycle.status)" }
        if ($cycle.active_job) {
            $childJob=[IO.Path]::GetFullPath([string]$cycle.active_job)
            if (-not $childJob.StartsWith(([IO.Path]::GetFullPath($loopRoot).TrimEnd('\')+'\'),[StringComparison]::OrdinalIgnoreCase) -or [IO.Path]::GetFileName($childJob) -ine 'job.json') { return 'CHILD_PATH_INVALID' }
            $childRoot=Split-Path -Parent $childJob
            foreach ($name in @('STOP','PAUSE')) { if (Test-Path -LiteralPath (Join-Path $childRoot $name)) { return "CHILD_$name" } }
            $childState=Join-Path $childRoot 'supervisor-state.json'
            if (Test-Path -LiteralPath $childState -PathType Leaf) {
                $child=Get-Content -Raw -LiteralPath $childState -Encoding UTF8 | ConvertFrom-Json
                if ($child.status -in @('STOPPED','PAUSED','FATAL','FAILED','RETRY_EXHAUSTED','BUDGET_EXHAUSTED','INTERRUPTED','DATA_INCOMPLETE')) { return "CHILD_$($child.status)" }
            }
        }
        return $null
    } catch { return 'STATE_UNREADABLE' }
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
$mutex = New-Object Threading.Mutex($false, ('Local\LIFELINE-PV-GENERALIZATION-V3-DISPLAY-' + $ExpectedWindowSha256.Substring(0,16)))
$ownsMutex = $false
$handle = [IntPtr]::Zero
$systemSet = $false
$displaySet = $false
$executionSet = $false
$fallbackSet = $false
$reason = 'LIFELINE native generalization v3 display and system request until the authorized deadline'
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
