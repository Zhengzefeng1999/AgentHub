param(
 [switch]$IncludeUI,
 [switch]$VerifyPackage,
 [switch]$UseProductionHome
)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$tempHome = $null
$origHome = $env:AGENTHUB_HOME
$origIp = $env:P1_IP

function Test-PyModule([string]$PyExe, [string]$ModuleName) {
 $old = $ErrorActionPreference
 try {
  $ErrorActionPreference = 'Continue'
  & $PyExe -c "import $ModuleName" 2>$null | Out-Null
  return ($LASTEXITCODE -eq 0)
 } catch {
  return $false
 } finally {
  $ErrorActionPreference = $old
 }
}

function New-LoopbackTestHome {
 $dir = Join-Path ([IO.Path]::GetTempPath()) ('ah-verify-' + [guid]::NewGuid().ToString('N').Substring(0, 10))
 New-Item -ItemType Directory -Path $dir -Force | Out-Null
 $toolsRoot = if ($env:AGENTHUB_TOOLS) { $env:AGENTHUB_TOOLS } else { 'D:\Tools\AgentHub' }
 $pyCandidates = @(
  (Join-Path $toolsRoot 'venv\Scripts\python.exe'),
  (Join-Path $toolsRoot 'python\python.exe'),
  'python',
  'D:\Python\python.exe'
 )
 $certPy = $null
 foreach ($cand in $pyCandidates) {
  if ($cand -ne 'python' -and -not (Test-Path -LiteralPath $cand)) { continue }
  if (Test-PyModule $cand 'cryptography') { $certPy = $cand; break }
 }
 if ($certPy) {
  $genCert = @"
import datetime as dt, ipaddress, pathlib, sys
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID
out = pathlib.Path(sys.argv[1])
key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
now = dt.datetime.now(dt.timezone.utc)
name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, 'AgentHub-Test-Loopback')])
cert = (
    x509.CertificateBuilder()
    .subject_name(name)
    .issuer_name(name)
    .public_key(key.public_key())
    .serial_number(x509.random_serial_number())
    .not_valid_before(now - dt.timedelta(minutes=10))
    .not_valid_after(now + dt.timedelta(days=2))
    .add_extension(x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address('127.0.0.1'))]), critical=False)
    .sign(key, hashes.SHA256())
)
(out / 'host.key').write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
(out / 'host.crt').write_bytes(cert.public_bytes(serialization.Encoding.PEM))
"@
  & $certPy -c $genCert $dir
  if ($LASTEXITCODE -ne 0) { throw "Failed to generate isolated loopback TLS certificate in $dir" }
 } else {
  $openssl = Get-Command openssl -ErrorAction SilentlyContinue
  if (-not $openssl) { throw 'Neither python cryptography nor openssl is available to generate isolated loopback TLS cert' }
  & $openssl.Source req -x509 -newkey rsa:2048 -nodes -keyout (Join-Path $dir 'host.key') -out (Join-Path $dir 'host.crt') -days 2 -subj '/CN=AgentHub-Test-Loopback' -addext 'subjectAltName=IP:127.0.0.1' 2>$null
  if ($LASTEXITCODE -ne 0) { throw "openssl failed to generate isolated loopback TLS certificate in $dir" }
 }
 return $dir
}

function Test-ApkAssetsMatchSource {
 param(
  [string]$ApkPath,
  [string]$SourceAssetsDir,
  [string]$SourceJniDir = ''
 )
 Add-Type -AssemblyName System.IO.Compression.FileSystem
 $mismatches = @()
 $zip = [IO.Compression.ZipFile]::OpenRead($ApkPath)
 try {
  $srcRoot = (Resolve-Path -LiteralPath $SourceAssetsDir).Path.TrimEnd('\','/')
  $srcFiles = @(Get-ChildItem -LiteralPath $srcRoot -Recurse -File | Sort-Object FullName)
  foreach ($sf in $srcFiles) {
   $rel = $sf.FullName.Substring($srcRoot.Length + 1).Replace('\', '/')
   $entry = $zip.GetEntry("assets/$rel")
   if (-not $entry) {
    $mismatches += "missing:assets/$rel"
    continue
   }
   $srcHash = (Get-FileHash -LiteralPath $sf.FullName -Algorithm SHA256).Hash
   $st = $entry.Open()
   try {
    $apkHash = (Get-FileHash -InputStream $st -Algorithm SHA256).Hash
   } finally {
    $st.Dispose()
   }
   if ($srcHash -ne $apkHash) {
    $mismatches += "mismatch:assets/$rel"
   }
  }
  if ($SourceJniDir -and (Test-Path -LiteralPath $SourceJniDir)) {
   $jniRoot = (Resolve-Path -LiteralPath $SourceJniDir).Path.TrimEnd('\','/')
   $jniFiles = @(Get-ChildItem -LiteralPath $jniRoot -Recurse -File | Sort-Object FullName)
   foreach ($jf in $jniFiles) {
    $rel = $jf.FullName.Substring($jniRoot.Length + 1).Replace('\', '/')
    $entry = $zip.GetEntry("lib/$rel")
    if (-not $entry) {
     $mismatches += "missing:lib/$rel"
     continue
    }
    $srcHash = (Get-FileHash -LiteralPath $jf.FullName -Algorithm SHA256).Hash
    $st = $entry.Open()
    try {
     $apkHash = (Get-FileHash -InputStream $st -Algorithm SHA256).Hash
    } finally {
     $st.Dispose()
    }
    if ($srcHash -ne $apkHash) {
     $mismatches += "mismatch:lib/$rel"
    }
   }
  }
 } finally {
  $zip.Dispose()
 }
 return ,$mismatches
}

try {
 if ($UseProductionHome) {
  if (-not $env:AGENTHUB_HOME) {
   if (Test-Path 'D:\AgentHubData') { $env:AGENTHUB_HOME = 'D:\AgentHubData' }
   elseif ($env:LOCALAPPDATA -and (Test-Path (Join-Path $env:LOCALAPPDATA 'AgentHubData'))) { $env:AGENTHUB_HOME = Join-Path $env:LOCALAPPDATA 'AgentHubData' }
  }
  if (-not $env:P1_IP -and $env:AGENTHUB_HOME) {
   $statusPath = Join-Path $env:AGENTHUB_HOME 'status.json'
   if (Test-Path -LiteralPath $statusPath) {
    try { $env:P1_IP = (Get-Content -LiteralPath $statusPath -Raw | ConvertFrom-Json).ip } catch {}
   }
  }
 } else {
  # Batch 5 (0.7.11): Default to isolated temporary AGENTHUB_HOME + loopback-only cert (never reads production D:\AgentHubData!)
  $tempHome = New-LoopbackTestHome
  $env:AGENTHUB_HOME = $tempHome
  $env:P1_IP = '127.0.0.1'
  $env:HUB_LIVE_CHECK = ''
  Write-Host "[Left-Shift Isolation] Using temporary loopback AGENTHUB_HOME=$tempHome (P1_IP=127.0.0.1)"
 }

 Write-Host '[Left-Shift Gate 1/4] Running all Node backend, contract, JDK 17 native & stateful fuzz tests...'
 $nodeTests = @(Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'tests') -Filter '*.test.mjs' | Sort-Object Name | ForEach-Object { $_.FullName })
 if ($nodeTests.Count -eq 0) { throw 'No Node test suites found in tests/' }
 & node --test --test-concurrency=4 @nodeTests
 if ($LASTEXITCODE -ne 0) { throw "Node/Fuzz test gate failed (exit $LASTEXITCODE)" }

 if ([Environment]::OSVersion.Platform -eq [PlatformID]::Win32NT) {
  Write-Host '[Windows] Running isolated native Tk, tray and login tests...'
  $runtimeBase = if ($env:AGENTHUB_TOOLS) { $env:AGENTHUB_TOOLS } else { 'D:\Tools\AgentHub' }
  $nativePy = Join-Path $runtimeBase 'python\Scripts\python.exe'
  if (!(Test-Path -LiteralPath $nativePy)) { $nativePy = 'python' }
  & $nativePy -B (Join-Path $PSScriptRoot 'tests\windows_console.py')
  if ($LASTEXITCODE -ne 0) { throw "Windows native console tests failed (exit $LASTEXITCODE)" }
 }
 if ($IncludeUI) {
  Write-Host '[Left-Shift Gate 2/4] Running all Playwright UI E2E suites...'
  $pyExe = $null
  foreach ($cand in @('python', 'D:\Python\python.exe')) {
   if ($cand -ne 'python' -and -not (Test-Path -LiteralPath $cand)) { continue }
   if (Test-PyModule $cand 'playwright') { $pyExe = $cand; break }
  }
  if (-not $pyExe) { throw 'No Python interpreter with playwright installed found' }
  $uiTests = @(Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'tests') -Filter 'ui*.py' | Sort-Object Name)
  foreach ($f in $uiTests) {
   Write-Host "  -> $($f.Name)"
   & $pyExe $f.FullName
   if ($LASTEXITCODE -ne 0) { throw "Playwright UI gate failed on $($f.Name)" }
  }
 } else {
  Write-Host '[Left-Shift Gate 2/4] UI suites skipped (pass -IncludeUI for full browser gate).'
 }

 if ($VerifyPackage) {
  Write-Host '[Left-Shift Gate 3/4] Verifying built APK assets, signature, alignment, version manifest & stale-APK rejection...'
  $apkPath = Join-Path $PSScriptRoot 'dist\AgentHub.apk'
  $verPath = Join-Path $PSScriptRoot 'dist\version.json'
  if (-not (Test-Path -LiteralPath $apkPath) -or -not (Test-Path -LiteralPath $verPath)) {
   throw 'dist/AgentHub.apk or dist/version.json is missing; run android/build.ps1 first'
  }
  [xml]$mf = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'android\AndroidManifest.xml') -Raw -Encoding utf8
  $ns = 'http://schemas.android.com/apk/res/android'
  $mfVer = $mf.manifest.GetAttribute('versionName', $ns)
  $mfCode = [int]$mf.manifest.GetAttribute('versionCode', $ns)
  $verObj = Get-Content -LiteralPath $verPath -Raw -Encoding utf8 | ConvertFrom-Json
  $apkSha = (Get-FileHash -LiteralPath $apkPath -Algorithm SHA256).Hash.ToLower()
  $apkSize = [int64](Get-Item -LiteralPath $apkPath).Length
  if ($verObj.version -ne $mfVer -or [int]$verObj.code -ne $mfCode) {
   throw "version.json ($($verObj.version)/$($verObj.code)) does not match AndroidManifest.xml ($mfVer/$mfCode)"
  }
  if ($verObj.sha256.ToLower() -ne $apkSha -or [int64]$verObj.size -ne $apkSize) {
   throw "version.json sha256/size does not match dist/AgentHub.apk"
  }
  $hubMjsVer = ((Get-Content -LiteralPath (Join-Path $PSScriptRoot 'desktop\hub.mjs') -Raw -Encoding utf8) | Select-String -Pattern "VERSION='([^']+)'").Matches[0].Groups[1].Value
  if ($hubMjsVer -ne $mfVer) {
   throw "desktop/hub.mjs VERSION ($hubMjsVer) does not match AndroidManifest.xml ($mfVer)"
  }
  $mismatches = Test-ApkAssetsMatchSource -ApkPath $apkPath -SourceAssetsDir (Join-Path $PSScriptRoot 'android\assets') -SourceJniDir (Join-Path $PSScriptRoot 'android\jniLibs')
  if ($mismatches.Count -gt 0) {
   throw ("APK internal assets out of sync with android/assets: " + ($mismatches -join ', '))
  }
  # Negative control: intentionally create a stale APK copy with a mutated asset entry and verify detector blocks it!
  $staleApk = Join-Path ([IO.Path]::GetTempPath()) ('ah-stale-' + [guid]::NewGuid().ToString('N').Substring(0, 8) + '.apk')
  try {
   Copy-Item -LiteralPath $apkPath -Destination $staleApk -Force
   Add-Type -AssemblyName System.IO.Compression.FileSystem
   $sz = [IO.Compression.ZipFile]::Open($staleApk, [IO.Compression.ZipArchiveMode]::Update)
   try {
    $e = $sz.GetEntry('assets/hub.js')
    if ($e) { $e.Delete() }
    $ne = $sz.CreateEntry('assets/hub.js')
    $sw = [IO.StreamWriter]::new($ne.Open())
    try { $sw.Write('// stale-negative-control') } finally { $sw.Dispose() }
   } finally { $sz.Dispose() }
   $negRes = Test-ApkAssetsMatchSource -ApkPath $staleApk -SourceAssetsDir (Join-Path $PSScriptRoot 'android\assets')
   if (-not ($negRes -contains 'mismatch:assets/hub.js')) {
    throw 'Negative control failed: stale APK asset mismatch was NOT detected!'
   }
  } finally {
   if (Test-Path -LiteralPath $staleApk) { Remove-Item -LiteralPath $staleApk -Force -ErrorAction SilentlyContinue }
  }
  $toolsRoot = if ($env:AGENTHUB_TOOLS) { $env:AGENTHUB_TOOLS } else { 'D:\Tools\AgentHub' }
  $buildTools = Join-Path $toolsRoot 'sdk\build-tools\35.0.0'
  $javaExe = if (Test-Path 'D:\Java\bin\java.exe') { 'D:\Java\bin\java.exe' } else { 'java' }
  $apkSignerJar = Join-Path $buildTools 'lib\apksigner.jar'
  $zipAlignExe = Join-Path $buildTools 'zipalign.exe'
  $aapt2Exe = Join-Path $buildTools 'aapt2.exe'
  # G0: Strict verification — missing Android build tools MUST fail the release gate, never silently pass!
  if (-not (Test-Path -LiteralPath $apkSignerJar)) { throw "Required apksigner.jar missing at $apkSignerJar" }
  if (-not (Test-Path -LiteralPath $zipAlignExe)) { throw "Required zipalign.exe missing at $zipAlignExe" }
  if (-not (Test-Path -LiteralPath $aapt2Exe)) { throw "Required aapt2.exe missing at $aapt2Exe" }
  $verifyApkTmp = Join-Path ([IO.Path]::GetTempPath()) ('ah-verify-sig-' + [guid]::NewGuid().ToString('N').Substring(0, 8) + '.apk')
  try {
   Copy-Item -LiteralPath $apkPath -Destination $verifyApkTmp -Force
   $badging = (& $aapt2Exe dump badging $verifyApkTmp 2>&1) | Out-String
   if ($LASTEXITCODE -ne 0) { throw "aapt2 dump badging failed for $apkPath" }
   if ($badging -notmatch "package:\s+name='dev\.agenthub\.mobile'\s+versionCode='$mfCode'\s+versionName='$mfVer'") {
    throw "APK badging mismatch: expected package=dev.agenthub.mobile versionCode=$mfCode versionName=$mfVer"
   }
   $sigOut = (& $javaExe -jar $apkSignerJar verify --print-certs $verifyApkTmp 2>&1) | Out-String
   if ($LASTEXITCODE -ne 0) { throw "apksigner verify failed for $apkPath`n$sigOut" }
   if ($sigOut -notmatch 'Signer #1 certificate SHA-256 digest:\s*([0-9a-fA-F]{64})') {
    throw "apksigner did not report Signer #1 SHA-256 digest"
   }
   $apkCertDigest = $Matches[1].ToLower()
   # G0: Verify APK is signed with the expected legacy release certificate (prevents accidental keystore replacement)
   $expectedCertDigest = if ($env:AGENTHUB_EXPECTED_CERT_SHA256) { $env:AGENTHUB_EXPECTED_CERT_SHA256.ToLower().Trim() } else { '2c05097580095e8ae024fb73bfaf56657e3934613bdc887fb3bb4238867ef0b8' }
   if ($apkCertDigest -ne $expectedCertDigest) {
    throw "APK signing certificate mismatch! Expected $expectedCertDigest, got $apkCertDigest (would break in-place upgrade on existing devices)"
   }
   & $zipAlignExe -c 4 $verifyApkTmp
   if ($LASTEXITCODE -ne 0) { throw "zipalign -c 4 failed for $apkPath" }
  } finally {
   if (Test-Path -LiteralPath $verifyApkTmp) { Remove-Item -LiteralPath $verifyApkTmp -Force -ErrorAction SilentlyContinue }
  }
  Write-Host "  APK verified: dev.agenthub.mobile v$mfVer (code=$mfCode, sha256=$($apkSha.Substring(0,12))..., cert=$($apkCertDigest.Substring(0,12))..., all assets byte-identical, stale-APK guard verified)"
  if ($IncludeUI) {
   $apk54 = Join-Path $PSScriptRoot 'dist\AgentHub-0.18.1-build54.apk'
   $apk55 = Join-Path $PSScriptRoot 'dist\AgentHub-0.19.0-build55.apk'
   $apk56 = Join-Path $PSScriptRoot 'dist\AgentHub-0.19.1-build56.apk'
   $upgScript = Join-Path $PSScriptRoot 'tests\upgrade_0180.py'
   if (-not (Test-Path -LiteralPath $apk54)) { throw "Required archive APK missing: $apk54" }
   if (-not (Test-Path -LiteralPath $apk55)) { throw "Required archive APK missing: $apk55" }
   if (-not (Test-Path -LiteralPath $upgScript)) { throw "Required upgrade script missing: $upgScript" }
   Write-Host '  Running signed-APK asset migration checks (54 -> 55 -> 56 -> current)...'
   & $pyExe $upgScript $apk54 $apk55
   if ($LASTEXITCODE -ne 0) { throw 'APK migration check failed (0.18.1 build 54 -> 0.19.0 build 55)' }
   if ($mfCode -eq 56) {
    & $pyExe $upgScript $apk55 $apkPath
    if ($LASTEXITCODE -ne 0) { throw 'APK migration check failed (0.19.0 build 55 -> 0.19.1 build 56)' }
   } elseif ($mfCode -ge 57) {
    if (-not (Test-Path -LiteralPath $apk56)) { throw "Required archive APK missing: $apk56" }
    & $pyExe $upgScript $apk55 $apk56
    if ($LASTEXITCODE -ne 0) { throw 'APK migration check failed (0.19.0 build 55 -> 0.19.1 build 56)' }
    & $pyExe $upgScript $apk56 $apkPath
    if ($LASTEXITCODE -ne 0) { throw "APK migration check failed (0.19.1 build 56 -> $mfVer build $mfCode)" }
   }
  }
 } else {
  Write-Host '[Left-Shift Gate 3/4] APK package consistency check skipped (pass -VerifyPackage to verify dist/AgentHub.apk).'
 }

 Write-Host '[Left-Shift Gate 4/4] Verifying agentctl share redaction safety on docs...'
 $agentctlMjs = Join-Path $HOME '.agentctl\current\agentctl.mjs'
 foreach ($doc in @('README.md', 'STATUS.md', 'ACCEPTANCE-0.17.0.md', 'ACCEPTANCE-0.18.0.md', 'ACCEPTANCE-0.20.0.md', 'ACCEPTANCE-1.0.0.md', 'P1验证记录.md')) {
  if (Test-Path -LiteralPath $doc) {
   $raw = if (Test-Path -LiteralPath $agentctlMjs) { & node --no-warnings $agentctlMjs share --file $doc } else { & agentctl share --file $doc }
   $res = $raw | ConvertFrom-Json
   if (-not $res.safe) { throw "Share safety check failed for $doc" }
  }
 }

 Write-Host '[Left-Shift Gate PASSED] All automated invariants, fuzz sequences, contracts, package checks & redaction checks are green.'
} finally {
 if ($null -eq $origHome) { Remove-Item Env:AGENTHUB_HOME -ErrorAction SilentlyContinue } else { $env:AGENTHUB_HOME = $origHome }
 if ($null -eq $origIp) { Remove-Item Env:P1_IP -ErrorAction SilentlyContinue } else { $env:P1_IP = $origIp }
 if ($tempHome -and (Test-Path -LiteralPath $tempHome)) {
  Remove-Item -LiteralPath $tempHome -Recurse -Force -ErrorAction SilentlyContinue
 }
}
