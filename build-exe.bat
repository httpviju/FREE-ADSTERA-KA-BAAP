@echo off
setlocal
echo ================================================================
echo   Multi-Session VPN Tester - Windows .EXE Builder
echo ================================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ERROR] Node.js not found! Install Node.js LTS from https://nodejs.org/
  pause
  exit /b 1
)

echo [1/4] Installing project dependencies...
call npm install
if %errorlevel% neq 0 goto :error

echo [2/4] Installing Electron & electron-builder...
call npm install -D electron electron-builder
if %errorlevel% neq 0 goto :error

echo [3/4] Building Frontend (dist/) & Standalone Backend (desktop-server/)...
call npm run build
if %errorlevel% neq 0 goto :error
call npm run build:desktop-server
if %errorlevel% neq 0 goto :error

echo [4/4] Packaging Windows .EXE (Portable + Installer)...
call npx electron-builder --win portable nsis --config electron-builder.json
if %errorlevel% neq 0 goto :error

echo.
echo ================================================================
echo   DONE! Your .EXE files are ready inside the "release\" folder!
echo   - Portable:  release\MultiSession-VPN-Tester-Portable.exe
echo   - Installer: release\MultiSession VPN Tester Setup *.exe
echo ================================================================
pause
exit /b 0

:error
echo.
echo [FAILED] Build error occurred. Check the log above.
pause
exit /b 1
