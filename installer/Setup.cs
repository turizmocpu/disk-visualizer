using System;
using System.IO;
using System.IO.Compression;
using System.Drawing;
using System.Windows.Forms;
using System.Threading.Tasks;
using System.Reflection;
using System.Diagnostics;
using Microsoft.Win32;
[assembly: AssemblyTitle("Disk Visualizer 3.5.0")]
[assembly: AssemblyProduct("Disk Visualizer")]
[assembly: AssemblyVersion("3.5.0.0")]

static partial class Setup {
    const string Title = "Disk Visualizer 3.5.0";
    const string Key = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\DiskVisualizer-3.5.0";
    const string Exe = "Disk Visualizer.exe";
    static readonly string Dest = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", Title);
    static readonly string Link = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), Title + ".lnk");
    static readonly string Uninstall = Path.Combine(Dest, "Uninstall.exe");
    static Stream Resource(string name) { return Assembly.GetExecutingAssembly().GetManifestResourceStream(name); }
    static void CheckFolder(string dir) {
        if (Directory.Exists(dir) && (File.GetAttributes(dir) & FileAttributes.ReparsePoint) != 0)
            throw new IOException(T("Redirected directory is not supported. ") + dir);
    }
    static void RemoveFiles(string dir) {
        CheckFolder(dir);
        using (var reader = new StreamReader(Resource("files"))) {
            string rel;
            while ((rel = reader.ReadLine()) != null) {
                string file = Path.Combine(dir, rel);
                CheckFolder(Path.GetDirectoryName(file));
                File.Delete(file);
            }
        }
        foreach (var name in new[]{"resources","locales"}) {
            string sub = Path.Combine(dir,name);
            if (Directory.Exists(sub) && Directory.GetFileSystemEntries(sub).Length==0) Directory.Delete(sub);
        }
        if (Directory.Exists(dir) && Directory.GetFileSystemEntries(dir).Length==0) Directory.Delete(dir);
    }
#if REMOVE
    [STAThread] static void Main() {
        if (MessageBox.Show(T("Remove ") + Title + T(" for this user? Close the app first."),Title,MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes) return;
        try {
            RemoveFiles(Dest);
            File.Delete(Link);
            Registry.CurrentUser.DeleteSubKey(Key,false);
            MessageBox.Show(T("The app was removed. Settings were kept. You can delete Uninstall.exe after closing this window."),Title);
        } catch(Exception ex) { MessageBox.Show(ex.Message,Title); }
    }
#else
    static void Extract(string dir) {
        using (var zip = new ZipArchive(Resource("app"),ZipArchiveMode.Read)) {
            zip.ExtractToDirectory(dir);
        }
        foreach (var f in new[]{@"resources\app.asar",@"resources\disk.node",@"resources\Store.exe",@"resources\VolumeReader.exe",@"resources\icon.png"}) if(!File.Exists(Path.Combine(dir,f))) throw new InvalidDataException(T("Missing file in package · ")+f);
        if (!File.Exists(Path.Combine(dir,Exe)) || !File.Exists(Path.Combine(dir,@"resources\app.asar")) || !File.Exists(Path.Combine(dir,"Uninstall.exe")))
            throw new InvalidDataException(T("Installation package is incomplete."));
    }
    static void Install() {
        CheckFolder(Dest);
        bool leftover = Directory.Exists(Dest) && Directory.GetFileSystemEntries(Dest).Length == 1 && File.Exists(Uninstall);
        if ((Directory.Exists(Dest) && !leftover && Directory.GetFileSystemEntries(Dest).Length > 0) || File.Exists(Link) || Registry.CurrentUser.OpenSubKey(Key)!=null)
            throw new IOException(T("This version already exists. Uninstall 3.5.0 in Windows Settings and check the folder ") + Dest);
        string stage=Dest+"-"+Guid.NewGuid().ToString("N");
        Directory.CreateDirectory(stage);
        bool moved=false, linked=false, registered=false;
        try {
            Extract(stage);
            if (leftover) {
                if (!System.Linq.Enumerable.SequenceEqual(File.ReadAllBytes(Uninstall),File.ReadAllBytes(Path.Combine(stage,"Uninstall.exe"))))
                    throw new IOException(T("Check the remaining file ") + Uninstall);
                File.Delete(Uninstall);
            }
            if (Directory.Exists(Dest)) Directory.Delete(Dest);
            Directory.Move(stage,Dest);
            moved=true;
            dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
            dynamic shortcut=shell.CreateShortcut(Link);
            shortcut.TargetPath=Path.Combine(Dest,Exe);
            shortcut.WorkingDirectory=Dest;
            shortcut.Save();
            linked=true;
            using(var k=Registry.CurrentUser.CreateSubKey(Key)) {
                registered=true;
                k.SetValue("DisplayName", Title);
                k.SetValue("DisplayVersion", "3.5.0");
                k.SetValue("InstallLocation", Dest);
                k.SetValue("DisplayIcon", Path.Combine(Dest,Exe));
                k.SetValue("UninstallString", "\""+Uninstall+"\"");
                k.SetValue("NoModify",1);
                k.SetValue("NoRepair",1);
            }
        } catch {
            if(registered) Registry.CurrentUser.DeleteSubKey(Key,false);
            if(linked) File.Delete(Link);
            string target=moved?Dest:stage;
            File.Delete(Path.Combine(target,"Uninstall.exe"));
            RemoveFiles(target);
            throw;
        }
    }
    [STAThread] static int Main(string[] args) {
        if(args.Length==2 && args[0]=="--verify") {
            if(Directory.Exists(args[1]))return 2;
            Directory.CreateDirectory(args[1]);
            Extract(args[1]);
            return 0;
        }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        var form = new Form { Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath),Text=T("Install ")+Title, ClientSize=new Size(586,284), StartPosition=FormStartPosition.CenterScreen,
            FormBorderStyle=FormBorderStyle.FixedDialog,MaximizeBox=false,BackColor=Color.White,Font=new Font("Segoe UI",10) };
        var logo=new PictureBox {Left=26,Top=20,Width=48,Height=48,Image=Icon.ExtractAssociatedIcon(Application.ExecutablePath).ToBitmap(),SizeMode=PictureBoxSizeMode.Zoom};
        var label=new Label {Text=Title,Left=87,Top=26,AutoSize=true,Font=new Font("Segoe UI",17,FontStyle.Bold)};
        var info=new Label {Left=28,Top=84,Width=531,Height=114,Text=T("A shortcut will be added to Start. Earlier versions stay in their own folders. Internet access is not required.\r\n\r\n")+Dest};
        var progress=new ProgressBar {Left=28,Top=198,Width=529,Height=5,Style=ProgressBarStyle.Marquee,Visible=false};
        var button=new Button {Text=T("Install"),Left=384,Top=221,Width=173,Height=38,FlatStyle=FlatStyle.Flat,BackColor=Color.FromArgb(8,105,207),ForeColor=Color.White};
        var cancel=new Button {Text=T("Cancel"),Left=263,Top=221,Width=109,Height=38,DialogResult=DialogResult.Cancel};
        form.Controls.AddRange(new Control[]{logo,label,info,progress,button,cancel});
        form.CancelButton=cancel;
        bool done=false;
        form.FormClosing+=(s,e)=>{if(!button.Enabled)e.Cancel=true;};
        button.Click+=async (s,e)=>{
            if(done) { Process.Start(Path.Combine(Dest,Exe)); form.Close(); return; }
            cancel.Enabled=button.Enabled=false;
            progress.Visible=true;
            button.Text=T("Installing…");
            try {
                await Task.Run((Action)Install);
                done=true;
                info.Text=T("Ready. Find the app in the Start menu.\r\n\r\n")+Dest;
                button.Text=T("Launch");
                cancel.Text=T("Close");
            } catch(Exception ex) {
                MessageBox.Show(ex.Message,Title,MessageBoxButtons.OK,MessageBoxIcon.Error);
                button.Text=T("Install");
            }
            progress.Visible=false;
            button.Enabled=cancel.Enabled=true;
        };
        Application.Run(form);
        return 0;
    }
#endif
}

