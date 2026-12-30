Option Explicit
Dim shell, fso, folder, pwsh, cmd, code
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
folder = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = folder
pwsh = shell.ExpandEnvironmentStrings("%ProgramFiles%\PowerShell\7\pwsh.exe")
If fso.FileExists(pwsh) Then
  cmd = """" & pwsh & """ -NoProfile -NonInteractive -File """ & folder & "\desktop\launch.ps1"""
Else
  cmd = "powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & folder & "\desktop\launch.ps1"""
End If
On Error Resume Next
code = shell.Run(cmd, 0, True)
If Err.Number <> 0 Or code <> 0 Then MsgBox "无法启动 AgentHub，请双击 AgentHub.cmd 查看安装或环境输出。", 48, "AgentHub"
