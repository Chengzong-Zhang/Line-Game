[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$ExpectedJobSha256,
      [Parameter(Mandatory=$true)][string]$ExpectedRecoverySha256,[switch]$Register)
# Registers only the new V4 AtLogOn task; no supervisor or model is started.
$ErrorActionPreference='Stop'
$repo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$master=[IO.Path]::GetFullPath((Join-Path $repo 'working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000'))
$window=Join-Path $master 'compute-window.json';$auth=Join-Path $master 'owner-training-direction.json'
$run=Join-Path $master 'generalization-loop-v4-recovery';$job=Join-Path $run 'job.json'
$recovery=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'resume-native-generalization-login-v4-20261122.ps1'))
$wrapper=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'resume-native-generalization-v4-power-login-20261122.ps1'))
$power=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'hold-native-generalization-v4-workflow-display-20261122.ps1'))
$helper=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'check-native-generalization-v4-workflow-v1.mjs'))
$loop=[IO.Path]::GetFullPath((Join-Path $repo 'web/tools/run-native-selfplay-loop-v4.mjs'))
$windowHash='787d0e259b1e43754798d3935b6b7c451642f0db311b00a226b0fa0734ba2a0b'
$authHash='1b5ad45ca3719dd2e820d1c08a4eada94235c967dbd8ca03dde173b27ae72483'
$wrapperHash='84e0bb756c5bab3d6e8ebf576f3d69639288b0350ef07a4127b6d460fc02e050'
$powerHash='fbb76bf73e79330e43ca639d96b6c37b12c13703ab365620baa224260b769e11'
$helperHash='0569feb0d0886467b4affe3ebc52a6848080c952fff793470af865af3aa7ba2a'
function Hash([string]$p){return (Get-FileHash -Algorithm SHA256 -LiteralPath $p).Hash.ToLowerInvariant()}
function QuoteLiteral([string]$s){return "'"+$s.Replace("'","''")+"'"}
if($ExpectedJobSha256 -cnotmatch '^[a-f0-9]{64}$' -or $ExpectedRecoverySha256 -cnotmatch '^[a-f0-9]{64}$'){throw 'Expected lowercase SHA-256 pins.'}
if((Hash $window) -cne $windowHash -or (Hash $auth) -cne $authHash -or (Hash $job) -cne $ExpectedJobSha256 -or
   (Hash $recovery) -cne $ExpectedRecoverySha256 -or (Hash $wrapper) -cne $wrapperHash -or
   (Hash $power) -cne $powerHash -or (Hash $helper) -cne $helperHash){throw 'Input or source hash mismatch.'}
if([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() -ge 1795365000000){throw 'Authorized deadline passed.'}
$j=Get-Content -Raw -LiteralPath $job -Encoding UTF8 | ConvertFrom-Json
if($j.schema -cne 'lifeline-supervised-job-v1' -or [long]$j.absolute_deadline_epoch_ms -ne 1795365000000 -or
   [IO.Path]::GetFullPath($j.run_root) -ine $run -or [IO.Path]::GetFullPath($j.cwd) -ine $repo -or
   $j.command.Count -ne 6 -or [IO.Path]::GetFullPath($j.command[1]) -ine $loop -or
   -not @($j.identity_files | Where-Object {[IO.Path]::GetFullPath($_) -ieq $recovery}).Count){throw 'Invalid V4 job or recovery binding.'}
foreach($p in @($master,$window,$auth,$run,$job)){
  if(((Get-Item -LiteralPath $p -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw 'Reparse point in bound task paths.'}
}
$name='LIFELINE-NativeGeneralizationV4-1795329000000-LoginResume'
if(Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue){throw 'V4 login task already exists; no replacement attempted.'}
$payload='if ((Get-FileHash -Algorithm SHA256 -LiteralPath '+(QuoteLiteral $wrapper)+').Hash.ToLowerInvariant() -cne '+(QuoteLiteral $wrapperHash)+') { exit 78 }'+"`n"+
  '& '+(QuoteLiteral $wrapper)+' -WindowPath '+(QuoteLiteral $window)+' -ExpectedWindowSha256 '+(QuoteLiteral $windowHash)+
  ' -AuthorizationPath '+(QuoteLiteral $auth)+' -ExpectedAuthorizationSha256 '+(QuoteLiteral $authHash)+
  ' -JobPath '+(QuoteLiteral $job)+' -ExpectedJobSha256 '+(QuoteLiteral $ExpectedJobSha256)+
  ' -ExpectedRecoverySha256 '+(QuoteLiteral $ExpectedRecoverySha256)
if($payload -match '--resume'){throw 'Unexpected resume flag.'}
$encoded=[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($payload))
if(-not $Register){[pscustomobject]@{status='CHECK_ONLY_PLAN_OK';task=$name;job_sha256=$ExpectedJobSha256;recovery_sha256=$ExpectedRecoverySha256;wrapper_sha256=$wrapperHash;deadline_epoch_ms=1795365000000} | ConvertTo-Json -Compress;exit 0}
$exe=Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
$action=New-ScheduledTaskAction -Execute $exe -Argument ('-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand '+$encoded)
$userId="$env:USERDOMAIN\$env:USERNAME";$trigger=New-ScheduledTaskTrigger -AtLogOn -User $userId
$trigger.EndBoundary=[DateTimeOffset]::FromUnixTimeMilliseconds(1795365000000).ToLocalTime().ToString('yyyy-MM-ddTHH:mm:ss')
$principal=New-ScheduledTaskPrincipal -UserId $userId -LogonType Interactive -RunLevel Limited
$settings=New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 3) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$null=Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description 'V4 recovery then full-workflow display hold, bounded by the original window.'
$task=Get-ScheduledTask -TaskName $name
if($task.Actions.Count -ne 1 -or $task.Triggers[0].EndBoundary -ne '2026-11-23T00:30:00' -or $task.Principal.LogonType -ne 'Interactive' -or $task.Principal.RunLevel -ne 'Limited' -or $task.Actions[0].Arguments -notlike "*$encoded*"){throw 'Task readback mismatch.'}
[pscustomobject]@{status='REGISTERED_READY';task=$task.TaskName;state=[string]$task.State;end=$task.Triggers[0].EndBoundary;actions=$task.Actions.Count;job_sha256=$ExpectedJobSha256;recovery_sha256=$ExpectedRecoverySha256;wrapper_sha256=$wrapperHash} | ConvertTo-Json -Compress
