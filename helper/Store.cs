using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Diagnostics;
using System.IO.Pipes;
using System.Security.Principal;
using System.Security.AccessControl;
using Microsoft.Win32.SafeHandles;
using System.Threading.Tasks;

static class Store {
 const string D="winsqlite3.dll";
 static IntPtr db,stmt;
 [DllImport(D,CharSet=CharSet.Unicode,ExactSpelling=true)]static extern int sqlite3_open16(string name,out IntPtr d);
 [DllImport(D)]static extern int sqlite3_close(IntPtr d);
 [DllImport(D)]static extern int sqlite3_busy_timeout(IntPtr d,int ms);
 [DllImport(D)]static extern IntPtr sqlite3_errmsg16(IntPtr d);
 [DllImport(D,CharSet=CharSet.Unicode,ExactSpelling=true)]static extern int sqlite3_prepare16_v2(IntPtr d,string sql,int n,out IntPtr st,IntPtr tail);
 [DllImport(D)]static extern int sqlite3_finalize(IntPtr st);
 [DllImport(D)]static extern int sqlite3_step(IntPtr st);
 [DllImport(D,CharSet=CharSet.Unicode,ExactSpelling=true)]static extern int sqlite3_bind_text16(IntPtr st,int n,string s,int len,IntPtr free);
 [DllImport(D)]static extern int sqlite3_bind_blob(IntPtr st,int n,byte[] s,int len,IntPtr free);
 [DllImport(D)]static extern IntPtr sqlite3_column_text16(IntPtr st,int n);
 [DllImport(D)]static extern IntPtr sqlite3_column_blob(IntPtr st,int n);
 [DllImport(D)]static extern int sqlite3_column_bytes(IntPtr st,int n);
 [DllImport("kernel32.dll",SetLastError=true)]static extern bool GetNamedPipeClientProcessId(SafePipeHandle h,out uint id);
 static void Check(int err){if(err!=0)throw new Exception(Marshal.PtrToStringUni(sqlite3_errmsg16(db)));}
 static void Query(string sql,Action row,params object[] args){
 Check(sqlite3_prepare16_v2(db,sql,-1,out stmt,IntPtr.Zero));
 try{for(int j=0;j<args.Length;j++){
 var blob=args[j] as byte[];
 if(blob!=null)Check(sqlite3_bind_blob(stmt,j+1,blob,blob.Length,new IntPtr(-1)));
 else Check(sqlite3_bind_text16(stmt,j+1,(string)args[j],-1,new IntPtr(-1)));
 }
 int code;while((code=sqlite3_step(stmt))==100)if(row!=null)row();if(code!=101)Check(code);
 }finally{sqlite3_finalize(stmt);}
 }
 static string Text(int i){return Marshal.PtrToStringUni(sqlite3_column_text16(stmt,i));}
 static byte[] Read(BinaryReader b,int cap){int n=b.ReadInt32();if(n<0||n>cap)throw new InvalidDataException();var bytes=b.ReadBytes(n);if(bytes.Length!=n)throw new EndOfStreamException();return bytes;}
 static void Elevate(string[] a){
 if(a.Length!=4||!System.Text.RegularExpressions.Regex.IsMatch(a[1],"^[A-Za-z]$")||!System.Text.RegularExpressions.Regex.IsMatch(a[2],"^[0-9]{1,20}$")||!System.Text.RegularExpressions.Regex.IsMatch(a[3],"^[0-9]{1,20}$"))throw new ArgumentException();
 string name="DiskVisualizer-"+Guid.NewGuid().ToString("N");
 var security=new PipeSecurity();
 var user=WindowsIdentity.GetCurrent().User;
 security.SetAccessRuleProtection(true,false);
 security.AddAccessRule(new PipeAccessRule(user,PipeAccessRights.FullControl,AccessControlType.Allow));
 using(var pipe=new NamedPipeServerStream(name,PipeDirection.In,1,PipeTransmissionMode.Byte,PipeOptions.Asynchronous,65536,65536,security)){
 var args=name+" "+a[1]+" "+a[2]+" "+a[3];
 var psi=new ProcessStartInfo(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"VolumeReader.exe"),args){UseShellExecute=true,Verb="runas",WindowStyle=ProcessWindowStyle.Hidden};
 using(var proc=Process.Start(psi)){
 var ready=pipe.WaitForConnectionAsync();
 if(!ready.Wait(12000))throw new IOException("UAC or pipe timeout");
 uint client;if(!GetNamedPipeClientProcessId(pipe.SafePipeHandle,out client)||client!=proc.Id)throw new IOException("Unexpected client");
 pipe.CopyTo(Console.OpenStandardOutput());proc.WaitForExit();if(proc.ExitCode!=0)throw new IOException("NTFS "+proc.ExitCode);
 }}
 }
 static string Value(Microsoft.Win32.RegistryKey k,params string[] names){
  foreach(string n in names){var v=k.GetValue(n) as string;if(!String.IsNullOrWhiteSpace(v))return v.Replace('\t',' ').Replace('\n',' ').Replace('\r',' ').Trim().Trim('"');}
  return "";
 }
 static void Games(){
  foreach(var hive in new[]{Microsoft.Win32.RegistryHive.LocalMachine,Microsoft.Win32.RegistryHive.CurrentUser})
  foreach(var view in new[]{Microsoft.Win32.RegistryView.Registry64,Microsoft.Win32.RegistryView.Registry32})
  using(var baseKey=Microsoft.Win32.RegistryKey.OpenBaseKey(hive,view)){
   foreach(string branch in new[]{@"Valve\Steam",@"Microsoft\Windows\CurrentVersion\Uninstall",@"Ubisoft\Launcher\Installs",@"GOG.com\Games",@"Electronic Arts\EA Games",@"EA Games",@"Blizzard Entertainment",@"Riot Games",@"Ubisoft\Launcher"}){
    try{
     using(var top=baseKey.OpenSubKey(@"SOFTWARE\"+branch)){
      if(top==null)continue;
      if(branch==@"Valve\Steam"||branch==@"Ubisoft\Launcher"){
       string loc=Value(top,"SteamPath","InstallPath","InstallDir");
       if(loc.Length>0)Console.WriteLine(branch+"\t\t\t\t"+loc);
       continue;
      }
      foreach(string name in top.GetSubKeyNames())try{
       using(var k=top.OpenSubKey(name)){
        if(k==null)continue;
        string loc=Value(k,"InstallLocation","InstallDir","Install Dir","InstallPath","GamePath","Path","Location");
        if(loc.Length==0)continue;
        Console.WriteLine(string.Join("\t",branch,name.Replace('\t',' ').Replace('\r',' ').Replace('\n',' '),Value(k,"DisplayName","gameName","ProductName","Title"),Value(k,"Publisher"),loc));
       }
      }catch(Exception){}
     }
    }catch(Exception){}
   }
  }
 }
 static int Main(string[] a){
 try{
 Console.OutputEncoding=new UTF8Encoding(false);
 if(a[0]=="games"){Games();return 0;}
 if(a[0]=="elevate"){Elevate(a);return 0;}
 Check(sqlite3_open16(a[1],out db));sqlite3_busy_timeout(db,10000);
 Query("CREATE TABLE IF NOT EXISTS snapshot (id TEXT PRIMARY KEY,volume_serial TEXT NOT NULL,root_path TEXT NOT NULL,scanned_at INTEGER NOT NULL,format_version INTEGER NOT NULL,usn_journal_id TEXT,next_usn TEXT,meta_json TEXT NOT NULL,tree_blob BLOB NOT NULL,summary TEXT NOT NULL)",null);
 Query("CREATE INDEX IF NOT EXISTS snapshot_volume ON snapshot(volume_serial,scanned_at)",null);
 if(a[0]=="list")Query("SELECT summary,format_version FROM snapshot ORDER BY scanned_at DESC",delegate{ Console.WriteLine(Text(1)=="4"?Text(0):"{\"version\":0}");});
 if(a[0]=="save"){
 var input=new BinaryReader(Console.OpenStandardInput());
 string meta=Encoding.UTF8.GetString(Read(input,100*1024*1024));
 string summary=Encoding.UTF8.GetString(Read(input,1024*1024));
 byte[] blob=Read(input,200*1024*1024);
 Query("BEGIN IMMEDIATE",null);
 Query("INSERT OR REPLACE INTO snapshot VALUES (?,?,?,?,4,?,?,?,?,?)",null,a[2],a[3],a[4],a[5],a[6],a[7],meta,blob,summary);
 Query("DELETE FROM snapshot WHERE volume_serial=? AND id NOT IN (SELECT id FROM snapshot WHERE volume_serial=? ORDER BY scanned_at DESC LIMIT 5)",null,a[3],a[3]);
 Query("COMMIT",null);
 }
 if(a[0]=="load")Query("SELECT meta_json,tree_blob FROM snapshot WHERE id=? AND volume_serial=? AND format_version=4",delegate{
 var w=new BinaryWriter(Console.OpenStandardOutput());var text=Encoding.UTF8.GetBytes(Text(0));w.Write(text.Length);w.Write(text);
 int len=sqlite3_column_bytes(stmt,1);if(len>200*1024*1024)throw new InvalidDataException();
 byte[] b=new byte[len];Marshal.Copy(sqlite3_column_blob(stmt,1),b,0,len);w.Write(b);w.Flush();
 },a[2],a[3]);
 if(a[0]=="clear"){Query("DELETE FROM snapshot",null);Query("VACUUM",null);}
 return 0;
 }catch(Exception e){Console.Error.WriteLine(e.Message);return 1;}finally{if(db!=IntPtr.Zero)sqlite3_close(db);}
 }
}
