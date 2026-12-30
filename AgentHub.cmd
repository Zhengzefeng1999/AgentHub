@echo off
cd /d "%~dp0"
set "PS_EXE=%ProgramFiles%\PowerShell\7\pwsh.exe"
if exist "%PS_EXE%" (
  "%PS_EXE%" -NoProfile -File "desktop\launch.ps1" %*
) else (
  where pwsh.exe >nul 2>&1 && (
    pwsh.exe -NoProfile -File "desktop\launch.ps1" %*
  ) || (
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File "desktop\launch.ps1" %*
  )
)
if errorlevel 1 pause
