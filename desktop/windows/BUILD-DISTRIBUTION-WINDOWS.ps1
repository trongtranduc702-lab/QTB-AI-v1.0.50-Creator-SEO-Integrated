param(
 [string]$Root="",
 [string]$OutDir="",
 [ValidateSet('stable','beta')][string]$Channel='stable',
 [string]$BaseUrl='https://downloads.example.invalid/qtb-ai/',
 [switch]$SkipValidation,
 [switch]$RequireSigning
)
$ErrorActionPreference='Stop'
if(-not $Root){$Root=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent};$Root=(Resolve-Path $Root).Path
$pkg=Get-Content (Join-Path $Root 'package.json') -Raw|ConvertFrom-Json;$version=[string]$pkg.version
if(-not $OutDir){$OutDir=Join-Path $Root 'release\dist'};New-Item -ItemType Directory -Force -Path $OutDir|Out-Null
if(-not $SkipValidation){& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Root 'desktop\windows\PRODUCTION-VALIDATION-WINDOWS.ps1') -Root $Root; if($LASTEXITCODE -ne 0){throw 'Production validation failed.'}}
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Root 'desktop\windows\BUILD-DESKTOP-WINDOWS.ps1');if($LASTEXITCODE -ne 0){throw 'Desktop EXE build failed.'}
$stage=Join-Path $env:TEMP ('qtb-dist-'+$version+'-'+[guid]::NewGuid().ToString('N').Substring(0,8));New-Item -ItemType Directory -Force -Path $stage|Out-Null
$xd=@((Join-Path $Root 'node_modules'),(Join-Path $Root 'template-engine\node_modules'),(Join-Path $Root 'server\data'),(Join-Path $Root 'public\outputs'),(Join-Path $Root 'public\downloads'),(Join-Path $Root 'public\previews'),(Join-Path $Root 'public\proofs'),(Join-Path $Root 'release\dist'),(Join-Path $Root 'release\rollback'),(Join-Path $Root '.git'))
& robocopy $Root (Join-Path $stage ('qtb-ai-v'+$version)) /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NP /XD $xd /XF (Join-Path $Root '.env') | Out-Null
if($LASTEXITCODE -gt 7){throw "Distribution stage failed robocopy=$LASTEXITCODE"}
$portable=Join-Path $OutDir ('qtb-ai-v'+$version+'-portable.zip');if(Test-Path $portable){Remove-Item $portable -Force};Compress-Archive -Path (Join-Path $stage ('qtb-ai-v'+$version)) -DestinationPath $portable -CompressionLevel Optimal
Write-Host "[OK] Portable: $portable"
$iscc=$null;$candidates=@("${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe","$env:ProgramFiles\Inno Setup 6\ISCC.exe")|Where-Object{$_ -and (Test-Path $_)};if($candidates){$iscc=$candidates[0]}
$installer=$null
if($iscc){$iss=Join-Path $Root 'installer\windows\QTB-AI-Setup.iss';& $iscc "/DMyAppVersion=$version" "/DSourceRoot=$(Join-Path $stage ('qtb-ai-v'+$version))" "/DOutputDir=$OutDir" $iss;if($LASTEXITCODE -ne 0){throw 'Inno Setup build failed.'};$installer=Get-ChildItem $OutDir -Filter "QTB.AI-Setup-$version*.exe"|Sort-Object LastWriteTime -Descending|Select-Object -First 1;Write-Host "[OK] Installer: $($installer.FullName)"}else{Write-Warning 'Inno Setup 6 not installed: portable ZIP was built, installer EXE skipped.'}
if($installer -and $env:QTB_SIGNING_CERT_THUMBPRINT){
  $signtool=(Get-Command signtool.exe -ErrorAction SilentlyContinue).Source
  if($signtool){
    $ts=if($env:QTB_SIGNING_TIMESTAMP_URL){$env:QTB_SIGNING_TIMESTAMP_URL}else{'http://timestamp.digicert.com'}
    & $signtool sign /sha1 $env:QTB_SIGNING_CERT_THUMBPRINT /fd SHA256 /tr $ts /td SHA256 $installer.FullName
    if($LASTEXITCODE -ne 0){throw 'Authenticode signing failed.'}
  } elseif($RequireSigning){throw 'signtool.exe not found but signing is required.'}
}
if($RequireSigning -and -not $installer){throw 'Installer EXE was not built, but signing is required.'}
if($RequireSigning -and $installer){$sig=Get-AuthenticodeSignature $installer.FullName;if($sig.Status -ne 'Valid'){throw 'Installer signing is required but Authenticode signature is not valid.'}}
Push-Location $Root;try{& node scripts/build-release-distribution.js --dist $OutDir --channel $Channel --base-url $BaseUrl;if($LASTEXITCODE -ne 0){throw 'Manifest generation failed.'}}finally{Pop-Location}
Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
Write-Host '[OK] Distribution build complete.' -ForegroundColor Green
