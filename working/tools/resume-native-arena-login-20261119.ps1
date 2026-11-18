[CmdletBinding()]
param([string]$JobPath, [string]$ExpectedJobSha256, [switch]$CheckOnly, [switch]$SelfTest)

# AtLogOn guard for one explicitly pinned arena job in the original window.
$ErrorActionPreference = 'Stop'
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$allowedRoot = [IO.Path]::GetFullPath((Join-Path $repo 'working/tmp/high-level-ai-20261117/native-search-joint-10h-1794998400277'))
$deadline = [long]1795034400277
$supervisorPath = Join-Path $repo 'web/tools/supervise-three-player-job.mjs'
$arenaPath = Join-Path $repo 'web/tools/run-ai-baseline-arena-20261117.mjs'

function Get-Decision([long]$Now, [string]$SupervisorStatus, [string]$ProgressStatus,
                      [bool]$Marker, [bool]$Live) {
    if ($Now -ge $deadline) { return 'BLOCKED_DEADLINE' }
    if ($Marker) { return 'BLOCKED_USER_MARKER' }
    if ($SupervisorStatus -notin @('RUNNING','PREPARED','INTERRUPTED')) { return 'BLOCKED_SUPERVISOR_STATUS' }
    if ($ProgressStatus -notin @('RUNNING','YIELDED')) { return 'BLOCKED_PROGRESS_STATUS' }
    if ($Live) { return 'BLOCKED_SUPERVISOR_LIVE' }
    return 'RECOVERABLE'
}
if ($SelfTest) {
    $tests = @(
        @{ want='RECOVERABLE'; now=$deadline-1; ss='RUNNING'; ps='RUNNING'; marker=$false; live=$false },
        @{ want='BLOCKED_DEADLINE'; now=$deadline; ss='RUNNING'; ps='RUNNING'; marker=$false; live=$false },
        @{ want='BLOCKED_USER_MARKER'; now=$deadline-1; ss='RUNNING'; ps='RUNNING'; marker=$true; live=$false },
        @{ want='BLOCKED_SUPERVISOR_LIVE'; now=$deadline-1; ss='RUNNING'; ps='RUNNING'; marker=$false; live=$true }
    )
    foreach ($s in @('PAUSED','STOPPED','COMPLETE','FATAL','FAILED','RETRY_EXHAUSTED','BUDGET_EXHAUSTED','DATA_INCOMPLETE')) {
        $tests += @{ want='BLOCKED_SUPERVISOR_STATUS'; now=$deadline-1; ss=$s; ps='RUNNING'; marker=$false; live=$false }
    }
    foreach ($s in @('PAUSED','STOPPED','COMPLETE','FATAL','FAILED','RETRY_EXHAUSTED','NO_LABEL_INCOMPLETE_SEARCH')) {
        $tests += @{ want='BLOCKED_PROGRESS_STATUS'; now=$deadline-1; ss='RUNNING'; ps=$s; marker=$false; live=$false }
    }
    foreach ($t in $tests) { if ((Get-Decision $t.now $t.ss $t.ps $t.marker $t.live) -ne $t.want) { throw 'Guard condition self-test failed.' } }
    [pscustomobject]@{status='SELF_TEST_PASS';cases=$tests.Count} | ConvertTo-Json -Compress
    exit 0
}
function Read-SealedSupervisor([string]$Node, [string]$Path) {
    $script = "const fs=require('node:fs'),c=require('node:crypto');try{const x=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));const {integrity,...b}=x;const h=c.createHash('sha256').update(JSON.stringify(b)).digest('hex');if(!/^[a-f0-9]{64}$/.test(integrity)||h!==integrity)process.exit(2);process.stdout.write(JSON.stringify({status:b.status,identity:b.identity,worker_identity:b.worker_identity,deadline_epoch_ms:b.deadline_epoch_ms}));}catch(e){process.exit(3)}"
    $output = & $Node '-e' $script $Path
    if ($LASTEXITCODE -ne 0) { throw 'Supervisor state is missing, invalid or unsealed.' }
    return ($output | ConvertFrom-Json)
}
function Find-LiveSupervisor([string]$Path) {
    foreach ($p in @(Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction Stop)) {
        $line = [string]$p.CommandLine
        if ($line.IndexOf('supervise-three-player-job.mjs',[StringComparison]::OrdinalIgnoreCase) -ge 0 -and
            $line.IndexOf($Path,[StringComparison]::OrdinalIgnoreCase) -ge 0) { return $true }
    }
    return $false
}
if (-not [IO.Path]::IsPathRooted($JobPath) -or $ExpectedJobSha256 -notmatch '^[a-f0-9]{64}$') { throw 'Expected absolute job and lowercase SHA-256.' }
$jobFile = [IO.Path]::GetFullPath($JobPath)
$prefix = $allowedRoot.TrimEnd('\') + '\'
if (-not $jobFile.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase) -or [IO.Path]::GetFileName($jobFile) -ine 'job.json') { throw 'Job is outside the authorized window root.' }
$runRoot = Split-Path -Parent $jobFile
$mutex = New-Object Threading.Mutex($false, 'Local\LIFELINE-ARENA-LOGIN-1794998400277')
$owns = $false
try {
    try { $owns = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $owns = $true }
    if (-not $owns) { throw 'Another arena login guard is checking a job.' }
    if ((Get-FileHash -LiteralPath $jobFile -Algorithm SHA256).Hash.ToLowerInvariant() -ne $ExpectedJobSha256) { throw 'Job SHA-256 mismatch.' }
    $job = Get-Content -LiteralPath $jobFile -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($job.schema -ne 'lifeline-supervised-job-v1' -or [long]$job.absolute_deadline_epoch_ms -ne $deadline -or
        [IO.Path]::GetFullPath($job.run_root) -ine [IO.Path]::GetFullPath($runRoot) -or
        [IO.Path]::GetFullPath($job.cwd) -ine $repo -or $job.command.Count -lt 2 -or
        [IO.Path]::GetFullPath($job.command[1]) -ine [IO.Path]::GetFullPath($arenaPath)) { throw 'Invalid arena job, scope, or deadline.' }
    $node = [string]$job.command[0]
    if (-not [IO.Path]::IsPathRooted($node) -or -not (Test-Path -LiteralPath $node -PathType Leaf)) { throw 'Pinned Node executable unavailable.' }
    $supervisor = Read-SealedSupervisor $node (Join-Path $runRoot 'supervisor-state.json')
    $progress = Get-Content -LiteralPath (Join-Path $runRoot 'progress.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    if ([long]$supervisor.deadline_epoch_ms -ne $deadline -or -not $progress.identity -or
        ($supervisor.worker_identity -and $supervisor.worker_identity -ne $progress.identity)) { throw 'Supervisor deadline or worker identity mismatch.' }
    $marker = (Test-Path -LiteralPath (Join-Path $runRoot 'PAUSE')) -or (Test-Path -LiteralPath (Join-Path $runRoot 'STOP'))
    $live = Find-LiveSupervisor $jobFile
    $decision = Get-Decision ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()) $supervisor.status $progress.status $marker $live
    if ($CheckOnly -or $decision -ne 'RECOVERABLE') {
        [pscustomobject]@{status=$decision;check_only=[bool]$CheckOnly;job=$jobFile;job_sha256=$ExpectedJobSha256;
            supervisor_status=$supervisor.status;progress_status=$progress.status;live_supervisor=$live;deadline_epoch_ms=$deadline} | ConvertTo-Json -Compress
        exit 0
    }
    if ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() -ge $deadline -or
        (Test-Path -LiteralPath (Join-Path $runRoot 'PAUSE')) -or (Test-Path -LiteralPath (Join-Path $runRoot 'STOP')) -or
        (Find-LiveSupervisor $jobFile)) { throw 'Recovery preconditions changed before launch.' }
    $arguments = '"' + $supervisorPath + '" --job "' + $jobFile + '" --resume'
    $child = Start-Process -FilePath $node -ArgumentList $arguments -WorkingDirectory $repo -WindowStyle Hidden -PassThru
    [pscustomobject]@{status='STARTED_UNVERIFIED';supervisor_pid=$child.Id;deadline_epoch_ms=$deadline} | ConvertTo-Json -Compress
} finally {
    if ($owns) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
