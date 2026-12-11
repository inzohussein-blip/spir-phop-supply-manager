@echo off
chcp 65001 >nul
rem Spir Supply Manager - the company's local copy (no internet needed).
rem Runs the stations and the admin panel on this computer: http://localhost:3000
rem The company's other computers open http://<this computer's address>:3000 and sync with the key shown below.
rem Its data is in the "data" folder beside this file: keep it when putting in a newer copy.
cd /d "%~dp0"
set "ROOT=%~dp0"
set "NODE=%ROOT%node\node.exe"
if not exist data mkdir data
if not exist data\.lan-hub-key "%NODE%" -e "console.log(require('crypto').randomBytes(9).toString('base64url'))" > data\.lan-hub-key
if not exist data\.auth-secret "%NODE%" -e "console.log(require('crypto').randomBytes(32).toString('hex'))" > data\.auth-secret
set /p LAN_HUB_KEY=<data\.lan-hub-key
set /p AUTH_SECRET=<data\.auth-secret
rem The full admin panel is not used (only the stations): its pages lead back to /welcome. ADMIN_PANEL_OPEN=1 opens it.
if "%ADMIN_PANEL_OPEN%"=="" set ADMIN_PANEL_OPEN=0
set "PGLITE_DATA_DIR=%ROOT%data\pglite"
set "LOCAL_LICENSE_DIR=%ROOT%data"
if "%PORT%"=="" set PORT=3000
set HOSTNAME=0.0.0.0
set NODE_ENV=production
rem The admin panel's database: checked before starting. A damaged one (a power cut while writing) is
rem replaced by the latest backup, the damaged folder kept beside it; then backed up (the last 10 kept).
if not exist data\pglite goto :dbok
"%NODE%" app\check-local-db.mjs "%PGLITE_DATA_DIR%"
if not errorlevel 1 goto :dbbackup
powershell -NoProfile -Command "$z = Get-ChildItem data\backups -Filter 'spir-local-*.zip' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1; if (-not $z) { exit 1 }; Rename-Item data\pglite ('pglite.damaged-' + (Get-Date -Format yyyy-MM-dd-HHmm)); Expand-Archive -Force $z.FullName -DestinationPath data\restore-tmp; Move-Item data\restore-tmp\pglite data\pglite; Remove-Item -Recurse -Force data\restore-tmp; Write-Host ('Restored the database from ' + $z.Name)"
if errorlevel 1 (
  echo The database is damaged and there is no backup in data\backups - contact support before going on.
  pause
  exit /b 1
)
:dbbackup
call "%ROOT%Spir-Backup.bat"
:dbok
echo.
echo   Spir Supply Manager:  http://localhost:%PORT%/welcome
echo   Local network hub key: %LAN_HUB_KEY%
echo   Keep this window open (minimise it). Closing it stops the copy.
echo.
if /i not "%1"=="--quiet" start "" cmd /c "timeout /t 6 >nul & start http://localhost:%PORT%/welcome#hub=%LAN_HUB_KEY%"
"%NODE%" app\server.js
