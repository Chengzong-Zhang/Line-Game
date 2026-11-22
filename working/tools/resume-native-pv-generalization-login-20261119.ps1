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
$supervisorPath = [IO.Path]::GetFullPath((Join-Path $repo 'web/tools/supervise-three-player-job.mjs'))
$loopPath = [IO.Path]::GetFullPath((Join-Path $repo 'web/tools/run-native-selfplay-loop-v2.mjs'))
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
    return $lineNorm -imatch '(^|[\s"''])[^\s"'']*supervise-three-player-job\.mjs(?=$|[\s"''])' -and
           $lineNorm -imatch ("(^|[\s`"'])" + $target + "(?=$|[\s`"'])")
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
    if (-not (Test-SupervisorLine 'node C:\tools\supervise-three-player-job.mjs --job "C:\fixture\screen\job.json"' $target) -or
        (Test-SupervisorLine 'node C:\tools\supervise-three-player-job.mjs --job "C:\fixture\screen\job.json2"' $target) -or
        (Test-SupervisorLine 'node C:\tools\unrelated.mjs --job "C:\fixture\screen\job.json"' $target)) { throw 'Command-line self-test failed.' }
    [pscustomobject]@{status='SELF_TEST_PASS';cases=$tests.Count+3} | ConvertTo-Json -Compress
    exit 0
}
function Read-SealedSupervisor([string]$Node, [string]$Path) {
    $script = "const fs=require('node:fs'),c=require('node:crypto');try{const x=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));const {integrity,...b}=x;const h=c.createHash('sha256').update(JSON.stringify(b)).digest('hex');if(!/^[a-f0-9]{64}$/.test(integrity)||h!==integrity)process.exit(2);process.stdout.write(JSON.stringify({status:b.status,identity:b.identity,worker_identity:b.worker_identity,deadline_epoch_ms:b.deadline_epoch_ms,active_job:b.active_job}));}catch(e){process.exit(3)}"
    $output = & $Node '-e' $script $Path
    if ($LASTEXITCODE -ne 0) { throw 'Supervisor state is missing, invalid or unsealed.' }
    return ($output | ConvertFrom-Json)
}
function Find-LiveSupervisor([string]$Path) {
    foreach ($p in @(Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction Stop)) {
        if (Test-SupervisorLine ([string]$p.CommandLine) $Path) { return $true }
    }
    return $false
}
if (-not [IO.Path]::IsPathRooted($WindowPath) -or -not [IO.Path]::IsPathRooted($AuthorizationPath) -or -not [IO.Path]::IsPathRooted($JobPath) -or
    $ExpectedWindowSha256 -cnotmatch '^[a-f0-9]{64}$' -or $ExpectedAuthorizationSha256 -cnotmatch '^[a-f0-9]{64}$' -or
    $ExpectedJobSha256 -cnotmatch '^[a-f0-9]{64}$') { throw 'Expected absolute paths and lowercase SHA-256 hashes.' }
$windowFile = [IO.Path]::GetFullPath($WindowPath)
$master = Split-Path -Parent $windowFile
$jobFile = [IO.Path]::GetFullPath($JobPath)
$authorizationFile = [IO.Path]::GetFullPath($AuthorizationPath)
$runRoot = Join-Path $master 'generalization-loop-v2'
if (-not $master.StartsWith($scratch.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase) -or
    [IO.Path]::GetFileName($windowFile) -ine 'compute-window.json' -or
    $authorizationFile -ine [IO.Path]::GetFullPath((Join-Path $master 'owner-training-direction.json')) -or
    $jobFile -ine [IO.Path]::GetFullPath((Join-Path $runRoot 'job.json'))) { throw 'Invalid master or loop job location.' }
foreach ($item in @($master,$windowFile,$authorizationFile,$runRoot,$jobFile)) {
    if (((Get-Item -LiteralPath $item -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'Reparse points are not accepted in master/screen paths.' }
}
$mutex = New-Object Threading.Mutex($false, ('Local\LIFELINE-PV-GENERALIZATION-LOGIN-' + $ExpectedWindowSha256.Substring(0,16)))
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
    if ($window.schema -ne 'lifeline-authorized-compute-window-v1' -or $window.scope -cnotmatch '(^|[^a-z0-9-])native-pv-followup-screen($|[^a-z0-9-])' -or
        $start -eq 1794998400277 -or $start -gt $now -or $wall -le 0 -or $wall -gt 36000000 -or $deadline -ne ($start+$wall)) { throw 'Invalid authorized window.' }
    $authorization = Get-Content -LiteralPath $authorizationFile -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($authorization.schema -ne 'lifeline-owner-training-direction-v1' -or $authorization.parent_window_sha256 -cne $ExpectedWindowSha256 -or
        [long]$authorization.master_start_epoch_ms -ne $start -or [long]$authorization.absolute_deadline_epoch_ms -ne $deadline -or
        $authorization.training_allowed -ne $true -or $authorization.publication_allowed -ne $false -or $authorization.paid_compute_allowed -ne $false) { throw 'Invalid owner training direction.' }
    $job = Get-Content -LiteralPath $jobFile -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($job.schema -ne 'lifeline-supervised-job-v1' -or [long]$job.absolute_deadline_epoch_ms -ne $deadline -or
        [IO.Path]::GetFullPath($job.run_root) -ine [IO.Path]::GetFullPath($runRoot) -or
        [IO.Path]::GetFullPath($job.cwd) -ine $repo -or $job.command.Count -lt 2 -or
        [IO.Path]::GetFullPath($job.command[1]) -ine $loopPath -or
        -not @($job.identity_files | Where-Object { [IO.Path]::GetFullPath($_) -ieq $windowFile }).Count -or
        -not @($job.identity_files | Where-Object { [IO.Path]::GetFullPath($_) -ieq $authorizationFile }).Count) { throw 'Invalid loop job, authorization binding or deadline.' }
    $node = [string]$job.command[0]
    if (-not [IO.Path]::IsPathRooted($node) -or -not (Test-Path -LiteralPath $node -PathType Leaf)) { throw 'Pinned Node executable unavailable.' }
    $supervisor = Read-SealedSupervisor $node (Join-Path $runRoot 'supervisor-state.json')
    $progress = Read-SealedSupervisor $node (Join-Path $runRoot 'cycle-checkpoint.json')
    $effectiveDeadline = [long]$supervisor.deadline_epoch_ms
    if ($effectiveDeadline -le $start -or $effectiveDeadline -gt $deadline -or -not $progress.identity -or
        ($supervisor.worker_identity -and $supervisor.worker_identity -ne $progress.identity)) { throw 'Supervisor deadline or worker identity mismatch.' }
    $marker = (Test-Path -LiteralPath (Join-Path $runRoot 'PAUSE')) -or (Test-Path -LiteralPath (Join-Path $runRoot 'STOP'))
    $childRoot = $null
    if ($progress.active_job) {
        $childJob = [IO.Path]::GetFullPath([string]$progress.active_job)
        if (-not $childJob.StartsWith(([IO.Path]::GetFullPath($runRoot).TrimEnd('\')+'\'),[StringComparison]::OrdinalIgnoreCase) -or
            [IO.Path]::GetFileName($childJob) -ine 'job.json') { throw 'Unexpected active child job.' }
        $childRoot = Split-Path -Parent $childJob
        if ((Test-Path -LiteralPath (Join-Path $childRoot 'PAUSE')) -or (Test-Path -LiteralPath (Join-Path $childRoot 'STOP'))) { $marker = $true }
        $childState = Join-Path $childRoot 'supervisor-state.json'
        if (Test-Path -LiteralPath $childState -PathType Leaf) {
            $child = Read-SealedSupervisor $node $childState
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
        (Get-PinnedFileSha256 $jobFile) -ne $ExpectedJobSha256) { throw 'Recovery preconditions changed before launch.' }
    $arguments = '"' + $supervisorPath + '" --job "' + $jobFile + '"'
    $child = Start-Process -FilePath $node -ArgumentList $arguments -WorkingDirectory $repo -WindowStyle Hidden -PassThru
    [pscustomobject]@{status='STARTED_UNVERIFIED';supervisor_pid=$child.Id;deadline_epoch_ms=$effectiveDeadline;master_deadline_epoch_ms=$deadline} | ConvertTo-Json -Compress
} finally {
    if ($owns) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
