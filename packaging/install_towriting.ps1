$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$SourceAppDir = Join-Path $ScriptDir "app"
$InstallDir = Join-Path $env:LOCALAPPDATA "ToWriting"
$TargetExe = Join-Path $InstallDir "ToWriting.exe"
$IconPath = Join-Path $InstallDir "assets\ToWriting.ico"
$FallbackIconPath = $TargetExe

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "   ToWriting Windows 安装程序" -ForegroundColor Cyan
Write-Host "   Design by W1cheng" -ForegroundColor DarkGray
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

if (-not (Test-Path (Join-Path $SourceAppDir "ToWriting.exe"))) {
    Write-Host "[错误] 未找到安装包程序文件: $SourceAppDir\ToWriting.exe" -ForegroundColor Red
    Read-Host "按回车键退出"
    exit 1
}

# 1. 安全停止正在运行的 ToWriting 服务实例
Write-Host "[1/4] 检查并安全退出运行中的 ToWriting..." -ForegroundColor Gray
$runtimeFile = Join-Path $InstallDir "data\.runtime.json"
if (Test-Path $runtimeFile) {
    try {
        $info = Get-Content $runtimeFile -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($info.pid) {
            Stop-Process -Id ([int]$info.pid) -Force -ErrorAction SilentlyContinue
            Start-Sleep -Milliseconds 600
        }
    } catch {}
}
Get-Process -Name "ToWriting" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 400

# 2. 复制程序文件，升级时严格保留已有 data\ 目录（稿件/素材/密钥）
Write-Host "[2/4] 正在安装程序到: $InstallDir" -ForegroundColor White
New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null

Get-ChildItem -LiteralPath $SourceAppDir -Force | ForEach-Object {
    if ($_.Name -ieq "data") {
        $dstData = Join-Path $InstallDir "data"
        New-Item -ItemType Directory -Path $dstData -Force | Out-Null
        # 升级时同步字体、内置主题与官方素材（合并保留用户自定义主题/自传素材），绝不覆盖 articles 和 config.local.json
        Get-ChildItem -LiteralPath $_.FullName -Force | ForEach-Object {
            $sub = $_.Name
            $subSrc = $_.FullName
            $subDst = Join-Path $dstData $sub
            if ($sub -ieq "fonts") {
                New-Item -ItemType Directory -Path $subDst -Force | Out-Null
                Copy-Item -Path (Join-Path $subSrc "*") -Destination $subDst -Recurse -Force
            } elseif ($sub -ieq "themes") {
                if (-not (Test-Path $subDst)) {
                    Copy-Item -LiteralPath $subSrc -Destination $subDst -Recurse -Force
                } else {
                    # 仅刷新安装包携带的官方默认主题 JSON，绝不删除/覆盖用户自建主题
                    Get-ChildItem -LiteralPath $subSrc -Filter "*.json" -File | ForEach-Object {
                        Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $subDst $_.Name) -Force
                    }
                    Write-Host "       已刷新内置主题默认配置（正文纯黑 #000000、左右边距 0px），自建主题已保留" -ForegroundColor DarkGray
                }
            } elseif ($sub -ieq "materials") {
                if (-not (Test-Path $subDst)) {
                    Copy-Item -LiteralPath $subSrc -Destination $subDst -Recurse -Force
                } else {
                    # 逐目录合并官方素材：保留用户自己上传的文件，合并 manifest.json
                    Get-ChildItem -LiteralPath $subSrc -Directory | ForEach-Object {
                        $mCatSrc = $_.FullName
                        $mCatDst = Join-Path $subDst $_.Name
                        if (-not (Test-Path $mCatDst)) {
                            Copy-Item -LiteralPath $mCatSrc -Destination $mCatDst -Recurse -Force
                            return
                        }
                        foreach ($childDir in @("images", "snippets")) {
                            $cSrc = Join-Path $mCatSrc $childDir
                            $cDst = Join-Path $mCatDst $childDir
                            if (Test-Path $cSrc) {
                                New-Item -ItemType Directory -Path $cDst -Force | Out-Null
                                Copy-Item -Path (Join-Path $cSrc "*") -Destination $cDst -Recurse -Force
                            }
                        }
                        $srcManifest = Join-Path $mCatSrc "manifest.json"
                        $dstManifest = Join-Path $mCatDst "manifest.json"
                        if (Test-Path $srcManifest) {
                            if (-not (Test-Path $dstManifest)) {
                                Copy-Item -LiteralPath $srcManifest -Destination $dstManifest -Force
                            } else {
                                $runtimeNode = Join-Path $SourceAppDir "runtime\node.exe"
                                if (Test-Path $runtimeNode) {
                                    $mergeJs = "const fs=require('fs');const [s,d]=process.argv.slice(1);const sm=JSON.parse(fs.readFileSync(s,'utf8'));const dm=JSON.parse(fs.readFileSync(d,'utf8'));const cats=Array.from(new Set([...(sm.categories||[]),...(dm.categories||[])]));const map=new Map();for(const it of (dm.items||[])){if(it&&it.id)map.set(it.id,it);}for(const it of (sm.items||[])){if(it&&it.id)map.set(it.id,it);}dm.categories=cats;dm.items=Array.from(map.values());dm.updatedAt=new Date().toISOString();fs.writeFileSync(d,JSON.stringify(dm,null,2),'utf8');"
                                    & $runtimeNode -e $mergeJs $srcManifest $dstManifest | Out-Null
                                } else {
                                    Copy-Item -LiteralPath $srcManifest -Destination $dstManifest -Force
                                }
                            }
                        }
                    }
                    Write-Host "       已增量合并官方素材库（78+ 通用素材），原有自传素材已保留" -ForegroundColor DarkGray
                }
            }
        }
        return
    }
    $dest = Join-Path $InstallDir $_.Name
    if (Test-Path $dest) {
        Remove-Item -LiteralPath $dest -Recurse -Force -ErrorAction SilentlyContinue
    }
    Copy-Item -LiteralPath $_.FullName -Destination $dest -Recurse -Force
}

$ExistingArticles = Join-Path $InstallDir "data\articles"
if (Test-Path $ExistingArticles) {
    Write-Host "       已保留你原有的本地稿件与设置: $(Join-Path $InstallDir 'data')" -ForegroundColor Green
}

# 3. 创建桌面与开始菜单快捷方式（使用 ToWriting.ico 图标）
Write-Host "[3/4] 正在创建桌面与开始菜单图标..." -ForegroundColor White
$ShortcutIcon = if (Test-Path $IconPath) { $IconPath } else { $FallbackIconPath }
$WshShell = New-Object -ComObject WScript.Shell

$DesktopShortcutPath = Join-Path ([Environment]::GetFolderPath("Desktop")) "ToWriting.lnk"
$StartMenuDir = Join-Path ([Environment]::GetFolderPath("StartMenu")) "Programs"
$StartMenuShortcutPath = Join-Path $StartMenuDir "ToWriting.lnk"

foreach ($lnkPath in @($DesktopShortcutPath, $StartMenuShortcutPath)) {
    $lnk = $WshShell.CreateShortcut($lnkPath)
    $lnk.TargetPath = $TargetExe
    $lnk.WorkingDirectory = $InstallDir
    $lnk.IconLocation = $ShortcutIcon
    $lnk.Description = "ToWriting - 公众号写作与合规排版工坊"
    $lnk.Save()
}

# 4. 完成并询问是否立即启动
Write-Host "[4/4] 安装完成！" -ForegroundColor Green
Write-Host ""
Write-Host "  桌面快捷方式 : $DesktopShortcutPath"
Write-Host "  安装目录     : $InstallDir"
Write-Host ""

$answer = Read-Host "是否立即启动 ToWriting？(Y/N，默认 Y)"
if ([string]::IsNullOrWhiteSpace($answer) -or $answer.Trim().ToUpper().StartsWith("Y")) {
    Start-Process -FilePath $TargetExe -WorkingDirectory $InstallDir
}
