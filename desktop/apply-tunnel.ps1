# Sync AgentHub ingress to ProgramData cloudflared service config and restart service.
# Requires Administrator privileges (UAC prompt will appear if run non-elevated).
param(
  [Parameter(Mandatory=$true)][string]$Hostname,
  [int]$Port = 43728
)
$ErrorActionPreference = 'Stop'
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  Start-Process pwsh.exe -Verb RunAs -ArgumentList @('-NoProfile','-File',"`"$PSCommandPath`"",'-Hostname',$Hostname,'-Port',$Port) -Wait
  exit $LASTEXITCODE
}
$cfg = 'C:\ProgramData\cloudflared\config.yml'
if (!(Test-Path $cfg)) { throw "Missing $cfg" }
$text = Get-Content -LiteralPath $cfg -Raw -Encoding utf8
if ($text -notmatch [regex]::Escape($Hostname)) {
  $entry = "  - hostname: $Hostname`r`n    service: http://127.0.0.1:$Port`r`n"
  if ($text -match '(?m)^(\s*-\s*service:\s*http_status:404)') {
    $text = $text -replace '(?m)^(\s*-\s*service:\s*http_status:404)', ($entry + '$1')
  } else {
    $text = $text.TrimEnd() + "`r`n" + $entry
  }
  Set-Content -LiteralPath $cfg -Value $text -Encoding utf8 -NoNewline
  Write-Host "Added $Hostname -> http://127.0.0.1:$Port to $cfg"
} else {
  Write-Host "$Hostname already present in $cfg"
}
Restart-Service -Name 'Cloudflared' -Force
Start-Sleep -Seconds 2
$svc = Get-Service -Name 'Cloudflared'
Write-Host "Cloudflared service status: $($svc.Status)"
