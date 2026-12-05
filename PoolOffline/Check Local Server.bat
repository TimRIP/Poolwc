@echo off
cd /d "%~dp0"
where py >nul 2>nul
if %ERRORLEVEL% EQU 0 (
  py check_local_server.py
) else (
  python check_local_server.py
)
pause
