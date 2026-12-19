@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title QTB.AI v8.00 - Build Distribution
set "CHANNEL=stable"
if /I "%~1"=="beta" set "CHANNEL=beta"
if "%QTB_RELEASE_BASE_URL%"=="" set "QTB_RELEASE_BASE_URL=https://downloads.example.invalid/qtb-ai/"
powershell -NoProfile -ExecutionPolicy Bypass -File "%CD%\desktop\windows\BUILD-DISTRIBUTION-WINDOWS.ps1" -Root "%CD%" -Channel "%CHANNEL%" -BaseUrl "%QTB_RELEASE_BASE_URL%"
if errorlevel 1 (
  echo [LOI] Khong tao duoc release distribution.
  pause
  exit /b 1
)
echo [OK] Xem release\dist\
pause
