# Monta a pasta pronta do aplicativo em dist\OficinaDeBuilds, com o motor oficial dentro.
$ErrorActionPreference = 'Stop'
$motor = Join-Path $PSScriptRoot '..\motores\v0.25.0'
$dist = Join-Path $PSScriptRoot 'dist\OficinaDeBuilds'
dotnet publish (Join-Path $PSScriptRoot 'Oficina.csproj') -c Release --self-contained false -o $dist -v quiet
if ($LASTEXITCODE) { throw 'A compilação falhou.' }
foreach ($p in @(@('src', 'src'), @('runtime\lua', 'runtime\lua'))) {
    robocopy (Join-Path $motor $p[0]) (Join-Path $dist "motor\$($p[1])") /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw 'Não consegui copiar o motor.' }
}
Copy-Item (Join-Path $motor 'runtime\*.dll') (Join-Path $dist 'motor\runtime')
Copy-Item (Join-Path $PSScriptRoot 'LICENCA-DO-MOTOR.md') $dist
# Cópias para testar: o aplicativo começa a procurar builds aqui. Cópias salvas depois ficam intactas.
$builds = Join-Path $dist 'builds'
if (-not (Test-Path $builds)) { Copy-Item (Join-Path $PSScriptRoot '..\..\..\Shared\poe2-app\builds-teste') $builds -Recurse }
Remove-Item (Join-Path $dist '*.pdb'), (Join-Path $dist 'Microsoft*.xml'), (Join-Path $dist 'Microsoft.Web.WebView2.Wpf.dll') -ErrorAction SilentlyContinue
Write-Output "Pronto: $dist"
exit 0
