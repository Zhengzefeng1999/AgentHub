"""Windowless entry for the Windows shortcuts and per-user login."""
import ctypes
import os
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parent

def find_powershell():
    pwsh = Path(os.environ.get('ProgramFiles', r'C:\Program Files')) / 'PowerShell/7/pwsh.exe'
    if pwsh.is_file():
        return str(pwsh), False
    found_pwsh = shutil.which('pwsh.exe')
    if found_pwsh:
        return found_pwsh, False
    return shutil.which('powershell.exe') or 'powershell.exe', True

def main():
    watch = '--watch' in sys.argv
    update_phone = '--update-phone' in sys.argv
    script = ROOT / ('autostart.ps1' if watch else 'launch.ps1')
    shell_exe, is_winps = find_powershell()
    cmd = [shell_exe, '-NoProfile', '-NonInteractive']
    if is_winps:
        cmd.extend(['-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass'])
    cmd.extend(['-File', str(script)])
    if not watch:
        cmd.append('-PanelOnly')
        if update_phone:
            cmd.append('-UpdatePhone')
    try:
        return subprocess.call(
            cmd,
            cwd=ROOT,
            creationflags=subprocess.CREATE_NO_WINDOW,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    except OSError:
        return 1

if __name__ == '__main__':
    code = main()
    if code and '--watch' not in sys.argv:
        ctypes.windll.user32.MessageBoxW(
            None,
            '无法打开控制台。请检查 PowerShell 和 Python 环境，或运行 AgentHub.cmd 查看报错。',
            'AgentHub',
            16,
        )
    sys.exit(code)
