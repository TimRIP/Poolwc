@echo off
cd /d "%~dp0"
echo.
echo  POOL OFFLINE - LOCAL TEST SERVER
 echo  Using NEW address: http://localhost:8773/
echo.
where py >nul 2>nul
if %ERRORLEVEL% EQU 0 (
   py serve_pool.py
) else (
   python serve_pool.py
)
echo.
echo Server stopped or failed. Check whether port 8773 is already in use.
pause
