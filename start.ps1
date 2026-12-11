# Utalk 刷课 · 一键启动（加速版）
# 目标：面板尽快出现，不阻塞在 Edge 冷启动上。
#
# 优化点：
#   1. 端口探测用 TcpClient（~1ms），不用 Get-NetTCPConnection（~200-400ms/次）
#   2. 服务和 Edge 并行起，不串行等
#   3. 服务一就绪立刻打开面板，不等 Edge
#   4. node 直接起进程，不经 cmd /c 包一层
#   5. 热启动（服务已在跑）只做「探测 + 开面板」，~0.3 秒
$ErrorActionPreference = 'SilentlyContinue'

$d    = 'D:\大肥鱼\utalk-github'
$port = 9223

$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
if (-not (Test-Path $edge)) { $edge = 'C:\Program Files\Microsoft\Edge\Application\msedge.exe' }
$udd = Join-Path $env:LOCALAPPDATA 'utalk-edge-profile'
if (-not (Test-Path $udd)) { New-Item -ItemType Directory $udd -Force | Out-Null }

function Test-Port([int]$p) {
    $c = New-Object System.Net.Sockets.TcpClient
    try {
        $ar = $c.BeginConnect('127.0.0.1', $p, $null, $null)
        if (-not $ar.AsyncWaitHandle.WaitOne(120)) { return $false }
        $c.EndConnect($ar)
        return $true
    } catch {
        return $false
    } finally {
        $c.Close()
    }
}

function Wait-Port([int]$p, [int]$maxMs) {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    while ($sw.ElapsedMilliseconds -lt $maxMs) {
        if (Test-Port $p) { return $true }
        Start-Sleep -Milliseconds 40
    }
    return $false
}

# ---- 1) 服务：没起就起（后台隐藏） ----
$needServer = -not (Test-Port 7788)
if ($needServer) {
    # 这台机器同时有 NO_PROXY 和 no_proxy（还有 HTTP(S)_PROXY 大小写两份）。
    # PowerShell 5.1 的 Start-Process 带 -RedirectStandard* 时按不区分大小写建环境字典，
    # 遇到同名键直接抛「已添加项」，node 就起不来。先删掉小写重复项。
    foreach ($k in @('no_proxy', 'http_proxy', 'https_proxy')) {
        if ([Environment]::GetEnvironmentVariable($k, 'Process')) {
            [Environment]::SetEnvironmentVariable($k, $null, 'Process')
        }
    }

    $env:CDP_PORT = "$port"
    Start-Process -FilePath 'node' `
        -ArgumentList 'server.mjs' `
        -WorkingDirectory $d `
        -RedirectStandardOutput (Join-Path $d 'server.out.log') `
        -RedirectStandardError  (Join-Path $d 'server.err.log') `
        -WindowStyle Hidden
}

# ---- 2) Edge：没起就起（不阻塞） ----
if (-not (Test-Port $port)) {
    Start-Process -FilePath $edge -ArgumentList @(
        "--remote-debugging-port=$port",
        "--user-data-dir=$udd",
        "--use-fake-ui-for-media-stream",
        "https://utalk.unipus.cn/page/homePage.html"
    )
}

# ---- 3) 等服务就绪后立刻开面板 ----
if ($needServer) { Wait-Port 7788 12000 | Out-Null }
Start-Process 'http://127.0.0.1:7788'
