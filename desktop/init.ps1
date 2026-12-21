$ErrorActionPreference='Stop'
$dir=if($env:AGENTHUB_HOME){$env:AGENTHUB_HOME}elseif(Test-Path 'D:\'){'D:\AgentHubData'}else{Join-Path $env:LOCALAPPDATA 'AgentHubData'}
$env:AGENTHUB_HOME=$dir
$env:PYTHONUTF8='1'
if(!(Test-Path -LiteralPath $dir)){
 New-Item -ItemType Directory -Path $dir -ErrorAction Stop | Out-Null
 $identity=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
 icacls.exe $dir /inheritance:r /grant:r "*$($identity):(OI)(CI)F" "*S-1-5-18:(OI)(CI)F" |Out-Null
 if($LASTEXITCODE -ne 0){throw 'Cannot set private ACL'}
}
$folder=Get-Item -LiteralPath $dir
if(($folder.Attributes -band [IO.FileAttributes]::ReparsePoint) -or !(Get-Acl $dir).AreAccessRulesProtected){throw 'Private directory required'}

