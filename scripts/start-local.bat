@echo off
rem Runs Spir Supply Manager on one of the company's own computers (Windows), no internet needed:
rem the admin panel and the stations, and the company's local network hub (see scripts/start-local.sh).
cd /d "%~dp0\.."
rem The full admin panel is not used (only the stations): shown as «قريباً», its pages lead back to
rem /welcome. Set ADMIN_PANEL_OPEN=1 before starting to open it again. The API routes are not affected.
if "%ADMIN_PANEL_OPEN%"=="" set ADMIN_PANEL_OPEN=0
if not exist node_modules call npm ci
rem Built again when the copy was built with another panel setting (the welcome page's card is fixed at
rem build time): a copy built before ADMIN_PANEL_OPEN was set here takes «قريباً» at its next start.
set "BUILT_WITH=panel=%ADMIN_PANEL_OPEN%"
set "BUILT_NOW="
if exist .next\.local-build-env set /p BUILT_NOW=<.next\.local-build-env
if not exist .next\BUILD_ID goto :build
if not "%BUILT_NOW%"=="%BUILT_WITH%" goto :build
goto :built
:build
call npm run build
if not errorlevel 1 (echo %BUILT_WITH%)>.next\.local-build-env
:built
if not exist .lan-hub-key node -e "console.log(require('crypto').randomBytes(9).toString('base64url'))" > .lan-hub-key
if not exist .auth-secret node -e "console.log(require('crypto').randomBytes(32).toString('hex'))" > .auth-secret
set /p LAN_HUB_KEY=<.lan-hub-key
if "%AUTH_SECRET%"=="" set /p AUTH_SECRET=<.auth-secret
if "%PGLITE_DATA_DIR%"=="" set PGLITE_DATA_DIR=%cd%\.pglite-data
rem The local admin panel's database: checked before starting. A damaged one (the program killed while
rem writing, a power cut) is replaced by the latest backup, the damaged folder kept beside it; then it
rem is backed up at every start (the last 10 kept, in backups\).
if not exist .pglite-data goto :dbok
node scripts\check-local-db.mjs .pglite-data
if not errorlevel 1 goto :dbbackup
powershell -NoProfile -Command "$z = Get-ChildItem backups -Filter 'spir-local-*.zip' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1; if (-not $z) { exit 1 }; Rename-Item .pglite-data ('.pglite-data.damaged-' + (Get-Date -Format yyyy-MM-dd-HHmm)); Expand-Archive -Force $z.FullName -DestinationPath restore-tmp; Move-Item restore-tmp\.pglite-data .pglite-data; Remove-Item -Recurse -Force restore-tmp; Write-Host ('Restored the local database from ' + $z.Name)"
if errorlevel 1 (
  echo The local database is damaged and there is no backup in backups\ - contact support before going on.
  pause
  exit /b 1
)
:dbbackup
call "%~dp0backup-local.bat"
:dbok
echo Local network hub key: %LAN_HUB_KEY%
if "%PORT%"=="" set PORT=3000
npx next start -H 0.0.0.0 -p %PORT%
