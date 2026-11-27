@echo off
rem Starts AI Task Manager (builds the UI first if needed).
cd /d "%~dp0"
if not exist dist\index.html call npx vite build
start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0."
