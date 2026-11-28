param(
    [Parameter(Mandatory=$true)][string]$NodePath,
    [Parameter(Mandatory=$true)][string]$EntryPath,
    [Parameter(Mandatory=$true)][string]$RepoRoot,
    [Parameter(Mandatory=$true)][string]$RunRoot,
    [Parameter(Mandatory=$true)][string]$RequestPath,
    [Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{64}$')][string]$LaunchToken,
    [Parameter(Mandatory=$true)][long]$OriginEpochMs,
    [Parameter(Mandatory=$true)][long]$OriginTimestamp,
    [Parameter(Mandatory=$true)][long]$TimestampFrequency,
    [Parameter(Mandatory=$true)][ValidateRange(1,6000)][int]$TotalRemainingMs,
    [Parameter(Mandatory=$true)][ValidateSet(6000)][int]$TotalMs,
    [Parameter(Mandatory=$true)][ValidateSet('normal','stress','before-resume','host-death')][string]$Mode,
    [Parameter(Mandatory=$true)][string]$Out
)
# A separate observer must already hold this process and arm its original +5s kill.
# Reading, hashing, Add-Type and startup all consume the observer's original clock.
$ErrorActionPreference = 'Stop'
$runMutex = $null
$runMutexHeld = $false
$duplicate = $false
$enteredGuardian = $false
function Elapsed-Ms { return ([Diagnostics.Stopwatch]::GetTimestamp() - $OriginTimestamp) * 1000.0 / [Diagnostics.Stopwatch]::Frequency }
function Assert-BeforeStop {
    if ((Elapsed-Ms) -ge 2000) { throw 'Original STOP threshold reached before dispatch; no budget extension' }
}
function Full-Path([string]$Path) {
    if (-not [IO.Path]::IsPathFullyQualified($Path)) { throw 'All controlled paths must be absolute' }
    return [IO.Path]::GetFullPath($Path)
}
try {
    if ($PSVersionTable.PSVersion.Major -lt 7 -or -not $IsWindows) { throw 'Windows 10+ and PowerShell 7 required' }
    if ($TimestampFrequency -ne [Diagnostics.Stopwatch]::Frequency -or $OriginTimestamp -le 0 -or (Elapsed-Ms) -lt 0) { throw 'Observer QPC origin/frequency is invalid' }
    $resolvedRepo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../..')).Path
    if (-not [String]::Equals((Full-Path $RepoRoot),$resolvedRepo,[StringComparison]::OrdinalIgnoreCase)) { throw 'Repository path differs from guardian location' }
    $RepoRoot = $resolvedRepo
    $NodePath = Full-Path $NodePath
    $EntryPath = Full-Path $EntryPath
    $RunRoot = Full-Path $RunRoot
    $RequestPath = Full-Path $RequestPath
    $Out = Full-Path $Out
    # Serialize even setup failures for this canonical run; a duplicate never
    # creates a Job, writes STOP, or touches the active guardian's process tree.
    $runKey = [Text.Encoding]::UTF8.GetBytes($RunRoot.TrimEnd([IO.Path]::DirectorySeparatorChar).ToLowerInvariant())
    $runDigest = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($runKey)).ToLowerInvariant()
    $runMutex = [Threading.Mutex]::new($false,('Local\LifelineV3JobGuardian-' + $runDigest))
    try { $runMutexHeld = $runMutex.WaitOne(0) }
    catch [Threading.AbandonedMutexException] { $runMutexHeld = $true; throw 'An abandoned run lease requires separate evidence review; no dispatch' }
    if (-not $runMutexHeld) { $duplicate = $true; throw 'Another guardian owns this exact run' }
    Assert-BeforeStop
    $controlledEntry = Join-Path $RepoRoot 'web/tools/experiments/v3-cost-job-controlled-entry-v2.mjs'
    if (-not [String]::Equals($EntryPath,$controlledEntry,[StringComparison]::OrdinalIgnoreCase)) { throw 'Only the exact controlled mechanism entry is accepted' }
    if ([IO.Path]::GetFileName($NodePath) -ine 'node.exe' -or -not (Test-Path -LiteralPath $NodePath -PathType Leaf)) { throw 'Exact existing Node executable required' }
    if (-not (Test-Path -LiteralPath $RunRoot -PathType Container)) { throw 'Prepared fixture run directory required' }
    if (Test-Path -LiteralPath $Out) { throw 'Fresh guardian receipt required' }
    $request = Get-Content -LiteralPath $RequestPath -Raw | ConvertFrom-Json -AsHashtable
    if ($request.schema -ne 'lifeline-v3-cost-job-mechanism-request-v2' -or $request.fixture -ne $true -or $request.mode -ne $Mode -or $request.launchToken -cne $LaunchToken) { throw 'Controlled request identity differs' }
    foreach ($binding in @(@('nodePath',$NodePath),@('entryPath',$EntryPath),@('repoRoot',$RepoRoot),@('runRoot',$RunRoot))) {
        if (-not [String]::Equals((Full-Path $request[$binding[0]]),$binding[1],[StringComparison]::OrdinalIgnoreCase)) { throw "Request path differs: $($binding[0])" }
    }
    $expectedMembers = if ($Mode -in @('normal','before-resume')) { 1 } else { 3 }
    if ($request.expectedMembers -ne $expectedMembers) { throw 'Fixed fixture member count differs' }
    if (-not $request.sourceHashes -or $request.sourceHashes.Count -eq 0) { throw 'Frozen source identity map is required' }
    $sourcePath = Join-Path $PSScriptRoot 'v3-cost-job-guardian-v2.cs'
    foreach ($required in @($sourcePath,$PSCommandPath,$NodePath,$EntryPath)) { if (-not $request.sourceHashes.ContainsKey($required)) { throw "Source map omits controlled dependency: $required" } }
    foreach ($entry in $request.sourceHashes.GetEnumerator()) {
        Assert-BeforeStop
        if ((Full-Path $entry.Key) -ne $entry.Key -or $entry.Value -cnotmatch '^[a-f0-9]{64}$') { throw 'Invalid exact source hash entry' }
        if ((Get-FileHash -LiteralPath $entry.Key -Algorithm SHA256).Hash.ToLowerInvariant() -cne $entry.Value) { throw "Frozen mechanism source differs: $($entry.Key)" }
    }
    $requestSha = (Get-FileHash -LiteralPath $RequestPath -Algorithm SHA256).Hash.ToLowerInvariant()
    Assert-BeforeStop
    Add-Type -Path $sourcePath
    Assert-BeforeStop
    $options = [Lifeline.V3JobV2.GuardianOptions]::new()
    foreach ($property in @('NodePath','EntryPath','RepoRoot','RunRoot','RequestPath','LaunchToken','OriginEpochMs','OriginTimestamp','TimestampFrequency','TotalRemainingMs','TotalMs','Mode','Out')) { $options.$property = Get-Variable -Name $property -ValueOnly }
    $options.RequestSha256 = $requestSha
    $options.ExpectedMembers = $expectedMembers
    $enteredGuardian = $true
    $result = [Lifeline.V3JobV2.Guardian]::Run($options)
    exit $result
} catch {
    # No engine work is permitted here. A post-create exception is handled inside
    # C# so its sole Job handle closes even when ordinary cleanup fails.
    $row = @{ event=$(if ($enteredGuardian) { 'GUARDIAN_POST_ENTRY_FAILED' } else { 'GUARDIAN_SETUP_REJECTED' }); token=$LaunchToken; error=$_.Exception.Message;
        elapsedMs=(Elapsed-Ms); fixture=$true; duplicate=$duplicate;
        rootCreated=$(if ($enteredGuardian) { $null } else { $false });
        entryResumed=$(if ($enteredGuardian) { $null } else { $false });
        stopSent=$(if ($enteredGuardian) { $null } else { $false }); realCostAdmitted=$false }
    [Console]::Out.WriteLine(($row | ConvertTo-Json -Compress))
    exit 1
} finally {
    if ($runMutexHeld) { $runMutex.ReleaseMutex() }
    if ($runMutex) { $runMutex.Dispose() }
}
