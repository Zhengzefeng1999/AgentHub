# Only supervise an opted-in, running service. A user stop always wins.
. "$PSScriptRoot/init.ps1"
$settings=Join-Path $env:AGENTHUB_HOME 'settings.json'
$service=Join-Path $PSScriptRoot 'service.mjs'
$mutex=New-Object Threading.Mutex($false,'Local\AgentHub-Login')
$owns=$false
function Test-RunningEnabled {
 try {
  if(!(Test-Path -LiteralPath $settings)){return $false}
  return [bool](Get-Content -LiteralPath $settings -Raw -Encoding UTF8 | ConvertFrom-Json).running
 } catch {
  return $true
 }
}
try {
 try {$owns=$mutex.WaitOne(0)}catch [Threading.AbandonedMutexException] {$owns=$true}
 if(!$owns){return}
 $delay=5
 while(Test-Path -LiteralPath $settings){
  try{
   if(!(Test-RunningEnabled)){break}
   $node=(Get-Command node.exe -ErrorAction Stop).Source
   $live=Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue | Where-Object {
    $_.CommandLine -and ($_.CommandLine.Replace('/','\') -like ('*'+$service+'*'))
   }
   if(!$live){
    $since=Get-Date
    & $node $service 2>> (Join-Path $env:AGENTHUB_HOME 'service-stderr.log')
    if(((Get-Date)-$since).TotalSeconds -gt 60){$delay=5}
   }
  }catch{
   Add-Content -LiteralPath (Join-Path $env:AGENTHUB_HOME 'service-stderr.log') -Value "$(Get-Date -Format o) Login start failed ($($_.Exception.GetType().Name))"
  }
  if(!(Test-RunningEnabled)){break}
  Start-Sleep -Seconds $delay
  $delay=[Math]::Min(60,$delay*2)
 }
}finally{
 if($owns){$mutex.ReleaseMutex()}
 $mutex.Dispose()
}
