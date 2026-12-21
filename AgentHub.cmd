@echo off
cd /d "%~dp0"
pwsh.exe -NoProfile -File "desktop\launch.ps1"
if errorlevel 1 pause
