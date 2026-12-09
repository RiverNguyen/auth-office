#Requires -RunAsAdministrator
<#
.SYNOPSIS
  Cứng hóa IIS reverse proxy trước E-Office (headers, ẩn Server; tùy chọn TLS).

.PARAMETER SiteName
  Tên site IIS (mặc định "Default Web Site").

.PARAMETER IncludeTls
  Ghi registry Schannel (TLS 1.2/1.3, tắt 1.0/1.1). Phần này mới cần REBOOT Windows sau.
  Không truyền -IncludeTls → chỉ headers + recycle IIS, KHÔNG restart máy.

.EXAMPLE
  .\harden-iis.ps1
  .\harden-iis.ps1 -IncludeTls

.NOTES
  Không ghi mật khẩu admin vào file. Nếu chưa elevate, script tự mở UAC (Run as administrator).
#>
param(
  [string]$SiteName = 'OfficePortal',
  [switch]$IncludeTls
)

$ErrorActionPreference = 'Stop'

# Chưa admin → tự xin UAC (không lưu password trong file)
$principal = New-Object Security.Principal.WindowsPrincipal(
  [Security.Principal.WindowsIdentity]::GetCurrent()
)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Write-Host 'Chưa có quyền admin — mở hộp thoại UAC...' -ForegroundColor Yellow
  $argList = @(
    '-NoProfile',
    '-ExecutionPolicy', 'Bypass',
    '-File', "`"$PSCommandPath`"",
    '-SiteName', "`"$SiteName`""
  )
  if ($IncludeTls) { $argList += '-IncludeTls' }
  try {
    Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList $argList -Wait
  } catch {
    Write-Host "UAC bị hủy hoặc thất bại: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
  }
  exit $LASTEXITCODE
}

Write-Host '==> Ẩn Server header / X-Powered-By'
try {
  Remove-WebConfigurationProperty -PSPath 'IIS:\' `
    -Filter 'system.webServer/httpProtocol/customHeaders' `
    -Name '.' -AtElement @{ name = 'X-Powered-By' } -ErrorAction Stop
  Write-Host '    Đã gỡ X-Powered-By'
} catch {
  Write-Host '    X-Powered-By đã không còn (OK)'
}

try {
  Set-WebConfigurationProperty -PSPath 'MACHINE/WEBROOT/APPHOST' `
    -Filter 'system.webServer/security/requestFiltering' `
    -Name 'removeServerHeader' -Value $true -ErrorAction Stop
  Write-Host '    removeServerHeader = true'
} catch {
  Write-Host "    (bỏ qua removeServerHeader: $($_.Exception.Message))" -ForegroundColor Yellow
}

Write-Host "==> Site: $SiteName"
if (-not (Get-Website -Name $SiteName -ErrorAction SilentlyContinue)) {
  Write-Host "ERROR: Không thấy site '$SiteName'. Liệt kê: Get-Website" -ForegroundColor Red
  Get-Website | Format-Table Name, State -AutoSize
  exit 1
}

# Nginx/backend đã gửi security headers → gỡ bản trùng trên IIS (tránh header x2)
Write-Host '==> Gỡ security headers trùng trên IIS (giữ bản từ nginx)'
$dedupe = @(
  'Strict-Transport-Security',
  'X-Content-Type-Options',
  'X-Frame-Options',
  'Referrer-Policy',
  'Permissions-Policy',
  'Content-Security-Policy'
)
foreach ($name in $dedupe) {
  try {
    Remove-WebConfigurationProperty -PSPath "IIS:\Sites\$SiteName" `
      -Filter 'system.webServer/httpProtocol/customHeaders' `
      -Name '.' -AtElement @{ name = $name } -ErrorAction Stop
    Write-Host "    - gỡ $name (IIS)"
  } catch {
    Write-Host "    · $name không có trên IIS (OK)"
  }
}

# KHÔNG dùng outbound rewrite để gỡ X-Powered-By: ARR/3.0.
# Outbound rewrite + dynamic compression / ARR dễ làm w3wp lỗi → Rapid-Fail
# tắt app pool (site "chết", khởi động lại rồi lại chết). Header ARR chỉ thẩm mỹ.
Write-Host '==> Bỏ outbound rewrite Remove X-Powered-By (ổn định IIS)'
try {
  $rulePath = "IIS:\Sites\$SiteName"
  $existing = $null
  try {
    $existing = Get-WebConfiguration -PSPath $rulePath `
      -Filter "system.webServer/rewrite/outboundRules/rule[@name='Remove X-Powered-By']" `
      -ErrorAction Stop
  } catch { $existing = $null }
  if ($existing) {
    Remove-WebConfigurationProperty -PSPath $rulePath `
      -Filter 'system.webServer/rewrite/outboundRules' `
      -Name '.' -AtElement @{ name = 'Remove X-Powered-By' }
    Write-Host '    Đã gỡ rule Remove X-Powered-By'
  } else {
    Write-Host '    Không có rule outbound (OK)'
  }
} catch {
  Write-Host "    $($_.Exception.Message)" -ForegroundColor Yellow
}
Write-Host '    (X-Powered-By: ARR/3.0 có thể còn — chấp nhận được, không làm sập site)'

Write-Host '==> Recycle IIS (không reboot máy)'
$recycled = $false
try {
  & iisreset /noforce 2>&1 | Out-Host
  if ($LASTEXITCODE -eq 0) { $recycled = $true }
} catch { }

if (-not $recycled) {
  Write-Host '    iisreset thất bại — thử Restart-Service W3SVC...' -ForegroundColor Yellow
  try {
    Restart-Service W3SVC -Force -ErrorAction Stop
    $recycled = $true
    Write-Host '    Đã Restart-Service W3SVC'
  } catch {
    Write-Host "    Không recycle được: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host '    Headers thường vẫn đã ghi vào config; thử mở site hoặc restart App Pool trong IIS Manager.'
  }
}

if ($IncludeTls) {
  Write-Host '==> Schannel TLS 1.2 + 1.3 (tắt 1.0 / 1.1)'
  function Set-TlsProtocol([string]$Name, [bool]$EnableClient, [bool]$EnableServer) {
    $base = "HKLM:\SYSTEM\CurrentControlSet\Control\SecurityProviders\SCHANNEL\Protocols\$Name"
    foreach ($role in @('Client', 'Server')) {
      $path = Join-Path $base $role
      New-Item -Path $path -Force | Out-Null
      $enabled = if ($role -eq 'Client') { $EnableClient } else { $EnableServer }
      New-ItemProperty -Path $path -Name 'Enabled' -Value ($(if ($enabled) { 1 } else { 0 })) -PropertyType DWord -Force | Out-Null
      New-ItemProperty -Path $path -Name 'DisabledByDefault' -Value ($(if ($enabled) { 0 } else { 1 })) -PropertyType DWord -Force | Out-Null
    }
  }
  Set-TlsProtocol 'SSL 2.0' $false $false
  Set-TlsProtocol 'SSL 3.0' $false $false
  Set-TlsProtocol 'TLS 1.0' $false $false
  Set-TlsProtocol 'TLS 1.1' $false $false
  Set-TlsProtocol 'TLS 1.2' $true $true
  Set-TlsProtocol 'TLS 1.3' $true $true
  Write-Host ''
  Write-Host 'Đã ghi registry TLS. Cần REBOOT Windows lúc bảo trì để Schannel nhận.' -ForegroundColor Yellow
} else {
  Write-Host ''
  Write-Host 'Chưa đụng TLS. Muốn cấu hình TLS: .\harden-iis.ps1 -IncludeTls (rồi reboot lúc bảo trì).'
}

Write-Host ''
Write-Host 'Kiểm tra: curl.exe -I https://office.batecoportal.vn'
Write-Host '  Cần thấy Strict-Transport-Security, X-Frame-Options, ...'
