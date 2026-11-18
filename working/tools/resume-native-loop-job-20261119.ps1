[CmdletBinding()]
param([string]$JobPath, [string]$ExpectedJobSha256, [switch]$CheckOnly, [switch]$SelfTest)

# Resume a pinned loop job only; no marker-clearing implicit resume.
$ErrorActionPreference = 'Stop'
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$allowedRoot = [IO.Path]::GetFullPath((Join-Path $repo 'working/tmp/high-level-ai-20261117/native-search-joint-10h-1794998400277'))
$deadline = [long]1795034400277
$supervisorPath = Join-Path $repo 'web/tools/supervise-three-player-job.mjs'
$loopPath = [IO.Path]::GetFullPath((Join-Path $repo 'web/tools/run-native-selfplay-loop-v1.mjs'))

function Get-Decision([long]$Now, [string]$SupervisorStatus, [string]$CycleStatus,
                      [bool]$Marker, [bool]$Live) {
    if ($Now -ge $deadline) { return 'BLOCKED_DEADLINE' }
    if ($Marker) { return 'BLOCKED_USER_MARKER' }
    if ($SupervisorStatus -notin @('RUNNING', 'PREPARED')) { return 'BLOCKED_SUPERVISOR_STATUS' }
    if ($CycleStatus -ne 'RUNNING') { return 'BLOCKED_CYCLE_STATUS' }
    if ($Live) { return 'BLOCKED_SUPERVISOR_LIVE' }
    return 'RECOVERABLE'
}

if ($SelfTest) {
    $tests = @(
        @{ want='RECOVERABLE'; now=$deadline-1; ss='RUNNING'; cs='RUNNING'; marker=$false; live=$false },
        @{ want='BLOCKED_DEADLINE'; now=$deadline; ss='RUNNING'; cs='RUNNING'; marker=$false; live=$false },
        @{ want='BLOCKED_USER_MARKER'; now=$deadline-1; ss='RUNNING'; cs='RUNNING'; marker=$true; live=$false },
        @{ want='BLOCKED_SUPERVISOR_LIVE'; now=$deadline-1; ss='RUNNING'; cs='RUNNING'; marker=$false; live=$true }
    )
    foreach ($status in @('PAUSED','STOPPED','COMPLETE','FATAL','RETRY_EXHAUSTED','BUDGET_EXHAUSTED','INTERRUPTED')) {
        $tests += @{ want='BLOCKED_SUPERVISOR_STATUS'; now=$deadline-1; ss=$status; cs='RUNNING'; marker=$false; live=$false }
    }
    foreach ($status in @('PAUSED','STOPPED','COMPLETE','FATAL','RETRY_EXHAUSTED','PAUSING','STOPPING','YIELDED_DEADLINE')) {
        $tests += @{ want='BLOCKED_CYCLE_STATUS'; now=$deadline-1; ss='RUNNING'; cs=$status; marker=$false; live=$false }
    }
    foreach ($t in $tests) {
        $got = Get-Decision $t.now $t.ss $t.cs $t.marker $t.live
        if ($got -ne $t.want) { throw "Guard self-test failed: expected $($t.want), got $got" }
    }
    [pscustomobject]@{ status='SELF_TEST_PASS'; cases=$tests.Count } | ConvertTo-Json -Compress
    exit 0
}

if (-not [IO.Path]::IsPathRooted($JobPath) -or $ExpectedJobSha256 -cnotmatch '^[a-f0-9]{64}$') { throw 'Expected absolute job and lowercase SHA-256.' }
$jobPath = [IO.Path]::GetFullPath($JobPath)
$prefix = $allowedRoot.TrimEnd('\') + '\'
if (-not $jobPath.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase) -or
    [IO.Path]::GetFileName($jobPath) -ine 'job.json') { throw 'Job is outside the authorized window root.' }
$expectedJobHash = $ExpectedJobSha256
$runRoot = Split-Path -Parent $jobPath

function Read-SealedState([string]$Node, [string]$Path) {
    # Reproduce the Node supervisor's JSON.stringify seal exactly, not PS JSON formatting.
    $script = "const fs=require('node:fs'),c=require('node:crypto');try{const x=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));const {integrity,...b}=x;const h=c.createHash('sha256').update(JSON.stringify(b)).digest('hex');if(!/^[a-f0-9]{64}$/.test(integrity)||h!==integrity)process.exit(2);process.stdout.write(JSON.stringify({status:b.status,identity:b.identity,worker_identity:b.worker_identity,deadline_epoch_ms:b.deadline_epoch_ms,active_job:b.active_job}));}catch(e){process.exit(3)}"
    $output = & $Node '-e' $script $Path
    if ($LASTEXITCODE -ne 0) { throw "Invalid or unreadable sealed state: $Path" }
    return ($output | ConvertFrom-Json)
}

function Find-LiveSupervisor([string]$Path) {
    # CIM failures are errors, not evidence that no process exists.
    $all = @(Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction Stop)
    foreach ($p in $all) {
        $line = [string]$p.CommandLine
        if ($line.IndexOf('supervise-three-player-job.mjs', [StringComparison]::OrdinalIgnoreCase) -ge 0 -and
            $line.IndexOf($Path, [StringComparison]::OrdinalIgnoreCase) -ge 0) { return $true }
    }
    return $false
}

$mutex = New-Object Threading.Mutex($false, 'Local\LIFELINE-LOGIN-1794998400277')
$ownsMutex = $false
try {
    try { $ownsMutex = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $ownsMutex = $true }
    if (-not $ownsMutex) { throw 'Another login recovery guard is already checking this job.' }
    if ((Get-FileHash -LiteralPath $jobPath -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expectedJobHash) { throw 'Job hash mismatch.' }
    $job = Get-Content -LiteralPath $jobPath -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($job.schema -ne 'lifeline-supervised-job-v1' -or [long]$job.absolute_deadline_epoch_ms -ne $deadline -or
        [IO.Path]::GetFullPath($job.run_root) -ine [IO.Path]::GetFullPath($runRoot) -or
        [IO.Path]::GetFullPath($job.cwd) -ine $repo -or $job.command.Count -lt 2 -or
        [IO.Path]::GetFullPath($job.command[1]) -ine $loopPath) { throw 'Loop job scope, entry or deadline mismatch.' }
    $node = [string]$job.command[0]
    if (-not [IO.Path]::IsPathRooted($node) -or -not (Test-Path -LiteralPath $node -PathType Leaf)) { throw 'Pinned Node executable unavailable.' }
    $supervisor = Read-SealedState $node (Join-Path $runRoot 'supervisor-state.json')
    $cycle = Read-SealedState $node (Join-Path $runRoot 'cycle-checkpoint.json')
    if ([long]$supervisor.deadline_epoch_ms -ne $deadline -or -not $cycle.identity -or
        ($supervisor.worker_identity -and $supervisor.worker_identity -ne $cycle.identity)) { throw 'Supervisor deadline or cycle identity mismatch.' }
    $marker = (Test-Path -LiteralPath (Join-Path $runRoot 'PAUSE')) -or (Test-Path -LiteralPath (Join-Path $runRoot 'STOP'))
    $childBlocked = $false
    if ($cycle.active_job) {
        $childJob = [IO.Path]::GetFullPath([string]$cycle.active_job)
        $prefix = [IO.Path]::GetFullPath($runRoot).TrimEnd('\') + '\'
        if (-not $childJob.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase) -or
            [IO.Path]::GetFileName($childJob) -ine 'job.json') { throw 'Unexpected active child job.' }
        $childRoot = Split-Path -Parent $childJob
        $childBlocked = (Test-Path -LiteralPath (Join-Path $childRoot 'PAUSE')) -or (Test-Path -LiteralPath (Join-Path $childRoot 'STOP'))
        $childStatePath = Join-Path $childRoot 'supervisor-state.json'
        if (Test-Path -LiteralPath $childStatePath -PathType Leaf) {
            $childState = Read-SealedState $node $childStatePath
            if ($childState.status -in @('PAUSED','STOPPED','FATAL','FAILED','DATA_INCOMPLETE','RETRY_EXHAUSTED','BUDGET_EXHAUSTED')) { $childBlocked = $true }
        }
    }
    $live = Find-LiveSupervisor $jobPath
    $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $decision = Get-Decision $now $supervisor.status $cycle.status $marker $live
    if ($childBlocked -and $decision -eq 'RECOVERABLE') { $decision = 'BLOCKED_CHILD_MARKER_OR_STATUS' }
    if ($CheckOnly -or $decision -ne 'RECOVERABLE') {
        [pscustomobject]@{ status=$decision; check_only=[bool]$CheckOnly; supervisor_status=$supervisor.status;
            cycle_status=$cycle.status; live_supervisor=$live; deadline_epoch_ms=$deadline; job_sha256=$expectedJobHash } | ConvertTo-Json -Compress
        exit 0
    }
    # The supervisor itself owns its lease and frozen identity; recheck user controls immediately before launching.
    if ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() -ge $deadline -or
        (Test-Path -LiteralPath (Join-Path $runRoot 'PAUSE')) -or (Test-Path -LiteralPath (Join-Path $runRoot 'STOP')) -or
        (Find-LiveSupervisor $jobPath)) { throw 'Recovery preconditions changed before launch.' }
    if ($cycle.active_job) {
        $childRoot = Split-Path -Parent ([IO.Path]::GetFullPath([string]$cycle.active_job))
        if ((Test-Path -LiteralPath (Join-Path $childRoot 'PAUSE')) -or (Test-Path -LiteralPath (Join-Path $childRoot 'STOP'))) {
            throw 'Child user control changed before launch.'
        }
    }
    # No --resume: automatic recovery never clears user PAUSE/STOP. A cleanly
    # INTERRUPTED, PAUSED or STOPPED run requires deliberate manual action.
    $arguments = '"' + $supervisorPath + '" --job "' + $jobPath + '"'
    $child = Start-Process -FilePath $node -ArgumentList $arguments -WorkingDirectory $repo -WindowStyle Hidden -PassThru
    [pscustomobject]@{ status='STARTED_UNVERIFIED'; supervisor_pid=$child.Id; deadline_epoch_ms=$deadline } | ConvertTo-Json -Compress
} finally {
    if ($ownsMutex) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
