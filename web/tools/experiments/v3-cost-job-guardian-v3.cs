// Static mechanism candidate only. Windows 10+; no games or real cost admission.
// The observer owns the original QPC clock and a separate guardian-kill timer.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace Lifeline.V3JobV3 {
  internal static class Win32 {
    internal const uint Query = 0x1000, Synchronize = 0x100000, Terminate = 1;
    internal const uint KillOnClose = 0x2000, Breakaway = 0x800, SilentBreakaway = 0x1000;
    internal const uint WaitObject = 0, WaitTimeout = 258, Infinite = 0xffffffff;
    [StructLayout(LayoutKind.Sequential)] internal struct FileTime { public uint Low, High; public long Value { get { return ((long)High << 32) | Low; } } }
    [StructLayout(LayoutKind.Sequential)] internal struct BasicLimit {
      public long ProcessTime, JobTime; public uint Flags; public UIntPtr MinimumWorkingSet, MaximumWorkingSet;
      public uint ActiveProcessLimit; public UIntPtr Affinity; public uint PriorityClass, SchedulingClass;
    }
    [StructLayout(LayoutKind.Sequential)] internal struct IoCounters { public ulong ReadOps, WriteOps, OtherOps, ReadBytes, WriteBytes, OtherBytes; }
    [StructLayout(LayoutKind.Sequential)] internal struct ExtendedLimit {
      public BasicLimit Basic; public IoCounters Io; public UIntPtr ProcessMemory, JobMemory, PeakProcessMemory, PeakJobMemory;
    }
    [StructLayout(LayoutKind.Sequential)] internal struct Accounting {
      public long UserTime, KernelTime, PeriodUserTime, PeriodKernelTime;
      public uint PageFaults, TotalProcesses, ActiveProcesses, TerminatedProcesses;
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] internal struct StartupInfo {
      public int cb; public string Reserved, Desktop, Title; public uint X, Y, XSize, YSize, XChars, YChars, Fill, Flags;
      public short ShowWindow, ReservedBytes; public IntPtr ReservedPointer, StandardInput, StandardOutput, StandardError;
    }
    [StructLayout(LayoutKind.Sequential)] internal struct StartupInfoEx { public StartupInfo Startup; public IntPtr Attributes; }
    [StructLayout(LayoutKind.Sequential)] internal struct ProcessInfo { public IntPtr Process, Thread; public uint ProcessId, ThreadId; }
    [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)] internal static extern IntPtr CreateJobObjectW(IntPtr attributes, string name);
    [DllImport("kernel32.dll", SetLastError=true)] internal static extern bool SetInformationJobObject(IntPtr job, int kind, ref ExtendedLimit value, uint size);
    [DllImport("kernel32.dll", SetLastError=true, EntryPoint="QueryInformationJobObject")] internal static extern bool QueryLimits(IntPtr job, int kind, out ExtendedLimit value, uint size, IntPtr returned);
    [DllImport("kernel32.dll", SetLastError=true, EntryPoint="QueryInformationJobObject")] internal static extern bool QueryAccounting(IntPtr job, int kind, out Accounting value, uint size, IntPtr returned);
    [DllImport("kernel32.dll", SetLastError=true)] internal static extern bool QueryInformationJobObject(IntPtr job, int kind, IntPtr value, uint size, IntPtr returned);
    [DllImport("kernel32.dll", SetLastError=true)] internal static extern bool TerminateJobObject(IntPtr job, uint exitCode);
    [DllImport("kernel32.dll", SetLastError=true)] internal static extern bool IsProcessInJob(IntPtr process, IntPtr job, out bool member);
    [DllImport("kernel32.dll", SetLastError=true)] internal static extern IntPtr OpenProcess(uint rights, bool inherit, int pid);
    [DllImport("kernel32.dll", SetLastError=true)] internal static extern bool GetProcessTimes(IntPtr process, out FileTime created, out FileTime exited, out FileTime kernel, out FileTime user);
    [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)] internal static extern bool QueryFullProcessImageNameW(IntPtr process, uint flags, StringBuilder image, ref uint length);
    [DllImport("kernel32.dll", SetLastError=true)] internal static extern bool GetExitCodeProcess(IntPtr process, out uint code);
    [DllImport("kernel32.dll", SetLastError=true)] internal static extern bool TerminateProcess(IntPtr process, uint code);
    [DllImport("kernel32.dll", SetLastError=true)] internal static extern uint WaitForSingleObject(IntPtr handle, uint milliseconds);
    [DllImport("kernel32.dll", SetLastError=true)] internal static extern uint WaitForMultipleObjects(uint count, IntPtr[] handles, bool all, uint milliseconds);
    [DllImport("kernel32.dll", SetLastError=true)] internal static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll", SetLastError=true)] internal static extern bool SetHandleInformation(IntPtr handle, uint mask, uint flags);
    [DllImport("kernel32.dll", SetLastError=true)] internal static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, int flags, ref IntPtr size);
    [DllImport("kernel32.dll", SetLastError=true)] internal static extern bool UpdateProcThreadAttribute(IntPtr list, uint flags, UIntPtr attribute, IntPtr value, UIntPtr size, IntPtr previous, IntPtr returned);
    [DllImport("kernel32.dll")] internal static extern void DeleteProcThreadAttributeList(IntPtr list);
    [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)] internal static extern bool CreateProcessW(string application, StringBuilder command, IntPtr processAttributes, IntPtr threadAttributes, bool inheritHandles, uint flags, IntPtr environment, string cwd, ref StartupInfoEx startup, out ProcessInfo info);
    [DllImport("kernel32.dll", SetLastError=true)] internal static extern uint ResumeThread(IntPtr thread);
    [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)] internal static extern IntPtr CreateFileW(string path, uint access, uint share, IntPtr attributes, uint creation, uint flags, IntPtr template);
    internal static Exception Error(string operation) { return new InvalidOperationException(operation + " failed; Win32=" + Marshal.GetLastWin32Error()); }
    internal static long Creation(IntPtr handle) {
      FileTime a,b,c,d; if (!GetProcessTimes(handle, out a, out b, out c, out d)) throw Error("GetProcessTimes"); return a.Value;
    }
    internal static string Image(IntPtr handle) {
      StringBuilder image = new StringBuilder(32768); uint length = (uint)image.Capacity;
      if (!QueryFullProcessImageNameW(handle, 0, image, ref length)) throw Error("QueryFullProcessImageNameW"); return image.ToString();
    }
    internal static bool SamePath(string a, string b) { return String.Equals(Path.GetFullPath(a), Path.GetFullPath(b), StringComparison.OrdinalIgnoreCase); }
  }

  // Each result belongs to one call. Preserve the native error before a follow-up
  // wait can overwrite the thread's last-error slot; success is not exit proof.
  public sealed class TerminationObservation {
    public string Outcome { get; private set; }
    public bool NativeCallAttempted { get; private set; }
    public bool NativeCallSucceeded { get; private set; }
    public int? OriginalWin32Error { get; private set; }
    public bool SignaledBeforeCall { get; private set; }
    public bool? SignaledAfterFailedCall { get; private set; }
    public string PreCallWaitError { get; private set; }
    public string PostFailureWaitError { get; private set; }
    public string CallTimestamp { get; private set; }
    public string ObservedTimestamp { get; private set; }
    public uint RequestedExitCode { get; private set; }
    public long TimestampFrequency { get { return Stopwatch.Frequency; } }
    internal TerminationObservation(string outcome,bool attempted,bool succeeded,int? originalError,bool before,bool? after,string waitError,long callTimestamp,uint code,string preCallWaitError=null) {
      Outcome=outcome; NativeCallAttempted=attempted; NativeCallSucceeded=succeeded;
      OriginalWin32Error=originalError; SignaledBeforeCall=before; SignaledAfterFailedCall=after;
      PostFailureWaitError=waitError; CallTimestamp=callTimestamp.ToString();
      PreCallWaitError=preCallWaitError;
      ObservedTimestamp=Stopwatch.GetTimestamp().ToString(); RequestedExitCode=code;
    }
  }

  // The observer keeps this object alive; PID is never reopened while waiting or killing.
  public sealed class HandleWitness : IDisposable {
    private IntPtr handle; private readonly bool mayTerminate; private readonly object gate = new object();
    private TerminationObservation lastTermination;
    public TerminationObservation LastTermination { get { lock(gate) { return lastTermination; } } }
    public int Pid { get; private set; } public string CreationFileTime { get; private set; } public string ImagePath { get; private set; }
    internal IntPtr Handle { get { if (handle == IntPtr.Zero) throw new ObjectDisposedException("HandleWitness"); return handle; } }
    private HandleWitness(IntPtr h, int pid, bool terminate) { handle=h; Pid=pid; mayTerminate=terminate; CreationFileTime=Win32.Creation(h).ToString(); ImagePath=Win32.Image(h); }
    public static HandleWitness OpenVerified(int pid, string creationFileTime, string imagePath) { return OpenVerified(pid, creationFileTime, imagePath, false); }
    public static HandleWitness OpenVerified(int pid, string creationFileTime, string imagePath, bool terminateAllowed) {
      if (pid <= 0 || String.IsNullOrEmpty(creationFileTime) || !Path.IsPathRooted(imagePath)) throw new ArgumentException("Exact PID, creation FILETIME and absolute image required");
      IntPtr h=Win32.OpenProcess(Win32.Query|Win32.Synchronize|(terminateAllowed?Win32.Terminate:0),false,pid);
      if (h==IntPtr.Zero) throw Win32.Error("OpenProcess");
      try {
        HandleWitness result=new HandleWitness(h,pid,terminateAllowed);
        if (result.CreationFileTime!=creationFileTime || !Win32.SamePath(result.ImagePath,imagePath)) throw new InvalidOperationException("Process identity differs on the held handle");
        return result;
      } catch { Win32.CloseHandle(h); throw; }
    }
    internal static HandleWitness Adopt(IntPtr h, int pid, bool terminateAllowed) { return new HandleWitness(h,pid,terminateAllowed); }
    public bool Wait(int milliseconds) {
      if(milliseconds<0) throw new ArgumentOutOfRangeException("milliseconds");
      uint result=Win32.WaitForSingleObject(Handle,(uint)milliseconds);
      if(result==Win32.WaitObject) return true; if(result==Win32.WaitTimeout) return false; throw Win32.Error("WaitForSingleObject");
    }
    public uint ExitCode { get { if(!Wait(0)) throw new InvalidOperationException("Process has not exited"); uint code; if(!Win32.GetExitCodeProcess(Handle,out code)) throw Win32.Error("GetExitCodeProcess"); return code; } }
    public TerminationObservation TerminateObserved(uint code) {
      if(!mayTerminate) throw new InvalidOperationException("This witness has no termination authority");
      lock(gate) {
        long at=Stopwatch.GetTimestamp();
        try { if(Wait(0)) return lastTermination=new TerminationObservation("ALREADY_SIGNALED",false,false,null,true,null,null,at,code); }
        catch(Exception ex) { return lastTermination=new TerminationObservation("PRECHECK_WAIT_FAILED",false,false,null,false,null,null,at,code,ex.Message); }
        at=Stopwatch.GetTimestamp();
        bool succeeded=Win32.TerminateProcess(Handle,code);
        int originalError=succeeded?0:Marshal.GetLastWin32Error();
        if(succeeded) return lastTermination=new TerminationObservation("TERMINATE_REQUEST_ACCEPTED",true,true,null,false,null,null,at,code);
        bool? after=null; string waitError=null;
        try { after=Wait(0); } catch(Exception ex) { waitError=ex.Message; }
        return lastTermination=new TerminationObservation(after==true?"NATIVE_FAILURE_THEN_SIGNALED":"NATIVE_FAILURE_EXIT_UNCONFIRMED",true,false,originalError,false,after,waitError,at,code);
      }
    }
    public bool Terminate(uint code) {
      TerminationObservation result=TerminateObserved(code);
      if(result.Outcome=="PRECHECK_WAIT_FAILED") throw new InvalidOperationException("Termination precheck wait failed; no native termination call: "+result.PreCallWaitError);
      if(result.Outcome=="NATIVE_FAILURE_EXIT_UNCONFIRMED") throw new InvalidOperationException("TerminateProcess failed; original Win32="+result.OriginalWin32Error+"; post-failure wait="+(result.PostFailureWaitError??result.SignaledAfterFailedCall.ToString()));
      return result.NativeCallSucceeded;
    }
    public ObserverKillTimer ArmKillAt(long originTimestamp, int offsetMs) { if(!mayTerminate) throw new InvalidOperationException("Termination authority required"); return new ObserverKillTimer(this,originTimestamp,offsetMs); }
    public void Dispose() { lock(gate) { if(handle!=IntPtr.Zero) { if(!Win32.CloseHandle(handle)) throw Win32.Error("Close held process handle"); handle=IntPtr.Zero; } } }
  }
  public sealed class ObserverKillTimer : IDisposable {
    private readonly ManualResetEvent cancel=new ManualResetEvent(false); private readonly Thread thread;
    public volatile bool Fired; public string Error; public double FiredAtMs;
    public TerminationObservation Termination { get; private set; }
    internal ObserverKillTimer(HandleWitness target,long origin,int offset) {
      if(origin<=0 || offset<=0) throw new ArgumentException("Immutable positive origin and offset required");
      thread=new Thread(()=> { try {
        for(;;) {
          double elapsed=(Stopwatch.GetTimestamp()-origin)*1000.0/Stopwatch.Frequency;
          int remaining=(int)Math.Ceiling(offset-elapsed);
          if(remaining<=0) {
            FiredAtMs=elapsed; Termination=target.TerminateObserved(0xE0000005); Fired=Termination.NativeCallSucceeded;
            if(Termination.Outcome=="PRECHECK_WAIT_FAILED") Error="Termination precheck wait failed; no native termination call: "+Termination.PreCallWaitError;
            if(Termination.Outcome=="NATIVE_FAILURE_EXIT_UNCONFIRMED") Error="TerminateProcess failed; original Win32="+Termination.OriginalWin32Error+"; post-failure wait="+(Termination.PostFailureWaitError??Termination.SignaledAfterFailedCall.ToString());
            return;
          }
          if(cancel.WaitOne(remaining)) return;
          if(target.Wait(0)) return;
        }
      } catch(Exception error) { Error=error.Message; } });
      thread.IsBackground=true; thread.Name="V3 external guardian deadline"; thread.Start();
    }
    public void Dispose() { cancel.Set(); if(!thread.Join(250)) throw new InvalidOperationException("Observer timer did not stop; keep process witness alive"); cancel.Dispose(); }
  }

  public sealed class GuardianOptions {
    public string NodePath,EntryPath,RepoRoot,RunRoot,RequestPath,RequestSha256,LaunchToken,Mode,Out;
    public string AssemblyPath,AssemblySha256,BuildReceiptPath,BuildReceiptSha256,ManifestSha256,SuiteRunToken;
    public long OriginEpochMs,OriginTimestamp,TimestampFrequency; public int TotalRemainingMs,TotalMs,ExpectedMembers;
    // Main-thread progress survives a report-writing exception so the PS catch
    // never rewrites a known created/resumed root as a zero-dispatch rejection.
    public string LastPhase="not-entered",FailurePhase,FailureError;
    public bool NativeEntryCalled,RootCreated,EntryResumed;
  }
  public static class Guardian {
    private static string Quote(string value) {
      if(value.IndexOf('\0')>=0) throw new ArgumentException("NUL in argument");
      StringBuilder b=new StringBuilder("\""); int slashes=0;
      foreach(char c in value) { if(c=='\\') { slashes++; continue; } if(c=='\"') { b.Append('\\',slashes*2+1); b.Append(c); } else { b.Append('\\',slashes); b.Append(c); } slashes=0; }
      b.Append('\\',slashes*2); return b.Append('"').ToString();
    }
    private static string Json(object value) {
      if(value==null) return "null"; if(value is bool) return (bool)value?"true":"false";
      if(value is string) {
        StringBuilder b=new StringBuilder("\""); foreach(char c in (string)value) {
          switch(c) { case '\\': b.Append("\\\\"); break; case '"': b.Append("\\\""); break; case '\r': b.Append("\\r"); break; case '\n': b.Append("\\n"); break; case '\t': b.Append("\\t"); break; default: if(c<32) b.Append("\\u"+((int)c).ToString("x4")); else b.Append(c); break; }
        } return b.Append('"').ToString();
      }
      IDictionary map=value as IDictionary; if(map!=null) { List<string> rows=new List<string>(); foreach(DictionaryEntry e in map) rows.Add(Json(e.Key.ToString())+":"+Json(e.Value)); return "{"+String.Join(",",rows)+"}"; }
      IEnumerable list=value as IEnumerable; if(list!=null) { List<string> rows=new List<string>(); foreach(object item in list) rows.Add(Json(item)); return "["+String.Join(",",rows)+"]"; }
      return Convert.ToString(value,System.Globalization.CultureInfo.InvariantCulture);
    }
    private static Dictionary<string,object> Row(params object[] fields) { var row=new Dictionary<string,object>(); for(int i=0;i<fields.Length;i+=2) row.Add((string)fields[i],fields[i+1]); return row; }
    public static int Run(GuardianOptions o) { o.NativeEntryCalled=true; return new RunState(o).Run(); }
    private sealed class RunState {
      private readonly GuardianOptions o; private IntPtr job=IntPtr.Zero,rootThread=IntPtr.Zero;
      private HandleWitness root; private readonly List<HandleWitness> members=new List<HandleWitness>(); private readonly HashSet<int> seen=new HashSet<int>();
      private readonly ManualResetEvent cancel=new ManualResetEvent(false),finished=new ManualResetEvent(false),armed=new ManualResetEvent(false),stopDue=new ManualResetEvent(false),readyAck=new ManualResetEvent(false),rootAck=new ManualResetEvent(false),treeAck=new ManualResetEvent(false);
      private Thread deadlineThread; private volatile bool terminateCalled,terminateSucceeded,stopHandlerStarted,stopAttempted,stopWritten,auditStarted,auditCompleted,stdinEof;
      private string terminateError,stopError,auditError,cancelReason; private double terminateAtMs,stopHandlerAtMs,stopAttemptAtMs,auditHandlerAtMs;
      private bool created,resumed,resumeAccepted,treeAnnounced,treeObserved,lateCreateReturn,lateResumeReturn,mainAbortTerminateCalled,mainAbortTerminateSucceeded,jobCloseAttempted,jobCloseSucceeded;
      private int admissionClosed; private double createCallStartedAtMs,createReturnedAtMs,resumeCallStartedAtMs,resumeReturnedAtMs;
      private uint lastActive=UInt32.MaxValue,lastTotal; private readonly List<object> bindings=new List<object>(); private string status="FAIL_NOT_STARTED",error,phase="entry";
      internal RunState(GuardianOptions options) { o=options; }
      private double Elapsed { get { return (Stopwatch.GetTimestamp()-o.OriginTimestamp)*1000.0/Stopwatch.Frequency; } }
      private void Emit(string kind,Dictionary<string,object> row) {
        long timestamp=Stopwatch.GetTimestamp(); row["event"]=kind; row["token"]=o.LaunchToken;
        row["phase"]=phase; row["originTimestamp"]=o.OriginTimestamp.ToString(); row["timestamp"]=timestamp.ToString(); row["timestampFrequency"]=Stopwatch.Frequency;
        row["elapsedMs"]=(timestamp-o.OriginTimestamp)*1000.0/Stopwatch.Frequency; Console.Out.WriteLine(Json(row)); Console.Out.Flush();
      }
      private void Phase(string name,string edge) { phase=name; o.LastPhase=name; Emit("GUARDIAN_PHASE",Row("edge",edge,"rootCreated",created,"entryResumed",resumed,"noDispatch",!created&&!resumed)); }
      private void Cancel(string reason) { Interlocked.Exchange(ref admissionClosed,1); Interlocked.CompareExchange(ref cancelReason,reason,null); cancel.Set(); }
      private void CheckAdmission(string operation) {
        if(Volatile.Read(ref admissionClosed)!=0 || Elapsed>=2000) { Interlocked.Exchange(ref admissionClosed,1); throw new InvalidOperationException(operation+": original admission closed"); }
      }
      private void AbortLateNativeReturn(string reason) { Cancel(reason); mainAbortTerminateCalled=true; mainAbortTerminateSucceeded=Win32.TerminateJobObject(job,0xE0000004); }
      private void Validate() {
        if(o.TotalMs!=6000 || o.TotalRemainingMs<=0 || o.TotalRemainingMs>6000) throw new ArgumentException("Mechanism-only fixture: exactly 6000ms; real cost forbidden");
        if(o.OriginTimestamp<=0 || o.TimestampFrequency!=Stopwatch.Frequency || o.OriginEpochMs<=0 || Elapsed<0) throw new ArgumentException("Invalid immutable observer origin");
        if(o.Mode!="normal" && o.Mode!="stress" && o.Mode!="before-resume" && o.Mode!="host-death") throw new ArgumentException("Unknown fixed fixture mode");
        if(o.ExpectedMembers!=((o.Mode=="normal" || o.Mode=="before-resume")?1:3)) throw new ArgumentException("Wrong fixed fixture tree size");
        foreach(string path in new[]{o.NodePath,o.EntryPath,o.RepoRoot,o.RunRoot,o.RequestPath,o.Out,o.AssemblyPath,o.BuildReceiptPath}) if(String.IsNullOrEmpty(path)||!Path.IsPathRooted(path)) throw new ArgumentException("Absolute paths required");
        if(!Win32.SamePath(o.EntryPath,Path.Combine(o.RepoRoot,"web","tools","experiments","v3-cost-job-controlled-entry-v3.mjs"))) throw new ArgumentException("Only the controlled mechanism entry is allowed");
        if(Path.GetFileName(o.NodePath).ToLowerInvariant()!="node.exe" || o.LaunchToken==null || o.LaunchToken.Length!=64 || o.RequestSha256==null || o.RequestSha256.Length!=64) throw new ArgumentException("Exact Node/request/token identity required");
        foreach(string identity in new[]{o.LaunchToken,o.RequestSha256,o.AssemblySha256,o.BuildReceiptSha256,o.ManifestSha256,o.SuiteRunToken}) {
          if(identity==null||identity.Length!=64) throw new ArgumentException("Complete request/build/source identity required");
          foreach(char c in identity) if(!((c>='0'&&c<='9')||(c>='a'&&c<='f'))) throw new ArgumentException("Identity must be lowercase hex");
        }
        if(!Win32.SamePath(typeof(Guardian).Assembly.Location,o.AssemblyPath)) throw new ArgumentException("Guardian assembly location differs from the verified suite artifact");
        if(Elapsed>=2000) throw new InvalidOperationException("Original STOP boundary reached before launch; zero dispatch");
      }
      private void CreateJob() {
        job=Win32.CreateJobObjectW(IntPtr.Zero,null); if(job==IntPtr.Zero) throw Win32.Error("CreateJobObjectW");
        if(!Win32.SetHandleInformation(job,1,0)) throw Win32.Error("Noninheritable job handle");
        var limits=new Win32.ExtendedLimit(); limits.Basic.Flags=Win32.KillOnClose;
        if(!Win32.SetInformationJobObject(job,9,ref limits,(uint)Marshal.SizeOf(typeof(Win32.ExtendedLimit)))) throw Win32.Error("SetInformationJobObject");
        Win32.ExtendedLimit actual; if(!Win32.QueryLimits(job,9,out actual,(uint)Marshal.SizeOf(typeof(Win32.ExtendedLimit)),IntPtr.Zero)) throw Win32.Error("Query job flags");
        if(actual.Basic.Flags!=Win32.KillOnClose) throw new InvalidOperationException("Job flags differ: breakaway must remain forbidden");
      }
      private void StartDeadline() {
        // Sole deadline path: QPC, kernel wait/event, TerminateJobObject, scalar evidence.
        // Never writes a file, enumerates processes, queries a job, or emits output.
        deadlineThread=new Thread(()=> {
          armed.Set(); IntPtr[] handles={cancel.SafeWaitHandle.DangerousGetHandle(),finished.SafeWaitHandle.DangerousGetHandle()};
          try {
            bool stopSignaled=false;
            for(;;) {
              double elapsed=Elapsed;
              if(!stopSignaled && elapsed>=2000) { Interlocked.Exchange(ref admissionClosed,1); stopDue.Set(); stopSignaled=true; }
              if(elapsed>=4000 || cancel.WaitOne(0)) {
                terminateAtMs=Elapsed; terminateCalled=true;
                terminateSucceeded=Win32.TerminateJobObject(job,0xE0000004);
                if(!terminateSucceeded) terminateError="Win32="+Marshal.GetLastWin32Error();
                return;
              }
              int wait=Math.Max(1,(int)Math.Ceiling((stopSignaled?4000:2000)-elapsed));
              uint result=Win32.WaitForMultipleObjects(2,handles,false,(uint)wait);
              if(result==Win32.WaitObject+1) return;
              if(result!=Win32.WaitObject && result!=Win32.WaitTimeout) { terminateError="Deadline wait Win32="+Marshal.GetLastWin32Error(); Cancel("DEADLINE_WAIT_FAILURE"); }
            }
          } catch(Exception ex) { terminateError=ex.Message; terminateAtMs=Elapsed; terminateCalled=true; terminateSucceeded=Win32.TerminateJobObject(job,0xE0000004); }
        }); deadlineThread.IsBackground=true; deadlineThread.Name="V3 isolated Job deadline"; deadlineThread.Start();
        if(!armed.WaitOne(Math.Max(1,(int)(2000-Elapsed)))) throw new InvalidOperationException("Deadline not armed before STOP");
        Thread stopWriter=new Thread(()=> { stopDue.WaitOne(); stopHandlerAtMs=Elapsed; stopHandlerStarted=true; try { if(o.Mode=="stress") Thread.Sleep(7000); stopAttemptAtMs=Elapsed; stopAttempted=true; File.AppendAllText(Path.Combine(o.RunRoot,"STOP"),"Independent mechanism STOP at original boundary.\n",new UTF8Encoding(false)); stopWritten=true; } catch(Exception ex) { stopError=ex.Message; } });
        stopWriter.IsBackground=true; stopWriter.Name="V3 noncritical STOP writer"; stopWriter.Start();
        Thread reader=new Thread(()=> { try { string line; while((line=Console.In.ReadLine())!=null) { if(line=="ACK_READY "+o.LaunchToken) readyAck.Set(); else if(line=="ACK_ROOT "+o.LaunchToken) rootAck.Set(); else if(line=="ACK_TREE "+o.LaunchToken) treeAck.Set(); else { Cancel("INVALID_OBSERVER_COMMAND"); return; } } stdinEof=true; Cancel("OBSERVER_STDIN_EOF"); } catch(Exception ex) { Cancel("OBSERVER_INPUT_ERROR: "+ex.Message); } });
        reader.IsBackground=true; reader.Name="V3 observer ACK input"; reader.Start();
        if(o.Mode=="stress") { Thread slow=new Thread(()=> { try { auditHandlerAtMs=Elapsed; auditStarted=true; Thread.Sleep(7000); auditCompleted=true; } catch(Exception ex) { auditError=ex.Message; } }); slow.IsBackground=true; slow.Name="V3 synthetic slow audit"; slow.Start(); }
      }
      private void BindRoot() {
        IntPtr attributes=IntPtr.Zero,jobValue=IntPtr.Zero,stdioValue=IntPtr.Zero,nul=IntPtr.Zero; bool attributesReady=false;
        FileStream stdout=null,stderr=null; Win32.ProcessInfo info=new Win32.ProcessInfo();
        try {
          stdout=new FileStream(Path.Combine(o.RunRoot,"controlled-entry.stdout.log"),FileMode.CreateNew,FileAccess.Write,FileShare.ReadWrite);
          stderr=new FileStream(Path.Combine(o.RunRoot,"controlled-entry.stderr.log"),FileMode.CreateNew,FileAccess.Write,FileShare.ReadWrite);
          nul=Win32.CreateFileW("NUL",0x80000000,3,IntPtr.Zero,3,0,IntPtr.Zero);
          if(nul==IntPtr.Zero||nul==new IntPtr(-1)) throw Win32.Error("Create NUL input");
          IntPtr[] stdio={nul,stdout.SafeFileHandle.DangerousGetHandle(),stderr.SafeFileHandle.DangerousGetHandle()};
          foreach(IntPtr h in stdio) if(!Win32.SetHandleInformation(h,1,1)) throw Win32.Error("Allowlist stdio handle");
          IntPtr size=IntPtr.Zero; Win32.InitializeProcThreadAttributeList(IntPtr.Zero,2,0,ref size);
          if(size==IntPtr.Zero) throw Win32.Error("Attribute list size");
          attributes=Marshal.AllocHGlobal(size); if(!Win32.InitializeProcThreadAttributeList(attributes,2,0,ref size)) throw Win32.Error("InitializeProcThreadAttributeList"); attributesReady=true;
          jobValue=Marshal.AllocHGlobal(IntPtr.Size); Marshal.WriteIntPtr(jobValue,job);
          // Windows 10+ JOB_LIST assigns before CreateProcessW returns. No AssignProcess fallback.
          if(!Win32.UpdateProcThreadAttribute(attributes,0,new UIntPtr(0x2000D),jobValue,new UIntPtr((uint)IntPtr.Size),IntPtr.Zero,IntPtr.Zero)) throw Win32.Error("PROC_THREAD_ATTRIBUTE_JOB_LIST; Windows 10+ required");
          stdioValue=Marshal.AllocHGlobal(IntPtr.Size*stdio.Length); for(int i=0;i<stdio.Length;i++) Marshal.WriteIntPtr(stdioValue,i*IntPtr.Size,stdio[i]);
          if(!Win32.UpdateProcThreadAttribute(attributes,0,new UIntPtr(0x20002),stdioValue,new UIntPtr((uint)(IntPtr.Size*stdio.Length)),IntPtr.Zero,IntPtr.Zero)) throw Win32.Error("PROC_THREAD_ATTRIBUTE_HANDLE_LIST");
          var startup=new Win32.StartupInfoEx(); startup.Startup.cb=Marshal.SizeOf(typeof(Win32.StartupInfoEx)); startup.Startup.Flags=0x100|1; startup.Startup.ShowWindow=0;
          startup.Startup.StandardInput=nul; startup.Startup.StandardOutput=stdio[1]; startup.Startup.StandardError=stdio[2]; startup.Attributes=attributes;
          string command=String.Join(" ",Array.ConvertAll(new[]{o.NodePath,o.EntryPath,"--request",o.RequestPath,"--run-root",o.RunRoot,"--launch-token",o.LaunchToken},Quote));
          CheckAdmission("Before atomic CreateProcessW"); createCallStartedAtMs=Elapsed;
          if(!Win32.CreateProcessW(o.NodePath,new StringBuilder(command),IntPtr.Zero,IntPtr.Zero,true,0x80000|0x08000000|4,IntPtr.Zero,o.RepoRoot,ref startup,out info)) throw Win32.Error("CreateProcessW atomic JOB_LIST");
          created=true; o.RootCreated=true; rootThread=info.Thread; createReturnedAtMs=Elapsed;
          root=HandleWitness.Adopt(info.Process,(int)info.ProcessId,true); info.Process=IntPtr.Zero; members.Add(root); seen.Add(root.Pid);
          // A native syscall may straddle the deadline; it is not a user-mode
          // atomic check+time operation. Late results stay suspended and abort.
          if(Volatile.Read(ref admissionClosed)!=0 || Elapsed>=2000) { lateCreateReturn=true; AbortLateNativeReturn("LATE_ATOMIC_CREATE_RETURN"); throw new InvalidOperationException("Atomic create returned after admission closed; never resumed"); }
          bool member; if(!Win32.IsProcessInJob(root.Handle,job,out member)||!member) throw new InvalidOperationException("Created root is not in the exact Job");
          if(!Win32.SamePath(root.ImagePath,o.NodePath)) throw new InvalidOperationException("Created image differs from exact Node");
          var row=MemberRow(root,"root"); bindings.Add(row); Emit("ROOT_BOUND",row);
          if(o.Mode=="before-resume") return;
          while(!rootAck.WaitOne(0)) { CheckAdmission("Await observer root-handle ACK"); Thread.Sleep(5); }
          CheckAdmission("Before ResumeThread"); resumeCallStartedAtMs=Elapsed;
          uint previous=Win32.ResumeThread(rootThread); int resumeError=previous==UInt32.MaxValue?Marshal.GetLastWin32Error():0;
          resumed=previous==1; o.EntryResumed=resumed; resumeReturnedAtMs=Elapsed;
          if(previous!=1) throw new InvalidOperationException("ResumeThread did not release the expected one suspension; previous="+previous+"; original Win32="+resumeError);
          if(Volatile.Read(ref admissionClosed)!=0 || Elapsed>=2000) { lateResumeReturn=true; AbortLateNativeReturn("LATE_RESUME_RETURN"); throw new InvalidOperationException("Resume syscall straddled admission closure; aborted without success event"); }
          resumeAccepted=true; Emit("ROOT_RESUMED",Row("pid",root.Pid,"observerRootHandleAck",true));
        } finally {
          if(info.Process!=IntPtr.Zero) Win32.CloseHandle(info.Process);
          if(attributesReady) Win32.DeleteProcThreadAttributeList(attributes);
          if(attributes!=IntPtr.Zero) Marshal.FreeHGlobal(attributes); if(jobValue!=IntPtr.Zero) Marshal.FreeHGlobal(jobValue); if(stdioValue!=IntPtr.Zero) Marshal.FreeHGlobal(stdioValue);
          if(nul!=IntPtr.Zero&&nul!=new IntPtr(-1)) Win32.CloseHandle(nul); if(stdout!=null) stdout.Dispose(); if(stderr!=null) stderr.Dispose();
        }
      }
      private Dictionary<string,object> MemberRow(HandleWitness member,string role) { return Row("pid",member.Pid,"creationFileTime",member.CreationFileTime,"imagePath",member.ImagePath,"jobMembership",true,"role",role); }
      private Win32.Accounting Account() { Win32.Accounting value; if(!Win32.QueryAccounting(job,1,out value,(uint)Marshal.SizeOf(typeof(Win32.Accounting)),IntPtr.Zero)) throw Win32.Error("Job accounting"); lastActive=value.ActiveProcesses; lastTotal=value.TotalProcesses; return value; }
      private void DiscoverFixtureMembers() {
        // Non-deadline evidence only. Fixed fixture tree; this never chooses kill targets.
        int capacity=16,bytes=8+IntPtr.Size*capacity; IntPtr buffer=Marshal.AllocHGlobal(bytes);
        try {
          if(!Win32.QueryInformationJobObject(job,3,buffer,(uint)bytes,IntPtr.Zero)) throw Win32.Error("Fixed fixture Job process list");
          int assigned=Marshal.ReadInt32(buffer),count=Marshal.ReadInt32(buffer,4);
          if(assigned>o.ExpectedMembers||count>o.ExpectedMembers) throw new InvalidOperationException("Unexpected extra process in fixed fixture Job");
          for(int i=0;i<count;i++) {
            int pid=checked((int)Marshal.ReadIntPtr(buffer,8+i*IntPtr.Size).ToInt64()); if(seen.Contains(pid)) continue;
            IntPtr h=Win32.OpenProcess(Win32.Query|Win32.Synchronize,false,pid); if(h==IntPtr.Zero) throw Win32.Error("Open fixed fixture member");
            HandleWitness witness=null;
            try {
              bool member; if(!Win32.IsProcessInJob(h,job,out member)||!member) throw new InvalidOperationException("Observed process no longer belongs to exact Job");
              string creation=Win32.Creation(h).ToString(),image=Win32.Image(h);
              if(!Win32.SamePath(image,o.NodePath)) throw new InvalidOperationException("Unexpected image in fixed fixture Job");
              // Transfer the already-open handle; do not reopen by PID for ownership.
              witness=HandleWitness.Adopt(h,pid,false); h=IntPtr.Zero; members.Add(witness); seen.Add(pid);
              var row=MemberRow(witness,"fixture-descendant"); bindings.Add(row); Emit("MEMBER_BOUND",row);
            } finally { if(h!=IntPtr.Zero) Win32.CloseHandle(h); }
          }
          if(!treeAnnounced&&members.Count==o.ExpectedMembers) { treeAnnounced=true; Emit("TREE_BOUND",Row("expectedMembers",o.ExpectedMembers,"boundMembers",members.Count,"membershipScope","fixed-fixture-only")); }
          if(treeAnnounced&&!treeObserved&&treeAck.WaitOne(0)) { treeObserved=true; Emit("TREE_OBSERVED",Row("observerAllHandlesAck",true,"boundMembers",members.Count)); }
        } finally { Marshal.FreeHGlobal(buffer); }
      }
      internal int Run() {
        try {
          Phase("entry-validation","start"); Validate(); Phase("entry-validation","end");
          Phase("native-job","start"); CreateJob(); Phase("native-job","end");
          Phase("deadline-arm","start"); StartDeadline(); Phase("deadline-arm","end");
          Phase("ready","start");
          Emit("READY",Row("jobFlags",Win32.KillOnClose,"jobHandleInheritable",false,"atomicJobListRequired",true,"deadlineArmed",true,"stopAtMs",2000,"killAtMs",4000,"totalMs",6000,"requestSha256",o.RequestSha256));
          // Positive post-load handshake: a reader Thread.Start is not
          // proof that observer EOF was consumed before child creation.
          while(!readyAck.WaitOne(0)) { CheckAdmission("Await observer post-load ACK_READY"); Thread.Sleep(5); }
          CheckAdmission("After ACK_READY");
          Phase("ready","end");
          Phase("native-root","start"); BindRoot(); Phase("native-root","end"); phase="fixture"; o.LastPhase=phase;
          for(;;) {
            if(Elapsed>=5000) throw new InvalidOperationException("Guardian cleanup/receipt reserve exhausted; external observer must close guardian");
            Win32.Accounting accounting=Account();
            if(accounting.ActiveProcesses==0) {
              if(root==null||!root.Wait(0)) throw new InvalidOperationException("Job empty without held root exit");
              Emit("JOB_EMPTY",Row("activeProcesses",0,"totalProcesses",accounting.TotalProcesses,"rootExitCode",root.ExitCode)); break;
            }
            if(o.Mode!="before-resume") DiscoverFixtureMembers();
            if(cancel.WaitOne(0)&&!terminateCalled) Thread.Sleep(1); else Thread.Sleep(10);
          }
          foreach(HandleWitness member in members) if(!member.Wait(0)) throw new InvalidOperationException("A held fixture process handle is not signaled");
          if(o.Mode=="normal") { if(!resumeAccepted||root.ExitCode!=0||terminateCalled||lastTotal!=1) throw new InvalidOperationException("Normal fixture did not finish naturally"); status="NORMAL_FIXED_FIXTURE_JOB_EMPTY"; }
          else if(o.Mode=="stress") { if(!resumeAccepted||!terminateSucceeded||members.Count!=3||lastTotal!=3||!treeObserved||!auditStarted||auditCompleted||!stopHandlerStarted||stopAttempted) throw new InvalidOperationException("Stress fixture lacks complete fixed-tree or entered blocked-handler evidence"); status="STRESS_FIXED_FIXTURE_JOB_EMPTY"; }
          else status="HOST_DEATH_INJECTION_NOT_OBSERVED_BY_GUARDIAN";
        } catch(Exception ex) { error=ex.Message; o.FailureError=error; o.FailurePhase=phase; status="FAIL_JOB_GUARDIAN"; if(job!=IntPtr.Zero) { Cancel("MAIN_FAILURE"); if(deadlineThread==null) Win32.TerminateJobObject(job,0xE0000004); } }
        finally {
          if(job!=IntPtr.Zero) {
            Interlocked.Exchange(ref admissionClosed,1);
            if(lastActive!=0) { Cancel("GUARDIAN_FINALLY"); if(deadlineThread==null||!deadlineThread.IsAlive) Win32.TerminateJobObject(job,0xE0000004); }
            finished.Set();
            if(deadlineThread!=null&&!deadlineThread.Join(200)) { status="FAIL_DEADLINE_THREAD_STILL_ACTIVE"; error="External observer must terminate guardian; job handle deliberately retained"; }
            else {
              try { Account(); } catch(Exception ex) { status="FAIL_JOB_ACCOUNTING"; error=ex.Message; }
              jobCloseAttempted=true; jobCloseSucceeded=Win32.CloseHandle(job);
              if(jobCloseSucceeded) job=IntPtr.Zero; else { status="FAIL_JOB_HANDLE_CLOSE"; error="CloseHandle Win32="+Marshal.GetLastWin32Error(); }
            }
          }
          if(rootThread!=IntPtr.Zero) { Win32.CloseHandle(rootThread); rootThread=IntPtr.Zero; }
        }
        var exits=new List<object>(); foreach(HandleWitness member in members) { bool exited=member.Wait(0); exits.Add(Row("pid",member.Pid,"creationFileTime",member.CreationFileTime,"signaled",exited,"exitCode",exited?(object)member.ExitCode:null)); }
        var report=Row("schema","lifeline-v3-cost-job-guardian-v3","status",status,"mode",o.Mode,"fixture",true,"token",o.LaunchToken,
          "originEpochMs",o.OriginEpochMs,"originTimestamp",o.OriginTimestamp.ToString(),"timestampFrequency",Stopwatch.Frequency,"advertisedRemainingMsAtSpawn",o.TotalRemainingMs,"totalMs",6000,"stopAtMs",2000,"killAtMs",4000,
          "requestSha256",o.RequestSha256,"assemblyPath",o.AssemblyPath,"assemblySha256",o.AssemblySha256,"buildReceiptPath",o.BuildReceiptPath,"buildReceiptSha256",o.BuildReceiptSha256,"manifestSha256",o.ManifestSha256,"suiteRunToken",o.SuiteRunToken,"phase",phase,"failurePhase",o.FailurePhase,"originalFailure",o.FailureError,"noDispatch",!created&&!resumed,
          "atomicJobListRequired",true,"jobFlags",Win32.KillOnClose,"jobHandleInheritable",false,"rootCreated",created,"entryResumed",resumed,"resumeAccepted",resumeAccepted,
          "observerReadyAck",readyAck.WaitOne(0),"observerRootHandleAck",rootAck.WaitOne(0),"observerTreeHandlesAck",treeObserved,"expectedMembers",o.ExpectedMembers,"bindings",bindings,"heldHandleExits",exits,
          "createCallStartedAtMs",createCallStartedAtMs,"createReturnedAtMs",createReturnedAtMs,"resumeCallStartedAtMs",resumeCallStartedAtMs,"resumeReturnedAtMs",resumeReturnedAtMs,"lateCreateReturn",lateCreateReturn,"lateResumeReturn",lateResumeReturn,"mainAbortTerminateCalled",mainAbortTerminateCalled,"mainAbortTerminateSucceeded",mainAbortTerminateSucceeded,"jobCloseAttempted",jobCloseAttempted,"jobCloseSucceeded",jobCloseSucceeded,
          "lastActiveProcesses",lastActive,"lastTotalProcesses",lastTotal,"terminateJobCalled",terminateCalled,"terminateJobSucceeded",terminateSucceeded,"terminateAtMs",terminateAtMs,"terminateError",terminateError,
          "syntheticBlockedStopHandler",o.Mode=="stress","stopHandlerStarted",stopHandlerStarted,"stopHandlerAtMs",stopHandlerAtMs,"stopAttempted",stopAttempted,"stopAttemptAtMs",stopAttemptAtMs,"stopWritten",stopWritten,"stopError",stopError,"syntheticSlowAudit",o.Mode=="stress","syntheticAuditStarted",auditStarted,"auditHandlerAtMs",auditHandlerAtMs,"syntheticAuditCompleted",auditCompleted,"auditError",auditError,
          "stdinEof",stdinEof,"cancelReason",cancelReason,"error",error,"elapsedBeforeReportWriteMs",Elapsed,"realCostAdmitted",false,"arbitraryTreeCoverage",false,"timingGuarantee",false);
        try {
          byte[] bytes=new UTF8Encoding(false).GetBytes(Json(report)+"\n");
          using(FileStream stream=new FileStream(o.Out,FileMode.CreateNew,FileAccess.Write,FileShare.Read)) { stream.Write(bytes,0,bytes.Length); stream.Flush(true); }
          Emit("REPORT_CLOSED",Row("path",o.Out,"status",status,"elapsedAfterCloseMs",Elapsed));
        } finally { foreach(HandleWitness member in members) member.Dispose(); }
        return status.StartsWith("FAIL",StringComparison.Ordinal)?1:0;
      }
    }
  }
}
