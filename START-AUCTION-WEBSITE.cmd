@echo off
cd /d "%~dp0"
title Auction Website

echo ==========================================
echo   Starting Auction Website
echo ==========================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js was not found.
  echo Please install Node.js from https://nodejs.org/
  echo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing dependencies - first run only...
  echo.
  call npm install
  if errorlevel 1 (
    echo.
    echo ERROR: Dependency install failed.
    pause
    exit /b 1
  )
  echo.
)

netstat -ano | findstr /R /C:":3000 .*LISTENING" >nul 2>nul
if not errorlevel 1 (
  echo Server is already running.
  echo Opening http://localhost:3000 ...
  start "" http://localhost:3000
  echo.
  echo You can close this window.
  pause
  exit /b 0
)

echo Starting server...
echo The website will open at: http://localhost:3000
echo Keep this window open while using the app.
echo.

start "" http://localhost:3000
call npm run dev

echo.
echo Server stopped.
pause
