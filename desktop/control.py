"""Local console. Supports EasyTier P2P (no Cloudflare/domain/VPN), Cloudflare Tunnel, and Tailscale modes."""
from pathlib import Path
import base64, datetime as dt, os, re, shutil, subprocess as sp, sys, json, secrets, hashlib, time
import tkinter as tk
from tkinter import filedialog, messagebox, ttk
import qrcode
from PIL import Image, ImageDraw, ImageTk
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID
import ipaddress, ctypes
import windows_runtime as runtime

ROOT = Path(__file__).resolve().parent
DATA = Path(os.environ['AGENTHUB_HOME'])

def write(name, obj):
 f = DATA / name
 tmp = f.with_suffix('.' + secrets.token_hex(8))
 tmp.write_text(json.dumps(obj), encoding='utf8')
 os.replace(tmp, f)

def read(name):
 try: return json.loads((DATA / name).read_text(encoding='utf-8-sig'))
 except FileNotFoundError: return {}

def remove(name): (DATA / name).unlink(missing_ok=True)

def apk_version():
 try: return json.loads((ROOT.parent / 'dist/version.json').read_text(encoding='utf-8-sig')).get('version', '0.15.1')
 except Exception: return '0.15.1'

DEFAULT_ET_NODES = ['tcp://etpub01.665000.xyz:11010', 'tcp://etpub02.665000.xyz:11010']
DEFAULT_ET_PORT = 43729

def easytier_cfg():
 c = read('easytier.json')
 if isinstance(c, dict) and re.match(r'^et_[0-9a-f]{12,24}$', str(c.get('id', ''))) and len(str(c.get('networkName', ''))) >= 8 and len(str(c.get('networkSecret', ''))) >= 16:
  nodes = [str(x).strip() for x in (c.get('nodes') or []) if re.match(r'^(tcp|udp|wg|ws|wss)://[A-Za-z0-9.\[\]:-]{1,180}:[0-9]{1,5}$', str(x).strip())]
  return {'id': c['id'], 'networkName': c['networkName'], 'networkSecret': c['networkSecret'], 'nodes': nodes or list(DEFAULT_ET_NODES), 'enabled': c.get('enabled', True) is not False}
 created = {'id': 'et_' + secrets.token_hex(8), 'networkName': 'ah-' + secrets.token_hex(12), 'networkSecret': base64.urlsafe_b64encode(secrets.token_bytes(24)).decode('ascii').rstrip('='), 'nodes': list(DEFAULT_ET_NODES), 'enabled': True}
 write('easytier.json', created)
 return created

def easytier_cert_fp():
 crt = DATA / 'et.crt'
 keyfile = DATA / 'et.key'
 if crt.exists() and keyfile.exists():
  c = x509.load_pem_x509_certificate(crt.read_bytes())
  return c.fingerprint(hashes.SHA256()).hex()
 key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
 now = dt.datetime.now(dt.timezone.utc)
 name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, 'AgentHub-EasyTier')])
 c = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key()).serial_number(x509.random_serial_number()).not_valid_before(now - dt.timedelta(minutes=15)).not_valid_after(now + dt.timedelta(days=1825)).add_extension(x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address('127.0.0.1'))]), critical=False).sign(key, hashes.SHA256()))
 suf = secrets.token_hex(6)
 tk_f = DATA / f'et.key.{suf}.tmp'
 tc_f = DATA / f'et.crt.{suf}.tmp'
 tk_f.write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
 tc_f.write_bytes(c.public_bytes(serialization.Encoding.PEM))
 os.replace(tk_f, keyfile)
 os.replace(tc_f, crt)
 return c.fingerprint(hashes.SHA256()).hex()

def encode_ah3(cfg, fp, secret):
 payload = {'v': 3, 'id': cfg['id'], 'net': cfg['networkName'], 'key': cfg['networkSecret'], 'port': DEFAULT_ET_PORT, 'fp': fp.lower(), 'nodes': cfg['nodes'], 'sec': secret.lower()}
 raw = json.dumps(payload, separators=(',', ':')).encode('utf8')
 return 'AH3-' + base64.urlsafe_b64encode(raw).decode('ascii').rstrip('=')

def active_host():
 return (read('paired.json').get('tunnelHost') or read('tunnel.json').get('host', '')).strip()

def detect_tunnel_host():
 saved = active_host()
 if saved: return saved
 for p in [Path.home() / '.cloudflared/config.yml', Path(r'C:\ProgramData\cloudflared\config.yml')]:
  try:
   lines = p.read_text(encoding='utf8').splitlines()
   last_host = ''
   for ln in lines:
    m1 = re.search(r'hostname:\s*([A-Za-z0-9.-]+)', ln)
    if m1: last_host = m1.group(1).strip()
    if re.search(r'service:\s*http://(?:127\.0\.0\.1|localhost):43728\b', ln) and last_host:
     return last_host
  except Exception: pass
 return ''

def cert(ip):
 crt = DATA / 'host.crt'
 keyfile = DATA / 'host.key'
 if crt.exists():
  c = x509.load_pem_x509_certificate(crt.read_bytes())
  if ipaddress.ip_address(ip) in c.extensions.get_extension_for_class(x509.SubjectAlternativeName).value.get_values_for_type(x509.IPAddress):
   return c.fingerprint(hashes.SHA256()).hex()
  raise RuntimeError('Tailscale 地址已更改。请停止服务，重新配置证书并重新配对。')
 key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
 now = dt.datetime.now(dt.timezone.utc)
 name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, 'AgentHub')])
 c = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key()).serial_number(x509.random_serial_number()).not_valid_before(now - dt.timedelta(minutes=15)).not_valid_after(now + dt.timedelta(days=1825)).add_extension(x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address(ip))]), critical=False).sign(key, hashes.SHA256()))
 keyfile.write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
 crt.write_bytes(c.public_bytes(serialization.Encoding.PEM))
 return c.fingerprint(hashes.SHA256()).hex()

def network():
 try:
  n = json.loads(sp.check_output(['tailscale', 'status', '--json'], creationflags=sp.CREATE_NO_WINDOW, timeout=6))
  if n.get('BackendState') != 'Running': return '', []
  def ip(row): return next(a for a in row['TailscaleIPs'] if ':' not in a)
  return ip(n['Self']), [ip(p) for p in n['Peer'].values() if p.get('OS', '').lower() == 'android' and p.get('Online')]
 except Exception:
  return '', []

def live():
 s = read('status.json')
 return s if time.time() * 1000 - s.get('at', 0) < 13000 and s.get('state') == 'running' else {}

def supervise():
 sp.Popen(runtime.login_command(), cwd=ROOT, stdin=sp.DEVNULL, stdout=sp.DEVNULL, stderr=sp.DEVNULL, creationflags=sp.CREATE_NO_WINDOW | sp.CREATE_NEW_PROCESS_GROUP)

def start():
 ip, _ = network()
 if ip:
  try: cert(ip)
  except Exception: pass
 host = detect_tunnel_host()
 if host: write('tunnel.json', {'host': host})
 write('settings.json', {**read('settings.json'), 'running': True})
 if runtime.login_state(migrate=True) == 'on':
  supervise()
  return
 if not live():
  err_log = open(DATA / 'service-stderr.log', 'a', encoding='utf8')
  try:
   sp.Popen(['node', str(ROOT / 'service.mjs')], cwd=ROOT, stdin=sp.DEVNULL, stdout=sp.DEVNULL, stderr=err_log, creationflags=sp.CREATE_NO_WINDOW | sp.CREATE_NEW_PROCESS_GROUP)
  finally:
   err_log.close()

def render_brand_icon(size=216):
 ss = 2
 s = size * ss
 img = Image.new('RGBA', (s, s), (0, 0, 0, 0))
 draw = ImageDraw.Draw(img)
 draw.rounded_rectangle((0, 0, s - 1, s - 1), radius=int(s * 0.24), fill='#2563EB')
 k = s / 108.0
 for shape, color in [
  ([(18, 64), (43, 21), (60, 21), (35, 64), (41, 75), (23, 75)], '#FFFFFF'),
  ([(60, 33), (89, 83), (72, 83), (52, 48)], '#FFFFFF'),
  ([(52, 60), (61, 76), (52, 92), (43, 76)], '#6EE7B7'),
 ]:
  draw.polygon([(x * k, y * k) for x, y in shape], fill=color)
 return img.resize((size, size), Image.Resampling.LANCZOS)

def save_icon():
 img = render_brand_icon(216)
 img.save(DATA / 'AgentHub.ico', sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128)])

def check_tunnel(host):
 import http.client
 if not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9.-]{0,120}\.[a-zA-Z0-9-]+', host): return '未配置'
 client = http.client.HTTPSConnection(host, timeout=6)
 try:
  client.request('POST', '/version', body=b'{}', headers={'Content-Type': 'application/json'})
  r = client.getresponse()
  if r.status == 401 and json.loads(r.read(1024)).get('error') == 'unauthorized': return '入口可达'
  return '入口异常 · ' + str(r.status)
 except Exception: return '入口不可达'
 finally: client.close()

def _hex_rgba(hx, alpha=255):
 hx = hx.lstrip('#')
 return (int(hx[0:2], 16), int(hx[2:4], 16), int(hx[4:6], 16), alpha)

def _rounded_box_img(w, h, r, fill, border=None, border_w=1, bg='#F6F7F9', shadow=False):
 w = max(4, int(w)); h = max(4, int(h)); r = max(0, min(int(r), min(w, h) // 2))
 ss = 2
 pad_b = 2 if shadow else 0
 pad_x = 1 if shadow else 0
 iw = (w + pad_x * 2) * ss
 ih = (h + pad_b + pad_x) * ss
 img = Image.new('RGBA', (iw, ih), _hex_rgba(bg, 255))
 d = ImageDraw.Draw(img)
 if shadow:
  d.rounded_rectangle(
   (pad_x * ss, (pad_x + 1) * ss, (w + pad_x) * ss - 1, (h + pad_x + 1) * ss - 1),
   radius=r * ss,
   fill=(15, 23, 42, 14),
  )
 x0, y0 = pad_x * ss, pad_x * ss
 x1, y1 = (w + pad_x) * ss - 1, (h + pad_x) * ss - 1
 d.rounded_rectangle(
  (x0, y0, x1, y1),
  radius=r * ss,
  fill=_hex_rgba(fill, 255),
  outline=_hex_rgba(border, 255) if border else None,
  width=max(1, int(border_w * ss)) if border else 0,
 )
 return img.resize((w + pad_x * 2, h + pad_b + pad_x), Image.Resampling.LANCZOS)

def _toggle_img(w, h, on, disabled=False, bg='#FFFFFF'):
 ss = 2
 iw, ih = w * ss, h * ss
 img = Image.new('RGBA', (iw, ih), _hex_rgba(bg, 255))
 d = ImageDraw.Draw(img)
 track = '#93C5FD' if (on and disabled) else ('#2563EB' if on else ('#E2E8F0' if disabled else '#CBD5E1'))
 d.rounded_rectangle((0, 0, iw - 1, ih - 1), radius=ih // 2, fill=_hex_rgba(track, 255))
 pad = 3 * ss
 knob = ih - pad * 2
 kx = (iw - pad - knob) if on else pad
 d.ellipse((kx, pad + ss, kx + knob - 1, pad + knob + ss - 1), fill=(15, 23, 42, 28))
 d.ellipse((kx, pad, kx + knob - 1, pad + knob - 1), fill=(255, 255, 255, 255))
 return img.resize((w, h), Image.Resampling.LANCZOS)

def _status_dot_img(size, color, halo, bg):
 ss = 2
 s = size * ss
 img = Image.new('RGBA', (s, s), _hex_rgba(bg, 255))
 d = ImageDraw.Draw(img)
 if halo:
  d.ellipse((0, 0, s - 1, s - 1), fill=_hex_rgba(halo, 255))
 inset = int(s * 0.25)
 d.ellipse((inset, inset, s - inset - 1, s - inset - 1), fill=_hex_rgba(color, 255))
 return img.resize((size, size), Image.Resampling.LANCZOS)

def _apply_win11_chrome(window, hex_color='#F6F7F9'):
 try:
  window.update_idletasks()
  hwnd = ctypes.windll.user32.GetParent(window.winfo_id())
  if not hwnd: hwnd = window.winfo_id()
  hx = hex_color.lstrip('#')
  r, g, b = int(hx[0:2], 16), int(hx[2:4], 16), int(hx[4:6], 16)
  colorref = ctypes.c_int((b << 16) | (g << 8) | r)
  ctypes.windll.dwmapi.DwmSetWindowAttribute(hwnd, 35, ctypes.byref(colorref), ctypes.sizeof(colorref))
  dark = ctypes.c_int(0)
  ctypes.windll.dwmapi.DwmSetWindowAttribute(hwnd, 20, ctypes.byref(dark), ctypes.sizeof(dark))
 except Exception:
  pass

if __name__ != '__main__': pass
elif '--icon' in sys.argv: save_icon()
elif '--start' in sys.argv:
 try: start()
 except Exception: sys.exit(1)
else:
 import queue, threading
 try: ctypes.windll.shcore.SetProcessDpiAwareness(1)
 except Exception:
  try: ctypes.windll.user32.SetProcessDPIAware()
  except Exception: pass

 panel_handle = runtime.claim_panel(DATA)
 if not panel_handle:
  if '--update-phone' in sys.argv: write('panel-update.json', {'at': time.time()})
  runtime.focus_panel(DATA)
  sys.exit(0)
 win = tk.Tk()
 win.title('AgentHub')
 try: win.iconbitmap(str(DATA / 'AgentHub.ico'))
 except tk.TclError: pass

 # Design Tokens — Cool Porcelain + Precision Graphite + Cobalt Accent + Signal Emerald
 C = {
  'bg': '#F6F7F9',
  'rail': '#ECEFF4',
  'rail_line': '#E1E5ED',
  'card': '#FFFFFF',
  'card_alt': '#F9FAFC',
  'line': '#E3E7EF',
  'line_soft': '#EFF2F7',
  'ink': '#111827',
  'ink2': '#374151',
  'muted': '#64748B',
  'dim': '#94A3B8',
  'accent': '#2563EB',
  'accent_hover': '#1D4ED8',
  'accent_soft': '#EFF4FF',
  'accent_line': '#C7DAFE',
  'ok': '#047857',
  'ok_dot': '#10B981',
  'ok_bg': '#ECFDF5',
  'ok_line': '#A7F3D0',
  'warn': '#B45309',
  'warn_dot': '#F59E0B',
  'warn_bg': '#FFFBEB',
  'warn_line': '#FDE68A',
  'err': '#B91C1C',
  'err_dot': '#EF4444',
  'err_bg': '#FEF2F2',
  'err_line': '#FECACA',
  'btn_bg': '#F3F5F9',
  'btn_hover': '#E7ECF4',
  'btn_line': '#D8DFEB',
  'input_bg': '#F8FAFC',
  'input_line': '#D5DCE8',
 }
 F = 'Microsoft YaHei UI'
 MONO = 'Consolas'

 scale = min(win.winfo_fpixels('1i') / 96, (win.winfo_screenheight() - 90) / 620, (win.winfo_screenwidth() - 40) / 920)
 win.tk.call('tk', 'scaling', scale * 96 / 72)
 def px(n): return max(1, round(n * scale)) if n > 0 else (0 if n == 0 else -max(1, round(-n * scale)))

 win.geometry(f'{px(920)}x{px(616)}')
 win.minsize(px(860), px(580))
 win.configure(bg=C['bg'])
 _apply_win11_chrome(win, C['bg'])

 # Record top-level HWND so clicking the tray icon or shortcut focuses this window instead of opening duplicates
 def _write_panel_hwnd():
  try:
   win.update_idletasks()
   hwnd = ctypes.windll.user32.GetParent(win.winfo_id()) or win.winfo_id()
   (DATA / 'panel.hwnd').write_text(f'{int(hwnd)} {os.getpid()}', encoding='utf8')
  except Exception:
   pass
 def _on_close():
  try: remove('panel.hwnd')
  finally: win.destroy()
 win.protocol('WM_DELETE_WINDOW', _on_close)
 _write_panel_hwnd()

 style = ttk.Style(win)
 try: style.theme_use('clam')
 except Exception: pass
 style.configure('AH.TCombobox', fieldbackground=C['input_bg'], background=C['card'], foreground=C['ink'], bordercolor=C['input_line'], lightcolor=C['input_line'], darkcolor=C['input_line'], arrowcolor=C['muted'], padding=(px(8), px(6)))

 _img_refs = []
 def keep_img(im):
  tk_im = ImageTk.PhotoImage(im)
  _img_refs.append(tk_im)
  return tk_im

 def frame(parent, color=None, **kw):
  return tk.Frame(parent, bg=color or parent['bg'], **kw)

 def text(parent, value, size=10, color=None, bold=False, font_family=None, **kw):
  return tk.Label(parent, text=value, font=(font_family or F, int(round(size)), 'bold' if bold else 'normal'), fg=color or C['ink'], bg=parent['bg'], anchor='w', justify='left', **kw)

 def stack(parent, value, size=10, color=None, bold=False, pad=(0, 0), font_family=None, **kw):
  a = text(parent, value, size, color, bold, font_family=font_family, **kw)
  a.pack(fill='x', pady=tuple(px(i) for i in pad))
  return a

 def handle(fn):
  def go():
   try: fn()
   except Exception as e:
    messagebox.showerror('AgentHub', str(e) if isinstance(e, RuntimeError) else '操作未完成，请检查本机环境或连接状态。', parent=win)
  return go

 # Custom anti-aliased rounded card container (auto-redraws smoothly on resize)
 class RoundedCard(tk.Canvas):
  def __init__(self, parent, radius=13, fill=None, border=None, shadow=True, pad_x=20, pad_y=16, parent_bg=None, fill_height=False):
   pbg = parent_bg or parent['bg']
   super().__init__(parent, bg=pbg, highlightthickness=0, bd=0)
   self._r = px(radius)
   self._fill = fill or C['card']
   self._border = border or C['line']
   self._shadow = shadow
   self._fill_height = fill_height
   self._pbg = pbg
   self._px = px(pad_x)
   self._py = px(pad_y)
   self._bg_img = None
   self._bg_item = None
   self._size = (0, 0)
   self.body = tk.Frame(self, bg=self._fill)
   self._win_item = self.create_window(self._px, self._py, window=self.body, anchor='nw')
   if not fill_height:
    self.body.bind('<Configure>', self._sync_height)
   self.bind('<Configure>', self._redraw)

  def _sync_height(self, _=None):
   req_h = self.body.winfo_reqheight() + self._py * 2 + (2 if self._shadow else 0)
   if abs(req_h - int(float(self.cget('height') or 0))) > 1:
    self.configure(height=req_h)
   self._redraw()

  def _redraw(self, _=None):
   w = self.winfo_width()
   h = self.winfo_height()
   if w < 12 or h < 12: return
   pad_x = 1 if self._shadow else 0
   pad_b = 2 if self._shadow else 0
   cw = max(8, w - pad_x * 2)
   ch = max(8, h - pad_b - pad_x)
   inner_w = max(10, cw - self._px * 2)
   if self._fill_height:
    inner_h = max(10, ch - self._py * 2)
    self.itemconfigure(self._win_item, width=inner_w, height=inner_h)
   else:
    self.itemconfigure(self._win_item, width=inner_w)
   self.coords(self._win_item, pad_x + self._px, pad_x + self._py)
   if self._size != (w, h):
    self._size = (w, h)
    im = _rounded_box_img(cw, ch, self._r, self._fill, self._border, 1, self._pbg, self._shadow)
    self._bg_img = ImageTk.PhotoImage(im)
    if self._bg_item is None:
     self._bg_item = self.create_image(0, 0, image=self._bg_img, anchor='nw')
     self.tag_lower(self._bg_item)
    else:
     self.itemconfigure(self._bg_item, image=self._bg_img)

 def card(parent, pad_x=20, pad_y=16, fill=None, border=None, bottom=14):
  c = RoundedCard(parent, radius=13, fill=fill or C['card'], border=border or C['line'], shadow=True, pad_x=pad_x, pad_y=pad_y, parent_bg=parent['bg'])
  c.pack(fill='x', pady=(0, px(bottom)))
  return c.body

 # Custom anti-aliased rounded pill button
 class PillButton(tk.Canvas):
  def __init__(self, parent, label, fn, variant='secondary', width=None, height=34, radius=9, font_size=9.5):
   self._pbg = parent['bg']
   self._label = label
   self._fn = handle(fn)
   self._variant = variant
   self._radius = px(radius)
   self._h = px(height)
   self._w_fixed = px(width) if width else None
   self._font = (F, int(round(font_size)), 'bold')
   self._hover = False
   self._disabled = False
   self._img = None
   super().__init__(parent, bg=self._pbg, height=self._h, highlightthickness=0, bd=0, cursor='hand2')
   self.bind('<Configure>', lambda _: self._draw())
   self.bind('<Enter>', lambda _: self._set_hover(True))
   self.bind('<Leave>', lambda _: self._set_hover(False))
   self.bind('<ButtonRelease-1>', self._click)
   self._update_width()

  def _palette(self):
   v = self._variant
   if self._disabled:
    return (C['btn_bg'], C['line'], C['dim'])
   if v == 'primary':
    return (C['accent_hover'] if self._hover else C['accent'], C['accent_hover'] if self._hover else C['accent'], '#FFFFFF')
   if v == 'danger':
    return ('#FEE2E2' if self._hover else C['err_bg'], C['err_line'], C['err'])
   if v == 'white':
    return (C['btn_bg'] if self._hover else C['card'], C['btn_line'], C['ink'])
   return (C['btn_hover'] if self._hover else C['btn_bg'], C['btn_line'], C['ink2'])

  def _update_width(self):
   if self._w_fixed:
    w = self._w_fixed
   else:
    est = sum(13 if ord(ch) > 127 else 8 for ch in self._label) + 34
    w = max(px(78), px(est))
   self.configure(width=w, height=self._h)

  def _set_hover(self, on):
   if self._disabled: return
   self._hover = on
   self._draw()

  def _click(self, ev):
   if self._disabled: return
   if 0 <= ev.x <= self.winfo_width() and 0 <= ev.y <= self.winfo_height():
    self._fn()

  def set_style(self, text=None, variant=None, state=None):
   if text is not None:
    self._label = text
    if not self._w_fixed: self._update_width()
   if variant is not None: self._variant = variant
   if state is not None:
    self._disabled = (state == 'disabled')
    self.configure(cursor='arrow' if self._disabled else 'hand2')
   self._draw()

  def _draw(self):
   w = max(self.winfo_width(), int(float(self.cget('width') or 80)))
   h = self._h
   fill, border, fg = self._palette()
   im = _rounded_box_img(w, h, self._radius, fill, border, 1, self._pbg, shadow=False)
   self._img = ImageTk.PhotoImage(im)
   self.delete('all')
   self.create_image(0, 0, image=self._img, anchor='nw')
   self.create_text(w // 2, h // 2, text=self._label, fill=fg, font=self._font)

 # Custom anti-aliased Win11 / macOS Toggle Switch
 class ToggleSwitch(tk.Label):
  def __init__(self, parent, var, fn):
   self._var = var
   self._fn = handle(fn)
   self._pbg = parent['bg']
   self._w, self._h = px(42), px(23)
   self._img_on = keep_img(_toggle_img(self._w, self._h, True, False, self._pbg))
   self._img_off = keep_img(_toggle_img(self._w, self._h, False, False, self._pbg))
   super().__init__(parent, bg=self._pbg, bd=0, cursor='hand2')
   self.bind('<Button-1>', self._toggle)
   self.sync()

  def _toggle(self, _=None):
   self._var.set(not self._var.get())
   self.sync()
   self._fn()

  def sync(self):
   self.configure(image=self._img_on if self._var.get() else self._img_off)

 def toggle_row(parent, title_txt, desc_txt, var, fn, divider=False):
  row = frame(parent)
  row.pack(fill='x', pady=(px(2), px(2)))
  sw = ToggleSwitch(row, var, fn)
  sw.pack(side='right', padx=(px(14), 0), pady=px(2))
  col = frame(row)
  col.pack(side='left', fill='x', expand=True)
  lbl = text(col, title_txt, 10, C['ink'], True)
  lbl.pack(fill='x')
  lbl.configure(cursor='hand2')
  lbl.bind('<Button-1>', sw._toggle)
  if desc_txt:
   sub = text(col, desc_txt, 8.5, C['muted'])
   sub.pack(fill='x', pady=(px(2), 0))
   sw.description = sub
  if divider:
   frame(parent, C['line_soft'], height=1).pack(fill='x', pady=px(10))
  return sw

 # Rounded Input Field with live focus border
 class RoundedEntry(tk.Canvas):
  def __init__(self, parent, var, mono=False):
   self._pbg = parent['bg']
   self._h = px(38)
   self._r = px(9)
   self._focused = False
   self._img = None
   self._bg_item = None
   super().__init__(parent, bg=self._pbg, height=self._h, highlightthickness=0, bd=0)
   self.configure(width=px(60))
   self.entry = tk.Entry(self, textvariable=var, relief='flat', bd=0, bg=C['input_bg'], fg=C['ink'], insertbackground=C['accent'], font=(MONO if mono else F, 10))
   self._win_item = self.create_window(px(12), self._h // 2, window=self.entry, anchor='w')
   self.entry.bind('<FocusIn>', lambda _: self._set_focus(True))
   self.entry.bind('<FocusOut>', lambda _: self._set_focus(False))
   self.bind('<Configure>', self._draw)

  def _set_focus(self, on):
   self._focused = on
   self._draw()

  def _draw(self, _=None):
   w = self.winfo_width()
   if w < 20: return
   fill = C['card'] if self._focused else C['input_bg']
   border = C['accent'] if self._focused else C['input_line']
   bw = 1.5 if self._focused else 1
   self.entry.configure(bg=fill)
   im = _rounded_box_img(w, self._h, self._r, fill, border, bw, self._pbg, shadow=False)
   self._img = ImageTk.PhotoImage(im)
   if self._bg_item is None:
    self._bg_item = self.create_image(0, 0, image=self._img, anchor='nw')
    self.tag_lower(self._bg_item)
   else:
    self.itemconfigure(self._bg_item, image=self._img)
   self.itemconfigure(self._win_item, width=max(10, w - px(24)))

 # Rounded Segmented Transport Selector
 class SegmentedControl(tk.Canvas):
  def __init__(self, parent, items, var, on_change):
   self._items = items  # [(key, label), ...]
   self._var = var
   self._on_change = on_change
   self._pbg = parent['bg']
   self._h = px(38)
   self._r = px(10)
   self._imgs = []
   super().__init__(parent, bg=self._pbg, height=self._h, highlightthickness=0, bd=0, cursor='hand2')
   self.bind('<Configure>', lambda _: self._draw())
   self.bind('<Button-1>', self._click)

  def _click(self, ev):
   w = max(1, self.winfo_width())
   idx = min(len(self._items) - 1, max(0, int(ev.x / (w / len(self._items)))))
   key = self._items[idx][0]
   if self._var.get() != key:
    self._var.set(key)
    self._draw()
    self._on_change()

  def _draw(self):
   w = self.winfo_width()
   if w < 40: return
   h = self._h
   self._imgs.clear()
   self.delete('all')
   track_im = ImageTk.PhotoImage(_rounded_box_img(w, h, self._r, C['rail'], C['line'], 1, self._pbg, shadow=False))
   self._imgs.append(track_im)
   self.create_image(0, 0, image=track_im, anchor='nw')
   pad = px(3)
   n = len(self._items)
   seg_w = (w - pad * 2) / n
   cur = self._var.get()
   for i, (k, lbl) in enumerate(self._items):
    x0 = int(pad + i * seg_w)
    x1 = int(pad + (i + 1) * seg_w)
    sw = max(10, x1 - x0)
    sh = h - pad * 2
    active = (k == cur)
    if active:
     pill = ImageTk.PhotoImage(_rounded_box_img(sw, sh, max(4, self._r - px(2)), C['card'], C['line'], 1, C['rail'], shadow=False))
     self._imgs.append(pill)
     self.create_image(x0, pad, image=pill, anchor='nw')
    self.create_text((x0 + x1) // 2, h // 2, text=lbl, fill=C['ink'] if active else C['muted'], font=(F, 10, 'bold' if active else 'normal'))

 # Status Pill Badge (top-right of page header)
 class StatusPill(tk.Canvas):
  def __init__(self, parent):
   self._pbg = parent['bg']
   self._h = px(28)
   self._img = None
   self._dot = None
   super().__init__(parent, bg=self._pbg, width=px(116), height=self._h, highlightthickness=0, bd=0)

  def set(self, label, tone='muted'):
   pal = {
    'ok': (C['ok_bg'], C['ok_line'], C['ok'], C['ok_dot']),
    'warn': (C['warn_bg'], C['warn_line'], C['warn'], C['warn_dot']),
    'err': (C['err_bg'], C['err_line'], C['err'], C['err_dot']),
    'accent': (C['accent_soft'], C['accent_line'], C['accent'], C['accent']),
    'muted': (C['btn_bg'], C['line'], C['muted'], C['dim']),
   }.get(tone, (C['btn_bg'], C['line'], C['muted'], C['dim']))
   bg_c, ln_c, fg_c, dot_c = pal
   est = sum(12 if ord(ch) > 127 else 7 for ch in label) + 34
   w = max(px(94), px(est))
   self.configure(width=w, height=self._h)
   self._img = ImageTk.PhotoImage(_rounded_box_img(w, self._h, self._h // 2, bg_c, ln_c, 1, self._pbg, shadow=False))
   self._dot = ImageTk.PhotoImage(_status_dot_img(px(10), dot_c, None, bg_c))
   self.delete('all')
   self.create_image(0, 0, image=self._img, anchor='nw')
   self.create_image(px(12), self._h // 2, image=self._dot, anchor='w')
   self.create_text(px(27), self._h // 2, text=label, fill=fg_c, font=(F, 9, 'bold'), anchor='w')

 # Signature Element: 3-Node Live Bridge Topology Canvas (Local Service -- Transport Route -- Paired Phone)
 class BridgeDiagram(tk.Canvas):
  def __init__(self, parent):
   self._pbg = parent['bg']
   self._h = px(92)
   self._state = None
   self._imgs = []
   super().__init__(parent, bg=self._pbg, height=self._h, highlightthickness=0, bd=0)
   self.bind('<Configure>', lambda _: self._draw())

  def set_state(self, nodes, link_ok, link_tone):
   st = (tuple(nodes), link_ok, link_tone)
   if st == self._state: return
   self._state = st
   self._draw()

  def _draw(self):
   w = self.winfo_width()
   if w < 120 or not self._state: return
   nodes, link_ok, link_tone = self._state
   h = self._h
   self._imgs.clear()
   self.delete('all')

   tone_map = {
    'ok': (C['ok_bg'], C['ok_line'], C['ok'], C['ok_dot']),
    'warn': (C['warn_bg'], C['warn_line'], C['warn'], C['warn_dot']),
    'err': (C['err_bg'], C['err_line'], C['err'], C['err_dot']),
    'muted': (C['card_alt'], C['line'], C['muted'], C['dim']),
   }

   gap = px(28)
   nw = max(px(120), (w - gap * 2) // 3)
   nh = px(74)
   y0 = (h - nh) // 2
   xs = [0, nw + gap, (nw + gap) * 2]
   # Keep exact right alignment on 3rd node
   xs[2] = w - nw
   xs[1] = (w - nw) // 2

   # Draw connecting bridge lines between nodes
   cy = y0 + nh // 2
   line1_col = C['ok_dot'] if nodes[0][2] == 'ok' else C['line']
   line2_col = C['ok_dot'] if link_tone == 'ok' else (C['err_dot'] if link_tone == 'err' else (C['warn_dot'] if link_tone == 'warn' else C['line']))
   dash1 = () if nodes[0][2] == 'ok' else (4, 4)
   dash2 = () if link_tone == 'ok' else (4, 4)
   self.create_line(xs[0] + nw, cy, xs[1], cy, fill=line1_col, width=max(2, px(2)), dash=dash1)
   self.create_line(xs[1] + nw, cy, xs[2], cy, fill=line2_col, width=max(2, px(2)), dash=dash2)

   for i, (kicker, val, tone) in enumerate(nodes):
    bg_c, ln_c, fg_c, dot_c = tone_map.get(tone, tone_map['muted'])
    box_im = ImageTk.PhotoImage(_rounded_box_img(nw, nh, px(11), bg_c, ln_c, 1, self._pbg, shadow=False))
    dot_im = ImageTk.PhotoImage(_status_dot_img(px(10), dot_c, None, bg_c))
    self._imgs.extend([box_im, dot_im])
    x = xs[i]
    self.create_image(x, y0, image=box_im, anchor='nw')
    self.create_image(x + px(14), y0 + px(22), image=dot_im, anchor='w')
    self.create_text(x + px(29), y0 + px(22), text=kicker, fill=C['muted'], font=(F, 9), anchor='w')
    shown = val if len(val) <= 18 else (val[:17] + '…')
    self.create_text(x + px(14), y0 + px(48), text=shown, fill=fg_c if tone != 'muted' else C['ink'], font=(F, 10, 'bold'), anchor='w')

 # ==================== SHELL: LIGHT SIDEBAR + PORCELAIN CONTENT ====================
 rail = frame(win, C['rail'], width=px(210))
 rail.pack(side='left', fill='y')
 rail.pack_propagate(False)
 frame(win, C['rail_line'], width=1).pack(side='left', fill='y')

 brand = frame(rail, C['rail'])
 brand.pack(fill='x', padx=px(18), pady=(px(24), px(26)))
 brand_icon_im = keep_img(render_brand_icon(px(34)))
 tk.Label(brand, image=brand_icon_im, bg=C['rail'], bd=0).pack(side='left')
 bcol = frame(brand, C['rail'])
 bcol.pack(side='left', padx=(px(10), 0))
 text(bcol, 'AgentHub', 13, C['ink'], True).pack(anchor='w')
 text(bcol, '桌面控制台', 8, C['muted']).pack(anchor='w')

 content = frame(win, C['bg'], padx=px(30), pady=px(22))
 content.pack(side='left', fill='both', expand=True)

 heading = frame(content, C['bg'])
 heading.pack(fill='x', pady=(0, px(16)))
 title = text(heading, '', 17, C['ink'], True)
 title.pack(side='left')
 badge = StatusPill(heading)
 badge.pack(side='right')
 badge.set('正在读取', 'muted')

 pages = []
 nav_items = []
 names = ['服务概览', '手机配对', '访问权限', '工具管理']

 class NavPill(tk.Canvas):
  def __init__(self, parent, idx, glyph, label, on_click):
   self._idx = idx
   self._glyph = glyph
   self._label = label
   self._on_click = on_click
   self._active = False
   self._hover = False
   self._h = px(40)
   self._img = None
   super().__init__(parent, bg=C['rail'], height=self._h, highlightthickness=0, bd=0, cursor='hand2')
   self.bind('<Configure>', lambda _: self._draw())
   self.bind('<Enter>', lambda _: self._set_hover(True))
   self.bind('<Leave>', lambda _: self._set_hover(False))
   self.bind('<Button-1>', lambda _: self._on_click(self._idx))

  def set_active(self, active):
   self._active = active
   self._draw()

  def _set_hover(self, on):
   self._hover = on
   if not self._active: self._draw()

  def _draw(self):
   w = self.winfo_width()
   if w < 30: return
   h = self._h
   self.delete('all')
   if self._active:
    self._img = ImageTk.PhotoImage(_rounded_box_img(w, h, px(9), C['card'], C['line'], 1, C['rail'], shadow=False))
    self.create_image(0, 0, image=self._img, anchor='nw')
    # Subtle cobalt vertical indicator pill
    self.create_rectangle(px(5), px(10), px(8), h - px(10), fill=C['accent'], outline='')
   elif self._hover:
    self._img = ImageTk.PhotoImage(_rounded_box_img(w, h, px(9), '#E3E7F0', None, 0, C['rail'], shadow=False))
    self.create_image(0, 0, image=self._img, anchor='nw')
   fg = C['ink'] if self._active else C['ink2']
   gcol = C['accent'] if self._active else C['muted']
   self.create_text(px(22), h // 2, text=self._glyph, fill=gcol, font=(F, 11), anchor='center')
   self.create_text(px(40), h // 2, text=self._label, fill=fg, font=(F, 10, 'bold' if self._active else 'normal'), anchor='w')

 def show(i):
  for n, (page, nav) in enumerate(zip(pages, nav_items)):
   page.pack_forget()
   nav.set_active(i == n)
  title.config(text=names[i])
  pages[i].pack(fill='both', expand=True)

 for i, (name, sym) in enumerate(zip(names, ['●', '◫', '◈', '⚙'])):
  nav = NavPill(rail, i, sym, name, show)
  nav.pack(fill='x', padx=px(12), pady=px(3))
  nav_items.append(nav)
  pages.append(frame(content, C['bg']))

 home, pair_page, permissions, tools_page = pages

 foot = frame(rail, C['rail'])
 foot.pack(side='bottom', fill='x', padx=px(18), pady=px(18))
 frame(foot, C['rail_line'], height=1).pack(fill='x', pady=(0, px(12)))
 text(foot, f'Windows  ·  v{apk_version()}', 8.5, C['muted'], font_family=MONO).pack(anchor='w')

 # ==================== STATE & BACKGROUND WORKERS ====================
 p_init = read('paired.json')
 alias = tk.StringVar(value=read('alias.json').get('name', '电脑'))
 route_names = {'easytier': 'EasyTier', 'tunnel': 'Cloudflare', 'tailscale': 'Tailscale'}
 default_mode = 'easytier' if (ROOT / 'easytier/easytier-core.exe').is_file() else ('tunnel' if detect_tunnel_host() else 'tailscale')
 mode = tk.StringVar(value=p_init.get('mode') or default_mode)
 tunnel_var = tk.StringVar(value=detect_tunnel_host())
 events = queue.SimpleQueue()

 def worker(job, done):
  def run():
   try: events.put((done, job()))
   except Exception: events.put((None, None))
  threading.Thread(target=run, daemon=True).start()

 def pump():
  while not events.empty():
   cb, val = events.get()
   if cb: cb(val)
   else: messagebox.showerror('AgentHub', '后台操作未完成，请检查环境或服务日志。', parent=win)
  win.after(150, pump)

 def refresh():
  def apply(phones):
   peer['values'] = phones
   peer.set(phones[0] if len(phones) == 1 else '')
   if mode.get() == 'tailscale' and not phones: info.config(text='未发现在线安卓设备，请检查手机 Tailscale。')
  worker(lambda: network()[1], apply)

 def request_start():
  badge.set('正在启动…', 'accent')
  worker(start, lambda _: None)

 def revoke():
  if not messagebox.askyesno('撤销配对', '手机将无法继续访问这台电脑。确认撤销？', parent=win): return
  p = read('paired.json')
  pid = (p.get('pairId') or (str(p.get('hash', ''))[:16])) if isinstance(p, dict) and p else ''
  if pid:
   try: sp.run(['node', str(ROOT / 'artifact-cli.mjs'), 'revoke-pair', '--pairId', pid], capture_output=True, timeout=10, creationflags=sp.CREATE_NO_WINDOW)
   except Exception: pass
  if isinstance(p, dict) and p.get('mode') == 'easytier':
   cur_et = easytier_cfg()
   cur_et['networkName'] = 'ah-' + secrets.token_hex(12)
   cur_et['networkSecret'] = base64.urlsafe_b64encode(secrets.token_bytes(24)).decode('ascii').rstrip('=')
   write('easytier.json', cur_et)
  for n in ['invite.json', 'download.json', 'paired.json']: remove(n)
  clear()

 def stop():
  write('settings.json', {**read('settings.json'), 'running': False})
  write('runtime-event.json', {'event': 'stopped', 'reason': 'manual_stop', 'at': int(time.time() * 1000)})
  remove('download.json'); remove('invite.json'); clear()

 allow = tk.BooleanVar(value=bool(p_init.get('control', True)) if p_init else True)
 allow_approve = tk.BooleanVar(value=bool(p_init.get('approve', False)))
 allow_upload = tk.BooleanVar(value=bool(p_init.get('upload', False)))
 allow_collab = tk.BooleanVar(value=bool(p_init.get('collab', False)))
 allow_artifacts = tk.BooleanVar(value=bool(p_init.get('artifacts', False)))

 def sync_live_perms():
  p = read('paired.json')
  if not p: return
  p['control'] = bool(allow.get())
  p['approve'] = bool(allow_approve.get())
  p['upload'] = bool(allow_upload.get())
  p['collab'] = bool(allow_collab.get())
  p['artifacts'] = bool(allow_artifacts.get())
  write('paired.json', p)

 def offer(pair, download_host=None):
  if not live(): raise RuntimeError('请先点击「启动服务」并等待服务运行。')
  expires = int((time.time() + 300) * 1000)
  secret = secrets.token_hex(32)
  sel_mode = mode.get()
  use_easytier = sel_mode == 'easytier'
  use_tunnel = sel_mode == 'tunnel'
  if use_easytier:
   if not pair:
    raise RuntimeError('EasyTier P2P 直连请先安装 APK（可切换到 Cloudflare/Tailscale 或直接传输 dist/AgentHub.apk），配对后即可在 App 内一键 OTA 更新。')
   if not (ROOT / 'easytier/easytier-core.exe').is_file():
    raise RuntimeError('未找到 desktop/easytier/easytier-core.exe，请先安装完整桌面端包。')
   name = alias.get().strip()[:24] or '电脑'
   if read('paired.json') and not messagebox.askyesno('更换配对', '本机已配对。新手机完成连接后，原配对将失效。是否继续？', parent=win): return
   if allow.get() and not messagebox.askyesno('开启发送', '手机可新建会话、切换模型和思考强度并发送消息，可能消耗额度及调用工具。确认授权？', parent=win): return
   write('alias.json', {'name': name})
   st_live = live()
   et_info = st_live.get('easytier') if isinstance(st_live, dict) else {}
   fp = str((et_info or {}).get('certSha256', '')).lower()
   if not re.match(r'^[a-f0-9]{64}$', fp):
    raise RuntimeError('EasyTier 本地 TLS 通道尚未就绪，请等待 4 秒后重试或重启服务。')
   et_cfg = easytier_cfg()
   value = encode_ah3(et_cfg, fp, secret)
   write('invite.json', {'mode': 'easytier', 'peer': 'easytier', 'name': name, 'control': allow.get(), 'approve': allow_approve.get(), 'upload': allow_upload.get(), 'collab': allow_collab.get(), 'artifacts': allow_artifacts.get(), 'expires': expires, 'hash': hashlib.sha256(secret.encode()).hexdigest()})
  elif use_tunnel:
   host = (tunnel_var.get() if download_host is None else download_host).strip().lower().replace('https://', '').replace('http://', '').strip('/')
   if not re.match(r'^[a-z0-9](?:[a-z0-9.-]{1,120})[a-z0-9]$', host) or '.' not in host:
    raise RuntimeError('请先填写有效的 Cloudflare 隧道域名（如 hub.example.com）。')
   if pair:
    name = alias.get().strip()[:24] or '电脑'
    if read('paired.json') and not messagebox.askyesno('更换配对', '本机已配对。新手机完成连接后，原配对将失效。是否继续？', parent=win): return
    if allow.get() and not messagebox.askyesno('开启发送', '手机可新建会话、切换模型和思考强度并发送消息，可能消耗额度及调用工具。确认授权？', parent=win): return
    write('alias.json', {'name': name})
    value = 'AH2-' + host + '-' + secret
    write('invite.json', {'mode': 'tunnel', 'tunnelHost': host, 'peer': 'tunnel', 'name': name, 'control': allow.get(), 'approve': allow_approve.get(), 'upload': allow_upload.get(), 'collab': allow_collab.get(), 'artifacts': allow_artifacts.get(), 'expires': expires, 'hash': hashlib.sha256(secret.encode()).hexdigest()})
   else:
    if not (ROOT.parent / 'dist/AgentHub.apk').is_file(): raise RuntimeError('尚未生成 APK。')
    write('download.json', {'expires': expires, 'secret': secret, 'peer': 'tunnel'})
    value = 'https://' + host + '/dl/' + secret + '/AgentHub.apk'
  else:
   if not peer.get(): raise RuntimeError('请先选择 Tailscale 在线安卓手机。')
   ip, peers = network()
   if not ip or peer.get() not in peers: raise RuntimeError('手机 Tailscale 不在线，请刷新或改用 EasyTier / Cloudflare 模式。')
   if pair:
    name = alias.get().strip()[:24] or '电脑'
    if read('paired.json') and not messagebox.askyesno('更换配对', '本机已配对。新手机完成连接后，原配对将失效。是否继续？', parent=win): return
    if allow.get() and not messagebox.askyesno('开启发送', '手机可新建会话、切换模型和思考强度并发送消息，可能消耗额度及调用工具。确认授权？', parent=win): return
    write('alias.json', {'name': name})
    value = 'AH1-' + ip + '-' + cert(ip) + '-' + secret
    write('invite.json', {'mode': 'tailscale', 'peer': peer.get(), 'name': name, 'control': allow.get(), 'approve': allow_approve.get(), 'upload': allow_upload.get(), 'collab': allow_collab.get(), 'artifacts': allow_artifacts.get(), 'expires': expires, 'hash': hashlib.sha256(secret.encode()).hexdigest()})
   else:
    if not (ROOT.parent / 'dist/AgentHub.apk').is_file(): raise RuntimeError('尚未生成 APK。')
    write('download.json', {'expires': expires, 'secret': secret, 'peer': peer.get()})
    value = 'http://' + ip + ':43727/' + secret + '/AgentHub.apk'

  qr = qrcode.QRCode(box_size=1, border=3); qr.add_data(value); qr.make(fit=True)
  img = qr.make_image(fill_color='#111827', back_color='#FFFFFF').convert('RGB')
  side = img.width * max(1, px(246) // img.width)
  box.img = ImageTk.PhotoImage(img.resize((side, side), Image.Resampling.NEAREST))
  box.config(image=box.img if (pair or use_tunnel) else '', text='')
  box.until = expires; box.pair = pair; box.value = value; box.tunnel = (use_tunnel or use_easytier)
  mode_label = 'EasyTier P2P 直连' if use_easytier else ('Cloudflare 隧道' if use_tunnel else 'Tailscale')
  info.config(text=('打开手机 AgentHub 扫码配对（' + mode_label + '）') if pair else (f'手机相机扫码下载 v{apk_version()} 安装包' if use_tunnel else '等待下载入口开启…'))

 def clear():
  box.config(image='', text='点击左侧按钮生成二维码')
  box.img = None; box.until = 0; box.value = ''
  info.config(text='二维码仅在本机生成，5 分钟内有效。')

 def copy():
  if getattr(box, 'value', '') and messagebox.askyesno('复制连接码', '内容包含临时配对凭据，仅限本人设备使用。确认复制？', parent=win):
   win.clipboard_clear(); win.clipboard_append(box.value)

 BUILTIN_IDS = [
  ('Codex', 'Codex', 'codex', 'CX', '#1D4ED8', '#EFF6FF'),
  ('Antigravity', 'Antigravity', 'agy', 'AG', '#7C3AED', '#F5F3FF'),
  ('Pi', 'Pi Web', '', 'π', '#047857', '#ECFDF5'),
  ('ClaudeCode', 'Claude Code', 'claude', 'CC', '#B45309', '#FFFBEB'),
  ('OpenCode', 'OpenCode', 'opencode', 'OC', '#0F766E', '#F0FDFA'),
  ('DeepSeek', 'DeepSeek (dsh)', 'dsh', 'DS', '#2563EB', '#EFF4FF'),
 ]
 PRESETS = {
  'Kimi Code': {'id': 'KimiCode', 'name': 'Kimi Code', 'short': 'KM', 'color': '#4F46E5', 'desc': 'ACP 原生直连', 'protocol': 'acp', 'command': 'kimi', 'args': ['acp'], 'resumeFlag': '', 'modelFlag': '', 'effortFlag': '', 'promptMode': 'arg', 'useProxy': False, 'enabled': True},
  'Zcode': {'id': 'Zcode', 'name': 'Zcode', 'short': 'ZC', 'color': '#0284C7', 'desc': 'CLI 流式直连', 'protocol': 'cli', 'command': 'zcode', 'args': ['-p'], 'resumeFlag': '--resume', 'modelFlag': '--model', 'effortFlag': '', 'promptMode': 'arg', 'useProxy': False, 'enabled': True},
  'Gemini CLI': {'id': 'GeminiCLI', 'name': 'Gemini CLI', 'short': 'GM', 'color': '#0369A1', 'desc': 'ACP 原生直连', 'protocol': 'acp', 'command': 'gemini', 'args': ['--experimental-acp'], 'resumeFlag': '', 'modelFlag': '', 'effortFlag': '', 'promptMode': 'arg', 'useProxy': True, 'enabled': True},
  '自定义 CLI': {'id': 'CustomCLI', 'name': '自定义 CLI', 'short': 'CL', 'color': '#334155', 'desc': 'CLI 流式直连', 'protocol': 'cli', 'command': '', 'args': [], 'resumeFlag': '', 'modelFlag': '', 'effortFlag': '', 'promptMode': 'stdin', 'useProxy': False, 'enabled': True},
 }

 def style_dialog(dlg, w_dp, h_dp, title_txt, parent_win=None):
  pw = parent_win or win
  dlg.title(title_txt)
  dlg.configure(bg=C['bg'])
  try: dlg.iconbitmap(str(DATA / 'AgentHub.ico'))
  except tk.TclError: pass
  dlg.transient(pw)
  dlg.grab_set()
  dw, dh = px(w_dp), px(h_dp)
  pw.update_idletasks()
  px0 = pw.winfo_rootx() + max(0, (pw.winfo_width() - dw) // 2)
  py0 = pw.winfo_rooty() + max(0, (pw.winfo_height() - dh) // 2)
  dlg.geometry(f'{dw}x{dh}+{px0}+{py0}')
  dlg.minsize(px(min(w_dp, 520)), px(min(h_dp, 420)))
  _apply_win11_chrome(dlg, C['bg'])
  return dlg

 def make_badge(parent, label, fg, bg_hex, size_dp=32):
  sz = px(size_dp)
  cv = tk.Canvas(parent, width=sz, height=sz, bg=parent['bg'], highlightthickness=0, bd=0)
  im = keep_img(_rounded_box_img(sz, sz, px(8), bg_hex, None, 0, parent['bg'], shadow=False))
  cv.create_image(0, 0, image=im, anchor='nw')
  cv.create_text(sz // 2, sz // 2, text=label[:2], fill=fg, font=(MONO if label.isascii() else F, 9, 'bold'))
  return cv

 def detect_cmd_ready(defcmd, override_val):
  val = (override_val or '').strip()
  if val:
   p = Path(val)
   return p.is_file() or bool(shutil.which(val))
  if not defcmd:
   return None  # Built-in local service (Pi Web)
  return bool(shutil.which(defcmd))

 def open_artifact_manager():
  if not read('paired.json'):
   raise RuntimeError('当前尚未配对手机，请先完成配对后再发布交付物。')
  dlg = style_dialog(tk.Toplevel(win), 680, 500, '任务交付物管理')
  wrap = frame(dlg, C['bg'], padx=px(22), pady=px(18)); wrap.pack(fill='both', expand=True)

  top_card = card(wrap, pad_x=18, pad_y=14, bottom=12)
  stack(top_card, '发布与绑定任务交付物', 12, C['ink'], True)
  scope_lbl = stack(top_card, '正在读取当前配对任务与可见范围…', 9, C['muted'], pad=(4, 10))
  trow = frame(top_card); trow.pack(fill='x')
  text(trow, '目标任务', 9, C['ink2'], True).pack(side='left', padx=(0, px(10)))
  task_var = tk.StringVar(value='')
  task_combo = ttk.Combobox(trow, textvariable=task_var, state='readonly', font=(F, 9), style='AH.TCombobox')
  task_combo.pack(side='left', fill='x', expand=True)

  list_wrap = RoundedCard(wrap, radius=13, fill=C['card'], border=C['line'], shadow=True, pad_x=14, pad_y=12, parent_bg=C['bg'], fill_height=True)
  list_wrap.pack(fill='both', expand=True, pady=(0, px(14)))
  lb = tk.Listbox(list_wrap.body, font=(F, 9), bg=C['card'], fg=C['ink'], selectbackground=C['accent_soft'], selectforeground=C['accent'], relief='flat', bd=0, highlightthickness=0, activestyle='none')
  lb.pack(fill='both', expand=True)
  items_state = []; tasks_state = []

  def run_cli(*cli_args):
   p = sp.run(['node', str(ROOT / 'artifact-cli.mjs'), *cli_args], capture_output=True, text=True, encoding='utf8', creationflags=sp.CREATE_NO_WINDOW)
   raw = (p.stdout or p.stderr or '').strip()
   try: return p.returncode, json.loads(raw)
   except Exception: return p.returncode, {'error': raw or 'failed'}

  def selected_task():
   idx = task_combo.current()
   return tasks_state[idx] if 0 <= idx < len(tasks_state) else None

  def reload_list():
   tasks_state.clear()
   rc_t, tdata = run_cli('tasks')
   if rc_t == 0 and isinstance(tdata.get('tasks'), list):
    for t in tdata['tasks']: tasks_state.append(t)
    vals = [f"{t.get('title', '未命名')} · {t.get('kind', '')} · {t.get('workspace') or '无项目'} · {t.get('status', '')} ({t.get('taskId', '')[:8]})" for t in tasks_state]
    task_combo['values'] = vals
    if vals and task_combo.current() < 0: task_combo.current(0)
    proj_list = tdata.get('allowedProjects') or []
    perm_txt = '手机可读交付物：已开启' if tdata.get('artifactsAllowed') else '手机可读交付物：未开启（可在「访问权限」开启）'
    scope_txt = f"项目范围：{', '.join(proj_list)}" if proj_list else '项目范围：全部已授权项目'
    scope_lbl.config(text=f"{perm_txt}  ·  {scope_txt}")
   items_state.clear(); lb.delete(0, 'end')
   rc, data = run_cli('list')
   if rc == 0 and isinstance(data.get('items'), list):
    for a in data['items']:
     items_state.append(a)
     sz = f"{a.get('size', 0) / 1024:.1f} KB" if a.get('size', 0) < 1048576 else f"{a.get('size', 0) / 1048576:.2f} MB"
     tid = a.get('taskId') or a.get('collabId') or '未绑定任务'
     proj = a.get('project') or '无项目'
     lb.insert('end', f"  [{a.get('source', 'manual')}]  {a.get('displayName', '')}  ·  {sz}  ·  任务 {tid[:10]}  ·  {proj}  ·  v{a.get('version', 1)}")

  def add_file():
   tk_obj = selected_task()
   if not tk_obj:
    messagebox.showerror('AgentHub', '请先选择一个真实任务再发布交付物。', parent=dlg); return
   fp = filedialog.askopenfilename(parent=dlg, title='选择要授权给手机查看/保存的交付文件', filetypes=[('支持的文件', '*.md;*.markdown;*.txt;*.png;*.jpg;*.jpeg;*.pdf')])
   if not fp: return
   cmd_args = ['publish', '--file', fp, '--source', 'manual', '--taskId', tk_obj.get('taskId', ''), '--strict']
   if tk_obj.get('workspace'): cmd_args += ['--project', tk_obj.get('workspace', '')]
   rc, data = run_cli(*cmd_args)
   if rc != 0:
    err = data.get('error', 'failed')
    msg = '文本包含敏感内容（密钥/私网地址/本地用户路径），已阻止发布，请脱敏后重试。' if err == 'redactionRequired' else ('当前配对限定了项目范围，该任务项目不在允许范围内。' if err == 'projectOutOfScope' else f'发布失败：{err}')
    messagebox.showerror('AgentHub', msg, parent=dlg); return
   reload_list()

  def rebind_sel():
   sel = lb.curselection(); tk_obj = selected_task()
   if not sel or not tk_obj:
    messagebox.showerror('AgentHub', '请同时选中下方交付物和上方目标任务。', parent=dlg); return
   art = items_state[sel[0]]
   cmd_args = ['rebind', '--id', art.get('artifactId', ''), '--taskId', tk_obj.get('taskId', '')]
   if tk_obj.get('workspace'): cmd_args += ['--project', tk_obj.get('workspace', '')]
   rc, data = run_cli(*cmd_args)
   if rc != 0:
    messagebox.showerror('AgentHub', f"重新绑定失败：{data.get('error', 'failed')}", parent=dlg); return
   reload_list()

  def revoke_sel():
   sel = lb.curselection()
   if not sel: return
   art = items_state[sel[0]]
   if not messagebox.askyesno('撤回交付物', f"确认撤回「{art.get('displayName', '')}」？手机端将无法继续预览或下载。", parent=dlg): return
   run_cli('revoke', '--id', art.get('artifactId', ''))
   reload_list()

  brow = frame(wrap, C['bg']); brow.pack(fill='x')
  PillButton(brow, '＋ 发布文件', add_file, variant='primary', height=34).pack(side='left', padx=(0, px(8)))
  PillButton(brow, '重绑到选中任务', rebind_sel, variant='secondary', height=34).pack(side='left', padx=(0, px(8)))
  PillButton(brow, '撤回选中', revoke_sel, variant='danger', height=34).pack(side='left', padx=(0, px(8)))
  PillButton(brow, '刷新', reload_list, variant='secondary', width=70, height=34).pack(side='left')
  PillButton(brow, '关闭', dlg.destroy, variant='white', width=76, height=34).pack(side='right')
  reload_list()

 def scroll_body(parent):
  # Keep action bars outside the viewport, and scope scrolling to this dialog.
  area = frame(parent)
  area.pack(fill='both', expand=True)
  canvas = tk.Canvas(area, bg=parent['bg'], bd=0, highlightthickness=0, width=1, height=1)
  bar = ttk.Scrollbar(area, orient='vertical', command=canvas.yview)
  bar.pack(side='right', fill='y')
  canvas.pack(side='left', fill='both', expand=True)
  inner = frame(canvas)
  item = canvas.create_window(0, 0, window=inner, anchor='nw')
  def sync(_=None):
   canvas.itemconfigure(item, width=max(1, canvas.winfo_width()))
   canvas.configure(scrollregion=(0, 0, canvas.winfo_width(), max(inner.winfo_reqheight(), canvas.winfo_height())))
  def wheel(e):
   if str(e.widget).startswith(str(area)+'.') and e.delta:
    canvas.yview_scroll(-1 if e.delta > 0 else 1, 'units')
  def reveal(e):
   if not str(e.widget).startswith(str(inner)+'.'): return
   y = e.widget.winfo_rooty() - inner.winfo_rooty()
   h = canvas.winfo_height()
   if y < canvas.canvasy(0) or y + e.widget.winfo_height() > canvas.canvasy(h):
    canvas.yview_moveto(max(0, y - h//2) / max(1,inner.winfo_reqheight()))
  canvas.configure(yscrollcommand=bar.set)
  canvas.bind('<Configure>', sync)
  inner.bind('<Configure>', sync)
  parent.winfo_toplevel().bind('<MouseWheel>',wheel,add='+')
  parent.winfo_toplevel().bind('<FocusIn>',reveal,add='+')
  return inner

 def open_harness_manager():
  dlg = style_dialog(tk.Toplevel(win), 670, 588, '管理本机客户端')
  cfg = read('harnesses.json')
  disabled = set(cfg.get('disabled', [])) if isinstance(cfg.get('disabled'), list) else set()
  overrides = dict(cfg.get('overrides', {})) if isinstance(cfg.get('overrides'), dict) else {}
  customs = [dict(x) for x in cfg.get('custom', [])] if isinstance(cfg.get('custom'), list) else []

  wrap = frame(dlg, C['bg'], padx=px(24), pady=px(18))
  wrap.pack(fill='both', expand=True)

  # Top header + Segmented Tab Switcher (Built-in | Custom)
  hdr = frame(wrap, C['bg']); hdr.pack(fill='x', pady=(0, px(12)))
  text(hdr, '本机 AI 客户端', 14, C['ink'], True).pack(anchor='w')
  text(hdr, '保存后立即生效，手机端下拉刷新即可同步，无需重启服务或重装 App。', 9, C['muted']).pack(anchor='w', pady=(px(3), 0))

  tab_var = tk.StringVar(value='builtin')
  tab_holder = frame(wrap, C['bg']); tab_holder.pack(fill='x', pady=(0, px(14)))

  foot_bar = frame(wrap, C['bg']); foot_bar.pack(side='bottom', fill='x', pady=(px(14), 0))
  body_area = scroll_body(wrap)
  builtin_pane = frame(body_area, C['bg'])
  custom_pane = frame(body_area, C['bg'])

  def switch_tab():
   builtin_pane.pack_forget(); custom_pane.pack_forget()
   if tab_var.get() == 'builtin': builtin_pane.pack(fill='both', expand=True)
   else: custom_pane.pack(fill='both', expand=True)

  SegmentedControl(tab_holder, [('builtin', '内置客户端 (6)'), ('custom', '自定义客户端')], tab_var, switch_tab).pack(fill='x')

  # ---------- TAB 1: 内置客户端 (Rounded card + live status pills + Browse + ToggleSwitch) ----------
  b_card = card(builtin_pane, pad_x=18, pad_y=14, bottom=10)
  b_vars = {}
  for idx_b, (hid, hname, defcmd, short_tag, fg_c, bg_c) in enumerate(BUILTIN_IDS):
   row = frame(b_card); row.pack(fill='x', pady=px(3))

   en = tk.BooleanVar(value=hid not in disabled)
   cv = tk.StringVar(value=overrides.get(hid, {}).get('command', ''))
   b_vars[hid] = (en, cv, defcmd)

   make_badge(row, short_tag, fg_c, bg_c, size_dp=32).pack(side='left', padx=(0, px(11)))

   meta_col = frame(row, width=px(186), height=px(32))
   meta_col.pack(side='left')
   meta_col.pack_propagate(False)
   meta_top = frame(meta_col); meta_top.pack(side='left', anchor='w')
   text(meta_top, hname, 10, C['ink'], True).pack(side='left')

   ready = detect_cmd_ready(defcmd, cv.get())
   st_txt = '本机服务' if ready is None else ('已就绪' if ready else '未检测到')
   st_fg = C['accent'] if ready is None else (C['ok'] if ready else C['muted'])
   st_bg = C['accent_soft'] if ready is None else (C['ok_bg'] if ready else C['btn_bg'])
   st_lbl = tk.Label(meta_top, text=st_txt, font=(F, 8, 'bold'), fg=st_fg, bg=st_bg, padx=px(6), pady=px(1))
   st_lbl.pack(side='left', padx=(px(7), 0))

   sw = ToggleSwitch(row, en, lambda: None)
   sw.pack(side='right', padx=(px(12), 0))

   if defcmd:
    def _browse(var=cv, lbl=st_lbl, dc=defcmd):
     fp = filedialog.askopenfilename(parent=dlg, title=f'选择 {dc} 可执行文件', filetypes=[('可执行文件', '*.exe;*.cmd;*.bat'), ('全部文件', '*.*')])
     if fp:
      var.set(fp)
      ok_now = detect_cmd_ready(dc, fp)
      lbl.config(text='已就绪' if ok_now else '路径无效', fg=C['ok'] if ok_now else C['err'], bg=C['ok_bg'] if ok_now else C['err_bg'])
    PillButton(row, '浏览', _browse, variant='secondary', width=56, height=30, radius=8, font_size=8.5).pack(side='right', padx=(px(6), 0))
    inp = RoundedEntry(row, cv, mono=True)
    inp.configure(height=px(32), width=px(225))
    inp._h = px(32)
    inp.pack(side='right', fill='x', expand=True, padx=(px(12), 0))
   else:
    text(row, '自动连接本地 Pi Web，无需配置路径', 8.5, C['dim']).pack(side='right', padx=(px(8), 0))

   if idx_b < len(BUILTIN_IDS) - 1:
    frame(b_card, C['line_soft'], height=1).pack(fill='x', pady=px(8))

  text(builtin_pane, '命令路径留空时自动从系统 PATH 探测；未加入 PATH 的工具点「浏览」选择 exe / cmd 即可。', 8.5, C['muted']).pack(anchor='w', padx=px(4))

  # ---------- TAB 2: 自定义客户端 (1-click preset pills + inline card rows) ----------
  preset_card = card(custom_pane, pad_x=18, pad_y=14, bottom=12)
  stack(preset_card, '快速新增', 10, C['ink'], True, pad=(0, 8))
  prow = frame(preset_card); prow.pack(fill='x')

  custom_list_body = card(custom_pane, pad_x=18, pad_y=14, bottom=2)

  def edit_custom(idx=None, preset=None):
   item = dict(preset) if preset else (dict(customs[idx]) if idx is not None else dict(PRESETS['自定义 CLI']))
   ed = style_dialog(tk.Toplevel(dlg), 556, 606, '编辑自定义客户端' if idx is not None else '新增自定义客户端', parent_win=dlg)
   ed.bind('<Destroy>', lambda e: dlg.grab_set() if e.widget == ed and dlg.winfo_viewable() else None)
   ew = frame(ed, C['bg'], padx=px(22), pady=px(16)); ew.pack(fill='both', expand=True)

   fbar = frame(ew, C['bg']); fbar.pack(side='bottom', fill='x', pady=(px(8),0))
   fc = card(scroll_body(ew), pad_x=14, pad_y=12, bottom=2)
   fields = {}

   stack(fc, '协议类型', 9, C['ink2'], True, pad=(0, 5))
   proto_v = tk.StringVar(value=item.get('protocol', 'cli'))
   SegmentedControl(fc, [('acp', 'ACP'), ('cli', 'CLI'), ('claude-stream', 'Claude'), ('dsh-json', 'DSH')], proto_v, lambda: None).pack(fill='x', pady=(0, px(10)))

   # Row: ID + Display Name
   r1 = frame(fc); r1.pack(fill='x', pady=(0, px(8)))
   c1 = frame(r1); c1.pack(side='left', fill='x', expand=True, padx=(0, px(8)))
   stack(c1, '唯一 ID（英文/数字）', 9, C['ink2'], True, pad=(0, 4))
   v_id = tk.StringVar(value=str(item.get('id', ''))); RoundedEntry(c1, v_id, mono=True).pack(fill='x'); fields['id'] = v_id
   c2 = frame(r1); c2.pack(side='left', fill='x', expand=True, padx=(px(8), 0))
   stack(c2, '显示名称', 9, C['ink2'], True, pad=(0, 4))
   v_nm = tk.StringVar(value=str(item.get('name', ''))); RoundedEntry(c2, v_nm).pack(fill='x'); fields['name'] = v_nm

   # Row: Short + Color + Desc
   r2 = frame(fc); r2.pack(fill='x', pady=(0, px(8)))
   c3 = frame(r2); c3.pack(side='left', padx=(0, px(8)))
   stack(c3, '徽标', 9, C['ink2'], True, pad=(0, 4))
   v_sh = tk.StringVar(value=str(item.get('short', ''))); e_sh = RoundedEntry(c3, v_sh); e_sh.configure(width=px(72)); e_sh.pack(); fields['short'] = v_sh
   c4 = frame(r2); c4.pack(side='left', padx=(0, px(8)))
   stack(c4, '主题色', 9, C['ink2'], True, pad=(0, 4))
   v_co = tk.StringVar(value=str(item.get('color', '#4F46E5'))); e_co = RoundedEntry(c4, v_co, mono=True); e_co.configure(width=px(96)); e_co.pack(); fields['color'] = v_co
   c5 = frame(r2); c5.pack(side='left', fill='x', expand=True)
   stack(c5, '说明', 9, C['ink2'], True, pad=(0, 4))
   v_ds = tk.StringVar(value=str(item.get('desc', '自定义直连'))); RoundedEntry(c5, v_ds).pack(fill='x'); fields['desc'] = v_ds

   # Row: Command + Browse
   stack(fc, '可执行命令或完整路径（如 kimi 或 C:\\...\\zcode.exe）', 9, C['ink2'], True, pad=(0, 4))
   rcmd = frame(fc); rcmd.pack(fill='x', pady=(0, px(8)))
   v_cmd = tk.StringVar(value=str(item.get('command', ''))); fields['command'] = v_cmd
   def _browse_cmd():
    fp = filedialog.askopenfilename(parent=ed, title='选择可执行文件', filetypes=[('可执行文件', '*.exe;*.cmd;*.bat'), ('全部文件', '*.*')])
    if fp: v_cmd.set(fp)
   PillButton(rcmd, '浏览', _browse_cmd, variant='secondary', width=62, height=36, radius=9).pack(side='right', padx=(px(8), 0))
   RoundedEntry(rcmd, v_cmd, mono=True).pack(side='left', fill='x', expand=True)

   # Row: Args + Optional Flags
   r3 = frame(fc); r3.pack(fill='x', pady=(0, px(8)))
   ca = frame(r3); ca.pack(side='left', fill='x', expand=True, padx=(0, px(6)))
   stack(ca, '固定参数（含空格请加双引号）', 9, C['ink2'], True, pad=(0, 4))
   raw_args = item.get('args', [])
   arg_text = sp.list2cmdline(list(map(str, raw_args))) if isinstance(raw_args, list) else str(raw_args)
   v_args = tk.StringVar(value=arg_text); RoundedEntry(ca, v_args, mono=True).pack(fill='x'); fields['args'] = v_args
   cr = frame(r3); cr.pack(side='left', fill='x', expand=True, padx=(px(6), 0))
   stack(cr, '续聊参数（可选）', 9, C['ink2'], True, pad=(0, 4))
   v_res = tk.StringVar(value=str(item.get('resumeFlag', ''))); RoundedEntry(cr, v_res, mono=True).pack(fill='x'); fields['resumeFlag'] = v_res

   r4 = frame(fc); r4.pack(fill='x', pady=(0, px(10)))
   cm = frame(r4); cm.pack(side='left', fill='x', expand=True, padx=(0, px(6)))
   stack(cm, '模型参数（可选）', 9, C['ink2'], True, pad=(0, 4))
   v_mod = tk.StringVar(value=str(item.get('modelFlag', ''))); RoundedEntry(cm, v_mod, mono=True).pack(fill='x'); fields['modelFlag'] = v_mod
   ce = frame(r4); ce.pack(side='left', fill='x', expand=True, padx=(px(6), 0))
   stack(ce, '思考强度参数（可选）', 9, C['ink2'], True, pad=(0, 4))
   v_eff = tk.StringVar(value=str(item.get('effortFlag', ''))); RoundedEntry(ce, v_eff, mono=True).pack(fill='x'); fields['effortFlag'] = v_eff

   # Prompt mode + Toggles
   r5 = frame(fc); r5.pack(fill='x', pady=(0, px(6)))
   text(r5, 'CLI 传参方式', 9, C['ink2'], True).pack(side='left', padx=(0, px(10)))
   pm_v = tk.StringVar(value=item.get('promptMode', 'arg'))
   pm_seg = SegmentedControl(r5, [('arg', '命令行参数'), ('stdin', '标准输入')], pm_v, lambda: None)
   pm_seg.configure(width=px(210), height=px(32)); pm_seg._h = px(32)
   pm_seg.pack(side='left')

   en_v = tk.BooleanVar(value=item.get('enabled', True))
   px_v = tk.BooleanVar(value=bool(item.get('useProxy', False)))
   rtog = frame(fc); rtog.pack(fill='x', pady=(px(6), 0))
   ToggleSwitch(rtog, en_v, lambda: None).pack(side='left')
   text(rtog, '启用该客户端', 9, C['ink'], True).pack(side='left', padx=(px(8), px(20)))
   ToggleSwitch(rtog, px_v, lambda: None).pack(side='left')
   text(rtog, '使用本机 cli-proxy 代理', 9, C['ink2']).pack(side='left', padx=(px(8), 0))

   def values():
    return {k:v.get() for k,v in fields.items()} | dict(protocol=proto_v.get(), promptMode=pm_v.get(), useProxy=px_v.get(), enabled=en_v.get())
   initial = values()
   def save_item():
    cid = fields['id'].get().strip()
    cmd = fields['command'].get().strip()
    if not re.fullmatch(r'[A-Za-z0-9_-]{1,32}', cid) or not cmd:
     messagebox.showerror('AgentHub', '请填写有效 ID（1 至 32 位英文、数字、下划线或短横线）和命令。', parent=ed); return
    others = {str(c.get('id','')).casefold() for n,c in enumerate(customs) if n != idx}
    if cid.casefold() in others or cid.casefold() in {h.casefold() for h in b_vars}:
     messagebox.showerror('AgentHub', '该 ID 已被占用，请更换后保存。', parent=ed); return
    obj = {
     'id': cid, 'name': fields['name'].get().strip()[:24] or cid,
     'short': fields['short'].get().strip()[:3] or cid[:2].upper(),
     'color': fields['color'].get().strip() if re.match(r'^#[0-9a-fA-F]{6}$', fields['color'].get().strip()) else '#2563EB',
     'desc': fields['desc'].get().strip()[:24] or '自定义直连',
     'protocol': proto_v.get(), 'command': cmd,
     'args': runtime.split_args(fields['args'].get()),
     'resumeFlag': fields['resumeFlag'].get().strip(),
     'modelFlag': fields['modelFlag'].get().strip(),
     'effortFlag': fields['effortFlag'].get().strip(),
     'promptMode': pm_v.get(), 'useProxy': px_v.get(), 'enabled': en_v.get(),
    }
    if idx is None: customs.append({**item, **obj})
    else:
     # Do not normalize untouched fields or discard extension-specific options.
     changed = values()
     customs[idx] = {**item, **{k:v for k,v in obj.items() if changed[k] != initial[k]}}
    redraw_customs(); ed.destroy()

   PillButton(fbar, '取消', ed.destroy, variant='white', width=84, height=34).pack(side='right', padx=(px(8), 0))
   PillButton(fbar, '确定保存', save_item, variant='primary', width=116, height=34).pack(side='right')

  for p_label, p_cfg in PRESETS.items():
   PillButton(prow, '＋ ' + p_label, lambda pc=p_cfg: edit_custom(None, pc), variant='secondary', height=32, radius=8, font_size=8.5).pack(side='left', padx=(0, px(8)))

  def redraw_customs():
   for ch in custom_list_body.winfo_children(): ch.destroy()
   if not customs:
    empty = frame(custom_list_body, C['card'])
    empty.pack(expand=True)
    text(empty, '尚未添加自定义客户端', 11, C['ink2'], True).pack(pady=(px(26), px(4)))
    text(empty, '点击上方「＋ Kimi Code / Zcode / Gemini CLI」等预设即可一键添加。', 9, C['muted']).pack()
    return
   for i, c in enumerate(customs):
    row = frame(custom_list_body, C['card']); row.pack(fill='x', pady=px(4))
    col_hex = c.get('color', '#2563EB')
    make_badge(row, c.get('short', c.get('id', 'CL')[:2]), col_hex, C['accent_soft'], size_dp=32).pack(side='left', padx=(0, px(12)))
    mc = frame(row, C['card'])
    text(mc, f"{c.get('name', c.get('id', ''))}  ({c.get('id', '')})", 10, C['ink'], True).pack(anchor='w')
    args = c.get('args', [])
    args = sp.list2cmdline(list(map(str, args))) if isinstance(args,list) else str(args)
    cmd_line = f"{c.get('protocol', 'cli')} · {c.get('command', '')} {args}".strip()
    text(mc, cmd_line[:48], 8.5, C['muted'], font_family=MONO).pack(anchor='w', pady=(px(2), 0))
    en_c = tk.BooleanVar(value=bool(c.get('enabled', True)))
    def _tog_c(ci=i, ev=en_c): customs[ci]['enabled'] = bool(ev.get())
    def _del_c(ci=i):
     if messagebox.askyesno('删除自定义客户端', f"确认移除「{customs[ci].get('name', customs[ci].get('id', ''))}」？", parent=dlg):
      customs.pop(ci); redraw_customs()
    PillButton(row, '删除', _del_c, variant='danger', width=56, height=30, radius=8, font_size=8.5).pack(side='right', padx=(px(6), 0))
    PillButton(row, '编辑', lambda ci=i: edit_custom(ci), variant='secondary', width=56, height=30, radius=8, font_size=8.5).pack(side='right', padx=(px(8), 0))
    ToggleSwitch(row, en_c, _tog_c).pack(side='right', padx=(px(8), 0))
    mc.pack(side='left', fill='x', expand=True)
    if i < len(customs) - 1:
     frame(custom_list_body, C['line_soft'], height=1).pack(fill='x', pady=px(6))

  redraw_customs()
  switch_tab()

  def save_all():
   if read('harnesses.json') != cfg:
    messagebox.showerror('AgentHub','配置已被其他程序更改，请重新打开后编辑。',parent=dlg); return
   new_dis = [x for x in cfg.get('disabled', []) if x not in b_vars or not b_vars[x][0].get()]
   new_dis.extend(h for h,(en,_,_) in b_vars.items() if not en.get() and h not in disabled)
   new_ov = dict(overrides)
   for hid, (_, cv, defcmd) in b_vars.items():
    if not defcmd or cv.get() == overrides.get(hid, {}).get('command', ''): continue
    ov = dict(overrides.get(hid, {}))
    if cv.get().strip(): ov['command'] = cv.get().strip()
    else: ov.pop('command', None)
    if ov: new_ov[hid] = ov
    else: new_ov.pop(hid, None)
   merged = dict(cfg)
   for key, value in [('disabled',new_dis),('overrides',new_ov),('custom',customs)]:
    if value or key in cfg: merged[key] = value
   if merged != cfg: write('harnesses.json', merged)
   messagebox.showinfo('AgentHub', '已保存客户端配置，手机端刷新即可生效。', parent=dlg)
   dlg.destroy()

  PillButton(foot_bar, '保存配置并立即生效', save_all, variant='primary', width=164, height=38, radius=9).pack(side='right')
  PillButton(foot_bar, '取消', dlg.destroy, variant='white', width=86, height=38, radius=9).pack(side='right', padx=(0, px(10)))

 # ==================== PAGE 0: 服务概览 ====================
 def confirm_stop():
  if messagebox.askyesno('停止服务', '手机连接将中断，运行中的任务可能受影响。确认停止？', parent=win): stop()

 def change_service():
  if read('settings.json').get('running') and live(): confirm_stop()
  else: request_start()

 hero = card(home, pad_x=22, pad_y=18)
 hero_top = frame(hero)
 hero_top.pack(fill='x')
 action = PillButton(hero_top, '启动服务', change_service, variant='primary', width=106, height=36)
 action.pack(side='right', padx=(px(12), 0))
 hleft = frame(hero_top)
 hleft.pack(side='left', fill='x', expand=True)
 machine = text(hleft, alias.get(), 15, C['ink'], True)
 machine.pack(anchor='w')
 caption = text(hleft, '正在获取本机与手机通道状态…', 9.5, C['muted'])
 caption.pack(anchor='w', pady=(px(4), 0))

 frame(hero, C['line_soft'], height=1).pack(fill='x', pady=(px(14), px(12)))

 bridge_hdr = frame(hero)
 bridge_hdr.pack(fill='x', pady=(0, px(6)))
 text(bridge_hdr, '连接拓扑', 10, C['ink2'], True).pack(side='left')
 host_hint = text(bridge_hdr, '', 9, C['muted'], font_family=MONO)
 host_hint.pack(side='left', padx=(px(10), 0))

 testing = False; last_probe = ''; last_check = 0; probe_result = '等待检测'
 def probe():
  global testing, last_probe, last_check, probe_result
  host = active_host()
  if testing: return
  testing = True; probe_result = '检测中…'
  def finish(result):
   global testing, last_probe, last_check, probe_result
   testing = False; last_check = time.monotonic(); last_probe = host; probe_result = result
  worker(lambda: check_tunnel(host), finish)

 probe_button = PillButton(bridge_hdr, '重新检测', probe, variant='secondary', width=86, height=28, radius=7, font_size=8.5)
 probe_button.pack(side='right')

 bridge = BridgeDiagram(hero)
 bridge.pack(fill='x', pady=(px(4), px(6)))

 reason = stack(hero, '', 9, C['muted'], pad=(2, 0), wraplength=px(580))

 startup = card(home, pad_x=22, pad_y=16)
 autostart = tk.BooleanVar(value=runtime.login_state(migrate=True) == 'on')
 def toggle():
  runtime.set_login(autostart.get())
  if autostart.get() and runtime.login_state() == 'on' and read('settings.json').get('running'):
   supervise()

 login_hint = '登录后后台运行并常驻托盘。手动停止后需要再次点击启动服务。'
 auto_sw = toggle_row(startup, '登录 Windows 后自动启动', login_hint, autostart, toggle)

 frame(startup, C['line_soft'], height=1).pack(fill='x', pady=(px(10), px(8)))
 ev_row = frame(startup)
 ev_row.pack(fill='x')
 def repair_login():
  try:
   runtime.set_login(True)
  except OSError:
   messagebox.showerror('修复启动项', '无法写入 Windows 登录启动项，请检查当前账户权限。', parent=win)
   return
  update(reschedule=False)
 repair_btn = PillButton(ev_row, '修复启动项', repair_login, variant='secondary', width=92, height=28, radius=7, font_size=8.5)
 ev_col = frame(ev_row)
 ev_col.pack(side='left', fill='x', expand=True)
 evidence_line = text(ev_col, '本机证据：读取中…', 8.5, C['ink2'], wraplength=px(490))
 evidence_line.pack(anchor='w')
 event_reason_line = text(ev_col, '最近启停原因：未记录', 8.5, C['muted'], wraplength=px(490))
 event_reason_line.pack(anchor='w', pady=(px(2), 0))

 def describe_runtime_reason(raw_status, ev_doc):
  reason_map = {
   'manual_stop': '手动停止',
   'service_start': '正常启动',
   'uncaughtException': '服务异常退出',
   'SIGTERM': '系统信号停止',
   'SIGINT': '系统信号停止',
  }
  r_code = ''
  if isinstance(ev_doc, dict) and ev_doc.get('reason'):
   r_code = str(ev_doc.get('reason'))
  elif isinstance(raw_status, dict) and (raw_status.get('lastReason') or raw_status.get('reason')):
   r_code = str(raw_status.get('lastReason') or raw_status.get('reason'))
  if not r_code:
   return '未记录'
  return reason_map.get(r_code, r_code)

 # ==================== PAGE 1: 手机配对 ====================
 pair_wrap = frame(pair_page, C['bg'])
 pair_wrap.pack(fill='both', expand=True)

 left_col = frame(pair_wrap, C['bg'])
 left_col.pack(side='left', fill='both', expand=True, padx=(0, px(14)))
 opts_card = RoundedCard(left_col, radius=13, fill=C['card'], border=C['line'], shadow=True, pad_x=20, pad_y=18, parent_bg=C['bg'], fill_height=True)
 opts_card.pack(fill='both', expand=True)
 options = opts_card.body

 right_col = frame(pair_wrap, C['bg'], width=px(312))
 right_col.pack(side='right', fill='y')
 right_col.pack_propagate(False)
 qr_wrap = RoundedCard(right_col, radius=13, fill=C['card'], border=C['line'], shadow=True, pad_x=18, pad_y=18, parent_bg=C['bg'], fill_height=True)
 qr_wrap.pack(fill='both', expand=True)
 qr_card = qr_wrap.body

 stack(options, '电脑名称', 9.5, C['ink2'], True, pad=(0, 6))
 RoundedEntry(options, alias).pack(fill='x')

 stack(options, '连接方式', 9.5, C['ink2'], True, pad=(16, 6))

 def choose():
  host_fields.pack_forget(); peer_fields.pack_forget(); et_fields.pack_forget()
  if mode.get() == 'tunnel': host_fields.pack(fill='x', pady=(px(12), 0))
  elif mode.get() == 'tailscale': peer_fields.pack(fill='x', pady=(px(12), 0)); refresh()
  else: et_fields.pack(fill='x', pady=(px(12), 0))
  download_btn.set_style(state='disabled' if mode.get() == 'easytier' else 'normal')
  clear()

 SegmentedControl(options, list(route_names.items()), mode, choose).pack(fill='x')

 et_fields = frame(options)
 stack(et_fields, '免域名 P2P 直连，配对后支持局域网与外网自动打洞；如已在公网配置 Cloudflare 隧道，可切换到 Cloudflare 通道。', 8.5, C['muted'], pad=(2, 0), wraplength=px(270))

 host_fields = frame(options)
 stack(host_fields, 'Cloudflare 隧道域名', 9, C['muted'], pad=(0, 6))
 RoundedEntry(host_fields, tunnel_var, mono=True).pack(fill='x')

 peer_fields = frame(options)
 stack(peer_fields, '在线安卓手机', 9, C['muted'], pad=(0, 6))
 prow_ts = frame(peer_fields); prow_ts.pack(fill='x')
 peer = ttk.Combobox(prow_ts, state='readonly', font=(F, 10), width=14, style='AH.TCombobox')
 peer.pack(side='left', fill='x', expand=True)
 PillButton(prow_ts, '刷新', refresh, variant='secondary', width=66, height=32, radius=8).pack(side='left', padx=(px(8), 0))

 pair_buttons = frame(options)
 pair_buttons.pack(side='bottom', fill='x', pady=(px(18), 0))
 PillButton(pair_buttons, '生成配对码', lambda: offer(True), variant='primary', height=38, radius=9).pack(fill='x', pady=(0, px(8)))
 download_btn = PillButton(pair_buttons, '生成安装包下载码', lambda: offer(False), variant='secondary', height=36, radius=9)
 download_btn.pack(fill='x')

 stack(qr_card, '扫码连接', 11.5, C['ink'], True, pad=(0, 4))
 info = text(qr_card, '', 8.5, C['muted'], wraplength=px(268))
 info.pack(fill='x', pady=(0, px(12)))
 PillButton(qr_card, '复制当前码', copy, variant='secondary', height=36, radius=9).pack(side='bottom', fill='x')
 qr_box_outer = frame(qr_card, C['card_alt'], highlightbackground=C['line'], highlightthickness=1)
 qr_box_outer.pack(expand=True, fill='both', pady=(0, px(14)))
 box = tk.Label(qr_box_outer, bg=C['card_alt'], fg=C['dim'], font=(F, 10))
 box.pack(expand=True, fill='both', padx=px(8), pady=px(8))
 choose()

 # ==================== PAGE 2: 访问权限 ====================
 perm = card(permissions, pad_x=22, pad_y=18)
 stack(perm, '已配对手机权限', 12, C['ink'], True)
 stack(perm, '切换开关立即生效，无需重新配对。请仅向自己的手机开放必要权限。', 8.5, C['muted'], pad=(4, 14))

 perm_items = [
  (allow, '发送消息与新建会话', '允许手机新建会话、切换模型与思考强度并调用工具'),
  (allow_approve, '处理单次审批', '允许手机响应需要确认的工具审批或提问'),
  (allow_upload, '上传图片与文件', '允许手机将截图或文档上传到本机临时工作区'),
  (allow_collab, '查看协作任务摘要', '允许手机查看多设备协作任务进度'),
  (allow_artifacts, '读取已授权交付物', '允许手机查看与保存你在工具页主动发布的交付文件'),
 ]
 for idx_p, (var, lbl_t, desc_t) in enumerate(perm_items):
  toggle_row(perm, lbl_t, desc_t, var, sync_live_perms, divider=(idx_p < len(perm_items) - 1))

 danger_card = card(permissions, pad_x=22, pad_y=14, bottom=0)
 drow = frame(danger_card); drow.pack(fill='x')
 PillButton(drow, '撤销手机配对', revoke, variant='danger', width=124, height=34).pack(side='right', padx=(px(12), 0))
 dcol = frame(drow); dcol.pack(side='left', fill='x', expand=True)
 text(dcol, '断开已配对设备', 10, C['ink'], True).pack(anchor='w')
 text(dcol, '立即失效当前手机凭据并撤回已授权交付物，需要重新扫码配对。', 8.5, C['muted']).pack(anchor='w', pady=(px(2), 0))

 # ==================== PAGE 3: 工具管理 ====================
 def open_service_log():
  target = DATA / 'service.log'
  os.startfile(target if target.exists() else DATA)

 tool_specs = [
  ('AI', C['accent_soft'], C['accent'], '本机客户端', '启用或禁用 Codex、Pi、Antigravity，或添加自定义 CLI / ACP 客户端。', '管理客户端', open_harness_manager),
  ('FILE', C['ok_bg'], C['ok'], '任务交付物', '将报告、图片或 PDF 绑定到指定任务供手机下载，或随时收回授权。', '管理交付物', open_artifact_manager),
  ('LOG', C['btn_bg'], C['ink2'], '运行记录', '打开本机服务启动、连接与异常日志，便于排查网络或启动问题。', '查看日志', open_service_log),
 ]
 for tag_t, tag_bg, tag_fg, title_, desc, cta, fn in tool_specs:
  g = card(tools_page, pad_x=20, pad_y=16)
  row = frame(g); row.pack(fill='x')
  PillButton(row, cta, fn, variant='secondary', width=104, height=34).pack(side='right', padx=(px(12), 0))
  ic = tk.Canvas(row, width=px(42), height=px(42), bg=C['card'], highlightthickness=0, bd=0)
  ic_im = keep_img(_rounded_box_img(px(42), px(42), px(10), tag_bg, None, 0, C['card'], shadow=False))
  ic.create_image(0, 0, image=ic_im, anchor='nw')
  ic.create_text(px(21), px(21), text=tag_t, fill=tag_fg, font=(MONO, 9, 'bold'))
  ic.pack(side='left', padx=(0, px(14)))
  col = frame(row); col.pack(side='left', fill='x', expand=True)
  text(col, title_, 11, C['ink'], True).pack(anchor='w')
  text(col, desc, 9, C['muted'], wraplength=px(420)).pack(anchor='w', pady=(px(3), 0))

 # ==================== LIVE STATUS LOOP ====================
 update_after_id = None
 def update(reschedule=True):
  global update_after_id
  try:
   login = runtime.login_state()
   warning = {'invalid':'登录启动项路径失效，可点击下方「修复启动项」或重新开启自动启动。', 'error':'无法读取登录启动项，请检查 Windows 权限。', 'disabled':'Windows 已禁用启动项，请在任务管理器中启用 AgentHub。'}.get(login)
   auto_sw.description.config(text=warning or login_hint, fg=C['err'] if warning else C['muted'])
   reg_auto = login == 'on'
   if bool(autostart.get()) != reg_auto:
    autostart.set(reg_auto); auto_sw.sync()
   if login == 'invalid':
    if not repair_btn.winfo_manager():
     repair_btn.pack(side='right', padx=(px(10), 0))
   else:
    if repair_btn.winfo_manager():
     repair_btn.pack_forget()
   raw_status = read('status.json')
   ev_doc = read('runtime-event.json')
   s = live(); p = read('paired.json')
   enabled = read('settings.json').get('running')
   machine.config(text=read('alias.json').get('name', '电脑')[:24])
   kind = p.get('mode', 'tailscale') if p else ''
   route = route_names.get(kind, '未配置通道')

   local_val = '运行中' if s else ('正在启动…' if enabled else '已停止')
   local_tone = 'ok' if s else ('warn' if enabled else 'muted')

   paired_val = ('已配对 · 可发送' if p.get('control') else '已配对 · 只读') if p else '未配对'
   paired_tone = 'ok' if (p and s) else ('muted' if not p else 'warn')

   msg = '等待连接'; tip = '请在「手机配对」中选择连接方式并生成二维码。'; ok = False; r_tone = 'muted'
   host_shown = ''
   if not s:
    tip = '点击右上角「启动服务」后，手机才能连接这台电脑。'
    r_tone = 'muted'
   elif kind == 'tunnel':
    host = active_host()
    host_shown = host
    if host != last_probe or time.monotonic() - last_check > 60: probe()
    msg = probe_result if host == last_probe and not testing else '检测中…'
    ok = (msg == '入口可达')
    r_tone = 'ok' if ok else ('warn' if testing else 'err')
    tip = 'Cloudflare 公网入口响应正常，手机可直接沿用原配对连接。' if ok else ('正在向公网入口发送免凭据连通检测…' if testing else '本机服务正常，但 Cloudflare 公网入口未连通。请检查 cloudflared 与网络，无需重新配对。')
   elif kind == 'easytier':
    et = s.get('easytier') or {}; ok = bool(et.get('nodeConnected'))
    msg = '节点已连接' if ok else '等待节点'
    r_tone = 'ok' if ok else 'warn'
    tip = 'EasyTier 发现节点已连通，手机可在局域网或外网直连本机。' if ok else '正在连接 EasyTier 发现节点，请稍候或检查本机网络。'
   elif kind == 'tailscale':
    ok = bool(s.get('ip')); host_shown = s.get('ip', '')
    msg = '私网就绪' if ok else '未连接'
    r_tone = 'ok' if ok else 'warn'
    tip = 'Tailscale 私网地址已就绪，请确认手机端也开启 Tailscale。' if ok else '未检测到在线 Tailscale 私网地址。'

   host_hint.config(text=host_shown)
   action.set_style(text='停止服务' if s else ('重试启动' if enabled else '启动服务'), variant='white' if s else 'primary')
   probe_button.set_style(state='normal' if s and kind == 'tunnel' and not testing else 'disabled')

   bridge.set_state(
    [
     ('本机服务', local_val, local_tone),
     (route, msg, r_tone),
     ('手机配对', paired_val, paired_tone if ok or not p else 'warn'),
    ],
    ok,
    r_tone,
   )
   reason.config(text=tip, fg=C['err'] if r_tone == 'err' else C['muted'])

   login_labels = {'on': '已开启', 'off': '未开启', 'disabled': '已被系统禁用', 'invalid': '路径已失效', 'error': '读取受限'}
   if s and s.get('at'):
    hb_age = max(0, int((time.time() * 1000 - float(s.get('at', 0))) // 1000))
    hb_txt = f'运行中（心跳 {hb_age}s 前）'
   elif enabled:
    hb_txt = '正在启动…'
   else:
    hb_txt = '已停止（无心跳）'
   evidence_line.config(
    text=f"登录启动项：{login_labels.get(login, '未知')}  ·  服务心跳：{hb_txt}  ·  入口：{route}（{msg}）  ·  配对：{paired_val}"
   )
   event_reason_line.config(
    text=f"最近启停原因：{describe_runtime_reason(raw_status, ev_doc)}"
   )

   if ok:
    badge.set('通道就绪', 'ok')
    caption.config(text='本机服务与手机连接通道均已就绪，关闭窗口不会中断服务')
   elif s:
    badge.set('通道异常' if r_tone == 'err' else '检查连接', 'err' if r_tone == 'err' else 'warn')
    caption.config(text='本机服务运行中，请留意下方连接拓扑中的通道状态')
   else:
    badge.set('服务未启动', 'muted')
    caption.config(text='服务当前未运行，点击右侧按钮启动后台服务')

   if box.until:
    if box.until <= time.time() * 1000 or (box.pair and not read('invite.json')):
     paired = box.pair and bool(p) and not read('invite.json')
     clear()
     if paired: info.config(text='配对成功，现在可以在手机上打开会话。')
    elif not box.pair and not getattr(box, 'tunnel', False) and s.get('download'):
     box.config(image=box.img, text='')
     info.config(text='请用手机相机扫码下载安装包。')
  except (OSError, ValueError):
   badge.set('正在同步', 'muted')
  finally:
   if reschedule:
    if update_after_id is not None:
     try: win.after_cancel(update_after_id)
     except Exception: pass
    update_after_id = win.after(1200, update)

 show(0); pump(); update()
 def update_phone():
  show(1)
  if mode.get() == 'tunnel' and active_host():
   offer(False, download_host=active_host())
  elif mode.get() == 'tailscale':
   def begin_download(phones):
    if p_init.get('peer') in phones:
     peer['values'] = phones; peer.set(p_init['peer']); handle(lambda: offer(False))()
   worker(lambda: network()[1], begin_download)
 def poll_panel():
  try:
   req = read('panel-update.json')
   if req:
    remove('panel-update.json')
    if time.time() - req.get('at', 0) < 30: handle(update_phone)()
  finally:
   win.after(500, poll_panel)
 poll_panel()
 if '--update-phone' in sys.argv: handle(update_phone)()
 elif not live() and read('settings.json').get('running', True):
  request_start()
 try: win.mainloop()
 finally: runtime.kernel.CloseHandle(panel_handle)
