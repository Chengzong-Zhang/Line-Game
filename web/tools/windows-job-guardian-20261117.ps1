param([Parameter(Mandatory=$true)][int]$HostPid,[Parameter(Mandatory=$true)][string]$Nonce)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.IO;
using System.Text;
using System.Runtime.InteropServices;
using System.Threading;
using System.Diagnostics;
public static class LifelineGuardian {
 [StructLayout(LayoutKind.Sequential)] struct BASIC { public long PerProcessUserTimeLimit, PerJobUserTimeLimit; public uint LimitFlags; public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize; public uint ActiveProcessLimit; public UIntPtr Affinity; public uint PriorityClass, SchedulingClass; }
 [StructLayout(LayoutKind.Sequential)] struct IO { public ulong ReadOperationCount,WriteOperationCount,OtherOperationCount,ReadTransferCount,WriteTransferCount,OtherTransferCount; }
 [StructLayout(LayoutKind.Sequential)] struct EXT { public BASIC BasicLimitInformation; public IO IoInfo; public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed; }
 [StructLayout(LayoutKind.Sequential)] struct ACCOUNT { public long TotalUserTime,TotalKernelTime,ThisPeriodTotalUserTime,ThisPeriodTotalKernelTime; public uint TotalPageFaultCount,TotalProcesses,ActiveProcesses,TotalTerminatedProcesses; }
 [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] struct STARTUP { public int cb; public string lpReserved,lpDesktop,lpTitle; public uint dwX,dwY,dwXSize,dwYSize,dwXCountChars,dwYCountChars,dwFillAttribute,dwFlags; public ushort wShowWindow,cbReserved2; public IntPtr lpReserved2,hStdInput,hStdOutput,hStdError; }
 [StructLayout(LayoutKind.Sequential)] struct STARTUPEX { public STARTUP StartupInfo; public IntPtr lpAttributeList; }
 [StructLayout(LayoutKind.Sequential)] struct PI { public IntPtr process,thread; public uint pid,tid; }
 [StructLayout(LayoutKind.Sequential)] struct SA { public int nLength; public IntPtr lpSecurityDescriptor; public bool bInheritHandle; }
 [StructLayout(LayoutKind.Sequential)] struct FILETIME { public uint low,high; }
 [StructLayout(LayoutKind.Sequential)] struct PBI { public IntPtr Reserved1,PebBaseAddress,Reserved2a,Reserved2b,UniqueProcessId,InheritedFromUniqueProcessId; }
 [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr p,int c,out PBI b,int n,out int ret);
 [DllImport("kernel32.dll",SetLastError=true,CharSet=CharSet.Unicode)] static extern IntPtr CreateMutex(IntPtr a,bool b,string n);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool ReleaseMutex(IntPtr h);
 [DllImport("kernel32.dll",SetLastError=true)] static extern uint WaitForSingleObject(IntPtr h,uint ms);
 [DllImport("kernel32.dll",SetLastError=true)] static extern uint WaitForMultipleObjects(uint n,IntPtr[] h,bool all,uint ms);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool CloseHandle(IntPtr h);
 [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr OpenProcess(uint access,bool inherit,uint pid);
 [DllImport("kernel32.dll",SetLastError=true,CharSet=CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr p,uint flags,StringBuilder s,ref int n);
 [DllImport("kernel32.dll",SetLastError=true,CharSet=CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr a,string n);
 [DllImport("kernel32.dll",SetLastError=true,CharSet=CharSet.Unicode)] static extern IntPtr OpenJobObject(uint a,bool inherit,string n);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool SetInformationJobObject(IntPtr h,int cls,ref EXT v,uint n);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool QueryInformationJobObject(IntPtr h,int cls,out ACCOUNT v,uint n,IntPtr r);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool TerminateJobObject(IntPtr h,uint code);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool InitializeProcThreadAttributeList(IntPtr l,int n,int flags,ref IntPtr size);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool UpdateProcThreadAttribute(IntPtr l,uint flags,IntPtr attr,IntPtr value,IntPtr size,IntPtr prev,IntPtr ret);
 [DllImport("kernel32.dll")] static extern void DeleteProcThreadAttributeList(IntPtr l);
 [DllImport("kernel32.dll",SetLastError=true,CharSet=CharSet.Unicode)] static extern bool CreateProcess(string app,StringBuilder cmd,IntPtr pa,IntPtr ta,bool inherit,uint flags,IntPtr env,string cwd,ref STARTUPEX si,out PI pi);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool GetProcessTimes(IntPtr h,out FILETIME created,out FILETIME exited,out FILETIME kernel,out FILETIME user);
 [DllImport("kernel32.dll",SetLastError=true)] static extern uint ResumeThread(IntPtr h);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool GetExitCodeProcess(IntPtr h,out uint code);
 [DllImport("kernel32.dll",SetLastError=true,CharSet=CharSet.Unicode)] static extern IntPtr CreateFile(string name,uint access,uint share,ref SA sa,uint creation,uint flags,IntPtr template);
 static void Check(bool ok,string what) { if(!ok) throw new Exception(what+" Win32="+Marshal.GetLastWin32Error()); }
 static string Quote(string s) { var b=new StringBuilder("\""); int slash=0; foreach(char c in s) { if(c=='\\') { slash++; continue; } if(c=='\"') { b.Append('\\',slash*2+1); b.Append(c); } else { b.Append('\\',slash); b.Append(c); } slash=0; } b.Append('\\',slash*2); return b.Append('"').ToString(); }
 static void Drain(IntPtr h) { Check(TerminateJobObject(h, 1),"TerminateJobObject"); for(int i=0;i<200;i++){ ACCOUNT a; Check(QueryInformationJobObject(h,1,out a,(uint)Marshal.SizeOf(typeof(ACCOUNT)),IntPtr.Zero),"QueryJob"); if(a.ActiveProcesses==0)return; Thread.Sleep(50); } throw new Exception("Job did not drain"); }
 public static int Run(int hostPid,string expectedImage,string expectedCreationFiletime,string name,string cwd,string[] args,string stdout,string stderr,string nonce,string suppliedNonce) {
  IntPtr host=IntPtr.Zero, mutex=IntPtr.Zero, job=IntPtr.Zero, old=IntPtr.Zero, list=IntPtr.Zero, value=IntPtr.Zero, o=IntPtr.Zero,e=IntPtr.Zero, input=IntPtr.Zero; PI pi=new PI(); bool owned=false, init=false; int exit=78;
  var cancel=new ManualResetEvent(false); var reader=new Thread(()=>{ try { Console.In.ReadLine(); } catch {} cancel.Set(); }); reader.IsBackground=true; reader.Start();
  try {
   if(nonce!=suppliedNonce || nonce.Length<32) throw new Exception("Invalid guardian nonce");
   PBI info; int ret; Check(NtQueryInformationProcess(Process.GetCurrentProcess().Handle,0,out info,Marshal.SizeOf(typeof(PBI)),out ret)==0,"guardian parent identity");
   if(info.InheritedFromUniqueProcessId.ToInt64()!=hostPid) throw new Exception("Guardian parent changed");
   host=OpenProcess(0x00100000|0x1000,false,(uint)hostPid); Check(host!=IntPtr.Zero,"OpenProcess host");
   ulong expectedCreated; if(!UInt64.TryParse(expectedCreationFiletime,out expectedCreated)) throw new Exception("Invalid host creation identity");
   FILETIME created,exited,kernel,user; Check(GetProcessTimes(host,out created,out exited,out kernel,out user),"GetProcessTimes host");
   ulong actualCreated=((ulong)created.high<<32)|created.low;
   if(actualCreated!=expectedCreated) throw new Exception("Host creation identity mismatch");
   var image=new StringBuilder(32768); int len=image.Capacity; Check(QueryFullProcessImageName(host,0,image,ref len),"host image");
   if(!String.Equals(Path.GetFullPath(image.ToString()),Path.GetFullPath(expectedImage),StringComparison.OrdinalIgnoreCase)) throw new Exception("Host image mismatch");
   Check(WaitForSingleObject(host,0)==258,"Host already exited");
   mutex=CreateMutex(IntPtr.Zero,false,"Local\\LIFELINE-M-"+name); Check(mutex!=IntPtr.Zero,"CreateMutex"); uint mw=WaitForSingleObject(mutex,15000); Check(mw==0||mw==0x80,"Wait mutex"); owned=true;
   old=OpenJobObject(0x001F003F,false,"Local\\LIFELINE-J-"+name); if(old!=IntPtr.Zero){ Drain(old); CloseHandle(old); old=IntPtr.Zero; } else { int err=Marshal.GetLastWin32Error(); if(err!=2) throw new Exception("OpenJobObject Win32="+err); }
   Check(!cancel.WaitOne(0) && WaitForSingleObject(host,0)==258,"Cancelled or host exited before job");
   job=CreateJobObject(IntPtr.Zero,"Local\\LIFELINE-J-"+name); Check(job!=IntPtr.Zero,"CreateJobObject"); if(Marshal.GetLastWin32Error()==183) throw new Exception("Unexpected existing job");
   EXT ext=new EXT(); ext.BasicLimitInformation.LimitFlags=0x2000; Check(SetInformationJobObject(job,9,ref ext,(uint)Marshal.SizeOf(typeof(EXT))),"Set kill-on-close");
   var sa=new SA { nLength=Marshal.SizeOf(typeof(SA)),bInheritHandle=true };
   o=CreateFile(stdout,0x40000000,3,ref sa,4,0x80,IntPtr.Zero); Check(o!=new IntPtr(-1),"open stdout");
   e=CreateFile(stderr,0x40000000,3,ref sa,4,0x80,IntPtr.Zero); Check(e!=new IntPtr(-1),"open stderr");
   input=CreateFile("NUL",0x80000000,3,ref sa,3,0x80,IntPtr.Zero); Check(input!=new IntPtr(-1),"open stdin");
   IntPtr size=IntPtr.Zero; InitializeProcThreadAttributeList(IntPtr.Zero,1,0,ref size); list=Marshal.AllocHGlobal(size); Check(InitializeProcThreadAttributeList(list,1,0,ref size),"Initialize attributes"); init=true;
   value=Marshal.AllocHGlobal(IntPtr.Size); Marshal.WriteIntPtr(value,job); Check(UpdateProcThreadAttribute(list,0,new IntPtr(0x0002000D),value,new IntPtr(IntPtr.Size),IntPtr.Zero,IntPtr.Zero),"Set atomic job assignment");
   STARTUPEX si=new STARTUPEX(); si.StartupInfo.cb=Marshal.SizeOf(typeof(STARTUPEX)); si.StartupInfo.dwFlags=0x100; si.StartupInfo.hStdInput=input; si.StartupInfo.hStdOutput=o; si.StartupInfo.hStdError=e; si.lpAttributeList=list;
   var command=new StringBuilder(); foreach(string arg in args){if(command.Length>0)command.Append(' ');command.Append(Quote(arg));}
   Environment.SetEnvironmentVariable("LIFELINE_SUPERVISOR_ATTEMPT",Environment.GetEnvironmentVariable("LIFELINE_GUARDIAN_ATTEMPT"));
   Check(!cancel.WaitOne(0) && WaitForSingleObject(host,0)==258,"Cancelled or host exited before worker creation");
   Check(CreateProcess(null,command,IntPtr.Zero,IntPtr.Zero,true,0x00080000|0x4|0x08000000,IntPtr.Zero,cwd,ref si,out pi),"CreateProcess in job");
   Check(!cancel.WaitOne(0) && WaitForSingleObject(host,0)==258,"Cancelled or host exited before resume"); Check(ResumeThread(pi.thread)!=0xffffffff,"ResumeThread");
   Console.Out.WriteLine("STARTED "+pi.pid); Console.Out.Flush();
   while(true){ uint w=WaitForMultipleObjects(2,new IntPtr[]{pi.process,host},false,100); if(w==0){ uint code; Check(GetExitCodeProcess(pi.process,out code),"GetExitCodeProcess"); exit=unchecked((int)code); break; } if(w==1||cancel.WaitOne(0)){ exit=75; break; } if(w!=258) throw new Exception("Wait failed"); }
   Drain(job); Console.Out.WriteLine("FINISHED "+exit); Console.Out.Flush();
  } catch(Exception x){ Console.Error.WriteLine(x.Message); try { if(job!=IntPtr.Zero) Drain(job); } catch(Exception y){ Console.Error.WriteLine(y.Message); } exit=78; }
  finally { if(pi.thread!=IntPtr.Zero)CloseHandle(pi.thread); if(pi.process!=IntPtr.Zero)CloseHandle(pi.process); if(init)DeleteProcThreadAttributeList(list); if(list!=IntPtr.Zero)Marshal.FreeHGlobal(list); if(value!=IntPtr.Zero)Marshal.FreeHGlobal(value); foreach(IntPtr h in new IntPtr[]{o,e,input,old,job,host}) if(h!=IntPtr.Zero&&h!=new IntPtr(-1))CloseHandle(h); if(owned)ReleaseMutex(mutex); if(mutex!=IntPtr.Zero)CloseHandle(mutex); }
  return exit;
 }
}
"@
try {
 $payload = [Console]::In.ReadLine() | ConvertFrom-Json
 if ($payload.nonce -ne $Nonce) { throw 'Nonce mismatch' }
 $code = [LifelineGuardian]::Run($HostPid, $payload.host_image, $payload.host_creation_filetime, $payload.name, $payload.cwd, [string[]]$payload.command, $payload.stdout, $payload.stderr, $Nonce, $payload.nonce)
 exit $code
} catch { [Console]::Error.WriteLine($_.Exception.Message); exit 78 }
