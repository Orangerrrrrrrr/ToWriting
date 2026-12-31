using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

namespace ToWritingLauncher
{
    static class Program
    {
        private const int DefaultPort = 3821;
        private const string WindowTitlePrefix = "ToWriting · ";
        private const int SW_RESTORE = 9;
        private const int SW_SHOW = 5;

        private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern bool EnumWindows(EnumWindowsProc enumProc, IntPtr lParam);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

        [DllImport("user32.dll")]
        private static extern int GetWindowTextLength(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool IsIconic(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        private static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool BringWindowToTop(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        [DllImport("user32.dll")]
        private static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll")]
        private static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);

        [DllImport("kernel32.dll")]
        private static extern uint GetCurrentThreadId();

        [STAThread]
        static void Main()
        {
            // Single-instance check: if an app window is already open, restore & focus it instead of opening a duplicate.
            if (TryFocusExistingWindow())
            {
                return;
            }

            string root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\', '/');
            string runtimeJson = Path.Combine(root, "data", ".runtime.json");
            string serverEntry = Path.Combine(root, "packages", "server", "dist", "index.js");
            string bundledNode = Path.Combine(root, "runtime", "node.exe");
            string profileDir = Path.Combine(root, ".cache", "towriting-app-profile");

            bool createdNew;
            using (var launchMutex = new Mutex(true, "Local\\ToWritingLauncherMutex", out createdNew))
            {
                if (!createdNew)
                {
                    // Another instance is currently starting up; wait briefly for its window and focus it.
                    for (int i = 0; i < 20; i++)
                    {
                        Thread.Sleep(250);
                        if (TryFocusExistingWindow()) return;
                    }
                    return;
                }

                // Double-check after acquiring mutex
                if (TryFocusExistingWindow())
                {
                    return;
                }

                int activePort = GetHealthyPort(runtimeJson);
                Process serverProc = null;

                if (activePort <= 0)
                {
                    if (!File.Exists(serverEntry))
                    {
                        MessageBox.Show(
                            "未找到 ToWriting 服务端文件：\n" + serverEntry + "\n\n请重新解压并运行「安装 ToWriting.bat」。",
                            "ToWriting 启动失败",
                            MessageBoxButtons.OK,
                            MessageBoxIcon.Error
                        );
                        return;
                    }

                    string nodeExe = File.Exists(bundledNode) ? bundledNode : "node";
                    try
                    {
                        var psi = new ProcessStartInfo
                        {
                            FileName = nodeExe,
                            Arguments = "\"" + serverEntry + "\"",
                            WorkingDirectory = root,
                            UseShellExecute = false,
                            CreateNoWindow = true,
                            WindowStyle = ProcessWindowStyle.Hidden
                        };
                        serverProc = Process.Start(psi);
                    }
                    catch (Exception ex)
                    {
                        MessageBox.Show(
                            "无法启动本地服务进程：\n" + ex.Message,
                            "ToWriting 启动失败",
                            MessageBoxButtons.OK,
                            MessageBoxIcon.Error
                        );
                        return;
                    }

                    for (int i = 0; i < 60; i++)
                    {
                        Thread.Sleep(250);
                        activePort = GetHealthyPort(runtimeJson);
                        if (activePort > 0) break;
                        if (serverProc != null && serverProc.HasExited) break;
                    }

                    if (activePort <= 0)
                    {
                        activePort = GetHealthyPortByPort(DefaultPort);
                    }
                    if (activePort <= 0)
                    {
                        TryKill(serverProc);
                        MessageBox.Show(
                            "ToWriting 本地服务在 15 秒内未能就绪，请检查端口或杀毒软件拦截后重试。",
                            "ToWriting 启动超时",
                            MessageBoxButtons.OK,
                            MessageBoxIcon.Warning
                        );
                        return;
                    }
                }

                string appUrl = "http://127.0.0.1:" + activePort + "/";
                string browserExe = FindChromiumBrowser();

                if (!string.IsNullOrEmpty(browserExe))
                {
                    try { Directory.CreateDirectory(profileDir); } catch { }
                    string args =
                        "--app=" + appUrl +
                        " --window-size=1400,900" +
                        " --user-data-dir=\"" + profileDir + "\"" +
                        " --no-first-run" +
                        " --no-default-browser-check";

                    try
                    {
                        var bpsi = new ProcessStartInfo
                        {
                            FileName = browserExe,
                            Arguments = args,
                            WorkingDirectory = root,
                            UseShellExecute = false
                        };
                        var appProc = Process.Start(bpsi);

                        // Wait briefly so the initial window appears before releasing the launch mutex
                        for (int i = 0; i < 16; i++)
                        {
                            Thread.Sleep(200);
                            if (FindExistingAppWindow() != IntPtr.Zero) break;
                        }

                        // Release startup mutex so a subsequent double-click focuses our window instead of blocking
                        try { launchMutex.ReleaseMutex(); } catch { }

                        // Clean up the server process we spawned once the standalone window exits
                        if (serverProc != null && appProc != null)
                        {
                            appProc.WaitForExit();
                            // If browser handed off to an already-open profile window quickly, keep server running
                            if (appProc.ExitCode == 0 && (DateTime.Now - appProc.StartTime).TotalSeconds < 2.5)
                            {
                                return;
                            }
                            TryKill(serverProc);
                            TryDelete(runtimeJson);
                        }
                        return;
                    }
                    catch { }
                }

                // Fallback: open in default system browser
                try
                {
                    Process.Start(new ProcessStartInfo { FileName = appUrl, UseShellExecute = true });
                }
                catch { }
            }
        }

        private static IntPtr FindExistingAppWindow()
        {
            IntPtr found = IntPtr.Zero;
            EnumWindows((hWnd, lParam) =>
            {
                if (!IsWindowVisible(hWnd)) return true;
                int len = GetWindowTextLength(hWnd);
                if (len <= 0) return true;
                var sb = new StringBuilder(len + 1);
                GetWindowText(hWnd, sb, sb.Capacity);
                string title = sb.ToString();
                if (!title.StartsWith(WindowTitlePrefix, StringComparison.OrdinalIgnoreCase)) return true;

                uint pid;
                GetWindowThreadProcessId(hWnd, out pid);
                try
                {
                    string procName = Process.GetProcessById((int)pid).ProcessName.ToLowerInvariant();
                    if (procName == "msedge" || procName == "chrome")
                    {
                        found = hWnd;
                        return false;
                    }
                }
                catch { }
                return true;
            }, IntPtr.Zero);
            return found;
        }

        private static bool TryFocusExistingWindow()
        {
            IntPtr hWnd = FindExistingAppWindow();
            if (hWnd == IntPtr.Zero) return false;

            try
            {
                IntPtr fg = GetForegroundWindow();
                uint fgPid;
                uint fgThread = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out fgPid) : 0;
                uint myThread = GetCurrentThreadId();
                uint targetPid;
                uint targetThread = GetWindowThreadProcessId(hWnd, out targetPid);

                if (fgThread != 0 && fgThread != myThread) AttachThreadInput(myThread, fgThread, true);
                if (targetThread != 0 && targetThread != myThread) AttachThreadInput(myThread, targetThread, true);

                ShowWindow(hWnd, IsIconic(hWnd) ? SW_RESTORE : SW_SHOW);
                BringWindowToTop(hWnd);
                SetForegroundWindow(hWnd);

                if (fgThread != 0 && fgThread != myThread) AttachThreadInput(myThread, fgThread, false);
                if (targetThread != 0 && targetThread != myThread) AttachThreadInput(myThread, targetThread, false);
            }
            catch { }
            return true;
        }

        private static string FindChromiumBrowser()
        {
            string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string pfx86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);

            string[] candidates = new[]
            {
                Path.Combine(pfx86, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(pf, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(pf, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(pfx86, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(local, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(local, @"Microsoft\Edge\Application\msedge.exe")
            };

            foreach (var p in candidates)
            {
                if (!string.IsNullOrEmpty(p) && File.Exists(p)) return p;
            }
            return null;
        }

        private static int GetHealthyPort(string runtimeJson)
        {
            try
            {
                if (!File.Exists(runtimeJson)) return -1;
                string txt = File.ReadAllText(runtimeJson);
                var m = Regex.Match(txt, "\"port\"\\s*:\\s*(\\d+)");
                if (!m.Success) return -1;
                int port = int.Parse(m.Groups[1].Value);
                return GetHealthyPortByPort(port);
            }
            catch
            {
                return -1;
            }
        }

        private static int GetHealthyPortByPort(int port)
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/api/health");
                req.Timeout = 1000;
                req.ReadWriteTimeout = 1000;
                using (var resp = (HttpWebResponse)req.GetResponse())
                using (var reader = new StreamReader(resp.GetResponseStream()))
                {
                    if (resp.StatusCode != HttpStatusCode.OK) return -1;
                    string body = reader.ReadToEnd();
                    if (body.Contains("towriting-server") && body.Contains("true")) return port;
                }
            }
            catch { }
            return -1;
        }

        private static void TryKill(Process p)
        {
            try
            {
                if (p != null && !p.HasExited) p.Kill();
            }
            catch { }
        }

        private static void TryDelete(string path)
        {
            try
            {
                if (File.Exists(path)) File.Delete(path);
            }
            catch { }
        }
    }
}
