param(
    [Parameter(Mandatory=$true)][string]$RunRoot,
    [Parameter(Mandatory=$true)][string]$Out,
    [Parameter(Mandatory=$true)][string]$NodePath,
    [Parameter(Mandatory=$true)][string]$PwshPath
)
# Static preparation only: no compiler, fixture, game, or version subprocess.
$ErrorActionPreference='Stop'
$repo=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../..')).Path
$run=[IO.Path]::GetFullPath($RunRoot,$repo)
$outPath=[IO.Path]::GetFullPath($Out,$repo)
$NodePath=(Resolve-Path -LiteralPath $NodePath).Path
$PwshPath=(Resolve-Path -LiteralPath $PwshPath).Path
$runtimeDir=Split-Path -Parent $PwshPath
if (-not $IsWindows -or [Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture.ToString() -ne 'X64') { throw 'Fixed Windows X64 preparation required' }
if (-not [String]::Equals($PSHOME,$runtimeDir,[StringComparison]::OrdinalIgnoreCase)) { throw 'Prepare with the exact frozen PowerShell runtime' }
$actualHost=[Diagnostics.Process]::GetCurrentProcess().MainModule.FileName
if (-not [String]::Equals($actualHost,$PwshPath,[StringComparison]::OrdinalIgnoreCase)) { throw 'Executing host image differs from declared PowerShell' }
if (Test-Path -LiteralPath $run) { throw 'New immutable run directory required; no prepare/resume/retry of existing run' }
if (Test-Path -LiteralPath $outPath) { throw 'New immutable manifest required' }
if (-not (Test-Path -LiteralPath (Split-Path -Parent $run) -PathType Container)) { throw 'Run parent must already exist' }
if (-not (Test-Path -LiteralPath (Split-Path -Parent $outPath) -PathType Container)) { throw 'Manifest parent must already exist' }
function Hash-File([string]$Path) { return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() }
function Metadata([string]$Path) {
    $pathFull=(Resolve-Path -LiteralPath $Path).Path
    $name=[Reflection.AssemblyName]::GetAssemblyName($pathFull)
    $stream=[IO.File]::OpenRead($pathFull)
    $pe=$null
    try {
        $pe=[Reflection.PortableExecutable.PEReader]::new($stream)
        $reader=[Reflection.Metadata.PEReaderExtensions]::GetMetadataReader($pe)
        $module=$reader.GetModuleDefinition()
        $mvid=$reader.GetGuid($module.Mvid).ToString()
    } finally { if($pe){$pe.Dispose()}; $stream.Dispose() }
    return [ordered]@{path=$pathFull;sha256=(Hash-File $pathFull);assemblyVersion=$name.Version.ToString();mvid=$mvid}
}
$sourceNames=@(
    'web/tools/experiments/v3-cost-job-guardian-v3.cs',
    'web/tools/experiments/v3-cost-job-guardian-v3.ps1',
    'web/tools/experiments/v3-cost-job-controlled-entry-v3.mjs',
    'web/tools/experiments/verify-v3-cost-job-deadline-v3.ps1',
    'web/tools/experiments/run-v3-cost-job-deadline-gate-v3.ps1',
    'web/tools/experiments/prepare-v3-cost-job-deadline-v3.ps1',
    'docs/verification/multiplayer-20261022/v3-cost-job-deadline-v3-protocol.md',
    'docs/verification/multiplayer-20261022/v3-cost-job-deadline-v3-static-review.md'
)
$sourceHashes=[ordered]@{}
foreach($name in $sourceNames){$path=(Resolve-Path -LiteralPath (Join-Path $repo $name)).Path;$sourceHashes[$path]=Hash-File $path}
$sourceHashes[$NodePath]=Hash-File $NodePath
$sourceHashes[$PwshPath]=Hash-File $PwshPath
$referencePaths=[string[]]@(Get-ChildItem -LiteralPath (Join-Path $runtimeDir 'ref') -File -Filter '*.dll' | ForEach-Object {$_.FullName})
[Array]::Sort($referencePaths,[StringComparer]::Ordinal)
if($referencePaths.Count -eq 0){throw 'Explicit PowerShell reference directory is empty'}
$references=@($referencePaths | ForEach-Object {Metadata $_})
$sma=Metadata (Join-Path $runtimeDir 'System.Management.Automation.dll')
$ca=Metadata (Join-Path $runtimeDir 'Microsoft.CodeAnalysis.dll')
$csharp=Metadata (Join-Path $runtimeDir 'Microsoft.CodeAnalysis.CSharp.dll')
$core=Metadata (Join-Path $runtimeDir 'System.Private.CoreLib.dll')
$metadata=Metadata (Join-Path $runtimeDir 'System.Reflection.Metadata.dll')
$immutable=Metadata (Join-Path $runtimeDir 'System.Collections.Immutable.dll')
$compilerInputs=[ordered]@{}
foreach($row in @($sma,$ca,$csharp,$core,$metadata,$immutable)+$references){$compilerInputs[$row.path]=$row.sha256;$sourceHashes[$row.path]=$row.sha256}
$buildSpec=[ordered]@{
    compiler=[ordered]@{powershellVersion=$PSVersionTable.PSVersion.ToString();sma=$sma;codeAnalysis=$ca;codeAnalysisCSharp=$csharp;
        reflectionMetadata=$metadata;collectionsImmutable=$immutable;references=$references;
        options=@('/optimize+','/deterministic+','/platform:x64','/unsafe-','/langversion:12.0','/nullable:disable');
        outputType='Library';language='CSharp';referenceMode='explicit-all-pwsh-ref-directory';internalCompilationReferencesObserved=$false}
    runtime=[ordered]@{frameworkDescription=[Runtime.InteropServices.RuntimeInformation]::FrameworkDescription;runtimeVersion=[Environment]::Version.ToString();
        processArchitecture=[Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture.ToString();osArchitecture=[Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString();coreLib=$core}
    architecture='X64'
}
$manifest=[ordered]@{
    schema='lifeline-v3-cost-job-deadline-manifest-v3';id=[IO.Path]::GetFileName($run);scope='mechanism-only';fixture=$true;realCostAdmitted=$false;
    createdUtc=[DateTimeOffset]::UtcNow.ToString('o');repoRoot=$repo;runRoot=$run;nodePath=$NodePath;pwshPath=$PwshPath;
    runToken=[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant();
    sourceHashes=$sourceHashes;sourceCopies=@();compilerInputs=$compilerInputs;buildSpec=$buildSpec;
    compilerContract='one-source-bound-build-inside-original-suite-envelope';coldCompilationPerCase=$false;
    suiteTotalMs=60000;suiteKillAtMs=55000;caseTotalMs=6000;stopAtMs=2000;jobKillAtMs=4000;observerKillAtMs=5000;finalReserveMs=3000;
    caseIds=@('01-normal','02-stress','03-host-before-resume','04-host-after-resume','05-admission-rejections');
    jobKillTriggerIntervalMs=@(4000,5000);strictReportAndExitLimitMs=6000;automaticRetries=0;resumeForbidden=$true;
    gameDispatchCount=0;trainingUpdates=0;protocolStatus='FROZEN_BEFORE_UNIQUE_EXECUTION';compilationExecuted=$false;
    currentProductUnchanged=[ordered]@{}
}
foreach($name in @('GameEngine','AIEngine','MultiplayerSearch')){$manifest.currentProductUnchanged[$name]=Hash-File (Join-Path $repo ('web/web前端/'+$name+'.js'))}
# All validation/metadata reads finish before creating this new frozen run.
[void][IO.Directory]::CreateDirectory($run)
$copyDir=Join-Path $run 'sources';[void][IO.Directory]::CreateDirectory($copyDir)
$copies=[Collections.Generic.List[object]]::new()
foreach($name in $sourceNames){
    $original=(Resolve-Path -LiteralPath (Join-Path $repo $name)).Path
    $copy=Join-Path $copyDir ([IO.Path]::GetFileName($original))
    [IO.File]::Copy($original,$copy,$false)
    if((Hash-File $copy) -cne $sourceHashes[$original]){throw 'Source changed during immutable preparation; preserve incomplete run'}
    $copies.Add(@{path=$copy;original=$original;sha256=$sourceHashes[$original]})
}
$manifest.sourceCopies=@($copies.ToArray())
$bytes=[Text.UTF8Encoding]::new($false).GetBytes((($manifest|ConvertTo-Json -Depth 40)-replace "`r`n","`n")+"`n")
foreach($target in @((Join-Path $run 'manifest.json'),$outPath)){
    $stream=[IO.File]::Open($target,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write)
    try{$stream.Write($bytes,0,$bytes.Length);$stream.Flush($true)}finally{$stream.Dispose()}
}
[Console]::Out.WriteLine((@{run=$run;manifest=$outPath;sha256=(Hash-File $outPath);sourceCount=$sourceHashes.Count;sourceCopies=$copies.Count;compilerInputCount=$compilerInputs.Count;referenceCount=$references.Count;executionStarted=$false;compilationExecuted=$false}|ConvertTo-Json -Compress))
