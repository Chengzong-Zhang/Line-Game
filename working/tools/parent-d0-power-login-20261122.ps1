[CmdletBinding()]
param([string]$BindingSha256,[string]$JobASha256,[string]$JobBSha256,[switch]$SelfTest)
$ErrorActionPreference='Stop'
$repo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$master=[IO.Path]::GetFullPath((Join-Path $repo 'working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000'))
$parent=Join-Path $master 'parent-d0-supplement-20261122';$original=Join-Path $master 'final-transfer-v3-20261122'
$window=Join-Path $master 'compute-window.json';$auth=Join-Path $master 'owner-training-direction.json';$binding=Join-Path $parent 'binding.json'
$guard=Join-Path $PSScriptRoot 'resume-parent-d0-supplement-login-20261122.ps1';$helper=Join-Path $PSScriptRoot 'hold-native-parent-display-20261122.ps1'
$windowHash='787d0e259b1e43754798d3935b6b7c451642f0db311b00a226b0fa0734ba2a0b';$authHash='1b5ad45ca3719dd2e820d1c08a4eada94235c967dbd8ca03dde173b27ae72483'
$guardHash='c6c0393357699fae1fe4551761624be3d04ae66a90ab5b9bd79b682ccace9ec3';$helperHash='25550186695ed5298db566487304f2dafdeffe1dfc0c7c0ba51d6d8d46a558d5'
function Hash([string]$p){(Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLowerInvariant()}
function Match-Helper([string]$line,[string]$file,[string]$windowPath){
 if([string]::IsNullOrWhiteSpace($line)){return $false}
 return $line.IndexOf($file,[StringComparison]::OrdinalIgnoreCase) -ge 0 -and $line.IndexOf($windowPath,[StringComparison]::OrdinalIgnoreCase) -ge 0
}
function May-Hold([bool]$live,[bool]$marker,[bool]$active){return $live -and -not $marker -and -not $active}
if($SelfTest){
 if(-not (May-Hold $true $false $false) -or (May-Hold $false $false $false) -or (May-Hold $true $true $false) -or (May-Hold $true $false $true) -or
    -not (Match-Helper 'powershell -File C:\fixture\hold.ps1 -WindowPath C:\fixture\compute-window.json' 'C:\fixture\hold.ps1' 'C:\fixture\compute-window.json') -or
    (Match-Helper 'powershell unrelated' 'C:\fixture\hold.ps1' 'C:\fixture\compute-window.json')){throw 'Power login synthetic self-test failed.'}
 [pscustomobject]@{status='SELF_TEST_PASS';cases=6;scope='Decision and process identity only; no power API'}|ConvertTo-Json -Compress;exit 0
}
foreach($h in @($BindingSha256,$JobASha256,$JobBSha256)){if($h -cnotmatch '^[a-f0-9]{64}$'){throw 'Invalid pin.'}}
if((Hash $guard) -cne $guardHash -or (Hash $helper) -cne $helperHash -or (Hash $window) -cne $windowHash -or (Hash $binding) -cne $BindingSha256){throw 'Source or window hash mismatch.'}
$roots=@($master,(Join-Path $master 'generalization-loop-v4-recovery'),$original,(Join-Path $original 'batch-a'),(Join-Path $original 'batch-b'),$parent,(Join-Path $parent 'batch-a'),(Join-Path $parent 'batch-b'))
function Has-Marker {if(Test-Path -LiteralPath (Join-Path $master 'ALLOW-SLEEP')){return $true};foreach($r in $roots){foreach($n in @('STOP','PAUSE')){if(Test-Path -LiteralPath (Join-Path $r $n)){return $true}}};return $false}
if((Has-Marker) -or [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() -ge 1795365000000){exit 0}
$exe=Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe';$live=$false
foreach($pair in @(@('b',$JobBSha256),@('a',$JobASha256))){
 $job=Join-Path $parent ('batch-'+$pair[0]+'/job.json')
 $result=& $exe -NoLogo -NoProfile -NonInteractive -File $guard -WindowPath $window -ExpectedWindowSha256 $windowHash -AuthorizationPath $auth -ExpectedAuthorizationSha256 $authHash -BindingPath $binding -ExpectedBindingSha256 $BindingSha256 -JobPath $job -ExpectedJobSha256 $pair[1] -CheckOnly 2>$null
 if($LASTEXITCODE -eq 0){try{$r=$result|ConvertFrom-Json;if($r.status -ceq 'BLOCKED_SUPERVISOR_LIVE'){$live=$true}}catch{}}
}
if(-not $live -or (Has-Marker)){exit 0}
$statusPath=Join-Path $parent 'display-guard-status.json';$active=$false
if(Test-Path -LiteralPath $statusPath){
 $s=Get-Content -Raw -LiteralPath $statusPath -Encoding UTF8|ConvertFrom-Json
 if($s.status -ceq 'ACTIVE'){
  $p=Get-CimInstance Win32_Process -Filter ('ProcessId = '+[int]$s.pid) -ErrorAction Stop
  if($p){if(-not (Match-Helper ([string]$p.CommandLine) $helper $window)){throw 'Active display PID identity is ambiguous.'};$active=$true}
 }
}
if(-not (May-Hold $live (Has-Marker) $active)){exit 0}
if((Hash $helper) -cne $helperHash -or [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() -ge 1795365000000){throw 'Power helper changed or window ended.'}
$arguments='-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -File "'+$helper+'" -WindowPath "'+$window+'" -ExpectedWindowSha256 '+$windowHash
$p=Start-Process -FilePath $exe -ArgumentList $arguments -WindowStyle Hidden -PassThru
[pscustomobject]@{status='POWER_HELPER_STARTED_UNVERIFIED';pid=$p.Id}|ConvertTo-Json -Compress
