# Builds the app's ready folder in dist\OficinaDeBuilds, with the official engine inside.
$ErrorActionPreference = 'Stop'
$engine = Join-Path $PSScriptRoot '..\motores\v0.25.0'
$dist = Join-Path $PSScriptRoot 'dist\OficinaDeBuilds'
# "dotnet publish" only adds files: clear the old screen first, or files removed from the source would stay in the package.
Remove-Item (Join-Path $dist 'screen'), (Join-Path $dist 'bridge') -Recurse -Force -ErrorAction SilentlyContinue
dotnet publish (Join-Path $PSScriptRoot 'Oficina.csproj') -c Release --self-contained false -o $dist -v quiet
if ($LASTEXITCODE) { throw 'A compilação falhou.' }
foreach ($p in @(@('src', 'src'), @('runtime\lua', 'runtime\lua'))) {
    robocopy (Join-Path $engine $p[0]) (Join-Path $dist "engine\$($p[1])") /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw 'Não consegui copiar o motor.' }
}
Copy-Item (Join-Path $engine 'runtime\*.dll') (Join-Path $dist 'engine\runtime')
Copy-Item (Join-Path $PSScriptRoot 'LICENCA-DO-MOTOR.md') $dist
# Copies to test with: the app starts looking for builds here. Copies saved later stay intact.
$builds = Join-Path $dist 'builds'
if (-not (Test-Path $builds)) { Copy-Item (Join-Path $PSScriptRoot '..\..\..\Shared\poe2-app\builds-teste') $builds -Recurse }
Remove-Item (Join-Path $dist '*.pdb'), (Join-Path $dist 'Microsoft*.xml'), (Join-Path $dist 'Microsoft.Web.WebView2.Wpf.dll') -ErrorAction SilentlyContinue
Write-Output "Pronto: $dist"
exit 0
