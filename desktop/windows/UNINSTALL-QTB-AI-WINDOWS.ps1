param([switch]$RemoveData)
$ErrorActionPreference='Continue'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
try { Remove-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -Name 'QTB.AI' -ErrorAction SilentlyContinue } catch {}
try { Remove-Item (Join-Path ([Environment]::GetFolderPath('Desktop')) 'QTB.AI.lnk') -Force -ErrorAction SilentlyContinue } catch {}
Write-Host 'Da bo Startup va Desktop shortcut.'
if ($RemoveData) { Write-Warning 'RemoveData duoc bat. Hay dong QTB.AI truoc khi xoa root.'; Remove-Item $root -Recurse -Force }
else { Write-Host 'Du lieu va source van duoc giu lai. Neu muon xoa hoan toan, xoa thu muc QTB.AI sau khi backup.' }
