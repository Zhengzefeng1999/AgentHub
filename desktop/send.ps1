$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$ae=[System.Windows.Automation.AutomationElement];$ts=[System.Windows.Automation.TreeScope];$co=[System.Windows.Automation.Condition];$vp=[System.Windows.Automation.ValuePattern]::Pattern;$ip=[System.Windows.Automation.InvokePattern]::Pattern
function Get-AppView([string]$app) {
 $proc=@(Get-Process -Name $app | Where-Object {$_.MainWindowHandle -ne 0})
 if($proc.Count -ne 1){throw 'Ambiguous window'}
 $script:w=$ae::FromHandle($proc[0].MainWindowHandle)
 $script:all=$w.FindAll($ts::Descendants,$co::TrueCondition)
}
function Get-Controls([string]$type) {
 $all | Where-Object {$_.Current.ControlType.ProgrammaticName -eq "ControlType.$type"}
}
function Invoke-One([string]$label) {
 $buttons=@(Get-Controls Button |Where-Object {$_.Current.Name -eq $label -and $_.Current.IsEnabled })
 if($buttons.Count -ne 1){throw "No unique button"}
 $buttons[0].GetCurrentPattern($ip).Invoke()
}
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class HubWindow {
 [DllImport("user32.dll")] public static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
 [DllImport("user32.dll")] public static extern bool CloseDesktop(IntPtr h);
 [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h,int n);
 [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
}
"@
function Open-View($app){
 $ps0=@(Get-Process -Name $app|Where-Object {$_.MainWindowHandle -ne 0})
 if($ps0.Count -ne 1){throw 'Ambiguous window'}
 $script:hw=$ps0[0].MainWindowHandle
 if([HubWindow]::IsIconic($hw)){[void][HubWindow]::ShowWindowAsync($hw,9);Start-Sleep -Milliseconds 400}
 [void][HubWindow]::SetForegroundWindow($hw)
 Start-Sleep -Milliseconds 350
 Get-AppView $app
}
function Get-Editor($app) {
 $es=if($app -eq 'Antigravity'){@(Get-Controls ComboBox|Where-Object {$_.Current.Name -eq 'Message input'})}else{@(Get-Controls Edit|Where-Object {$_.Current.ClassName -like 'ProseMirror*'})}
 if(@($es).Count -ne 1){throw 'Input ambiguous'}
 return $es
}
function Get-EditorText($app) {
 (Get-Editor $app).GetCurrentPattern($vp).Current.Value.Trim()
}

[Console]::InputEncoding=[Text.Encoding]::UTF8
function Deny($reason){[Console]::Out.WriteLine($reason);exit 2}
$expand=[System.Windows.Automation.ExpandCollapsePattern]::Pattern
function Get-Projects {
 $items=@(Get-Controls Button|Where-Object {$_.Current.IsEnabled -and $_.Current.Name -cmatch '^在 (.{1,90}) 中开始新聊天$'}|ForEach-Object {$_.Current.Name -creplace '^在 (.+) 中开始新聊天$','$1'})
 @($items|Group-Object|Where-Object {$_.Count -eq 1}|ForEach-Object {$_.Name})
}
function Get-Picker {
 $choices=@(Get-Controls Button|Where-Object {$_.Current.IsEnabled -and !$_.Current.IsOffscreen -and $(if($app -eq 'ChatGPT'){
  $_.Current.ClassName -match 'h-token-button-composer' -and $_.Current.Name -match '^(GPT-|o[1-9]|默认|自动|Auto|Default)'
 }else{$_.Current.Name -cmatch '^Select model, current: '})})
 if($choices.Count -ne 1){Deny 'model'}
 return $choices[0]
}
function Get-ModelName {
 $s=(Get-Picker).Current.Name
 return (($s -replace '^Select model, current: ','') -split '\s*\xA0\s*')[0].Trim()
}
function Close-Models {
 [void][HubWindow]::PostMessage($hw,256,27,1)
 [void][HubWindow]::PostMessage($hw,257,27,1)
 Start-Sleep -Milliseconds 260
 Get-AppView $app
}
function Read-Models {
 $picker=(Get-Picker).GetCurrentPattern($expand)
 if($picker.Current.ExpandCollapseState.ToString() -eq 'Expanded'){Deny 'busy'}
 $picker.Expand()
 Start-Sleep -Milliseconds 430
 Get-AppView $app
 if($app -eq 'ChatGPT'){
  $switch=@(Get-Controls MenuItem|Where-Object {$_.Current.Name -in '选择模型','Select model'})
  if($switch.Count -eq 1){$switch[0].GetCurrentPattern($ip).Invoke();Start-Sleep -Milliseconds 400;Get-AppView $app}
  $options=@(Get-Controls RadioButton |Where-Object {$_.Current.ClassName -match 'itemBase-' -and $_.Current.Name -cmatch '^(GPT-|o[1-9])'})
 }else{
  $options=@(Get-Controls MenuItem|Where-Object {$_.Current.ClassName -match '^agy-overlay-item' -and $_.Current.Name -cmatch '^(Gemini |Claude |GPT-|Orchestrator Gemini )'})
 }
 foreach($x in $options){
  if(!$x.Current.IsEnabled -or $x.Current.Name -match '升级|Upgrade|locked|quota|限额|已锁定'){continue}
  $name=($x.Current.Name -replace ' (新|New|For your .+|The precursor .+)$','').Trim()
  if($name.Length -le 90){[pscustomobject]@{label=$name;item=$x}}
 }
}
function Set-RequestedModel {
 if(!$data.model -or (Get-ModelName) -ceq $data.model){return}
 $matches0=@(Read-Models|Where-Object {$_.label -ceq $data.model})
 if($matches0.Count -ne 1){Close-Models;Deny 'model'}
 $item=$matches0[0].item
 if($app -eq 'ChatGPT'){$item.GetCurrentPattern($ip).Invoke()}
 else{$item.GetCurrentPattern($expand).Expand()}
 Start-Sleep -Milliseconds 700;Get-AppView $app
 if((Get-ModelName) -cne $data.model){Deny 'model'}
}
function Assert-NoDraft {
 if(@(Get-Controls Edit|Where-Object {$_.Current.ClassName -like 'ProseMirror*' -and $_.GetCurrentPattern($vp).Current.Value.Trim()}).Count){Deny 'draft'}
 if($app -eq 'Antigravity' -and (Get-EditorText $app)){Deny 'draft'}
}
function Test-NewTarget {
 $buttons=@(Get-Controls Button |ForEach-Object {$_.Current.Name})
 if($app -eq 'ChatGPT'){return ($buttons -ccontains ('切换项目：'+$data.project))}
 $docs=@(Get-Controls Document|Where-Object {$_.GetCurrentPattern($vp).Current.Value -match '^https?://(localhost|127\.0\.0\.1):[0-9]+/(\?.*)?$'})
 return ($docs.Count -eq 1 -and $buttons -ccontains 'Where the agent runs, current: This Computer' -and @($buttons -cmatch '^Select project, current: ').Count -eq 1)
}
function Test-Target {
 if($data.create){return Test-NewTarget}
 if($app -eq 'Antigravity'){
  $seen=@(Get-Controls Document|Where-Object { $_.GetCurrentPattern($vp).Current.Value -match '://[^/]+/c/([a-z0-9-]+)' -and $Matches[1] -ceq $data.key })
  return ($seen.Count -eq 1)
 }
 $docs=@(Get-Controls Document|Where-Object {$_.Current.Name -ceq $data.title})
 if($docs.Count -ne 1){return $false}
 $labels=@(Get-Controls Text|ForEach-Object {$_.Current.Name.Trim()})
 return ($labels -ccontains $data.anchors[-1])
}
function Assert-Idle {
 $edit=Get-Editor $app
 if(@(Get-Controls Button|Where-Object {$_.Current.Name -match '^(停止|Stop|Stop generating|Stop response|Cancel generation|停止响应)$'}).Count){Deny 'busy'}
 if($edit.GetCurrentPattern($vp).Current.Value.Trim()){Deny 'draft'}
}
try {
 $data=([Console]::In.ReadToEnd()|ConvertFrom-Json)
 if($data.kind -notin 'Antigravity','Codex' -or $data.text.Length -gt 1800 -or $data.text -match '[\x00-\x1f\x7f]'){Deny 'mismatch'}
 $app=if($data.kind -eq 'Codex'){'ChatGPT'}else{'Antigravity'}
 $desk=[HubWindow]::OpenInputDesktop(0,$false,0x0100)
 if(!$desk.ToInt64()){Deny 'locked'}
 [void][HubWindow]::CloseDesktop($desk)
 Open-View $app
 if($data.action -eq 'projects'){
  @{projects=@(Get-Projects)}|ConvertTo-Json -Compress;exit 0
 }
 if($data.action -eq 'models'){
  $current=Get-ModelName
  $list=@(Read-Models|ForEach-Object {$_.label})
  Close-Models
  if(!$list.Count){Deny 'model'}
  @{models=$list;current=$current}|ConvertTo-Json -Compress;exit 0
 }
 if($data.create){
  Assert-NoDraft
  if($app -eq 'ChatGPT'){
   if(@(Get-Projects) -cnotcontains $data.project){Deny 'project'}
   Invoke-One ('在 '+$data.project+' 中开始新聊天')
  }else{Invoke-One 'New Conversation'}
  Start-Sleep -Milliseconds 1400;Get-AppView $app
 }elseif(!(Test-Target)){
  Assert-NoDraft
  $name=if($app -eq 'Antigravity'){'Conversation: '+$data.title}else{$data.title}
  $choices=@(Get-Controls Button|Where-Object {$_.Current.Name -ceq $name -and ($app -eq 'Antigravity' -or $_.Current.ClassName -match '\bsidebar-item\b') -and $_.Current.IsEnabled -and !$_.Current.IsOffscreen -and [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($_).Current.ControlType.ProgrammaticName -ne 'ControlType.ToolBar'})
  if($choices.Count -ne 1){Deny 'select'}
  $choices[0].GetCurrentPattern($ip).Invoke()
  Start-Sleep -Milliseconds 1200
  Get-AppView $app
 }
 if(!(Test-Target)){Deny 'select'}
 Assert-Idle
 Set-RequestedModel
 if(!(Test-Target)){Deny 'changed'}
 Assert-Idle
 if($data.dry){'ok';exit 0}
 $edit=Get-Editor $app
 for($i=0;$i -lt 3;$i++){
  [void][HubWindow]::SetForegroundWindow($hw)
  $edit.SetFocus()
  Start-Sleep -Milliseconds 240
  if($edit.Current.HasKeyboardFocus -and [HubWindow]::GetForegroundWindow() -eq $hw){break}
 }
 if(!$edit.Current.HasKeyboardFocus -or [HubWindow]::GetForegroundWindow() -ne $hw){Deny 'focus'}
 foreach($ch in $data.text.ToCharArray()){
  if([HubWindow]::GetForegroundWindow() -ne $hw -or !$edit.Current.HasKeyboardFocus){Deny 'focus'}
  if(![HubWindow]::PostMessage($hw,258,[int]$ch,1)){Deny 'mismatch'}
 }
 Start-Sleep -Milliseconds 480
 Get-AppView $app
 if(!(Test-Target)){Deny 'changed'}
 if($data.model -and (Get-ModelName) -cne $data.model){Deny 'model'}
 if((Get-EditorText $app) -cne $data.text -or [HubWindow]::GetForegroundWindow() -ne $hw){Deny 'mismatch'}
 $send=if($app -eq 'Antigravity'){'Send message'}else{'发送'}
 $buttons=@(Get-Controls Button |Where-Object {$_.Current.Name -ceq $send -and $_.Current.IsEnabled -and !$_.Current.IsOffscreen})
 if($buttons.Count -ne 1){Deny 'mismatch'}
 $buttons[0].GetCurrentPattern($ip).Invoke()
 'ok'
}catch{Deny 'uncertain'}
