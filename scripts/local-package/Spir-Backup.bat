@echo off
rem Backup of this copy's own data: the admin panel's database, its keys and its activation, into
rem data\backups\spir-local-YYYY-MM-DD-HHMM.zip (the last 10 kept). Spir-Start makes one at every start.
rem The stations' data lives in each computer's browser: back it up from the sync station's backup window.
cd /d "%~dp0data" 2>nul || (echo Nothing to back up yet. & exit /b 0)
if not exist backups mkdir backups
for /f %%d in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd-HHmm"') do set STAMP=%%d
set ITEMS=
if exist pglite set ITEMS=%ITEMS%,'pglite'
if exist .lan-hub-key set ITEMS=%ITEMS%,'.lan-hub-key'
if exist .auth-secret set ITEMS=%ITEMS%,'.auth-secret'
if exist .local-install-id set ITEMS=%ITEMS%,'.local-install-id'
if exist .local-license.json set ITEMS=%ITEMS%,'.local-license.json'
if "%ITEMS%"=="" (echo Nothing to back up yet. & exit /b 0)
powershell -NoProfile -Command "Compress-Archive -Force -Path %ITEMS:~1% -DestinationPath 'backups\spir-local-%STAMP%.zip'; Get-ChildItem backups -Filter 'spir-local-*.zip' | Sort-Object LastWriteTime -Descending | Select-Object -Skip 10 | Remove-Item"
echo Saved data\backups\spir-local-%STAMP%.zip (the last 10 are kept) - copy it to a USB disk now and then.
