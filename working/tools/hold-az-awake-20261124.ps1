# Keep the system awake (not the display) for one AZ compute window.
# Ends at the absolute deadline or when <RunRoot>\ALLOW-SLEEP exists; writes awake-guard-status.json.
[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$RunRoot, [Parameter(Mandatory=$true)][long]$DeadlineEpochMs)
$ErrorActionPreference = 'Stop'
$code = @'
using System;
using System.Runtime.InteropServices;
public static class LifelineAzAwake {
    [DllImport("kernel32.dll", SetLastError=true)]
    public static extern uint SetThreadExecutionState(uint esFlags);
}
'@
Add-Type -TypeDefinition $code
$ES_CONTINUOUS = [uint32]2147483648; $ES_SYSTEM_REQUIRED = [uint32]1
$status = Join-Path $RunRoot 'awake-guard-status.json'
$stop = Join-Path $RunRoot 'ALLOW-SLEEP'
function Write-Status($s) {
    [pscustomobject]@{ schema='lifeline-az-awake-guard-v1'; pid=$PID; status=$s; deadline_epoch_ms=$DeadlineEpochMs;
        updated=(Get-Date).ToString('o') } | ConvertTo-Json | Set-Content -LiteralPath $status -Encoding UTF8
}
try {
    if ([LifelineAzAwake]::SetThreadExecutionState($ES_CONTINUOUS -bor $ES_SYSTEM_REQUIRED) -eq 0) { throw 'SetThreadExecutionState failed' }
    Write-Status 'HOLD'
    while ($true) {
        $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
        if ($now -ge $DeadlineEpochMs) { Write-Status 'DEADLINE_REACHED'; break }
        if (Test-Path -LiteralPath $stop) { Write-Status 'STOP_REQUESTED'; break }
        Start-Sleep -Seconds 30
    }
} finally {
    [void][LifelineAzAwake]::SetThreadExecutionState($ES_CONTINUOUS)
}
