$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$toolsRoot=if($env:AGENTHUB_TOOLS){$env:AGENTHUB_TOOLS}else{'D:\Tools\AgentHub'}
. "$PSScriptRoot/../desktop/init.ps1"
$env:JAVA_HOME='D:\Java'
$env:PATH="$env:JAVA_HOME\bin;"+$env:PATH
$env:TEMP="$toolsRoot\temp"
$env:TMP=$env:TEMP
$env:ANDROID_USER_HOME="$toolsRoot\android-user"
$build="$toolsRoot\sdk\build-tools\35.0.0"
$lib="$toolsRoot\sdk\platforms\android-35\android.jar"
$zx="$toolsRoot\zxing.jar"
if((Get-FileHash $zx).Hash -ne '8D8064C1636FDAEF7189DD9055C7D59950A8940A12F2293956446EC3C109FD82'){throw 'Check ZXing 3.5.3'}
$out=Join-Path $toolsRoot ('out\'+[guid]::NewGuid().ToString('N').Substring(0,10))
New-Item -Type Directory -Force "$out\classes","$toolsRoot\temp","../dist"|Out-Null
Copy-Item -LiteralPath 'res','assets','AndroidManifest.xml','src' -Destination $out -Recurse
if(Test-Path -LiteralPath 'jniLibs'){
 Copy-Item -LiteralPath 'jniLibs' -Destination "$out\lib" -Recurse
}
Set-Location $out
function Check-Build {if($LASTEXITCODE -ne 0){throw "Build command failed $LASTEXITCODE"}}
& "$build\aapt2.exe" compile --dir res -o "$out\res.zip"
Check-Build
& "$build\aapt2.exe" link -o "$out\app.apk" -I $lib --manifest AndroidManifest.xml -A assets "$out\res.zip"
Check-Build
$javaSources = @(Get-ChildItem -LiteralPath 'src' -Filter '*.java' -Recurse -File | Sort-Object FullName | ForEach-Object { $_.FullName })
javac -encoding UTF-8 --release 8 -classpath "$lib;$zx" -d "$out\classes" @javaSources
Check-Build
jar cf "$out\app.jar" -C "$out\classes" .
Check-Build
java -Xmx640m -cp "$build\lib\d8.jar" com.android.tools.r8.D8 --min-api 26 --lib $lib --output "$out" "$out\app.jar" $zx
Check-Build
jar uf "$out\app.apk" -C "$out" classes.dex
Check-Build
if(Test-Path -LiteralPath "$out\lib"){
 jar uf "$out\app.apk" -C "$out" lib
 Check-Build
}
& "$build\zipalign.exe" -f 4 "$out\app.apk" "$out\aligned.apk"
Check-Build
$vault=Join-Path $env:AGENTHUB_HOME 'signing'
New-Item -Type Directory -Path $vault -Force|Out-Null
$pass=Join-Path $vault 'pass.dpapi'
$p12=Join-Path $vault 'agenthub.p12'
if(!(Test-Path $pass)){
 if(Test-Path $p12){throw 'Signing credentials missing'}
 $value=[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
 ConvertTo-SecureString $value -AsPlainText -Force|ConvertFrom-SecureString|Set-Content $pass
}
$env:HUB_SIGN=(New-Object System.Net.NetworkCredential('',(Get-Content $pass|ConvertTo-SecureString))).Password
try {
 if(!(Test-Path $p12)){
  keytool -genkeypair -storetype PKCS12 -keystore $p12 -alias agenthub -storepass:env HUB_SIGN -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=AgentHub Personal'
  Check-Build
 }
 java -jar "$build\lib\apksigner.jar" sign --ks $p12 --ks-pass env:HUB_SIGN --out "$out\AgentHub.apk" "$out\aligned.apk"
 Check-Build
 java -jar "$build\lib\apksigner.jar" verify --verbose "$out\AgentHub.apk"
 Check-Build
 Set-Location $PSScriptRoot
 Copy-Item -LiteralPath "$out\AgentHub.apk" -Destination ../dist/AgentHub.apk
 $hashObj = Get-FileHash ../dist/AgentHub.apk -Algorithm SHA256
 $apkItem = Get-Item ../dist/AgentHub.apk
 [xml]$mf = Get-Content -LiteralPath 'AndroidManifest.xml' -Raw -Encoding utf8
 $ns = 'http://schemas.android.com/apk/res/android'
 $verName = $mf.manifest.GetAttribute('versionName', $ns)
 $verCode = [int]$mf.manifest.GetAttribute('versionCode', $ns)
 $verJson = (@{version=$verName; code=$verCode; sha256=$hashObj.Hash.ToLower(); size=[int64]$apkItem.Length; at=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()} | ConvertTo-Json -Compress)
 [IO.File]::WriteAllText((Join-Path $PSScriptRoot '..\dist\version.json'), $verJson, [Text.UTF8Encoding]::new($false))
 $hashObj | Format-List Hash
}finally{Remove-Item Env:HUB_SIGN -ErrorAction SilentlyContinue}


