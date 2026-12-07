@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js wurde nicht gefunden. Bitte von https://nodejs.org installieren ^(LTS^) und start.bat erneut starten.
  pause
  exit /b 1
)
node bridge.js
pause
