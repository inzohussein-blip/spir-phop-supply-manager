@echo off
chcp 65001 >nul
rem One-time setup: a desktop shortcut «Spir» that opens the stations, and the copy starting by itself
rem (minimised) whenever Windows starts. No internet needed.
cd /d "%~dp0"
set "ROOT=%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$s = New-Object -ComObject WScript.Shell;" ^
  "$l = $s.CreateShortcut([Environment]::GetFolderPath('Startup') + '\Spir local.lnk');" ^
  "$l.TargetPath = '%ROOT%Spir-Start.bat'; $l.Arguments = '--quiet'; $l.WorkingDirectory = '%ROOT%'; $l.WindowStyle = 7; $l.Save()"
> "%USERPROFILE%\Desktop\Spir.url" (
  echo [InternetShortcut]
  echo URL=http://localhost:3000/welcome
)
echo Done: «Spir» is on the desktop, and the copy starts with Windows. Starting it now...
start "Spir local" /min "%ROOT%Spir-Start.bat"
