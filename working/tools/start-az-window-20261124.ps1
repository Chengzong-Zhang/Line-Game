# Scheduled entry for one AZ compute window: prepare window/job, keep the system awake,
# then run the existing supervisor in the foreground (the scheduled task stays alive until it ends).
[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$RunRoot, [double]$Hours = 10)
$ErrorActionPreference = 'Stop'
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$node = 'C:\Program Files\nodejs\node.exe'
New-Item -ItemType Directory -Force -Path $RunRoot | Out-Null
$log = Join-Path $RunRoot 'scheduled-start.log'
"$(Get-Date -Format o) start" | Add-Content -LiteralPath $log
& $node (Join-Path $repo 'working/tools/launch-az-loop-20261124.mjs') --run-root $RunRoot --hours $Hours --profile window *>> $log
$window = Get-Content -LiteralPath (Join-Path $RunRoot 'compute-window.json') -Raw | ConvertFrom-Json
Start-Process -WindowStyle Hidden -FilePath powershell.exe -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File',
  "`"$(Join-Path $repo 'working/tools/hold-az-awake-20261124.ps1')`"",'-RunRoot',"`"$RunRoot`"",'-DeadlineEpochMs',"$($window.deadline_epoch_ms)")
Set-Location -LiteralPath $repo
& $node (Join-Path $repo 'web/tools/supervise-ai-experiment-20261122.mjs') --job (Join-Path $RunRoot 'job.json') *>> $log
"$(Get-Date -Format o) supervisor exit $LASTEXITCODE" | Add-Content -LiteralPath $log
