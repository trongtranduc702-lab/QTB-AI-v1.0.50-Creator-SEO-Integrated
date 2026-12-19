@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title QTB.AI Desktop - Build
if not exist "desktop\windows\BUILD-DESKTOP-WINDOWS.ps1" (
  echo [LOI] Thieu desktop\windows\BUILD-DESKTOP-WINDOWS.ps1
  pause
  exit /b 1
)
where powershell >nul 2>&1 || (echo [LOI] Windows PowerShell khong san sang.& pause & exit /b 1)
echo [QTB.AI] Dang build desktop launcher khong hien terminal...
powershell -NoProfile -ExecutionPolicy Bypass -File "%CD%\desktop\windows\BUILD-DESKTOP-WINDOWS.ps1"
if errorlevel 1 (
  echo [LOI] Khong build duoc QTB.AI.exe. Web van co the chay binh thuong bang CHAY_WEB.bat.
  pause
  exit /b 1
)
echo [OK] QTB.AI.exe da nam o thu muc goc va shortcut da duoc tao tren Desktop.
pause
