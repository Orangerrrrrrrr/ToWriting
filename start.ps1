# ToWriting Windows 一键启动脚本
param(
  [int]$Port = 3821,
  [switch]$NoBrowser,
  [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

if (-not (Test-Path (Join-Path $Root "node_modules"))) {
  Write-Host "首次运行，正在安装依赖..." -ForegroundColor Cyan
  npm.cmd install
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

if (-not $SkipBuild -or -not (Test-Path (Join-Path $Root "packages\web\dist\index.html"))) {
  Write-Host "正在构建 ToWriting..." -ForegroundColor Cyan
  npm.cmd run build
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

$env:TOWRITING_PORT = "$Port"
$RuntimeFile = Join-Path $Root "data\.runtime.json"

if (-not $NoBrowser) {
  $url = "http://127.0.0.1:$Port"
  Start-Job -ScriptBlock {
    param($rf, $fallbackUrl)
    for ($i = 0; $i -lt 40; $i++) {
      Start-Sleep -Milliseconds 250
      if (Test-Path $rf) {
        try {
          $info = Get-Content $rf -Raw | ConvertFrom-Json
          if ($info.port) {
            Start-Process "http://127.0.0.1:$($info.port)"
            return
          }
        } catch {}
      }
    }
    Start-Process $fallbackUrl
  } -ArgumentList $RuntimeFile, $url | Out-Null
}

Write-Host "正在启动 ToWriting 本地服务..." -ForegroundColor Green
node (Join-Path $Root "packages\server\dist\index.js")
