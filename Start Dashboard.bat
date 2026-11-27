@echo off
title TrueDialog Dashboard - keep this window open
cd /d "%~dp0"
echo Starting the dashboard... keep this window open while you use it.
echo Close this window (or press Ctrl+C) to stop it.
echo.
rem open the browser 4 seconds later, once the server is up
start "" /min cmd /c "timeout /t 4 /nobreak >nul & start http://127.0.0.1:5000"
python app.py
echo.
echo The dashboard stopped. If you see an error above, send a screenshot.
pause
