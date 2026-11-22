[CmdletBinding()]
param([string]$ExpectedBindingSha256, [string]$ExpectedJobASha256, [string]$ExpectedJobBSha256,
      [switch]$Register, [switch]$SelfTest)
# Prepare one AtLogOn action. This script never starts a supervisor.
$ErrorActionPreference='Stop'
$repo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$master=[IO.Path]::GetFullPath((Join-Path $repo 'working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000'))
$window=Join-Path $master 'compute-window.json';$auth=Join-Path $master 'owner-training-direction.json'
$final=Join-Path $master 'parent-d0-supplement-20261122';$binding=Join-Path $final 'binding.json'
$jobA=Join-Path $final 'batch-a/job.json';$jobB=Join-Path $final 'batch-b/job.json'
$guard=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'resume-parent-d0-supplement-login-20261122.ps1'))
$powerLogin=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'parent-d0-power-login-20261122.ps1'))
$powerHelper=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'hold-native-parent-display-20261122.ps1'))
$runner=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'run-PARENT-D0-SUPPLEMENT-20261122-checked.mjs'))
$windowHash='787d0e259b1e43754798d3935b6b7c451642f0db311b00a226b0fa0734ba2a0b'
$authHash='1b5ad45ca3719dd2e820d1c08a4eada94235c967dbd8ca03dde173b27ae72483'
$guardHash='c6c0393357699fae1fe4551761624be3d04ae66a90ab5b9bd79b682ccace9ec3'
$powerLoginHash='856ef710cd2974aabe77dfba71f0fbadd96d0e7b382572d193139d1bfac60d83'
$powerHelperHash='25550186695ed5298db566487304f2dafdeffe1dfc0c7c0ba51d6d8d46a558d5'
$name='LIFELINE-ParentD0Supplement-1795329000000-LoginResume'
function Hash([string]$p){return (Get-FileHash -Algorithm SHA256 -LiteralPath $p).Hash.ToLowerInvariant()}
function Q([string]$s){return "'"+$s.Replace("'","''")+"'"}
function MakePayload([string]$ph,[string]$ah,[string]$bh){
  $common=' -WindowPath '+(Q $window)+' -ExpectedWindowSha256 '+(Q $windowHash)+
    ' -AuthorizationPath '+(Q $auth)+' -ExpectedAuthorizationSha256 '+(Q $authHash)+
    ' -BindingPath '+(Q $binding)+' -ExpectedBindingSha256 '+(Q $ph)
  # Run each guard in its own hidden PowerShell so exit in one cannot suppress the other.
  $exe=Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
  $lines=@('if ((Get-FileHash -Algorithm SHA256 -LiteralPath '+(Q $guard)+').Hash.ToLowerInvariant() -cne '+(Q $guardHash)+') { exit 78 }')
  foreach($pair in @(@($jobB,$bh),@($jobA,$ah))){
    $inner='if ((Get-FileHash -Algorithm SHA256 -LiteralPath '+(Q $guard)+').Hash.ToLowerInvariant() -cne '+(Q $guardHash)+') { exit 78 }; & '+(Q $guard)+$common+' -JobPath '+(Q $pair[0])+' -ExpectedJobSha256 '+(Q $pair[1])
    $encodedInner=[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($inner))
    $lines+=('& '+(Q $exe)+' -NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand '+$encodedInner)
  }
  $power='if ((Get-FileHash -Algorithm SHA256 -LiteralPath '+(Q $powerLogin)+').Hash.ToLowerInvariant() -cne '+(Q $powerLoginHash)+') { exit 78 }; & '+(Q $powerLogin)+' -BindingSha256 '+(Q $ph)+' -JobASha256 '+(Q $ah)+' -JobBSha256 '+(Q $bh)
  $powerEncoded=[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($power))
  $lines+=('& '+(Q $exe)+' -NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand '+$powerEncoded)
  return ($lines -join "`n")
}
if($SelfTest){
  $x='a'*64;$y='b'*64;$z='c'*64;$payload=MakePayload $x $y $z
  $matches=[regex]::Matches($payload,'-EncodedCommand ([A-Za-z0-9+/=]+)')
  if($matches.Count -ne 3 -or $payload -match '--resume'){throw 'Payload structure failed.'}
  $decoded=@($matches|ForEach-Object{[Text.Encoding]::Unicode.GetString([Convert]::FromBase64String($_.Groups[1].Value))})
  if($decoded[0] -notlike "*$jobB*" -or $decoded[0] -notlike "*$z*" -or $decoded[1] -notlike "*$jobA*" -or $decoded[1] -notlike "*$y*" -or
     @($decoded[0..1]|Where-Object{$_ -notlike "*$guardHash*" -or $_ -notlike "*$x*" -or $_ -match '--resume'}).Count -or
     $decoded[2] -notlike "*$powerLoginHash*" -or $decoded[2] -notlike "*$x*" -or $decoded[2] -notlike "*$y*" -or $decoded[2] -notlike "*$z*" -or $decoded[2] -match '--resume'){throw 'Payload binding failed.'}
  $outerLength=('-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand '.Length+[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($payload)).Length)
  if($outerLength -gt 32767){throw 'Scheduled action exceeds Windows command-line limit.'}
  [pscustomobject]@{status='SELF_TEST_PASS';scope='Synthetic payload binding only';children=3;argument_chars=$outerLength}|ConvertTo-Json -Compress;exit 0
}
foreach($h in @($ExpectedBindingSha256,$ExpectedJobASha256,$ExpectedJobBSha256)){if($h -cnotmatch '^[a-f0-9]{64}$'){throw 'Expected lowercase SHA-256 pins.'}}
if((Hash $window) -cne $windowHash -or (Hash $auth) -cne $authHash -or (Hash $guard) -cne $guardHash -or (Hash $powerLogin) -cne $powerLoginHash -or (Hash $powerHelper) -cne $powerHelperHash -or
   (Hash $binding) -cne $ExpectedBindingSha256 -or (Hash $jobA) -cne $ExpectedJobASha256 -or (Hash $jobB) -cne $ExpectedJobBSha256){throw 'Input or guard hash mismatch.'}
if([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() -ge 1795365000000){throw 'Authorized deadline passed.'}
foreach($p in @($master,$window,$auth,$final,$binding,(Split-Path $jobA),$jobA,(Split-Path $jobB),$jobB)){
  if(((Get-Item -LiteralPath $p -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw 'Reparse point in bound task paths.'}
}
foreach($pair in @(@($jobA,'a'),@($jobB,'b'))){
  $j=Get-Content -Raw -LiteralPath $pair[0] -Encoding UTF8|ConvertFrom-Json
  if($j.schema -cne 'lifeline-supervised-job-v1' -or [long]$j.absolute_deadline_epoch_ms -ne 1795365000000 -or
     [IO.Path]::GetFullPath($j.run_root) -ine (Split-Path $pair[0]) -or [IO.Path]::GetFullPath($j.cwd) -ine $repo -or
     $j.command.Count -ne 8 -or [IO.Path]::GetFullPath($j.command[1]) -ine $runner -or $j.command[2] -cne '--binding' -or
     [IO.Path]::GetFullPath($j.command[3]) -ine $binding -or $j.command[4] -cne '--binding-sha256' -or $j.command[5] -cne $ExpectedBindingSha256 -or
     $j.command[6] -cne '--batch' -or $j.command[7] -cne $pair[1] -or
     -not @($j.identity_files|Where-Object{[IO.Path]::GetFullPath($_) -ieq $binding}).Count){throw 'Invalid frozen job binding.'}
}
if(Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue){throw 'Parent login task already exists; no replacement attempted.'}
$payload=MakePayload $ExpectedBindingSha256 $ExpectedJobASha256 $ExpectedJobBSha256
$encoded=[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($payload))
if(-not $Register){[pscustomobject]@{status='CHECK_ONLY_PLAN_OK';task=$name;binding_sha256=$ExpectedBindingSha256;job_a_sha256=$ExpectedJobASha256;job_b_sha256=$ExpectedJobBSha256;guard_sha256=$guardHash;deadline_epoch_ms=1795365000000}|ConvertTo-Json -Compress;exit 0}
$exe=Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
$action=New-ScheduledTaskAction -Execute $exe -Argument ('-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand '+$encoded)
$userId="$env:USERDOMAIN\$env:USERNAME";$trigger=New-ScheduledTaskTrigger -AtLogOn -User $userId
$trigger.EndBoundary=[DateTimeOffset]::FromUnixTimeMilliseconds(1795365000000).ToLocalTime().ToString('yyyy-MM-ddTHH:mm:ss')
$principal=New-ScheduledTaskPrincipal -UserId $userId -LogonType Interactive -RunLevel Limited
$settings=New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 3) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$null=Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description 'Recover only previously started parent supplement batches within the original window.'
$task=Get-ScheduledTask -TaskName $name
if($task.Actions.Count -ne 1 -or $task.Triggers.Count -ne 1 -or $task.Triggers[0].EndBoundary -ne '2026-11-23T00:30:00' -or $task.Principal.LogonType -ne 'Interactive' -or $task.Principal.RunLevel -ne 'Limited' -or $task.Actions[0].Arguments -notlike "*$encoded*"){throw 'Task readback mismatch.'}
[pscustomobject]@{status='REGISTERED_READY';task=$task.TaskName;state=[string]$task.State;end=$task.Triggers[0].EndBoundary;actions=$task.Actions.Count;binding_sha256=$ExpectedBindingSha256;job_a_sha256=$ExpectedJobASha256;job_b_sha256=$ExpectedJobBSha256;guard_sha256=$guardHash}|ConvertTo-Json -Compress
