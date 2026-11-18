[CmdletBinding()]
param([switch]$SelfTest)

# Temporary per-process request for this one already-authorized compute window.
$ErrorActionPreference = 'Stop'
$deadline = [long]1795034400277
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$root = Join-Path $repo 'working/tmp/high-level-ai-20261117/native-search-joint-10h-1794998400277'
$stopPath = Join-Path $root 'ALLOW-SLEEP'
$statusPath = Join-Path $root 'awake-guard-status.json'
function Get-GuardDecision([long]$Now, [bool]$Stopped) {
    if ($Stopped) { return 'STOP_REQUESTED' }
    if ($Now -ge $deadline) { return 'DEADLINE_REACHED' }
    return 'HOLD'
}
if ($SelfTest) {
    if ((Get-GuardDecision ($deadline-1) $false) -ne 'HOLD' -or
        (Get-GuardDecision $deadline $false) -ne 'DEADLINE_REACHED' -or
        (Get-GuardDecision ($deadline-1) $true) -ne 'STOP_REQUESTED') { throw 'Condition self-test failed.' }
    [pscustomobject]@{status='SELF_TEST_PASS';cases=3;deadline_epoch_ms=$deadline} | ConvertTo-Json -Compress
    exit 0
}
if ((Get-GuardDecision ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()) (Test-Path -LiteralPath $stopPath)) -ne 'HOLD') {
    throw 'The original window is over or the user requested sleep.'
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
$mutex = New-Object Threading.Mutex($false, 'Local\LIFELINE-AWAKE-1794998400277')
$ownsMutex = $false
$handle = [IntPtr]::Zero
$systemSet = $false
$executionSet = $false
$fallbackSet = $false
$reason = 'LIFELINE native AI training until 2026-11-19 04:40 Beijing'
$state = [ordered]@{schema='lifeline-temporary-awake-guard-v1';pid=$PID;status='INITIALIZING';
    started_at=[DateTimeOffset]::Now.ToString('o');deadline_epoch_ms=$deadline;stop_path=$stopPath;
    system_required=$false;execution_required=$false;thread_system_fallback=$false;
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
        $systemSet = [LifelineTemporaryPowerRequest]::PowerSetRequest($handle, 1)
        if (-not $systemSet) { $state.system_error = [Runtime.InteropServices.Marshal]::GetLastWin32Error() }
        $executionSet = [LifelineTemporaryPowerRequest]::PowerSetRequest($handle, 3)
        if (-not $executionSet) { $state.execution_error = [Runtime.InteropServices.Marshal]::GetLastWin32Error() }
    } else { $state.create_error = [Runtime.InteropServices.Marshal]::GetLastWin32Error() }
    if (-not $systemSet -or -not $executionSet) {
        # Execution-state is scoped to this thread and never requests the display.
        $fallbackSet = [LifelineTemporaryPowerRequest]::SetThreadExecutionState([uint32]2147483649) -ne 0
        if (-not $fallbackSet) { $state.fallback_error = [Runtime.InteropServices.Marshal]::GetLastWin32Error() }
    }
    if (-not $systemSet -and -not $fallbackSet) { throw 'Unable to establish a system-required power request.' }
    $state.system_required = $systemSet; $state.execution_required = $executionSet; $state.thread_system_fallback = $fallbackSet
    $state.status = 'ACTIVE'; Write-GuardStatus
    while ($true) {
        $decision = Get-GuardDecision ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()) (Test-Path -LiteralPath $stopPath)
        if ($decision -ne 'HOLD') { $state.status = $decision; break }
        Start-Sleep -Seconds 1
    }
} catch {
    $state.status = 'ERROR'; $state.error = $_.Exception.Message
    throw
} finally {
    if ($executionSet) { $state.execution_clear_succeeded = [LifelineTemporaryPowerRequest]::PowerClearRequest($handle, 3) }
    if ($systemSet) { $state.system_clear_succeeded = [LifelineTemporaryPowerRequest]::PowerClearRequest($handle, 1) }
    if ($fallbackSet) { $state.thread_clear_succeeded = [LifelineTemporaryPowerRequest]::SetThreadExecutionState([uint32]2147483648) -ne 0 }
    if ($handle -ne [IntPtr]::Zero -and $handle -ne [IntPtr]::new(-1)) { [void][LifelineTemporaryPowerRequest]::CloseHandle($handle) }
    $state.ended_at = [DateTimeOffset]::Now.ToString('o')
    try { if ($ownsMutex) { Write-GuardStatus; $mutex.ReleaseMutex() } } finally { $mutex.Dispose() }
}
