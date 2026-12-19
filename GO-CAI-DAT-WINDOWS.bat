@echo off
setlocal
cd /d "%~dp0"
echo QTB.AI v7.00 LTS - Go cai dat
choice /M "Ban muon go app QTB.AI (giu du lieu project)"
if errorlevel 2 exit /b 0
powershell -NoProfile -ExecutionPolicy Bypass -File "%CD%\desktop\windows\UNINSTALL-QTB-AI-WINDOWS.ps1"
pause
