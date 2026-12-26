param([ValidateSet('source','environment','dependencies','model','verify','infer','probe')]$Stage,[string]$Work)
$ErrorActionPreference='Stop'
. "$PSScriptRoot\paths.ps1"
# Assign the supervisor before launching Conda. The last handle closes on exit.
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class VoiceJob {
  [DllImport("kernel32.dll")] static extern IntPtr CreateJobObject(IntPtr a, string n);
  [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr h,int c,IntPtr p,int n);
  [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr h,IntPtr p);
  public static void Bind() {
    if (IntPtr.Size != 8) throw new PlatformNotSupportedException();
    var job = CreateJobObject(IntPtr.Zero,null);
    // JOBOBJECT_EXTENDED_LIMIT_INFORMATION (x64), KILL_ON_JOB_CLOSE
    var buf = Marshal.AllocHGlobal(144);
    try {
      Marshal.Copy(new byte[144],0,buf,144);
      Marshal.WriteInt32(buf,16,0x2000);
      if(job == IntPtr.Zero || !SetInformationJobObject(job,9,buf,144) ||
        !AssignProcessToJobObject(job,System.Diagnostics.Process.GetCurrentProcess().Handle))
        throw new Exception("Cannot bind Windows job");
    } finally { Marshal.FreeHGlobal(buf); }
  }
}
"@
[VoiceJob]::Bind()
if ($Stage -eq 'infer') {
  RunCV python -u "$PSScriptRoot\inference.py" $Work
} elseif ($Stage -eq 'probe') {
  RunCV python -u "$PSScriptRoot\probe.py" $Work
} else {
  & "$PSScriptRoot\install.ps1" $Stage
}
