$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$RuntimeFile = Join-Path $Root "data\.runtime.json"

if (-not (Test-Path $RuntimeFile)) {
  Write-Host "ToWriting 后台服务当前未运行。" -ForegroundColor Yellow
  exit 0
}

try {
  $info = Get-Content $RuntimeFile -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($info.pid) {
    Stop-Process -Id ([int]$info.pid) -Force -ErrorAction Stop
    Write-Host "已停止 ToWriting 服务（PID: $($info.pid)）。" -ForegroundColor Green
  }
} catch {
  Write-Host "服务进程已退出或无法停止：$($_.Exception.Message)" -ForegroundColor Yellow
}
Remove-Item $RuntimeFile -Force -ErrorAction SilentlyContinue
