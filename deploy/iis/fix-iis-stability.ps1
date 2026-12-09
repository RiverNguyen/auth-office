#Requires -RunAsAdministrator
<#
.SYNOPSIS
  Gỡ outbound rewrite ARR (nguyên nhân hay làm w3wp crash → pool Stopped hàng loạt),
  bật lại site/pool, in Event Log WAS gần đây.

.EXAMPLE
  .\fix-iis-stability.ps1
  .\fix-iis-stability.ps1 -SiteName OfficePortal
#>
param([string]$SiteName = 'OfficePortal')

$ErrorActionPreference = 'Continue'
$principal = New-Object Security.Principal.WindowsPrincipal(
  [Security.Principal.WindowsIdentity]::GetCurrent()
)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Write-Host 'Cần Run as administrator' -ForegroundColor Red
  exit 1
}

Write-Host '==> 1) Gỡ outbound rule Remove X-Powered-By (nếu có)'
$sites = @($SiteName)
try { $sites = @(Get-Website | Select-Object -ExpandProperty Name) } catch {}
foreach ($s in $sites) {
  $path = "IIS:\Sites\$s"
  try {
    $rule = Get-WebConfiguration -PSPath $path `
      -Filter "system.webServer/rewrite/outboundRules/rule[@name='Remove X-Powered-By']" `
      -ErrorAction Stop
    if ($rule) {
      Remove-WebConfigurationProperty -PSPath $path `
        -Filter 'system.webServer/rewrite/outboundRules' `
        -Name '.' -AtElement @{ name = 'Remove X-Powered-By' }
      Write-Host "    Đã gỡ rule trên site: $s" -ForegroundColor Yellow
    }
  } catch {
    Write-Host "    Site $s: không có rule (OK)"
  }
}

Write-Host '==> 2) Bật lại WAS / W3SVC / site / app pool'
try { Start-Service WAS -ErrorAction SilentlyContinue } catch {}
try { Start-Service W3SVC -ErrorAction SilentlyContinue } catch {}
try { & iisreset /start 2>&1 | Out-Host } catch {}

Get-Website | ForEach-Object {
  if ($_.State -ne 'Started') {
    try {
      Start-Website -Name $_.Name
      Write-Host "    Started site: $($_.Name)"
    } catch {
      Write-Host "    Không start được site $($_.Name): $($_.Exception.Message)" -ForegroundColor Red
    }
  }
}

Import-Module WebAdministration -ErrorAction SilentlyContinue
Get-ChildItem IIS:\AppPools -ErrorAction SilentlyContinue | ForEach-Object {
  if ($_.State -ne 'Started') {
    try {
      Start-WebAppPool -Name $_.Name
      Write-Host "    Started pool: $($_.Name)"
    } catch {
      Write-Host "    Không start được pool $($_.Name): $($_.Exception.Message)" -ForegroundColor Red
    }
  }
}

Write-Host ''
Write-Host '==> 3) Trạng thái hiện tại'
Get-Service W3SVC, WAS | Format-Table Name, Status -AutoSize
Get-Website | Format-Table Name, State, @{n='Bindings';e={$_.Bindings.Collection.bindingInformation -join '; '}} -AutoSize
Get-ChildItem IIS:\AppPools | Format-Table Name, State -AutoSize

Write-Host '==> 4) Event Log WAS / IIS (30 dòng gần nhất — crash / rapid-fail)'
Get-WinEvent -FilterHashtable @{
  LogName = 'System'
  ProviderName = 'Microsoft-Windows-WAS'
  StartTime = (Get-Date).AddHours(-24)
} -MaxEvents 30 -ErrorAction SilentlyContinue |
  Format-Table TimeCreated, Id, LevelDisplayName, Message -Wrap

Write-Host ''
Write-Host 'Nếu thấy "automatically disabled due to a series of failures" → Rapid-Fail Protection.'
Write-Host 'Sau khi gỡ outbound rewrite, ARR/3.0 có thể hiện lại (chỉ thẩm mỹ) — site ổn định hơn.'
Write-Host 'Kiểm tra: curl.exe -I https://office.batecoportal.vn'
