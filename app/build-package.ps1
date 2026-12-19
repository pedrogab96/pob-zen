# Builds the app's ready folder in dist\OficinaDeBuilds, with the official engine inside.
# -Engine and -Out build a test package with another engine version without touching the app's package.
param([string]$Engine = (Get-Content (Join-Path $PSScriptRoot 'engine-version.txt') -TotalCount 1).Trim(), [string]$Out = 'OficinaDeBuilds')
$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot "..\motores\$Engine"
if (-not (Test-Path (Join-Path $source 'src\Launch.lua'))) { throw "Motor $Engine não encontrado em $source." }
$dist = Join-Path $PSScriptRoot "dist\$Out"
# The new screen (React + TypeScript) is checked and built into screen\app first.
Push-Location (Join-Path $PSScriptRoot 'web')
try {
    if (-not (Test-Path 'node_modules')) { npm ci; if ($LASTEXITCODE) { throw 'Não consegui instalar as dependências da tela.' } }
    npm run build
    if ($LASTEXITCODE) { throw 'A tela não compilou.' }
} finally { Pop-Location }
# "dotnet publish" only adds files: clear the old screen first, or files removed from the source would stay in the package.
Remove-Item (Join-Path $dist 'screen'), (Join-Path $dist 'bridge') -Recurse -Force -ErrorAction SilentlyContinue
dotnet publish (Join-Path $PSScriptRoot 'Oficina.csproj') -c Release --self-contained false -o $dist -v quiet
if ($LASTEXITCODE) { throw 'A compilação falhou.' }
foreach ($p in @(@('src', 'src'), @('runtime\lua', 'runtime\lua'))) {
    robocopy (Join-Path $source $p[0]) (Join-Path $dist "engine\$($p[1])") /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw 'Não consegui copiar o motor.' }
}
Copy-Item (Join-Path $source 'runtime\*.dll') (Join-Path $dist 'engine\runtime')
# The version the app shows; a new engine waiting for the next start is no longer needed after a full build.
Set-Content (Join-Path $dist 'engine\version.txt') $Engine -Encoding ascii
Remove-Item (Join-Path $dist 'engine-next') -Recurse -Force -ErrorAction SilentlyContinue
Copy-Item (Join-Path $PSScriptRoot 'LICENCA-DO-MOTOR.md') $dist
# Copies to test with: the app starts looking for builds here. Copies saved later stay intact.
$builds = Join-Path $dist 'builds'
if (-not (Test-Path $builds)) { Copy-Item (Join-Path $PSScriptRoot '..\..\..\Shared\poe2-app\builds-teste') $builds -Recurse }
Remove-Item (Join-Path $dist '*.pdb'), (Join-Path $dist 'Microsoft*.xml'), (Join-Path $dist 'Microsoft.Web.WebView2.Wpf.dll') -ErrorAction SilentlyContinue
Write-Output "Pronto: $dist"
exit 0
