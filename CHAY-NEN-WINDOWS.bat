@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title QTB.AI - Chay nen

echo ==============================================
echo       QTB.AI - KHOI DONG CHAY NEN
echo ==============================================

if not exist "package.json" goto :wrong_folder
if not exist "package-lock.json" goto :wrong_folder
if not exist "template-engine\package.json" goto :wrong_folder
if not exist "template-engine\package-lock.json" goto :wrong_folder
where node >nul 2>&1 || goto :no_node
where npm >nul 2>&1 || goto :no_npm

node -e "const m=+process.versions.node.split('.')[0];if(m<18||m>=25)process.exit(1)" || goto :bad_node
node -e "JSON.parse(require('fs').readFileSync('package.json','utf8'));JSON.parse(require('fs').readFileSync('package-lock.json','utf8'));JSON.parse(require('fs').readFileSync('template-engine/package.json','utf8'));JSON.parse(require('fs').readFileSync('template-engine/package-lock.json','utf8'))" || goto :bad_package

if not exist "node_modules\express\package.json" call :install_web
if errorlevel 1 goto :install_error
if not exist "template-engine\node_modules\@remotion\renderer\package.json" call :install_creator
if errorlevel 1 goto :creator_install_error

call npm run doctor
if errorlevel 1 (
  echo [QTB.AI] Thu vien thieu hoac sai phien ban. Dang cai lai sach...
  call :install_web
  if errorlevel 1 goto :install_error
  call :install_creator
  if errorlevel 1 goto :creator_install_error
  call npm run doctor
  if errorlevel 1 goto :doctor_error
)

call npm run start:bg
if errorlevel 1 goto :start_error

echo.
echo [OK] Web dang chay tai http://localhost:3000
echo [OK] Creator template engine da san sang de render mau that.
echo [OK] Ban co the dong cua so nay; worker van xu ly khi dong trinh duyet.
echo [LUU Y] Tat may se tam dung job. Mo lai file nay de khoi phuc.
echo.
pause
exit /b 0

:install_web
echo [QTB.AI] Dang cai thu vien web...
call npm ci --no-audit --no-fund
if not errorlevel 1 exit /b 0
call npm ci --no-audit --no-fund --registry=https://registry.npmjs.org
exit /b %errorlevel%

:install_creator
echo [QTB.AI] Dang cai Remotion + Creator template engine...
call npm --prefix template-engine ci --no-audit --no-fund
if not errorlevel 1 exit /b 0
call npm --prefix template-engine ci --no-audit --no-fund --registry=https://registry.npmjs.org
exit /b %errorlevel%

:wrong_folder
echo [LOI] Thieu package.json/package-lock.json hoac template-engine.
echo       %CD%
echo.
echo Hay giai nen TOAN BO file ZIP, sau do chay file BAT nam cung cap voi package.json.
goto :end_error
:no_node
echo [LOI] Chua cai Node.js. Hay cai Node.js 18-24.
goto :end_error
:no_npm
echo [LOI] Khong tim thay npm. Hay cai lai Node.js kem npm.
goto :end_error
:bad_node
echo [LOI] Phien ban Node.js khong hop le. Chi dung Node 18 den 24.
node -v
goto :end_error
:bad_package
echo [LOI] package.json hoac package-lock.json sai dinh dang.
goto :end_error
:install_error
echo [LOI] npm ci cho web that bai.
echo [GOI Y] Kiem tra mang, proxy, antivirus; sau do chay CAI-DAT-WINDOWS.bat.
goto :end_error
:creator_install_error
echo [LOI] npm ci cho Creator/Remotion that bai.
echo [GOI Y] Chay CAI-DAT-WINDOWS.bat va dam bao may co Internet.
goto :end_error
:doctor_error
echo [LOI] Kiem tra moi truong that bai. Xem thong bao phia tren.
goto :end_error
:start_error
echo [LOI] Khong khoi dong duoc server nen. Chay XEM-LOG-WINDOWS.bat de xem log.
goto :end_error
:end_error
pause
exit /b 1
