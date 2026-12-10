# Utalk 刷课 · 创建桌面图标
# 跑一次即可。做的事：
#   1. 在 C:\utalk-launch 生成隐藏启动器 vbs（UTF-16 LE，中文路径才不丢字）
#   2. 在桌面生成「Utalk 刷课」快捷方式，指向 wscript.exe
# 为什么要 vbs：快捷方式直接指向 .bat 会闪黑窗口；wscript 是 GUI 程序，天生没有控制台。
$ErrorActionPreference = 'Stop'

$repo = Split-Path -Parent $MyInvocation.MyCommand.Path
$launchDir = 'C:\utalk-launch'
$vbsPath = Join-Path $launchDir 'utalk-start.vbs'
$startPs1 = Join-Path $repo 'start.ps1'
$desktop = [Environment]::GetFolderPath('Desktop')
$lnk = Join-Path $desktop 'Utalk 刷课.lnk'

Write-Host ''
Write-Host '  Utalk 刷课 · 创建桌面图标'
Write-Host '  ─────────────────────────────'

if (-not (Test-Path $startPs1)) {
    Write-Host ('  [错误] 缺 start.ps1：' + $startPs1)
    exit 1
}

# 1) 启动器 vbs
if (-not (Test-Path $launchDir)) {
    New-Item -ItemType Directory $launchDir -Force | Out-Null
    Write-Host ('  已建目录 ' + $launchDir)
}

$vbs = @"
Dim sh
Set sh = CreateObject("WScript.Shell")
sh.Run "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""$startPs1""", 0, False
"@
# 必须 UTF-16 LE（带 BOM），否则 WScript 按 ANSI 读，中文路径变乱码
[IO.File]::WriteAllText($vbsPath, $vbs, [System.Text.Encoding]::Unicode)
Write-Host ('  已写启动器 ' + $vbsPath + ' （UTF-16 LE）')

# 2) 桌面快捷方式
if (Test-Path $lnk) { Remove-Item $lnk -Force }
$ws = New-Object -ComObject WScript.Shell
$s = $ws.CreateShortcut($lnk)
$s.TargetPath = Join-Path $env:SystemRoot 'System32\wscript.exe'
$s.Arguments = '"' + $vbsPath + '"'
$s.WorkingDirectory = $launchDir
$s.Description = '启动 Utalk 刷课面板（无窗口）'
$s.IconLocation = (Join-Path $env:SystemRoot 'System32\SHELL32.dll') + ',113'
$s.Save()
Write-Host ('  已建快捷方式 ' + $lnk)

# 3) 自检
Write-Host ''
Write-Host '  自检：'
$b = [IO.File]::ReadAllBytes($vbsPath)
$bomOk = ($b[0] -eq 0xFF -and $b[1] -eq 0xFE)
Write-Host ('    vbs 是 UTF-16 LE : ' + $bomOk)
Write-Host ('    快捷方式存在      : ' + (Test-Path $lnk))
$s2 = $ws.CreateShortcut($lnk)
Write-Host ('    指向              : ' + $s2.TargetPath)
Write-Host ('    参数              : ' + $s2.Arguments)

Write-Host ''
Write-Host '  完成。双击桌面「Utalk 刷课」即可。'
Write-Host ''
