. "$PSScriptRoot/init.ps1"
$toolsBase=if($env:AGENTHUB_TOOLS){$env:AGENTHUB_TOOLS}elseif(Test-Path 'D:\Tools\AgentHub'){'D:\Tools\AgentHub'}else{Join-Path $env:LOCALAPPDATA 'AgentHubTools'}
$python=Join-Path $toolsBase 'python\Scripts\python.exe'
if(!(Test-Path $python)){& "$PSScriptRoot/prepare.ps1"}
& $python "$PSScriptRoot/control.py" --start
if($LASTEXITCODE){Write-Warning '服务暂未就绪。可在面板中重试或撤销配对。'}
& $python "$PSScriptRoot/control.py"
exit $LASTEXITCODE


