@echo off
cd /d "%~dp0"
title Dagelijks - Dutch Learner
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js was not found on PATH. Install Node.js, then run this file again.
  pause
  exit /b 1
)
start "" /B node server.js
timeout /t 2 /nobreak >nul
start "" "http://localhost:4173"
echo.
echo Keep this window open while using Dagelijks. Press Ctrl+C here to stop the server.
pause
