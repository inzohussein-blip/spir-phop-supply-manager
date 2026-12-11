@echo off
rem One-time setup of the local copy on a company computer (Windows): the same app on
rem http://localhost:3000, independent of the hosted site — it keeps working if the site stops.
rem   - installs and builds the app (needs Node.js 20 or newer, and internet this one time);
rem   - adds a desktop shortcut «Spir» that opens the stations;
rem   - starts the local copy automatically when Windows starts (scripts\start-local.bat, minimised).
chcp 65001 >nul
cd /d "%~dp0\.."
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Download it from https://nodejs.org ^(LTS^) then run this file again.
  pause
  exit /b 1
)
call npm ci || goto :fail
call npm run build || goto :fail
set "APPDIR=%cd%"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$s = New-Object -ComObject WScript.Shell;" ^
  "$l = $s.CreateShortcut([Environment]::GetFolderPath('Startup') + '\Spir local.lnk');" ^
  "$l.TargetPath = '%APPDIR%\scripts\start-local.bat'; $l.WorkingDirectory = '%APPDIR%'; $l.WindowStyle = 7; $l.Save()"
> "%USERPROFILE%\Desktop\Spir.url" (
  echo [InternetShortcut]
  echo URL=http://localhost:3000/welcome
)
echo.
echo Done. The local copy starts with Windows; open «Spir» on the desktop.
echo Starting it now...
start "Spir local" /min "%APPDIR%\scripts\start-local.bat"
timeout /t 8 >nul
start "" http://localhost:3000/welcome
exit /b 0
:fail
echo Setup failed — check the internet connection and try again.
pause
exit /b 1
