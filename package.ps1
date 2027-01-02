param(
 [switch]$SkipBuild,
 [switch]$SkipUI
)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot

if (-not $SkipBuild) {
 Write-Host '[Package 1/3] Building fresh signed APK from current source tree...'
 & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'android\build.ps1')
 if ($LASTEXITCODE -ne 0) { throw 'APK build failed; aborting package creation' }
}

Write-Host '[Package 2/3] Running full Left-Shift release gate (Node + Fuzz + UI + APK Asset/Signature Parity)...'
$verifyArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $PSScriptRoot 'verify-release.ps1'), '-VerifyPackage')
if (-not $SkipUI) { $verifyArgs += '-IncludeUI' }
& powershell @verifyArgs
if ($LASTEXITCODE -ne 0) { throw 'Pre-package Left-Shift gate failed; aborting package creation' }

Write-Host '[Package 3/3] Assembling & cross-verifying Windows zip package...'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$names=@('AgentHub.cmd','AgentHub.vbs','dist/AgentHub.apk','dist/version.json','README.md','ACCEPTANCE-0.15.0.md','ACCEPTANCE-0.17.0.md','ACCEPTANCE-0.18.0.md','ACCEPTANCE-0.20.0.md','ACCEPTANCE-1.0.0.md','P1验证记录.md')
$names+=@(Get-ChildItem -LiteralPath desktop -File|Where-Object {$_.Extension -in '.mjs','.ps1','.txt','.py'}|ForEach-Object {'desktop/'+$_.Name})
if(Test-Path -LiteralPath 'desktop/easytier'){
 $names+=@(Get-ChildItem -LiteralPath 'desktop/easytier' -File|Sort-Object Name|ForEach-Object {'desktop/easytier/'+$_.Name})
}
$names+=@('android/assets/ZXing-LICENSE','android/assets/ZXing-NOTICE','android/assets/EasyTier-LICENSE','android/assets/EasyTier-GPL-3.0','android/assets/EasyTier-NOTICE')
$agentctlMjs = Join-Path $HOME '.agentctl\current\agentctl.mjs'
foreach($name in $names){
 if($name -match '\.(md|txt|html|json|csv)$'){
  $raw = if (Test-Path -LiteralPath $agentctlMjs) { & node --no-warnings $agentctlMjs share --file $name } else { & agentctl share --file $name }
  $result = $raw | ConvertFrom-Json
  if(!$result.safe){throw "Check $name"}
 }
}
$ver='0.20.0'
if(Test-Path 'dist/version.json'){try{$ver=(Get-Content -LiteralPath 'dist/version.json' -Raw|ConvertFrom-Json).version}catch{}}
$target=Join-Path "$PSScriptRoot\dist" ("AgentHub-Windows-$ver.zip")
$temp=Join-Path "$PSScriptRoot\dist" ('package-'+[guid]::NewGuid().ToString('N')+'.zip')
$zip=[IO.Compression.ZipFile]::Open($temp,'Create')
try{foreach($n in $names){
 [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,(Join-Path $PSScriptRoot $n),"AgentHub/$n")
}}finally{$zip.Dispose()}
$zip=[IO.Compression.ZipFile]::OpenRead($temp)
try{
 if($zip.Entries.Count -ne $names.Count){throw 'Entry count mismatch'}
 foreach($n in $names){
  $stream=$zip.GetEntry("AgentHub/$n").Open()
  try{if((Get-FileHash -InputStream $stream).Hash -ne (Get-FileHash -LiteralPath $n).Hash){throw "Mismatch $n"}}finally{$stream.Dispose()}
 }
 # Explicit standalone APK === zip-nested APK === dist/version.json sha256 check
 $verObj = Get-Content -LiteralPath 'dist/version.json' -Raw | ConvertFrom-Json
 $apkStream = $zip.GetEntry('AgentHub/dist/AgentHub.apk').Open()
 try { $nestedSha = (Get-FileHash -InputStream $apkStream -Algorithm SHA256).Hash.ToLower() } finally { $apkStream.Dispose() }
 if ($nestedSha -ne $verObj.sha256.ToLower()) { throw "Zip-nested APK sha256 ($nestedSha) does not match version.json ($($verObj.sha256))" }
}finally{$zip.Dispose()}
# G0: Unpack zip into isolated temp dir and verify desktop modules import & boot cleanly (catches missing files in package.ps1!)
$unpackTmp = Join-Path ([IO.Path]::GetTempPath()) ('ah-zip-smoke-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
try {
 [IO.Compression.ZipFile]::ExtractToDirectory($temp, $unpackTmp)
 $smokeScript = "import {VERSION} from './desktop/hub.mjs'; import './desktop/history.mjs'; import './desktop/message-search.mjs'; import './desktop/workspace-files.mjs'; import './desktop/workspace-git.mjs'; import './desktop/file-preview.mjs'; import './desktop/easytier.mjs'; if (VERSION !== '$ver') throw Error('version mismatch ' + VERSION); console.log('Unpacked ZIP smoke OK v' + VERSION);"
 Push-Location (Join-Path $unpackTmp 'AgentHub')
 try {
  & node --input-type=module -e $smokeScript
  if ($LASTEXITCODE -ne 0) { throw 'Unpacked ZIP desktop module smoke check failed!' }
 } finally { Pop-Location }
} finally {
 if (Test-Path -LiteralPath $unpackTmp) { Remove-Item -LiteralPath $unpackTmp -Recurse -Force -ErrorAction SilentlyContinue }
}
foreach($apkName in @("AgentHub-$ver.apk","AgentHub-$ver-build$($verObj.code).apk")){
 $dest=Join-Path "$PSScriptRoot\dist" $apkName
 Copy-Item -LiteralPath 'dist/AgentHub.apk' -Destination $dest -Force
 if((Get-FileHash -LiteralPath $dest).Hash -ne $verObj.sha256){throw "Versioned APK mismatch: $apkName"}
}
Move-Item -LiteralPath $temp -Destination $target -Force
"Verified entries: "+$names.Count
Get-FileHash $target|Format-List Hash
