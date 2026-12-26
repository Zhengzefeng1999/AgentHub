$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'verify-release.ps1')
if($LASTEXITCODE -ne 0){throw 'Pre-package Left-Shift gate failed; aborting package creation'}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$names=@('AgentHub.cmd','dist/AgentHub.apk','dist/version.json','README.md','P1验证记录.md')
$names+=@(Get-ChildItem -LiteralPath desktop -File|Where-Object {$_.Extension -in '.mjs','.ps1','.txt','.py'}|ForEach-Object {'desktop/'+$_.Name})
$names+=@('android/assets/ZXing-LICENSE','android/assets/ZXing-NOTICE')
foreach($name in $names){
 if($name -match '\.(md|txt|html|json|csv)$'){
  $result=agentctl share --file $name|ConvertFrom-Json
  if(!$result.safe){throw "Check $name"}
 }
}
$ver='0.7.10'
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
}finally{$zip.Dispose()}
Move-Item -LiteralPath $temp -Destination $target -Force
"Verified entries: "+$names.Count
Get-FileHash $target|Format-List Hash
