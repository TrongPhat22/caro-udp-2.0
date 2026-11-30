@echo off
cd /d "%~dp0"
echo ==== UDP Tic-Tac-Toe: Windows Client ====
where node >nul 2>&1
if errorlevel 1 (
  echo ERROR: Chua cai Node.js. Tai tu https://nodejs.org/
  pause
  exit /b 1
)
call npm run client
pause
