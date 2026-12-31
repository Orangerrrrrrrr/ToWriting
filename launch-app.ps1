param(
  [switch]$NoWindow
)

$ErrorActionPreference = "SilentlyContinue"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$ServerEntry = Join-Path $Root "packages\server\dist\index.js"
$RuntimeFile = Join-Path $Root "data\.runtime.json"
$DefaultPort = 3821

function Test-ToWritingAlive {
  if (-not (Test-Path $RuntimeFile)) { return $null }
  try {
    $info = Get-Content $RuntimeFile -Raw -Encoding UTF8 | ConvertFrom-Json
    if (-not $info.port) { return $null }
    $resp = Invoke-RestMethod -Uri "http://127.0.0.1:$($info.port)/api/health" -TimeoutSec 1 -ErrorAction Stop
    if ($resp.ok -eq $true -and $resp.service -eq "towriting-server") {
      return [int]$info.port
    }
  } catch {}
  return $null
}

function Focus-ExistingToWritingWindow {
  Add-Type -TypeDefinition @"
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
public static class TwWinFocus {
  private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindowsProc p, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr h, StringBuilder s, int m);
  [DllImport("user32.dll")] private static extern int GetWindowTextLength(IntPtr h);
  [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] private static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  public static bool TryFocus() {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      int len = GetWindowTextLength(h);
      if (len <= 0) return true;
      var sb = new StringBuilder(len + 1);
      GetWindowText(h, sb, sb.Capacity);
      if (!sb.ToString().StartsWith("ToWriting · ", StringComparison.OrdinalIgnoreCase)) return true;
      uint pid; GetWindowThreadProcessId(h, out pid);
      try {
        string pn = Process.GetProcessById((int)pid).ProcessName.ToLowerInvariant();
        if (pn == "msedge" || pn == "chrome") { found = h; return false; }
      } catch {}
      return true;
    }, IntPtr.Zero);
    if (found == IntPtr.Zero) return false;
    ShowWindow(found, IsIconic(found) ? 9 : 5);
    BringWindowToTop(found);
    SetForegroundWindow(found);
    return true;
  }
}
"@ -ErrorAction SilentlyContinue
  try {
    return [TwWinFocus]::TryFocus()
  } catch {
    return $false
  }
}

if (-not $NoWindow) {
  if (Focus-ExistingToWritingWindow) {
    exit 0
  }
}

$activePort = Test-ToWritingAlive

if (-not $activePort) {
  # 如果 dist 不存在则先构建一次
  if (-not (Test-Path $ServerEntry) -or -not (Test-Path (Join-Path $Root "packages\web\dist\index.html"))) {
    Push-Location $Root
    npm.cmd run build | Out-Null
    Pop-Location
  }

  # 后台无窗口启动本地 Node 服务（优先使用便携包内置 runtime\node.exe）
  $bundledNode = Join-Path $Root "runtime\node.exe"
  if (Test-Path $bundledNode) {
    $nodePath = $bundledNode
  } else {
    $nodePath = (Get-Command node -ErrorAction SilentlyContinue).Source
    if (-not $nodePath) { $nodePath = "node" }
  }
  Start-Process -FilePath $nodePath -ArgumentList "`"$ServerEntry`"" -WorkingDirectory $Root -WindowStyle Hidden | Out-Null

  # 等待服务就绪（最多 10 秒）
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 250
    $activePort = Test-ToWritingAlive
    if ($activePort) { break }
  }
  if (-not $activePort) { $activePort = $DefaultPort }
}

if ($NoWindow) {
  Write-Output "READY: http://127.0.0.1:$activePort"
  exit 0
}

$appUrl = "http://127.0.0.1:$activePort"

# 优先以独立桌面应用窗口模式启动（独立 user-data-dir，避免并入日常浏览器标签页）
$chromeCandidates = @(
  "$env:ProgramFiles(x86)\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "$env:ProgramFiles(x86)\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Microsoft\Edge\Application\msedge.exe"
)

$browserExe = $chromeCandidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1

if ($browserExe) {
  $profileDir = Join-Path $Root ".cache\towriting-app-profile"
  New-Item -ItemType Directory -Path $profileDir -Force | Out-Null
  Start-Process -FilePath $browserExe -ArgumentList "--app=$appUrl", "--window-size=1400,900", "--user-data-dir=`"$profileDir`"", "--no-first-run", "--no-default-browser-check" | Out-Null
} else {
  Start-Process $appUrl | Out-Null
}
