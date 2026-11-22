# Pure predicate fixtures: no scheduler, authorization, power request or worker.
$ErrorActionPreference='Stop'
$path=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'resume-native-generalization-v4-power-login-20261122.ps1'))
$tokens=$null;$errors=$null;$ast=[System.Management.Automation.Language.Parser]::ParseFile($path,[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'Login wrapper parse error.'}
$fn=$ast.Find({param($n)$n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Test-WorkflowDecision'},$true)
if(-not $fn){throw 'Decision function missing.'};Invoke-Expression $fn.Extent.Text
$cases=@(
 @{status='BLOCKED_SUPERVISOR_LIVE';supervisor_status='RUNNING';progress_status='RUNNING';live_supervisor=$true;want=$true},
 @{status='BLOCKED_SUPERVISOR_LIVE';supervisor_status='RUNNING';progress_status='RUNNING';live_supervisor=$false;want=$false},
 @{status='BLOCKED_SUPERVISOR_STATUS';supervisor_status='COMPLETE';progress_status='COMPLETE';want=$true},
 @{status='BLOCKED_SUPERVISOR_STATUS';supervisor_status='FATAL';progress_status='COMPLETE';want=$false},
 @{status='BLOCKED_SUPERVISOR_STATUS';supervisor_status='COMPLETE';progress_status='RUNNING';want=$false},
 @{status='BLOCKED_USER_MARKER';supervisor_status='COMPLETE';progress_status='COMPLETE';want=$false},
 @{status='BLOCKED_DEADLINE';supervisor_status='COMPLETE';progress_status='COMPLETE';want=$false},
 @{status='BLOCKED_SUPERVISOR_STATUS';supervisor_status='RETRY_EXHAUSTED';progress_status='COMPLETE';want=$false})
foreach($case in $cases){if((Test-WorkflowDecision $case) -ne $case.want){throw "Decision failed: $($case.status)"}}
[pscustomobject]@{status='V4_LOGIN_DECISION_PASS';cases=$cases.Count;real_process_started=$false}|ConvertTo-Json -Compress
