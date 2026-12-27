using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace CashierDesktop
{
    static class Program
    {
        private const string AppFolderName = "CashierApp";
        private const int DefaultPort = 47821;

        [STAThread]
        static void Main()
        {
            string localData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string baseDir = Path.Combine(localData, AppFolderName);
            string webDir = Path.Combine(baseDir, "web");
            string profileDir = Path.Combine(baseDir, "profile");
            Directory.CreateDirectory(baseDir);
            Directory.CreateDirectory(profileDir);

            // Check if already running using a named mutex
            bool createdNew;
            using (var mutex = new Mutex(true, "Local\\CashierDesktopApp_47821", out createdNew))
            {
                if (!createdNew)
                {
                    LaunchAppWindow("http://127.0.0.1:" + DefaultPort + "/", profileDir, false);
                    return;
                }

                // Extract embedded web assets (re-extract whenever zip hash changes)
                try
                {
                    ExtractEmbeddedWeb(webDir, baseDir);
                }
                catch (Exception ex)
                {
                    MessageBox.Show("تعذر تجهيز ملفات التطبيق:\n" + ex.Message, "كاشير", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    return;
                }

                // Start embedded loopback static server
                HttpListener listener = null;
                int port = DefaultPort;
                for (int attempt = 0; attempt < 5; attempt++)
                {
                    try
                    {
                        var l = new HttpListener();
                        l.Prefixes.Add("http://127.0.0.1:" + (DefaultPort + attempt) + "/");
                        l.Start();
                        listener = l;
                        port = DefaultPort + attempt;
                        break;
                    }
                    catch
                    {
                        // Port busy, try next
                    }
                }

                if (listener == null)
                {
                    MessageBox.Show("تعذر تشغيل الخادم المحلي للتطبيق.", "كاشير", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    return;
                }

                bool running = true;
                var serverThread = new Thread(() => ServeLoop(listener, webDir, () => running));
                serverThread.IsBackground = true;
                serverThread.Start();

                string url = "http://127.0.0.1:" + port + "/";
                LaunchAppWindow(url, profileDir, true);

                running = false;
                try { listener.Stop(); } catch { }
                try { listener.Close(); } catch { }
            }
        }

        static void ExtractEmbeddedWeb(string webDir, string baseDir)
        {
            var asm = Assembly.GetExecutingAssembly();
            using (var stream = asm.GetManifestResourceStream("web.zip"))
            {
                if (stream == null)
                    throw new FileNotFoundException("Embedded resource web.zip not found.");

                using (var ms = new MemoryStream())
                {
                    stream.CopyTo(ms);
                    byte[] bytes = ms.ToArray();

                    string hash;
                    using (var sha = SHA256.Create())
                    {
                        hash = BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "").ToLowerInvariant();
                    }

                    string markerPath = Path.Combine(baseDir, "web.hash");
                    string existingHash = File.Exists(markerPath) ? File.ReadAllText(markerPath).Trim() : "";

                    if (!string.Equals(hash, existingHash, StringComparison.OrdinalIgnoreCase) || !File.Exists(Path.Combine(webDir, "index.html")))
                    {
                        if (Directory.Exists(webDir))
                        {
                            try { Directory.Delete(webDir, true); } catch { }
                        }
                        Directory.CreateDirectory(webDir);
                        ms.Position = 0;
                        using (var zip = new ZipArchive(ms, ZipArchiveMode.Read))
                        {
                            foreach (var entry in zip.Entries)
                            {
                                string destPath = Path.GetFullPath(Path.Combine(webDir, entry.FullName));
                                if (!destPath.StartsWith(Path.GetFullPath(webDir), StringComparison.OrdinalIgnoreCase))
                                    continue;
                                if (string.IsNullOrEmpty(entry.Name))
                                {
                                    Directory.CreateDirectory(destPath);
                                    continue;
                                }
                                Directory.CreateDirectory(Path.GetDirectoryName(destPath));
                                using (var entryStream = entry.Open())
                                using (var outStream = File.Create(destPath))
                                {
                                    entryStream.CopyTo(outStream);
                                }
                            }
                        }
                        File.WriteAllText(markerPath, hash);
                    }
                }
            }
        }

        static void ServeLoop(HttpListener listener, string webDir, Func<bool> isRunning)
        {
            string fullRoot = Path.GetFullPath(webDir);
            while (isRunning())
            {
                HttpListenerContext ctx;
                try
                {
                    ctx = listener.GetContext();
                }
                catch
                {
                    break;
                }

                ThreadPool.QueueUserWorkItem(_ =>
                {
                    try
                    {
                        string rel = Uri.UnescapeDataString(ctx.Request.Url.AbsolutePath.TrimStart('/'));
                        if (string.IsNullOrEmpty(rel)) rel = "index.html";
                        rel = rel.Replace('/', Path.DirectorySeparatorChar);
                        string filePath = Path.GetFullPath(Path.Combine(fullRoot, rel));

                        if (!filePath.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase) || !File.Exists(filePath))
                        {
                            filePath = Path.Combine(fullRoot, "index.html");
                        }

                        byte[] data = File.ReadAllBytes(filePath);
                        ctx.Response.ContentType = GetMimeType(Path.GetExtension(filePath));
                        ctx.Response.ContentLength64 = data.Length;
                        ctx.Response.Headers["Cache-Control"] = "no-store";
                        ctx.Response.OutputStream.Write(data, 0, data.Length);
                        ctx.Response.OutputStream.Close();
                    }
                    catch
                    {
                        try
                        {
                            ctx.Response.StatusCode = 500;
                            ctx.Response.Close();
                        }
                        catch { }
                    }
                });
            }
        }

        static string GetMimeType(string ext)
        {
            switch ((ext ?? "").ToLowerInvariant())
            {
                case ".html": return "text/html; charset=utf-8";
                case ".js": return "application/javascript; charset=utf-8";
                case ".css": return "text/css; charset=utf-8";
                case ".json": return "application/json; charset=utf-8";
                case ".png": return "image/png";
                case ".jpg":
                case ".jpeg": return "image/jpeg";
                case ".svg": return "image/svg+xml";
                case ".ico": return "image/x-icon";
                case ".webp": return "image/webp";
                case ".woff2": return "font/woff2";
                case ".wasm": return "application/wasm";
                default: return "application/octet-stream";
            }
        }

        static string FindBrowserExe()
        {
            string[] candidates = new[]
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Microsoft\\Edge\\Application\\msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Microsoft\\Edge\\Application\\msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Google\\Chrome\\Application\\chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Google\\Chrome\\Application\\chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Google\\Chrome\\Application\\chrome.exe")
            };
            foreach (var p in candidates)
            {
                if (File.Exists(p)) return p;
            }
            return null;
        }

        static void LaunchAppWindow(string url, string profileDir, bool waitForExit)
        {
            string browser = FindBrowserExe();
            if (browser == null)
            {
                Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
                if (waitForExit)
                {
                    MessageBox.Show("تطبيق كاشير يعمل الآن في المتصفح.\nاضغط موافق بعد الانتهاء لإغلاق الخادم المحلي.", "كاشير", MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
                return;
            }

            string args = "--app=\"" + url + "\" --user-data-dir=\"" + profileDir + "\" --window-size=1180,780 --no-first-run --no-default-browser-check";
            var psi = new ProcessStartInfo(browser, args) { UseShellExecute = false };
            var proc = Process.Start(psi);

            if (waitForExit && proc != null)
            {
                // Chromium may spawn a child process and hand off if another instance shares the profile.
                // Keep server alive until the launched process exits AND no more browser processes use our profile.
                try { proc.WaitForExit(); } catch { }
                // Wait briefly in case browser handed off to a new window process using the same profileDir
                Thread.Sleep(1500);
                while (IsProfileRunning(profileDir))
                {
                    Thread.Sleep(1500);
                }
            }
        }

        static bool IsProfileRunning(string profileDir)
        {
            string lockFile = Path.Combine(profileDir, "lockfile");
            if (!File.Exists(lockFile)) return false;
            try
            {
                using (var fs = new FileStream(lockFile, FileMode.Open, FileAccess.ReadWrite, FileShare.None))
                {
                    return false;
                }
            }
            catch (IOException)
            {
                return true;
            }
            catch
            {
                return false;
            }
        }
    }
}
