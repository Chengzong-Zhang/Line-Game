# Scheduled entry for the AZ continuation window (2026-11-26): prepare window/job, keep the system awake,
# run the existing supervisor in the foreground (the scheduled task stays alive until it ends),
# then post-process (report, cut statistics, publish the final model) and ensure the play lab is up.
[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$RunRoot, [double]$Hours = 4, [int]$FinalMinutes = 65,
      [int]$FinalOpenings = 14, [int]$FinalParallel = 2, [string]$DocOut = '', [string]$Models = '',
      [ValidateSet('window','drill')][string]$Profile = 'window')
# Native tools may write to stderr; under 'Stop' Windows PowerShell 5.1 would turn that into a terminating error.
$ErrorActionPreference = 'Continue'
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$node = 'C:\Program Files\nodejs\node.exe'
New-Item -ItemType Directory -Force -Path $RunRoot | Out-Null
$log = Join-Path $RunRoot 'scheduled-start.log'
"$(Get-Date -Format o) start hours=$Hours final=$FinalMinutes/$FinalOpenings/$FinalParallel" | Add-Content -LiteralPath $log
& $node (Join-Path $repo 'working/tools/launch-az-continue-20261126.mjs') --run-root $RunRoot --hours $Hours --profile $Profile `
  --final-minutes $FinalMinutes --final-openings $FinalOpenings --final-parallel $FinalParallel *>> $log
$window = Get-Content -LiteralPath (Join-Path $RunRoot 'compute-window.json') -Raw | ConvertFrom-Json
# Stay awake through post-processing (30 minutes after the compute deadline).
Start-Process -WindowStyle Hidden -FilePath powershell.exe -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File',
  "`"$(Join-Path $repo 'working/tools/hold-az-awake-20261124.ps1')`"",'-RunRoot',"`"$RunRoot`"",'-DeadlineEpochMs',"$([long]$window.deadline_epoch_ms + 1800000)")
Set-Location -LiteralPath $repo
& $node (Join-Path $repo 'web/tools/supervise-ai-experiment-20261122.mjs') --job (Join-Path $RunRoot 'job.json') *>> $log
"$(Get-Date -Format o) supervisor exit $LASTEXITCODE" | Add-Content -LiteralPath $log
if (-not $DocOut) { $DocOut = Join-Path $repo 'working/docs/verification/az-20261126' }
$models = if ($Models) { $Models } else { Join-Path $repo 'working/tmp/az-20261124/play-models' }
$cutset = Join-Path $repo 'working/tmp/az-20261124/cutset/g2-cut-positions.json'
& $node (Join-Path $repo 'working/tools/finish-az-window-20261124.mjs') --run $RunRoot --out $DocOut --models $models --cutset $cutset *>> $log
"$(Get-Date -Format o) finish exit $LASTEXITCODE" | Add-Content -LiteralPath $log
if (-not (Get-NetTCPConnection -LocalPort 8920 -State Listen -ErrorAction SilentlyContinue)) {
  Start-Process -WindowStyle Hidden -FilePath $node -WorkingDirectory $repo -ArgumentList @(
    "`"$(Join-Path $repo 'web/tools/az-play/serve.mjs')`"", '--port', '8920', '--models', "`"$models`"")
  "$(Get-Date -Format o) play lab started" | Add-Content -LiteralPath $log
}
New-Item -ItemType File -Force -Path (Join-Path $RunRoot 'ALLOW-SLEEP') | Out-Null
"$(Get-Date -Format o) done" | Add-Content -LiteralPath $log
