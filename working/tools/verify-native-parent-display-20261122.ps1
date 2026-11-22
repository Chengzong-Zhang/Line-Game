# Pure filesystem/state fixtures. Does not invoke Windows power APIs or models.
$ErrorActionPreference='Stop'
$source=Join-Path $PSScriptRoot 'hold-native-parent-display-20261122.ps1'
$tokens=$null;$parseErrors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile($source,[ref]$tokens,[ref]$parseErrors)
if($parseErrors.Count){throw 'Power helper parse error'}
$definition=$ast.FindAll({param($node) $node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Get-LoopStopReason'},$true)
if($definition.Count -ne 1){throw 'Missing exact state function'}
Invoke-Expression $definition[0].Extent.Text
$repo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$root=Join-Path $repo ('working/tmp/parent-display-fixture-'+[Guid]::NewGuid().ToString('N'))
$loopRoot=Join-Path $root 'loop';$originalFinal=Join-Path $root 'final';$parentRoot=Join-Path $root 'parent'
$parentA=Join-Path $parentRoot 'batch-a';$parentB=Join-Path $parentRoot 'batch-b'
foreach($p in @($root,$loopRoot,$originalFinal,$parentRoot,$parentA,$parentB)){New-Item -ItemType Directory -Path $p -Force|Out-Null}
function PutState([string]$directory,[string]$status,[bool]$matching=$true,[bool]$live=$false){
  $identity='a'*64;$worker=if($matching){$identity}else{'b'*64}
  $pidValue=if($live){12345}else{$null}
  @{schema='lifeline-supervisor-state-v1';status=$status;worker_identity=$worker;worker_pid=$pidValue}|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $directory 'supervisor-state.json') -Encoding UTF8
  @{identity=$identity;status=$status}|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $directory 'progress.json') -Encoding UTF8
}
function Expect($value){if((Get-LoopStopReason) -cne $value){throw ('Unexpected power decision; expected '+$value)}}
Expect $null
PutState $parentA 'COMPLETE';Expect $null
PutState $parentB 'COMPLETE';Expect 'ALL_PARENT_COMPLETE'
PutState $parentB 'COMPLETE' $true $true;Expect $null
PutState $parentB 'FATAL';Expect 'PARENT_FATAL'
PutState $parentB 'PAUSED';Expect 'PARENT_PAUSED'
PutState $parentB 'RUNNING' $false;Expect 'PARENT_IDENTITY_MISMATCH'
PutState $parentB 'RUNNING';Expect $null
'incomplete'|Set-Content -LiteralPath (Join-Path $parentB 'supervisor-state.json');Expect 'UNREADABLE_PARENT_STATE'
PutState $parentB 'RUNNING'
$marker=Join-Path $originalFinal 'PAUSE';'fixture'|Set-Content -LiteralPath $marker;Expect 'EXPLICIT_PAUSE'
# Nonrecursive deletion of this fixture's own single marker; no real run path is used.
Remove-Item -LiteralPath $marker
$marker=Join-Path $parentA 'STOP';'fixture'|Set-Content -LiteralPath $marker;Expect 'EXPLICIT_STOP'
[pscustomobject]@{status='PASS_PARENT_POWER_STATE_FIXTURES';cases=11;models=0;power_calls=0;retained_fixture_root=$root}|ConvertTo-Json -Compress
