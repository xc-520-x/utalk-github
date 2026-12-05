@echo off
chcp 65001 >nul
title 启动调试用 Edge

set "PORT=9223"
if not "%~1"=="" set "PORT=%~1"

echo.
echo   启动调试用 Edge（端口 %PORT%）
echo   ====================================
echo.
echo   这个窗口开着，刷课脚本就能直接接管它，
echo   不会再每次都弹新窗口、也不用手动登录。
echo.

set "EDGE="
if exist "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" set "EDGE=C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if exist "C:\Program Files\Microsoft\Edge\Application\msedge.exe" set "EDGE=C:\Program Files\Microsoft\Edge\Application\msedge.exe"

if "%EDGE%"=="" (
    echo   [错误] 没找到 Edge，装一下：https://www.microsoft.com/edge
    pause
    exit /b 1
)

set "UDD=%LOCALAPPDATA%\utalk-edge-profile"
if not exist "%UDD%" mkdir "%UDD%"

echo   浏览器: %EDGE%
echo   数据目录: %UDD%
echo.

start "" "%EDGE%" --remote-debugging-port=%PORT% --user-data-dir="%UDD%" --use-fake-ui-for-media-stream "https://utalk.unipus.cn/page/homePage.html"

echo   已启动，等待端口就绪...
timeout /t 4 >nul

echo.
echo   === 下一步 ===
echo   1. 在刚打开的浏览器里登录 utalk（验证码登录）
echo   2. 回到面板点「接管浏览器」
echo.
echo   如果面板提示连不上，用这个端口启动服务：
echo     set CDP_PORT=%PORT% ^&^& npm start
echo.
timeout /t 2 >nul
exit /b 0
