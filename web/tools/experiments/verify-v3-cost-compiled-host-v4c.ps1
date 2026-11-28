param(
    [Parameter(Mandatory=$true)][string]$RunRoot,
    [Parameter(Mandatory=$true)][string]$Out,
    [Parameter(Mandatory=$true)][string]$Manifest,
    [Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{64}$')][string]$ExpectedManifestSha256,
    [Parameter(Mandatory=$true)][long]$AbsoluteDeadlineEpochMs
)
# STATIC V4C IMPLEMENTATION: not executed or admitted. Mechanism fixtures only.
# An independent wrapper must start its 60s clock before this process, retain
# this process handle, kill its owned tree at +55s, and observe CLOSED + exit.
$suiteOrigin = [Diagnostics.Stopwatch]::GetTimestamp()
$suiteEpoch = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$ErrorActionPreference = 'Stop'
$suiteTotalMs = 60000
$caseTotalMs = 6000
$finalReserveMs = 3000
$frequency = [Diagnostics.Stopwatch]::Frequency
$utf8 = [Text.UTF8Encoding]::new($false)
$caseResults = [Collections.Generic.List[object]]::new()
$liveGuardians = [Collections.Generic.List[object]]::new()
$suiteStatus = 'FAIL_NOT_STARTED'
$suiteError = $null
$suiteDirectoryCreated = $false
$manifestData = $null
$sourceHashesBefore = [ordered]@{}
$runToken = $null
$buildReceipt = $null
$buildReceiptPath = $null
$buildReceiptSha256 = $null
$assemblyPath = $null
$runtimeConfigPath = $null
$suiteInputLeases = [Collections.Generic.List[IO.FileStream]]::new()
$builderIdentity = $null
$suiteRunRoot = $null
$buildPhases = [Collections.Generic.List[object]]::new()
$unresolvedGuardian = $false
$suiteCleanupSequence=0
$suiteCleanupPrevious=$null

function Elapsed([long]$Origin) { return ([Diagnostics.Stopwatch]::GetTimestamp()-$Origin)*1000.0/$frequency }
function Canonical([string]$Path) {
    if (-not [IO.Path]::IsPathFullyQualified($Path)) { throw "Absolute path required: $Path" }
    return [IO.Path]::GetFullPath($Path)
}
function Same-Path([string]$Left,[string]$Right) {
    return [string]::Equals((Canonical $Left),(Canonical $Right),[StringComparison]::OrdinalIgnoreCase)
}
function Hash-File([string]$Path) { return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() }
function Hash-Text([string]$Value) {
    return [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($utf8.GetBytes($Value))).ToLowerInvariant()
}
function Json([object]$Value) { return ConvertTo-Json -InputObject $Value -Depth 80 -Compress }
function Assert-JsonKeys([System.Text.Json.JsonElement]$Element,[string]$At) {
    if ($Element.ValueKind -eq [System.Text.Json.JsonValueKind]::Object) {
        $names=[Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
        foreach ($property in $Element.EnumerateObject()) {
            Assert-True ($names.Add($property.Name)) "Duplicate JSON property at $At.$($property.Name)"
            Assert-JsonKeys $property.Value "$At.$($property.Name)"
        }
    } elseif ($Element.ValueKind -eq [System.Text.Json.JsonValueKind]::Array) {
        $index=0; foreach ($child in $Element.EnumerateArray()) { Assert-JsonKeys $child "$At[$index]"; $index++ }
    }
}
function Parse-Json([string]$Text) {
    $document=[System.Text.Json.JsonDocument]::Parse($Text,[System.Text.Json.JsonDocumentOptions]::new())
    try { Assert-JsonKeys $document.RootElement '$' } finally { $document.Dispose() }
    return ConvertFrom-Json -InputObject $Text -AsHashtable -Depth 100
}
function Hash-Stream([IO.FileStream]$Stream) {
    $Stream.Position=0
    $hash=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($Stream)).ToLowerInvariant()
    $Stream.Position=0
    return $hash
}
function Lease-File([string]$Path,[string]$ExpectedHash,[object]$Leases) {
    $full=Canonical $Path
    Assert-True ($full -ceq $Path -and $ExpectedHash -cmatch '^[a-f0-9]{64}$') 'Invalid exact file identity'
    $stream=[IO.File]::Open($full,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
    try {
        Assert-True ((Hash-Stream $stream) -ceq $ExpectedHash) "Held execution/input file differs: $full"
        $Leases.Add($stream)
        return $stream
    } catch { $stream.Dispose(); throw }
}
function Stream-Bytes([IO.FileStream]$Stream) {
    $memory=[IO.MemoryStream]::new()
    try { $Stream.Position=0; $Stream.CopyTo($memory); $Stream.Position=0; return ,$memory.ToArray() }
    finally { $memory.Dispose() }
}
function Sorted-Directories([string]$Path) {
    [string[]]$names=@(Get-ChildItem -LiteralPath $Path -Directory | ForEach-Object Name)
    [Array]::Sort($names,[StringComparer]::Ordinal)
    return ,$names
}
function Assert-HostInventory {
    Assert-Equivalent $manifestData.hostSpec.selectionInventory.hostFxrVersions (Sorted-Directories $manifestData.hostSpec.hostFxrRoot) 'hostFxrVersions'
    Assert-Equivalent $manifestData.hostSpec.selectionInventory.frameworkVersions (Sorted-Directories $manifestData.hostSpec.frameworkRoot) 'frameworkVersions'
    [string[]]$paths=@(Get-ChildItem -LiteralPath $manifestData.targetRuntime.directory -File | ForEach-Object FullName)
    [Array]::Sort($paths,[StringComparer]::Ordinal)
    Assert-Equivalent @($manifestData.targetRuntime.files | ForEach-Object path) $paths 'targetRuntime.files.paths'
}
function Assert-Equivalent([object]$Expected,[object]$Actual,[string]$Location) {
    if ($Expected -is [Collections.IDictionary]) {
        Assert-True ($Actual -is [Collections.IDictionary] -and $Expected.Count -eq $Actual.Count) "Object shape differs: $Location"
        foreach ($key in $Expected.Keys) {
            Assert-True ($Actual.Contains($key)) "Missing field: $Location.$key"
            Assert-Equivalent $Expected[$key] $Actual[$key] "$Location.$key"
        }
    } elseif ($Expected -is [array]) {
        Assert-True ($Actual -is [array] -and $Expected.Count -eq $Actual.Count) "Array shape differs: $Location"
        for ($i=0;$i -lt $Expected.Count;$i++) { Assert-Equivalent $Expected[$i] $Actual[$i] "$Location[$i]" }
    } elseif ($null -eq $Expected) { Assert-True ($null -eq $Actual) "Null differs: $Location" }
    elseif ($Expected -is [bool]) { Assert-True ($Actual -is [bool] -and $Expected -eq $Actual) "Boolean differs: $Location" }
    elseif ($Expected -is [string]) { Assert-True ($Actual -is [string] -and $Expected -ceq $Actual) "String differs: $Location" }
    else { Assert-True ($null -ne $Actual -and $Actual -isnot [bool] -and $Actual -isnot [string] -and $Expected -eq $Actual) "Number differs: $Location" }
}
function Assembly-Identity([string]$Path) {
    $full=Canonical $Path
    $name=[Reflection.AssemblyName]::GetAssemblyName($full)
    $stream=[IO.File]::OpenRead($full)
    $reader=$null
    try {
        $reader=[Reflection.PortableExecutable.PEReader]::new($stream)
        $metadata=[Reflection.Metadata.PEReaderExtensions]::GetMetadataReader($reader)
        $definition=$metadata.GetModuleDefinition()
        $mvid=$metadata.GetGuid($definition.Mvid).ToString()
    } finally { if ($reader) {$reader.Dispose()}; $stream.Dispose() }
    return [ordered]@{path=$full;sha256=(Hash-File $full);bytes=(Get-Item -LiteralPath $full).Length;assemblyVersion=$name.Version.ToString();mvid=$mvid}
}
function Build-Phase([string]$Phase,[object]$Detail) {
    $row=[ordered]@{event='BUILD_PHASE';phase=$Phase;originTimestamp=[string]$suiteOrigin;
        timestamp=[string][Diagnostics.Stopwatch]::GetTimestamp();timestampFrequency=$frequency;elapsedMs=(Elapsed $suiteOrigin);
        manifestSha256=$ExpectedManifestSha256;runToken=$runToken;detail=$Detail}
    $buildPhases.Add($row)
    [Console]::Out.WriteLine((Json $row)); [Console]::Out.Flush()
}
function Build-Guardian {
    Build-Phase 'BUILD_PREPARATION_STARTED' @{suiteRunRoot=$suiteRunRoot}
    $started=[Diagnostics.Stopwatch]::GetTimestamp()
    $buildDirectory=Join-Path $suiteRunRoot 'build'
    Assert-True (-not (Test-Path -LiteralPath $buildDirectory)) 'Build directory must be fresh; no prior artifact reuse'
    [void][IO.Directory]::CreateDirectory($buildDirectory)
    $script:assemblyPath=Join-Path $buildDirectory $manifestData.buildSpec.assemblyFileName
    $script:runtimeConfigPath=Join-Path $buildDirectory $manifestData.buildSpec.runtimeConfigFileName
    $script:buildReceiptPath=Join-Path $buildDirectory $manifestData.buildSpec.buildReceiptFileName
    $current=[Diagnostics.Process]::GetCurrentProcess()
    try { $script:builderIdentity=@{pid=$current.Id;creationFileTime=$current.StartTime.ToUniversalTime().ToFileTimeUtc().ToString();imagePath=$pwshPath;imageSha256=$manifestData.sourceHashes[$pwshPath];exitProof='same-checker-process-still-running'} }
    finally {$current.Dispose()}
    $compileError=$null; $emitInvoked=$false; $emitCompleted=$false; $emitSucceeded=$false; $emitCount=0; $emitAttempted=$false; $emitMethodIdentity=$null; $loaded=$false
    $artifactIdentity=$null; $configIdentity=$null; $entryPoint=$null; $entrySignature=$null; $peEntryToken=$null
    $entryPointDisplay=[ordered]@{method=$null;attemptCount=0;actualInvocationCount=0;returned=$false;result=$null;error=$null;failureStage=$null}
    $compilationOptionsObservation=$null
    $observedReferences=[Collections.Generic.List[object]]::new()
    $observedPaths=[Collections.Generic.List[string]]::new()
    $diagnostics=[Collections.Generic.List[string]]::new()
    $inputBefore=[ordered]@{}; $inputAfter=[ordered]@{}
    $buildLeases=[Collections.Generic.List[IO.FileStream]]::new()
    $heldInputs=@{}
    try {
        Assert-True ((Remaining-Suite) -gt ($caseTotalMs+$finalReserveMs)) 'No complete case remains before the unique build'
        Assert-True ($manifestData.compilerInputs.Count -eq 174 -and $manifestData.compilerSpec.references.Count -eq 168) 'Exactly 168 net8 implementation references plus six compiler inputs required'
        foreach ($entry in $manifestData.compilerInputs.GetEnumerator()) {
            Assert-True ($manifestData.sourceHashes[$entry.Key] -ceq $entry.Value) 'Compiler input omitted from the complete source map'
            $heldInputs[$entry.Key]=Lease-File $entry.Key $entry.Value $buildLeases
            $inputBefore[$entry.Key]=$entry.Value
        }
        foreach ($source in $manifestData.buildSpec.sources) {
            Assert-True ($manifestData.sourceHashes[$source.path] -ceq $source.sha256) 'Build source omitted from the complete source map'
            $heldInputs[$source.path]=Lease-File $source.path $source.sha256 $buildLeases
            Assert-True ($heldInputs[$source.path].Length -eq $source.bytes) 'Build source size differs'
            $inputBefore[$source.path]=$source.sha256
        }
        $template=$manifestData.buildSpec.runtimeConfigTemplate
        $heldInputs[$template.path]=Lease-File $template.path $template.sha256 $buildLeases
        $inputBefore[$template.path]=$template.sha256
        $currentRuntime=[ordered]@{frameworkDescription=[Runtime.InteropServices.RuntimeInformation]::FrameworkDescription;runtimeVersion=[Environment]::Version.ToString();processArchitecture=[Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture.ToString();osArchitecture=[Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString();coreLib=(Assembly-Identity ([object].Assembly.Location))}
        Assert-Equivalent $manifestData.compilerRuntime $currentRuntime 'compilerRuntime'
        Assert-Equivalent $manifestData.observerRuntime $currentRuntime 'observerRuntime'
        $spec=$manifestData.compilerSpec
        Assert-True ($spec.engine -ceq 'Roslyn-CSharpCompilation' -and $spec.language -ceq 'CSharp' -and $spec.languageVersion -ceq 'CSharp12' -and $spec.outputKind -ceq 'ConsoleApplication' -and $spec.platform -ceq 'X64' -and $spec.optimizationLevel -ceq 'Release' -and $spec.deterministic -is [bool] -and $spec.deterministic -eq $true -and $spec.allowUnsafe -is [bool] -and $spec.allowUnsafe -eq $false -and $spec.nullableContextOptions -ceq 'Disable' -and $spec.mainTypeName -ceq 'Lifeline.V3CompiledHostV4.Program') 'Frozen compiler options differ'
        Assert-True ($spec.referenceMode -ceq 'explicit-net8-runtime-implementation-assemblies' -and $spec.requireObservedCompilationReferences -is [bool] -and $spec.requireObservedCompilationReferences -eq $true) 'Explicit implementation references must be observed'
        Assert-True ($spec.powershellVersion -ceq $PSVersionTable.PSVersion.ToString()) 'Compiler PowerShell version differs'
        foreach ($pair in @(@('sma','System.Management.Automation.dll'),@('codeAnalysis','Microsoft.CodeAnalysis.dll'),@('codeAnalysisCSharp','Microsoft.CodeAnalysis.CSharp.dll'),@('reflectionMetadata','System.Reflection.Metadata.dll'),@('collectionsImmutable','System.Collections.Immutable.dll'))) {
            $path=Join-Path (Split-Path -Parent $pwshPath) $pair[1]
            Assert-Equivalent $spec[$pair[0]] (Assembly-Identity $path) "compilerSpec.$($pair[0])"
        }
        # Load the frozen compiler APIs once in this checker. No compiler process,
        # source warmup, throwaway compilation or alternate build path exists.
        [void][Reflection.Assembly]::LoadFrom($spec.codeAnalysis.path)
        [void][Reflection.Assembly]::LoadFrom($spec.codeAnalysisCSharp.path)
        foreach ($pair in @(@('Microsoft.CodeAnalysis',$spec.codeAnalysis),@('Microsoft.CodeAnalysis.CSharp',$spec.codeAnalysisCSharp),@('System.Management.Automation',$spec.sma),@('System.Reflection.Metadata',$spec.reflectionMetadata),@('System.Collections.Immutable',$spec.collectionsImmutable))) {
            $assemblies=@([AppDomain]::CurrentDomain.GetAssemblies() | Where-Object {$_.GetName().Name -ceq $pair[0]})
            Assert-True ($assemblies.Count -eq 1 -and (Same-Path $assemblies[0].Location $pair[1].path) -and $assemblies[0].ManifestModule.ModuleVersionId.ToString() -ceq $pair[1].mvid) "Actually loaded compiler identity differs: $($pair[0])"
        }
        $parseOptions=[Microsoft.CodeAnalysis.CSharp.CSharpParseOptions]::Default.WithLanguageVersion([Microsoft.CodeAnalysis.CSharp.LanguageVersion]::CSharp12)
        $trees=[Collections.Generic.List[Microsoft.CodeAnalysis.SyntaxTree]]::new()
        foreach ($source in $manifestData.buildSpec.sources) {
            $sourceText=[Text.UTF8Encoding]::new($false,$true).GetString((Stream-Bytes $heldInputs[$source.path]))
            $trees.Add([Microsoft.CodeAnalysis.CSharp.CSharpSyntaxTree]::ParseText($sourceText,$parseOptions,$source.path,$utf8,[Threading.CancellationToken]::None))
        }
        $references=[Collections.Generic.List[Microsoft.CodeAnalysis.MetadataReference]]::new()
        $previous=''
        foreach ($reference in $spec.references) {
            Assert-True ((Same-Path ([IO.Path]::GetDirectoryName($reference.path)) $manifestData.targetRuntime.directory) -and [String]::CompareOrdinal($previous,$reference.path) -lt 0 -and $heldInputs.ContainsKey($reference.path)) 'Active references must be the sorted selected net8 implementation list'
            Assert-Equivalent $reference (Assembly-Identity $reference.path) 'compiler-reference'
            $previous=$reference.path
            $references.Add([Microsoft.CodeAnalysis.MetadataReference]::CreateFromFile($reference.path,[Microsoft.CodeAnalysis.MetadataReferenceProperties]::Assembly,$null))
        }
        # V4c changes only moduleName; all other constructor arguments remain
        # frozen, including both key-string arguments. No null normalization.
        $moduleName=$manifestData.buildSpec.assemblyFileName
        Assert-True ($moduleName -is [string] -and $moduleName -ceq 'guardian-v4.dll') 'Exact nonempty frozen module filename required before construction'
        # All 27 arguments select the inventoried public constructor explicitly;
        # do not depend on PowerShell supplying C# optional-argument defaults.
        $options=[Microsoft.CodeAnalysis.CSharp.CSharpCompilationOptions]::new(
            [Microsoft.CodeAnalysis.OutputKind]::ConsoleApplication,$false,$moduleName,$spec.mainTypeName,'Script',$null,
            [Microsoft.CodeAnalysis.OptimizationLevel]::Release,$false,$false,$null,$null,[Collections.Immutable.ImmutableArray[byte]]::Empty,$null,
            [Microsoft.CodeAnalysis.Platform]::X64,[Microsoft.CodeAnalysis.ReportDiagnostic]::Default,4,$null,$true,$true,
            $null,$null,$null,$null,$null,$false,[Microsoft.CodeAnalysis.MetadataImportOptions]::Public,[Microsoft.CodeAnalysis.NullableContextOptions]::Disable)
        # Capture actual constructed properties before the single Create.
        # Initialize first and write each value separately, preserving partial
        # observation if a getter fails. Direct string values retain null/"".
        $compilationOptionsObservation=[ordered]@{stage='reading-constructed-options';timestamp=[string][Diagnostics.Stopwatch]::GetTimestamp();values=[ordered]@{};error=$null}
        try {
            $compilationOptionsObservation.values.moduleName=$options.ModuleName
            $compilationOptionsObservation.values.mainTypeName=$options.MainTypeName
            $compilationOptionsObservation.values.scriptClassName=$options.ScriptClassName
            $compilationOptionsObservation.values.cryptoKeyContainer=$options.CryptoKeyContainer
            $compilationOptionsObservation.values.cryptoKeyFile=$options.CryptoKeyFile
            $compilationOptionsObservation.values.outputKind=$options.OutputKind.ToString()
            $compilationOptionsObservation.values.platform=$options.Platform.ToString()
            $compilationOptionsObservation.values.optimizationLevel=$options.OptimizationLevel.ToString()
            $compilationOptionsObservation.values.deterministic=$options.Deterministic
            $compilationOptionsObservation.values.allowUnsafe=$options.AllowUnsafe
            $compilationOptionsObservation.values.nullableContextOptions=$options.NullableContextOptions.ToString()
            $compilationOptionsObservation.values.publicSign=$options.PublicSign
            $compilationOptionsObservation.values.delaySign=$options.DelaySign
            $compilationOptionsObservation.values.cryptoPublicKeyLength=$options.CryptoPublicKey.Length
            $compilationOptionsObservation.values.checkOverflow=$options.CheckOverflow
            $compilationOptionsObservation.values.concurrentBuild=$options.ConcurrentBuild
            $compilationOptionsObservation.values.reportSuppressedDiagnostics=$options.ReportSuppressedDiagnostics
            $compilationOptionsObservation.values.warningLevel=$options.WarningLevel
            $compilationOptionsObservation.values.generalDiagnosticOption=$options.GeneralDiagnosticOption.ToString()
            $compilationOptionsObservation.values.metadataImportOptions=$options.MetadataImportOptions.ToString()
            $compilationOptionsObservation.stage='validating-module-name'
            Assert-True ($compilationOptionsObservation.values.moduleName -is [string] -and $compilationOptionsObservation.values.moduleName -ceq $moduleName) 'Constructed ModuleName differs from the frozen filename'
            $compilationOptionsObservation.stage='before-unique-compilation-create'
        } catch {
            $compilationOptionsObservation.error=$_.Exception.ToString()
            throw
        }
        $compilation=[Microsoft.CodeAnalysis.CSharp.CSharpCompilation]::Create($manifestData.buildSpec.assemblyName,[Microsoft.CodeAnalysis.SyntaxTree[]]$trees.ToArray(),[Microsoft.CodeAnalysis.MetadataReference[]]$references.ToArray(),$options)
        foreach ($reference in $compilation.References) {
            $observedPaths.Add([string]$reference.Display)
            $observedReferences.Add((Assembly-Identity ([string]$reference.Display)))
        }
        Assert-Equivalent @($spec.references | ForEach-Object path) @($observedPaths.ToArray()) 'observedCompilationReferencePaths'
        Assert-Equivalent $spec.references @($observedReferences.ToArray()) 'observedCompilationReferences'
        $symbol=$compilation.GetEntryPoint([Threading.CancellationToken]::None)
        Assert-True ($null -ne $symbol -and $symbol.IsStatic -and $symbol.ReturnType.SpecialType.ToString() -ceq 'System_Int32' -and $symbol.Parameters.Length -eq 1) 'Exactly static int Main(string[]) is required'
        $parameterType=[Microsoft.CodeAnalysis.IArrayTypeSymbol]$symbol.Parameters[0].Type
        Assert-True ($parameterType.Rank -eq 1 -and $parameterType.ElementType.SpecialType.ToString() -ceq 'System_String') 'Entry point parameter differs'
        # V4C selects the public ISymbol member explicitly. Roslyn implements
        # this member explicitly; a dynamic call on ContainingType did not
        # bind the intended one-argument operation in the frozen V4 r1.
        # Reuse the existing symbol/Compilation. No fallback or extra query.
        $displayStage='method-selection'
        try {
            $displayMethod=[Microsoft.CodeAnalysis.ISymbol].GetMethod('ToDisplayString',[Type[]]@([Microsoft.CodeAnalysis.SymbolDisplayFormat]))
            Assert-True ($null -ne $displayMethod -and $displayMethod.IsPublic -and -not $displayMethod.IsStatic -and $displayMethod.DeclaringType -eq [Microsoft.CodeAnalysis.ISymbol] -and $displayMethod.ReturnType -eq [string]) 'Exact public ISymbol.ToDisplayString API required'
            $displayParameters=$displayMethod.GetParameters()
            Assert-True ($displayParameters.Count -eq 1 -and $displayParameters[0].ParameterType -eq [Microsoft.CodeAnalysis.SymbolDisplayFormat]) 'Exact single SymbolDisplayFormat parameter required'
            Assert-True ((Same-Path $displayMethod.Module.Assembly.Location $spec.codeAnalysis.path) -and $displayMethod.Module.ModuleVersionId.ToString() -ceq $spec.codeAnalysis.mvid) 'Selected display API differs from the loaded frozen compiler'
            $entryPointDisplay.method=[ordered]@{declaringType=$displayMethod.DeclaringType.FullName;name=$displayMethod.Name;metadataToken=$displayMethod.MetadataToken;parameterTypes=@($displayParameters | ForEach-Object {$_.ParameterType.FullName});returnType=$displayMethod.ReturnType.FullName;assemblyPath=$displayMethod.Module.Assembly.Location;assemblySha256=$spec.codeAnalysis.sha256;mvid=$displayMethod.Module.ModuleVersionId.ToString()}
            $displayStage='argument-check'
            $displayTarget=$symbol.ContainingType
            [object[]]$displayArguments=@([Microsoft.CodeAnalysis.SymbolDisplayFormat]::CSharpErrorMessageFormat)
            Assert-True ($displayMethod.DeclaringType.IsInstanceOfType($displayTarget) -and $displayParameters[0].ParameterType.IsInstanceOfType($displayArguments[0])) 'Display target or explicit argument differs from the selected interface API'
            $displayStage='invoke'
            $entryPointDisplay.attemptCount=1
            try {
                $displayResult=$displayMethod.Invoke([object]$displayTarget,$displayArguments)
                $entryPointDisplay.actualInvocationCount=1
                $entryPointDisplay.returned=$true
                $entryPointDisplay.result=$displayResult
            } catch {
                # Binding failures have attempt=1, actual=0. A return or a
                # target exception is the evidence that the selected API ran.
                $displayFailure=$_.Exception
                while ($null -ne $displayFailure) {
                    if ($displayFailure -is [Reflection.TargetInvocationException]) { $entryPointDisplay.actualInvocationCount=1;break }
                    $displayFailure=$displayFailure.InnerException
                }
                $displayStage=if($entryPointDisplay.actualInvocationCount -eq 1){'invoke-target'}else{'invoke-binding'}
                throw
            }
            $displayStage='result-check'
            Assert-True ($displayResult -is [string] -and -not [string]::IsNullOrEmpty($displayResult)) 'ISymbol display did not return a nonempty type name'
            $entryPoint=$displayResult+'.'+$symbol.Name
            Assert-True ($entryPoint -ceq $manifestData.buildSpec.entryPoint) 'Observed compilation entry point differs'
        } catch {
            $entryPointDisplay.error=$_.Exception.ToString()
            $entryPointDisplay.failureStage=$displayStage
            throw
        }
        $entrySignature=[ordered]@{isStatic=$true;returnType='System.Int32';parameterTypes=@('System.String[]')}
        $emitMethods=@([Microsoft.CodeAnalysis.Compilation].GetMethods([Reflection.BindingFlags]'Public,Instance') | Where-Object {$_.Name -ceq 'Emit' -and $_.GetParameters().Count -eq 11})
        Assert-True ($emitMethods.Count -eq 1) 'Exactly one frozen public eleven-argument Emit API required'
        $emitMethod=$emitMethods[0];$emitParameters=$emitMethod.GetParameters()
        $emitParameterNames=@('peStream','pdbStream','xmlDocumentationStream','win32Resources','manifestResources','options','debugEntryPoint','sourceLinkStream','embeddedTexts','metadataPEStream','cancellationToken')
        Assert-Equivalent $emitParameterNames @($emitParameters | ForEach-Object Name) 'Emit parameter names'
        Assert-True ($emitParameters[0].ParameterType -eq [IO.Stream] -and $emitParameters[10].ParameterType -eq [Threading.CancellationToken] -and $emitMethod.ReturnType.FullName -ceq 'Microsoft.CodeAnalysis.Emit.EmitResult') 'Frozen Emit API signature differs'
        $emitMethodIdentity=[ordered]@{declaringType=$emitMethod.DeclaringType.FullName;name=$emitMethod.Name;metadataToken=$emitMethod.MetadataToken;parameterNames=$emitParameterNames;parameterTypes=@($emitParameters | ForEach-Object {$_.ParameterType.FullName});returnType=$emitMethod.ReturnType.FullName;invocationForm='single-MethodInfo.Invoke'}
        Build-Phase 'BEFORE_UNIQUE_ROSLYN_EMIT' @{assemblyPath=$assemblyPath;sourceCount=$trees.Count;referenceCount=$references.Count;entryPoint=$entryPoint}
        $output=[IO.File]::Open($assemblyPath,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::Read)
        try {
            [object[]]$emitArguments=@($output,$null,$null,$null,$null,$null,$null,$null,$null,$null,[Threading.CancellationToken]::None)
            for ($i=0;$i -lt $emitArguments.Length;$i++) {
                Assert-True (($null -eq $emitArguments[$i] -and -not $emitParameters[$i].ParameterType.IsValueType) -or ($null -ne $emitArguments[$i] -and $emitParameters[$i].ParameterType.IsInstanceOfType($emitArguments[$i]))) 'Emit argument does not match the preselected API'
            }
            $emitAttempted=$true
            try {
                $emit=$emitMethod.Invoke($compilation,$emitArguments)
                $emitInvoked=$true; $emitCount=1
            } catch {
                # PowerShell may wrap reflection's TargetInvocationException
                # in MethodInvocationException. Inspect the whole exception
                # chain; only the target wrapper proves actual entry.
                $failure=$_.Exception
                while ($null -ne $failure) {
                    if ($failure -is [Reflection.TargetInvocationException]) { $emitInvoked=$true;$emitCount=1;break }
                    $failure=$failure.InnerException
                }
                throw
            }
            $emitCompleted=$true; $emitSucceeded=$emit.Success
            foreach ($diagnostic in $emit.Diagnostics) { $diagnostics.Add($diagnostic.ToString()) }
            $output.Flush($true)
        } finally { $output.Dispose() }
        Build-Phase 'AFTER_UNIQUE_ROSLYN_EMIT' @{emitCompleted=$emitCompleted;emitSucceeded=$emitSucceeded;actualEmitInvocations=$emitCount}
        Assert-True $emitSucceeded 'Unique Roslyn Emit failed; no retry or alternate compiler'
        $configBytes=Stream-Bytes $heldInputs[$template.path]
        Assert-Equivalent $manifestData.targetRuntime.configContract (Parse-Json ($utf8.GetString($configBytes))) 'runtimeConfigContract'
        $configOutput=[IO.File]::Open($runtimeConfigPath,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::Read)
        try {$configOutput.Write($configBytes,0,$configBytes.Length);$configOutput.Flush($true)} finally {$configOutput.Dispose()}
        $configIdentity=[ordered]@{path=$runtimeConfigPath;sha256=(Hash-File $runtimeConfigPath);bytes=$configBytes.Length}
        Assert-True ($configIdentity.sha256 -ceq $template.sha256) 'Generated runtimeconfig differs from exact template bytes'
        Build-Phase 'POST_BUILD_INPUT_CHECK_START' @{inputCount=$heldInputs.Count}
        foreach ($path in $heldInputs.Keys) {
            $inputAfter[$path]=Hash-Stream $heldInputs[$path]
            Assert-True ($inputAfter[$path] -ceq $inputBefore[$path]) "Frozen build input changed: $path"
        }
        Build-Phase 'POST_BUILD_INPUT_CHECK_END' @{inputsUnchanged=$true;actualReferencesObserved=$true}
        $identity=Assembly-Identity $assemblyPath
        $peStream=[IO.File]::OpenRead($assemblyPath);$peReader=$null
        try {$peReader=[Reflection.PortableExecutable.PEReader]::new($peStream);$peEntryToken=$peReader.PEHeaders.CorHeader.EntryPointTokenOrRelativeVirtualAddress;Assert-True ($peEntryToken -gt 0 -and $peReader.PEHeaders.CoffHeader.Machine.ToString() -ceq 'Amd64') 'Compiled console PE entry point/architecture differs'}
        finally {if($peReader){$peReader.Dispose()};$peStream.Dispose()}
        Build-Phase 'OUTPUT_LOAD_START' @{assemblyPath=$assemblyPath;purpose='observer-witness-only-no-Main-call'}
        $assembly=[Reflection.Assembly]::LoadFrom($assemblyPath)
        Assert-True ((Same-Path $assembly.Location $assemblyPath) -and $assembly.ManifestModule.ModuleVersionId.ToString() -ceq $identity.mvid) 'Loaded observer helper differs from unique console artifact'
        $method=$assembly.EntryPoint
        Assert-True ($null -ne $method -and $method.IsStatic -and $method.ReturnType.FullName -ceq 'System.Int32' -and ($method.DeclaringType.FullName+'.'+$method.Name) -ceq $entryPoint -and $method.MetadataToken -eq $peEntryToken) 'Loaded console entry-point metadata differs'
        $parameters=$method.GetParameters()
        Assert-True ($parameters.Count -eq 1 -and $parameters[0].ParameterType.FullName -ceq 'System.String[]') 'Loaded console entry-point parameters differ'
        Assert-True ($null -ne $assembly.GetType('Lifeline.V3JobV3.HandleWitness',$false)) 'Observer witness type missing'
        $artifactIdentity=[ordered]@{name=$assembly.GetName().Name;version=$assembly.GetName().Version.ToString();mvid=$identity.mvid;bytes=$identity.bytes}
        $loaded=$true
        Build-Phase 'OUTPUT_LOAD_END' @{identity=$artifactIdentity;observerRuntime=$currentRuntime;entryInvoked=$false}
    } catch { $compileError=$_.Exception.ToString() }
    finally {foreach($lease in $buildLeases){$lease.Dispose()}}
    $finished=[Diagnostics.Stopwatch]::GetTimestamp()
    $script:buildReceipt=[ordered]@{
        schema='lifeline-v3-cost-compiled-host-build-v4';mechanismRevision='module-name-v4c';fixture=$true;uniqueBuild=$true;buildMethod='roslyn-direct-emit';buildTaskCount=1;
        emitAttempted=$emitAttempted;emitAttemptCount=$(if($emitAttempted){1}else{0});emitInvoked=$emitInvoked;emitCompleted=$emitCompleted;emitSucceeded=$emitSucceeded;actualEmitCount=$emitCount;actualEmitInvocations=$emitCount;emitMethod=$emitMethodIdentity;
        suiteRunRoot=$suiteRunRoot;manifestPath=$Manifest;manifestSha256=$ExpectedManifestSha256;runToken=$runToken;
        sources=$manifestData.buildSpec.sources;buildSpec=$manifestData.buildSpec;compilerInputs=$manifestData.compilerInputs;compilerSpec=$manifestData.compilerSpec;compilationOptionsObservation=$compilationOptionsObservation;
        compilerRuntime=$manifestData.compilerRuntime;observerRuntime=$manifestData.observerRuntime;targetRuntime=$manifestData.targetRuntime;hostSpecSha256=$manifestData.hostSpecSha256;
        inputHashesBefore=$inputBefore;inputHashesAfter=$inputAfter;observedCompilationReferencePaths=@($observedPaths.ToArray());observedCompilationReferences=@($observedReferences.ToArray());
        entryPoint=$entryPoint;entryPointSignature=$entrySignature;assemblyEntryPointToken=$peEntryToken;entryPointDisplay=$entryPointDisplay;
        assemblyPath=$assemblyPath;assemblySha256=$(if(Test-Path -LiteralPath $assemblyPath){Hash-File $assemblyPath}else{$null});assemblyIdentity=$artifactIdentity;assemblyLoaded=$loaded;
        runtimeConfigPath=$runtimeConfigPath;runtimeConfigSha256=$(if($configIdentity){$configIdentity.sha256}else{$null});runtimeConfigIdentity=$configIdentity;runtimeConfigContract=$manifestData.targetRuntime.configContract;depsPolicy=$manifestData.hostSpec.depsPolicy;
        originTimestamp=[string]$suiteOrigin;originEpochMs=$suiteEpoch;absoluteDeadlineEpochMs=$AbsoluteDeadlineEpochMs;timestampFrequency=$frequency;buildStartedTimestamp=[string]$started;buildFinishedTimestamp=[string]$finished;
        buildInProcess=$true;builder=$builderIdentity;buildSucceeded=($emitInvoked -and $emitCompleted -and $emitSucceeded -and $loaded -and -not $compileError);
        diagnostics=@($diagnostics.ToArray());error=$compileError;compilerProcessSpawned=$false;compilerProcessExitVerified=$false;entryInvoked=$false;realCostAdmitted=$false;
        referenceClosureAssumption='Explicit selected net8 runtime implementation metadata references observed through Compilation.References; not a reference pack or complete Windows/native dependency closure'
    }
    Write-Fresh $buildReceiptPath $buildReceipt
    $script:buildReceiptSha256=Hash-File $buildReceiptPath
    [Console]::Out.WriteLine((Json @{event='BUILD_CLOSED';path=$buildReceiptPath;sha256=$buildReceiptSha256;assemblyPath=$assemblyPath;assemblySha256=$buildReceipt.assemblySha256;runtimeConfigPath=$runtimeConfigPath;runtimeConfigSha256=$buildReceipt.runtimeConfigSha256;runToken=$runToken;manifestSha256=$ExpectedManifestSha256;originTimestamp=[string]$suiteOrigin;buildStartedTimestamp=[string]$started;buildFinishedTimestamp=[string]$finished;elapsedAfterCloseMs=(Elapsed $suiteOrigin);buildSucceeded=$buildReceipt.buildSucceeded;actualEmitCount=$emitCount;actualEmitInvocations=$emitCount}))
    [Console]::Out.Flush()
    Assert-True $buildReceipt.buildSucceeded "Unique shared console build failed: $compileError"
}

function Write-Fresh([string]$Path,[object]$Value) {
    $bytes = $utf8.GetBytes((Json $Value)+"`n")
    $stream = [IO.File]::Open($Path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::Read)
    try { $stream.Write($bytes,0,$bytes.Length); $stream.Flush($true) } finally { $stream.Dispose() }
}
function Append-Journal([object]$Case,[string]$Kind,[object]$Value) {
    if ($Case.closed -eq $true) {
        $late=[ordered]@{sequence=$script:suiteCleanupSequence+1;kind=$Kind;caseId=$Case.id;
            suiteElapsedMs=(Elapsed $suiteOrigin);caseElapsedMs=(Elapsed $Case.origin);
            sealedCaseJournalHash=$Case.journalPrevious;previous=$script:suiteCleanupPrevious;value=$Value}
        $late.sha256=Hash-Text (Json $late)
        $bytes=$utf8.GetBytes((Json $late)+"`n")
        $stream=[IO.File]::Open((Join-Path $suiteRunRoot 'suite-cleanup.ndjson'),[IO.FileMode]::Append,[IO.FileAccess]::Write,[IO.FileShare]::Read)
        try {$stream.Write($bytes,0,$bytes.Length);$stream.Flush($true)} finally {$stream.Dispose()}
        $script:suiteCleanupSequence=$late.sequence; $script:suiteCleanupPrevious=$late.sha256
        return
    }
    $row = [ordered]@{sequence=$Case.journalSequence+1;kind=$Kind;elapsedMs=(Elapsed $Case.origin);previous=$Case.journalPrevious;value=$Value}
    $row.sha256 = Hash-Text (Json $row)
    $bytes = $utf8.GetBytes((Json $row)+"`n")
    $stream = [IO.File]::Open($Case.journal,[IO.FileMode]::Append,[IO.FileAccess]::Write,[IO.FileShare]::Read)
    try { $stream.Write($bytes,0,$bytes.Length); $stream.Flush($true) } finally { $stream.Dispose() }
    $Case.journalSequence = $row.sequence
    $Case.journalPrevious = $row.sha256
}
function Assert-True([bool]$Value,[string]$Message) { if (-not $Value) { throw $Message } }
function Remaining-Suite {
    return [Math]::Min($suiteTotalMs-(Elapsed $suiteOrigin),$AbsoluteDeadlineEpochMs-[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())
}
function Assert-CaseTime([object]$Case) {
    if ((Elapsed $Case.origin) -ge $caseTotalMs -or (Remaining-Suite) -le 0) { throw 'Immutable case or external suite deadline exhausted' }
}
function New-Token { return [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant() }
function New-Request([string]$Directory,[string]$Mode,[string]$Token) {
    [void][IO.Directory]::CreateDirectory($Directory)
    $request = [ordered]@{
        schema='lifeline-v3-cost-job-mechanism-request-v3';fixture=$true;mode=$Mode;
        runRoot=$Directory;repoRoot=$repoRoot;entryPath=$entryPath;nodePath=$nodePath;
        launchToken=$Token;sourceHashes=$manifestData.sourceHashes;
        suiteRunRoot=$suiteRunRoot;manifestPath=$Manifest;manifestSha256=$ExpectedManifestSha256;runToken=$runToken;
        assemblyPath=$assemblyPath;buildReceiptPath=$buildReceiptPath;buildReceiptSha256=$buildReceiptSha256;
        hostBinding=[ordered]@{schema='lifeline-v3-cost-compiled-host-binding-v4';hostSpecSha256=$manifestData.hostSpecSha256;runtimeConfigPath=$runtimeConfigPath;runtimeConfigSha256=$buildReceipt.runtimeConfigSha256;assemblySha256=$buildReceipt.assemblySha256;entryPoint=$buildReceipt.entryPoint;hostProtocolVersion=4};
        suiteOriginTimestamp=[string]$suiteOrigin;checkerPid=$builderIdentity.pid;checkerCreationFileTime=$builderIdentity.creationFileTime;
        expectedMembers=$(if ($Mode -in @('normal','before-resume')) {1} else {3});
        createdEpochMs=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    }
    return $request
}
function New-Case([string]$Id,[string]$Mode) {
    if ((Remaining-Suite) -lt ($caseTotalMs+$finalReserveMs)) { throw 'No complete six-second case plus fixed final reserve remains' }
    $directory = Join-Path $RunRoot $Id
    Assert-True (-not [IO.Directory]::Exists($directory)) 'Case output must be fresh'
    [void][IO.Directory]::CreateDirectory($directory)
    $case = @{
        id=$Id;mode=$Mode;directory=$directory;journal=(Join-Path $directory 'journal.ndjson');
        journalSequence=0;journalPrevious=$null;events=[Collections.Generic.List[object]]::new();
        handles=[Collections.Generic.List[object]]::new();guardians=[Collections.Generic.List[object]]::new();
        status='FAIL_NOT_FINISHED';error=$null;origin=0L;originEpochMs=0L;resultPath=(Join-Path $directory 'result.json');closed=$false;
        fixtureEvidence=$null;negativeResults=[Collections.Generic.List[object]]::new();duplicateResult=$null;
        forcedCleanup=[Collections.Generic.List[object]]::new();bootstrapChecks=[Collections.Generic.List[object]]::new()
    }
    # Request/source preparation is charged to the enclosing suite. The case
    # origin is set once before the first per-case bootstrap file check.
    return $case
}
function Start-Guardian([object]$Case,[string]$Directory,[string]$Mode,[string]$Token,[string]$Report,[string]$Tag,[string]$ExpectedRequestSha256) {
    if ($Case.origin -eq 0) {
        $Case.origin=[Diagnostics.Stopwatch]::GetTimestamp()
        $Case.originEpochMs=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    }
    # This origin precedes every per-invocation bootstrap check and is never
    # reset for the active duplicate or the three negative-table invocations.
    Assert-CaseTime $Case
    $leases=[Collections.Generic.List[IO.FileStream]]::new()
    $bootstrap=[ordered]@{tag=$Tag;startedAtMs=(Elapsed $Case.origin);finishedAtMs=$null;completed=0;required=191;success=$false;error=$null;requestSha256=$ExpectedRequestSha256;hostSpecSha256=$manifestData.hostSpecSha256;removedEnvironmentNames=@();effectiveResolverEnvironment=$null}
    $Case.bootstrapChecks.Add($bootstrap)
    $item=$null
    try {
        Assert-HostInventory
        Assert-Equivalent @('exec','--runtimeconfig','{runtimeConfigPath}','{assemblyPath}') $manifestData.hostSpec.argumentPrefix 'host argument prefix'
        Assert-True ($manifestData.hostSpec.depsPolicy -ceq 'framework-only-no-application-deps-json' -and -not (Test-Path -LiteralPath ([IO.Path]::ChangeExtension($assemblyPath,'.deps.json')))) 'Unexpected application dependency manifest'
        Assert-True ($manifestData.hostSpec.bootstrapFiles.Count -eq 186) 'Exact 186-file bootstrap required'
        $seen=[Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
        foreach ($identity in $manifestData.hostSpec.bootstrapFiles) {
            Assert-True ($seen.Add([string]$identity.path) -and $manifestData.sourceHashes[$identity.path] -ceq $identity.sha256) 'Invalid or duplicate selected bootstrap identity'
            $stream=Lease-File $identity.path $identity.sha256 $leases
            Assert-True ($stream.Length -eq $identity.bytes) 'Selected bootstrap file size differs'
            $bootstrap.completed++
            Assert-CaseTime $Case
        }
        foreach ($identity in @(@{path=$assemblyPath;sha256=$buildReceipt.assemblySha256;bytes=$buildReceipt.assemblyIdentity.bytes},$buildReceipt.runtimeConfigIdentity,@{path=$Manifest;sha256=$ExpectedManifestSha256},@{path=$buildReceiptPath;sha256=$buildReceiptSha256})) {
            $stream=Lease-File $identity.path $identity.sha256 $leases
            if ($identity.Contains('bytes')) { Assert-True ($stream.Length -eq $identity.bytes) 'Output bootstrap file size differs' }
            $bootstrap.completed++
            Assert-CaseTime $Case
        }
        # Bind only these raw bytes. Invalid request semantics and an existing
        # output must reach Main, where the original negative cause is checked.
        [void](Lease-File (Join-Path $Directory 'request.json') $ExpectedRequestSha256 $leases)
        $bootstrap.required=191; $bootstrap.completed++
        Assert-HostInventory
        Assert-CaseTime $Case
        $info=[Diagnostics.ProcessStartInfo]::new()
        $info.FileName=$dotnetPath; $info.WorkingDirectory=$repoRoot
        $info.UseShellExecute=$false; $info.CreateNoWindow=$true
        $info.RedirectStandardInput=$true; $info.RedirectStandardOutput=$true; $info.RedirectStandardError=$true
        $policy=$manifestData.hostSpec.environmentPolicy
        $removed=[Collections.Generic.List[string]]::new()
        foreach ($name in @($info.Environment.Keys)) {
            foreach ($prefix in $policy.removePrefixes) {
                if ([string]$name -and $name.StartsWith([string]$prefix,[StringComparison]::OrdinalIgnoreCase)) { [void]$info.Environment.Remove($name);$removed.Add($name);break }
            }
        }
        foreach ($entry in $policy.set.GetEnumerator()) { Assert-True ($entry.Value -is [string]) 'Resolver setting must be a string';$info.Environment[$entry.Key]=$entry.Value }
        $effective=[ordered]@{}
        foreach ($name in @($info.Environment.Keys | Sort-Object)) {
            foreach ($prefix in $policy.removePrefixes) {
                if ($name.StartsWith([string]$prefix,[StringComparison]::OrdinalIgnoreCase)) { $effective[$name]=$info.Environment[$name];break }
            }
        }
        Assert-Equivalent $policy.set $effective 'effective resolver environment'
        $bootstrap.removedEnvironmentNames=@($removed.ToArray());$bootstrap.effectiveResolverEnvironment=$effective
        $arguments=@('exec','--runtimeconfig',$runtimeConfigPath,$assemblyPath,
            '-NodePath',$nodePath,'-EntryPath',$entryPath,'-RepoRoot',$repoRoot,'-RunRoot',$Directory,
            '-RequestPath',(Join-Path $Directory 'request.json'),'-LaunchToken',$Token,
            '-OriginEpochMs',[string]$Case.originEpochMs,'-OriginTimestamp',[string]$Case.origin,
            '-TimestampFrequency',[string]$frequency,'-TotalRemainingMs',[string][Math]::Max(1,[Math]::Floor($caseTotalMs-(Elapsed $Case.origin))),
            '-TotalMs','6000','-Mode',$Mode,'-Out',$Report,
            '-AssemblyPath',$assemblyPath,'-BuildReceiptPath',$buildReceiptPath,'-ExpectedBuildReceiptSha256',$buildReceiptSha256,
            '-ExpectedManifestSha256',$ExpectedManifestSha256,'-ExpectedRequestSha256',$ExpectedRequestSha256,'-RuntimeConfigPath',$runtimeConfigPath)
        foreach ($argument in $arguments) { $info.ArgumentList.Add([string]$argument) }
        $process=[Diagnostics.Process]::new();$process.StartInfo=$info
        $item=@{process=$process;safeHandle=$null;witness=$null;timer=$null;stdoutTask=$null;stderrTask=$null;
            directory=$Directory;report=$Report;tag=$Tag;token=$Token;arguments=$arguments;executionLeases=$leases;bootstrap=$bootstrap;spawnAttempted=$false;spawnSucceeded=$false;
            requestSha256=$ExpectedRequestSha256;effectiveResolverEnvironment=$effective;hostIdentityObserved=$null;independentNativeModules=$null;
            events=[Collections.Generic.List[object]]::new();stdoutDone=$false;exitObservedMs=$null;exitCode=$null;
            exitProof=$null;exitProofPersisted=$false;terminationAttempts=[Collections.Generic.List[object]]::new();ownerCase=$Case;creationFileTime=$null;
            reportClosedObservedMs=$null;fallbackError=$null;disposed=$false;stderr=$null;launchError=$null}
        $Case.guardians.Add($item);$liveGuardians.Add($item)
        $bootstrap.success=$true;$bootstrap.finishedAtMs=Elapsed $Case.origin
        Assert-CaseTime $Case
        $item.spawnAttempted=$true
        Assert-True ($process.Start()) 'Guardian process did not start'
        $item.spawnSucceeded=$true
        # Acquire the exact spawn handle and arm the unchanged original +5 s
        # fallback before line parsing, module observation or durable events.
        $item.safeHandle=$process.SafeHandle
        $creation=$process.StartTime.ToUniversalTime().ToFileTimeUtc().ToString()
        $item.creationFileTime=$creation
        $item.witness=[Lifeline.V3JobV3.HandleWitness]::OpenVerified($process.Id,$creation,$dotnetPath,$true)
        $item.timer=$item.witness.ArmKillAt($Case.origin,5000)
        $item.stdoutTask=$process.StandardOutput.ReadLineAsync()
        $item.stderrTask=$process.StandardError.ReadToEndAsync()
        Append-Journal $Case 'guardian-bootstrap-verified' $bootstrap
        Append-Journal $Case 'guardian-spawn-bound' @{tag=$Tag;pid=$process.Id;creationFileTime=$creation;imagePath=$dotnetPath;assemblyPath=$assemblyPath;runtimeConfigPath=$runtimeConfigPath;fallbackTargetMs=5000}
    } catch {
        $bootstrap.error=$_.Exception.Message
        if (-not $item -or -not $item.spawnAttempted) {
            # No Process.Start was reached. It is safe to release these leases.
            if ($item) { [void]$Case.guardians.Remove($item);[void]$liveGuardians.Remove($item);$item.process.Dispose() }
            foreach($lease in $leases){$lease.Dispose()}
            $bootstrap.finishedAtMs=Elapsed $Case.origin
            Append-Journal $Case 'guardian-bootstrap-rejected-no-spawn' $bootstrap
        } else {
            $item.launchError=$_.Exception.Message
            if (-not $item.safeHandle -and $item.spawnAttempted) {try{$item.safeHandle=$item.process.SafeHandle}catch{}}
            if ($item.safeHandle -and -not $item.process.HasExited) {
                $action=@{target='guardian-spawn-handle';tag=$Tag;pid=$item.process.Id;elapsedMs=(Elapsed $Case.origin);reason='witness-setup-failed';creationFileTime=$item.creationFileTime}
                $Case.forcedCleanup.Add($action);Append-Journal $Case 'forced-cleanup-attempt' $action
                $item.process.Kill()
            }
            # Unknown startup/exit retains leases under the original failsafe.
        }
        throw
    }
    return $item
}
function Observe-GuardianHost([object]$Case,[object]$Guardian) {
    $observations=@($Guardian.events | Where-Object {$_.event.event -eq 'HOST_IDENTITY_OBSERVED'})
    Assert-True ($observations.Count -eq 1) 'Exactly one validated compiled-host identity must precede READY'
    $row=$observations[0].event
    Assert-True ($row.hostProtocolVersion -eq 4 -and $row.coreProtocolVersion -eq 3 -and [string]$row.originTimestamp -ceq [string]$Case.origin -and $row.timestampFrequency -eq $frequency) 'Host observation protocol/clock differs'
    Assert-True ($row.manifestSha256 -ceq $ExpectedManifestSha256 -and $row.runToken -ceq $runToken -and $row.requestSha256 -ceq $Guardian.requestSha256 -and (Same-Path $row.runRoot $Guardian.directory)) 'Host observation belongs to another manifest, suite, request or invocation'
    Assert-True ($row.fixture -is [bool] -and $row.fixture -eq $true -and $row.realCostAdmitted -is [bool] -and $row.realCostAdmitted -eq $false) 'Host observation widened the mechanism-only scope'
    foreach ($pair in @(@('dotnetPath',$dotnetPath),@('assemblyPath',$assemblyPath),@('runtimeConfigPath',$runtimeConfigPath),@('coreLibPath',$manifestData.targetRuntime.coreLib.path))) {
        Assert-True (Same-Path $row[$pair[0]] $pair[1]) 'Observed host path differs'
    }
    Assert-True ($row.assemblySha256 -ceq $buildReceipt.assemblySha256 -and $row.runtimeConfigSha256 -ceq $buildReceipt.runtimeConfigSha256 -and $row.hostSpecSha256 -ceq $manifestData.hostSpecSha256 -and $row.frameworkDescription -ceq $manifestData.targetRuntime.frameworkDescription -and $row.runtimeVersion -ceq $manifestData.targetRuntime.runtimeVersion) 'Observed target host/runtime identity differs'
    Assert-True ($row.rootCreated -is [bool] -and -not $row.rootCreated -and $row.entryResumed -is [bool] -and -not $row.entryResumed -and $row.noDispatch -is [bool] -and $row.noDispatch) 'Host observation must precede all Node dispatch'
    Assert-Equivalent $Guardian.effectiveResolverEnvironment $row.environment 'child effective resolver environment'
    Assert-True ($row.nativeModules.Count -eq $manifestData.hostSpec.requiredNativeModules.Count) 'Child native host observations incomplete'
    $actual=[Collections.Generic.List[object]]::new()
    $Guardian.process.Refresh()
    foreach ($required in $manifestData.hostSpec.requiredNativeModules) {
        $matches=@($Guardian.process.Modules | Where-Object {$_.ModuleName -ieq [IO.Path]::GetFileName($required.path)})
        Assert-True ($matches.Count -eq 1 -and (Same-Path $matches[0].FileName $required.path)) 'Independent selected native host module observation differs'
        $child=@($row.nativeModules | Where-Object {$_.path -ceq $required.path -and $_.sha256 -ceq $required.sha256 -and $_.observed -is [bool] -and $_.observed})
        Assert-True ($child.Count -eq 1) 'Child native module observation differs from the leased file identity'
        $actual.Add(@{path=$matches[0].FileName;sha256=$required.sha256;observedVia='retained-Process.Modules';fileBytesBoundBy='same-stream-bootstrap-lease';elapsedMs=(Elapsed $Case.origin)})
    }
    $Guardian.hostIdentityObserved=$row;$Guardian.independentNativeModules=@($actual.ToArray())
    Append-Journal $Case 'independent-compiled-host-observed' @{tag=$Guardian.tag;host=$row;nativeModules=$Guardian.independentNativeModules}
}

function Send-Ack([object]$Guardian,[string]$Kind) {
    $Guardian.process.StandardInput.WriteLine("$Kind $($Guardian.token)")
    $Guardian.process.StandardInput.Flush()
}
function Observe-GuardianExit([object]$Case,[object]$Guardian,[int]$WaitMs,[bool]$PersistUnknown) {
    $row=[ordered]@{tag=$Guardian.tag;pid=$(if($Guardian.safeHandle){$Guardian.process.Id}else{$null});
        creationFileTime=$Guardian.creationFileTime;handleKind=$(if($Guardian.witness){'independent-witness'}else{'retained-spawn-process'});
        waitMilliseconds=$WaitMs;waitReturned=$null;signaled=$false;exitCode=$null;error=$null;elapsedMs=$null;status='UNKNOWN'}
    try {
        Assert-True ([bool]$Guardian.witness -or [bool]$Guardian.safeHandle) 'Guardian never acquired a retained process handle'
        $signaled=if($Guardian.witness){$Guardian.witness.Wait($WaitMs)}else{$Guardian.process.WaitForExit($WaitMs)}
        $row.waitReturned=$signaled; $row.signaled=$signaled
        if ($signaled) {
            $row.exitCode=if($Guardian.witness){$Guardian.witness.ExitCode}else{$Guardian.process.ExitCode}; $row.status='EXIT_OBSERVED'
            if ($null -eq $Guardian.exitObservedMs) { $Guardian.exitObservedMs=Elapsed $Case.origin; $Guardian.exitCode=$row.exitCode }
        }
    } catch { $row.error=$_.Exception.ToString() }
    $row.elapsedMs=Elapsed $Case.origin
    if ($row.signaled -or $PersistUnknown) {
        $Guardian.exitProof=$row
        Append-Journal $Case 'guardian-held-handle-exit-proof' $row
        $Guardian.exitProofPersisted=$true
    }
    return $row
}
function Terminate-Guardian([object]$Case,[object]$Guardian,[uint32]$Code,[string]$Reason) {
    $observation=$Guardian.witness.TerminateObserved($Code)
    # Freeze this returned per-call object; never read a mutable last-call slot.
    $snapshot=(Json $observation) | ConvertFrom-Json -AsHashtable
    $row=[ordered]@{tag=$Guardian.tag;pid=$Guardian.witness.Pid;creationFileTime=$Guardian.witness.CreationFileTime;
        reason=$Reason;elapsedMs=(Elapsed $Case.origin);termination=$snapshot}
    $Guardian.terminationAttempts.Add($row)
    Append-Journal $Case 'guardian-termination-observation' $row
    return $snapshot
}
function Assert-NoFallbackAttempt([object]$Guardian,[string]$Message) {
    Assert-True (-not $Guardian.timer.Fired -and -not $Guardian.timer.Error -and $Guardian.timer.Termination.NativeCallAttempted -ne $true) $Message
}
function Receive-Events([object]$Case,[object]$Guardian) {
    $new = [Collections.Generic.List[object]]::new()
    while (-not $Guardian.stdoutDone -and $Guardian.stdoutTask.IsCompleted) {
        $line = $Guardian.stdoutTask.GetAwaiter().GetResult()
        if ($null -eq $line) { $Guardian.stdoutDone=$true; break }
        $row = Parse-Json $line
        Assert-True ([bool]$row.event) 'Guardian emitted a non-protocol stdout line'
        Assert-True ($row.token -ceq $Guardian.token) 'Guardian event token differs from its exact invocation'
        $observed = [ordered]@{tag=$Guardian.tag;observerElapsedMs=(Elapsed $Case.origin);event=$row}
        $Guardian.events.Add($observed); $Case.events.Add($observed); $new.Add($row)
        if ($row.event -eq 'REPORT_CLOSED') {
            Assert-True (Same-Path $row.path $Guardian.report) 'Guardian closed an unexpected report'
            $Guardian.reportClosedObservedMs=$observed.observerElapsedMs
        }
        $Guardian.stdoutTask=$Guardian.process.StandardOutput.ReadLineAsync()
        Append-Journal $Case 'guardian-event' $observed
    }
    if ($null -eq $Guardian.exitObservedMs) { [void](Observe-GuardianExit $Case $Guardian 0 $false) }
    return ,$new.ToArray()
}
function Bind-Member([object]$Case,[object]$Event) {
    Assert-True ($Event.jobMembership -eq $true) 'Guardian did not prove exact Job membership'
    Assert-True (Same-Path $Event.imagePath $nodePath) 'Fixture image differs from frozen Node'
    Assert-True ([string]$Event.creationFileTime -match '^\d+$') 'Missing process creation FILETIME'
    foreach ($held in $Case.handles) { Assert-True ($held.pid -ne [int]$Event.pid) 'Duplicate PID binding in fixed tree' }
    $witness = [Lifeline.V3JobV3.HandleWitness]::OpenVerified([int]$Event.pid,[string]$Event.creationFileTime,$nodePath,$true)
    $member = @{witness=$witness;pid=[int]$Event.pid;creationFileTime=[string]$Event.creationFileTime;imagePath=$nodePath;
        guardianRole=$Event.role;boundAtMs=(Elapsed $Case.origin);exitObservedMs=$null;exitCode=$null;exitError=$null;exitProof=$null}
    $Case.handles.Add($member)
    Append-Journal $Case 'independent-member-handle-bound' @{pid=$member.pid;creationFileTime=$member.creationFileTime;imagePath=$member.imagePath;boundAtMs=$member.boundAtMs}
}
function Observe-MemberExits([object]$Case) {
    foreach ($member in $Case.handles) {
        if ($null -eq $member.exitObservedMs) {
            try {
                if ($member.witness.Wait(0)) {
                    $member.exitCode=$member.witness.ExitCode; $member.exitObservedMs=Elapsed $Case.origin
                    $member.exitProof=@{status='EXIT_OBSERVED';pid=$member.pid;creationFileTime=$member.creationFileTime;exitCode=$member.exitCode;elapsedMs=$member.exitObservedMs;waitReturned=$true;waitMilliseconds=0}
                    Append-Journal $Case 'independent-member-exit' $member.exitProof
                }
            } catch { $member.exitError=$_.Exception.ToString() }
        }
    }
}
function Read-Sealed([string]$Path) {
    $row = Parse-Json (Get-Content -LiteralPath $Path -Raw)
    $seal=$row.sha256; [void]$row.Remove('sha256')
    Assert-True ($seal -cmatch '^[a-f0-9]{64}$' -and (Hash-Text (Json $row)) -ceq $seal) "Invalid sealed fixture record: $Path"
    return $row
}
function Verify-Fixture([object]$Case,[object]$Guardian,[string]$Mode,[string]$RequestHash) {
    $fixture=Join-Path $Guardian.directory 'fixture'
    if ($Mode -eq 'before-resume') {
        Assert-True (-not (Test-Path -LiteralPath $fixture)) 'Suspended root performed fixture work before Resume'
        return @{stepCount=0;readyCount=0;noDispatch=$true}
    }
    $expectedRoles = if ($Mode -eq 'normal') {@('root')} else {@('root','child','grandchild')}
    $readyRows=[Collections.Generic.List[object]]::new()
    foreach ($role in $expectedRoles) {
        $path=Join-Path $fixture "$role-ready.json"
        $row=Read-Sealed $path
        Assert-True ($row.schema -eq 'lifeline-job-fixture-member-ready-v3' -and $row.role -eq $role) 'Fixture role schema differs'
        Assert-True ($row.launchToken -ceq $Guardian.token -and $row.requestSha256 -ceq $RequestHash) 'Fixture ready record binding differs'
        Assert-True ($row.entrySha256 -ceq $manifestData.sourceHashes[$entryPath] -and $row.mode -eq $Mode) 'Fixture entry or mode differs'
        $matches=@($Case.handles | Where-Object { $_.pid -eq $row.pid })
        Assert-True ($matches.Count -eq 1) 'Fixture role lacks its independent held process handle'
        $readyRows.Add($row)
    }
    if ($expectedRoles.Count -eq 3) {
        Assert-True ($readyRows[1].parentPid -eq $readyRows[0].pid -and $readyRows[2].parentPid -eq $readyRows[1].pid) 'Fixed fixture parent chain differs'
    }
    $count=if ($Mode -eq 'normal') {3} else {1}
    $previous=$null; $hashes=[ordered]@{}
    for ($sequence=1;$sequence -le $count;$sequence++) {
        $path=Join-Path $fixture "steps/$sequence.json"
        $row=Read-Sealed $path
        Assert-True ($row.schema -eq 'lifeline-job-fixture-step-v3' -and $row.sequence -eq $sequence -and $row.syntheticOnly -eq $true) 'Synthetic prefix sequence differs'
        Assert-True ($row.previous -ceq $previous -and $row.launchToken -ceq $Guardian.token -and $row.requestSha256 -ceq $RequestHash) 'Synthetic prefix identity or hash chain differs'
        $previous=Hash-File $path; $hashes[[string]$sequence]=$previous
    }
    $steps=@(Get-ChildItem -LiteralPath (Join-Path $fixture 'steps') -File)
    Assert-True ($steps.Count -eq $count) 'Unexpected trailing or extra fixture step'
    $checkpoint=Read-Sealed (Join-Path $fixture 'checkpoint.json')
    Assert-True ($checkpoint.schema -eq 'lifeline-job-fixture-checkpoint-v3' -and $checkpoint.sequence -eq $count -and $checkpoint.latestStepSha256 -ceq $previous -and $checkpoint.launchToken -ceq $Guardian.token -and $checkpoint.syntheticOnly -eq $true) 'Fixture checkpoint differs from durable prefix'
    return @{stepCount=$count;readyCount=$expectedRoles.Count;stepHashes=$hashes;checkpointSha256=(Hash-File (Join-Path $fixture 'checkpoint.json'));roles=@($readyRows.ToArray());completedOutcome=$false}
}
function Require-GuardianReport([object]$Case,[object]$Guardian,[string]$Status,[string]$RequestHash) {
    Assert-True ($null -ne $Guardian.reportClosedObservedMs -and $Guardian.reportClosedObservedMs -lt 6000) 'No on-time externally observed guardian report close'
    Assert-True ($null -ne $Guardian.exitObservedMs -and $Guardian.exitObservedMs -lt 6000 -and $Guardian.witness.ExitCode -eq 0) 'Guardian did not exit successfully inside original case limit'
    $row=Parse-Json (Get-Content -LiteralPath $Guardian.report -Raw)
    Assert-True ($row.schema -eq 'lifeline-v3-cost-job-guardian-v3' -and $row.status -eq $Status -and $row.token -ceq $Guardian.token -and $row.requestSha256 -ceq $RequestHash) 'Guardian report binding or final status differs'
    Assert-True ((Same-Path $row.assemblyPath $assemblyPath) -and $row.assemblySha256 -ceq $buildReceipt.assemblySha256 -and (Same-Path $row.buildReceiptPath $buildReceiptPath) -and $row.buildReceiptSha256 -ceq $buildReceiptSha256 -and $row.manifestSha256 -ceq $ExpectedManifestSha256 -and $row.suiteRunToken -ceq $runToken) 'Embedded V3 core report differs from the current V4 build/manifest tuple'
    Assert-True ($row.fixture -eq $true -and $row.realCostAdmitted -eq $false -and $row.arbitraryTreeCoverage -eq $false -and $row.timingGuarantee -eq $false) 'Guardian widened evidence scope'
    Assert-True ($row.atomicJobListRequired -eq $true -and $row.jobFlags -eq 8192 -and $row.jobHandleInheritable -eq $false) 'Atomic Job or handle protection differs'
    Assert-True ($row.jobCloseAttempted -eq $true -and $row.jobCloseSucceeded -eq $true) 'Guardian did not verify closing its sole Job handle'
    Assert-True ($row.lastActiveProcesses -eq 0 -and $row.lastTotalProcesses -eq $Case.handles.Count) 'Job accounting does not match fixed acknowledged tree'
    Assert-True ($row.rootCreated -eq $true -and $row.entryResumed -eq $true -and $row.resumeAccepted -eq $true -and $row.observerRootHandleAck -eq $true) 'Root creation/Resume lacks independent acknowledgement'
    Assert-True ($row.bindings.Count -eq $Case.handles.Count -and $row.heldHandleExits.Count -eq $Case.handles.Count) 'Guardian handle evidence is incomplete'
    foreach ($member in $Case.handles) {
        $exits=@($row.heldHandleExits | Where-Object { $_.pid -eq $member.pid -and $_.creationFileTime -ceq $member.creationFileTime -and $_.signaled -eq $true })
        Assert-True ($exits.Count -eq 1 -and $exits[0].exitCode -eq $member.exitCode) 'Guardian and independent held-handle exit evidence differ'
    }
    return $row
}
function Finish-Guardian([object]$Guardian) {
    if ($Guardian.disposed) { return }
    if ($Guardian.exitProofPersisted -ne $true) {
        $script:unresolvedGuardian=$true
        throw 'Do not dispose a guardian before persisting held-handle exit or explicit unknown evidence'
    }
    if ($Guardian.exitProof.status -ne 'EXIT_OBSERVED') {
        $script:unresolvedGuardian=$true
        throw 'Guardian exit remains unknown; keep its timer and held handles for the original outer fail-safe boundary'
    }
    if ($Guardian.timer) { $Guardian.timer.Dispose() }
    if ($Guardian.witness) { $Guardian.witness.Dispose() }
    if ($Guardian.process) { $Guardian.process.Dispose() }
    foreach ($lease in $Guardian.executionLeases) { $lease.Dispose() }
    $Guardian.disposed=$true
}
function Cleanup-Case([object]$Case) {
    # Cleanup authority is limited to exact handles obtained by this invocation.
    # Never discover a target by PID, command substring, CIM or a directory scan.
    foreach ($guardian in $Case.guardians) {
        try {
            if ($guardian.witness -and -not $guardian.witness.Wait(0)) {
                $action=@{target='guardian';tag=$guardian.tag;pid=$guardian.witness.Pid;creationFileTime=$guardian.witness.CreationFileTime;elapsedMs=(Elapsed $Case.origin);reason='failed-case-cleanup'}
                $Case.forcedCleanup.Add($action); Append-Journal $Case 'forced-cleanup-attempt' $action
                [void](Terminate-Guardian $Case $guardian 3758096390 'failed-case-cleanup')
            }
        } catch { $guardian.fallbackError=$_.Exception.Message }
    }
    foreach ($member in $Case.handles) {
        try {
            if (-not $member.witness.Wait(0)) {
                $action=@{target='fixture-member';pid=$member.pid;creationFileTime=$member.creationFileTime;elapsedMs=(Elapsed $Case.origin);reason='failed-case-cleanup'}
                $Case.forcedCleanup.Add($action); Append-Journal $Case 'forced-cleanup-attempt' $action
                $memberTermination=$member.witness.TerminateObserved(3758096390)
                Append-Journal $Case 'member-termination-observation' @{pid=$member.pid;creationFileTime=$member.creationFileTime;elapsedMs=(Elapsed $Case.origin);termination=((Json $memberTermination)|ConvertFrom-Json -AsHashtable)}
            }
        } catch { $Case.error += "; exact-handle cleanup: $($_.Exception.Message)" }
    }
    foreach ($guardian in $Case.guardians) {
        try {
            # A failed Terminate call never substitutes for this explicit held
            # wait/exit result. Preserve original native error in its own row.
            $proof=Observe-GuardianExit $Case $guardian 0 $false
            while ($proof.status -ne 'EXIT_OBSERVED' -and (Elapsed $Case.origin) -lt 5500 -and (Remaining-Suite) -gt 0) {
                $waitMs=[int][Math]::Max(0,[Math]::Min(50,5500-(Elapsed $Case.origin)))
                $proof=Observe-GuardianExit $Case $guardian $waitMs $false
            }
            $proof=Observe-GuardianExit $Case $guardian 0 $true
            if ($proof.status -ne 'EXIT_OBSERVED') {
                $script:unresolvedGuardian=$true; $Case.status='FAIL'; $Case.error += '; guardian held-handle exit remains unknown; original outer fail-safe hold required'
            }
            if ($guardian.stderrTask -and $guardian.stderrTask.IsCompleted) { $guardian.stderr=$guardian.stderrTask.GetAwaiter().GetResult() }
        } catch { $guardian.fallbackError=$_.Exception.Message }
    }
    Observe-MemberExits $Case
    while (@($Case.handles | Where-Object {$null -eq $_.exitObservedMs}).Count -gt 0 -and (Elapsed $Case.origin) -lt 5500 -and (Remaining-Suite) -gt 0) {
        [Threading.Thread]::Sleep(10)
        Observe-MemberExits $Case
    }
    foreach ($member in $Case.handles) {
        if ($null -eq $member.exitObservedMs) {
            $member.exitProof=@{status='UNKNOWN';pid=$member.pid;creationFileTime=$member.creationFileTime;exitCode=$null;elapsedMs=(Elapsed $Case.origin);waitReturned=$false;waitMilliseconds=0;error=$member.exitError}
            Append-Journal $Case 'independent-member-exit-unknown' $member.exitProof
            $script:unresolvedGuardian=$true
            $Case.status='FAIL'; $Case.error += '; fixture member held-handle exit remains unknown'
        }
    }
    if ($Case.status -eq 'PASS' -and $Case.forcedCleanup.Count -ne 0) { $Case.status='FAIL'; $Case.error='Observer forced cleanup cannot count as Job lifecycle success' }
}
function Close-Case([object]$Case) {
    $members=@($Case.handles | ForEach-Object { @{pid=$_.pid;creationFileTime=$_.creationFileTime;imagePath=$_.imagePath;boundAtMs=$_.boundAtMs;exitObservedMs=$_.exitObservedMs;exitCode=$_.exitCode;exitProof=$_.exitProof;exitError=$_.exitError} })
    $guardians=@($Case.guardians | ForEach-Object { @{tag=$_.tag;token=$_.token;arguments=$_.arguments;
        exitObservedMs=$_.exitObservedMs;reportClosedObservedMs=$_.reportClosedObservedMs;
        fallbackFired=$(if ($_.timer) {$_.timer.Fired} else {$null});fallbackFiredAtMs=$(if ($_.timer) {$_.timer.FiredAtMs} else {$null});
        fallbackError=$(if ($_.timer -and $_.timer.Error) {$_.timer.Error} else {$_.fallbackError});
        fallbackTermination=$(if($_.timer){$_.timer.Termination}else{$null});exitProof=$_.exitProof;terminationAttempts=@($_.terminationAttempts.ToArray());
        bootstrap=$_.bootstrap;hostIdentityObserved=$_.hostIdentityObserved;independentNativeModules=$_.independentNativeModules;
        launchError=$_.launchError;stderr=$_.stderr} })
    $row=[ordered]@{schema='lifeline-v3-cost-compiled-host-case-v4c';mechanismRevision='module-name-v4c';caseId=$Case.id;mode=$Case.mode;status=$Case.status;error=$Case.error;
        manifestSha256=$ExpectedManifestSha256;originTimestamp=[string]$Case.origin;originEpochMs=$Case.originEpochMs;timestampFrequency=$frequency;
        deadlineMs=6000;stopTargetMs=2000;jobKillTargetMs=4000;guardianKillTargetMs=5000;
        elapsedBeforeReportWriteMs=(Elapsed $Case.origin);events=@($Case.events.ToArray());members=$members;guardians=$guardians;
        fixtureEvidence=$Case.fixtureEvidence;negativeResults=@($Case.negativeResults.ToArray());duplicateResult=$Case.duplicateResult;forcedCleanup=@($Case.forcedCleanup.ToArray());bootstrapChecks=@($Case.bootstrapChecks.ToArray());
        journalSequence=$Case.journalSequence;journalFinalHash=$Case.journalPrevious;
        mechanismOnly=$true;realCostAdmitted=$false;trainingExecuted=$false;strengthClaim=$false;timingGuarantee=$false;arbitraryTreeCoverage=$false}
    Write-Fresh $Case.resultPath $row
    $Case.closed=$true
    $closedAt=Elapsed $Case.origin
    $resultHash=Hash-File $Case.resultPath
    $ack=[ordered]@{event='CASE_CLOSED';caseId=$Case.id;path=$Case.resultPath;sha256=$resultHash;status=$Case.status;
        caseOriginTimestamp=[string]$Case.origin;caseOriginEpochMs=$Case.originEpochMs;timestampFrequency=$frequency;elapsedAfterCloseMs=$closedAt}
    [Console]::Out.WriteLine((Json $ack)); [Console]::Out.Flush()
    $Case.closeObservedLocallyMs=$closedAt
    $caseResults.Add(@{caseId=$Case.id;status=$Case.status;path=$Case.resultPath;sha256=$resultHash;originTimestamp=[string]$Case.origin;
        closedAtMs=$closedAt;externalCloseAndExitVerified=$false})
    foreach ($guardian in $Case.guardians) { Finish-Guardian $guardian }
    foreach ($member in $Case.handles) { if ($member.exitProof.status -eq 'EXIT_OBSERVED') { $member.witness.Dispose() } }
    if ($Case.status -ne 'PASS' -or (Elapsed $Case.origin) -ge 6000) { throw "Case $($Case.id) failed or closed late: $($Case.error)" }
}

try {
    Assert-True ($PSVersionTable.PSVersion -ge [Version]'7.3' -and $IsWindows) 'Windows and PowerShell 7.3+ required for ordered sealed-JSON parsing'
    Assert-True ($AbsoluteDeadlineEpochMs -gt $suiteEpoch -and $AbsoluteDeadlineEpochMs -le ($suiteEpoch+60000)) 'An original external deadline within 60 seconds is required'
    $RunRoot=Canonical $RunRoot; $Out=Canonical $Out; $Manifest=Canonical $Manifest
    Assert-True (-not (Test-Path -LiteralPath $RunRoot) -and -not (Test-Path -LiteralPath $Out)) 'Fresh suite directory and report are required'
    $manifestStream=Lease-File $Manifest $ExpectedManifestSha256 $suiteInputLeases
    $manifestData=Parse-Json ($utf8.GetString((Stream-Bytes $manifestStream)))
    Assert-True ($manifestData.schema -ceq 'lifeline-v3-cost-compiled-host-manifest-v4' -and $manifestData.scope -ceq 'mechanism-only' -and $manifestData.fixture -is [bool] -and $manifestData.fixture -eq $true -and $manifestData.realCostAdmitted -is [bool] -and $manifestData.realCostAdmitted -eq $false) 'Only the V4 mechanism-only fixture manifest is accepted'
    Assert-True ($manifestData.mechanismRevision -is [string] -and $manifestData.mechanismRevision -ceq 'module-name-v4c') 'Only the separately frozen V4C mechanism revision is accepted'
    $suiteRunRoot=Canonical $manifestData.runRoot
    Assert-True ($manifestData.id -is [string] -and $manifestData.id -ceq 'v3-cost-compiled-host-v4c-r1' -and [IO.Path]::GetFileName($suiteRunRoot) -ceq $manifestData.id) 'Only the unique V4C run identity is accepted'
    Assert-True (Same-Path $RunRoot (Join-Path $suiteRunRoot 'cases')) 'Checker case root differs from the frozen suite root'
    Assert-True ($manifestData.runToken -cmatch '^[a-f0-9]{64}$') 'Unique manifest-bound suite token required'
    $runToken=$manifestData.runToken
    foreach ($binding in @(@('suiteTotalMs',60000),@('suiteKillAtMs',55000),@('caseTotalMs',6000),@('stopAtMs',2000),@('jobKillAtMs',4000),@('observerKillAtMs',5000),@('finalReserveMs',3000),@('hostProtocolVersion',4),@('coreProtocolVersion',3),@('automaticRetries',0))) {
        Assert-True ($manifestData[$binding[0]] -isnot [bool] -and $manifestData[$binding[0]] -isnot [string] -and $manifestData[$binding[0]] -eq $binding[1]) "Frozen budget/version differs: $($binding[0])"
    }
    Assert-True ($manifestData.resumeForbidden -is [bool] -and $manifestData.resumeForbidden -eq $true) 'Resume is forbidden'
    Assert-Equivalent @('01-normal','02-stress','03-host-before-resume','04-host-after-resume','05-admission-rejections') $manifestData.caseIds 'caseIds'
    $repoRoot=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../..')).Path
    Assert-True (Same-Path $manifestData.repoRoot $repoRoot) 'Manifest repository differs'
    $nodePath=Canonical $manifestData.nodePath; $pwshPath=Canonical $manifestData.pwshPath; $dotnetPath=Canonical $manifestData.dotnetPath
    Assert-True (Same-Path $pwshPath ([Diagnostics.Process]::GetCurrentProcess().MainModule.FileName)) 'Checker PowerShell image differs from frozen manifest'
    Assert-True ($dotnetPath -ceq 'C:\Program Files\dotnet\dotnet.exe' -and (Same-Path $dotnetPath $manifestData.hostSpec.dotnet.path)) 'Only the frozen inventoried dotnet host is accepted'
    $guardianSource=Join-Path $PSScriptRoot 'v3-cost-job-guardian-v3.cs'
    $mainSource=Join-Path $PSScriptRoot 'v3-cost-compiled-host-v4.cs'
    $entryPath=Join-Path $PSScriptRoot 'v3-cost-job-controlled-entry-v3.mjs'
    $outerPath=Join-Path $PSScriptRoot 'run-v3-cost-compiled-host-gate-v4c.ps1'
    $protocolPath=Join-Path $repoRoot 'docs/verification/multiplayer-20261022/v3-cost-compiled-host-v4c-protocol.md'
    $templatePath=Join-Path $PSScriptRoot 'v3-cost-compiled-host-v4.runtimeconfig.json'
    Assert-True ($manifestData.buildSpec.sources.Count -eq 2 -and $manifestData.buildSpec.sources[0].path -ceq $guardianSource -and $manifestData.buildSpec.sources[1].path -ceq $mainSource -and $manifestData.buildSpec.runtimeConfigTemplate.path -ceq $templatePath) 'Exact unchanged core plus new Main and config template required'
    Assert-True ($manifestData.buildSpec.assemblyName -ceq 'Lifeline.V3CompiledHostV4' -and $manifestData.buildSpec.entryPoint -ceq 'Lifeline.V3CompiledHostV4.Program.Main' -and $manifestData.buildSpec.assemblyFileName -ceq 'guardian-v4.dll' -and $manifestData.buildSpec.runtimeConfigFileName -ceq 'guardian-v4.runtimeconfig.json' -and $manifestData.buildSpec.buildReceiptFileName -ceq 'build-receipt.json') 'Fixed output/entry slots differ'
    $expectedConfig=[ordered]@{runtimeOptions=[ordered]@{tfm='net8.0';framework=[ordered]@{name='Microsoft.NETCore.App';version='8.0.21'};rollForward='Disable';applyPatches=$false}}
    Assert-Equivalent $expectedConfig $manifestData.targetRuntime.configContract 'target runtime config'
    Assert-True ($manifestData.targetRuntime.files.Count -eq 184 -and $manifestData.hostSpec.bootstrapFiles.Count -eq 186) 'Complete selected runtime and bootstrap maps required'
    Assert-Equivalent @('DOTNET_','CORECLR_','COR_','COMPlus_','COREHOST_') $manifestData.hostSpec.environmentPolicy.removePrefixes 'environment removal policy'
    Assert-True ($manifestData.hostSpecJson -is [string] -and (Hash-Text $manifestData.hostSpecJson) -ceq $manifestData.hostSpecSha256) 'Original hostSpecJson byte hash differs'
    Assert-Equivalent $manifestData.hostSpec (Parse-Json $manifestData.hostSpecJson) 'hostSpecJson semantic content'
    $baseline=$manifestData.retainedBaseline
    Assert-True ($baseline.sourceCount -eq 183 -and $baseline.sourceHashes.Count -eq 183 -and $baseline.manifestSha256 -ceq 'da87184aa3040488a5a9e2aee7a738033a3cd404da34d0adcb843187f814d0c0') 'Exact retained V3 baseline required'
    $baselineStream=Lease-File $baseline.manifestPath $baseline.manifestSha256 $suiteInputLeases
    $baselineDocument=Parse-Json ($utf8.GetString((Stream-Bytes $baselineStream)))
    Assert-Equivalent $baselineDocument.sourceHashes $baseline.sourceHashes 'retained source map'
    foreach ($entry in $baseline.sourceHashes.GetEnumerator()) { Assert-True ($manifestData.sourceHashes[$entry.Key] -ceq $entry.Value) 'A retained V3 identity is missing or changed' }
    $parent=$manifestData.parentRevision
    $parentPath=Join-Path $repoRoot 'docs/verification/multiplayer-20261022/v3-cost-compiled-host-v4b-r1-manifest.json'
    $parentSha='696ff637de5caffab152c385f134b3ddbe39fce62063ae254903cecaf7928173'
    Assert-True ($parent -is [Collections.IDictionary] -and $parent.id -is [string] -and $parent.id -ceq 'v3-cost-compiled-host-v4b-r1' -and $parent.sourceCount -isnot [bool] -and $parent.sourceCount -isnot [string] -and $parent.sourceCount -eq 386 -and $parent.manifestPath -ceq $parentPath -and $parent.manifestSha256 -ceq $parentSha -and $manifestData.sourceHashes[$parentPath] -ceq $parentSha) 'Closed V4b parent revision identity differs'
    $parentStream=Lease-File $parentPath $parentSha $suiteInputLeases
    $parentDocument=Parse-Json ($utf8.GetString((Stream-Bytes $parentStream)))
    Assert-True ($parentDocument.schema -ceq 'lifeline-v3-cost-compiled-host-manifest-v4' -and $parentDocument.id -ceq $parent.id -and $parentDocument.sourceHashes.Count -eq 386 -and $parentDocument.identityRoles.Count -eq 386) 'Complete frozen 386-entry V4b parent required'
    foreach ($entry in $parentDocument.sourceHashes.GetEnumerator()) {
        Assert-True ($manifestData.sourceHashes[$entry.Key] -ceq $entry.Value) 'A closed V4b source identity is missing or changed'
        Assert-True ($parentDocument.identityRoles[$entry.Key] -is [array] -and $manifestData.identityRoles[$entry.Key] -is [array]) 'Closed V4b identity roles must remain arrays'
        foreach ($role in $parentDocument.identityRoles[$entry.Key]) {
            Assert-True ($role -is [string] -and $manifestData.identityRoles[$entry.Key] -ccontains $role) 'A closed V4b identity role was removed'
        }
    }
    Assert-True ($manifestData.sourceHashes.Count -eq 393 -and $manifestData.identityRoles.Count -eq 393) 'Expected full 393-entry V4c source/role union required'
    foreach ($required in @($PSCommandPath,$guardianSource,$mainSource,$entryPath,$outerPath,$protocolPath,$templatePath,$nodePath,$pwshPath,$dotnetPath,$parentPath)) {
        Assert-True ($manifestData.sourceHashes.ContainsKey($required)) "Frozen source map omits dependency: $required"
    }
    foreach ($entry in $manifestData.sourceHashes.GetEnumerator()) {
        Assert-True ($entry.Value -cmatch '^[a-f0-9]{64}$' -and (Canonical $entry.Key) -ceq $entry.Key) 'Exact canonical source map required'
        $sourceHashesBefore[$entry.Key]=Hash-File $entry.Key
        Assert-True ($sourceHashesBefore[$entry.Key] -ceq $entry.Value) "Frozen source identity changed: $($entry.Key)"
    }
    Assert-HostInventory
    Assert-True ((Remaining-Suite) -gt 9000) 'No complete fixture window after preflight'
    [void][IO.Directory]::CreateDirectory($RunRoot); $suiteDirectoryCreated=$true
    # The sole direct Emit, all compiler loading, reference metadata and output
    # checks consume the original enclosing +55/+60-second envelope.
    Build-Guardian

    foreach ($spec in @(@('01-normal','normal'),@('02-stress','stress'),@('03-host-before-resume','before-resume'),@('04-host-after-resume','host-death'))) {
        $case=New-Case $spec[0] $spec[1]
        $run=Join-Path $case.directory 'run'; $token=New-Token
        $request=New-Request $run $spec[1] $token
        Write-Fresh (Join-Path $run 'request.json') $request
        $requestHash=Hash-File (Join-Path $run 'request.json')
        $guardian=$null; $duplicate=$null; $treeBound=$false; $treeAcked=$false; $treeObserved=$false; $hostKilled=$false
        try {
            $guardian=Start-Guardian $case $run $spec[1] $token (Join-Path $run 'guardian.json') 'primary' $requestHash
            while ($true) {
                Assert-CaseTime $case
                foreach ($event in (Receive-Events $case $guardian)) {
                    switch ($event.event) {
                        'READY' {
                            Observe-GuardianHost $case $guardian
                            Assert-True ($event.jobFlags -eq 8192 -and $event.jobHandleInheritable -eq $false -and $event.atomicJobListRequired -eq $true -and $event.deadlineArmed -eq $true -and $event.requestSha256 -ceq $requestHash) 'Guardian READY protection or request binding differs'
                            Assert-True ($event.stopAtMs -eq 2000 -and $event.killAtMs -eq 4000 -and $event.totalMs -eq 6000) 'Guardian rebased fixed schedule'
                            Send-Ack $guardian 'ACK_READY'
                        }
                        'ROOT_BOUND' {
                            Bind-Member $case $event
                            if ($spec[1] -eq 'before-resume') {
                                $injection=Terminate-Guardian $case $guardian 3758096387 'before-resume-injection'
                                Assert-True ($injection.NativeCallSucceeded -eq $true) 'Before-resume guardian was not abruptly terminated by this native call'
                                $hostKilled=$true
                                Append-Journal $case 'forced-guardian-death-before-resume' @{elapsedMs=(Elapsed $case.origin);rootHandleBound=$true;ackRootSent=$false}
                            } else { Send-Ack $guardian 'ACK_ROOT' }
                        }
                        'MEMBER_BOUND' { Bind-Member $case $event }
                        'TREE_BOUND' {
                            if ($spec[1] -in @('stress','host-death')) {
                                Assert-True ($event.expectedMembers -eq 3 -and $event.boundMembers -eq 3 -and $case.handles.Count -eq 3) 'Fixed tree binding is incomplete'
                                $treeBound=$true
                            }
                        }
                        'TREE_OBSERVED' {
                            Assert-True ($treeAcked -and $event.observerAllHandlesAck -eq $true -and $event.boundMembers -eq 3) 'Guardian tree acknowledgement differs'
                            $treeObserved=$true
                            if ($spec[1] -in @('stress','host-death')) {
                                if ($spec[1] -eq 'host-death') {
                                    $injection=Terminate-Guardian $case $guardian 3758096388 'after-tree-ack-injection'
                                    Assert-True ($injection.NativeCallSucceeded -eq $true) 'Running-tree guardian was not abruptly terminated by this native call'
                                    $hostKilled=$true
                                    Append-Journal $case 'forced-guardian-death-after-tree-ack' @{elapsedMs=(Elapsed $case.origin);boundHandles=3;readyRecords=3}
                                } else {
                                    $duplicate=Start-Guardian $case $run 'stress' $token (Join-Path $run 'duplicate-guardian.json') 'active-duplicate' $requestHash
                                }
                            }
                        }
                        'GUARDIAN_SETUP_REJECTED' { throw "Guardian setup rejected without dispatch: $($event.error)" }
                    }
                }
                if ($treeBound -and -not $treeAcked) {
                    $allReady=$true
                    foreach ($role in @('root','child','grandchild')) {
                        if (-not (Test-Path -LiteralPath (Join-Path $run "fixture/$role-ready.json"))) { $allReady=$false }
                    }
                    if ($allReady) {
                        $case.fixtureEvidence=Verify-Fixture $case $guardian $spec[1] $requestHash
                        Send-Ack $guardian 'ACK_TREE'; $treeAcked=$true
                    }
                }
                if ($duplicate) { [void](Receive-Events $case $duplicate) }
                Observe-MemberExits $case
                $membersExited=($case.handles.Count -gt 0 -and @($case.handles | Where-Object {$null -eq $_.exitObservedMs}).Count -eq 0)
                $duplicateDone=(-not $duplicate -or ($duplicate.witness.Wait(0) -and $duplicate.stdoutDone))
                if ($guardian.witness.Wait(0) -and $guardian.stdoutDone -and $membersExited -and $duplicateDone) { break }
                if ($guardian.witness.Wait(0) -and $guardian.stdoutDone -and $case.handles.Count -eq 0) { throw 'Cold preparation failed with zero fixture dispatch' }
                Start-Sleep -Milliseconds 2
            }
            Assert-True ($case.handles.Count -eq $(if ($spec[1] -in @('normal','before-resume')) {1} else {3})) 'Missing fixed fixture handle set'
            Assert-True (@($case.handles | Where-Object { $null -eq $_.exitObservedMs -or $_.exitObservedMs -ge 6000 }).Count -eq 0) 'A prebound fixture handle did not exit inside its original case limit'
            Assert-True ($null -ne $guardian.exitObservedMs -and $guardian.exitObservedMs -lt 6000) 'Guardian exit lacked on-time held-handle evidence'
            Assert-NoFallbackAttempt $guardian 'External fallback attempted a native kill or failed; primary mechanism did not satisfy this case'
            if ($spec[1] -eq 'normal') {
                $report=Require-GuardianReport $case $guardian 'NORMAL_FIXED_FIXTURE_JOB_EMPTY' $requestHash
                Assert-True ($report.terminateJobCalled -eq $false -and $case.handles[0].exitCode -eq 0) 'Normal fixture used forced termination'
            } elseif ($spec[1] -eq 'stress') {
                $report=Require-GuardianReport $case $guardian 'STRESS_FIXED_FIXTURE_JOB_EMPTY' $requestHash
                Assert-True ($treeAcked -and $treeObserved -and $report.observerTreeHandlesAck -eq $true) 'Stress tree handle ACK missing'
                Assert-True ($report.terminateJobCalled -eq $true -and $report.terminateJobSucceeded -eq $true -and $report.terminateAtMs -ge 4000 -and $report.terminateAtMs -lt 5000) 'Job termination missed its frozen trigger interval'
                Assert-True ($report.syntheticBlockedStopHandler -eq $true -and $report.stopHandlerStarted -eq $true -and $report.stopHandlerAtMs -ge 2000 -and $report.stopHandlerAtMs -lt $report.terminateAtMs -and $report.stopAttempted -eq $false -and $report.stopWritten -eq $false) 'Synthetic STOP-handler delay was not entered and still incomplete at cleanup'
                Assert-True ($report.syntheticSlowAudit -eq $true -and $report.syntheticAuditStarted -eq $true -and $report.auditHandlerAtMs -lt $report.terminateAtMs -and $report.syntheticAuditCompleted -eq $false) 'Synthetic audit delay was not entered and still incomplete at cleanup'
                Assert-True ($null -ne $duplicate) 'Active duplicate invocation was not exercised'
                Assert-True ($null -ne $duplicate.exitObservedMs -and $duplicate.exitObservedMs -lt 6000) 'Active duplicate did not exit independently inside the original envelope'
                Assert-NoFallbackAttempt $duplicate 'Active duplicate used or failed its external fallback'
                $rejects=@($duplicate.events | Where-Object { $_.event.event -eq 'GUARDIAN_SETUP_REJECTED' -and $_.event.duplicate -eq $true })
                Assert-True ($rejects.Count -eq 1 -and $duplicate.witness.ExitCode -ne 0) 'Active duplicate lacks explicit run-mutex rejection'
                $rejection=$rejects[0].event
                Assert-True ($rejection.rootCreated -eq $false -and $rejection.entryResumed -eq $false -and $rejection.stopSent -eq $false) 'Duplicate invocation acquired a controlled process or changed the live run'
                Assert-True (@($duplicate.events | Where-Object {$_.event.event -in @('READY','ROOT_BOUND','ROOT_RESUMED','MEMBER_BOUND')}).Count -eq 0 -and -not (Test-Path -LiteralPath $duplicate.report)) 'Duplicate dispatched work or wrote an owned-run report'
                Assert-True (-not (Test-Path -LiteralPath (Join-Path $run 'STOP'))) 'Stress/duplicate unexpectedly wrote STOP'
                $case.duplicateResult=@{status='REJECTED_BEFORE_OWNERSHIP';event=$rejection;exitObservedMs=$duplicate.exitObservedMs}
            } else {
                Assert-True ($hostKilled -and $guardian.witness.ExitCode -ne 0) 'Guardian death injection was not an abrupt held-handle termination'
                Assert-True (-not (Test-Path -LiteralPath $guardian.report)) 'Killed guardian unexpectedly produced a final receipt'
                if ($spec[1] -eq 'before-resume') {
                    Assert-True (@($guardian.events | Where-Object {$_.event.event -eq 'ROOT_RESUMED'}).Count -eq 0) 'Before-resume case was resumed'
                } else { Assert-True ($treeAcked -and $treeObserved) 'Running-tree death happened before complete independent acknowledgements' }
            }
            $case.fixtureEvidence=Verify-Fixture $case $guardian $spec[1] $requestHash
            $case.status='PASS'
        } catch { $case.error=$_.Exception.Message; $case.status='FAIL' }
        finally { Cleanup-Case $case }
        Close-Case $case
    }
    $case=New-Case '05-admission-rejections' 'negative-table'
    try {
        foreach ($negative in @('source-hash','launch-token','existing-output')) {
            $run=Join-Path $case.directory $negative; $token=New-Token
            $request=New-Request $run 'normal' $token; $invokedToken=$token
            if ($negative -eq 'source-hash') {
                $wrong=[ordered]@{}; foreach ($entry in $manifestData.sourceHashes.GetEnumerator()) {$wrong[$entry.Key]=$entry.Value}
                $wrong[$entryPath]='0'*64; $request.sourceHashes=$wrong
            }
            if ($negative -eq 'launch-token') { $invokedToken=New-Token }
            Write-Fresh (Join-Path $run 'request.json') $request
            $reportPath=Join-Path $run 'guardian.json'; $sentinelHash=$null
            if ($negative -eq 'existing-output') { Write-Fresh $reportPath @{existingEvidence='must-remain-unchanged';fixture=$true}; $sentinelHash=Hash-File $reportPath }
            $negativeRequestHash=Hash-File (Join-Path $run 'request.json')
            $guardian=Start-Guardian $case $run 'normal' $invokedToken $reportPath $negative $negativeRequestHash
            while (-not ($guardian.witness.Wait(0) -and $guardian.stdoutDone)) {
                Assert-CaseTime $case; [void](Receive-Events $case $guardian); Start-Sleep -Milliseconds 2
            }
            [void](Receive-Events $case $guardian)
            $rejections=@($guardian.events | Where-Object {$_.event.event -eq 'GUARDIAN_SETUP_REJECTED'})
            Assert-True ($rejections.Count -eq 1 -and $guardian.witness.ExitCode -ne 0) 'Admission negative did not explicitly reject'
            $rejection=$rejections[0].event
            Assert-True ($rejection.rootCreated -eq $false -and $rejection.entryResumed -eq $false -and $rejection.stopSent -eq $false -and $rejection.duplicate -eq $false -and $rejection.realCostAdmitted -eq $false) 'Rejected invocation claimed dispatch, duplicate ownership, STOP or real cost'
            $expectedError=switch ($negative) {
                'source-hash' { "Request source hash differs from frozen manifest: $entryPath" }
                'launch-token' { 'Controlled request identity differs' }
                'existing-output' { 'Fresh guardian receipt required' }
            }
            Assert-True ([string]::Equals([string]$rejection.error,$expectedError,[StringComparison]::Ordinal)) 'Admission negative rejected for the wrong cause; elapsed STOP is not this evidence'
            Assert-True (@($guardian.events | Where-Object {$_.event.event -in @('READY','ROOT_BOUND','ROOT_RESUMED','MEMBER_BOUND')}).Count -eq 0) 'Negative admission obtained a controlled child'
            Assert-True (-not (Test-Path -LiteralPath (Join-Path $run 'fixture')) -and -not (Test-Path -LiteralPath (Join-Path $run 'STOP'))) 'Negative admission changed fixture or STOP state'
            if ($sentinelHash) { Assert-True ((Hash-File $reportPath) -ceq $sentinelHash) 'Existing evidence was modified' }
            else { Assert-True (-not (Test-Path -LiteralPath $reportPath)) 'Rejected setup wrote a guardian result' }
            Assert-NoFallbackAttempt $guardian 'Negative case needed or attempted fallback termination'
            $case.negativeResults.Add(@{kind=$negative;status='REJECTED_ZERO_DISPATCH';event=$rejections[0].event;exitObservedMs=$guardian.exitObservedMs;existingOutputHash=$sentinelHash})
            Append-Journal $case 'negative-complete' $case.negativeResults[$case.negativeResults.Count-1]
        }
        $case.status='PASS'
    } catch { $case.error=$_.Exception.Message; $case.status='FAIL' }
    finally { Cleanup-Case $case }
    Close-Case $case
    Assert-True ($caseResults.Count -eq 5) 'Exactly five cases are required'
    foreach ($entry in $manifestData.sourceHashes.GetEnumerator()) { Assert-True ((Hash-File $entry.Key) -ceq $entry.Value) "Frozen source changed during suite: $($entry.Key)" }
    Assert-True ((Hash-File $buildReceiptPath) -ceq $buildReceiptSha256 -and (Hash-File $assemblyPath) -ceq $buildReceipt.assemblySha256 -and (Hash-File $runtimeConfigPath) -ceq $buildReceipt.runtimeConfigSha256) 'Build receipt or generated artifact changed during suite'
    Assert-True ((Remaining-Suite) -gt 0) 'Suite exhausted original external deadline before its final report'
    $suiteStatus='PASS_V4C_COMPILED_HOST_MECHANISM_ONLY'
} catch { $suiteStatus='FAIL_MECHANISM'; $suiteError=$_.Exception.Message }
finally {
    foreach ($guardian in $liveGuardians) {
        if (-not $guardian.disposed) {
            try {
                if ($guardian.witness -and -not $guardian.witness.Wait(0)) { [void](Terminate-Guardian $guardian.ownerCase $guardian 3758096390 'suite-final-cleanup') }
                [void](Observe-GuardianExit $guardian.ownerCase $guardian 50 $true)
            } catch { $suiteError += "; cleanup: $($_.Exception.Message)" }
            try { Finish-Guardian $guardian } catch { $suiteError += "; handle-close: $($_.Exception.Message)"; $suiteStatus='FAIL_MECHANISM' }
        }
    }
}
$summary=[ordered]@{schema='lifeline-v3-cost-compiled-host-suite-v4c';mechanismRevision='module-name-v4c';status=$suiteStatus;error=$suiteError;
    manifestPath=$Manifest;manifestSha256=$ExpectedManifestSha256;sourceHashesBefore=$sourceHashesBefore;
    runToken=$runToken;buildReceiptPath=$buildReceiptPath;buildReceiptSha256=$buildReceiptSha256;
    assemblyPath=$assemblyPath;assemblySha256=$(if($buildReceipt){$buildReceipt.assemblySha256}else{$null});buildPhases=@($buildPhases.ToArray());
    runtimeConfigPath=$runtimeConfigPath;runtimeConfigSha256=$(if($buildReceipt){$buildReceipt.runtimeConfigSha256}else{$null});hostSpecSha256=$(if($manifestData){$manifestData.hostSpecSha256}else{$null});
    unresolvedGuardian=$unresolvedGuardian;failSafeHoldRequired=$unresolvedGuardian;failSafeHoldScope='Failure cleanup under original outer +55s kill / +60s envelope; never case success';
    suiteCleanupJournalPath=(Join-Path $suiteRunRoot 'suite-cleanup.ndjson');suiteCleanupSequenceAtSummary=$suiteCleanupSequence;suiteCleanupFinalHashAtSummary=$suiteCleanupPrevious;
    originTimestamp=[string]$suiteOrigin;originEpochMs=$suiteEpoch;absoluteDeadlineEpochMs=$AbsoluteDeadlineEpochMs;timestampFrequency=$frequency;
    suiteTotalMs=60000;externalKillAtMs=55000;caseTotalMs=6000;finalReserveMs=3000;
    elapsedBeforeReportWriteMs=(Elapsed $suiteOrigin);completedCases=$caseResults.Count;cases=@($caseResults.ToArray());
    mechanismOnly=$true;realCostAdmitted=$false;businessRecoveryRerun=$false;gameDispatchCount=0;trainingExecuted=$false;
    strengthClaim=$false;timingGuarantee=$false;unsupportedNativeAbiVerified=$false;arbitraryTreeCoverage=$false;
    externalCloseAndExitVerified=$false;executions=1}
try {
    if (-not $suiteDirectoryCreated) { throw 'Admission failed before fresh suite ownership; no requested output is modified' }
    Write-Fresh $Out $summary
    [Console]::Out.WriteLine((Json @{event='SUITE_CLOSED';path=$Out;sha256=(Hash-File $Out);status=$suiteStatus;
        elapsedAfterCloseMs=(Elapsed $suiteOrigin);originTimestamp=[string]$suiteOrigin;originEpochMs=$suiteEpoch;absoluteDeadlineEpochMs=$AbsoluteDeadlineEpochMs}))
    [Console]::Out.Flush()
} catch {
    [Console]::Error.WriteLine("Suite report not closed: $($_.Exception.Message)")
    $suiteStatus='FAIL_MECHANISM'
}
if ($unresolvedGuardian) {
    [Console]::Out.WriteLine((Json @{event='FAIL_SAFE_HOLD';reason='guardian exit unknown';absoluteDeadlineEpochMs=$AbsoluteDeadlineEpochMs;noFurtherCases=$true;noBudgetExtension=$true}))
    [Console]::Out.Flush()
    # Preserve the still-armed timer and retained handles. The pre-existing
    # external +55s checker-tree kill is the fail-safe, not a new case budget.
    while ((Remaining-Suite) -gt 0) { [Threading.Thread]::Sleep(50) }
    exit 1
}
foreach ($lease in $suiteInputLeases) { $lease.Dispose() }
if ($suiteStatus -ne 'PASS_V4C_COMPILED_HOST_MECHANISM_ONLY' -or (Remaining-Suite) -le 0) { exit 1 }
exit 0
