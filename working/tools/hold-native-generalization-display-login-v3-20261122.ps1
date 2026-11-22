[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$WindowPath, [Parameter(Mandatory=$true)][string]$ExpectedWindowSha256,
      [Parameter(Mandatory=$true)][string]$AuthorizationPath, [Parameter(Mandatory=$true)][string]$ExpectedAuthorizationSha256,
      [Parameter(Mandatory=$true)][string]$JobPath, [Parameter(Mandatory=$true)][string]$ExpectedJobSha256)

# AtLogOn display companion: the first action invokes the existing recovery guard.
# Never start a job, resume a stopped job, or remove a user's marker here.
$ErrorActionPreference = 'Stop'
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$recovery = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'resume-native-generalization-login-v3-20261122.ps1'))
$awake = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'hold-native-generalization-display-v3-20261122.ps1'))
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
$statusPath = Join-Path $root 'display-guard-status.json'
if (Test-Path -LiteralPath $statusPath -PathType Leaf) {
    try {
        $status = Get-Content -LiteralPath $statusPath -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($status.status -eq 'ACTIVE' -and ($status.display_required -or $status.thread_system_display)) {
            $p = Get-CimInstance Win32_Process -Filter ("ProcessId = {0}" -f [int]$status.pid) -ErrorAction Stop
            if ($p -and $p.CommandLine -and $p.CommandLine.Contains($awake) -and $p.CommandLine.Contains($window) `
                -and $p.CommandLine.Contains($ExpectedWindowSha256)) { exit 0 }
        }
    } catch { throw 'Cannot verify existing display guard identity.' }
}

# Start independently so the following scheduled action can restore the existing
# system/execution guard. The companion itself enforces the same stop/deadline.
$argsLine = '-NoLogo -NoProfile -NonInteractive -File "' + $awake + '" -WindowPath "' + $window + '" -ExpectedWindowSha256 ' + $ExpectedWindowSha256
$child = Start-Process -FilePath $ps -ArgumentList $argsLine -WindowStyle Hidden -PassThru
$until = [DateTimeOffset]::UtcNow.AddSeconds(15)
do {
    Start-Sleep -Milliseconds 300
    $child.Refresh()
    if (Test-Path -LiteralPath $statusPath -PathType Leaf) {
        try {
            $fresh=Get-Content -LiteralPath $statusPath -Raw -Encoding UTF8 | ConvertFrom-Json
            if ($fresh.pid -eq $child.Id -and $fresh.status -eq 'ACTIVE' -and ($fresh.display_required -or $fresh.thread_system_display)) { exit 0 }
        } catch { }
    }
} while (-not $child.HasExited -and [DateTimeOffset]::UtcNow -lt $until)
throw 'Display guard did not confirm ACTIVE.' 
