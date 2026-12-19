@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo ==============================================
echo   QTB.AI v8.60.2 - KIEM TRA THU MUC GOC
echo ==============================================
echo Thu muc hien tai: %CD%
echo.
if not exist "package.json" (
  echo [LOI] Khong tim thay package.json tai thu muc nay.
  echo Hay giai nen TOAN BO ZIP v8.60.2 roi chay lai file nay.
  pause
  exit /b 1
)
if not exist "package-lock.json" (
  echo [LOI] Khong tim thay package-lock.json.
  pause
  exit /b 1
)
node scripts\check-package-v862.js
if errorlevel 1 (
  pause
  exit /b 1
)
echo.
echo [OK] Ban dang o DUNG thu muc goc. Co the chay:
echo      npm install
echo      npm start
echo.
echo Hoac chay CAI-DAT-WINDOWS.bat de cai dat tu dong.
pause
