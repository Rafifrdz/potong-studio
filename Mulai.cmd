@echo off
cd /d "%~dp0"
curl.exe -fsS http://127.0.0.1:3210/projects >nul 2>nul
if errorlevel 1 (
  start "Potong" /min node server.mjs
  timeout /t 3 /nobreak >nul
)
start "" http://127.0.0.1:3210
