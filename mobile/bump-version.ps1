# =========================================================================
# E-Office Bateco - Mobile Version Bumper Utility
# Usage: .\bump-version.ps1 [new_version_name]
# Example: .\bump-version.ps1 1.0.1
# =========================================================================

$APP_JSON_PATH = "app.json"

if (!(Test-Path $APP_JSON_PATH)) {
    Write-Host "Error: app.json not found in current directory." -ForegroundColor Red
    exit 1
}

# 1. Read app.json
$jsonContent = Get-Content $APP_JSON_PATH -Raw | ConvertFrom-Json

$currentVersion = $jsonContent.expo.version
$currentVersionCode = $jsonContent.expo.android.versionCode

Write-Host "Current Version: $currentVersion" -ForegroundColor Cyan
Write-Host "Current VersionCode: $currentVersionCode" -ForegroundColor Cyan

# 2. Determine new version name
$newVersion = $args[0]
if ([string]::IsNullOrWhiteSpace($newVersion)) {
    $newVersion = Read-Host "Enter new version name (press Enter to keep $currentVersion)"
    if ([string]::IsNullOrWhiteSpace($newVersion)) {
        $newVersion = $currentVersion
    }
}

# 3. Increment VersionCode
$newVersionCode = $currentVersionCode + 1

# 4. Update JSON object
$jsonContent.expo.version = $newVersion
$jsonContent.expo.android.versionCode = $newVersionCode

# 5. Write back to app.json (keeping Formatting)
$updatedJson = $jsonContent | ConvertTo-Json -Depth 32
$updatedJson | Out-File -FilePath $APP_JSON_PATH -Encoding utf8

Write-Host "`n=======================================================" -ForegroundColor Green
Write-Host " SUCCESSFULLY UPDATED! " -ForegroundColor Green
Write-Host " New Version: $newVersion " -ForegroundColor Green
Write-Host " New VersionCode: $newVersionCode " -ForegroundColor Green
Write-Host "=======================================================" -ForegroundColor Green
