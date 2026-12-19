param([string]$Root = "")
$ErrorActionPreference='Stop'
if(-not $Root){$Root=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent}
$Root=(Resolve-Path $Root).Path
Push-Location $Root
try{
  if(-not (Get-Command node -ErrorAction SilentlyContinue)){throw 'Node.js 18-24 is required.'}
  $major=[int]((& node -p "process.versions.node.split('.')[0]").Trim())
  if($major -lt 18 -or $major -ge 25){throw "Unsupported Node.js major: $major"}
  if(-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)){throw 'npm not found.'}
  Write-Host '[1/5] npm ci - web'
  & npm.cmd ci --no-audit --no-fund
  if($LASTEXITCODE -ne 0){& npm.cmd ci --no-audit --no-fund --registry=https://registry.npmjs.org}
  if($LASTEXITCODE -ne 0){throw 'Web dependencies install failed.'}
  Write-Host '[2/5] npm ci - Creator/Remotion'
  & npm.cmd --prefix template-engine ci --no-audit --no-fund
  if($LASTEXITCODE -ne 0){& npm.cmd --prefix template-engine ci --no-audit --no-fund --registry=https://registry.npmjs.org}
  if($LASTEXITCODE -ne 0){throw 'Creator dependencies install failed.'}
  Write-Host '[3/5] Production validation quick'
  & npm.cmd run production:validate
  if($LASTEXITCODE -ne 0){throw 'Production validation failed.'}
  Write-Host '[4/5] Desktop launcher'
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Root 'desktop\windows\BUILD-DESKTOP-WINDOWS.ps1')
  if($LASTEXITCODE -ne 0){Write-Warning 'Desktop launcher build failed. Web mode remains usable.'}
  Write-Host '[5/5] Migration check/apply'
  & npm.cmd run migrate:check
  if($LASTEXITCODE -ne 0){throw 'Migration check failed.'}
  & npm.cmd run migrate:apply
  if($LASTEXITCODE -ne 0){throw 'Migration apply failed.'}
  Write-Host '[OK] QTB.AI first-run install completed.' -ForegroundColor Green
} finally {Pop-Location}
