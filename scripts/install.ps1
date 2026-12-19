param([Parameter(Mandatory)][string]$Vault)
$ErrorActionPreference = 'Stop'
$target = (Resolve-Path -LiteralPath $Vault).Path
node (Join-Path $PSScriptRoot 'sync.mjs') --vault $target
if ($LASTEXITCODE -ne 0) { throw 'DewCanvas installation failed.' }
