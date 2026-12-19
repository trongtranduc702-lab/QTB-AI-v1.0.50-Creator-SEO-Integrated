@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title QTB.AI v8.00 - Production Validation
powershell -NoProfile -ExecutionPolicy Bypass -File "%CD%\desktop\windows\PRODUCTION-VALIDATION-WINDOWS.ps1" -Root "%CD%" -Full
if errorlevel 1 (
  echo [LOI] Production Validation FAIL. Xem docs\PRODUCTION-VALIDATION-WINDOWS-LAST.json
  pause
  exit /b 1
)
echo [OK] Production Validation PASS.
pause
