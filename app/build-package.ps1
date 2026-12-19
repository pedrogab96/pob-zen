# Builds the app's ready folder in dist\OficinaDeBuilds, with the official engine inside.
# -Engine and -Out build a test package with another engine version without touching the app's package.
param([string]$Engine = (Get-Content (Join-Path $PSScriptRoot 'engine-version.txt') -TotalCount 1).Trim(), [string]$Out = 'OficinaDeBuilds', [switch]$Release)
$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot "..\motores\$Engine"
if (-not (Test-Path (Join-Path $source 'src\Launch.lua'))) { throw "Engine $Engine not found in $source." }
$dist = Join-Path $PSScriptRoot "dist\$Out"
# The new screen (React + TypeScript) is checked and built into screen\app first.
Push-Location (Join-Path $PSScriptRoot 'web')
try {
    if (-not (Test-Path 'node_modules')) { npm ci; if ($LASTEXITCODE) { throw 'Could not install the screen dependencies.' } }
    npm run build
    if ($LASTEXITCODE) { throw 'The screen did not build.' }
} finally { Pop-Location }
# "dotnet publish" only adds files: clear the old screen first, or files removed from the source would stay in the package.
Remove-Item (Join-Path $dist 'screen'), (Join-Path $dist 'bridge') -Recurse -Force -ErrorAction SilentlyContinue
$sc = if ($Release) { @('--self-contained', 'true', '-r', 'win-x64') } else { @('--self-contained', 'false') }
dotnet publish (Join-Path $PSScriptRoot 'Oficina.csproj') -c Release @sc -o $dist -v quiet
if ($LASTEXITCODE) { throw 'The build failed.' }
foreach ($p in @(@('src', 'src'), @('runtime\lua', 'runtime\lua'))) {
    robocopy (Join-Path $source $p[0]) (Join-Path $dist "engine\$($p[1])") /MIR /XF *.dds.zst *.png *.webp *.jpg /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw 'Could not copy the engine.' }
}
Copy-Item (Join-Path $source 'runtime\*.dll') (Join-Path $dist 'engine\runtime')
# The version the app shows; a new engine waiting for the next start is no longer needed after a full build.
Set-Content (Join-Path $dist 'engine\version.txt') $Engine -Encoding ascii
Remove-Item (Join-Path $dist 'engine-next') -Recurse -Force -ErrorAction SilentlyContinue
Copy-Item (Join-Path $PSScriptRoot 'ENGINE-LICENSE.md') $dist
# Copies to test with: the app starts looking for builds here. Copies saved later stay intact.
$builds = Join-Path $dist 'builds'
$samples = Join-Path $PSScriptRoot '..\..\..\Shared\poe2-app\builds-teste'
if (-not (Test-Path $builds)) { if ((Test-Path $samples) -and -not $Release) { Copy-Item $samples $builds -Recurse } else { New-Item -ItemType Directory $builds | Out-Null } }
Remove-Item (Join-Path $dist '*.pdb'), (Join-Path $dist 'Microsoft*.xml'), (Join-Path $dist 'Microsoft.Web.WebView2.Wpf.dll') -ErrorAction SilentlyContinue
Write-Output "Pronto: $dist"
exit 0
