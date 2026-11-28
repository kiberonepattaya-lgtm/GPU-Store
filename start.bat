@echo off
cd /d "%~dp0"
set PORT=3000
set HOST=127.0.0.1
set NODE_ENV=production
set OPEN_BROWSER=1
rem Bun берём из папки пользователя или из PATH, но НИКОГДА из папки сайта (иначе подложенный bun.exe/bun.cmd запустится вместо настоящего)
set "BUN="
if exist "%USERPROFILE%\.bun\bin\bun.exe" set "BUN=%USERPROFILE%\.bun\bin\bun.exe"
if not defined BUN for /f "delims=" %%i in ('where bun 2^>nul') do if not defined BUN if /i not "%%~dpi"=="%~dp0" set "BUN=%%i"
if not defined BUN goto nobun
chcp 65001 >nul
title GPU Store server
echo Starting GPU Store on http://localhost:%PORT% ...
echo Do not close this window while you use the site.
echo.
"%BUN%" server.ts
echo.
echo Server stopped. If this is an error, read the message above.
pause
exit /b
:nobun
echo Bun was not found. Install it from https://bun.sh and run this file again.
pause
