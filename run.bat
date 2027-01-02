@echo off
setlocal EnableExtensions
title Mashal AI
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Install Node.js 20 or newer from https://nodejs.org
  call :maybe_pause
  exit /b 1
)

set "NODE_MAJOR="
for /f "tokens=1 delims=v." %%v in ('node -v 2^>nul') do set "NODE_MAJOR=%%v"
if not defined NODE_MAJOR (
  echo Unable to determine Node.js version. Install Node.js 20 or newer from https://nodejs.org
  call :maybe_pause
  exit /b 1
)
if %NODE_MAJOR% LSS 20 (
  echo Node.js 20 or newer is required ^(found major version %NODE_MAJOR%^). Install from https://nodejs.org
  call :maybe_pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo npm not found. Install Node.js 20 or newer from https://nodejs.org
  call :maybe_pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing dependencies...
  call npm install
  if errorlevel 1 (
    echo Dependency install failed.
    call :maybe_pause
    exit /b 1
  )
)

if not "%MASHAL_SKIP_BUILD%"=="1" (
  echo Building Mashal AI...
  call npm run build
  if errorlevel 1 (
    echo Build failed.
    call :maybe_pause
    exit /b 1
  )
)

if not defined PORT set "PORT=3000"

node -e "const http=require('http'),net=require('net'),p=Number(process.env.PORT||3000);const req=http.get({host:'127.0.0.1',port:p,path:'/api/settings',timeout:1500},res=>{res.resume();process.exit(res.statusCode===200?0:2);});req.on('timeout',()=>{req.destroy();});req.on('error',()=>{const s=net.createConnection({host:'127.0.0.1',port:p});s.setTimeout(500);s.on('connect',()=>{s.destroy();process.exit(2);});s.on('timeout',()=>{s.destroy();process.exit(1);});s.on('error',()=>process.exit(1));});"
set "PORT_CHECK=%ERRORLEVEL%"

if "%PORT_CHECK%"=="0" (
  echo Mashal AI is already running on http://localhost:%PORT%
  if not "%MASHAL_NO_BROWSER%"=="1" (
    start "" "http://localhost:%PORT%"
  )
  exit /b 0
)

if "%PORT_CHECK%"=="2" (
  echo Error: Port %PORT% is already occupied by another process.
  echo Set a different PORT environment variable ^(e.g. set PORT=3100^) or stop the conflicting process.
  call :maybe_pause
  exit /b 1
)

echo Starting Mashal AI on http://localhost:%PORT% ...
echo Keep this window open. Press Ctrl+C to stop.

if not "%MASHAL_NO_BROWSER%"=="1" (
  start "" /min powershell -NoProfile -Command "$p = [int]$env:PORT; for ($i = 0; $i -lt 30; $i++) { try { $r = Invoke-WebRequest -UseBasicParsing -Uri ('http://127.0.0.1:' + $p + '/') -TimeoutSec 1; if ($r.StatusCode -eq 200) { Start-Process ('http://localhost:' + $p); break } } catch {}; Start-Sleep -Milliseconds 500 }"
)

node server.js
set "SERVER_EXIT=%ERRORLEVEL%"
if not "%SERVER_EXIT%"=="0" (
  call :maybe_pause
)
exit /b %SERVER_EXIT%

:maybe_pause
if "%MASHAL_NONINTERACTIVE%"=="1" goto :eof
if "%CI%"=="1" goto :eof
pause
goto :eof
