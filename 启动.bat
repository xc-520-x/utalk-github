@echo off
chcp 65001 >nul
title Utalk 口语刷课

cd /d "%~dp0"

echo.
echo   Utalk 口语刷课 · 图形界面版
echo   =====================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo   [错误] 没有找到 Node.js
    echo.
    echo   请先安装：https://nodejs.org
    echo   装完重新双击本文件。
    echo.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo   首次运行，正在安装依赖，大约需要 30 秒...
    echo.
    call npm install --registry=https://registry.npmmirror.com --no-audit --no-fund
    if errorlevel 1 (
        echo.
        echo   [错误] 依赖安装失败，检查网络后重试。
        pause
        exit /b 1
    )
    echo.
)

echo   正在启动服务...
echo.
echo   =====================================
echo    浏览器会自动打开
echo    如果没有打开，手动访问：
echo    http://127.0.0.1:7788
echo   =====================================
echo.
echo   这个窗口不能关，关了服务就停了。
echo   用完按 Ctrl+C 退出。
echo.

start "" "http://127.0.0.1:7788"

node server.mjs

pause
