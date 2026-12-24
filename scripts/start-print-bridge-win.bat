@echo off
cd /d "%~dp0\.."
echo Starting WebRajya TVS LP 46 Dlite Print Bridge on http://localhost:4646 ...
node scripts/label-print-bridge.mjs
pause
