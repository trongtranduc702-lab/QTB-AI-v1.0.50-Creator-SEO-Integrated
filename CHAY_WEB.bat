@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title QTB.AI
if not exist "package.json" (echo [LOI] Khong tim thay package.json. Hay chay file trong thu muc du an.& pause & exit /b 1)
where node >nul 2>&1 || (echo [LOI] Chua cai Node.js 18-24.& pause & exit /b 1)
where npm >nul 2>&1 || (echo [LOI] Khong tim thay npm.& pause & exit /b 1)
if not exist "node_modules\express\package.json" call :install_web
if errorlevel 1 goto :install_error
if not exist "template-engine\node_modules\@remotion\renderer\package.json" call :install_creator
if errorlevel 1 goto :creator_install_error
call npm run doctor
if errorlevel 1 (echo [LOI] Moi truong chua san sang. Chay CAI-DAT-WINDOWS.bat.& pause & exit /b 1)
call npm start
pause
exit /b 0

:install_web
call npm ci --no-audit --no-fund
if not errorlevel 1 exit /b 0
call npm ci --no-audit --no-fund --registry=https://registry.npmjs.org
exit /b %errorlevel%

:install_creator
call npm --prefix template-engine ci --no-audit --no-fund
if not errorlevel 1 exit /b 0
call npm --prefix template-engine ci --no-audit --no-fund --registry=https://registry.npmjs.org
exit /b %errorlevel%

:install_error
echo [LOI] Khong cai duoc thu vien web.
pause
exit /b 1

:creator_install_error
echo [LOI] Khong cai duoc Remotion/Creator template engine.
echo [GOI Y] Chay CAI-DAT-WINDOWS.bat de cai lai day du.
pause
exit /b 1
