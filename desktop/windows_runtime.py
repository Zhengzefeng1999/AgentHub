"""Shared Windows login registration, argument codec and panel ownership."""
import ctypes
from ctypes import wintypes
import hashlib
import os
from pathlib import Path
import subprocess
import sys
import winreg

ROOT = Path(__file__).resolve().parent
RUN = r'Software\Microsoft\Windows\CurrentVersion\Run'
APPROVED = r'Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'
kernel = ctypes.WinDLL('kernel32', use_last_error=True)
kernel.CreateMutexW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.LPCWSTR]
kernel.CreateMutexW.restype = wintypes.HANDLE
kernel.CloseHandle.argtypes = [wintypes.HANDLE]
kernel.LocalFree.argtypes = [ctypes.c_void_p]
kernel.LocalFree.restype = ctypes.c_void_p
argv_w = ctypes.windll.shell32.CommandLineToArgvW
argv_w.argtypes = [wintypes.LPCWSTR, ctypes.POINTER(ctypes.c_int)]
argv_w.restype = ctypes.POINTER(wintypes.LPWSTR)


def split_args(line):
    # The first argument has special rules on Windows. Insert a dummy program.
    n = ctypes.c_int()
    ptr = argv_w('program ' + line, ctypes.byref(n))
    if not ptr:
        raise ctypes.WinError()
    try:
        return list(ptr[1:n.value])
    finally:
        kernel.LocalFree(ptr)


def login_command():
    pyw = Path(sys.executable).with_name('pythonw.exe')
    return [str(pyw if pyw.is_file() else sys.executable), str(ROOT / 'window.py'), '--watch']


def read_value(key):
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key) as k:
            return winreg.QueryValueEx(k, 'AgentHub')[0]
    except FileNotFoundError:
        return None


def login_state(migrate=False):
    try:
        raw = read_value(RUN)
        if raw is None:
            return 'off'
        approved = read_value(APPROVED)
        if isinstance(approved, bytes) and approved[:1] in (b'\x03', b'\x07'):
            return 'disabled'
        args = split_args(raw) if isinstance(raw, str) else []
        # Only replace our own legacy Run command, never a different installation.
        if (migrate and len(args) >= 3 and Path(args[0]).name.lower() in ('powershell.exe','pwsh.exe')
                and args[-2].lower() == '-file' and Path(args[-1]) == ROOT / 'autostart.ps1'
                and (ROOT / 'window.py').is_file()):
            set_login(True)
            return login_state()
        expected = login_command()
        if (len(args) != 3 or args[-1] != '--watch' or
                any(Path(a) != Path(b) or not Path(b).is_file() for a,b in zip(args[:2], expected[:2]))):
            return 'invalid'
        return 'on'
    except OSError:
        return 'error'


def set_login(enabled):
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, RUN) as k:
        if enabled:
            winreg.SetValueEx(k, 'AgentHub', 0, winreg.REG_SZ, subprocess.list2cmdline(login_command()))
        else:
            try:
                winreg.DeleteValue(k, 'AgentHub')
            except FileNotFoundError:
                pass
    if not enabled:
        try:
            subprocess.run(['schtasks','/Change','/TN','AgentHubDaemon','/DISABLE'],
                           capture_output=True,timeout=5,creationflags=subprocess.CREATE_NO_WINDOW)
        except (OSError, subprocess.TimeoutExpired):
            pass


def claim_panel(home):
    # A kernel handle spans the whole Tk lifetime, including startup before HWND creation.
    suffix = hashlib.sha256(str(home.resolve()).casefold().encode()).hexdigest()[:24]
    handle = kernel.CreateMutexW(None, False, 'Local\\AgentHub-Panel-' + suffix)
    if not handle:
        raise ctypes.WinError(ctypes.get_last_error())
    if ctypes.get_last_error() == 183:  # ERROR_ALREADY_EXISTS
        kernel.CloseHandle(handle)
        return None
    return handle


def focus_panel(home):
    try:
        hwnd, owner = map(int, (home / 'panel.hwnd').read_text(encoding='utf8').split())
        user = ctypes.windll.user32
        pid = wintypes.DWORD()
        if not hwnd or not user.GetWindowThreadProcessId(hwnd, ctypes.byref(pid)) or pid.value != owner:
            return False
        if user.IsIconic(hwnd):
            user.ShowWindow(hwnd, 9)
        user.SetForegroundWindow(hwnd)
        return True
    except (OSError, ValueError):
        return False
