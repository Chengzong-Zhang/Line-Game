# Derived from resume-native-pv-generalization-login-20261119.ps1; recovery for explicit v3 grants only.
[CmdletBinding()]
param([string]$WindowPath, [string]$ExpectedWindowSha256, [string]$AuthorizationPath,
      [string]$ExpectedAuthorizationSha256, [string]$JobPath, [string]$ExpectedJobSha256,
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
$loopPath = [IO.Path]::GetFullPath((Join-Path $repo 'web/tools/run-native-selfplay-loop-v4.mjs'))
function Get-Decision([long]$Now, [long]$Deadline, [string]$SupervisorStatus, [string]$ProgressStatus,
                      [bool]$Marker, [bool]$Live) {
    if ($Now -ge $Deadline) { return 'BLOCKED_DEADLINE' }
    if ($Marker) { return 'BLOCKED_USER_MARKER' }
    if ($SupervisorStatus -notin @('RUNNING','PREPARED')) { return 'BLOCKED_SUPERVISOR_STATUS' }
    if ($ProgressStatus -ne 'RUNNING') { return 'BLOCKED_PROGRESS_STATUS' }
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
    $d = [long]1800000000000
    $tests = @(
        @{want='RECOVERABLE';now=$d-1;ss='RUNNING';ps='RUNNING';marker=$false;live=$false},
        @{want='BLOCKED_DEADLINE';now=$d;ss='RUNNING';ps='RUNNING';marker=$false;live=$false},
        @{want='BLOCKED_USER_MARKER';now=$d-1;ss='RUNNING';ps='RUNNING';marker=$true;live=$false},
        @{want='BLOCKED_SUPERVISOR_LIVE';now=$d-1;ss='RUNNING';ps='RUNNING';marker=$false;live=$true}
    )
    foreach ($s in @('PAUSED','STOPPED','INTERRUPTED','COMPLETE','FATAL','FAILED','RETRY_EXHAUSTED','BUDGET_EXHAUSTED')) {
        $tests += @{want='BLOCKED_SUPERVISOR_STATUS';now=$d-1;ss=$s;ps='RUNNING';marker=$false;live=$false}
    }
    foreach ($s in @('PAUSED','STOPPED','COMPLETE','FATAL','FAILED')) {
        $tests += @{want='BLOCKED_PROGRESS_STATUS';now=$d-1;ss='RUNNING';ps=$s;marker=$false;live=$false}
    }
    foreach ($t in $tests) { if ((Get-Decision $t.now $d $t.ss $t.ps $t.marker $t.live) -ne $t.want) { throw 'Decision self-test failed.' } }
    $target = 'C:\fixture\screen\job.json'
    $good = 'node "' + $supervisorPath + '" --job "' + $target + '"'
    $wrong = 'node "' + $supervisorPath + '" --job "' + $target + '2"'
    $other = 'node "' + $supervisorPath + '" --other "' + $target + '"'
    $wrongSupervisor = 'node "' + $supervisorPath + 'x" --job "' + $target + '"'
    if (-not (Test-SupervisorLine $good $target) -or (Test-SupervisorLine $wrong $target) -or
        (Test-SupervisorLine $other $target) -or (Test-SupervisorLine $wrongSupervisor $target)) { throw 'Command-line self-test failed.' }
    # Synthetic source/receipt fixture only: no grant, window or worker is created.
    $fixture = Join-Path $scratch ('guard-selftest-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $fixture | Out-Null
    Assert-PhysicalScratchPath $fixture
    $identityFile = Join-Path $fixture 'identity.txt'
    [IO.File]::WriteAllText($identityFile, 'first')
    $fixtureJob = Join-Path $fixture 'job.json'
    [IO.File]::WriteAllText($fixtureJob, (@{cwd=$repo;identity_files=@($identityFile)} | ConvertTo-Json -Compress))
    $testNode = (Get-Command node.exe -ErrorAction Stop).Source
    $firstIdentity = Get-SupervisorIdentity $testNode $fixtureJob
    if ($firstIdentity -cne (Get-SupervisorIdentity $testNode $fixtureJob)) { throw 'Identity is not stable.' }
    [IO.File]::WriteAllText($identityFile, 'changed')
    if ($firstIdentity -ceq (Get-SupervisorIdentity $testNode $fixtureJob)) { throw 'Source mutation was not detected.' }
    $testState = Join-Path $fixture 'state.json'
    $sealScript = "const fs=require('node:fs'),c=require('node:crypto'),b={schema:'fixture',status:'RUNNING',identity:'example'};fs.writeFileSync(process.argv[1],JSON.stringify({...b,integrity:c.createHash('sha256').update(JSON.stringify(b)).digest('hex')}))"
    & $testNode '-e' $sealScript $testState
    if ($LASTEXITCODE -ne 0 -or (Read-SealedSupervisor $testNode $testState).identity -cne 'example') { throw 'Valid sealed state rejected.' }
    [IO.File]::WriteAllText($testState, '{"schema":"fixture","integrity":"bad"}')
    $rejected = $false
    try { Read-SealedSupervisor $testNode $testState | Out-Null } catch { $rejected = $true }
    if (-not $rejected) { throw 'Corrupt sealed state accepted.' }
    [pscustomobject]@{status='SELF_TEST_PASS';cases=$tests.Count+7} | ConvertTo-Json -Compress
    exit 0
}
if (-not [IO.Path]::IsPathRooted($WindowPath) -or -not [IO.Path]::IsPathRooted($AuthorizationPath) -or -not [IO.Path]::IsPathRooted($JobPath) -or
    $ExpectedWindowSha256 -cnotmatch '^[a-f0-9]{64}$' -or $ExpectedAuthorizationSha256 -cnotmatch '^[a-f0-9]{64}$' -or
    $ExpectedJobSha256 -cnotmatch '^[a-f0-9]{64}$') { throw 'Expected absolute paths and lowercase SHA-256 hashes.' }
$windowFile = [IO.Path]::GetFullPath($WindowPath)
$master = Split-Path -Parent $windowFile
$jobFile = [IO.Path]::GetFullPath($JobPath)
$authorizationFile = [IO.Path]::GetFullPath($AuthorizationPath)
$runRoot = Join-Path $master 'generalization-loop-v4-recovery'
if (-not $master.StartsWith($scratch.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase) -or
    [IO.Path]::GetFileName($windowFile) -ine 'compute-window.json' -or
    $authorizationFile -ine [IO.Path]::GetFullPath((Join-Path $master 'owner-training-direction.json')) -or
    $jobFile -ine [IO.Path]::GetFullPath((Join-Path $runRoot 'job.json'))) { throw 'Invalid master or loop job location.' }
foreach ($item in @($master,$windowFile,$authorizationFile,$runRoot,$jobFile)) {
    Assert-PhysicalScratchPath $item
}
$mutex = New-Object Threading.Mutex($false, ('Local\LIFELINE-PV-GENERALIZATION-V3-LOGIN-' + $ExpectedWindowSha256.Substring(0,16)))
$owns = $false
try {
    try { $owns = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $owns = $true }
    if (-not $owns) { throw 'Another followup login guard is checking this window.' }
    if ((Get-PinnedFileSha256 $windowFile) -ne $ExpectedWindowSha256 -or
        (Get-PinnedFileSha256 $authorizationFile) -ne $ExpectedAuthorizationSha256 -or
        (Get-PinnedFileSha256 $jobFile) -ne $ExpectedJobSha256) { throw 'Window or job SHA-256 mismatch.' }
    $window = Get-Content -LiteralPath $windowFile -Raw -Encoding UTF8 | ConvertFrom-Json
    $start = [long]$window.start_epoch_ms; $deadline = [long]$window.deadline_epoch_ms; $wall = [long]$window.max_wall_ms
    $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    if ($window.schema -ne 'lifeline-authorized-compute-window-v1' -or $window.scope -cne 'native-pv-generalization-v3' -or
        $start -gt $now -or $wall -le 0 -or $wall -gt 36000000 -or $deadline -ne ($start+$wall)) { throw 'Invalid authorized window.' }
    $authorization = Get-Content -LiteralPath $authorizationFile -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($authorization.schema -ne 'lifeline-owner-training-direction-v1' -or $authorization.parent_window_sha256 -cne $ExpectedWindowSha256 -or
        [long]$authorization.master_start_epoch_ms -ne $start -or [long]$authorization.absolute_deadline_epoch_ms -ne $deadline -or
        $authorization.training_allowed -ne $true -or $authorization.publication_allowed -ne $false -or $authorization.paid_compute_allowed -ne $false) { throw 'Invalid owner training direction.' }
    $job = Get-Content -LiteralPath $jobFile -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($job.schema -ne 'lifeline-supervised-job-v1' -or [long]$job.absolute_deadline_epoch_ms -ne $deadline -or
        [IO.Path]::GetFullPath($job.run_root) -ine [IO.Path]::GetFullPath($runRoot) -or
        [IO.Path]::GetFullPath($job.cwd) -ine $repo -or $job.command.Count -ne 6 -or
        [IO.Path]::GetFullPath($job.command[1]) -ine $loopPath -or
        $job.command[2] -cne '--config' -or $job.command[4] -cne '--config-sha256' -or
        [string]$job.command[5] -cnotmatch '^[a-f0-9]{64}$' -or
        -not @($job.identity_files | Where-Object { [IO.Path]::GetFullPath($_) -ieq $windowFile }).Count -or
        -not @($job.identity_files | Where-Object { [IO.Path]::GetFullPath($_) -ieq $authorizationFile }).Count) { throw 'Invalid loop job, authorization binding or deadline.' }
    $node = [string]$job.command[0]
    if (-not [IO.Path]::IsPathRooted($node) -or -not (Test-Path -LiteralPath $node -PathType Leaf)) { throw 'Pinned Node executable unavailable.' }
    $loopConfigFile = [IO.Path]::GetFullPath([string]$job.command[3])
    Assert-PhysicalScratchPath $loopConfigFile
    if ($loopConfigFile -ine [IO.Path]::GetFullPath((Join-Path $runRoot 'config.json')) -or
        (Get-PinnedFileSha256 $loopConfigFile) -cne [string]$job.command[5] -or
        -not @($job.identity_files | Where-Object { [IO.Path]::GetFullPath($_) -ieq $loopConfigFile }).Count -or
        -not @($job.identity_files | Where-Object { [IO.Path]::GetFullPath($_) -ieq $loopPath }).Count) { throw 'Invalid loop config binding.' }
    $loopConfig = Get-Content -LiteralPath $loopConfigFile -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($loopConfig.schema -cne 'lifeline-native-selfplay-loop-v4' -or
        [IO.Path]::GetFullPath($loopConfig.runRoot) -ine [IO.Path]::GetFullPath($runRoot) -or
        [IO.Path]::GetFullPath($loopConfig.windowPath) -ine $windowFile -or $loopConfig.windowSha256 -cne $ExpectedWindowSha256 -or
        [IO.Path]::GetFullPath($loopConfig.authorizationPath) -ine $authorizationFile -or $loopConfig.authorizationSha256 -cne $ExpectedAuthorizationSha256) { throw 'Loop config grant mismatch.' }
    Test-LoopSourcePins $node $loopConfigFile
    $supervisor = Read-SealedSupervisor $node (Join-Path $runRoot 'supervisor-state.json')
    $progress = Read-SealedSupervisor $node (Join-Path $runRoot 'cycle-checkpoint.json')
    if ($supervisor.schema -cne 'lifeline-supervisor-state-v1' -or
        $progress.schema -cne 'lifeline-native-selfplay-cycle-state-v4') { throw 'Unexpected supervisor or cycle state schema.' }
    if ((Get-SupervisorIdentity $node $jobFile) -cne $supervisor.identity) { throw 'Supervisor source, runtime or job identity changed.' }
    $supervisorStateHash = Get-PinnedFileSha256 (Join-Path $runRoot 'supervisor-state.json')
    $progressHash = Get-PinnedFileSha256 (Join-Path $runRoot 'cycle-checkpoint.json')
    $effectiveDeadline = [long]$supervisor.deadline_epoch_ms
    if ($effectiveDeadline -le $start -or $effectiveDeadline -gt $deadline -or -not $progress.identity -or
        ($supervisor.worker_identity -and $supervisor.worker_identity -ne $progress.identity)) { throw 'Supervisor deadline or worker identity mismatch.' }
    $marker = (Test-Path -LiteralPath (Join-Path $runRoot 'PAUSE')) -or (Test-Path -LiteralPath (Join-Path $runRoot 'STOP'))
    $childRoot = $null
    $childStateHash = $null
    if ($progress.active_job) {
        $childJob = [IO.Path]::GetFullPath([string]$progress.active_job)
        if (-not $childJob.StartsWith(([IO.Path]::GetFullPath($runRoot).TrimEnd('\')+'\'),[StringComparison]::OrdinalIgnoreCase) -or
            [IO.Path]::GetFileName($childJob) -ine 'job.json') { throw 'Unexpected active child job.' }
        $childRoot = Split-Path -Parent $childJob
        Assert-PhysicalScratchPath $childJob
        if ((Test-Path -LiteralPath (Join-Path $childRoot 'PAUSE')) -or (Test-Path -LiteralPath (Join-Path $childRoot 'STOP'))) { $marker = $true }
        $childState = Join-Path $childRoot 'supervisor-state.json'
        if (Test-Path -LiteralPath $childState -PathType Leaf) {
            $child = Read-SealedSupervisor $node $childState
            if ($child.schema -cne 'lifeline-supervisor-state-v1' -or (Get-SupervisorIdentity $node $childJob) -cne $child.identity -or
                [long]$child.deadline_epoch_ms -gt $deadline) { throw 'Child identity or deadline mismatch.' }
            $childStateHash = Get-PinnedFileSha256 $childState
            if ($child.status -in @('PAUSED','STOPPED','INTERRUPTED','FATAL','FAILED','DATA_INCOMPLETE','RETRY_EXHAUSTED','BUDGET_EXHAUSTED')) { $marker = $true }
        }
    }
    $live = Find-LiveSupervisor $jobFile
    $decision = Get-Decision ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()) $effectiveDeadline $supervisor.status $progress.status $marker $live
    if ($CheckOnly -or $decision -ne 'RECOVERABLE') {
        [pscustomobject]@{status=$decision;check_only=[bool]$CheckOnly;job=$jobFile;job_sha256=$ExpectedJobSha256;
            supervisor_status=$supervisor.status;progress_status=$progress.status;live_supervisor=$live;deadline_epoch_ms=$effectiveDeadline;master_deadline_epoch_ms=$deadline} | ConvertTo-Json -Compress
        exit 0
    }
    if ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() -ge $effectiveDeadline -or
        (Test-Path -LiteralPath (Join-Path $runRoot 'PAUSE')) -or (Test-Path -LiteralPath (Join-Path $runRoot 'STOP')) -or
        ($childRoot -and ((Test-Path -LiteralPath (Join-Path $childRoot 'PAUSE')) -or (Test-Path -LiteralPath (Join-Path $childRoot 'STOP')))) -or
        (Find-LiveSupervisor $jobFile) -or
        (Get-PinnedFileSha256 $windowFile) -ne $ExpectedWindowSha256 -or
        (Get-PinnedFileSha256 $authorizationFile) -ne $ExpectedAuthorizationSha256 -or
        (Get-PinnedFileSha256 $jobFile) -ne $ExpectedJobSha256 -or
        (Get-PinnedFileSha256 $loopConfigFile) -cne [string]$job.command[5] -or
        (Get-PinnedFileSha256 (Join-Path $runRoot 'supervisor-state.json')) -cne $supervisorStateHash -or
        (Get-PinnedFileSha256 (Join-Path $runRoot 'cycle-checkpoint.json')) -cne $progressHash -or
        ($childStateHash -and (Get-PinnedFileSha256 $childState) -cne $childStateHash) -or
        (Get-SupervisorIdentity $node $jobFile) -cne $supervisor.identity) { throw 'Recovery preconditions changed before launch.' }
    Test-LoopSourcePins $node $loopConfigFile
    $arguments = '"' + $supervisorPath + '" --job "' + $jobFile + '"'
    $child = Start-Process -FilePath $node -ArgumentList $arguments -WorkingDirectory $repo -WindowStyle Hidden -PassThru
    [pscustomobject]@{status='STARTED_UNVERIFIED';supervisor_pid=$child.Id;deadline_epoch_ms=$effectiveDeadline;master_deadline_epoch_ms=$deadline} | ConvertTo-Json -Compress
} finally {
    if ($owns) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
