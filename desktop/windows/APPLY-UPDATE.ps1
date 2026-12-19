param([string]$Root = "", [string]$Package = "", [switch]$ValidateOnly, [switch]$TestFailAfterOverlay)
$ErrorActionPreference = 'Stop'
if (-not $Root) { $Root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent }
$Root = (Resolve-Path $Root).Path
function Read-EnvValue([string]$Name) {
  $envFile = Join-Path $Root '.env'
  if (-not (Test-Path $envFile)) { return $null }
  foreach ($raw in Get-Content $envFile) {
    $line = $raw.Trim(); if (-not $line -or $line.StartsWith('#')) { continue }
    if ($line -match ('^' + [regex]::Escape($Name) + '\s*=\s*(.*)$')) { return $Matches[1].Trim().Trim('"').Trim("'") }
  }
  return $null
}
$dataValue = $env:DATA_DIR
if (-not $dataValue) { $dataValue = $env:QTB_DATA_DIR }
if (-not $dataValue) { $dataValue = Read-EnvValue 'DATA_DIR' }
if (-not $dataValue) { $dataValue = Read-EnvValue 'QTB_DATA_DIR' }
if ($dataValue) { if ([IO.Path]::IsPathRooted($dataValue)) { $dataRoot=$dataValue } else { $dataRoot=Join-Path $Root $dataValue } } else { $dataRoot=Join-Path $Root 'server\data' }
$pendingFile = Join-Path $dataRoot 'release-manager\pending.json'
if (-not (Test-Path $pendingFile)) { throw "Khong co staged update: $pendingFile" }
$pending = Get-Content $pendingFile -Raw | ConvertFrom-Json
if (-not $Package) { $Package = [string]$pending.file }
if (-not (Test-Path $Package)) { throw "Khong tim thay update package: $Package" }
$actual = (Get-FileHash -Algorithm SHA256 $Package).Hash.ToLowerInvariant()
if ($actual -ne ([string]$pending.sha256).ToLowerInvariant()) { throw 'SHA-256 update package khong khop pending manifest.' }
if ($ValidateOnly) {
  $checkDir = Join-Path $env:TEMP ('qtb-update-validate-' + [guid]::NewGuid().ToString('N'))
  try {
    Expand-Archive -LiteralPath $Package -DestinationPath $checkDir -Force
    $roots = @(Get-ChildItem $checkDir -Directory | Where-Object { Test-Path (Join-Path $_.FullName 'package.json') })
    if ($roots.Count -eq 1) { $checkRoot=$roots[0].FullName } elseif (Test-Path (Join-Path $checkDir 'package.json')) { $checkRoot=$checkDir } else { throw 'Update ZIP khong co root package.json.' }
    $checkPkg = Get-Content (Join-Path $checkRoot 'package.json') -Raw | ConvertFrom-Json
    foreach($required in @('package-lock.json','server\index.js','public\index.html','desktop\windows\APPLY-UPDATE.ps1')) { if(-not (Test-Path (Join-Path $checkRoot $required))){ throw ('Update ZIP thieu ' + $required) } }
    if ([string]$checkPkg.version -ne [string]$pending.version) { throw "Version trong ZIP $($checkPkg.version) khong khop pending $($pending.version)." }
    Write-Host "[OK] ValidateOnly PASS · version=$($checkPkg.version) · sha256=$actual" -ForegroundColor Green
    return
  } finally { Remove-Item $checkDir -Recurse -Force -ErrorAction SilentlyContinue }
}
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$work = Join-Path $env:TEMP ("qtb-update-" + $stamp)
$extract = Join-Path $work 'extract'
$backup = Join-Path $Root ('release\rollback\' + $stamp)
New-Item -ItemType Directory -Force -Path $extract,$backup | Out-Null
Write-Host "[1/7] Backup code hien tai -> $backup"
$xd = @((Join-Path $Root 'node_modules'),(Join-Path $Root 'server\data'),(Join-Path $Root 'public\outputs'),(Join-Path $Root 'public\downloads'),(Join-Path $Root 'public\previews'),(Join-Path $Root 'public\proofs'),(Join-Path $Root 'release\rollback'),(Join-Path $Root '.git'))
$xf = @((Join-Path $Root '.env'),(Join-Path $Root 'QTB.AI.exe'))
& robocopy $Root $backup /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NP /XD $xd /XF $xf | Out-Null
if ($LASTEXITCODE -gt 7) { throw "Backup code that bai (robocopy=$LASTEXITCODE)" }
New-Item -ItemType Directory -Force -Path (Join-Path $backup 'server\data') | Out-Null
if (Test-Path (Join-Path $Root 'server\data\db.js')) { Copy-Item (Join-Path $Root 'server\data\db.js') (Join-Path $backup 'server\data\db.js') -Force }
Write-Host '[2/7] Giai nen update'
Expand-Archive -LiteralPath $Package -DestinationPath $extract -Force
$candidates = @(Get-ChildItem $extract -Directory | Where-Object { Test-Path (Join-Path $_.FullName 'package.json') })
if ($candidates.Count -eq 1) { $src = $candidates[0].FullName } elseif (Test-Path (Join-Path $extract 'package.json')) { $src = $extract } else { throw 'Khong tim thay root QTB.AI trong update ZIP.' }
$envBackup = Join-Path $work '.env.keep'
if (Test-Path (Join-Path $Root '.env')) { Copy-Item (Join-Path $Root '.env') $envBackup -Force }
Write-Host '[3/7] Overlay release moi (khong xoa runtime data)'
& robocopy $src $Root /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NP /XD (Join-Path $src 'node_modules') (Join-Path $src '.git') /XF (Join-Path $src '.env') | Out-Null
if ($LASTEXITCODE -gt 7) { throw "Copy release moi that bai (robocopy=$LASTEXITCODE)" }
if (Test-Path $envBackup) { Copy-Item $envBackup (Join-Path $Root '.env') -Force }
Push-Location $Root
try {
  if ($TestFailAfterOverlay) { throw 'QTB test-only forced failure after overlay.' }
  Write-Host '[4/7] npm ci'
  & npm.cmd ci --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw 'npm ci that bai.' }
  Write-Host '[5/7] Release gate + migration check'
  & npm.cmd run release:check
  if ($LASTEXITCODE -ne 0) { throw 'release:check that bai.' }
  & npm.cmd run migrate:check
  if ($LASTEXITCODE -ne 0) { throw 'migrate:check that bai.' }
  Write-Host '[6/7] Apply migration'
  & npm.cmd run migrate:apply
  if ($LASTEXITCODE -ne 0) { throw 'migrate:apply that bai.' }
  Write-Host '[7/7] Build Desktop launcher'
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Root 'desktop\windows\BUILD-DESKTOP-WINDOWS.ps1')
  if ($LASTEXITCODE -ne 0) { Write-Warning 'Desktop launcher build fail; web van co the chay.' }
  node -e "require('./server/services/release-manager').recordInstalled({fromVersion:process.argv[1],version:require('./package.json').version,channel:process.argv[2]||'stable'})" ([string]$pending.fromVersion) ([string]$pending.channel)
  Write-Host '[OK] Update hoan tat.' -ForegroundColor Green
} catch {
  Write-Host "[ROLLBACK] $($_.Exception.Message)" -ForegroundColor Red
  & robocopy $backup $Root /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NP /XF (Join-Path $backup '.env') | Out-Null
  if (Test-Path $envBackup) { Copy-Item $envBackup (Join-Path $Root '.env') -Force }
  if ($pending.dbBackup) {
    try { & node scripts/restore-data.js ([string]$pending.dbBackup) RESTORE } catch { Write-Warning 'Khong tu restore duoc DB backup; file backup van con trong data/backups.' }
  }
  throw
} finally { Pop-Location }
try { Remove-Item $work -Recurse -Force } catch {}
if (Test-Path (Join-Path $Root 'QTB.AI.exe')) { Start-Process (Join-Path $Root 'QTB.AI.exe') -ErrorAction SilentlyContinue }
