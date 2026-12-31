$ErrorActionPreference = "SilentlyContinue"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$InstallDir = Join-Path $env:LOCALAPPDATA "ToWriting"
$DesktopShortcutPath = Join-Path ([Environment]::GetFolderPath("Desktop")) "ToWriting.lnk"
$StartMenuShortcutPath = Join-Path ([Environment]::GetFolderPath("StartMenu")) "Programs\ToWriting.lnk"

Write-Host ""
Write-Host "========================================" -ForegroundColor Yellow
Write-Host "   ToWriting 卸载程序" -ForegroundColor Yellow
Write-Host "========================================" -ForegroundColor Yellow
Write-Host ""

$runtimeFile = Join-Path $InstallDir "data\.runtime.json"
if (Test-Path $runtimeFile) {
    try {
        $info = Get-Content $runtimeFile -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($info.pid) { Stop-Process -Id ([int]$info.pid) -Force }
    } catch {}
}
Get-Process -Name "ToWriting" -ErrorAction SilentlyContinue | Stop-Process -Force

if (Test-Path $DesktopShortcutPath) { Remove-Item $DesktopShortcutPath -Force }
if (Test-Path $StartMenuShortcutPath) { Remove-Item $StartMenuShortcutPath -Force }

if (Test-Path $InstallDir) {
    $delData = Read-Host "是否同时删除本地稿件与设置（data 目录）？(y/N，默认保留)"
    if ($delData.Trim().ToUpper() -eq "Y") {
        Remove-Item -LiteralPath $InstallDir -Recurse -Force
        Write-Host "已完全卸载并清空本地数据。" -ForegroundColor Green
    } else {
        Get-ChildItem -LiteralPath $InstallDir -Force | ForEach-Object {
            if ($_.Name -ieq "data") { return }
            Remove-Item -LiteralPath $_.FullName -Recurse -Force
        }
        Write-Host "已卸载程序，已为你保留本地稿件目录: $(Join-Path $InstallDir 'data')" -ForegroundColor Green
    }
} else {
    Write-Host "未发现已安装的 ToWriting。" -ForegroundColor Gray
}
Write-Host ""
Read-Host "按回车键退出"
