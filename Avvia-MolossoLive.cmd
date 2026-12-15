@echo off
setlocal
cd /d "%~dp0"
where npm.cmd >nul 2>nul
if errorlevel 1 (
  echo Installa Node.js 24 LTS e riapri questo file.
  pause
  exit /b 1
)
if not exist "node_modules\expo-router\entry.js" goto setup
call npm.cmd ls --depth=0 >nul 2>&1
if not errorlevel 1 goto start
:setup
echo Installazione e verifica di MolossoLive...
call npm.cmd run setup
if errorlevel 1 goto failed
:start
call npm.cmd start
if not errorlevel 1 exit /b 0
:failed
echo Avvio interrotto. Verifica gli errori riportati sopra.
pause
exit /b 1
