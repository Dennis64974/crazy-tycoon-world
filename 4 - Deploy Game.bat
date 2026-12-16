@echo off
cd /d "%~dp0"
echo Deploying Crazy Tycoon World to the live server (runs the checks first)...
call npm run deploy
echo.
pause
