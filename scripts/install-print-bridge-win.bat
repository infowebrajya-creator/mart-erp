@echo off
setlocal
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo Node.js is not installed. Opening https://nodejs.org/ ...
  start https://nodejs.org/
  pause
  exit /b 1
)

set "BRIDGE_JS=%~dp0label-print-bridge.mjs"
set "STARTUP_VBS=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\WebRajyaPrintBridge.vbs"

(
  echo Set WshShell = CreateObject^("WScript.Shell"^)
  echo WshShell.Run "node """ ^& "%BRIDGE_JS%" ^& """", 0, False
) > "%STARTUP_VBS%"

wscript.exe "%STARTUP_VBS%"

echo.
echo [OK] WebRajya Print Bridge installed to Windows Startup and started silently!
echo Listening on http://localhost:4646
echo Make sure your TVS LP 46 Dlite printer is Shared in Windows Printer Properties.
pause
