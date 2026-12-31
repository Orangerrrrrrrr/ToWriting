param(
  [string]$OutDir = "",
  [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($OutDir)) {
  $OutDir = Join-Path $Root "release"
}
$Pkg = Get-Content (Join-Path $Root "package.json") -Raw -Encoding UTF8 | ConvertFrom-Json
$Version = if ($Pkg.version) { $Pkg.version } else { "1.1.0" }
$BundleName = "ToWriting-Windows-Setup-v$Version"
$Stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$StageRoot = Join-Path $OutDir "$BundleName-$Stamp"
$AppRoot = Join-Path $StageRoot "app"
$ZipPath = Join-Path $OutDir "$BundleName-$Stamp.zip"

function Save-Utf8Bom([string]$Path, [string]$Text) {
  [System.IO.File]::WriteAllText($Path, $Text, [System.Text.UTF8Encoding]::new($true))
}

Write-Host "[1/7] 准备构建 ToWriting v$Version ..." -ForegroundColor Cyan
if (-not $SkipBuild) {
  Push-Location $Root
  try {
    npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw "npm.cmd run build 失败" }
  } finally {
    Pop-Location
  }
}

Write-Host "[2/7] 创建 VellumOS 同款安装目录结构: $StageRoot" -ForegroundColor Cyan
New-Item -ItemType Directory -Path $AppRoot -Force | Out-Null

# 编译原生无黑框桌面启动器 ToWriting.exe（内嵌 ToWriting.ico 图标！）
Write-Host "[3/7] 编译原生启动器 ToWriting.exe（内嵌 App 图标）..." -ForegroundColor Cyan
$Csc = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $Csc)) {
  throw "未找到 Windows 内置 C# 编译器: $Csc"
}
$CsSource = Join-Path $Root "packaging\ToWritingLauncher.cs"
$IcoPath = Join-Path $Root "assets\ToWriting.ico"
$OutExe = Join-Path $AppRoot "ToWriting.exe"
& $Csc /nologo /target:winexe /optimize+ "/win32icon:$IcoPath" /r:System.Windows.Forms.dll "/out:$OutExe" $CsSource
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $OutExe)) {
  throw "编译 ToWriting.exe 失败"
}
$ExeKB = [math]::Round((Get-Item $OutExe).Length / 1KB, 1)
Write-Host "    已生成 ToWriting.exe ($ExeKB KB，内嵌 ToWriting.ico)" -ForegroundColor DarkGray

# 安装 / 卸载入口脚本（顶层）
$InstallPs = Get-Content (Join-Path $Root "packaging\install_towriting.ps1") -Raw -Encoding UTF8
$UninstallPs = Get-Content (Join-Path $Root "packaging\uninstall_towriting.ps1") -Raw -Encoding UTF8
Save-Utf8Bom (Join-Path $StageRoot "install_towriting.ps1") $InstallPs
Save-Utf8Bom (Join-Path $StageRoot "uninstall_towriting.ps1") $UninstallPs

$InstallBat = @"
@echo off
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install_towriting.ps1"
"@
Set-Content -Path (Join-Path $StageRoot "安装 ToWriting.bat") -Value $InstallBat -Encoding ASCII

$UninstallBat = @"
@echo off
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0uninstall_towriting.ps1"
"@
Set-Content -Path (Join-Path $StageRoot "卸载 ToWriting.bat") -Value $UninstallBat -Encoding ASCII

$Readme = @"
ToWriting v$Version · Windows 安装包（Design by W1cheng）
================================================================

1. 安装方法（推荐）
   解压整个压缩包后，双击「安装 ToWriting.bat」：
   - 自动安装到 %LOCALAPPDATA%\ToWriting（无需管理员权限，无需安装 Node.js）
   - 自动在桌面和开始菜单创建带 ToWriting 图标的快捷方式
   - 打开后为独立无地址栏桌面窗口（与普通浏览器标签完全隔离）
   - 关闭窗口自动释放后台服务

2. 免安装直接运行
   也可直接进入 app\ 文件夹，双击带有森绿 Logo 的 ToWriting.exe 启动。

3. 后续升级（不丢稿件）
   收到新版压缩包后，直接再次双击「安装 ToWriting.bat」覆盖安装即可，
   会自动完整保留你原有的本地稿件、素材与 API Key 设置。

4. 卸载
   双击「卸载 ToWriting.bat」，可选择保留或清空本地稿件。
"@
Save-Utf8Bom (Join-Path $StageRoot "使用说明.txt") $Readme

Write-Host "[4/7] 拷贝内置 Node 运行时..." -ForegroundColor Cyan
$HostNode = (Get-Command node -ErrorAction Stop).Source
New-Item -ItemType Directory -Path (Join-Path $AppRoot "runtime") -Force | Out-Null
Copy-Item $HostNode (Join-Path $AppRoot "runtime\node.exe")

Write-Host "[5/7] 拷贝编译产物与干净资产模板（不含个人稿件与密钥）..." -ForegroundColor Cyan
Copy-Item (Join-Path $Root "package.json") $AppRoot -Force
Copy-Item (Join-Path $Root "stop-server.ps1") $AppRoot -Force

$Targets = @(
  "packages\core\package.json",
  "packages\core\dist",
  "packages\server\package.json",
  "packages\server\dist",
  "packages\mcp\package.json",
  "packages\mcp\dist",
  "packages\web\dist",
  "assets\ToWriting.ico",
  "data\fonts",
  "data\themes",
  "data\materials"
)
foreach ($rel in $Targets) {
  $src = Join-Path $Root $rel
  if (-not (Test-Path $src)) {
    throw "缺少必要文件或目录: $rel"
  }
  $dst = Join-Path $AppRoot $rel
  $dstParent = Split-Path -Parent $dst
  if (-not (Test-Path $dstParent)) {
    New-Item -ItemType Directory -Path $dstParent -Force | Out-Null
  }
  if ((Get-Item $src).PSIsContainer) {
    Copy-Item $src $dst -Recurse -Force
  } else {
    Copy-Item $src $dst -Force
  }
}

$Forbidden = @("data\config.local.json", "data\.runtime.json", "data\articles")
foreach ($f in $Forbidden) {
  $fp = Join-Path $AppRoot $f
  if (Test-Path $fp) {
    throw "检测到不应打包的个人文件: $f"
  }
}

Write-Host "[6/7] 拷贝生产环境最小依赖..." -ForegroundColor Cyan
Push-Location $Root
try {
  $depLines = npm.cmd ls -w @towriting/server -w @towriting/mcp --omit=dev --all --parseable
} finally {
  Pop-Location
}

$CopiedCount = 0
foreach ($line in $depLines) {
  $trimmed = $line.Trim()
  if (-not $trimmed) { continue }
  if (-not $trimmed.StartsWith($Root, [System.StringComparison]::OrdinalIgnoreCase)) { continue }
  $rel = $trimmed.Substring($Root.Length).TrimStart('\', '/')
  if (-not $rel.StartsWith("node_modules\", [System.StringComparison]::OrdinalIgnoreCase)) { continue }
  if ($rel -match '^node_modules\\@towriting\\core$') { continue }
  $src = $trimmed
  $dst = Join-Path $AppRoot $rel
  if (-not (Test-Path $src)) { continue }
  if (Test-Path $dst) { continue }
  $parent = Split-Path -Parent $dst
  if (-not (Test-Path $parent)) {
    New-Item -ItemType Directory -Path $parent -Force | Out-Null
  }
  Copy-Item $src $dst -Recurse -Force
  $CopiedCount++
}

$CoreNmDst = Join-Path $AppRoot "node_modules\@towriting\core"
New-Item -ItemType Directory -Path $CoreNmDst -Force | Out-Null
Copy-Item (Join-Path $Root "packages\core\package.json") $CoreNmDst -Force
Copy-Item (Join-Path $Root "packages\core\dist") (Join-Path $CoreNmDst "dist") -Recurse -Force
Write-Host "    已打包 $CopiedCount 个生产依赖包 + @towriting/core 实体副本" -ForegroundColor DarkGray

Write-Host "[7/7] 压缩生成 Zip 安装包..." -ForegroundColor Cyan
$PyZip = @"
import os, sys, zipfile
src, dst = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(dst, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
    for root, dirs, files in os.walk(src):
        for name in files:
            full = os.path.join(root, name)
            arc = os.path.relpath(full, src)
            zf.write(full, arc)
"@
python -c $PyZip $StageRoot $ZipPath
if ($LASTEXITCODE -ne 0) {
  throw "Zip 压缩失败"
}

$ZipMB = [math]::Round((Get-Item $ZipPath).Length / 1MB, 1)
$DirMB = [math]::Round(((Get-ChildItem $StageRoot -Recurse -File | Measure-Object Length -Sum).Sum) / 1MB, 1)
Write-Host ""
Write-Host "打包完成！" -ForegroundColor Green
Write-Host "  安装目录: $StageRoot ($DirMB MB)"
Write-Host "  发行压缩包: $ZipPath ($ZipMB MB)"
