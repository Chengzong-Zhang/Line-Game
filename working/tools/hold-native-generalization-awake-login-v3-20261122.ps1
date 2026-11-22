[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$WindowPath, [Parameter(Mandatory=$true)][string]$ExpectedWindowSha256,
      [Parameter(Mandatory=$true)][string]$AuthorizationPath, [Parameter(Mandatory=$true)][string]$ExpectedAuthorizationSha256,
      [Parameter(Mandatory=$true)][string]$JobPath, [Parameter(Mandatory=$true)][string]$ExpectedJobSha256)

# Second AtLogOn action only: the first action invokes the existing recovery guard.
# Never start a job, resume a stopped job, or remove a user's marker here.
$ErrorActionPreference = 'Stop'
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$recovery = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'resume-native-generalization-login-v3-20261122.ps1'))
$awake = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'hold-native-generalization-awake-v3-20261122.ps1'))
$ps = Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
$window = [IO.Path]::GetFullPath($WindowPath)
$root = Split-Path -Parent $window
if (Test-Path -LiteralPath (Join-Path $root 'ALLOW-SLEEP')) { exit 0 }

# Wait briefly for the newly launched supervisor to publish its sealed state.
# Every iteration rechecks grant, source identity, STOP/PAUSE and deadline.
$until = [DateTimeOffset]::UtcNow.AddSeconds(20)
$decision = $null
do {
    $output = & $ps -NoLogo -NoProfile -NonInteractive -File $recovery -WindowPath $window `
      -ExpectedWindowSha256 $ExpectedWindowSha256 -AuthorizationPath $AuthorizationPath `
      -ExpectedAuthorizationSha256 $ExpectedAuthorizationSha256 -JobPath $JobPath `
      -ExpectedJobSha256 $ExpectedJobSha256 -CheckOnly
    if ($LASTEXITCODE -eq 0) {
        $decision = ($output | ConvertFrom-Json).status
        if ($decision -eq 'BLOCKED_SUPERVISOR_LIVE') { break }
        if ($decision -ne 'RECOVERABLE') { exit 0 }
    }
    Start-Sleep -Milliseconds 500
} while ([DateTimeOffset]::UtcNow -lt $until)
if ($decision -ne 'BLOCKED_SUPERVISOR_LIVE' -or (Test-Path -LiteralPath (Join-Path $root 'ALLOW-SLEEP'))) { exit 0 }

# An already-active guard owns the same window: leave it undisturbed.
$statusPath = Join-Path $root 'awake-guard-status.json'
if (Test-Path -LiteralPath $statusPath -PathType Leaf) {
    try {
        $status = Get-Content -LiteralPath $statusPath -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($status.status -eq 'ACTIVE' -and ($status.system_required -or $status.thread_system_fallback)) {
            $p = Get-CimInstance Win32_Process -Filter ("ProcessId = {0}" -f [int]$status.pid) -ErrorAction Stop
            if ($p -and $p.CommandLine -and $p.CommandLine.Contains($awake) -and $p.CommandLine.Contains($window) `
                -and $p.CommandLine.Contains($ExpectedWindowSha256)) { exit 0 }
        }
    } catch { throw 'Cannot verify existing awake guard identity.' }
}

# Runs in this hidden scheduled-task process until ALLOW-SLEEP or the same deadline.
& $awake -WindowPath $window -ExpectedWindowSha256 $ExpectedWindowSha256
