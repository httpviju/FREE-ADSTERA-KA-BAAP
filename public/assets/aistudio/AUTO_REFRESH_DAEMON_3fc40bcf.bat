@echo off
title Auto Proxy Fetcher Daemon (Runs every 10 mins)
color 0B
cls
echo ========================================================
echo   Auto Proxy Daemon Active (stormsia/proxy-list)
echo   Updating proxies every 10 minutes automatically...
echo   Keep this window open or minimize it.
echo ========================================================
echo.
python "%~dp0fetch_proxies.py" --loop 600
pause
