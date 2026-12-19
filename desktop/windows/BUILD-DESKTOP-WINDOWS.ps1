$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$source = Join-Path $PSScriptRoot 'QTBAI.Desktop.cs'
$output = Join-Path $root 'QTB.AI.exe'
if (-not (Test-Path $source)) { throw "Missing $source" }
Add-Type -AssemblyName System
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Web.Extensions
$provider = New-Object Microsoft.CSharp.CSharpCodeProvider
$params = New-Object System.CodeDom.Compiler.CompilerParameters
$params.GenerateExecutable = $true
$params.GenerateInMemory = $false
$params.IncludeDebugInformation = $false
$params.OutputAssembly = $output
$params.CompilerOptions = '/target:winexe /optimize+'
[void]$params.ReferencedAssemblies.Add('System.dll')
[void]$params.ReferencedAssemblies.Add('System.Core.dll')
[void]$params.ReferencedAssemblies.Add('System.Windows.Forms.dll')
[void]$params.ReferencedAssemblies.Add('System.Drawing.dll')
[void]$params.ReferencedAssemblies.Add('System.Web.Extensions.dll')
$result = $provider.CompileAssemblyFromFile($params, $source)
if ($result.Errors.HasErrors) {
  $result.Errors | ForEach-Object { Write-Host $_.ToString() -ForegroundColor Red }
  throw 'Desktop compile failed.'
}
Write-Host "[OK] Built $output" -ForegroundColor Green
# Desktop shortcut for current user.
try {
  $shell = New-Object -ComObject WScript.Shell
  $desktop = [Environment]::GetFolderPath('Desktop')
  $shortcut = $shell.CreateShortcut((Join-Path $desktop 'QTB.AI.lnk'))
  $shortcut.TargetPath = $output
  $shortcut.WorkingDirectory = $root
  $shortcut.Description = 'QTB.AI Desktop v8.00 Public Release'
  $shortcut.Save()
  Write-Host '[OK] Created QTB.AI Desktop shortcut.' -ForegroundColor Green
} catch { Write-Warning "Could not create Desktop shortcut: $($_.Exception.Message)" }
