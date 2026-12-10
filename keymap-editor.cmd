@echo off
rem KobitoKey keymap editor launcher: double-click to start, close this window to stop.
cd /d "%~dp0tools\keymap-editor"
where npm >nul 2>nul || (
  echo Node.js is not installed. Install it from https://nodejs.org/ and try again.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing packages for the first run...
  call npm install || (pause & exit /b 1)
)
echo Starting the editor. The browser opens automatically: http://127.0.0.1:5173
echo Close this window to stop the editor.
call npm run dev
pause
