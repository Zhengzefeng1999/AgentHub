# Recreate the build dependencies on an authorized Android development machine.
$ErrorActionPreference='Stop'
$base=if($env:AGENTHUB_TOOLS){$env:AGENTHUB_TOOLS}else{'D:\Tools\AgentHub'}
New-Item -ItemType Directory -Force $base|Out-Null
function Get-VerifiedArtifact($url,$name,$hash){
 $archive=Join-Path $base $name
 if(!(Test-Path -LiteralPath $archive)){
  Invoke-WebRequest -Uri $url -OutFile $archive
 }
 $algorithm=if($hash.Length -eq 40){'SHA1'}else{'SHA256'}
 if((Get-FileHash -LiteralPath $archive -Algorithm $algorithm).Hash -ne $hash){throw "Package mismatch: $name"}
}
function Install-AndroidPart($name,$hash,$dest){
 Get-VerifiedArtifact "https://dl.google.com/android/repository/$name" $name $hash
 $target=Join-Path "$base\sdk" $dest
 if(Test-Path -LiteralPath $target){return}
 $temp=Join-Path "$base\unpack" ([guid]::NewGuid().ToString('N'))
 Expand-Archive -LiteralPath (Join-Path $base $name) -DestinationPath $temp
 $dirs=@(Get-ChildItem $temp -Directory)
 if($dirs.Count -ne 1){throw "Unexpected archive layout"}
 New-Item -ItemType Directory -Force (Split-Path $target -Parent)|Out-Null
 Move-Item -LiteralPath $dirs[0].FullName -Destination $target
}
Install-AndroidPart 'platform-35_r02.zip' '0bb560a90a7a2cbd0dd8348224d518b638fe7949' 'platforms\android-35'
Install-AndroidPart 'build-tools_r35_windows.zip' 'af059bb67cf7786f45ee0db85e2d24985df1b4b6' 'build-tools\35.0.0'
Install-AndroidPart 'platform-tools_r37.0.4-win.zip' '1f41bf0a29e264e62226a9800c7e5b7c0f2b39e8' 'platform-tools'
Get-VerifiedArtifact 'https://repo.maven.apache.org/maven2/com/google/zxing/core/3.5.3/core-3.5.3.jar' 'zxing.jar' '8D8064C1636FDAEF7189DD9055C7D59950A8940A12F2293956446EC3C109FD82'

