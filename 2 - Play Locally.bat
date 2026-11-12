@echo off
title Crazy Tycoon World - LOCAL (press Ctrl+C to stop)
cd /d "%~dp0"
echo Open http://localhost:3001 in your browser to play.
call npm start
echo.
echo The game has stopped. You can close this window.
pause
