@echo off
title Sivarathri Creative Space - WhatsApp
cd /d "%~dp0"

node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)" 2>nul
if errorlevel 1 (
  echo Node.js 22.13 or newer is needed. Install the LTS version from https://nodejs.org
  echo Then double-click this file again.
  pause
  exit /b 1
)

if not exist ".env.local" copy ".env.example" ".env.local" >nul

if not exist "node_modules\next" (
  echo Installing. The first time takes a few minutes...
  call npm install --no-audit --no-fund
  if errorlevel 1 goto failed
)
set "NEEDS_BUILD="
if not exist ".next\BUILD_ID" set "NEEDS_BUILD=1"
rem After an update, the version file differs from the one saved with the last build.
fc "app-version.txt" ".next\built-version.txt" >nul 2>&1 || set "NEEDS_BUILD=1"
if defined NEEDS_BUILD (
  echo Preparing the app...
  call npm run build
  if errorlevel 1 goto failed
  copy /y "app-version.txt" ".next\built-version.txt" >nul
)

echo.
echo Login page: http://localhost:8021
echo Keep this window open. Closing it stops the app.
echo.
start "" /b cmd /c "ping -n 8 127.0.0.1 >nul & start http://localhost:8021"
rem Only this computer can open the app.
call npm start -- -H 127.0.0.1
pause
exit /b 0

:failed
echo.
echo Setup did not finish. Send a picture of the error shown above.
pause
exit /b 1
