@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title QTB.AI - Cai dat

if not exist "package.json" (
  echo [LOI] Khong tim thay package.json trong %CD%
  echo Hay giai nen TOAN BO file ZIP va chay file nay trong thu muc du an.
  pause
  exit /b 1
)
if not exist "package-lock.json" (
  echo [LOI] Khong tim thay package-lock.json.
  pause
  exit /b 1
)
if not exist "template-engine\package.json" (
  echo [LOI] Thieu template-engine\package.json. Creator se khong render duoc template.
  pause
  exit /b 1
)
if not exist "template-engine\package-lock.json" (
  echo [LOI] Thieu template-engine\package-lock.json.
  pause
  exit /b 1
)
where node >nul 2>&1 || (echo [LOI] Hay cai Node.js 18-24.& pause & exit /b 1)
where npm >nul 2>&1 || (echo [LOI] Khong tim thay npm.& pause & exit /b 1)

echo [PRECHECK] Dang kiem tra package.json + package-lock.json...
node scripts\check-package-v862.js
if errorlevel 1 (echo [LOI] Package manifest khong hop le. Khong chay npm ci de tranh loi kho hieu.& pause & exit /b 1)

node -e "const m=+process.versions.node.split('.')[0];if(m<18||m>=25)process.exit(1)" || (echo [LOI] Chi dung Node 18 den 24.& node -v & pause & exit /b 1)

echo [1/4] Dang cai thu vien web theo package-lock.json...
if exist node_modules rmdir /s /q node_modules
call npm cache verify
call npm ci --no-audit --no-fund
if errorlevel 1 (
  echo [QTB.AI] Dang thu registry npm chinh thuc cho web...
  call npm ci --no-audit --no-fund --registry=https://registry.npmjs.org
)
if errorlevel 1 (echo [LOI] Cai thu vien web that bai. Kiem tra mang, proxy hoac antivirus.& pause & exit /b 1)

echo [2/4] Dang cai Remotion + Creator template engine...
if exist "template-engine\node_modules" rmdir /s /q "template-engine\node_modules"
call npm --prefix template-engine ci --no-audit --no-fund
if errorlevel 1 (
  echo [QTB.AI] Dang thu registry npm chinh thuc cho Creator...
  call npm --prefix template-engine ci --no-audit --no-fund --registry=https://registry.npmjs.org
)
if errorlevel 1 (echo [LOI] Cai Creator template engine that bai. Kiem tra mang, proxy hoac antivirus.& pause & exit /b 1)

echo [3/4] Dang dam bao co browser de Remotion render template...
if not exist "%PROGRAMFILES%\Google\Chrome\Application\chrome.exe" if not exist "%PROGRAMFILES%\Microsoft\Edge\Application\msedge.exe" (
  pushd template-engine
  call npx playwright install chromium
  if errorlevel 1 (
    popd
    echo [CANH BAO] Khong tai duoc Playwright Chromium. Neu may da co Chrome/Edge o vi tri khac, Preflight tren web se tu phat hien.
  ) else (
    popd
  )
)

echo [4/4] Dang kiem tra web + Creator Render Center...
call npm run doctor
if errorlevel 1 (echo [LOI] Thu vien van chua dung. Xem thong bao phia tren.& pause & exit /b 1)
call npm run creator:template:check
if errorlevel 1 (echo [LOI] Template catalog/preview khong hop le.& pause & exit /b 1)
call npm run creator:v330:check
if errorlevel 1 (echo [LOI] Creator Render Center nen tang khong hop le.& pause & exit /b 1)
call npm run creator:v400:check
if errorlevel 1 (echo [LOI] Creator Complete v4 compatibility khong hop le.& pause & exit /b 1)
call npm run creator:v410:check
if errorlevel 1 (echo [LOI] AI Scene Director v4.10 khong hop le.& pause & exit /b 1)
call npm run creator:v410:test
if errorlevel 1 (echo [LOI] AI Scene Director v4.10 test that bai.& pause & exit /b 1)
call npm run creator:v450:check
if errorlevel 1 (echo [LOI] Creator Production Suite v4.50 khong hop le.& pause & exit /b 1)
call npm run creator:v450:worker-test
if errorlevel 1 goto :fail
call npm run creator:v500:check
if errorlevel 1 goto :fail
node scripts/test-creator-v500.js
if errorlevel 1 (echo [LOI] Creator v5.00 functional test that bai.& pause & exit /b 1)
call npm run check:platform-v530
if errorlevel 1 (echo [LOI] Workspace / Template Manager / Public API / Webhook v5.30 khong hop le.& pause & exit /b 1)
call npm run test:platform-v530
if errorlevel 1 (echo [LOI] Platform v5.30 functional test that bai.& pause & exit /b 1)
call npm run check:platform-v600
if errorlevel 1 (echo [LOI] Enterprise Control Center v6.00 khong hop le.& pause & exit /b 1)
call npm run test:platform-v600
if errorlevel 1 (echo [LOI] Platform v6.00 functional test that bai.& pause & exit /b 1)
call npm run check:platform-v620
if errorlevel 1 (echo [LOI] Onboarding / Self-Healing v6.20 khong hop le.& pause & exit /b 1)
call npm run test:platform-v620
if errorlevel 1 (echo [LOI] Platform v6.20 functional test that bai.& pause & exit /b 1)
call npm run creator:v630:check
if errorlevel 1 (echo [LOI] Creator AI Copilot v6.30 khong hop le.& pause & exit /b 1)
call npm run creator:v630:test
if errorlevel 1 (echo [LOI] Creator AI Copilot v6.30 functional test that bai.& pause & exit /b 1)
call npm run creator:v650:check
if errorlevel 1 (echo [LOI] Quality Gate / Desktop v6.50 static integration that bai.& pause & exit /b 1)
call npm run creator:v640:test
if errorlevel 1 (echo [LOI] Quality Gate v6.40 functional test that bai.& pause & exit /b 1)
call npm run check:platform-v700
if errorlevel 1 (echo [LOI] Release Manager / Publish Center / LTS v7.00 static integration that bai.& pause & exit /b 1)
call npm run test:platform-v700
if errorlevel 1 (echo [LOI] QTB.AI v7.00 LTS functional test that bai.& pause & exit /b 1)
call npm run check:platform-v720
if errorlevel 1 (echo [LOI] Production Validation / Distribution v7.20 static integration that bai.& pause & exit /b 1)
call npm run test:platform-v720
if errorlevel 1 (echo [LOI] Production Validation / Distribution v7.20 functional test that bai.& pause & exit /b 1)
call npm run check:platform-v800
if errorlevel 1 (echo [LOI] Public Release v8.00 static integration that bai.& pause & exit /b 1)
call npm run test:platform-v800
if errorlevel 1 (echo [LOI] Public Release v8.00 functional test that bai.& pause & exit /b 1)
call npm run check:platform-v850
if errorlevel 1 (echo [LOI] Content Automation v8.50 static integration that bai.& pause & exit /b 1)
call npm run test:platform-v850
if errorlevel 1 (echo [LOI] Content Automation v8.50 functional test that bai.& pause & exit /b 1)
call npm run check:platform-v860
if errorlevel 1 (echo [LOI] AI Economy v8.60 static integration that bai.& pause & exit /b 1)
call npm run test:platform-v860
if errorlevel 1 (echo [LOI] AI Economy v8.60 functional test that bai.& pause & exit /b 1)
call npm run test:ai-router-v860
if errorlevel 1 (echo [LOI] AI Router v8.60 job/refund test that bai.& pause & exit /b 1)
call npm run production:validate
if errorlevel 1 (echo [LOI] Production validation quick that bai.& pause & exit /b 1)

echo [QTB.AI] Dang thu build QTB.AI.exe Desktop launcher...
powershell -NoProfile -ExecutionPolicy Bypass -File "%CD%\desktop\windows\BUILD-DESKTOP-WINDOWS.ps1"
if errorlevel 1 (
  echo [CANH BAO] Desktop launcher chua build duoc. Web mode van dung binh thuong; co the chay CAI-DAT-DESKTOP-WINDOWS.bat sau.
)

echo [OK] Cai dat hoan tat. Creator co AI Scene Director, Asset Engine, Timeline, Voice/Subtitles, Render Queue, Workspace Collaboration, Template Manager, Public API, Webhooks, Self-Healing, Zero-Setup Wizard, AI Copilot, AI Quality Gate, Publish Center, Release Manager, LTS Recovery, Production Validation v7.10, Release Distribution v7.20, Privacy Telemetry, Marketplace Lifecycle, Realtime Collaboration, Public Release Gate v8.00, Brand Kit, Campaign Studio, Localization, Content Calendar, Creator Growth Autopilot v8.50, QTB Credits, BYOK, Smart Cost AI Router v8.60, Windows Desktop launcher va Remotion template engine.
echo [OK] Chay CHAY-NEN-WINDOWS.bat hoac CHAY_WEB.bat.
pause
