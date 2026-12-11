# Utalk 刷课 · 一键启动
#
# 顺序（并行起见先起 Edge，它最慢）：
#   1. Edge 没起就起（带 9223）
#   2. 服务没起就起（隐藏）
#   3. 等两个端口都就绪
#   4. 用 CDP 在 Edge 里新开一个面板标签页 —— 保证你眼前能看到
#      不开在默认浏览器里，因为默认浏览器不确定，还可能把标签开在后台
$ErrorActionPreference = 'SilentlyContinue'

$d    = 'D:\大肥鱼\utalk-github'
$port = 9223
$panel = 'http://127.0.0.1:7788/'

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

# ---- 1) Edge ----
$needEdge = -not (Test-Port $port)
if ($needEdge) {
    Start-Process -FilePath $edge -ArgumentList @(
        "--remote-debugging-port=$port",
        "--user-data-dir=$udd",
        "--use-fake-ui-for-media-stream",
        "https://utalk.unipus.cn/page/homePage.html"
    )
}

# ---- 2) 服务 ----
$needServer = -not (Test-Port 7788)
if ($needServer) {
    # 这台机器同时有 NO_PROXY 和 no_proxy（还有 HTTP(S)_PROXY 大小写两份）。
    # PowerShell 5.1 的 Start-Process 带 -RedirectStandard* 时按不区分大小写建环境字典，
    # 遇到同名键直接抛「已添加项」，node 就起不来。先删小写重复项。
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

# ---- 3) 等服务就绪（面板能不能打开全看它） ----
if ($needServer) { Wait-Port 7788 15000 | Out-Null }
$serverOk = Test-Port 7788

# ---- 4) 在 Edge 里开面板标签 ----
$opened = $false
if ($serverOk -and (Wait-Port $port 12000)) {
    for ($i = 1; $i -le 4; $i++) {
        try {
            Invoke-WebRequest -Method Put -Uri "http://127.0.0.1:$port/json/new?$panel" -TimeoutSec 6 -UseBasicParsing | Out-Null
            $opened = $true
            break
        } catch {
            Start-Sleep -Milliseconds 600
        }
    }
}

# ---- 5) 兜底：CDP 不通就用默认浏览器 ----
if (-not $opened) { Start-Process $panel }
