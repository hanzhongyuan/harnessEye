@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "RUNTIME=%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin"
if exist "%RUNTIME%\node.exe" set "PATH=%RUNTIME%;%PATH%"
node.exe cli\check-node.mjs
if errorlevel 1 (
  echo Please install Node.js 24.22.3 or later in the 24.x line with npm.
  goto failed
)
if not exist "node_modules\@deepseek-ai\dsh-session\package.json" (
  echo Installing dependencies from package-lock.json ...
  call npm.cmd ci --ignore-scripts --no-audit --no-fund
  if errorlevel 1 goto failed
)
if not exist "dist\index.html" (
  node.exe node_modules\vite\bin\vite.js build
  if errorlevel 1 goto failed
)
node.exe cli\start.mjs %*
if errorlevel 1 goto failed
exit /b 0

:failed
echo Unable to start harnessEye. See the message above.
if "%~1"=="--check" exit /b 1
pause
exit /b 1
