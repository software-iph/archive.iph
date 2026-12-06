@echo off
rem Starts the Board mail archive: server (port 3002) and website (port 5175).
cd /d "%~dp0"
start "Archive server" cmd /k "cd /d "%~dp0server" && npm run dev"
start "Archive website" cmd /k "cd /d "%~dp0client" && npm run dev"
timeout /t 6 /nobreak >nul
start "" http://localhost:5175
