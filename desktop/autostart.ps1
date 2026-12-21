. "$PSScriptRoot/init.ps1"
if((Test-Path "$env:AGENTHUB_HOME/settings.json") -and (Get-Content "$env:AGENTHUB_HOME/settings.json" -Raw|ConvertFrom-Json).running){
 node "$PSScriptRoot/service.mjs"
}
