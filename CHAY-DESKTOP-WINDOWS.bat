@echo off
setlocal
cd /d "%~dp0"
if exist "QTB.AI.exe" (
  start "" "%CD%\QTB.AI.exe"
  exit /b 0
)
where powershell >nul 2>&1 || goto :web
powershell -NoProfile -WindowStyle Hidden -Command "$root=(Get-Location).Path; try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 'http://127.0.0.1:3000/healthz' ^| Out-Null } catch { Start-Process -FilePath 'node' -ArgumentList 'server/index.js' -WorkingDirectory $root -WindowStyle Hidden }; Start-Sleep -Milliseconds 900; $edge=@($env:ProgramFiles+'\Microsoft\Edge\Application\msedge.exe',$env:'ProgramFiles(x86)'+'\Microsoft\Edge\Application\msedge.exe',$env:LOCALAPPDATA+'\Microsoft\Edge\Application\msedge.exe') ^| Where-Object { $_ -and (Test-Path $_) } ^| Select-Object -First 1; if($edge){Start-Process $edge -ArgumentList '--app=http://127.0.0.1:3000/video60.html?desktop=1 --start-maximized'} else {Start-Process 'http://127.0.0.1:3000/video60.html?desktop=1'}"
exit /b 0
:web
call CHAY_WEB.bat
