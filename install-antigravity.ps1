param(
    [switch]$AddAgyToPath,
    [switch]$DryRun,
    [string]$Profile = "antigravity"
)

$ErrorActionPreference = "Stop"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Error "Node.js >= 22 gerekli. Lütfen https://nodejs.org adresinden kurun."
    exit 1
}

$scriptArgs = @("$PSScriptRoot\install-antigravity.mjs", "--profile", $Profile)
if ($AddAgyToPath) { $scriptArgs += "--add-agy-to-path" }
if ($DryRun) { $scriptArgs += "--dry-run" }

& node @scriptArgs
exit $LASTEXITCODE
