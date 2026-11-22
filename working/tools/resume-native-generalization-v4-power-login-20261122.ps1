[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$WindowPath,[Parameter(Mandatory=$true)][string]$ExpectedWindowSha256,
      [Parameter(Mandatory=$true)][string]$AuthorizationPath,[Parameter(Mandatory=$true)][string]$ExpectedAuthorizationSha256,
      [Parameter(Mandatory=$true)][string]$JobPath,[Parameter(Mandatory=$true)][string]$ExpectedJobSha256,
      [Parameter(Mandatory=$true)][string]$ExpectedRecoverySha256)

# One hidden AtLogOn action: verify and call the independently maintained v4
# recovery guard, then hold display only for an allowed active/full workflow.
$ErrorActionPreference='Stop'
$recovery=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'resume-native-generalization-login-v4-20261122.ps1'))
$power=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'hold-native-generalization-v4-workflow-display-20261122.ps1'))
$helper=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'check-native-generalization-v4-workflow-v1.mjs'))
$ps=Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
$window=[IO.Path]::GetFullPath($WindowPath);$root=Split-Path -Parent $window
function Hash([string]$p){return (Get-FileHash -Algorithm SHA256 -LiteralPath $p).Hash.ToLowerInvariant()}
function Test-WorkflowDecision($value){
    return ($value.status -eq 'BLOCKED_SUPERVISOR_LIVE' -and $value.live_supervisor -eq $true -and
      $value.supervisor_status -in @('RUNNING','PREPARED') -and $value.progress_status -eq 'RUNNING') -or
      ($value.status -eq 'BLOCKED_SUPERVISOR_STATUS' -and $value.supervisor_status -eq 'COMPLETE' -and $value.progress_status -eq 'COMPLETE')
}
if($ExpectedRecoverySha256 -cnotmatch '^[a-f0-9]{64}$' -or (Hash $recovery) -cne $ExpectedRecoverySha256 -or
   (Hash $power) -cne 'fbb76bf73e79330e43ca639d96b6c37b12c13703ab365620baa224260b769e11' -or
   (Hash $helper) -cne '0569feb0d0886467b4affe3ebc52a6848080c952fff793470af865af3aa7ba2a'){throw 'Frozen v4 login or power source changed.'}
if(Test-Path -LiteralPath (Join-Path $root 'ALLOW-SLEEP')){exit 0}
$arguments=@('-NoLogo','-NoProfile','-NonInteractive','-File',$recovery,'-WindowPath',$window,
  '-ExpectedWindowSha256',$ExpectedWindowSha256,'-AuthorizationPath',$AuthorizationPath,
  '-ExpectedAuthorizationSha256',$ExpectedAuthorizationSha256,'-JobPath',$JobPath,'-ExpectedJobSha256',$ExpectedJobSha256)
# The recovery entry never gets --resume: STOP/PAUSE are not cleared.
& $ps @arguments
if($LASTEXITCODE -ne 0){exit 1}
$until=[DateTimeOffset]::UtcNow.AddSeconds(20);$accepted=$false
do{
  $output=& $ps @arguments -CheckOnly
  if($LASTEXITCODE -eq 0){
    $decision=$output | ConvertFrom-Json
    if(Test-WorkflowDecision $decision){$accepted=$true;break}
    if($decision.status -notin @('RECOVERABLE','BLOCKED_PROGRESS_STATUS')){exit 0}
  }
  Start-Sleep -Milliseconds 500
}while([DateTimeOffset]::UtcNow -lt $until)
if(-not $accepted -or (Test-Path -LiteralPath (Join-Path $root 'ALLOW-SLEEP'))){exit 0}
$job=Get-Content -Raw -LiteralPath $JobPath -Encoding UTF8 | ConvertFrom-Json
$node=[string]$job.command[0];$check=& $node $helper $root
if($LASTEXITCODE -ne 0 -or ($check | ConvertFrom-Json).stop){exit 0}
$statusPath=Join-Path $root 'v4-workflow-display-guard-status.json'
if(Test-Path -LiteralPath $statusPath -PathType Leaf){
  try{
    $status=Get-Content -Raw -LiteralPath $statusPath -Encoding UTF8 | ConvertFrom-Json
    if($status.status -eq 'ACTIVE' -and ($status.display_required -or $status.thread_system_display)){
      $p=Get-CimInstance Win32_Process -Filter ("ProcessId = {0}" -f [int]$status.pid) -ErrorAction Stop
      if($p -and $p.CommandLine -and $p.CommandLine.Contains($power) -and $p.CommandLine.Contains($window) -and $p.CommandLine.Contains($ExpectedWindowSha256)){exit 0}
    }
  }catch{throw 'Cannot verify existing v4 power guard.'}
}
# A separate hidden process owns the request until stop, both evaluations complete,
# ALLOW-SLEEP or the original window deadline. This wrapper itself then exits.
$line='-NoLogo -NoProfile -NonInteractive -File "'+$power+'" -WindowPath "'+$window+'" -ExpectedWindowSha256 '+$ExpectedWindowSha256
$child=Start-Process -FilePath $ps -ArgumentList $line -WindowStyle Hidden -PassThru
$until=[DateTimeOffset]::UtcNow.AddSeconds(15)
do{
  Start-Sleep -Milliseconds 300;$child.Refresh()
  if(Test-Path -LiteralPath $statusPath -PathType Leaf){try{$s=Get-Content -Raw -LiteralPath $statusPath -Encoding UTF8 | ConvertFrom-Json
    if($s.pid -eq $child.Id -and $s.status -eq 'ACTIVE' -and ($s.display_required -or $s.thread_system_display)){exit 0}
  }catch{}}
}while(-not $child.HasExited -and [DateTimeOffset]::UtcNow -lt $until)
throw 'V4 power guard did not confirm ACTIVE.'
