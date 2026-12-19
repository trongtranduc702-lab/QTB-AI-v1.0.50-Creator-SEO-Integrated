using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Microsoft.Win32;

namespace QTBAIDesktop
{
    internal static class Program
    {
        [STAThread]
        private static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (DesktopContext ctx = new DesktopContext()) Application.Run(ctx);
        }
    }

    internal sealed class DesktopContext : ApplicationContext, IDisposable
    {
        private readonly string root;
        private readonly int port;
        private readonly string baseUrl;
        private readonly NotifyIcon tray;
        private readonly System.Windows.Forms.Timer pollTimer;
        private readonly Dictionary<string,string> jobStates = new Dictionary<string,string>();
        private readonly Dictionary<string,string> qualityStates = new Dictionary<string,string>();
        private Process serverProcess;
        private bool ownsServer;
        private bool initialPoll = true;
        private bool disposed;

        public DesktopContext()
        {
            root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar);
            port = ReadPort(Path.Combine(root, ".env"), 3000);
            baseUrl = "http://127.0.0.1:" + port.ToString();
            tray = new NotifyIcon();
            tray.Icon = SystemIcons.Application;
            tray.Text = "QTB.AI Desktop";
            tray.Visible = true;
            tray.ContextMenuStrip = BuildMenu();
            tray.DoubleClick += delegate { OpenApp("/video60.html?desktop=1"); };
            pollTimer = new System.Windows.Forms.Timer();
            pollTimer.Interval = 3500;
            pollTimer.Tick += delegate { PollJobs(); };
            EnsureServer();
            pollTimer.Start();
            OpenApp("/video60.html?desktop=1");
        }

        private ContextMenuStrip BuildMenu()
        {
            ContextMenuStrip menu = new ContextMenuStrip();
            ToolStripMenuItem open = new ToolStripMenuItem("Mở QTB.AI");
            open.Font = new Font(open.Font, FontStyle.Bold);
            open.Click += delegate { OpenApp("/?desktop=1"); };
            menu.Items.Add(open);
            ToolStripMenuItem creator = new ToolStripMenuItem("Creator");
            creator.Click += delegate { OpenApp("/video60.html?desktop=1"); };
            menu.Items.Add(creator);
            ToolStripMenuItem workspace = new ToolStripMenuItem("Workspace");
            workspace.Click += delegate { OpenApp("/workspace.html?desktop=1"); };
            menu.Items.Add(workspace);
            ToolStripMenuItem enterprise = new ToolStripMenuItem("Control Center");
            enterprise.Click += delegate { OpenApp("/enterprise.html?desktop=1"); };
            menu.Items.Add(enterprise);
            ToolStripMenuItem publish = new ToolStripMenuItem("Publish Center");
            publish.Click += delegate { OpenApp("/publish.html?desktop=1"); };
            menu.Items.Add(publish);
            ToolStripMenuItem release = new ToolStripMenuItem("Release Manager / LTS");
            release.Click += delegate { OpenApp("/release-manager.html?desktop=1"); };
            menu.Items.Add(release);
            ToolStripMenuItem applyUpdate = new ToolStripMenuItem("Apply staged update");
            applyUpdate.Click += delegate { ApplyStagedUpdate(); };
            menu.Items.Add(applyUpdate);
            menu.Items.Add(new ToolStripSeparator());
            ToolStripMenuItem restart = new ToolStripMenuItem("Khởi động lại dịch vụ QTB.AI");
            restart.Click += delegate { RestartServer(); };
            menu.Items.Add(restart);
            ToolStripMenuItem logs = new ToolStripMenuItem("Mở thư mục dữ liệu / log");
            logs.Click += delegate { OpenFolder(Path.Combine(root, "server", "data")); };
            menu.Items.Add(logs);
            ToolStripMenuItem autoStart = new ToolStripMenuItem("Chạy cùng Windows");
            autoStart.Checked = IsAutoStart();
            autoStart.CheckOnClick = true;
            autoStart.CheckedChanged += delegate { SetAutoStart(autoStart.Checked); };
            menu.Items.Add(autoStart);
            menu.Items.Add(new ToolStripSeparator());
            ToolStripMenuItem exit = new ToolStripMenuItem("Thoát QTB.AI Desktop");
            exit.Click += delegate { ExitDesktop(); };
            menu.Items.Add(exit);
            return menu;
        }

        private string DataRoot()
        {
            string value = Environment.GetEnvironmentVariable("DATA_DIR");
            if (String.IsNullOrEmpty(value)) value = Environment.GetEnvironmentVariable("QTB_DATA_DIR");
            if (String.IsNullOrEmpty(value))
            {
                string envFile = Path.Combine(root, ".env");
                try
                {
                    if (File.Exists(envFile)) foreach (string raw in File.ReadAllLines(envFile, Encoding.UTF8))
                    {
                        string line = raw.Trim(); if (line.StartsWith("#") || line.Length == 0) continue;
                        if (line.StartsWith("DATA_DIR=", StringComparison.OrdinalIgnoreCase) || line.StartsWith("QTB_DATA_DIR=", StringComparison.OrdinalIgnoreCase))
                        {
                            int i = line.IndexOf('='); value = line.Substring(i + 1).Trim().Trim('"', '\''); if (!String.IsNullOrEmpty(value)) break;
                        }
                    }
                }
                catch { }
            }
            if (String.IsNullOrEmpty(value)) return Path.Combine(root, "server", "data");
            return Path.IsPathRooted(value) ? value : Path.GetFullPath(Path.Combine(root, value));
        }

        private static int ReadPort(string envFile, int fallback)
        {
            try
            {
                if (!File.Exists(envFile)) return fallback;
                foreach (string raw in File.ReadAllLines(envFile, Encoding.UTF8))
                {
                    string line = raw.Trim();
                    if (line.StartsWith("PORT=", StringComparison.OrdinalIgnoreCase))
                    {
                        string value = line.Substring(5).Trim().Trim('"', '\'');
                        int p; if (Int32.TryParse(value, out p) && p > 0 && p < 65536) return p;
                    }
                }
            }
            catch { }
            return fallback;
        }

        private bool HealthReady()
        {
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(baseUrl + "/healthz");
                req.Timeout = 1200; req.ReadWriteTimeout = 1200; req.Method = "GET";
                using (HttpWebResponse response = (HttpWebResponse)req.GetResponse()) return (int)response.StatusCode >= 200 && (int)response.StatusCode < 300;
            }
            catch { return false; }
        }

        private void EnsureServer()
        {
            if (HealthReady()) { ownsServer = false; return; }
            string logDir = Path.Combine(root, "server", "data");
            Directory.CreateDirectory(logDir);
            string logPath = Path.Combine(logDir, "desktop-server.log");
            ProcessStartInfo psi = new ProcessStartInfo();
            psi.FileName = "node";
            psi.Arguments = "server/index.js";
            psi.WorkingDirectory = root;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.WindowStyle = ProcessWindowStyle.Hidden;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            serverProcess = new Process();
            serverProcess.StartInfo = psi;
            serverProcess.EnableRaisingEvents = true;
            serverProcess.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e) { if (e.Data != null) AppendLog(logPath, e.Data); };
            serverProcess.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e) { if (e.Data != null) AppendLog(logPath, "[ERR] " + e.Data); };
            try
            {
                if (!serverProcess.Start()) throw new InvalidOperationException("Không chạy được node server/index.js");
                ownsServer = true;
                serverProcess.BeginOutputReadLine(); serverProcess.BeginErrorReadLine();
                int waited = 0;
                while (waited < 12000 && !HealthReady()) { Thread.Sleep(250); waited += 250; }
                if (!HealthReady()) Show("QTB.AI chưa sẵn sàng", "Không kết nối được server local. Hãy chạy CAI-DAT-WINDOWS.bat rồi thử lại.", ToolTipIcon.Warning);
            }
            catch (Exception ex)
            {
                Show("Không khởi động được QTB.AI", ex.Message, ToolTipIcon.Error);
            }
        }

        private static void AppendLog(string file, string line)
        {
            try { File.AppendAllText(file, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " " + line + Environment.NewLine, Encoding.UTF8); } catch { }
        }

        private string EdgePath()
        {
            string[] candidates = new string[] {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Microsoft", "Edge", "Application", "msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Microsoft", "Edge", "Application", "msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Microsoft", "Edge", "Application", "msedge.exe")
            };
            foreach (string p in candidates) if (!String.IsNullOrEmpty(p) && File.Exists(p)) return p;
            return "msedge.exe";
        }

        private void OpenApp(string route)
        {
            EnsureServer();
            if (!HealthReady()) return;
            try
            {
                string url = baseUrl + route;
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = EdgePath();
                psi.Arguments = "--app=\"" + url + "\" --start-maximized --no-first-run --disable-features=msEdgeSidebarV2";
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                Process.Start(psi);
            }
            catch
            {
                try { Process.Start(new ProcessStartInfo(baseUrl + route) { UseShellExecute = true }); }
                catch (Exception ex) { Show("Không mở được QTB.AI", ex.Message, ToolTipIcon.Error); }
            }
        }

        private string GetJson(string url)
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.Timeout = 2200; req.ReadWriteTimeout = 2200; req.Method = "GET";
            using (HttpWebResponse response = (HttpWebResponse)req.GetResponse())
            using (StreamReader sr = new StreamReader(response.GetResponseStream())) return sr.ReadToEnd();
        }

        private static Dictionary<string,object> Dict(object value) { return value as Dictionary<string,object>; }
        private void PollJobs()
        {
            if (!HealthReady()) return;
            try
            {
                JavaScriptSerializer js = new JavaScriptSerializer();
                Dictionary<string,object> rootJson = Dict(js.DeserializeObject(GetJson(baseUrl + "/api/video60/render-jobs?limit=25")));
                if (rootJson == null || !rootJson.ContainsKey("jobs")) return;
                object[] rows = rootJson["jobs"] as object[];
                if (rows == null) return;
                foreach (object item in rows)
                {
                    Dictionary<string,object> job = Dict(item); if (job == null) continue;
                    string id = job.ContainsKey("id") ? Convert.ToString(job["id"]) : "";
                    string status = job.ContainsKey("status") ? Convert.ToString(job["status"]) : "";
                    string label = job.ContainsKey("label") ? Convert.ToString(job["label"]) : "Video Creator";
                    if (String.IsNullOrEmpty(id)) continue;
                    string old; jobStates.TryGetValue(id, out old); jobStates[id] = status;
                    if (!initialPoll && old != status && status == "completed") Show("Render hoàn tất", label + " đã xuất MP4.", ToolTipIcon.Info);
                    if (!initialPoll && old != status && status == "failed") Show("Render gặp lỗi", label + " cần Retry hoặc xem log.", ToolTipIcon.Error);
                    if (job.ContainsKey("qualityGate"))
                    {
                        Dictionary<string,object> q = Dict(job["qualityGate"]); if (q == null) continue;
                        string qs = q.ContainsKey("status") ? Convert.ToString(q["status"]) : "";
                        string verdict = q.ContainsKey("verdict") ? Convert.ToString(q["verdict"]) : "";
                        string sig = qs + ":" + verdict;
                        string qold; qualityStates.TryGetValue(id, out qold); qualityStates[id] = sig;
                        if (!initialPoll && qold != sig && qs == "completed")
                        {
                            string score = q.ContainsKey("score") ? Convert.ToString(q["score"]) : "?";
                            ToolTipIcon icon = verdict == "PASS" ? ToolTipIcon.Info : verdict == "FAIL" ? ToolTipIcon.Error : ToolTipIcon.Warning;
                            Show("Quality Gate " + verdict, label + " · " + score + "/100", icon);
                        }
                    }
                }
                initialPoll = false;
            }
            catch { }
        }

        private void Show(string title, string message, ToolTipIcon icon)
        {
            tray.BalloonTipTitle = title; tray.BalloonTipText = message; tray.BalloonTipIcon = icon; tray.ShowBalloonTip(5000);
        }


        private void ApplyStagedUpdate()
        {
            string script = Path.Combine(root, "desktop", "windows", "APPLY-UPDATE.ps1");
            string pending = Path.Combine(DataRoot(), "release-manager", "pending.json");
            if (!File.Exists(script)) { Show("QTB.AI Update", "Thiếu APPLY-UPDATE.ps1.", ToolTipIcon.Error); return; }
            if (!File.Exists(pending)) { Show("QTB.AI Update", "Chưa có staged update. Mở Release Manager để Check + Download trước.", ToolTipIcon.Warning); return; }
            DialogResult yes = MessageBox.Show("QTB.AI sẽ đóng Desktop, backup code/database rồi áp dụng bản update đã verify SHA-256. Tiếp tục?", "Apply staged update", MessageBoxButtons.YesNo, MessageBoxIcon.Question);
            if (yes != DialogResult.Yes) return;
            try
            {
                StopOwnedServer();
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = "powershell.exe";
                psi.Arguments = "-NoProfile -ExecutionPolicy Bypass -File \"" + script + "\" -Root \"" + root + "\"";
                psi.WorkingDirectory = root; psi.UseShellExecute = true;
                Process.Start(psi);
                tray.Visible = false; ExitThread();
            }
            catch (Exception ex) { Show("Không chạy được updater", ex.Message, ToolTipIcon.Error); }
        }

        private void RestartServer()
        {
            StopOwnedServer(); Thread.Sleep(350); EnsureServer();
            if (HealthReady()) Show("QTB.AI", "Dịch vụ local đã khởi động lại.", ToolTipIcon.Info);
        }

        private void StopOwnedServer()
        {
            if (!ownsServer || serverProcess == null) return;
            try
            {
                if (!serverProcess.HasExited)
                {
                    ProcessStartInfo psi = new ProcessStartInfo("taskkill", "/PID " + serverProcess.Id.ToString() + " /T /F");
                    psi.UseShellExecute = false; psi.CreateNoWindow = true; psi.WindowStyle = ProcessWindowStyle.Hidden;
                    using (Process p = Process.Start(psi)) { if (p != null) p.WaitForExit(5000); }
                }
            }
            catch { }
            try { serverProcess.Dispose(); } catch { }
            serverProcess = null; ownsServer = false;
        }

        private void OpenFolder(string folder)
        {
            try { Directory.CreateDirectory(folder); Process.Start(new ProcessStartInfo("explorer.exe", "\"" + folder + "\"") { UseShellExecute = true }); } catch { }
        }

        private bool IsAutoStart()
        {
            try { using (RegistryKey key = Registry.CurrentUser.OpenSubKey("Software\\Microsoft\\Windows\\CurrentVersion\\Run")) return key != null && key.GetValue("QTB.AI") != null; } catch { return false; }
        }
        private void SetAutoStart(bool enabled)
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.CreateSubKey("Software\\Microsoft\\Windows\\CurrentVersion\\Run"))
                {
                    if (enabled) key.SetValue("QTB.AI", "\"" + Application.ExecutablePath + "\""); else key.DeleteValue("QTB.AI", false);
                }
            }
            catch (Exception ex) { Show("Không đổi được Startup", ex.Message, ToolTipIcon.Warning); }
        }

        private void ExitDesktop()
        {
            pollTimer.Stop(); StopOwnedServer(); tray.Visible = false; ExitThread();
        }
        protected override void ExitThreadCore() { Dispose(); base.ExitThreadCore(); }
        public new void Dispose()
        {
            if (disposed) return; disposed = true;
            try { pollTimer.Stop(); pollTimer.Dispose(); } catch { }
            try { tray.Visible = false; tray.Dispose(); } catch { }
            StopOwnedServer();
        }
    }
}
