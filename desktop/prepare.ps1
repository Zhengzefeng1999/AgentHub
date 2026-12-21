$ErrorActionPreference='Stop'
$base=if($env:AGENTHUB_TOOLS){$env:AGENTHUB_TOOLS}elseif(Test-Path 'D:\Tools\AgentHub'){'D:\Tools\AgentHub'}else{Join-Path $env:LOCALAPPDATA 'AgentHubTools'}
New-Item -Type Directory -Path "$base\temp" -Force|Out-Null
$env:TEMP="$base\temp";$env:TMP=$env:TEMP
$env:PIP_CACHE_DIR="$base\pip-cache"
$python=if(Test-Path 'D:\Python\python.exe'){'D:\Python\python.exe'}else{'python'}
if(!(Test-Path "$base\python\Scripts\python.exe")){
 & $python -m venv "$base\python"
 if($LASTEXITCODE){throw 'Python 3.10+ with venv and Tk is required'}
}
& "$base\python\Scripts\python.exe" -m pip install --only-binary=:all: --disable-pip-version-check -r "$PSScriptRoot\requirements.txt"
if($LASTEXITCODE){throw 'Install failed'}

