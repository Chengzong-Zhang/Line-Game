param(
    [Parameter(Mandatory=$true)][string]$RunRoot,
    [Parameter(Mandatory=$true)][string]$Out,
    [Parameter(Mandatory=$true)][string]$NodePath,
    [Parameter(Mandatory=$true)][string]$PwshPath,
    [Parameter(Mandatory=$true)][string]$DotnetPath
)
# V4c metadata-only preparation; retain the complete closed V4b parent.
# No compiler, target host, fixture or warmup runs.
$ErrorActionPreference='Stop'
$repo=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../..')).Path
$run=[IO.Path]::GetFullPath($RunRoot,$repo)
if ([IO.Path]::GetFileName($run) -cne 'v3-cost-compiled-host-v4c-r1') { throw 'Only the unique V4c run identity is accepted' }
$outPath=[IO.Path]::GetFullPath($Out,$repo)
$NodePath=(Resolve-Path -LiteralPath $NodePath).Path
$PwshPath=(Resolve-Path -LiteralPath $PwshPath).Path
$DotnetPath=(Resolve-Path -LiteralPath $DotnetPath).Path
if (-not $IsWindows -or [Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture.ToString() -cne 'X64' -or [Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString() -cne 'X64') { throw 'Fixed Windows X64 preparation required' }
if (-not [String]::Equals([Diagnostics.Process]::GetCurrentProcess().MainModule.FileName,$PwshPath,[StringComparison]::OrdinalIgnoreCase)) { throw 'Prepare with exact frozen PowerShell image' }
if (-not [String]::Equals($PSHOME,(Split-Path -Parent $PwshPath),[StringComparison]::OrdinalIgnoreCase)) { throw 'PowerShell runtime directory differs' }
if ($DotnetPath -cne 'C:\Program Files\dotnet\dotnet.exe') { throw 'Only the inventoried existing dotnet host is allowed' }
if ((Test-Path -LiteralPath $run) -or (Test-Path -LiteralPath $outPath)) { throw 'Fresh immutable run and manifest required; no retry or resume' }
foreach($parent in @((Split-Path -Parent $run),(Split-Path -Parent $outPath))) { if(-not (Test-Path -LiteralPath $parent -PathType Container)){throw 'Prepared parent directory required'} }
function Hash-File([string]$Path) { return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() }
function Hash-Text([string]$Text) { return [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($Text))).ToLowerInvariant() }
function File-Identity([string]$Path) {
    $full=(Resolve-Path -LiteralPath $Path).Path
    return [ordered]@{path=$full;sha256=(Hash-File $full);bytes=(Get-Item -LiteralPath $full).Length}
}
function Assembly-Identity([string]$Path) {
    $row=File-Identity $Path
    $name=[Reflection.AssemblyName]::GetAssemblyName($row.path)
    $stream=[IO.File]::OpenRead($row.path);$pe=$null
    try {
        $pe=[Reflection.PortableExecutable.PEReader]::new($stream)
        $reader=[Reflection.Metadata.PEReaderExtensions]::GetMetadataReader($pe)
        $module=$reader.GetModuleDefinition();$mvid=$reader.GetGuid($module.Mvid).ToString()
    } finally { if($pe){$pe.Dispose()};$stream.Dispose() }
    $row.assemblyVersion=$name.Version.ToString();$row.mvid=$mvid
    return $row
}
function Sorted-Directories([string]$Path) {
    [string[]]$names=@(Get-ChildItem -LiteralPath $Path -Directory | ForEach-Object Name)
    [Array]::Sort($names,[StringComparer]::Ordinal)
    return ,$names
}
function Assert-UniqueJsonKeys([System.Text.Json.JsonElement]$Element) {
    if($Element.ValueKind -eq [System.Text.Json.JsonValueKind]::Object) {
        $keys=[Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
        foreach($property in $Element.EnumerateObject()) {
            if(-not $keys.Add($property.Name)){throw "Duplicate JSON key: $($property.Name)"}
            Assert-UniqueJsonKeys $property.Value
        }
    } elseif($Element.ValueKind -eq [System.Text.Json.JsonValueKind]::Array) {
        foreach($item in $Element.EnumerateArray()){Assert-UniqueJsonKeys $item}
    }
}
$baselinePath=(Resolve-Path -LiteralPath (Join-Path $repo 'docs/verification/multiplayer-20261022/v3-cost-job-deadline-v3-r1-manifest.json')).Path
$baselineSha='da87184aa3040488a5a9e2aee7a738033a3cd404da34d0adcb843187f814d0c0'
if((Hash-File $baselinePath) -cne $baselineSha){throw 'Frozen V3 provenance manifest differs'}
$baseline=Get-Content -Raw -LiteralPath $baselinePath | ConvertFrom-Json -AsHashtable
if($baseline.sourceHashes.Count -ne 183){throw 'Original 183-entry baseline required'}
if($baseline.nodePath -cne $NodePath -or $baseline.pwshPath -cne $PwshPath){throw 'Node/compiler image differs from retained baseline'}
$sourceHashes=[ordered]@{};$identityRoles=[ordered]@{}
foreach($entry in $baseline.sourceHashes.GetEnumerator()) {
    if((Hash-File $entry.Key) -cne $entry.Value){throw "Retained V3 identity changed: $($entry.Key)"}
    $sourceHashes[$entry.Key]=$entry.Value;$identityRoles[$entry.Key]=@('retained-v3-baseline')
}
function Bind-Source([string]$Path,[string]$Role) {
    $full=(Resolve-Path -LiteralPath $Path).Path;$hash=Hash-File $full
    if($sourceHashes.Contains($full) -and $sourceHashes[$full] -cne $hash){throw "Contradictory source identity: $full"}
    $sourceHashes[$full]=$hash
    if(-not $identityRoles.Contains($full)){$identityRoles[$full]=@()}
    if($identityRoles[$full] -cnotcontains $Role){$identityRoles[$full]=@($identityRoles[$full]) + @($Role)}
    return $full
}
[void](Bind-Source $baselinePath 'baseline-manifest')
$parentPath=(Resolve-Path -LiteralPath (Join-Path $repo 'docs/verification/multiplayer-20261022/v3-cost-compiled-host-v4b-r1-manifest.json')).Path
$parentSha='696ff637de5caffab152c385f134b3ddbe39fce62063ae254903cecaf7928173'
if((Hash-File $parentPath) -cne $parentSha){throw 'Closed V4b parent manifest changed'}
$parentText=[IO.File]::ReadAllText($parentPath)
$parentDocument=[System.Text.Json.JsonDocument]::Parse($parentText,[System.Text.Json.JsonDocumentOptions]::new())
try {Assert-UniqueJsonKeys $parentDocument.RootElement} finally {$parentDocument.Dispose()}
$parent=$parentText | ConvertFrom-Json -AsHashtable
if($parent.sourceHashes.Count -ne 386 -or $parent.identityRoles.Count -ne 386){throw 'The complete 386-entry V4b parent is required'}
foreach($entry in $parent.sourceHashes.GetEnumerator()) {
    if((Hash-File $entry.Key) -cne $entry.Value){throw "Closed V4b source changed: $($entry.Key)"}
    if($sourceHashes.Contains($entry.Key) -and $sourceHashes[$entry.Key] -cne $entry.Value){throw 'Parent conflicts with retained V3 baseline'}
    $sourceHashes[$entry.Key]=$entry.Value
    $identityRoles[$entry.Key]=@($parent.identityRoles[$entry.Key])
}
[void](Bind-Source $parentPath 'closed-v4b-parent-manifest')
[void](Bind-Source (Join-Path $repo 'docs/verification/multiplayer-20261022/v3-cost-compiled-host-v4b-r1-failure-static-analysis.md') 'v4c-module-name-repair-evidence')
$newSources=@(
    'web/tools/experiments/prepare-v3-cost-compiled-host-v4c.ps1',
    'web/tools/experiments/run-v3-cost-compiled-host-gate-v4c.ps1',
    'web/tools/experiments/verify-v3-cost-compiled-host-v4c.ps1',
    'docs/verification/multiplayer-20261022/v3-cost-compiled-host-v4c-protocol.md',
    'docs/verification/multiplayer-20261022/v3-cost-compiled-host-v4c-implementation-review.md'
)
foreach($name in $newSources){[void](Bind-Source (Join-Path $repo $name) 'v4c-active-source-or-contract')}
$coreSource=Bind-Source (Join-Path $PSScriptRoot 'v3-cost-job-guardian-v3.cs') 'active-core-source'
$entryPath=Bind-Source (Join-Path $PSScriptRoot 'v3-cost-job-controlled-entry-v3.mjs') 'active-controlled-fixture'
$mainSource=Bind-Source (Join-Path $PSScriptRoot 'v3-cost-compiled-host-v4.cs') 'active-main-source'
$configTemplate=Bind-Source (Join-Path $PSScriptRoot 'v3-cost-compiled-host-v4.runtimeconfig.json') 'active-config-template'
[void](Bind-Source $NodePath 'active-fixture-host');[void](Bind-Source $PwshPath 'active-compiler-observer-host')
[void](Bind-Source ([System.Text.Json.JsonDocument].Assembly.Location) 'active-preparation-json-parser')
$dotnetRoot=Split-Path -Parent $DotnetPath
$frameworkRoot=Join-Path $dotnetRoot 'shared/Microsoft.NETCore.App'
$fxrRoot=Join-Path $dotnetRoot 'host/fxr'
$runtimeDirectory=(Resolve-Path -LiteralPath (Join-Path $frameworkRoot '8.0.21')).Path
$fxrPath=(Resolve-Path -LiteralPath (Join-Path $fxrRoot '8.0.21/hostfxr.dll')).Path
$inventory=[ordered]@{hostFxrVersions=(Sorted-Directories $fxrRoot);frameworkVersions=(Sorted-Directories $frameworkRoot)}
foreach($versions in @($inventory.hostFxrVersions,$inventory.frameworkVersions)) {if(($versions -join ',') -cne '6.0.16,8.0.21'){throw 'Installed runtime selection inventory changed; separate review required'}}
[string[]]$runtimePaths=@(Get-ChildItem -LiteralPath $runtimeDirectory -File | ForEach-Object FullName)
[Array]::Sort($runtimePaths,[StringComparer]::Ordinal)
if($runtimePaths.Count -ne 184){throw 'Inventoried target runtime directory has changed'}
$runtimeFiles=[Collections.Generic.List[object]]::new();$references=[Collections.Generic.List[object]]::new()
foreach($path in $runtimePaths) {
    [void](Bind-Source $path 'selected-target-runtime-file')
    $row=File-Identity $path;$runtimeFiles.Add($row)
    if([IO.Path]::GetExtension($path) -ieq '.dll') {
        $stream=[IO.File]::OpenRead($path);$pe=$null
        try {$pe=[Reflection.PortableExecutable.PEReader]::new($stream);$managed=$pe.HasMetadata}
        finally {if($pe){$pe.Dispose()};$stream.Dispose()}
        if($managed){$references.Add((Assembly-Identity $path));[void](Bind-Source $path 'active-net8-implementation-reference')}
    }
}
if($references.Count -ne 168){throw 'Inventoried 168 implementation references required; not a reference pack'}
$sma=Assembly-Identity (Join-Path $PSHOME 'System.Management.Automation.dll')
$ca=Assembly-Identity (Join-Path $PSHOME 'Microsoft.CodeAnalysis.dll')
$csharp=Assembly-Identity (Join-Path $PSHOME 'Microsoft.CodeAnalysis.CSharp.dll')
$metadata=Assembly-Identity (Join-Path $PSHOME 'System.Reflection.Metadata.dll')
$immutable=Assembly-Identity (Join-Path $PSHOME 'System.Collections.Immutable.dll')
$compilerCore=Assembly-Identity ([object].Assembly.Location)
$compilerInputs=[ordered]@{}
foreach($row in @($sma,$ca,$csharp,$metadata,$immutable,$compilerCore)+$references.ToArray()) {
    $compilerInputs[$row.path]=$row.sha256;[void](Bind-Source $row.path 'active-compiler-input')
}
$compilerRuntime=[ordered]@{frameworkDescription=[Runtime.InteropServices.RuntimeInformation]::FrameworkDescription;runtimeVersion=[Environment]::Version.ToString();processArchitecture='X64';osArchitecture=[Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString();coreLib=$compilerCore}
$compilerSpec=[ordered]@{
    engine='Roslyn-CSharpCompilation';powershellVersion=$PSVersionTable.PSVersion.ToString();sma=$sma;codeAnalysis=$ca;codeAnalysisCSharp=$csharp;reflectionMetadata=$metadata;collectionsImmutable=$immutable;
    language='CSharp';languageVersion='CSharp12';outputKind='ConsoleApplication';platform='X64';optimizationLevel='Release';deterministic=$true;allowUnsafe=$false;nullableContextOptions='Disable';mainTypeName='Lifeline.V3CompiledHostV4.Program';
    referenceMode='explicit-net8-runtime-implementation-assemblies';references=@($references.ToArray());requireObservedCompilationReferences=$true
}
$templateText=[IO.File]::ReadAllText($configTemplate,[Text.Encoding]::UTF8)
$templateDocument=[System.Text.Json.JsonDocument]::Parse($templateText,[System.Text.Json.JsonDocumentOptions]::new())
try {Assert-UniqueJsonKeys $templateDocument.RootElement} finally {$templateDocument.Dispose()}
$template=$templateText | ConvertFrom-Json -AsHashtable
$opts=$template.runtimeOptions
if($template -isnot [Collections.IDictionary] -or $template.Count -ne 1 -or $opts -isnot [Collections.IDictionary] -or $opts.Count -ne 4 -or $opts.tfm -isnot [string] -or $opts.tfm -cne 'net8.0' -or $opts.framework -isnot [Collections.IDictionary] -or $opts.framework.name -isnot [string] -or $opts.framework.name -cne 'Microsoft.NETCore.App' -or $opts.framework.version -isnot [string] -or $opts.framework.version -cne '8.0.21' -or $opts.framework.Count -ne 2 -or $opts.rollForward -isnot [string] -or $opts.rollForward -cne 'Disable' -or $opts.applyPatches -isnot [bool] -or $opts.applyPatches -ne $false){throw 'Exact typed net8 application runtime configuration required'}
$targetRuntime=[ordered]@{frameworkName='Microsoft.NETCore.App';frameworkVersion='8.0.21';tfm='net8.0';directory=$runtimeDirectory;frameworkDescription='.NET 8.0.21';runtimeVersion='8.0.21';processArchitecture='X64';osArchitecture='X64';coreLib=(Assembly-Identity (Join-Path $runtimeDirectory 'System.Private.CoreLib.dll'));files=@($runtimeFiles.ToArray());configContract=$template}
[void](Bind-Source $DotnetPath 'active-dotnet-host');[void](Bind-Source $fxrPath 'selected-hostfxr')
$dotnetIdentity=File-Identity $DotnetPath;$fxrIdentity=File-Identity $fxrPath
$bootstrapFiles=@($dotnetIdentity,$fxrIdentity)+$runtimeFiles.ToArray()
$hostSpec=[ordered]@{
    dotnet=$dotnetIdentity;dotnetRoot=$dotnetRoot;frameworkRoot=$frameworkRoot;hostFxrRoot=$fxrRoot;selectionInventory=$inventory;runtimeDirectory=$runtimeDirectory;
    bootstrapFiles=$bootstrapFiles;requiredNativeModules=@($fxrIdentity,(File-Identity (Join-Path $runtimeDirectory 'hostpolicy.dll')),(File-Identity (Join-Path $runtimeDirectory 'coreclr.dll')));
    argumentPrefix=@('exec','--runtimeconfig','{runtimeConfigPath}','{assemblyPath}');depsPolicy='framework-only-no-application-deps-json';
    environmentPolicy=[ordered]@{removePrefixes=@('DOTNET_','CORECLR_','COR_','COMPlus_','COREHOST_');set=[ordered]@{DOTNET_ROOT=$dotnetRoot;DOTNET_ROOT_X64=$dotnetRoot;DOTNET_MULTILEVEL_LOOKUP='0';DOTNET_ROLL_FORWARD='Disable';DOTNET_ROLL_FORWARD_TO_PRERELEASE='0';DOTNET_CLI_TELEMETRY_OPTOUT='1';DOTNET_SKIP_FIRST_TIME_EXPERIENCE='1'}}
}
$hostSpecJson=ConvertTo-Json -InputObject $hostSpec -Depth 60 -Compress
$buildSpec=[ordered]@{sources=@((File-Identity $coreSource),(File-Identity $mainSource));assemblyName='Lifeline.V3CompiledHostV4';entryPoint='Lifeline.V3CompiledHostV4.Program.Main';runtimeConfigTemplate=(File-Identity $configTemplate);assemblyFileName='guardian-v4.dll';runtimeConfigFileName='guardian-v4.runtimeconfig.json';buildReceiptFileName='build-receipt.json'}
# Expected static union: 386 retained parent entries plus its manifest,
# this revision's analysis and five new source/contract files. Preparation
# still measures and rejects a differing actual map before writing evidence.
if($sourceHashes.Count -ne 393 -or $identityRoles.Count -ne 393){throw 'Expected complete 393-entry V4c source/role union'}
$manifest=[ordered]@{
    schema='lifeline-v3-cost-compiled-host-manifest-v4';mechanismRevision='module-name-v4c';id=[IO.Path]::GetFileName($run);scope='mechanism-only';fixture=$true;realCostAdmitted=$false;
    createdUtc=[DateTimeOffset]::UtcNow.ToString('o');repoRoot=$repo;runRoot=$run;nodePath=$NodePath;pwshPath=$PwshPath;dotnetPath=$DotnetPath;
    runToken=[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant();
    retainedBaseline=[ordered]@{manifestPath=$baselinePath;manifestSha256=$baselineSha;sourceCount=183;sourceHashes=$baseline.sourceHashes};
    parentRevision=[ordered]@{id='v3-cost-compiled-host-v4b-r1';manifestPath=$parentPath;manifestSha256=$parentSha;sourceCount=386};
    sourceHashes=$sourceHashes;identityRoles=$identityRoles;sourceCopies=@();compilerInputs=$compilerInputs;compilerSpec=$compilerSpec;compilerRuntime=$compilerRuntime;observerRuntime=$compilerRuntime;targetRuntime=$targetRuntime;hostSpec=$hostSpec;hostSpecJson=$hostSpecJson;hostSpecSha256=(Hash-Text $hostSpecJson);buildSpec=$buildSpec;
    compilerContract='one-direct-roslyn-emit-inside-original-suite-envelope';coldContract='fresh-dotnet-process-no-entry-warmup';coreProtocolVersion=3;hostProtocolVersion=4;
    suiteTotalMs=60000;suiteKillAtMs=55000;caseTotalMs=6000;stopAtMs=2000;jobKillAtMs=4000;observerKillAtMs=5000;finalReserveMs=3000;
    caseIds=@('01-normal','02-stress','03-host-before-resume','04-host-after-resume','05-admission-rejections');jobKillTriggerIntervalMs=@(4000,5000);strictReportAndExitLimitMs=6000;automaticRetries=0;resumeForbidden=$true;
    gameDispatchCount=0;trainingUpdates=0;protocolStatus='FROZEN_BEFORE_UNIQUE_EXECUTION';compilationExecuted=$false;currentProductUnchanged=[ordered]@{}
}
foreach($name in @('GameEngine','AIEngine','MultiplayerSearch')) {
    $hash=Hash-File (Join-Path $repo ('web/web前端/'+$name+'.js'))
    if($hash -cne $baseline.currentProductUnchanged[$name]){throw "Product source changed; coordinate before a new mechanism run: $name"}
    $manifest.currentProductUnchanged[$name]=$hash
}
# No target code was executed. Create immutable evidence only after all checks.
[void][IO.Directory]::CreateDirectory($run)
$copyDir=Join-Path $run 'sources';[void][IO.Directory]::CreateDirectory($copyDir)
$copies=[Collections.Generic.List[object]]::new()
foreach($path in @($newSources|ForEach-Object {Join-Path $repo $_})+@($coreSource,$entryPath,$mainSource,$configTemplate)) {
    $original=(Resolve-Path -LiteralPath $path).Path;$copy=Join-Path $copyDir ([IO.Path]::GetFileName($original))
    [IO.File]::Copy($original,$copy,$false)
    if((Hash-File $copy) -cne $sourceHashes[$original]){throw 'Source changed during preparation; preserve incomplete run'}
    $copies.Add([ordered]@{path=$copy;original=$original;sha256=$sourceHashes[$original]})
}
$manifest.sourceCopies=@($copies.ToArray())
$bytes=[Text.UTF8Encoding]::new($false).GetBytes((($manifest|ConvertTo-Json -Depth 80)-replace "`r`n","`n")+"`n")
foreach($target in @((Join-Path $run 'manifest.json'),$outPath)) {
    $stream=[IO.File]::Open($target,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::Read)
    try {$stream.Write($bytes,0,$bytes.Length);$stream.Flush($true)} finally {$stream.Dispose()}
}
[Console]::Out.WriteLine((@{manifest=$outPath;sha256=(Hash-File $outPath);run=$run;sourceCount=$sourceHashes.Count;retainedSourceCount=183;compilerInputCount=$compilerInputs.Count;activeImplementationReferences=$references.Count;targetRuntimeFiles=$runtimeFiles.Count;bootstrapFiles=$bootstrapFiles.Count;sourceCopies=$copies.Count;compilationExecuted=$false;executionStarted=$false}|ConvertTo-Json -Compress))
