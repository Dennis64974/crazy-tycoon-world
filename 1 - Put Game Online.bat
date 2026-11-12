@echo off
title Crazy Tycoon World - ONLINE (press Ctrl+C to stop)
cd /d "%~dp0"
call npm run online
echo.
echo The game has stopped. You can close this window.
pause
