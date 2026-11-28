// Static V4 candidate. No compilation, preparation, warmup or retry occurs here.
// Build this entry together with the byte-unchanged V3 native guardian core.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading;
using Lifeline.V3JobV3;

namespace Lifeline.V3CompiledHostV4 {
  public static class Program {
    // No static fields, module initializer, helper warmup or static side effects.
    public static int Main(string[] args) { return new Invocation().Run(args); }
  }

  internal sealed class Invocation {
    private const string BaselineHash = "da87184aa3040488a5a9e2aee7a738033a3cd404da34d0adcb843187f814d0c0";
    private const string CoreHash = "823a6262c3001f108252427d5a51db6fb2ac87cff2114b23b1f40ca898eaaa97";
    private const string FixtureHash = "4b1cb98489ea79d12e69e6c45733f5763f485363da8c95f99e818c1f6972e24a";
    private const string EntryPoint = "Lifeline.V3CompiledHostV4.Program.Main";
    private readonly List<FileStream> leases = new List<FileStream>();
    private readonly List<JsonDocument> documents = new List<JsonDocument>();
    private readonly Dictionary<string, FileStream> leased = new Dictionary<string, FileStream>(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, string> verifiedHashes = new Dictionary<string, string>(StringComparer.Ordinal);
    private Dictionary<string, string> arguments;
    private string token, phase = "main-startup", edge = "start", detail = "";
    private long? origin;
    private Mutex runMutex;
    private bool mutexHeld, duplicate, enteredGuardian;
    private GuardianOptions options;
    private Dictionary<string, object> sourceHashProgress;

    private static void Require(bool value, string message) { if (!value) throw new InvalidOperationException(message); }
    private static bool IsHex(string value) {
      if (value == null || value.Length != 64) return false;
      foreach (char c in value) if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))) return false;
      return true;
    }
    private static string Canonical(string path) {
      Require(!String.IsNullOrEmpty(path) && Path.IsPathFullyQualified(path), "All controlled paths must be absolute");
      string full = Path.GetFullPath(path);
      Require(String.Equals(full, path, StringComparison.Ordinal), "All controlled paths must be canonical");
      return full;
    }
    private static bool SamePath(string left, string right) { return String.Equals(Canonical(left), Canonical(right), StringComparison.OrdinalIgnoreCase); }
    private double Elapsed { get { return (Stopwatch.GetTimestamp() - origin.Value) * 1000.0 / Stopwatch.Frequency; } }
    private void BeforeStop() {
      Require(origin.HasValue, "Original observer clock is unavailable");
      if (Elapsed >= 2000) throw new InvalidOperationException("Original STOP threshold reached before dispatch; phase=" + phase + "; edge=" + edge + "; detail=" + detail + "; no budget extension");
    }
    private static Dictionary<string, object> Row(params object[] values) {
      var row = new Dictionary<string, object>();
      for (int i = 0; i < values.Length; i += 2) row.Add((string)values[i], values[i + 1]);
      return row;
    }
    private void WriteRow(Dictionary<string, object> row, long timestamp) {
      row["token"] = token;
      row["originTimestamp"] = origin.HasValue ? origin.Value.ToString(CultureInfo.InvariantCulture) : null;
      row["timestamp"] = timestamp.ToString(CultureInfo.InvariantCulture);
      row["timestampFrequency"] = Stopwatch.Frequency;
      row["elapsedMs"] = origin.HasValue ? (object)((timestamp - origin.Value) * 1000.0 / Stopwatch.Frequency) : null;
      row["hostProtocolVersion"] = 4;
      row["coreProtocolVersion"] = 3;
      Console.Out.WriteLine(JsonSerializer.Serialize(row));
      Console.Out.Flush();
    }
    private void Phase(string name, string boundary, string information = "", long? timestamp = null) {
      phase = name; edge = boundary; detail = information;
      WriteRow(Row("event", "GUARDIAN_PHASE", "phase", name, "edge", boundary, "detail", information,
        "sourceHashProgress", name == "source-hash" ? sourceHashProgress : null,
        "rootCreated", enteredGuardian ? null : (object)false,
        "entryResumed", enteredGuardian ? null : (object)false,
        "noDispatch", enteredGuardian ? null : (object)true), timestamp ?? Stopwatch.GetTimestamp());
    }
    private string Arg(string name) { return arguments[name]; }
    private long ArgumentLong(string name) {
      long value;
      Require(Int64.TryParse(Arg(name), NumberStyles.None, CultureInfo.InvariantCulture, out value), "Invalid numeric argument: " + name);
      return value;
    }
    private void ParseArguments(string[] args) {
      string[] names = { "NodePath", "EntryPath", "RepoRoot", "RunRoot", "RequestPath", "LaunchToken", "OriginEpochMs", "OriginTimestamp", "TimestampFrequency", "TotalRemainingMs", "TotalMs", "Mode", "Out", "AssemblyPath", "BuildReceiptPath", "ExpectedBuildReceiptSha256", "ExpectedManifestSha256", "ExpectedRequestSha256", "RuntimeConfigPath" };
      var allowed = new HashSet<string>(names, StringComparer.Ordinal);
      arguments = new Dictionary<string, string>(StringComparer.Ordinal);
      Require(args.Length % 2 == 0, "Application arguments must be exact name/value pairs");
      for (int i = 0; i < args.Length; i += 2) {
        Require(args[i].StartsWith("-", StringComparison.Ordinal), "Invalid argument name");
        string name = args[i].Substring(1);
        Require(allowed.Contains(name) && !arguments.ContainsKey(name), "Unknown or duplicate argument: " + name);
        Require(args[i + 1].IndexOf('\0') < 0 && args[i + 1].Length > 0, "Empty or invalid argument: " + name);
        arguments.Add(name, args[i + 1]);
        if (name == "LaunchToken") token = args[i + 1];
        if (name == "OriginTimestamp") { long parsed; if (Int64.TryParse(args[i + 1], NumberStyles.None, CultureInfo.InvariantCulture, out parsed)) origin = parsed; }
      }
      Require(arguments.Count == names.Length, "Missing required application arguments");
      foreach (string name in new[] { "LaunchToken", "ExpectedBuildReceiptSha256", "ExpectedManifestSha256", "ExpectedRequestSha256" }) Require(IsHex(Arg(name)), "Invalid SHA/token argument: " + name);
      origin = ArgumentLong("OriginTimestamp");
      Require(ArgumentLong("OriginEpochMs") > 0 && ArgumentLong("TotalMs") == 6000 && ArgumentLong("TotalRemainingMs") >= 1 && ArgumentLong("TotalRemainingMs") <= 6000, "Invalid original case clock arguments");
      Require(Arg("Mode") == "normal" || Arg("Mode") == "stress" || Arg("Mode") == "before-resume" || Arg("Mode") == "host-death", "Invalid fixed fixture mode");
    }
    private FileStream Lease(string path) {
      path = Canonical(path);
      FileStream stream;
      if (leased.TryGetValue(path, out stream)) return stream;
      stream = File.Open(path, FileMode.Open, FileAccess.Read, FileShare.Read);
      leases.Add(stream); leased.Add(path, stream);
      return stream;
    }
    private byte[] ReadLockedBytes(string path) {
      FileStream stream = Lease(path); stream.Position = 0;
      using (var memory = new MemoryStream()) { stream.CopyTo(memory); return memory.ToArray(); }
    }
    private static string HashBytes(byte[] bytes) { return Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant(); }
    private string HashLocked(string path) {
      FileStream stream = Lease(path); stream.Position = 0;
      return Convert.ToHexString(SHA256.HashData(stream)).ToLowerInvariant();
    }
    private JsonElement Parse(byte[] bytes) {
      // Reject invalid UTF-8 instead of silently replacing bytes before parsing.
      string text = new UTF8Encoding(false, true).GetString(bytes);
      JsonDocument document = JsonDocument.Parse(text, new JsonDocumentOptions { AllowTrailingCommas = false, CommentHandling = JsonCommentHandling.Disallow, MaxDepth = 96 });
      documents.Add(document); RejectDuplicateKeys(document.RootElement);
      Require(document.RootElement.ValueKind == JsonValueKind.Object, "JSON root must be an object");
      return document.RootElement;
    }
    private static void RejectDuplicateKeys(JsonElement node) {
      if (node.ValueKind == JsonValueKind.Object) {
        var keys = new HashSet<string>(StringComparer.Ordinal);
        foreach (JsonProperty property in node.EnumerateObject()) { Require(keys.Add(property.Name), "Duplicate JSON key: " + property.Name); RejectDuplicateKeys(property.Value); }
      } else if (node.ValueKind == JsonValueKind.Array) foreach (JsonElement item in node.EnumerateArray()) RejectDuplicateKeys(item);
    }
    private static JsonElement Field(JsonElement parent, string name, JsonValueKind kind) {
      JsonElement result;
      Require(parent.ValueKind == JsonValueKind.Object && parent.TryGetProperty(name, out result), "Missing JSON field: " + name);
      result = parent.GetProperty(name);
      Require(result.ValueKind == kind, "Wrong JSON type: " + name);
      return result;
    }
    private static string Str(JsonElement parent, string name) { return Field(parent, name, JsonValueKind.String).GetString(); }
    private static JsonElement Obj(JsonElement parent, string name) { return Field(parent, name, JsonValueKind.Object); }
    private static JsonElement Arr(JsonElement parent, string name) { return Field(parent, name, JsonValueKind.Array); }
    private static long Num(JsonElement parent, string name) {
      long result; Require(Field(parent, name, JsonValueKind.Number).TryGetInt64(out result), "Expected integral JSON number: " + name); return result;
    }
    private static long DecimalString(JsonElement parent, string name) {
      long result; Require(Int64.TryParse(Str(parent, name), NumberStyles.None, CultureInfo.InvariantCulture, out result), "Expected decimal JSON string: " + name); return result;
    }
    private static void Bool(JsonElement parent, string name, bool value) {
      Field(parent, name, value ? JsonValueKind.True : JsonValueKind.False);
    }
    private static int Count(JsonElement value) { int count = 0; foreach (JsonProperty ignored in value.EnumerateObject()) count++; return count; }
    private static bool Equivalent(JsonElement left, JsonElement right) {
      if (left.ValueKind != right.ValueKind) return false;
      switch (left.ValueKind) {
        case JsonValueKind.Object:
          if (Count(left) != Count(right)) return false;
          foreach (JsonProperty property in left.EnumerateObject()) { JsonElement other; if (!right.TryGetProperty(property.Name, out other) || !Equivalent(property.Value, other)) return false; }
          return true;
        case JsonValueKind.Array:
          if (left.GetArrayLength() != right.GetArrayLength()) return false;
          for (int i = 0; i < left.GetArrayLength(); i++) if (!Equivalent(left[i], right[i])) return false;
          return true;
        case JsonValueKind.String: return left.GetString() == right.GetString();
        case JsonValueKind.Number:
          decimal a, b;
          return left.TryGetDecimal(out a) && right.TryGetDecimal(out b) && a == b;
        case JsonValueKind.True: case JsonValueKind.False: case JsonValueKind.Null: return true;
        default: return false;
      }
    }
    private static void SameObject(JsonElement left, JsonElement right, string label) { Require(Equivalent(left, right), label + " differs from the frozen specification"); }
    private static bool ContainsString(JsonElement array, string value) {
      foreach (JsonElement item in array.EnumerateArray()) { Require(item.ValueKind == JsonValueKind.String, "Identity role must be a string"); if (item.GetString() == value) return true; }
      return false;
    }
    private static string PathOf(JsonElement identity) { return Canonical(Str(identity, "path")); }
    private void VerifyIdentity(JsonElement identity, JsonElement sources, string label, bool managed = false) {
      string path = PathOf(identity), hash = Str(identity, "sha256"), verified;
      Require(IsHex(hash) && Num(identity, "bytes") >= 0, "Incomplete " + label + " file identity");
      Require(Str(sources, path) == hash && verifiedHashes.TryGetValue(path, out verified) && verified == hash, "Unverified " + label + " file identity");
      Require(Lease(path).Length == Num(identity, "bytes"), "Frozen " + label + " byte count differs");
      if (managed) {
        Version version; Guid mvid;
        Require(Version.TryParse(Str(identity, "assemblyVersion"), out version) && Guid.TryParseExact(Str(identity, "mvid"), "D", out mvid), "Incomplete " + label + " assembly identity");
      }
    }
    private void LoadedAssembly(JsonElement expected, Assembly actual, JsonElement sources, string label) {
      VerifyIdentity(expected, sources, label, true);
      Require(SamePath(PathOf(expected), actual.Location) && Str(expected, "assemblyVersion") == actual.GetName().Version.ToString() && String.Equals(Str(expected, "mvid"), actual.ManifestModule.ModuleVersionId.ToString(), StringComparison.OrdinalIgnoreCase), "Actual loaded " + label + " identity differs");
    }

    internal int Run(string[] args) {
      long firstMainTimestamp = Stopwatch.GetTimestamp();
      try {
        ParseArguments(args);
        Phase("main-startup", "end", "fresh-compiled-host", firstMainTimestamp);
        Phase("host-preflight", "start");
        Require(OperatingSystem.IsWindows() && RuntimeInformation.ProcessArchitecture == Architecture.X64 && RuntimeInformation.OSArchitecture == Architecture.X64, "Windows X64 required");
        Require(origin.Value > 0 && ArgumentLong("TimestampFrequency") == Stopwatch.Frequency && Elapsed >= 0, "Observer QPC origin/frequency is invalid");
        foreach (string name in new[] { "NodePath", "EntryPath", "RepoRoot", "RunRoot", "RequestPath", "Out", "AssemblyPath", "BuildReceiptPath", "RuntimeConfigPath" }) Canonical(Arg(name));
        string repo = Arg("RepoRoot"), run = Arg("RunRoot");
        string digest = HashBytes(Encoding.UTF8.GetBytes(run.TrimEnd(Path.DirectorySeparatorChar).ToLowerInvariant()));
        runMutex = new Mutex(false, "Local\\LifelineV3JobGuardian-" + digest);
        try { mutexHeld = runMutex.WaitOne(0); }
        catch (AbandonedMutexException) { mutexHeld = true; throw new InvalidOperationException("An abandoned run lease requires separate evidence review; no dispatch"); }
        if (!mutexHeld) { duplicate = true; throw new InvalidOperationException("Another guardian owns this exact run"); }
        BeforeStop();
        Require(SamePath(Arg("EntryPath"), Path.Combine(repo, "web", "tools", "experiments", "v3-cost-job-controlled-entry-v3.mjs")), "Only the exact controlled V3 mechanism entry is accepted");
        Require(String.Equals(Path.GetFileName(Arg("NodePath")), "node.exe", StringComparison.OrdinalIgnoreCase) && File.Exists(Arg("NodePath")), "Exact existing Node executable required");
        Require(Directory.Exists(run), "Prepared fixture run directory required");
        Require(SamePath(Arg("RequestPath"), Path.Combine(run, "request.json")), "Request must belong to the exact invocation directory");
        Require(SamePath(Path.GetDirectoryName(Arg("Out")), run), "Guardian output must belong to the exact invocation directory");
        Require(!File.Exists(Arg("Out")) && !Directory.Exists(Arg("Out")), "Fresh guardian receipt required");
        Phase("host-preflight", "end");

        Phase("request", "start"); BeforeStop();
        byte[] requestBytes = ReadLockedBytes(Arg("RequestPath")); string requestHash = HashBytes(requestBytes);
        Require(requestHash == Arg("ExpectedRequestSha256"), "Parent-bound request bytes differ");
        JsonElement request = Parse(requestBytes);
        Require(Str(request, "schema") == "lifeline-v3-cost-job-mechanism-request-v3" && Str(request, "mode") == Arg("Mode") && Str(request, "launchToken") == token, "Controlled request identity differs");
        Bool(request, "fixture", true);
        foreach (string[] binding in new[] { new[] { "nodePath", "NodePath" }, new[] { "entryPath", "EntryPath" }, new[] { "repoRoot", "RepoRoot" }, new[] { "runRoot", "RunRoot" }, new[] { "assemblyPath", "AssemblyPath" }, new[] { "buildReceiptPath", "BuildReceiptPath" } }) Require(SamePath(Str(request, binding[0]), Arg(binding[1])), "Request path differs: " + binding[0]);
        Require(Str(request, "buildReceiptSha256") == Arg("ExpectedBuildReceiptSha256") && Str(request, "manifestSha256") == Arg("ExpectedManifestSha256") && IsHex(Str(request, "runToken")), "Missing current suite build/manifest identity");
        string suite = Canonical(Str(request, "suiteRunRoot")), manifestPath = Canonical(Str(request, "manifestPath"));
        Require(run.StartsWith(Path.Combine(suite, "cases") + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase), "Case directory is outside the current suite");
        Require(SamePath(Arg("AssemblyPath"), Path.Combine(suite, "build", "guardian-v4.dll")), "Only this suite build assembly is accepted");
        Require(SamePath(Arg("BuildReceiptPath"), Path.Combine(suite, "build", "build-receipt.json")), "Only this suite build receipt is accepted");
        Require(SamePath(Arg("RuntimeConfigPath"), Path.Combine(suite, "build", "guardian-v4.runtimeconfig.json")), "Only this suite runtime configuration is accepted");
        int expectedMembers = Arg("Mode") == "normal" || Arg("Mode") == "before-resume" ? 1 : 3;
        Require(Num(request, "expectedMembers") == expectedMembers && Num(request, "createdEpochMs") > 0, "Fixed fixture request metadata differs");
        JsonElement hostBinding = Obj(request, "hostBinding");
        Require(Str(hostBinding, "schema") == "lifeline-v3-cost-compiled-host-binding-v4" && Num(hostBinding, "hostProtocolVersion") == 4 && Str(hostBinding, "entryPoint") == EntryPoint && SamePath(Str(hostBinding, "runtimeConfigPath"), Arg("RuntimeConfigPath")), "Request host binding differs");
        foreach (string hash in new[] { "hostSpecSha256", "runtimeConfigSha256", "assemblySha256" }) Require(IsHex(Str(hostBinding, hash)), "Invalid request host hash: " + hash);
        Phase("request", "end");

        Phase("build-receipt", "start"); BeforeStop();
        byte[] buildBytes = ReadLockedBytes(Arg("BuildReceiptPath"));
        Require(HashBytes(buildBytes) == Arg("ExpectedBuildReceiptSha256"), "Frozen suite build receipt hash differs");
        JsonElement build = Parse(buildBytes);
        Require(Str(build, "schema") == "lifeline-v3-cost-compiled-host-build-v4" && Str(build, "buildMethod") == "roslyn-direct-emit" && Num(build, "buildTaskCount") == 1 && Num(build, "actualEmitCount") == 1 && Num(build, "actualEmitInvocations") == 1, "Only the unique in-suite V4 Emit is accepted");
        foreach (string name in new[] { "fixture", "uniqueBuild", "buildInProcess", "emitInvoked", "emitCompleted", "buildSucceeded", "assemblyLoaded" }) Bool(build, name, true);
        foreach (string name in new[] { "compilerProcessSpawned", "compilerProcessExitVerified", "realCostAdmitted" }) Bool(build, name, false);
        Field(build, "error", JsonValueKind.Null);
        Require(Str(build, "runToken") == Str(request, "runToken") && Str(build, "manifestSha256") == Arg("ExpectedManifestSha256") && SamePath(Str(build, "suiteRunRoot"), suite) && SamePath(Str(build, "manifestPath"), manifestPath) && SamePath(Str(build, "assemblyPath"), Arg("AssemblyPath")) && SamePath(Str(build, "runtimeConfigPath"), Arg("RuntimeConfigPath")), "Build receipt belongs to another suite, manifest or artifact");
        JsonElement builder = Obj(build, "builder");
        Require(Num(request, "checkerPid") > 0 && DecimalString(request, "checkerCreationFileTime") > 0 && Str(builder, "exitProof") == "same-checker-process-still-running" && Num(builder, "pid") == Num(request, "checkerPid") && Str(builder, "creationFileTime") == Str(request, "checkerCreationFileTime"), "In-process build must belong to the current checker identity");
        long suiteOrigin = DecimalString(request, "suiteOriginTimestamp"), buildOrigin = DecimalString(build, "originTimestamp"), buildStart = DecimalString(build, "buildStartedTimestamp"), buildFinish = DecimalString(build, "buildFinishedTimestamp");
        Require(buildOrigin == suiteOrigin && suiteOrigin > 0 && buildStart >= suiteOrigin && buildFinish >= buildStart && buildFinish < origin.Value, "Build timestamps do not precede this case inside the original suite");
        Phase("build-receipt", "end");

        Phase("manifest", "start"); BeforeStop();
        byte[] manifestBytes = ReadLockedBytes(manifestPath);
        Require(HashBytes(manifestBytes) == Arg("ExpectedManifestSha256"), "Frozen source manifest hash differs");
        JsonElement manifest = Parse(manifestBytes);
        Require(Str(manifest, "schema") == "lifeline-v3-cost-compiled-host-manifest-v4" && Str(manifest, "scope") == "mechanism-only" && Num(manifest, "hostProtocolVersion") == 4 && Num(manifest, "coreProtocolVersion") == 3, "Only a V4 mechanism-only source manifest is accepted");
        Bool(manifest, "fixture", true); Bool(manifest, "realCostAdmitted", false); Bool(manifest, "resumeForbidden", true);
        Require(Num(manifest, "automaticRetries") == 0 && Str(manifest, "runToken") == Str(request, "runToken") && SamePath(Str(manifest, "runRoot"), suite) && SamePath(Str(manifest, "repoRoot"), repo) && SamePath(Str(manifest, "nodePath"), Arg("NodePath")), "Manifest belongs to another suite");
        Require(SamePath(Str(builder, "imagePath"), Str(manifest, "pwshPath")), "Builder image differs from the frozen observer");
        string[] clockNames = { "suiteTotalMs", "suiteKillAtMs", "caseTotalMs", "stopAtMs", "jobKillAtMs", "observerKillAtMs", "finalReserveMs" };
        long[] clockValues = { 60000, 55000, 6000, 2000, 4000, 5000, 3000 };
        for (int i = 0; i < clockNames.Length; i++) Require(Num(manifest, clockNames[i]) == clockValues[i], "Frozen budget differs: " + clockNames[i]);
        foreach (string name in new[] { "compilerSpec", "compilerRuntime", "observerRuntime", "targetRuntime", "buildSpec" }) SameObject(Obj(build, name), Obj(manifest, name), "Build " + name);
        JsonElement host = Obj(manifest, "hostSpec"), sources = Obj(manifest, "sourceHashes"), requestSources = Obj(request, "sourceHashes");
        string hostJson = Str(manifest, "hostSpecJson"), hostHash = Str(manifest, "hostSpecSha256");
        Require(IsHex(hostHash) && HashBytes(Encoding.UTF8.GetBytes(hostJson)) == hostHash, "Frozen hostSpecJson byte hash differs");
        SameObject(Parse(Encoding.UTF8.GetBytes(hostJson)), host, "hostSpecJson structure");
        Require(Str(build, "hostSpecSha256") == hostHash && Str(hostBinding, "hostSpecSha256") == hostHash, "Request/build host specification binding differs");
        Require(Count(sources) > 183 && Count(requestSources) == Count(sources), "Frozen source map differs from manifest");
        string coreSource = Path.Combine(repo, "web", "tools", "experiments", "v3-cost-job-guardian-v3.cs"), mainSource = Path.Combine(repo, "web", "tools", "experiments", "v3-cost-compiled-host-v4.cs");
        foreach (string required in new[] { coreSource, mainSource, Arg("EntryPath"), Arg("NodePath"), Str(manifest, "pwshPath"), Str(manifest, "dotnetPath") }) Require(sources.TryGetProperty(required, out _), "Source map omits controlled dependency: " + required);
        Require(Str(sources, coreSource) == CoreHash && Str(sources, Arg("EntryPath")) == FixtureHash, "Frozen V3 core or controlled entry was changed");
        JsonElement baseline = Obj(manifest, "retainedBaseline");
        Require(Str(baseline, "manifestSha256") == BaselineHash && Num(baseline, "sourceCount") == 183 && Count(Obj(baseline, "sourceHashes")) == 183, "Retained V3 baseline identity differs");
        byte[] baselineBytes = ReadLockedBytes(Canonical(Str(baseline, "manifestPath")));
        Require(HashBytes(baselineBytes) == BaselineHash, "Frozen V3 provenance manifest differs");
        JsonElement baselineDocument = Parse(baselineBytes);
        SameObject(Obj(baselineDocument, "sourceHashes"), Obj(baseline, "sourceHashes"), "Retained baseline source map");
        foreach (JsonProperty property in Obj(baseline, "sourceHashes").EnumerateObject()) Require(Str(sources, property.Name) == property.Value.GetString(), "Original baseline identity was removed or changed: " + property.Name);
        Phase("manifest", "end");

        long hashOrigin = Stopwatch.GetTimestamp();
        sourceHashProgress = Row("total", Count(requestSources), "completed", 0, "elapsedMs", 0.0, "lastCompletedPath", null, "maxItemPath", null, "maxItemMs", 0.0, "currentItemStartedTimestamp", null, "currentItemFinishedTimestamp", null);
        Phase("source-hash", "start");
        foreach (JsonProperty property in requestSources.EnumerateObject()) {
          edge = "item-start"; detail = property.Name; long itemOrigin = Stopwatch.GetTimestamp();
          sourceHashProgress["currentItemStartedTimestamp"] = itemOrigin.ToString(CultureInfo.InvariantCulture); sourceHashProgress["currentItemFinishedTimestamp"] = null;
          BeforeStop(); Canonical(property.Name);
          Require(property.Value.ValueKind == JsonValueKind.String && IsHex(property.Value.GetString()), "Invalid exact source hash entry");
          string expected = property.Value.GetString();
          Require(Str(sources, property.Name) == expected, "Request source hash differs from frozen manifest: " + property.Name);
          string actual = HashLocked(property.Name);
          Require(actual == expected, "Frozen mechanism source differs: " + property.Name);
          verifiedHashes.Add(property.Name, actual);
          long itemFinished = Stopwatch.GetTimestamp(); double itemMs = (itemFinished - itemOrigin) * 1000.0 / Stopwatch.Frequency;
          sourceHashProgress["currentItemFinishedTimestamp"] = itemFinished.ToString(CultureInfo.InvariantCulture);
          sourceHashProgress["completed"] = (int)sourceHashProgress["completed"] + 1; sourceHashProgress["lastCompletedPath"] = property.Name;
          if (itemMs > (double)sourceHashProgress["maxItemMs"]) { sourceHashProgress["maxItemMs"] = itemMs; sourceHashProgress["maxItemPath"] = property.Name; }
          sourceHashProgress["elapsedMs"] = (itemFinished - hashOrigin) * 1000.0 / Stopwatch.Frequency;
          edge = "item-end"; BeforeStop();
        }
        Phase("source-hash", "end");

        Phase("identity-roles", "start"); BeforeStop();
        VerifyRolesAndBuild(manifest, build, sources, coreSource, mainSource);
        Phase("identity-roles", "end"); BeforeStop();
        Phase("executing-image", "start");
        string assemblyHash = VerifyExecutingImage(manifest, build, hostBinding, sources);
        Phase("executing-image", "end"); BeforeStop();
        Phase("core-entry", "start");
        options = new GuardianOptions {
          NodePath = Arg("NodePath"), EntryPath = Arg("EntryPath"), RepoRoot = repo, RunRoot = run, RequestPath = Arg("RequestPath"), LaunchToken = token,
          OriginEpochMs = ArgumentLong("OriginEpochMs"), OriginTimestamp = origin.Value, TimestampFrequency = ArgumentLong("TimestampFrequency"), TotalRemainingMs = checked((int)ArgumentLong("TotalRemainingMs")), TotalMs = 6000,
          Mode = Arg("Mode"), Out = Arg("Out"), AssemblyPath = Arg("AssemblyPath"), BuildReceiptPath = Arg("BuildReceiptPath"), RequestSha256 = requestHash, ExpectedMembers = expectedMembers,
          AssemblySha256 = assemblyHash, BuildReceiptSha256 = Arg("ExpectedBuildReceiptSha256"), ManifestSha256 = Arg("ExpectedManifestSha256"), SuiteRunToken = Str(request, "runToken")
        };
        BeforeStop(); enteredGuardian = true;
        int result = Guardian.Run(options);
        Phase("core-entry", "end"); return result;
      } catch (Exception error) {
        WriteRow(Row("event", enteredGuardian ? "GUARDIAN_POST_ENTRY_FAILED" : "GUARDIAN_SETUP_REJECTED", "phase", enteredGuardian && options != null ? options.LastPhase : phase, "edge", edge, "detail", detail, "error", error.Message, "exceptionType", error.GetType().FullName,
          "entryFailurePhase", enteredGuardian && options != null ? options.FailurePhase : null, "entryFailureError", enteredGuardian && options != null ? options.FailureError : null, "sourceHashProgress", sourceHashProgress,
          "fixture", true, "duplicate", duplicate, "rootCreated", enteredGuardian && options != null && options.RootCreated, "entryResumed", enteredGuardian && options != null && options.EntryResumed,
          "noDispatch", !enteredGuardian || (options != null && !options.RootCreated && !options.EntryResumed), "stopSent", enteredGuardian ? null : (object)false, "realCostAdmitted", false), Stopwatch.GetTimestamp());
        return 1;
      } finally {
        foreach (FileStream stream in leases) stream.Dispose();
        foreach (JsonDocument document in documents) document.Dispose();
        if (mutexHeld) runMutex.ReleaseMutex();
        if (runMutex != null) runMutex.Dispose();
      }
    }

    private void VerifyRolesAndBuild(JsonElement manifest, JsonElement build, JsonElement sources, string coreSource, string mainSource) {
      JsonElement roles = Obj(manifest, "identityRoles"), baselineSources = Obj(Obj(manifest, "retainedBaseline"), "sourceHashes");
      Require(Count(roles) == Count(sources), "Identity role map differs from full source map");
      foreach (JsonProperty property in sources.EnumerateObject()) {
        JsonElement list = Arr(roles, property.Name); Require(list.GetArrayLength() > 0, "Missing source identity role");
        if (baselineSources.TryGetProperty(property.Name, out _)) Require(ContainsString(list, "retained-v3-baseline"), "Baseline provenance role was removed");
      }
      JsonElement spec = Obj(manifest, "buildSpec"), buildSources = Arr(spec, "sources");
      Require(buildSources.GetArrayLength() == 2 && SamePath(PathOf(buildSources[0]), coreSource) && SamePath(PathOf(buildSources[1]), mainSource), "Compile source order differs");
      foreach (JsonElement identity in buildSources.EnumerateArray()) VerifyIdentity(identity, sources, "compile source");
      Require(Str(spec, "assemblyName") == "Lifeline.V3CompiledHostV4" && Str(spec, "entryPoint") == EntryPoint && Str(spec, "assemblyFileName") == "guardian-v4.dll" && Str(spec, "runtimeConfigFileName") == "guardian-v4.runtimeconfig.json" && Str(spec, "buildReceiptFileName") == "build-receipt.json", "Fixed build output contract differs");
      VerifyIdentity(Obj(spec, "runtimeConfigTemplate"), sources, "runtime config template");
      JsonElement compiler = Obj(manifest, "compilerSpec");
      Require(Str(compiler, "engine") == "Roslyn-CSharpCompilation" && Str(compiler, "language") == "CSharp" && Str(compiler, "languageVersion") == "CSharp12" && Str(compiler, "outputKind") == "ConsoleApplication" && Str(compiler, "platform") == "X64" && Str(compiler, "optimizationLevel") == "Release" && Str(compiler, "nullableContextOptions") == "Disable" && Str(compiler, "mainTypeName") == "Lifeline.V3CompiledHostV4.Program" && Str(compiler, "referenceMode") == "explicit-net8-runtime-implementation-assemblies", "Fixed Roslyn compiler contract differs");
      Bool(compiler, "deterministic", true); Bool(compiler, "allowUnsafe", false); Bool(compiler, "requireObservedCompilationReferences", true);
      Require(!String.IsNullOrEmpty(Str(compiler, "powershellVersion")), "Missing compiler PowerShell version provenance");
      foreach (string name in new[] { "sma", "codeAnalysis", "codeAnalysisCSharp", "reflectionMetadata", "collectionsImmutable" }) VerifyIdentity(Obj(compiler, name), sources, name, true);
      foreach (string role in new[] { "compilerRuntime", "observerRuntime" }) {
        JsonElement runtime = Obj(manifest, role);
        Require(Str(runtime, "processArchitecture") == "X64" && Str(runtime, "osArchitecture") == "X64" && !String.IsNullOrEmpty(Str(runtime, "frameworkDescription")) && !String.IsNullOrEmpty(Str(runtime, "runtimeVersion")), "Incomplete " + role + " provenance");
        VerifyIdentity(Obj(runtime, "coreLib"), sources, role + " CoreLib", true);
      }
      SameObject(Obj(manifest, "compilerRuntime"), Obj(manifest, "observerRuntime"), "In-process compiler/observer runtime");
      JsonElement target = Obj(manifest, "targetRuntime"), references = Arr(compiler, "references"), observed = Arr(build, "observedCompilationReferencePaths"), observedIdentities = Arr(build, "observedCompilationReferences");
      Require(references.GetArrayLength() == 168 && observed.GetArrayLength() == 168 && observedIdentities.GetArrayLength() == 168, "Exactly 168 explicit observed implementation references required");
      string previous = "", targetDirectory = Canonical(Str(target, "directory"));
      for (int i = 0; i < references.GetArrayLength(); i++) {
        JsonElement identity = references[i]; string path = PathOf(identity);
        VerifyIdentity(identity, sources, "implementation reference", true);
        Require(SamePath(Path.GetDirectoryName(path), targetDirectory) && String.Equals(Path.GetExtension(path), ".dll", StringComparison.OrdinalIgnoreCase) && String.CompareOrdinal(previous, path) < 0, "Implementation references must be unique sorted target runtime DLLs");
        Require(observed[i].ValueKind == JsonValueKind.String && observed[i].GetString() == path, "Actual Compilation.References differs");
        SameObject(observedIdentities[i], identity, "Observed Compilation.References identity");
        Require(ContainsString(Arr(roles, path), "active-net8-implementation-reference"), "Active reference role missing");
        previous = path;
      }
      Require(Str(build, "entryPoint") == EntryPoint, "Actual Roslyn entry point differs");
      JsonElement signature = Obj(build, "entryPointSignature"); Bool(signature, "isStatic", true);
      JsonElement parameterTypes = Arr(signature, "parameterTypes");
      Require(Str(signature, "returnType") == "System.Int32" && parameterTypes.GetArrayLength() == 1 && parameterTypes[0].ValueKind == JsonValueKind.String && parameterTypes[0].GetString() == "System.String[]" && Num(build, "assemblyEntryPointToken") > 0, "Actual Roslyn/PE entry-point signature differs");
      SameObject(Arr(build, "sources"), buildSources, "Observed build source identities");
      SameObject(Obj(build, "runtimeConfigContract"), Obj(target, "configContract"), "Generated config contract");
      JsonElement compilerInputs = Obj(manifest, "compilerInputs");
      foreach (JsonProperty property in compilerInputs.EnumerateObject()) Require(property.Value.ValueKind == JsonValueKind.String && Str(sources, property.Name) == property.Value.GetString() && ContainsString(Arr(roles, property.Name), "active-compiler-input"), "Compiler input identity or role differs");
      JsonElement targetFiles = Arr(target, "files"); Require(targetFiles.GetArrayLength() == 184, "Exactly 184 selected target directory files required");
      string[] actualFiles = Directory.GetFiles(targetDirectory); Array.Sort(actualFiles, StringComparer.Ordinal);
      Require(actualFiles.Length == 184, "Selected target directory inventory changed");
      for (int i = 0; i < targetFiles.GetArrayLength(); i++) {
        JsonElement identity = targetFiles[i]; VerifyIdentity(identity, sources, "target runtime file");
        Require(PathOf(identity) == actualFiles[i] && ContainsString(Arr(roles, actualFiles[i]), "selected-target-runtime-file"), "Selected target directory membership or role differs");
      }
      BeforeStop();
    }

    private string VerifyExecutingImage(JsonElement manifest, JsonElement build, JsonElement binding, JsonElement sources) {
      JsonElement host = Obj(manifest, "hostSpec"), target = Obj(manifest, "targetRuntime"), dotnet = Obj(host, "dotnet");
      VerifyIdentity(dotnet, sources, "dotnet host");
      Require(SamePath(Str(manifest, "dotnetPath"), PathOf(dotnet)) && SamePath(PathOf(dotnet), Environment.ProcessPath), "Guardian dotnet image differs from frozen executable");
      Require(Str(target, "frameworkName") == "Microsoft.NETCore.App" && Str(target, "frameworkVersion") == "8.0.21" && Str(target, "tfm") == "net8.0" && Str(target, "frameworkDescription") == RuntimeInformation.FrameworkDescription && Str(target, "runtimeVersion") == Environment.Version.ToString() && Str(target, "processArchitecture") == RuntimeInformation.ProcessArchitecture.ToString() && Str(target, "osArchitecture") == RuntimeInformation.OSArchitecture.ToString(), "Actual target runtime differs");
      LoadedAssembly(Obj(target, "coreLib"), typeof(object).Assembly, sources, "target CoreLib");
      Require(SamePath(Str(target, "directory"), Path.GetDirectoryName(typeof(object).Assembly.Location)) && SamePath(Str(host, "runtimeDirectory"), Str(target, "directory")), "Target runtime directory differs");
      JsonElement inventory = Obj(host, "selectionInventory");
      foreach (string[] pair in new[] { new[] { "hostFxrRoot", "hostFxrVersions" }, new[] { "frameworkRoot", "frameworkVersions" } }) {
        string[] directories = Directory.GetDirectories(Canonical(Str(host, pair[0])));
        for (int i = 0; i < directories.Length; i++) directories[i] = Path.GetFileName(directories[i]);
        Array.Sort(directories, StringComparer.Ordinal); JsonElement expected = Arr(inventory, pair[1]);
        Require(directories.Length == expected.GetArrayLength(), "Host selection inventory changed");
        for (int i = 0; i < directories.Length; i++) Require(expected[i].ValueKind == JsonValueKind.String && expected[i].GetString() == directories[i], "Host selection inventory changed");
      }
      JsonElement bootstrap = Arr(host, "bootstrapFiles"); Require(bootstrap.GetArrayLength() == 186, "Exact selected bootstrap file set required");
      var bootstrapPaths = new HashSet<string>(StringComparer.Ordinal);
      foreach (JsonElement identity in bootstrap.EnumerateArray()) { VerifyIdentity(identity, sources, "bootstrap execution file"); Require(bootstrapPaths.Add(PathOf(identity)), "Duplicate bootstrap execution file"); }
      Require(bootstrapPaths.Contains(PathOf(dotnet)), "Bootstrap omits exact host executable");
      foreach (JsonElement identity in Arr(target, "files").EnumerateArray()) Require(bootstrapPaths.Contains(PathOf(identity)), "Bootstrap omits selected target runtime file");
      JsonElement env = Obj(host, "environmentPolicy"), set = Obj(env, "set"), prefixes = Arr(env, "removePrefixes");
      string[] fixedPrefixes = { "DOTNET_", "CORECLR_", "COR_", "COMPlus_", "COREHOST_" };
      Require(prefixes.GetArrayLength() == fixedPrefixes.Length, "Resolver environment removal policy differs");
      for (int i = 0; i < fixedPrefixes.Length; i++) Require(prefixes[i].ValueKind == JsonValueKind.String && prefixes[i].GetString() == fixedPrefixes[i], "Resolver environment removal policy differs");
      foreach (DictionaryEntry variable in Environment.GetEnvironmentVariables()) {
        string name = (string)variable.Key;
        foreach (string prefix in fixedPrefixes) if (name.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) {
          JsonElement approved; Require(set.TryGetProperty(name, out approved) && approved.ValueKind == JsonValueKind.String && approved.GetString() == (string)variable.Value, "Unapproved host resolver environment: " + name); break;
        }
      }
      foreach (JsonProperty property in set.EnumerateObject()) Require(property.Value.ValueKind == JsonValueKind.String && Environment.GetEnvironmentVariable(property.Name) == property.Value.GetString(), "Frozen resolver setting differs: " + property.Name);
      Require(Str(set, "DOTNET_ROOT") == Str(host, "dotnetRoot") && Str(set, "DOTNET_ROOT_X64") == Str(host, "dotnetRoot") && Str(set, "DOTNET_MULTILEVEL_LOOKUP") == "0" && Str(set, "DOTNET_ROLL_FORWARD") == "Disable", "Frozen host root/roll-forward policy differs");
      Require(Str(host, "depsPolicy") == "framework-only-no-application-deps-json", "Unexpected application dependency policy");
      Require(!File.Exists(Path.ChangeExtension(Arg("AssemblyPath"), ".deps.json")), "Application deps file is forbidden by this frozen contract");
      string[] prefixValues = { "exec", "--runtimeconfig", "{runtimeConfigPath}", "{assemblyPath}" };
      JsonElement argPrefix = Arr(host, "argumentPrefix"); Require(argPrefix.GetArrayLength() == prefixValues.Length, "Host argument prefix differs");
      for (int i = 0; i < prefixValues.Length; i++) Require(argPrefix[i].ValueKind == JsonValueKind.String && argPrefix[i].GetString() == prefixValues[i], "Host argument prefix differs");
      var nativeObservations = new List<object>();
      using (Process current = Process.GetCurrentProcess()) {
        foreach (JsonElement required in Arr(host, "requiredNativeModules").EnumerateArray()) {
          VerifyIdentity(required, sources, "selected native host module"); string expectedPath = PathOf(required); bool found = false;
          Require(bootstrapPaths.Contains(expectedPath), "Native host module is outside leased bootstrap files");
          foreach (ProcessModule module in current.Modules) if (String.Equals(module.ModuleName, Path.GetFileName(expectedPath), StringComparison.OrdinalIgnoreCase)) {
            Require(SamePath(module.FileName, expectedPath), "Actual selected native host module differs");
            Require(!found, "Ambiguous selected native host module observation"); found = true;
            nativeObservations.Add(Row("path", module.FileName, "sha256", Str(required, "sha256"), "observed", true));
          }
          Require(found, "Required selected native host module was not observed: " + expectedPath);
        }
      }
      JsonElement assemblyIdentity = Obj(build, "assemblyIdentity");
      byte[] assemblyBytes = ReadLockedBytes(Arg("AssemblyPath")); string assemblyHash = HashBytes(assemblyBytes);
      Require(IsHex(Str(build, "assemblySha256")) && assemblyHash == Str(build, "assemblySha256") && assemblyHash == Str(binding, "assemblySha256") && assemblyBytes.LongLength == Num(assemblyIdentity, "bytes"), "Current unique build assembly hash/size differs");
      Assembly executing = Assembly.GetExecutingAssembly();
      Require(SamePath(executing.Location, Arg("AssemblyPath")) && executing.GetName().Name == Str(assemblyIdentity, "name") && executing.GetName().Version.ToString() == Str(assemblyIdentity, "version") && String.Equals(executing.ManifestModule.ModuleVersionId.ToString(), Str(assemblyIdentity, "mvid"), StringComparison.OrdinalIgnoreCase), "Executing assembly identity differs from the unique suite build");
      Require(executing.GetName().Name == "Lifeline.V3CompiledHostV4" && executing.EntryPoint != null && executing.EntryPoint.DeclaringType.FullName + "." + executing.EntryPoint.Name == EntryPoint && executing.EntryPoint.IsStatic && executing.EntryPoint.ReturnType == typeof(int), "Executing managed entry point differs");
      ParameterInfo[] entryParameters = executing.EntryPoint.GetParameters();
      Require(entryParameters.Length == 1 && entryParameters[0].ParameterType == typeof(string[]) && executing.EntryPoint.MetadataToken == Num(build, "assemblyEntryPointToken"), "Executing entry-point signature/token differs");
      byte[] configBytes = ReadLockedBytes(Arg("RuntimeConfigPath")); string configHash = HashBytes(configBytes);
      Require(configHash == Str(build, "runtimeConfigSha256") && configHash == Str(binding, "runtimeConfigSha256"), "Current runtime configuration hash differs");
      JsonElement configIdentity = Obj(build, "runtimeConfigIdentity");
      Require(SamePath(PathOf(configIdentity), Arg("RuntimeConfigPath")) && Str(configIdentity, "sha256") == configHash && Num(configIdentity, "bytes") == configBytes.LongLength, "Runtime configuration output identity differs");
      SameObject(Parse(configBytes), Obj(target, "configContract"), "Actual application runtime configuration");
      byte[] templateBytes = ReadLockedBytes(PathOf(Obj(Obj(manifest, "buildSpec"), "runtimeConfigTemplate")));
      Require(HashBytes(templateBytes) == configHash, "Generated runtime configuration differs from the frozen template bytes");
      WriteRow(Row("event", "HOST_IDENTITY_OBSERVED", "phase", phase, "dotnetPath", Environment.ProcessPath, "assemblyPath", executing.Location, "assemblySha256", assemblyHash,
        "runtimeConfigPath", Arg("RuntimeConfigPath"), "runtimeConfigSha256", configHash, "hostSpecSha256", Str(manifest, "hostSpecSha256"),
        "manifestSha256", Arg("ExpectedManifestSha256"), "runToken", Str(manifest, "runToken"), "runRoot", Arg("RunRoot"), "requestSha256", Arg("ExpectedRequestSha256"), "fixture", true, "realCostAdmitted", false,
        "frameworkDescription", RuntimeInformation.FrameworkDescription, "runtimeVersion", Environment.Version.ToString(), "coreLibPath", typeof(object).Assembly.Location,
        "nativeModules", nativeObservations, "environment", set, "rootCreated", false, "entryResumed", false, "noDispatch", true), Stopwatch.GetTimestamp());
      BeforeStop(); return assemblyHash;
    }
  }
}
