# Utalk 刷课 · 一键启动
# 1) 面板服务没起就起（隐藏）
# 2) Edge 没起就起（带调试端口）
# 3) 打开面板页面
$ErrorActionPreference = 'SilentlyContinue'

$d    = 'D:\大肥鱼\utalk-github'
$port = 9223

$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
if (-not (Test-Path $edge)) { $edge = 'C:\Program Files\Microsoft\Edge\Application\msedge.exe' }
$udd = Join-Path $env:LOCALAPPDATA 'utalk-edge-profile'
if (-not (Test-Path $udd)) { New-Item -ItemType Directory $udd -Force | Out-Null }

# 1) 面板服务
if (-not (Get-NetTCPConnection -LocalPort 7788 -State Listen -ErrorAction SilentlyContinue)) {
    $cmdline = 'cd /d "' + $d + '" && set CDP_PORT=' + $port + ' && node server.mjs > server.out.log 2> server.err.log'
    Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', $cmdline -WindowStyle Hidden
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 400
        if (Get-NetTCPConnection -LocalPort 7788 -State Listen -ErrorAction SilentlyContinue) { break }
    }
}

# 2) Edge
if (-not (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)) {
    Start-Process -FilePath $edge -ArgumentList ('--remote-debugging-port=' + $port), ('--user-data-dir=' + $udd), '--use-fake-ui-for-media-stream', 'https://utalk.unipus.cn/page/homePage.html'
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 500
        if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { break }
    }
}

# 3) 面板页面
Start-Process 'http://127.0.0.1:7788'