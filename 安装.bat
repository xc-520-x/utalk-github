@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion
title Utalk 刷课 · 一键安装

cd /d "%~dp0"

echo.
echo  ╔════════════════════════════════════════╗
echo  ║   Utalk 口语刷课 · 一键安装            ║
echo  ╚════════════════════════════════════════╝
echo.

REM ═══════════ 1. 检查 Node ═══════════
echo [1/5] 检查 Node.js...
where node >nul 2>nul
if errorlevel 1 (
    echo.
    echo   [失败] 没有找到 Node.js
    echo.
    echo   请先安装：https://nodejs.org/zh-cn
    echo   下载 LTS 版本，一路下一步即可。
    echo   装完重新双击本文件。
    echo.
    pause
    exit /b 1
)
for /f "tokens=*" %%v in ('node -v') do set NODEVER=%%v
echo   OK  Node !NODEVER!

REM ═══════════ 2. 检查 Edge ═══════════
echo.
echo [2/5] 检查 Microsoft Edge...
set "EDGE=C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if not exist "!EDGE!" set "EDGE=C:\Program Files\Microsoft\Edge\Application\msedge.exe"
if not exist "!EDGE!" (
    echo.
    echo   [失败] 没有找到 Microsoft Edge
    echo.
    echo   请先安装：https://www.microsoft.com/edge
    echo.
    pause
    exit /b 1
)
echo   OK  !EDGE!

REM ═══════════ 3. 装依赖 ═══════════
echo.
echo [3/5] 安装依赖（首次需要 1-3 分钟）...
if exist "node_modules\playwright-core" if exist "node_modules\express" (
    echo   已安装，跳过
) else (
    call npm install --registry=https://registry.npmmirror.com --no-audit --no-fund
    if errorlevel 1 (
        echo.
        echo   镜像源失败，改用官方源重试...
        call npm install --no-audit --no-fund
        if errorlevel 1 (
            echo.
            echo   [失败] 依赖安装失败
            echo   检查网络后重试，或者挂上代理。
            echo.
            pause
            exit /b 1
        )
    )
    if not exist "node_modules\playwright-core" (
        echo   [失败] playwright-core 没装上
        pause
        exit /b 1
    )
    echo   OK  依赖已安装
)

REM ═══════════ 4. 起 Edge ═══════════
echo.
echo [4/5] 启动浏览器（调试端口 9223）...
set "UDD=%LOCALAPPDATA%\utalk-edge-profile"
if not exist "!UDD!" mkdir "!UDD!"

curl -s -m 3 http://127.0.0.1:9223/json/version >nul 2>nul
if not errorlevel 1 (
    echo   端口 9223 已就绪，复用现有浏览器
) else (
    start "" "!EDGE!" --remote-debugging-port=9223 --user-data-dir="!UDD!" --use-fake-ui-for-media-stream "https://utalk.unipus.cn/page/homePage.html"
    echo   等待浏览器就绪...
    set READY=0
    for /l %%i in (1,1,15) do (
        if !READY!==0 (
            timeout /t 1 >nul
            curl -s -m 2 http://127.0.0.1:9223/json/version >nul 2>nul
            if not errorlevel 1 set READY=1
        )
    )
    if !READY!==0 (
        echo.
        echo   [警告] 9223 端口没起来
        echo   可能端口被占用，改用 9224：
        echo     启动Edge.bat 9224
        echo     然后 set CDP_PORT=9224 ^&^& npm start
        echo.
        pause
        exit /b 1
    )
    echo   OK  浏览器已启动
)

REM ═══════════ 5. 起面板 ═══════════
echo.
echo [5/5] 启动面板服务...
set "RUNNING=0"
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":7788" ^| findstr "LISTENING"') do set RUNNING=1

if "!RUNNING!"=="1" (
    echo   7788 已刚运行，直接打开
) else (
    start "Utalk面板" /min cmd /c "cd /d "%~dp0" && set CDP_PORT=9223 && node server.mjs"
    timeout /t 5 >nul
    curl -s -m 3 http://127.0.0.1:7788/api/state >nul 2>nul
    if errorlevel 1 (
        echo.
        echo   [失败] 面板没起来
        echo   手动跑一次看报错：  set CDP_PORT=9223 ^&^& node server.mjs
        echo.
        pause
        exit /b 1
    )
    echo   OK  面板已启动
)

REM ═══════════ 完成 ═══════════
echo.
echo  ╔════════════════════════════════════════╗
echo  ║   安装完成                             ║
echo  ╚════════════════════════════════════════╝
echo.
echo   面板地址: http://127.0.0.1:7788
echo.
echo   接下来做两件事：
echo     1. 刚刚弹出的 Edge 窗口里用「验证码登录」登进 utalk
echo     2. 回面板点「接管已开的浏览器」，然后点「开始刷课」
echo.
echo   正刚打开面板...
timeout /t 2 >nul
start "" "http://127.0.0.1:7788"

echo.
echo   这个窗口可以关了，面板服务刚后台跑。
echo.
pause
