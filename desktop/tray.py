"""Native Windows system tray host for AgentHub (stdlib ctypes + Pillow, zero extra deps)."""
import ctypes
from ctypes import wintypes
import json
import os
from pathlib import Path
import subprocess as sp
import sys
import time
import winreg

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent
RUN_KEY = r'Software\Microsoft\Windows\CurrentVersion\Run'

def data_dir():
 env = os.environ.get('AGENTHUB_HOME', '').strip()
 if env:
  return Path(env)
 if Path('D:/').exists():
  return Path('D:/AgentHubData')
 return Path(os.environ.get('LOCALAPPDATA', str(Path.home()))) / 'AgentHubData'

DATA = data_dir()

# Win32 constants
WM_NULL = 0x0000
WM_DESTROY = 0x0002
WM_CLOSE = 0x0010
WM_QUERYENDSESSION = 0x0011
WM_ENDSESSION = 0x0016
WM_COMMAND = 0x0111
WM_TIMER = 0x0113
WM_LBUTTONUP = 0x0202
WM_LBUTTONDBLCLK = 0x0203
WM_RBUTTONUP = 0x0205
WM_CONTEXTMENU = 0x007B
WM_APP = 0x8000
WM_TRAYICON = WM_APP + 42

NIM_ADD = 0x00000000
NIM_MODIFY = 0x00000001
NIM_DELETE = 0x00000002
NIM_SETVERSION = 0x00000004
NOTIFYICON_VERSION_4 = 4

NIF_MESSAGE = 0x00000001
NIF_ICON = 0x00000002
NIF_TIP = 0x00000004
NIF_GUID = 0x00000020

IMAGE_ICON = 1
LR_LOADFROMFILE = 0x00000010
LR_DEFAULTSIZE = 0x00000040

MF_STRING = 0x00000000
MF_GRAYED = 0x00000001
MF_CHECKED = 0x00000008
MF_SEPARATOR = 0x00000800
TPM_RIGHTBUTTON = 0x0002
TPM_NONOTIFY = 0x0080
TPM_RETURNCMD = 0x0100
TPM_BOTTOMALIGN = 0x0020
TPM_LEFTALIGN = 0x0000

SW_RESTORE = 9
SW_SHOW = 5
ERROR_ALREADY_EXISTS = 183

ID_OPEN = 1001
ID_TOGGLE_SVC = 1002
ID_OPEN_LOG = 1003
ID_TOGGLE_AUTO = 1004
ID_EXIT_TRAY = 1005
ID_STOP_AND_EXIT = 1006

TIMER_POLL_ID = 1

# Deterministic GUID for AgentHub tray icon so Windows 11 remembers taskbar pin state
class GUID(ctypes.Structure):
 _fields_ = [
  ('Data1', wintypes.DWORD),
  ('Data2', wintypes.WORD),
  ('Data3', wintypes.WORD),
  ('Data4', ctypes.c_ubyte * 8),
 ]

TRAY_GUID = GUID(
 0x7A4E2C19,
 0x5B8D,
 0x4E91,
 (ctypes.c_ubyte * 8)(0x9F, 0x2A, 0x3C, 0x61, 0xD8, 0x04, 0x7B, 0xE2),
)

class NOTIFYICONDATAW(ctypes.Structure):
 _fields_ = [
  ('cbSize', wintypes.DWORD),
  ('hWnd', wintypes.HWND),
  ('uID', wintypes.UINT),
  ('uFlags', wintypes.UINT),
  ('uCallbackMessage', wintypes.UINT),
  ('hIcon', wintypes.HICON),
  ('szTip', ctypes.c_wchar * 128),
  ('dwState', wintypes.DWORD),
  ('dwStateMask', wintypes.DWORD),
  ('szInfo', ctypes.c_wchar * 256),
  ('uVersion', wintypes.UINT),
  ('szInfoTitle', ctypes.c_wchar * 64),
  ('dwInfoFlags', wintypes.DWORD),
  ('guidItem', GUID),
  ('hBalloonIcon', wintypes.HICON),
 ]

WNDPROC = ctypes.WINFUNCTYPE(ctypes.c_ssize_t, wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)

class WNDCLASSEXW(ctypes.Structure):
 _fields_ = [
  ('cbSize', wintypes.UINT),
  ('style', wintypes.UINT),
  ('lpfnWndProc', WNDPROC),
  ('cbClsExtra', ctypes.c_int),
  ('cbWndExtra', ctypes.c_int),
  ('hInstance', wintypes.HINSTANCE),
  ('hIcon', wintypes.HICON),
  ('hCursor', wintypes.HANDLE),
  ('hbrBackground', wintypes.HBRUSH),
  ('lpszMenuName', wintypes.LPCWSTR),
  ('lpszClassName', wintypes.LPCWSTR),
  ('hIconSm', wintypes.HICON),
 ]

user32 = ctypes.WinDLL('user32', use_last_error=True)
shell32 = ctypes.WinDLL('shell32', use_last_error=True)
kernel32 = ctypes.WinDLL('kernel32', use_last_error=True)

user32.DefWindowProcW.argtypes = (wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)
user32.DefWindowProcW.restype = ctypes.c_ssize_t
user32.RegisterClassExW.argtypes = (ctypes.POINTER(WNDCLASSEXW),)
user32.RegisterClassExW.restype = wintypes.ATOM
user32.CreateWindowExW.argtypes = (
 wintypes.DWORD, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD,
 ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
 wintypes.HWND, wintypes.HMENU, wintypes.HINSTANCE, wintypes.LPVOID,
)
user32.CreateWindowExW.restype = wintypes.HWND
user32.RegisterWindowMessageW.argtypes = (wintypes.LPCWSTR,)
user32.RegisterWindowMessageW.restype = wintypes.UINT
user32.LoadImageW.argtypes = (wintypes.HINSTANCE, wintypes.LPCWSTR, wintypes.UINT, ctypes.c_int, ctypes.c_int, wintypes.UINT)
user32.LoadImageW.restype = wintypes.HANDLE
user32.DestroyIcon.argtypes = (wintypes.HICON,)
user32.DestroyIcon.restype = wintypes.BOOL
user32.CreatePopupMenu.restype = wintypes.HMENU
user32.AppendMenuW.argtypes = (wintypes.HMENU, wintypes.UINT, ctypes.c_size_t, wintypes.LPCWSTR)
user32.SetMenuDefaultItem.argtypes = (wintypes.HMENU, wintypes.UINT, wintypes.UINT)
user32.TrackPopupMenu.argtypes = (wintypes.HMENU, wintypes.UINT, ctypes.c_int, ctypes.c_int, ctypes.c_int, wintypes.HWND, wintypes.LPVOID)
user32.TrackPopupMenu.restype = wintypes.UINT
user32.DestroyMenu.argtypes = (wintypes.HMENU,)
user32.SetForegroundWindow.argtypes = (wintypes.HWND,)
user32.PostMessageW.argtypes = (wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)
user32.IsWindow.argtypes = (wintypes.HWND,)
user32.IsWindow.restype = wintypes.BOOL
user32.ShowWindow.argtypes = (wintypes.HWND, ctypes.c_int)
user32.GetCursorPos.argtypes = (ctypes.POINTER(wintypes.POINT),)
user32.SetTimer.argtypes = (wintypes.HWND, ctypes.c_size_t, wintypes.UINT, wintypes.LPVOID)
user32.KillTimer.argtypes = (wintypes.HWND, ctypes.c_size_t)
user32.GetMessageW.argtypes = (ctypes.POINTER(wintypes.MSG), wintypes.HWND, wintypes.UINT, wintypes.UINT)
user32.TranslateMessage.argtypes = (ctypes.POINTER(wintypes.MSG),)
user32.DispatchMessageW.argtypes = (ctypes.POINTER(wintypes.MSG),)
shell32.Shell_NotifyIconW.argtypes = (wintypes.DWORD, ctypes.POINTER(NOTIFYICONDATAW))
shell32.Shell_NotifyIconW.restype = wintypes.BOOL
kernel32.CreateMutexW.argtypes = (wintypes.LPVOID, wintypes.BOOL, wintypes.LPCWSTR)
kernel32.CreateMutexW.restype = wintypes.HANDLE
kernel32.GetModuleHandleW.argtypes = (wintypes.LPCWSTR,)
kernel32.GetModuleHandleW.restype = wintypes.HMODULE
kernel32.CloseHandle.argtypes = (wintypes.HANDLE,)

def read_json(name):
 try:
  return json.loads((DATA / name).read_text(encoding='utf-8-sig'))
 except Exception:
  return {}

def write_json(name, obj):
 DATA.mkdir(parents=True, exist_ok=True)
 f = DATA / name
 tmp = f.with_suffix(f'.{os.getpid()}.{int(time.time() * 1000)}.tmp')
 tmp.write_text(json.dumps(obj), encoding='utf8')
 os.replace(tmp, f)

def service_live():
 s = read_json('status.json')
 return s if (time.time() * 1000 - s.get('at', 0) < 13000 and s.get('state') == 'running') else {}

def pythonw_exe():
 pyw = Path(sys.executable).with_name('pythonw.exe')
 return str(pyw) if pyw.is_file() else sys.executable

def login_command():
 return [pythonw_exe(), str(ROOT / 'window.py'), '--watch']

def is_autostart_enabled():
 try:
  with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as k:
   winreg.QueryValueEx(k, 'AgentHub')
   return True
 except OSError:
  return False

def set_autostart(enabled):
 with winreg.CreateKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as k:
  if enabled:
   winreg.SetValueEx(k, 'AgentHub', 0, winreg.REG_SZ, sp.list2cmdline(login_command()))
  else:
   try: winreg.DeleteValue(k, 'AgentHub')
   except FileNotFoundError: pass
   try: sp.run(['schtasks', '/Change', '/TN', 'AgentHubDaemon', '/DISABLE'], capture_output=True, timeout=5, creationflags=sp.CREATE_NO_WINDOW)
   except Exception: pass

def render_tray_ico(dest: Path, active: bool):
 size = 256
 img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
 draw = ImageDraw.Draw(img)
 bg = '#2563EB' if active else '#64748B'
 draw.rounded_rectangle((6, 6, size - 7, size - 7), radius=58, fill=bg)
 k = size / 108.0
 for shape, color in [
  ([(18, 64), (43, 21), (60, 21), (35, 64), (41, 75), (23, 75)], '#FFFFFF'),
  ([(60, 33), (89, 83), (72, 83), (52, 48)], '#FFFFFF'),
  ([(52, 60), (61, 76), (52, 92), (43, 76)], '#6EE7B7' if active else '#CBD5E1'),
 ]:
  draw.polygon([(x * k, y * k) for x, y in shape], fill=color)
 # Crisp status dot in bottom-right corner
 dot_r = 42
 cx, cy = size - 48, size - 48
 draw.ellipse((cx - dot_r - 10, cy - dot_r - 10, cx + dot_r + 10, cy + dot_r + 10), fill='#FFFFFF')
 draw.ellipse((cx - dot_r, cy - dot_r, cx + dot_r, cy + dot_r), fill='#10B981' if active else '#94A3B8')
 dest.parent.mkdir(parents=True, exist_ok=True)
 tmp = dest.with_suffix('.tmp.ico')
 img.save(tmp, format='ICO', sizes=[(16, 16), (20, 20), (24, 24), (32, 32), (40, 40), (48, 48), (64, 64), (128, 128)])
 os.replace(tmp, dest)

def ensure_tray_icons():
 ok_ico = DATA / 'AgentHub-tray-ok.ico'
 off_ico = DATA / 'AgentHub-tray-off.ico'
 if not ok_ico.is_file():
  render_tray_ico(ok_ico, True)
 if not off_ico.is_file():
  render_tray_ico(off_ico, False)
 return ok_ico, off_ico

def load_icon_handle(path: Path):
 return user32.LoadImageW(None, str(path), IMAGE_ICON, 0, 0, LR_LOADFROMFILE | LR_DEFAULTSIZE)

def focus_existing_panel():
 marker = DATA / 'panel.hwnd'
 if not marker.is_file():
  return False
 try:
  hwnd = int(marker.read_text(encoding='utf8').strip())
  if hwnd and user32.IsWindow(hwnd):
   user32.ShowWindow(hwnd, SW_RESTORE)
   user32.SetForegroundWindow(hwnd)
   return True
 except Exception:
  pass
 return False

def open_console():
 if focus_existing_panel():
  return
 sp.Popen(
  [pythonw_exe(), str(ROOT / 'window.py')],
  cwd=ROOT,
  stdin=sp.DEVNULL,
  stdout=sp.DEVNULL,
  stderr=sp.DEVNULL,
  creationflags=sp.CREATE_NO_WINDOW | sp.CREATE_NEW_PROCESS_GROUP,
 )

def start_service():
 write_json('settings.json', {**read_json('settings.json'), 'running': True})
 sp.Popen(
  [pythonw_exe(), str(ROOT / 'window.py'), '--watch'],
  cwd=ROOT,
  stdin=sp.DEVNULL,
  stdout=sp.DEVNULL,
  stderr=sp.DEVNULL,
  creationflags=sp.CREATE_NO_WINDOW | sp.CREATE_NEW_PROCESS_GROUP,
 )

def stop_service():
 write_json('settings.json', {**read_json('settings.json'), 'running': False})
 for name in ('download.json', 'invite.json'):
  try: (DATA / name).unlink(missing_ok=True)
  except Exception: pass

def open_log():
 target = DATA / 'service.log'
 try: os.startfile(target if target.exists() else DATA)
 except Exception: pass

def promote_win11_tray_pin():
 """Best-effort hint for Windows 11 NotifyIconSettings IsPromoted=1 without killing explorer."""
 try:
  base = r'Control Panel\NotifyIconSettings'
  with winreg.OpenKey(winreg.HKEY_CURRENT_USER, base) as root:
   i = 0
   pyw_low = pythonw_exe().lower()
   while True:
    try: sub = winreg.EnumKey(root, i); i += 1
    except OSError: break
    try:
     with winreg.OpenKey(root, sub, 0, winreg.KEY_READ | winreg.KEY_WRITE) as sk:
      exe_path, _ = winreg.QueryValueEx(sk, 'ExecutablePath')
      tip = ''
      try: tip, _ = winreg.QueryValueEx(sk, 'InitialTooltip')
      except OSError: pass
      if str(exe_path).lower() == pyw_low and ('agenthub' in str(tip).lower() or not tip):
       winreg.SetValueEx(sk, 'IsPromoted', 0, winreg.REG_DWORD, 1)
    except OSError:
     pass
 except OSError:
  pass

class TrayHost:
 def __init__(self):
  self.ok_ico_path, self.off_ico_path = ensure_tray_icons()
  self.hicon_ok = load_icon_handle(self.ok_ico_path)
  self.hicon_off = load_icon_handle(self.off_ico_path)
  self.wm_taskbar_created = user32.RegisterWindowMessageW('TaskbarCreated')
  self.hwnd = None
  self.last_state = None
  self.icon_added = False
  self.use_guid = True
  self._wndproc_ref = WNDPROC(self._wndproc)

 def _tooltip(self, running: bool) -> str:
  alias = str(read_json('alias.json').get('name', '电脑') or '电脑').strip()[:18]
  st = '运行中' if running else '已停止'
  return f'AgentHub · {st}（{alias}）'[:62]

 def _nid(self, running: bool, use_guid=None) -> NOTIFYICONDATAW:
  ug = self.use_guid if use_guid is None else use_guid
  nid = NOTIFYICONDATAW()
  nid.cbSize = ctypes.sizeof(NOTIFYICONDATAW)
  nid.hWnd = self.hwnd
  nid.uID = 1
  nid.uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP | (NIF_GUID if ug else 0)
  nid.uCallbackMessage = WM_TRAYICON
  nid.hIcon = self.hicon_ok if running else self.hicon_off
  nid.szTip = self._tooltip(running)
  if ug:
   nid.guidItem = TRAY_GUID
  return nid

 def add_icon(self):
  running = bool(service_live())
  nid = self._nid(running, use_guid=True)
  ok = bool(shell32.Shell_NotifyIconW(NIM_ADD, ctypes.byref(nid)))
  if ok:
   self.use_guid = True
  else:
   nid = self._nid(running, use_guid=False)
   ok = bool(shell32.Shell_NotifyIconW(NIM_ADD, ctypes.byref(nid)))
   if ok:
    self.use_guid = False
  if ok:
   self.icon_added = True
   self.last_state = (running, nid.szTip)
   promote_win11_tray_pin()
  return ok

 def refresh_icon(self):
  running = bool(service_live())
  tip = self._tooltip(running)
  if not self.icon_added:
   self.add_icon()
   return
  if (running, tip) == self.last_state:
   return
  nid = self._nid(running)
  if shell32.Shell_NotifyIconW(NIM_MODIFY, ctypes.byref(nid)):
   self.last_state = (running, tip)
  else:
   self.icon_added = False
   self.add_icon()

 def remove_icon(self):
  if self.hwnd and self.icon_added:
   nid = NOTIFYICONDATAW()
   nid.cbSize = ctypes.sizeof(NOTIFYICONDATAW)
   nid.hWnd = self.hwnd
   nid.uID = 1
   if self.use_guid:
    nid.uFlags = NIF_GUID
    nid.guidItem = TRAY_GUID
   shell32.Shell_NotifyIconW(NIM_DELETE, ctypes.byref(nid))
   self.icon_added = False

 def show_menu(self):
  running = bool(service_live())
  alias = str(read_json('alias.json').get('name', '电脑') or '电脑').strip()[:18]
  auto = is_autostart_enabled()
  menu = user32.CreatePopupMenu()
  if not menu:
   return
  try:
   user32.AppendMenuW(menu, MF_STRING, ID_OPEN, '打开 AgentHub 控制台')
   user32.SetMenuDefaultItem(menu, ID_OPEN, 0)
   user32.AppendMenuW(menu, MF_SEPARATOR, 0, None)
   user32.AppendMenuW(menu, MF_STRING | MF_GRAYED, 0, f'状态：{"运行中" if running else "已停止"} · {alias}')
   user32.AppendMenuW(menu, MF_STRING, ID_TOGGLE_SVC, '停止后台服务' if running else '启动后台服务')
   user32.AppendMenuW(menu, MF_STRING, ID_OPEN_LOG, '查看运行日志')
   user32.AppendMenuW(menu, MF_SEPARATOR, 0, None)
   user32.AppendMenuW(menu, MF_STRING | (MF_CHECKED if auto else 0), ID_TOGGLE_AUTO, '登录 Windows 后自动启动')
   user32.AppendMenuW(menu, MF_SEPARATOR, 0, None)
   user32.AppendMenuW(menu, MF_STRING, ID_EXIT_TRAY, '退出托盘图标（保持服务运行）')
   user32.AppendMenuW(menu, MF_STRING, ID_STOP_AND_EXIT, '停止服务并退出')

   pt = wintypes.POINT()
   user32.GetCursorPos(ctypes.byref(pt))
   user32.SetForegroundWindow(self.hwnd)
   cmd = user32.TrackPopupMenu(
    menu,
    TPM_LEFTALIGN | TPM_BOTTOMALIGN | TPM_RIGHTBUTTON | TPM_RETURNCMD | TPM_NONOTIFY,
    pt.x,
    pt.y,
    0,
    self.hwnd,
    None,
   )
   user32.PostMessageW(self.hwnd, WM_NULL, 0, 0)
   if cmd == ID_OPEN:
    open_console()
   elif cmd == ID_TOGGLE_SVC:
    if running: stop_service()
    else: start_service()
    self.refresh_icon()
   elif cmd == ID_OPEN_LOG:
    open_log()
   elif cmd == ID_TOGGLE_AUTO:
    set_autostart(not auto)
   elif cmd == ID_EXIT_TRAY:
    user32.PostMessageW(self.hwnd, WM_CLOSE, 0, 0)
   elif cmd == ID_STOP_AND_EXIT:
    stop_service()
    user32.PostMessageW(self.hwnd, WM_CLOSE, 0, 0)
  finally:
   user32.DestroyMenu(menu)

 def _wndproc(self, hwnd, msg, wparam, lparam):
  if msg == self.wm_taskbar_created and self.wm_taskbar_created:
   self.icon_added = False
   self.add_icon()
   return 0
  if msg == WM_TRAYICON:
   ev = lparam & 0xFFFF
   if ev in (WM_LBUTTONUP, WM_LBUTTONDBLCLK):
    open_console()
    return 0
   if ev in (WM_RBUTTONUP, WM_CONTEXTMENU):
    self.show_menu()
    return 0
  if msg == WM_TIMER and wparam == TIMER_POLL_ID:
   self.refresh_icon()
   return 0
  if msg == WM_CLOSE:
   self.remove_icon()
   user32.DestroyWindow(hwnd)
   return 0
  if msg in (WM_QUERYENDSESSION, WM_ENDSESSION):
   self.remove_icon()
   return 1
  if msg == WM_DESTROY:
   user32.KillTimer(hwnd, TIMER_POLL_ID)
   self.remove_icon()
   user32.PostQuitMessage(0)
   return 0
  return user32.DefWindowProcW(hwnd, msg, wparam, lparam)

 def run(self):
  hinst = kernel32.GetModuleHandleW(None)
  cls_name = 'AgentHubTrayWindowClass'
  wc = WNDCLASSEXW()
  wc.cbSize = ctypes.sizeof(WNDCLASSEXW)
  wc.lpfnWndProc = self._wndproc_ref
  wc.hInstance = hinst
  wc.lpszClassName = cls_name
  user32.RegisterClassExW(ctypes.byref(wc))

  # Top-level hidden window (NOT HWND_MESSAGE) so TaskbarCreated broadcast is received!
  self.hwnd = user32.CreateWindowExW(0, cls_name, 'AgentHubTray', 0, 0, 0, 0, 0, None, None, hinst, None)
  if not self.hwnd:
   return 1

  self.add_icon()
  user32.SetTimer(self.hwnd, TIMER_POLL_ID, 2500, None)

  msg = wintypes.MSG()
  while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
   user32.TranslateMessage(ctypes.byref(msg))
   user32.DispatchMessageW(ctypes.byref(msg))

  if self.hicon_ok: user32.DestroyIcon(self.hicon_ok)
  if self.hicon_off: user32.DestroyIcon(self.hicon_off)
  return 0

def main():
 if '--icons-only' in sys.argv:
  ensure_tray_icons()
  return 0
 mutex = kernel32.CreateMutexW(None, False, 'Local\\AgentHub-Tray')
 if not mutex:
  return 1
 if ctypes.get_last_error() == ERROR_ALREADY_EXISTS:
  kernel32.CloseHandle(mutex)
  return 0
 try:
  return TrayHost().run()
 finally:
  kernel32.CloseHandle(mutex)

if __name__ == '__main__':
 sys.exit(main())
