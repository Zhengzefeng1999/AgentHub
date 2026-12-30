$ErrorActionPreference='Stop'
. "$PSScriptRoot/init.ps1"
$toolsBase=if($env:AGENTHUB_TOOLS){$env:AGENTHUB_TOOLS}elseif(Test-Path 'D:\Tools\AgentHub'){'D:\Tools\AgentHub'}else{Join-Path $env:LOCALAPPDATA 'AgentHubTools'}
$pyw=Join-Path $toolsBase 'python\Scripts\pythonw.exe'
$entry=Join-Path $PSScriptRoot 'window.py'
if(!(Test-Path -LiteralPath $pyw) -or !(Test-Path -LiteralPath $entry)){throw 'Missing panel runtime'}
$icon=Join-Path $env:AGENTHUB_HOME 'AgentHub.ico'
& (Join-Path $toolsBase 'python\Scripts\python.exe') "$PSScriptRoot/control.py" --icon
if($LASTEXITCODE -ne 0){throw 'Icon generation failed'}
$sh=New-Object -ComObject WScript.Shell
foreach($folder in 'DesktopDirectory','Programs'){
 $dest=[Environment]::GetFolderPath($folder)
 if(!$dest -or !(Test-Path -LiteralPath $dest)){continue}
 $linkPath=Join-Path $dest 'AgentHub.lnk'
 $link=$sh.CreateShortcut($linkPath)
 if((Test-Path -LiteralPath $linkPath) -and $link.TargetPath -ne $pyw -and $link.TargetPath -ne (Join-Path (Split-Path $PSScriptRoot) 'AgentHub.cmd')){continue}
 $link.TargetPath=$pyw
 $link.Arguments='"'+$entry+'"'
 $link.WorkingDirectory=$PSScriptRoot
 $link.IconLocation=$icon+',0'
 $link.Description='AgentHub'
 $link.Save()
}
