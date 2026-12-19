@echo off
title Gemini Coding Studio
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js ^>= 22 gerekli! https://nodejs.org
  pause
  exit /b 1
)
node "%~dp0studio-app\server.mjs" --open
pause
