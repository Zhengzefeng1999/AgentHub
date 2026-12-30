param([switch]$PanelOnly,[switch]$UpdatePhone)
. "$PSScriptRoot/init.ps1"
$toolsBase=if($env:AGENTHUB_TOOLS){$env:AGENTHUB_TOOLS}elseif(Test-Path 'D:\Tools\AgentHub'){'D:\Tools\AgentHub'}else{Join-Path $env:LOCALAPPDATA 'AgentHubTools'}
$python=Join-Path $toolsBase 'python\Scripts\python.exe'
$pythonw=Join-Path $toolsBase 'python\Scripts\pythonw.exe'
if(!(Test-Path $python)){& "$PSScriptRoot/prepare.ps1"}
elseif(!(Test-Path "$toolsBase\python\Lib\site-packages\pypdfium2-5.16.1.dist-info")){
 # Existing installations can still chat offline if PDF setup is unavailable.
 try { & "$PSScriptRoot/prepare.ps1" } catch { Write-Warning 'PDF preview unavailable. Retry desktop/prepare.ps1 when online.' }
}
if(!$PanelOnly){
 try{& "$PSScriptRoot/shortcuts.ps1"}catch{Write-Warning 'Shortcut unavailable'}
 $argList='"'+(Join-Path $PSScriptRoot 'window.py')+'"'
 if($UpdatePhone){$argList+=' --update-phone'}
 $launcher=if(Test-Path -LiteralPath $pythonw){$pythonw}else{$python}
 Start-Process -FilePath $launcher -ArgumentList $argList -WorkingDirectory $PSScriptRoot -WindowStyle Hidden
 return
}
$pyArgs=@((Join-Path $PSScriptRoot 'control.py'))
if($UpdatePhone){$pyArgs+='--update-phone'}
& $python @pyArgs
exit $LASTEXITCODE
