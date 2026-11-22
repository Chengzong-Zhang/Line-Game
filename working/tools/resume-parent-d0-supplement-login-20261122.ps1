# Derived from resume-native-pv-generalization-login-20261119.ps1; recovery for explicit v3 grants only.
[CmdletBinding()]
param([string]$WindowPath, [string]$ExpectedWindowSha256, [string]$AuthorizationPath,
      [string]$ExpectedAuthorizationSha256, [string]$BindingPath, [string]$ExpectedBindingSha256, [string]$JobPath, [string]$ExpectedJobSha256,
      [switch]$CheckOnly, [switch]$SelfTest)

# Recovery only. No --resume: it deletes PAUSE/STOP in the existing supervisor.
$ErrorActionPreference = 'Stop'
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
function Get-PinnedFileSha256([string]$Path) {
    $stream = [IO.File]::OpenRead($Path)
    $algorithm = [Security.Cryptography.SHA256]::Create()
    try { return ([BitConverter]::ToString($algorithm.ComputeHash($stream))).Replace('-','').ToLowerInvariant() }
    finally { $algorithm.Dispose(); $stream.Dispose() }
}
$scratch = [IO.Path]::GetFullPath((Join-Path $repo 'working/tmp/high-level-ai-20261117'))
function Assert-PhysicalScratchPath([string]$Path) {
    $current = [IO.Path]::GetFullPath($Path)
    if (-not $current.StartsWith($scratch.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)) { throw 'Path outside scratch root.' }
    while ($current -ine $scratch) {
        if (((Get-Item -LiteralPath $current -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'Reparse point in scratch path.' }
        $current = [IO.Path]::GetDirectoryName($current)
        if (-not $current) { throw 'Path escaped scratch root.' }
    }
    if (((Get-Item -LiteralPath $scratch -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'Scratch root is a reparse point.' }
}
$supervisorPath = [IO.Path]::GetFullPath((Join-Path $repo 'web/tools/supervise-three-player-job-v2.mjs'))
$runner = [IO.Path]::GetFullPath((Join-Path $repo 'working/tools/run-PARENT-D0-SUPPLEMENT-20261122-checked.mjs'))
function Get-Decision([long]$Now, [long]$Deadline, [string]$SupervisorStatus, [string]$ProgressStatus,
                      [bool]$Marker, [bool]$Live) {
    if ($Now -ge $Deadline) { return 'BLOCKED_DEADLINE' }
    if ($Marker) { return 'BLOCKED_USER_MARKER' }
    if ($SupervisorStatus -notin @('RUNNING','PREPARED')) { return 'BLOCKED_SUPERVISOR_STATUS' }
    if ($ProgressStatus -notin @('RUNNING','YIELDED')) { return 'BLOCKED_PROGRESS_STATUS' }
    if ($Live) { return 'BLOCKED_SUPERVISOR_LIVE' }
    return 'RECOVERABLE'
}
function Test-SupervisorLine([string]$Line, [string]$Path) {
    if ([string]::IsNullOrWhiteSpace($Line)) { throw 'Cannot inspect node process command line.' }
    $lineNorm = $Line.Replace('/','\')
    $target = [regex]::Escape($Path.Replace('/','\'))
    $supervisor = [regex]::Escape($supervisorPath.Replace('/','\'))
    $program = '(?:"' + $supervisor + '"|' + $supervisor + '(?=\s|$))'
    $jobArg = '(?:"' + $target + '"|' + $target + '(?=\s|$))'
    return ($lineNorm -imatch ('(^|\s)' + $program + '(?=\s|$)')) -and
           ($lineNorm -imatch ('(^|\s)--job\s+' + $jobArg + '(?=\s|$)'))
}
function Read-SealedSupervisor([string]$Node, [string]$Path) {
    $script = "const fs=require('node:fs'),c=require('node:crypto');try{const x=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));const {integrity,...b}=x;const h=c.createHash('sha256').update(JSON.stringify(b)).digest('hex');if(!/^[a-f0-9]{64}$/.test(integrity)||h!==integrity)process.exit(2);process.stdout.write(JSON.stringify({schema:b.schema,status:b.status,identity:b.identity,worker_identity:b.worker_identity,deadline_epoch_ms:b.deadline_epoch_ms,active_job:b.active_job}));}catch(e){process.exit(3)}"
    $output = & $Node '-e' $script $Path
    if ($LASTEXITCODE -ne 0) { throw 'Supervisor state is missing, invalid or unsealed.' }
    return ($output | ConvertFrom-Json)
}
function Get-SupervisorIdentity([string]$Node, [string]$Path) {
    # Match v2 loadJob's ordered source/runtime closure exactly. This is read-only.
    $script = @'
const fs=require('node:fs'),p=require('node:path'),c=require('node:crypto');
const hash=x=>c.createHash('sha256').update(x).digest('hex');
try{const raw=fs.readFileSync(process.argv[1]),j=JSON.parse(raw),self=p.resolve(process.argv[2]),d=p.dirname(self),files={};
for(const x of [self,p.resolve(d,'windows-job-guardian-20261117.ps1'),p.resolve(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),process.execPath,...j.identity_files.map(x=>p.resolve(j.cwd,x))])files[x]=hash(fs.readFileSync(x));
process.stdout.write(hash(JSON.stringify({raw_job_sha256:hash(raw),identity_files:files})));}catch(e){process.stderr.write(e.message);process.exit(3)}
'@
    $value = & $Node '-e' $script $Path $supervisorPath
    if ($LASTEXITCODE -ne 0 -or $value -cnotmatch '^[a-f0-9]{64}$') { throw 'Cannot validate frozen supervisor source identity.' }
    return $value
}
function Test-LoopSourcePins([string]$Node, [string]$Path) {
    $script = @'
const fs=require('node:fs'),c=require('node:crypto');try{const j=JSON.parse(fs.readFileSync(process.argv[1]));
if(!j.source_pins||typeof j.source_pins!=='object'||Array.isArray(j.source_pins)||!Object.keys(j.source_pins).length)throw Error('missing source pins');
for(const [p,h] of Object.entries(j.source_pins)){if(!/^[a-f0-9]{64}$/.test(h)||c.createHash('sha256').update(fs.readFileSync(p)).digest('hex')!==h)throw Error('source pin mismatch');}}catch(e){process.stderr.write(e.message);process.exit(3)}
'@
    & $Node '-e' $script $Path
    if ($LASTEXITCODE -ne 0) { throw 'Loop source pin validation failed.' }
}
function Find-LiveSupervisor([string]$Path) {
    foreach ($p in @(Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction Stop)) {
        if (Test-SupervisorLine ([string]$p.CommandLine) $Path) { return $true }
    }
    return $false
}

if ($SelfTest) {
 $deadline=[long]1795365000000;$tests=@(
 @{w='RECOVERABLE';n=$deadline-1;s='RUNNING';p='RUNNING';m=$false;l=$false},
 @{w='RECOVERABLE';n=$deadline-1;s='PREPARED';p='YIELDED';m=$false;l=$false},
 @{w='BLOCKED_DEADLINE';n=$deadline;s='RUNNING';p='RUNNING';m=$false;l=$false},
 @{w='BLOCKED_USER_MARKER';n=$deadline-1;s='RUNNING';p='RUNNING';m=$true;l=$false},
 @{w='BLOCKED_SUPERVISOR_LIVE';n=$deadline-1;s='RUNNING';p='RUNNING';m=$false;l=$true})
 foreach($s in @('PAUSED','STOPPED','INTERRUPTED','COMPLETE','FATAL','FAILED','RETRY_EXHAUSTED','BUDGET_EXHAUSTED','DATA_INCOMPLETE')){$tests+=@{w='BLOCKED_SUPERVISOR_STATUS';n=$deadline-1;s=$s;p='RUNNING';m=$false;l=$false}}
 foreach($p in @('PAUSED','STOPPED','COMPLETE','FATAL','FAILED')){$tests+=@{w='BLOCKED_PROGRESS_STATUS';n=$deadline-1;s='RUNNING';p=$p;m=$false;l=$false}}
 foreach($t in $tests){if((Get-Decision $t.n $deadline $t.s $t.p $t.m $t.l) -cne $t.w){throw 'Decision self-test failed.'}}
 $target='C:\fixture\batch-a\job.json';$good='node "'+$supervisorPath+'" --job "'+$target+'"';$wrong='node "'+$supervisorPath+'" --job "'+$target+'2"'
 if(-not (Test-SupervisorLine $good $target) -or (Test-SupervisorLine $wrong $target)){throw 'Process matching failed.'}
 [pscustomobject]@{status='SELF_TEST_PASS';cases=$tests.Count+2;scope='Synthetic decision and process matching only.'}|ConvertTo-Json -Compress;exit 0
}
foreach($p in @($WindowPath,$AuthorizationPath,$BindingPath,$JobPath)){if(-not [IO.Path]::IsPathRooted($p)){throw 'Absolute paths required.'}}
foreach($h in @($ExpectedWindowSha256,$ExpectedAuthorizationSha256,$ExpectedBindingSha256,$ExpectedJobSha256)){if($h -cnotmatch '^[a-f0-9]{64}$'){throw 'Lowercase SHA-256 required.'}}
$windowFile=[IO.Path]::GetFullPath($WindowPath);$master=Split-Path -Parent $windowFile
$fixedMaster=[IO.Path]::GetFullPath((Join-Path $repo 'working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000'));if($master -ine $fixedMaster){throw 'Unexpected master.'}
$authFile=[IO.Path]::GetFullPath($AuthorizationPath);$bindingFile=[IO.Path]::GetFullPath($BindingPath);$jobFile=[IO.Path]::GetFullPath($JobPath)
$original=[IO.Path]::GetFullPath((Join-Path $master 'final-transfer-v3-20261122'));$parent=[IO.Path]::GetFullPath((Join-Path $master 'parent-d0-supplement-20261122'));$loop=Join-Path $master 'generalization-loop-v4-recovery'
$a=Join-Path $parent 'batch-a';$b=Join-Path $parent 'batch-b';$run=Split-Path -Parent $jobFile
if($windowFile -ine [IO.Path]::GetFullPath((Join-Path $master 'compute-window.json')) -or $authFile -ine [IO.Path]::GetFullPath((Join-Path $master 'owner-training-direction.json')) -or
 $bindingFile -ine [IO.Path]::GetFullPath((Join-Path $parent 'binding.json')) -or $run -notin @($a,$b) -or $jobFile -ine [IO.Path]::GetFullPath((Join-Path $run 'job.json'))){throw 'Unexpected parent supplement paths.'}
foreach($p in @($master,$windowFile,$authFile,$original,$parent,$bindingFile,$a,$b,$run,$jobFile)){Assert-PhysicalScratchPath $p}
$batch=if($run -ieq $a){'a'}else{'b'};$mutex=New-Object Threading.Mutex($false,('Local\LIFELINE-PARENT-D0-LOGIN-'+$ExpectedBindingSha256.Substring(0,16)));$owns=$false
try {
 try{$owns=$mutex.WaitOne(0)} catch [Threading.AbandonedMutexException]{$owns=$true};if(-not $owns){throw 'Another parent guard is checking.'}
 if((Get-PinnedFileSha256 $windowFile) -cne $ExpectedWindowSha256 -or (Get-PinnedFileSha256 $authFile) -cne $ExpectedAuthorizationSha256 -or
    (Get-PinnedFileSha256 $bindingFile) -cne $ExpectedBindingSha256 -or (Get-PinnedFileSha256 $jobFile) -cne $ExpectedJobSha256){throw 'Frozen file hash mismatch.'}
 $window=Get-Content -LiteralPath $windowFile -Raw -Encoding UTF8|ConvertFrom-Json;$auth=Get-Content -LiteralPath $authFile -Raw -Encoding UTF8|ConvertFrom-Json
 $start=[long]$window.start_epoch_ms;$deadline=[long]$window.deadline_epoch_ms;$now=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
 if($window.schema -cne 'lifeline-authorized-compute-window-v1' -or $window.scope -cne 'native-pv-generalization-v3' -or $start -ne 1795329000000 -or $deadline -ne 1795365000000 -or
  [long]$window.max_wall_ms -ne ($deadline-$start) -or $now -lt $start -or $auth.schema -cne 'lifeline-owner-training-direction-v1' -or
  $auth.parent_window_sha256 -cne $ExpectedWindowSha256 -or [long]$auth.master_start_epoch_ms -ne $start -or [long]$auth.absolute_deadline_epoch_ms -ne $deadline -or
  $auth.training_allowed -ne $true -or $auth.publication_allowed -ne $false -or $auth.paid_compute_allowed -ne $false){throw 'Invalid authorized window.'}
 $job=Get-Content -LiteralPath $jobFile -Raw -Encoding UTF8|ConvertFrom-Json
 if($job.schema -cne 'lifeline-supervised-job-v1' -or [long]$job.absolute_deadline_epoch_ms -ne $deadline -or [IO.Path]::GetFullPath($job.cwd) -ine $repo -or
  [IO.Path]::GetFullPath($job.run_root) -ine $run -or $job.command.Count -ne 8 -or [IO.Path]::GetFullPath($job.command[1]) -ine $runner -or
  $job.command[2] -cne '--binding' -or [IO.Path]::GetFullPath($job.command[3]) -ine $bindingFile -or $job.command[4] -cne '--binding-sha256' -or
  $job.command[5] -cne $ExpectedBindingSha256 -or $job.command[6] -cne '--batch' -or $job.command[7] -cne $batch -or
  -not @($job.identity_files|Where-Object{[IO.Path]::GetFullPath($_) -ieq $bindingFile}).Count){throw 'Invalid frozen job binding.'}
 $node=[string]$job.command[0];if(-not [IO.Path]::IsPathRooted($node) -or -not (Test-Path -LiteralPath $node -PathType Leaf)){throw 'Node unavailable.'}
 $frozenBinding=Get-Content -LiteralPath $bindingFile -Raw -Encoding UTF8|ConvertFrom-Json
 $runnerPin=$frozenBinding.source_hashes.PSObject.Properties[$runner].Value
 if($runnerPin -cnotmatch '^[a-f0-9]{64}$' -or (Get-PinnedFileSha256 $runner) -cne $runnerPin){throw 'Checked runner changed before import.'}
 $gate="const {pathToFileURL}=require('node:url');const [runner,plan,hash,batch]=process.argv.slice(1);process.argv=[process.argv[0]];import(pathToFileURL(runner).href).then(m=>m.validatePrepared(plan,hash,batch)).then(()=>process.stdout.write('OK')).catch(e=>{console.error(e.message);process.exit(3)})"
 & $node '-e' $gate $runner $bindingFile $ExpectedBindingSha256 $batch | Out-Null;if($LASTEXITCODE -ne 0){throw 'Parent binding/source/serial gate failed.'}
 $readState="const fs=require('node:fs'),c=require('node:crypto');try{const s=JSON.parse(fs.readFileSync(process.argv[1])),{integrity,...b}=s;if(c.createHash('sha256').update(JSON.stringify(b)).digest('hex')!==integrity)throw Error('bad seal');const p=JSON.parse(fs.readFileSync(process.argv[2]));const cp=JSON.parse(fs.readFileSync(process.argv[3])),{integrity:i,...q}=cp;if(c.createHash('sha256').update(JSON.stringify(q)).digest('hex')!==i||q.identity!==p.identity||q.units!==p.progress_units)throw Error('bad worker evidence');process.stdout.write(JSON.stringify({supervisor:b,progress:p}));}catch(e){console.error(e.message);process.exit(3)}"
 $statePath=Join-Path $run 'supervisor-state.json';$progressPath=Join-Path $run 'progress.json';$cpPath=Join-Path $run 'checkpoint.json'
 $state=(& $node '-e' $readState $statePath $progressPath $cpPath | ConvertFrom-Json);if($LASTEXITCODE -ne 0){throw 'No valid started batch state.'}
 $sup=$state.supervisor;$progress=$state.progress
 if((Get-SupervisorIdentity $node $jobFile) -cne $sup.identity){throw 'Supervisor job/source identity mismatch.'}
 if($sup.schema -cne 'lifeline-supervisor-state-v1' -or [long]$sup.deadline_epoch_ms -gt $deadline -or [long]$sup.deadline_epoch_ms -le $start -or
    ($sup.worker_identity -and $sup.worker_identity -cne $progress.identity) -or [long]$sup.progress_units -gt [long]$progress.progress_units){throw 'Supervisor progress mismatch.'}
 $roots=@($master,$loop,$original,(Join-Path $original 'batch-a'),(Join-Path $original 'batch-b'),$parent,$a,$b);$marker=$false;foreach($r in $roots){foreach($n in @('STOP','PAUSE')){if(Test-Path -LiteralPath (Join-Path $r $n)){$marker=$true}}}
 if($batch -ceq 'a' -and (Test-Path -LiteralPath (Join-Path $b 'supervisor-state.json'))){throw 'Batch B has already started; cannot recover A.'}
 $other=if($batch -ceq 'a'){Join-Path $b 'job.json'}else{Join-Path $a 'job.json'}
 $live=(Find-LiveSupervisor $jobFile) -or (Find-LiveSupervisor $other)
 $decision=Get-Decision $now ([long]$sup.deadline_epoch_ms) $sup.status $progress.status $marker $live
 if($CheckOnly -or $decision -cne 'RECOVERABLE'){[pscustomobject]@{status=$decision;check_only=[bool]$CheckOnly;batch=$batch;deadline_epoch_ms=$deadline}|ConvertTo-Json -Compress;exit 0}
 $snapshot=@{};foreach($p in @($windowFile,$authFile,$bindingFile,$jobFile,$statePath,$progressPath,$cpPath)){$snapshot[$p]=Get-PinnedFileSha256 $p}
 & $node '-e' $gate $runner $bindingFile $ExpectedBindingSha256 $batch | Out-Null;if($LASTEXITCODE -ne 0){throw 'Parent gate changed.'}
 foreach($p in $snapshot.Keys){if((Get-PinnedFileSha256 $p) -cne $snapshot[$p]){throw 'Evidence changed before recovery.'}}
 foreach($r in $roots){foreach($n in @('STOP','PAUSE')){if(Test-Path -LiteralPath (Join-Path $r $n)){throw 'Stop marker appeared.'}}}
 if($batch -ceq 'a' -and (Test-Path -LiteralPath (Join-Path $b 'supervisor-state.json'))){throw 'Batch B started meanwhile.'}
 if([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() -ge [long]$sup.deadline_epoch_ms -or (Find-LiveSupervisor $jobFile) -or (Find-LiveSupervisor $other) -or
    (Get-SupervisorIdentity $node $jobFile) -cne $sup.identity){throw 'Deadline, source or supervisor changed.'}
 # No --resume: it would clear STOP/PAUSE. Only an already-started nonterminal batch can recover.
 $arguments='"'+$supervisorPath+'" --job "'+$jobFile+'"';$child=Start-Process -FilePath $node -ArgumentList $arguments -WorkingDirectory $repo -WindowStyle Hidden -PassThru
 [pscustomobject]@{status='STARTED_UNVERIFIED';batch=$batch;supervisor_pid=$child.Id;deadline_epoch_ms=$deadline}|ConvertTo-Json -Compress
} finally {if($owns){$mutex.ReleaseMutex()};$mutex.Dispose()}

