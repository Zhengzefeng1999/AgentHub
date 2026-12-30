"""Windowless entry for the Windows shortcuts, tray icon, and per-user login."""
import ctypes
import os
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parent

def data_dir():
    env = os.environ.get('AGENTHUB_HOME', '').strip()
    if env:
        return Path(env)
    if Path('D:/').exists():
        return Path('D:/AgentHubData')
    return Path(os.environ.get('LOCALAPPDATA', str(Path.home()))) / 'AgentHubData'

def find_powershell():
    pwsh = Path(os.environ.get('ProgramFiles', r'C:\Program Files')) / 'PowerShell/7/pwsh.exe'
    if pwsh.is_file():
        return str(pwsh), False
    found_pwsh = shutil.which('pwsh.exe')
    if found_pwsh:
        return found_pwsh, False
    return shutil.which('powershell.exe') or 'powershell.exe', True

def pythonw_exe():
    pyw = Path(sys.executable).with_name('pythonw.exe')
    return str(pyw) if pyw.is_file() else sys.executable

def ensure_tray():
    tray_script = ROOT / 'tray.py'
    if not tray_script.is_file():
        return
    env = os.environ.copy()
    env.setdefault('AGENTHUB_HOME', str(data_dir()))
    try:
        subprocess.Popen(
            [pythonw_exe(), str(tray_script)],
            cwd=ROOT,
            env=env,
            creationflags=subprocess.CREATE_NO_WINDOW | subprocess.CREATE_NEW_PROCESS_GROUP,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    except OSError:
        pass

def focus_existing_panel():
    marker = data_dir() / 'panel.hwnd'
    if not marker.is_file():
        return False
    try:
        hwnd = int(marker.read_text(encoding='utf8').strip())
        user32 = ctypes.windll.user32
        if hwnd and user32.IsWindow(hwnd):
            user32.ShowWindow(hwnd, 9)  # SW_RESTORE
            user32.SetForegroundWindow(hwnd)
            return True
    except Exception:
        pass
    return False

def main():
    watch = '--watch' in sys.argv
    update_phone = '--update-phone' in sys.argv
    ensure_tray()
    if not watch and not update_phone and focus_existing_panel():
        return 0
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
