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
    [Parameter(Mandatory=$true)][string]$Out,
    [Parameter(Mandatory=$true)][string]$AssemblyPath,
    [Parameter(Mandatory=$true)][string]$BuildReceiptPath,
    [Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{64}$')][string]$ExpectedBuildReceiptSha256
)
# Static V3 candidate. No compiler is invoked by this independent case process.
# Its exact observer must already own the original +5s guardian-kill deadline.
# All cold file identity checks and loading consume the original case QPC clock.
$ErrorActionPreference = 'Stop'
$runMutex = $null
$runMutexHeld = $false
$duplicate = $false
$enteredGuardian = $false
$options = $null
$phase = 'script-startup'
$phaseEdge = 'start'
$phaseDetail = $null
$sourceHashProgress = $null
$lockedStreams = [Collections.Generic.List[IO.FileStream]]::new()
function Elapsed-Ms { return ([Diagnostics.Stopwatch]::GetTimestamp() - $OriginTimestamp) * 1000.0 / [Diagnostics.Stopwatch]::Frequency }
function Write-Phase([string]$Name,[string]$Edge,[string]$Detail='') {
    $script:phase=$Name; $script:phaseEdge=$Edge; $script:phaseDetail=$Detail
    $timestamp=[Diagnostics.Stopwatch]::GetTimestamp()
    $row=[ordered]@{event='GUARDIAN_PHASE';phase=$Name;edge=$Edge;detail=$Detail;token=$LaunchToken;
        originTimestamp=[string]$OriginTimestamp;timestamp=[string]$timestamp;timestampFrequency=[Diagnostics.Stopwatch]::Frequency;
        elapsedMs=($timestamp-$OriginTimestamp)*1000.0/[Diagnostics.Stopwatch]::Frequency;
        sourceHashProgress=$(if($Name -eq 'source-hash'){$sourceHashProgress}else{$null});
        rootCreated=$(if($enteredGuardian){$null}else{$false});entryResumed=$(if($enteredGuardian){$null}else{$false});noDispatch=$(if($enteredGuardian){$null}else{$true})}
    [Console]::Out.WriteLine(($row|ConvertTo-Json -Depth 8 -Compress)); [Console]::Out.Flush()
}
function Assert-BeforeStop {
    if ((Elapsed-Ms) -ge 2000) { throw "Original STOP threshold reached before dispatch; phase=$phase; edge=$phaseEdge; detail=$phaseDetail; no budget extension" }
}
function Full-Path([string]$Path) {
    if (-not [IO.Path]::IsPathFullyQualified($Path)) { throw 'All controlled paths must be absolute' }
    return [IO.Path]::GetFullPath($Path)
}
function Same-Path([string]$Left,[string]$Right) { return [String]::Equals((Full-Path $Left),(Full-Path $Right),[StringComparison]::OrdinalIgnoreCase) }
function Assert-True([bool]$Value,[string]$Message) { if(-not $Value){ throw $Message } }
function Hash-File([string]$Path) { return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() }
function Read-LockedBytes([string]$Path) {
    $stream=[IO.File]::Open($Path,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
    $lockedStreams.Add($stream)
    $memory=[IO.MemoryStream]::new()
    try { $stream.CopyTo($memory); return ,$memory.ToArray() } finally { $memory.Dispose() }
}
function Hash-Bytes([byte[]]$Bytes) { return [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($Bytes)).ToLowerInvariant() }
function Assert-IdentityShape([object]$Identity,[string]$Label) {
    Assert-True ($null -ne $Identity -and $Identity.sha256 -cmatch '^[a-f0-9]{64}$' -and [bool]$Identity.assemblyVersion -and $Identity.mvid -match '^[a-fA-F0-9-]{36}$') "Incomplete $Label assembly identity"
    Assert-True ((Full-Path $Identity.path) -ceq $Identity.path) "Noncanonical $Label assembly path"
}
function Verify-FileIdentity([object]$Identity,[string]$Label) {
    Write-Phase 'runtime-hash' 'start' $Label
    Assert-BeforeStop
    Assert-IdentityShape $Identity $Label
    Assert-True ((Hash-File $Identity.path) -ceq $Identity.sha256) "Frozen $Label assembly hash differs"
    Write-Phase 'runtime-hash' 'end' $Label
    Assert-BeforeStop
}
try {
    Write-Phase 'script-startup' 'end'
    Write-Phase 'preflight' 'start'
    Assert-True ($PSVersionTable.PSVersion -ge [Version]'7.3' -and $IsWindows) 'Windows 10+ and PowerShell 7.3+ required'
    Assert-True ($TimestampFrequency -eq [Diagnostics.Stopwatch]::Frequency -and $OriginTimestamp -gt 0 -and (Elapsed-Ms) -ge 0) 'Observer QPC origin/frequency is invalid'
    $resolvedRepo=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../..')).Path
    Assert-True (Same-Path $RepoRoot $resolvedRepo) 'Repository path differs from guardian location'
    $RepoRoot=$resolvedRepo
    foreach($name in @('NodePath','EntryPath','RunRoot','RequestPath','Out','AssemblyPath','BuildReceiptPath')) { Set-Variable -Name $name -Value (Full-Path (Get-Variable -Name $name -ValueOnly)) }
    # Preserve exact canonical-run ownership and duplicate semantics before time rejection.
    $runKey=[Text.Encoding]::UTF8.GetBytes($RunRoot.TrimEnd([IO.Path]::DirectorySeparatorChar).ToLowerInvariant())
    $runDigest=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($runKey)).ToLowerInvariant()
    $runMutex=[Threading.Mutex]::new($false,('Local\LifelineV3JobGuardian-' + $runDigest))
    try { $runMutexHeld=$runMutex.WaitOne(0) }
    catch [Threading.AbandonedMutexException] { $runMutexHeld=$true; throw 'An abandoned run lease requires separate evidence review; no dispatch' }
    if(-not $runMutexHeld){ $duplicate=$true; throw 'Another guardian owns this exact run' }
    Assert-BeforeStop
    Assert-True (Same-Path $EntryPath (Join-Path $RepoRoot 'web/tools/experiments/v3-cost-job-controlled-entry-v3.mjs')) 'Only the exact controlled V3 mechanism entry is accepted'
    Assert-True ([IO.Path]::GetFileName($NodePath) -ieq 'node.exe' -and (Test-Path -LiteralPath $NodePath -PathType Leaf)) 'Exact existing Node executable required'
    Assert-True (Test-Path -LiteralPath $RunRoot -PathType Container) 'Prepared fixture run directory required'
    Assert-True (Same-Path $RequestPath (Join-Path $RunRoot 'request.json')) 'Request must belong to the exact invocation directory'
    Assert-True (Same-Path ([IO.Path]::GetDirectoryName($Out)) $RunRoot) 'Guardian output must belong to the exact invocation directory'
    Assert-True (-not (Test-Path -LiteralPath $Out)) 'Fresh guardian receipt required'
    Write-Phase 'preflight' 'end'

    Write-Phase 'request' 'start'
    Assert-BeforeStop
    $requestBytes=Read-LockedBytes $RequestPath
    $requestSha=Hash-Bytes $requestBytes
    $request=[Text.Encoding]::UTF8.GetString($requestBytes)|ConvertFrom-Json -AsHashtable
    Assert-True ($request.schema -eq 'lifeline-v3-cost-job-mechanism-request-v3' -and $request.fixture -eq $true -and $request.mode -eq $Mode -and $request.launchToken -ceq $LaunchToken) 'Controlled request identity differs'
    foreach($binding in @(@('nodePath',$NodePath),@('entryPath',$EntryPath),@('repoRoot',$RepoRoot),@('runRoot',$RunRoot),@('assemblyPath',$AssemblyPath),@('buildReceiptPath',$BuildReceiptPath))) {
        Assert-True (Same-Path $request[$binding[0]] $binding[1]) "Request path differs: $($binding[0])"
    }
    Assert-True ($request.buildReceiptSha256 -ceq $ExpectedBuildReceiptSha256 -and $request.manifestSha256 -cmatch '^[a-f0-9]{64}$' -and $request.runToken -cmatch '^[a-f0-9]{64}$') 'Missing current suite build/manifest identity'
    $suiteRoot=Full-Path $request.suiteRunRoot
    $casePrefix=(Join-Path $suiteRoot 'cases')+[IO.Path]::DirectorySeparatorChar
    Assert-True ($RunRoot.StartsWith($casePrefix,[StringComparison]::OrdinalIgnoreCase)) 'Case directory is outside the current suite'
    Assert-True (Same-Path $AssemblyPath (Join-Path $suiteRoot 'build/guardian-v3.dll')) 'Only this suite build assembly is accepted'
    Assert-True (Same-Path $BuildReceiptPath (Join-Path $suiteRoot 'build/build-receipt.json')) 'Only this suite build receipt is accepted'
    $expectedMembers=if($Mode -in @('normal','before-resume')){1}else{3}
    Assert-True ($request.expectedMembers -eq $expectedMembers) 'Fixed fixture member count differs'
    Write-Phase 'request' 'end'

    Write-Phase 'build-receipt' 'start'
    Assert-BeforeStop
    $buildBytes=Read-LockedBytes $BuildReceiptPath
    Assert-True ((Hash-Bytes $buildBytes) -ceq $ExpectedBuildReceiptSha256) 'Frozen suite build receipt hash differs'
    $build=[Text.Encoding]::UTF8.GetString($buildBytes)|ConvertFrom-Json -AsHashtable
    Assert-True ($build.schema -eq 'lifeline-v3-cost-job-build-v3' -and $build.fixture -eq $true -and $build.uniqueBuild -eq $true -and $build.buildCount -eq 1 -and $build.buildInProcess -eq $true -and $build.addTypeCompleted -eq $true -and $build.assemblyLoaded -eq $true -and $build.buildSucceeded -eq $true -and $null -eq $build.error -and $build.compilerProcessSpawned -eq $false -and $build.compilerProcessExitVerified -eq $false -and $build.realCostAdmitted -eq $false) 'Only the successful unique in-suite V3 build is accepted'
    Assert-True ($build.runToken -ceq $request.runToken -and $build.manifestSha256 -ceq $request.manifestSha256 -and (Same-Path $build.suiteRunRoot $suiteRoot) -and (Same-Path $build.manifestPath $request.manifestPath) -and (Same-Path $build.assemblyPath $AssemblyPath)) 'Build receipt belongs to another suite, manifest or artifact'
    Assert-True ([int]$request.checkerPid -gt 0 -and [string]$request.checkerCreationFileTime -match '^\d+$' -and $build.builder.exitProof -ceq 'same-checker-process-still-running' -and $build.builder.pid -eq $request.checkerPid -and [string]$build.builder.creationFileTime -ceq [string]$request.checkerCreationFileTime) 'In-process build must belong to the current checker identity'
    Assert-True ([long]$build.originTimestamp -eq [long]$request.suiteOriginTimestamp -and [long]$build.originTimestamp -gt 0 -and [long]$build.buildStartedTimestamp -ge [long]$build.originTimestamp -and [long]$build.buildFinishedTimestamp -ge [long]$build.buildStartedTimestamp -and [long]$build.buildFinishedTimestamp -lt $OriginTimestamp) 'Build timestamps do not precede this case inside the original suite'
    Write-Phase 'build-receipt' 'end'

    Write-Phase 'manifest' 'start'
    Assert-BeforeStop
    $manifestBytes=Read-LockedBytes (Full-Path $request.manifestPath)
    Assert-True ((Hash-Bytes $manifestBytes) -ceq $request.manifestSha256) 'Frozen source manifest hash differs'
    $manifest=[Text.Encoding]::UTF8.GetString($manifestBytes)|ConvertFrom-Json -AsHashtable
    Assert-True ($manifest.schema -eq 'lifeline-v3-cost-job-deadline-manifest-v3' -and $manifest.scope -eq 'mechanism-only' -and $manifest.fixture -eq $true -and $manifest.realCostAdmitted -eq $false) 'Only a V3 mechanism-only source manifest is accepted'
    Assert-True ($manifest.runToken -ceq $request.runToken -and (Same-Path $manifest.runRoot $suiteRoot) -and (Same-Path $manifest.repoRoot $RepoRoot)) 'Manifest belongs to another suite'
    Assert-True (Same-Path $manifest.pwshPath ([Diagnostics.Process]::GetCurrentProcess().MainModule.FileName)) 'Guardian PowerShell image differs from the frozen executable'
    foreach($budget in @(@('suiteTotalMs',60000),@('suiteKillAtMs',55000),@('caseTotalMs',6000),@('stopAtMs',2000),@('jobKillAtMs',4000),@('observerKillAtMs',5000),@('finalReserveMs',3000))) { Assert-True ($manifest[$budget[0]] -eq $budget[1]) "Frozen budget differs: $($budget[0])" }
    foreach($field in @('compiler','runtime','architecture')) {
        Assert-True ($null -ne $manifest.buildSpec[$field] -and (ConvertTo-Json -InputObject $build[$field] -Depth 40 -Compress) -ceq (ConvertTo-Json -InputObject $manifest.buildSpec[$field] -Depth 40 -Compress)) "Build $field differs from the frozen build specification"
    }
    Assert-True ($request.sourceHashes.Count -gt 0 -and $request.sourceHashes.Count -eq $manifest.sourceHashes.Count) 'Frozen source map differs from manifest'
    $sourcePath=Join-Path $PSScriptRoot 'v3-cost-job-guardian-v3.cs'
    foreach($required in @($sourcePath,$PSCommandPath,$NodePath,$EntryPath,$manifest.pwshPath)) { Assert-True ($request.sourceHashes.ContainsKey($required)) "Source map omits controlled dependency: $required" }
    Assert-True ((Same-Path $build.sourcePath $sourcePath) -and $build.sourceSha256 -ceq $request.sourceHashes[$sourcePath]) 'Assembly build does not bind this guardian source'
    Write-Phase 'manifest' 'end'

    # Group markers avoid hundreds of observer journal flushes within the same
    # two-second admission window. Every identity is still checked. If forcibly
    # killed mid-group, the latest in-memory item is unknown to the observer.
    $hashOrigin=[Diagnostics.Stopwatch]::GetTimestamp()
    $sourceHashProgress=[ordered]@{total=$request.sourceHashes.Count;completed=0;elapsedMs=0.0;lastCompletedPath=$null;maxItemPath=$null;maxItemMs=0.0;currentItemStartedTimestamp=$null;currentItemFinishedTimestamp=$null}
    Write-Phase 'source-hash' 'start'
    foreach($entry in $request.sourceHashes.GetEnumerator()) {
        $phaseEdge='item-start'; $phaseDetail=$entry.Key
        $itemOrigin=[Diagnostics.Stopwatch]::GetTimestamp()
        $sourceHashProgress.currentItemStartedTimestamp=[string]$itemOrigin; $sourceHashProgress.currentItemFinishedTimestamp=$null
        Assert-BeforeStop
        Assert-True ((Full-Path $entry.Key) -ceq $entry.Key -and $entry.Value -cmatch '^[a-f0-9]{64}$') 'Invalid exact source hash entry'
        Assert-True ($manifest.sourceHashes[$entry.Key] -ceq $entry.Value) "Request source hash differs from frozen manifest: $($entry.Key)"
        Assert-True ((Hash-File $entry.Key) -ceq $entry.Value) "Frozen mechanism source differs: $($entry.Key)"
        $itemFinished=[Diagnostics.Stopwatch]::GetTimestamp()
        $itemMs=($itemFinished-$itemOrigin)*1000.0/[Diagnostics.Stopwatch]::Frequency
        $sourceHashProgress.currentItemFinishedTimestamp=[string]$itemFinished
        $sourceHashProgress.completed++; $sourceHashProgress.lastCompletedPath=$entry.Key
        if($itemMs -gt $sourceHashProgress.maxItemMs){ $sourceHashProgress.maxItemMs=$itemMs; $sourceHashProgress.maxItemPath=$entry.Key }
        $sourceHashProgress.elapsedMs=($itemFinished-$hashOrigin)*1000.0/[Diagnostics.Stopwatch]::Frequency
        $phaseEdge='item-end'
        Assert-BeforeStop
    }
    Write-Phase 'source-hash' 'end'

    Write-Phase 'build-identity' 'start'
    Assert-BeforeStop
    $runtime=[Runtime.InteropServices.RuntimeInformation]
    Assert-True ($build.architecture -ceq 'X64' -and $build.runtime.processArchitecture -ceq $runtime::ProcessArchitecture.ToString() -and $build.runtime.osArchitecture -ceq $runtime::OSArchitecture.ToString() -and $build.runtime.frameworkDescription -ceq $runtime::FrameworkDescription -and $build.runtime.runtimeVersion -ceq [Environment]::Version.ToString()) 'Current runtime/architecture differs from the build'
    Assert-True ($build.compiler.powershellVersion -ceq $PSVersionTable.PSVersion.ToString() -and $build.compiler.outputType -ceq 'Library' -and $build.compiler.language -ceq 'CSharp' -and $build.compiler.referenceMode -ceq 'explicit-all-pwsh-ref-directory' -and $build.compiler.internalCompilationReferencesObserved -eq $false) 'Compiler contract differs'
    $fixedOptions=@('/optimize+','/deterministic+','/platform:x64','/unsafe-','/langversion:12.0','/nullable:disable')
    Assert-True ((ConvertTo-Json -InputObject @($build.compiler.options) -Compress) -ceq (ConvertTo-Json -InputObject $fixedOptions -Compress)) 'Compiler options differ from the fixed V3 contract'
    $sma=[System.Management.Automation.PSObject].Assembly
    $core=[object].Assembly
    Assert-True ((Same-Path $build.compiler.sma.path $sma.Location) -and $build.compiler.sma.assemblyVersion -ceq $sma.GetName().Version.ToString() -and $build.compiler.sma.mvid -ieq $sma.ManifestModule.ModuleVersionId.ToString()) 'Current PowerShell assembly identity differs'
    Assert-True ((Same-Path $build.runtime.coreLib.path $core.Location) -and $build.runtime.coreLib.assemblyVersion -ceq $core.GetName().Version.ToString() -and $build.runtime.coreLib.mvid -ieq $core.ManifestModule.ModuleVersionId.ToString()) 'Current core runtime assembly identity differs'
    $runtimeDirectory=[IO.Path]::GetDirectoryName($sma.Location)
    Assert-True ((Same-Path $build.compiler.codeAnalysis.path (Join-Path $runtimeDirectory 'Microsoft.CodeAnalysis.dll')) -and (Same-Path $build.compiler.codeAnalysisCSharp.path (Join-Path $runtimeDirectory 'Microsoft.CodeAnalysis.CSharp.dll')) -and (Same-Path $build.compiler.reflectionMetadata.path (Join-Path $runtimeDirectory 'System.Reflection.Metadata.dll')) -and (Same-Path $build.compiler.collectionsImmutable.path (Join-Path $runtimeDirectory 'System.Collections.Immutable.dll'))) 'Compiler assemblies are outside the bound PowerShell runtime'
    Assert-True (@($build.compiler.references).Count -gt 0) 'Explicit compiler reference identities required'
    $previousReference=''
    foreach($reference in $build.compiler.references) {
        Assert-IdentityShape $reference 'compiler reference'
        Assert-True ((Same-Path ([IO.Path]::GetDirectoryName($reference.path)) (Join-Path $runtimeDirectory 'ref')) -and [IO.Path]::GetExtension($reference.path) -ieq '.dll' -and [String]::CompareOrdinal($previousReference,$reference.path) -lt 0) 'Compiler references must be a unique sorted PowerShell ref list'
        $previousReference=$reference.path
    }
    Write-Phase 'build-identity' 'end'
    foreach($binding in @(@('PowerShell',$build.compiler.sma),@('CodeAnalysis',$build.compiler.codeAnalysis),@('CodeAnalysisCSharp',$build.compiler.codeAnalysisCSharp),@('ReflectionMetadata',$build.compiler.reflectionMetadata),@('CollectionsImmutable',$build.compiler.collectionsImmutable),@('CoreLib',$build.runtime.coreLib))) { Verify-FileIdentity $binding[1] $binding[0] }

    Write-Phase 'assembly-hash' 'start'
    Assert-BeforeStop
    $assemblyBytes=Read-LockedBytes $AssemblyPath
    $assemblySha=Hash-Bytes $assemblyBytes
    Assert-True ($build.assemblySha256 -cmatch '^[a-f0-9]{64}$' -and $assemblySha -ceq $build.assemblySha256 -and $assemblyBytes.Length -eq $build.assemblyIdentity.bytes) 'Current unique build assembly hash/size differs'
    Write-Phase 'assembly-hash' 'end'
    Assert-BeforeStop
    Write-Phase 'assembly-load' 'start'
    foreach($loaded in [AppDomain]::CurrentDomain.GetAssemblies()) { Assert-True ($null -eq $loaded.GetType('Lifeline.V3JobV3.Guardian',$false)) 'V3 guardian type was already loaded before this cold case load' }
    # The read-sharing lease stays held through Run, denying replacement/deletion.
    $assembly=[Runtime.Loader.AssemblyLoadContext]::Default.LoadFromAssemblyPath($AssemblyPath)
    Assert-True ((Same-Path $assembly.Location $AssemblyPath) -and $assembly.GetName().Name -ceq $build.assemblyIdentity.name -and $assembly.GetName().Version.ToString() -ceq $build.assemblyIdentity.version -and $assembly.ManifestModule.ModuleVersionId.ToString() -ieq $build.assemblyIdentity.mvid) 'Loaded assembly identity differs from the unique suite build'
    Write-Phase 'assembly-load' 'end'
    Assert-BeforeStop
    Write-Phase 'entry' 'start'
    $options=[Lifeline.V3JobV3.GuardianOptions]::new()
    foreach($property in @('NodePath','EntryPath','RepoRoot','RunRoot','RequestPath','LaunchToken','OriginEpochMs','OriginTimestamp','TimestampFrequency','TotalRemainingMs','TotalMs','Mode','Out','AssemblyPath','BuildReceiptPath')) { $options.$property=Get-Variable -Name $property -ValueOnly }
    $options.RequestSha256=$requestSha; $options.ExpectedMembers=$expectedMembers
    $options.AssemblySha256=$assemblySha; $options.BuildReceiptSha256=$ExpectedBuildReceiptSha256
    $options.ManifestSha256=$request.manifestSha256; $options.SuiteRunToken=$request.runToken
    Assert-BeforeStop
    $enteredGuardian=$true
    $result=[Lifeline.V3JobV3.Guardian]::Run($options)
    Write-Phase 'entry' 'end'
    exit $result
} catch {
    $timestamp=[Diagnostics.Stopwatch]::GetTimestamp()
    $row=@{event=$(if($enteredGuardian){'GUARDIAN_POST_ENTRY_FAILED'}else{'GUARDIAN_SETUP_REJECTED'});token=$LaunchToken;
        phase=$(if($enteredGuardian -and $options){$options.LastPhase}else{$phase});edge=$phaseEdge;detail=$phaseDetail;error=$_.Exception.Message;exceptionType=$_.Exception.GetType().FullName;
        entryFailurePhase=$(if($enteredGuardian -and $options){$options.FailurePhase}else{$null});entryFailureError=$(if($enteredGuardian -and $options){$options.FailureError}else{$null});
        sourceHashProgress=$sourceHashProgress;
        originTimestamp=[string]$OriginTimestamp;timestamp=[string]$timestamp;timestampFrequency=[Diagnostics.Stopwatch]::Frequency;
        elapsedMs=($timestamp-$OriginTimestamp)*1000.0/[Diagnostics.Stopwatch]::Frequency;fixture=$true;duplicate=$duplicate;
        rootCreated=$(if($enteredGuardian -and $options){$options.RootCreated}else{$false});entryResumed=$(if($enteredGuardian -and $options){$options.EntryResumed}else{$false});
        noDispatch=$(if($enteredGuardian -and $options){-not $options.RootCreated -and -not $options.EntryResumed}else{$true});stopSent=$(if($enteredGuardian){$null}else{$false});realCostAdmitted=$false}
    [Console]::Out.WriteLine(($row|ConvertTo-Json -Depth 8 -Compress)); [Console]::Out.Flush()
    exit 1
} finally {
    foreach($stream in $lockedStreams){ $stream.Dispose() }
    if($runMutexHeld){ $runMutex.ReleaseMutex() }
    if($runMutex){ $runMutex.Dispose() }
}
