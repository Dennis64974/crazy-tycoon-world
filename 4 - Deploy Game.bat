@echo off
cd /d "%~dp0"
echo Step 1: backing up the live world to data\backups...
call npm run deploy -- download-save
if errorlevel 1 (
  echo.
  echo BACKUP FAILED, so nothing was deployed.
  pause
  exit /b 1
)
echo Step 2: checking and deploying Crazy Tycoon World...
call npm run deploy
echo.
pause
