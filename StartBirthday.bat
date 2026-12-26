@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 24 or newer, then open this file again.
  pause
  exit /b 1
)
if not exist "node_modules\react" (
  echo Setting up the birthday website...
  call npm.cmd install
  if errorlevel 1 goto failed
)
if not exist "dist\index.html" (
  echo Building the birthday website...
  call npm.cmd run build
  if errorlevel 1 goto failed
)
node --env-file-if-exists=.env scripts/launch-local.mjs
if errorlevel 1 goto failed
exit /b 0
:failed
echo The website could not start. Check the message above.
pause
exit /b 1
