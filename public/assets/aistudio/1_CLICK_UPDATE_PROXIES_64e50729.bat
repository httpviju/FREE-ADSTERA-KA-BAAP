@echo off
title 1-Click Proxy Updater (stormsia/proxy-list)
color 0A
cls
echo ========================================================
echo   Updating Fresh Live Proxies from stormsia/proxy-list
echo ========================================================
echo.
python "%~dp0fetch_proxies.py"
echo.
echo ========================================================
echo   Proxies updated! Press any key to close this window.
echo ========================================================
pause >nul
