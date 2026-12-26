param(
 [switch]$IncludeUI
)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

if (-not $env:AGENTHUB_HOME) {
 if (Test-Path 'D:\AgentHubData') { $env:AGENTHUB_HOME = 'D:\AgentHubData' }
 elseif ($env:LOCALAPPDATA -and (Test-Path (Join-Path $env:LOCALAPPDATA 'AgentHubData'))) { $env:AGENTHUB_HOME = Join-Path $env:LOCALAPPDATA 'AgentHubData' }
}
if (-not $env:P1_IP -and $env:AGENTHUB_HOME) {
 $statusPath = Join-Path $env:AGENTHUB_HOME 'status.json'
 if (Test-Path -LiteralPath $statusPath) {
  try { $env:P1_IP = (Get-Content -LiteralPath $statusPath -Raw | ConvertFrom-Json).ip } catch {}
 }
 $crtPath = Join-Path $env:AGENTHUB_HOME 'host.crt'
 if (-not $env:P1_IP -and (Test-Path -LiteralPath $crtPath)) {
  try {
   $sanIp = (& node -e "const fs=require('node:fs'),crypto=require('node:crypto');const c=new crypto.X509Certificate(fs.readFileSync(process.argv[1]));const m=(c.subjectAltName||'').match(/IP Address:([0-9.]+)/);if(m)process.stdout.write(m[1]);" $crtPath)
   if ($sanIp) { $env:P1_IP = $sanIp.Trim() }
  } catch {}
 }
}

Write-Host '[Left-Shift Gate 1/3] Running all Node backend, contract & 5,000+ stateful fuzz tests...'
$nodeTests = @(Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'tests') -Filter '*.test.mjs' | Sort-Object Name | ForEach-Object { $_.FullName })
if ($nodeTests.Count -eq 0) { throw 'No Node test suites found in tests/' }
& node --test @nodeTests
if ($LASTEXITCODE -ne 0) { throw "Node/Fuzz test gate failed (exit $LASTEXITCODE)" }

if ($IncludeUI) {
 Write-Host '[Left-Shift Gate 2/3] Running all Playwright UI E2E suites...'
 $pyExe = if (Test-Path 'D:\Python\python.exe') { 'D:\Python\python.exe' } else { 'python' }
 $uiTests = @(Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'tests') -Filter 'ui*.py' | Sort-Object Name)
 foreach ($f in $uiTests) {
  Write-Host "  -> $($f.Name)"
  & $pyExe $f.FullName
  if ($LASTEXITCODE -ne 0) { throw "Playwright UI gate failed on $($f.Name)" }
 }
} else {
 Write-Host '[Left-Shift Gate 2/3] UI suites skipped (pass -IncludeUI for full 19-suite browser gate).'
}

Write-Host '[Left-Shift Gate 3/3] Verifying agentctl share redaction safety on docs...'
$agentctlMjs = Join-Path $HOME '.agentctl\current\agentctl.mjs'
foreach ($doc in @('README.md', 'STATUS.md', 'P1验证记录.md')) {
 if (Test-Path -LiteralPath $doc) {
  $raw = if (Test-Path -LiteralPath $agentctlMjs) { & node --no-warnings $agentctlMjs share --file $doc } else { & agentctl share --file $doc }
  $res = $raw | ConvertFrom-Json
  if (-not $res.safe) { throw "Share safety check failed for $doc" }
 }
}

Write-Host '[Left-Shift Gate PASSED] All automated invariants, fuzz sequences, contracts & redaction checks are green.'
