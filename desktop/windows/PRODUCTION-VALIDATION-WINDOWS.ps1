param(
  [string]$Root = "",
  [switch]$Full,
  [switch]$KeepScratch
)
$ErrorActionPreference='Stop'
if(-not $Root){$Root=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent}
$Root=(Resolve-Path $Root).Path
$report=[ordered]@{schema='qtb.production-validation/windows-v1';version=(Get-Content (Join-Path $Root 'package.json') -Raw|ConvertFrom-Json).version;startedAt=(Get-Date).ToString('o');computer=$env:COMPUTERNAME;os=[Environment]::OSVersion.VersionString;full=[bool]$Full;checks=@();verdict='PASS'}
function Add-Check([string]$Name,[bool]$Ok,[string]$Detail,[string]$Level='required'){$script:report.checks+=@([ordered]@{name=$Name;ok=$Ok;level=$Level;detail=$Detail});if(-not $Ok -and $Level -eq 'required'){$script:report.verdict='FAIL'}elseif(-not $Ok -and $script:report.verdict -eq 'PASS'){$script:report.verdict='WARNING'}}
function Cmd([string]$Exe,[string[]]$Args){try{$o=& $Exe @Args 2>&1;$code=$LASTEXITCODE;return @{ok=($code -eq 0);text=($o|Out-String).Trim();code=$code}}catch{return @{ok=$false;text=$_.Exception.Message;code=-1}}}
try{
  $n=Cmd 'node' @('-v');Add-Check 'Node 18-24' ($n.ok -and ([int]((& node -p "process.versions.node.split('.')[0]").Trim())) -ge 18 -and ([int]((& node -p "process.versions.node.split('.')[0]").Trim())) -lt 25) $n.text
  $npm=Cmd 'npm.cmd' @('--version');Add-Check 'npm' $npm.ok $npm.text
  $ff=Cmd 'ffmpeg' @('-version');Add-Check 'FFmpeg' $ff.ok (($ff.text -split "`n")[0])
  $fp=Cmd 'ffprobe' @('-version');Add-Check 'FFprobe' $fp.ok (($fp.text -split "`n")[0])
  $edge=@("$env:PROGRAMFILES\Microsoft\Edge\Application\msedge.exe","${env:PROGRAMFILES(X86)}\Microsoft\Edge\Application\msedge.exe","$env:PROGRAMFILES\Google\Chrome\Application\chrome.exe","${env:PROGRAMFILES(X86)}\Google\Chrome\Application\chrome.exe")|Where-Object{$_ -and (Test-Path $_)}|Select-Object -First 1
  Add-Check 'Chrome/Edge' ([bool]$edge) ([string]$edge) 'recommended'
  $quick=Cmd 'node' @('scripts/production-validation.js');Add-Check 'QTB quick validation' $quick.ok $quick.text
  $unicode=Join-Path $env:TEMP ('QTB.AI Kiểm thử đường dẫn có dấu 8.50 '+[guid]::NewGuid().ToString('N').Substring(0,8));New-Item -ItemType Directory -Force -Path $unicode|Out-Null
  Copy-Item (Join-Path $Root 'package.json') (Join-Path $unicode 'package.json') -Force
  $u=Cmd 'node' @('-e',"const fs=require('fs');const p=process.argv[1];const x=JSON.parse(fs.readFileSync(p,'utf8'));if(!x.version)process.exit(2);console.log(x.version)",(Join-Path $unicode 'package.json'));Add-Check 'Unicode + spaces path' $u.ok ($unicode+' · '+$u.text)
  Remove-Item $unicode -Recurse -Force -ErrorAction SilentlyContinue
  $desk=Cmd 'powershell' @('-NoProfile','-ExecutionPolicy','Bypass','-File',(Join-Path $Root 'desktop\windows\BUILD-DESKTOP-WINDOWS.ps1'));Add-Check 'Desktop EXE compile' $desk.ok $desk.text
  if($Full){
    $scratch=Join-Path $env:TEMP ('QTB.AI Fresh Install Kiểm thử '+[guid]::NewGuid().ToString('N').Substring(0,8));New-Item -ItemType Directory -Force -Path $scratch|Out-Null
    Write-Host "[FULL] Fresh-install scratch: $scratch"
    $xd=@((Join-Path $Root 'node_modules'),(Join-Path $Root 'server\data'),(Join-Path $Root 'public\outputs'),(Join-Path $Root 'public\downloads'),(Join-Path $Root 'public\previews'),(Join-Path $Root '.git'),(Join-Path $Root 'release\dist'))
    & robocopy $Root $scratch /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NP /XD $xd | Out-Null
    if($LASTEXITCODE -gt 7){throw "Fresh copy failed robocopy=$LASTEXITCODE"}
    Push-Location $scratch
    try{
      $ci=Cmd 'npm.cmd' @('ci','--no-audit','--no-fund');Add-Check 'Fresh npm ci web' $ci.ok $ci.text
      $ct=Cmd 'npm.cmd' @('--prefix','template-engine','ci','--no-audit','--no-fund');Add-Check 'Fresh npm ci Creator' $ct.ok $ct.text
      if($ci.ok -and $ct.ok){
        $reg=Cmd 'npm.cmd' @('run','release:v860');Add-Check 'Fresh regression v8.60' $reg.ok $reg.text
        $worker=Cmd 'npm.cmd' @('run','creator:v450:worker-test');Add-Check 'Fresh worker render' $worker.ok $worker.text
        $port=Get-Random -Minimum 39000 -Maximum 39999
        $cmdLine="set PORT=$port&& node server/index.js"
        $proc=Start-Process -FilePath 'cmd.exe' -ArgumentList @('/d','/s','/c',$cmdLine) -WorkingDirectory $scratch -PassThru -WindowStyle Hidden
        try{$healthy=$false;$url="http://127.0.0.1:$port/healthz";for($i=0;$i -lt 30;$i++){Start-Sleep -Milliseconds 500;try{$r=Invoke-RestMethod $url -TimeoutSec 2;if($r){$healthy=$true;break}}catch{}};Add-Check 'Fresh HTTP /healthz' $healthy $url}finally{if($proc -and -not $proc.HasExited){Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue}}
      }
    } finally {Pop-Location}
    if(-not $KeepScratch){Remove-Item $scratch -Recurse -Force -ErrorAction SilentlyContinue}else{$report.scratch=$scratch}
  }
} catch {Add-Check 'Validation exception' $false $_.Exception.Message}
$report.finishedAt=(Get-Date).ToString('o')
$out=Join-Path $Root 'docs\PRODUCTION-VALIDATION-WINDOWS-LAST.json';$report|ConvertTo-Json -Depth 8|Set-Content $out -Encoding UTF8
Write-Host "[$($report.verdict)] Windows production validation -> $out" -ForegroundColor $(if($report.verdict -eq 'PASS'){'Green'}elseif($report.verdict -eq 'WARNING'){'Yellow'}else{'Red'})
if($report.verdict -eq 'FAIL'){exit 1}
