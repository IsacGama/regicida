@echo off
setlocal DisableDelayedExpansion
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0Jogar.ps1" %*
set "result=%errorlevel%"
if not "%result%"=="0" if not defined CI pause
exit /b %result%
