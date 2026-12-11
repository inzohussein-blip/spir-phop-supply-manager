@echo off
rem Backup of the local copy's own data (Windows): the admin panel's database (.pglite-data) and the
rem keys made by start-local (.lan-hub-key, .auth-secret), into backups\spir-local-YYYY-MM-DD-HHMM.zip —
rem the last 10 are kept. start-local makes one at every start (after checking the database opens).
rem The stations' data lives in each computer's browser: back it up from the sync station's backup window.
cd /d "%~dp0\.."
if not exist backups mkdir backups
for /f %%d in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd-HHmm"') do set STAMP=%%d
set ITEMS=
if exist .pglite-data set ITEMS=%ITEMS%,'.pglite-data'
if exist .lan-hub-key set ITEMS=%ITEMS%,'.lan-hub-key'
if exist .auth-secret set ITEMS=%ITEMS%,'.auth-secret'
if "%ITEMS%"=="" (echo Nothing to back up yet. & exit /b 0)
powershell -NoProfile -Command "Compress-Archive -Force -Path %ITEMS:~1% -DestinationPath 'backups\spir-local-%STAMP%.zip'; Get-ChildItem backups -Filter 'spir-local-*.zip' | Sort-Object LastWriteTime -Descending | Select-Object -Skip 10 | Remove-Item"
echo Saved backups\spir-local-%STAMP%.zip (the last 10 are kept) - copy the backups folder to a USB disk now and then.
