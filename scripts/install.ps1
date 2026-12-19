param([Parameter(Mandatory)][string]$Vault)
$ErrorActionPreference = 'Stop'
$plugins = Join-Path -Path $Vault -ChildPath '.obsidian\plugins'
if (-not (Test-Path -LiteralPath $plugins -PathType Container)) { throw "Missing plugins folder in $Vault" }
$destination = Join-Path -Path (Resolve-Path -LiteralPath $plugins).Path -ChildPath 'canvas-file-lite'
$source = Join-Path -Path (Split-Path -Parent $PSScriptRoot) -ChildPath 'dist\canvas-file-lite'
foreach ($file in @('manifest.json', 'main.js', 'styles.css')) {
    if (-not (Test-Path -LiteralPath (Join-Path $source $file) -PathType Leaf)) {
        throw "Missing dist/canvas-file-lite/$file. Run npm run build."
    }
}
Push-Location -LiteralPath $source
try {
    node --check main.js
    if ($LASTEXITCODE -ne 0) { throw 'JavaScript syntax error' }
    $manifest = Get-Content -LiteralPath manifest.json -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($manifest.id -ne 'canvas-file-lite') { throw 'Unexpected plugin id' }
    New-Item -ItemType Directory -Path $destination -Force | Out-Null
    foreach ($file in @('manifest.json', 'main.js', 'styles.css')) {
        Copy-Item -LiteralPath $file -Destination $destination -Force
    }
    Write-Output $destination
} finally {
    Pop-Location
}
