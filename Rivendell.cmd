@echo off
rem Start Rivendell: builds the app, starts the server and opens it in the browser.
rem If Rivendell is already running, just opens it. Close this window to stop Rivendell.
title Rivendell
cd /d "%~dp0"
if "%PORT%"=="" set PORT=4646

curl -s -m 2 http://127.0.0.1:%PORT%/api/ping 2>nul | findstr /x rivendell >nul
if not errorlevel 1 (
  echo Rivendell is already running. Opening it...
  start "" http://127.0.0.1:%PORT%
  exit /b 0
)

where npm >nul 2>nul
if errorlevel 1 goto nonode

rem once per install: "Rivendell" shortcuts with the icon on the desktop and in the Start menu
if not exist .shortcuts-made (
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\make-shortcuts.ps1 && echo made>.shortcuts-made
)

if not exist node_modules (
  echo First start: installing dependencies, this takes a minute...
  call npm install || goto failed
)

echo Preparing Rivendell...
call npm run build >"%TEMP%\rivendell-build.log" 2>&1 || (
  type "%TEMP%\rivendell-build.log"
  goto failed
)

echo Starting Rivendell. Keep this window open while you study; close it to stop.
call npm start -- %*
goto end

:nonode
rem Rivendell runs on Node.js. Windows can install it by itself (winget); the student only says yes.
where winget >nul 2>nul
if errorlevel 1 (
  echo Rivendell needs Node.js. Download it from https://nodejs.org ^(the LTS button^), install it,
  echo then double-click Rivendell again.
  start "" https://nodejs.org
  pause
  exit /b 1
)
echo Rivendell needs Node.js, which isn't on this computer yet.
choice /m "Install it now"
if errorlevel 2 exit /b 1
winget install -e --id OpenJS.NodeJS.LTS || goto failed
echo.
echo Node.js is installed. Close this window and double-click Rivendell again to start.
pause
exit /b 0

:failed
echo.
echo Something went wrong. The messages above say what.
pause
exit /b 1

:end
pause
