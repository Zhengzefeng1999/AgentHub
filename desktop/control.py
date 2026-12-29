"""Local console. Supports EasyTier P2P (no Cloudflare/domain/VPN), Cloudflare Tunnel, and Tailscale modes."""
from pathlib import Path
import base64, datetime as dt, os, re, subprocess as sp, sys, json, secrets, hashlib, time, winreg
import tkinter as tk
from tkinter import filedialog,messagebox,ttk
import qrcode
from PIL import ImageTk
from cryptography import x509
from cryptography.hazmat.primitives import hashes,serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID
import ipaddress,ctypes

ROOT=Path(__file__).resolve().parent
DATA=Path(os.environ['AGENTHUB_HOME'])
RUN=r'Software\Microsoft\Windows\CurrentVersion\Run'

def write(name,obj):
 f=DATA/name
 tmp=f.with_suffix('.'+secrets.token_hex(8))
 tmp.write_text(json.dumps(obj),encoding='utf8')
 os.replace(tmp,f)

def read(name):
 try:return json.loads((DATA/name).read_text(encoding='utf-8-sig'))
 except FileNotFoundError:return {}

def remove(name):(DATA/name).unlink(missing_ok=True)

def apk_version():
 try:return json.loads((ROOT.parent/'dist/version.json').read_text(encoding='utf-8-sig')).get('version','0.12.2')
 except Exception:return '0.12.2'

DEFAULT_ET_NODES=['tcp://etpub01.665000.xyz:11010','tcp://etpub02.665000.xyz:11010']
DEFAULT_ET_PORT=43729

def easytier_cfg():
 c=read('easytier.json')
 if isinstance(c,dict) and re.match(r'^et_[0-9a-f]{12,24}$',str(c.get('id',''))) and len(str(c.get('networkName','')))>=8 and len(str(c.get('networkSecret','')))>=16:
  nodes=[str(x).strip() for x in (c.get('nodes') or []) if re.match(r'^(tcp|udp|wg|ws|wss)://[A-Za-z0-9.\[\]:-]{1,180}:[0-9]{1,5}$',str(x).strip())]
  return {'id':c['id'],'networkName':c['networkName'],'networkSecret':c['networkSecret'],'nodes':nodes or list(DEFAULT_ET_NODES),'enabled':c.get('enabled',True) is not False}
 created={'id':'et_'+secrets.token_hex(8),'networkName':'ah-'+secrets.token_hex(12),'networkSecret':base64.urlsafe_b64encode(secrets.token_bytes(24)).decode('ascii').rstrip('='),'nodes':list(DEFAULT_ET_NODES),'enabled':True}
 write('easytier.json',created)
 return created

def easytier_cert_fp():
 crt=DATA/'et.crt'
 keyfile=DATA/'et.key'
 if crt.exists() and keyfile.exists():
  c=x509.load_pem_x509_certificate(crt.read_bytes())
  return c.fingerprint(hashes.SHA256()).hex()
 key=rsa.generate_private_key(public_exponent=65537,key_size=2048)
 now=dt.datetime.now(dt.timezone.utc)
 name=x509.Name([x509.NameAttribute(NameOID.COMMON_NAME,'AgentHub-EasyTier')])
 c=(x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key()).serial_number(x509.random_serial_number()).not_valid_before(now-dt.timedelta(minutes=15)).not_valid_after(now+dt.timedelta(days=1825)).add_extension(x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address('127.0.0.1'))]),critical=False).sign(key,hashes.SHA256()))
 suf=secrets.token_hex(6)
 tk=DATA/f'et.key.{suf}.tmp'
 tc=DATA/f'et.crt.{suf}.tmp'
 tk.write_bytes(key.private_bytes(serialization.Encoding.PEM,serialization.PrivateFormat.PKCS8,serialization.NoEncryption()))
 tc.write_bytes(c.public_bytes(serialization.Encoding.PEM))
 os.replace(tk,keyfile)
 os.replace(tc,crt)
 return c.fingerprint(hashes.SHA256()).hex()

def encode_ah3(cfg,fp,secret):
 payload={'v':3,'id':cfg['id'],'net':cfg['networkName'],'key':cfg['networkSecret'],'port':DEFAULT_ET_PORT,'fp':fp.lower(),'nodes':cfg['nodes'],'sec':secret.lower()}
 raw=json.dumps(payload,separators=(',',':')).encode('utf8')
 return 'AH3-'+base64.urlsafe_b64encode(raw).decode('ascii').rstrip('=')

def detect_tunnel_host():
 saved=read('tunnel.json').get('host','').strip()
 if saved:return saved
 for p in [Path.home()/'.cloudflared/config.yml', Path(r'C:\ProgramData\cloudflared\config.yml')]:
  try:
   lines=p.read_text(encoding='utf8').splitlines()
   last_host=''
   for ln in lines:
    m1=re.search(r'hostname:\s*([A-Za-z0-9.-]+)',ln)
    if m1:last_host=m1.group(1).strip()
    if re.search(r'service:\s*http://(?:127\.0\.0\.1|localhost):43728\b',ln) and last_host:
     return last_host
  except Exception:pass
 return ''

def cert(ip):
 crt=DATA/'host.crt'
 keyfile=DATA/'host.key'
 if crt.exists():
  c=x509.load_pem_x509_certificate(crt.read_bytes())
  if ipaddress.ip_address(ip) in c.extensions.get_extension_for_class(x509.SubjectAlternativeName).value.get_values_for_type(x509.IPAddress):
   return c.fingerprint(hashes.SHA256()).hex()
  raise RuntimeError('Tailscale 地址已更改。请停止服务，重新配置证书并重新配对。')
 key=rsa.generate_private_key(public_exponent=65537,key_size=2048)
 now=dt.datetime.now(dt.timezone.utc)
 name=x509.Name([x509.NameAttribute(NameOID.COMMON_NAME,'AgentHub')])
 c=(x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key()).serial_number(x509.random_serial_number()).not_valid_before(now-dt.timedelta(minutes=15)).not_valid_after(now+dt.timedelta(days=1825)).add_extension(x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address(ip))]),critical=False).sign(key,hashes.SHA256()))
 keyfile.write_bytes(key.private_bytes(serialization.Encoding.PEM,serialization.PrivateFormat.PKCS8,serialization.NoEncryption()))
 crt.write_bytes(c.public_bytes(serialization.Encoding.PEM))
 return c.fingerprint(hashes.SHA256()).hex()

def network():
 try:
  n=json.loads(sp.check_output(['tailscale','status','--json'],creationflags=sp.CREATE_NO_WINDOW,timeout=6))
  if n.get('BackendState')!='Running':return '',[]
  def ip(row):return next(a for a in row['TailscaleIPs'] if ':' not in a)
  return ip(n['Self']),[ip(p) for p in n['Peer'].values() if p.get('OS','').lower()=='android' and p.get('Online')]
 except Exception:
  return '',[]

def live():
 s=read('status.json')
 return s if time.time()*1000-s.get('at',0)<13000 and s.get('state')=='running' else {}

def start():
 ip,_=network()
 if ip:
  try:cert(ip)
  except Exception:pass
 host=detect_tunnel_host()
 if host:write('tunnel.json',{'host':host})
 write('settings.json',{'running':True})
 if not live():
  err_log=open(DATA/'service-stderr.log','a',encoding='utf8')
  try:
   sp.Popen(['node',str(ROOT/'service.mjs')],cwd=ROOT,stdin=sp.DEVNULL,stdout=sp.DEVNULL,stderr=err_log,creationflags=sp.CREATE_NO_WINDOW|sp.CREATE_NEW_PROCESS_GROUP)
  finally:
   err_log.close()

if __name__!='__main__':pass
elif '--start' in sys.argv:
 try:start()
 except Exception:sys.exit(1)
else:
 ctypes.windll.user32.SetProcessDPIAware()
 win=tk.Tk();win.title('AgentHub  ·  电脑端');win.configure(bg='#f4f6fa')
 F='Microsoft YaHei UI'
 panel=tk.Frame(win,bg='#f4f6fa',padx=24,pady=16);panel.pack()
 def label(text,size=10,bold=False,color='#263447'):
  w=tk.Label(panel,text=text,font=(F,size,'bold' if bold else 'normal'),bg='#f4f6fa',fg=color,justify='left',anchor='w')
  w.pack(fill='x',pady=2);return w

 label(f'AgentHub    /    电脑端    {apk_version()}',16,True)
 status=label('正在读取状态',10,True,'#23624e')

 label('本机显示名称',10)
 alias=tk.StringVar(value=read('alias.json').get('name','笔记本'))
 tk.Entry(panel,textvariable=alias,font=(F,10),width=36).pack(fill='x',pady=(0,4))

 mode=tk.StringVar(value='easytier' if (ROOT/'easytier/easytier-core.exe').is_file() else ('tunnel' if detect_tunnel_host() else 'tailscale'))
 mrow=tk.Frame(panel,bg='#f4f6fa');mrow.pack(fill='x',pady=3)
 tk.Radiobutton(mrow,text='EasyTier P2P 直连（免域名推荐）',variable=mode,value='easytier',bg='#f4f6fa',font=(F,10)).pack(side='left')
 tk.Radiobutton(mrow,text='Cloudflare 隧道',variable=mode,value='tunnel',bg='#f4f6fa',font=(F,10)).pack(side='left',padx=(8,0))
 tk.Radiobutton(mrow,text='Tailscale 私网',variable=mode,value='tailscale',bg='#f4f6fa',font=(F,10)).pack(side='left',padx=(8,0))

 label('Cloudflare 隧道域名（指向本机 127.0.0.1:43728）',9,color='#526074')
 tunnel_var=tk.StringVar(value=detect_tunnel_host())
 tk.Entry(panel,textvariable=tunnel_var,font=(F,10),width=36).pack(fill='x',pady=(0,4))

 label('Tailscale 在线安卓手机（仅 Tailscale 模式需要）',9,color='#526074')
 peer=ttk.Combobox(panel,state='readonly',font=(F,10));peer.pack(fill='x')

 def refresh():
  _,phones=network()
  peer['values']=phones
  peer.set(phones[0] if len(phones)==1 else '')
  if mode.get()=='tailscale' and not phones:
   raise RuntimeError('没有找到在线安卓设备。请打开手机 Tailscale 后刷新，或改用 Cloudflare 隧道模式。')

 def handle(fn):
  def go():
   try:fn()
   except Exception as e:messagebox.showerror('AgentHub',str(e) if isinstance(e,RuntimeError) else '操作未完成，请确认 Node、隧道或服务状态。')
  return go

 def row(*actions):
  r=tk.Frame(panel,bg='#f4f6fa');r.pack(fill='x',pady=5)
  for text,fn in actions:tk.Button(r,text=text,command=handle(fn),font=(F,10),padx=10,pady=5,relief='flat',bg='#e2e8f4',fg='#192d53').pack(side='left',padx=2,expand=True,fill='x')

 def revoke():
  # F04: Run the exact same revocation cleanup as /forget (revoke artifacts, invalidate interactions/uploads/links) before deleting paired.json!
  p=read('paired.json')
  pid=(p.get('pairId') or (str(p.get('hash',''))[:16])) if isinstance(p,dict) and p else ''
  if pid:
   try:sp.run(['node',str(ROOT/'artifact-cli.mjs'),'revoke-pair','--pairId',pid],capture_output=True,timeout=10,creationflags=sp.CREATE_NO_WINDOW)
   except Exception:pass
  if isinstance(p,dict) and p.get('mode')=='easytier':
   cur_et=easytier_cfg()
   cur_et['networkName']='ah-'+secrets.token_hex(12)
   cur_et['networkSecret']=base64.urlsafe_b64encode(secrets.token_bytes(24)).decode('ascii').rstrip('=')
   write('easytier.json',cur_et)
  for n in ['invite.json','download.json','paired.json']:remove(n)
  clear()

 def stop():
  write('settings.json',{'running':False});remove('download.json');remove('invite.json');clear()

 row(('启动服务',start),('管理 Harness',lambda:open_harness_manager()),('管理交付物',lambda:open_artifact_manager()),('停止服务',stop))

 p_init=read('paired.json')
 allow=tk.BooleanVar(value=bool(p_init.get('control',True)) if p_init else True)
 allow_approve=tk.BooleanVar(value=bool(p_init.get('approve',False)))
 allow_upload=tk.BooleanVar(value=bool(p_init.get('upload',False)))
 allow_collab=tk.BooleanVar(value=bool(p_init.get('collab',False)))
 allow_artifacts=tk.BooleanVar(value=bool(p_init.get('artifacts',False)))
 def sync_live_perms():
  p=read('paired.json')
  if not p:return
  p['control']=bool(allow.get())
  p['approve']=bool(allow_approve.get())
  p['upload']=bool(allow_upload.get())
  p['collab']=bool(allow_collab.get())
  p['artifacts']=bool(allow_artifacts.get())
  write('paired.json',p)
 tk.Checkbutton(panel,variable=allow,command=handle(sync_live_perms),text='允许新建会话、选模型和发送消息（可调用工具）',bg='#f4f6fa',font=(F,10)).pack(anchor='w')
 tk.Checkbutton(panel,variable=allow_approve,command=handle(sync_live_perms),text='允许本配对处理手机审批（默认关闭，仅限单次授权）',bg='#f4f6fa',font=(F,10)).pack(anchor='w')
 tk.Checkbutton(panel,variable=allow_upload,command=handle(sync_live_perms),text='允许手机上传图片与文件到本机临时区（默认关闭）',bg='#f4f6fa',font=(F,10)).pack(anchor='w')
 tk.Checkbutton(panel,variable=allow_collab,command=handle(sync_live_perms),text='允许手机查看本机协作任务摘要（默认关闭，只读）',bg='#f4f6fa',font=(F,10)).pack(anchor='w')
 tk.Checkbutton(panel,variable=allow_artifacts,command=handle(sync_live_perms),text='允许手机读取和下载授权交付物（默认关闭）',bg='#f4f6fa',font=(F,10)).pack(anchor='w')
 label('提示：以上权限对已配对手机实时生效，无需重新扫码；手机可在「设备」页一键更新。',9,color='#475569')

 def offer(pair):
  if not live():raise RuntimeError('请先点击「启动服务」并等待显示服务在线。')
  expires=int((time.time()+300)*1000)
  secret=secrets.token_hex(32)
  sel_mode=mode.get()
  use_easytier=sel_mode=='easytier'
  use_tunnel=sel_mode=='tunnel'
  if use_easytier:
   if not pair:
    raise RuntimeError('EasyTier P2P 直连请先安装 APK（可切换到 Cloudflare/Tailscale 或直接传输 dist/AgentHub.apk），配对后即可在 App 内一键 OTA 更新。')
   if not (ROOT/'easytier/easytier-core.exe').is_file():
    raise RuntimeError('未找到 desktop/easytier/easytier-core.exe，请先安装完整 0.9.0 桌面端包。')
   name=alias.get().strip()[:24] or '电脑'
   if read('paired.json') and not messagebox.askyesno('更换配对','本机已配对。新手机完成连接后，原配对将失效。是否继续？'):return
   if allow.get() and not messagebox.askyesno('开启发送','手机可新建会话、切换模型和思考强度并发送消息，可能消耗额度及调用工具。确认授权？'):return
   write('alias.json',{'name':name})
   st_live=live()
   et_info=st_live.get('easytier') if isinstance(st_live,dict) else {}
   fp=str((et_info or {}).get('certSha256','')).lower()
   if not re.match(r'^[a-f0-9]{64}$',fp):
    raise RuntimeError('EasyTier 本地 TLS 通道尚未就绪，请等待 4 秒后重试或重启服务。')
   et_cfg=easytier_cfg()
   value=encode_ah3(et_cfg,fp,secret)
   write('invite.json',{'mode':'easytier','peer':'easytier','name':name,'control':allow.get(),'approve':allow_approve.get(),'upload':allow_upload.get(),'collab':allow_collab.get(),'artifacts':allow_artifacts.get(),'expires':expires,'hash':hashlib.sha256(secret.encode()).hexdigest()})
  elif use_tunnel:
   host=tunnel_var.get().strip().lower().replace('https://','').replace('http://','').strip('/')
   if not re.match(r'^[a-z0-9](?:[a-z0-9.-]{1,120})[a-z0-9]$',host) or '.' not in host:
    raise RuntimeError('请先填写有效的 Cloudflare 隧道域名（如 hub.example.com）。')
   write('tunnel.json',{'host':host})
   if pair:
    name=alias.get().strip()[:24] or '电脑'
    if read('paired.json') and not messagebox.askyesno('更换配对','本机已配对。新手机完成连接后，原配对将失效。是否继续？'):return
    if allow.get() and not messagebox.askyesno('开启发送','手机可新建会话、切换模型和思考强度并发送消息，可能消耗额度及调用工具。确认授权？'):return
    write('alias.json',{'name':name})
    value='AH2-'+host+'-'+secret
    write('invite.json',{'mode':'tunnel','peer':'tunnel','name':name,'control':allow.get(),'approve':allow_approve.get(),'upload':allow_upload.get(),'collab':allow_collab.get(),'artifacts':allow_artifacts.get(),'expires':expires,'hash':hashlib.sha256(secret.encode()).hexdigest()})
   else:
    if not (ROOT.parent/'dist/AgentHub.apk').is_file():raise RuntimeError('尚未生成 APK。')
    write('download.json',{'expires':expires,'secret':secret,'peer':'tunnel'})
    value='https://'+host+'/dl/'+secret+'/AgentHub.apk'
  else:
   if not peer.get():raise RuntimeError('请先选择 Tailscale 在线安卓手机。')
   ip,peers=network()
   if not ip or peer.get() not in peers:raise RuntimeError('手机 Tailscale 不在线，请刷新或改用 EasyTier / Cloudflare 模式。')
   if pair:
    name=alias.get().strip()[:24] or '电脑'
    if read('paired.json') and not messagebox.askyesno('更换配对','本机已配对。新手机完成连接后，原配对将失效。是否继续？'):return
    if allow.get() and not messagebox.askyesno('开启发送','手机可新建会话、切换模型和思考强度并发送消息，可能消耗额度及调用工具。确认授权？'):return
    write('alias.json',{'name':name})
    value='AH1-'+ip+'-'+cert(ip)+'-'+secret
    write('invite.json',{'mode':'tailscale','peer':peer.get(),'name':name,'control':allow.get(),'approve':allow_approve.get(),'upload':allow_upload.get(),'collab':allow_collab.get(),'artifacts':allow_artifacts.get(),'expires':expires,'hash':hashlib.sha256(secret.encode()).hexdigest()})
   else:
    if not (ROOT.parent/'dist/AgentHub.apk').is_file():raise RuntimeError('尚未生成 APK。')
    write('download.json',{'expires':expires,'secret':secret,'peer':peer.get()})
    value='http://'+ip+':43727/'+secret+'/AgentHub.apk'

  qr=qrcode.QRCode(box_size=3 if (use_easytier and win.winfo_screenheight()<900) else 4,border=4);qr.add_data(value);qr.make(fit=True)
  box.img=ImageTk.PhotoImage(qr.make_image().convert('RGB'))
  box.config(image=box.img if (pair or use_tunnel) else '')
  box.until=expires;box.pair=pair;box.value=value;box.tunnel=(use_tunnel or use_easytier)
  mode_label='EasyTier P2P 直连' if use_easytier else ('Cloudflare 隧道' if use_tunnel else 'Tailscale')
  info.config(text=('用 AgentHub 内的扫码功能配对（'+mode_label+'）') if pair else (f'手机相机扫码直接下载 {apk_version()} APK' if use_tunnel else '等待下载入口开启…'))

 def clear():
  box.config(image='');box.until=0;box.value='';info.config(text='二维码仅在本机显示，5 分钟内有效。')

 def copy():
  if getattr(box,'value','') and messagebox.askyesno('复制','链接包含临时凭据，仅用于本人设备。确认复制？'):
   win.clipboard_clear();win.clipboard_append(box.value)

 row(('① 下载安装包',lambda:offer(False)),('② 生成配对码',lambda:offer(True)))
 box=tk.Label(panel,bg='#f4f6fa');box.pack()
 info=label('',10,True,'#2657ad');clear()
 row(('复制当前码',copy),('刷新手机',refresh),('撤销配对',revoke))

 BUILTIN_IDS=[
  ('Codex','Codex','codex'),
  ('Antigravity','Antigravity','agy'),
  ('Pi','Pi Web',''),
  ('ClaudeCode','Claude Code','claude'),
  ('OpenCode','OpenCode','opencode'),
  ('DeepSeek','DeepSeek (dsh)','dsh')
 ]
 PRESETS={
  'Kimi Code (ACP)':{'id':'KimiCode','name':'Kimi Code','short':'KM','color':'#4F46E5','desc':'ACP 原生直连','protocol':'acp','command':'kimi','args':['acp'],'resumeFlag':'','modelFlag':'','effortFlag':'','promptMode':'arg','useProxy':False,'enabled':True},
  'Zcode (CLI)':{'id':'Zcode','name':'Zcode','short':'ZC','color':'#0284C7','desc':'CLI 流式直连','protocol':'cli','command':'zcode','args':['-p'],'resumeFlag':'--resume','modelFlag':'--model','effortFlag':'','promptMode':'arg','useProxy':False,'enabled':True},
  'Gemini CLI (ACP)':{'id':'GeminiCLI','name':'Gemini CLI','short':'GM','color':'#0369A1','desc':'ACP 原生直连','protocol':'acp','command':'gemini','args':['--experimental-acp'],'resumeFlag':'','modelFlag':'','effortFlag':'','promptMode':'arg','useProxy':True,'enabled':True},
  '通用命令行 CLI':{'id':'CustomCLI','name':'自定义 CLI','short':'CL','color':'#334155','desc':'CLI 流式直连','protocol':'cli','command':'','args':[],'resumeFlag':'','modelFlag':'','effortFlag':'','promptMode':'stdin','useProxy':False,'enabled':True}
 }

 def open_artifact_manager():
  if not read('paired.json'):
   raise RuntimeError('当前尚未配对手机，请先完成配对后再发布交付物。')
  dlg=tk.Toplevel(win);dlg.title('管理已授权交付物（MD / TXT / PNG / JPEG / PDF）');dlg.configure(bg='#f4f6fa')
  dlg.transient(win);dlg.grab_set()
  wrap=tk.Frame(dlg,bg='#f4f6fa',padx=18,pady=14);wrap.pack(fill='both',expand=True)
  tk.Label(wrap,text='F03：必须绑定到当前配对的真实任务，手机端即使关闭协作权限也能在对应任务直接查看与保存。',font=(F,9),bg='#f4f6fa',fg='#475569',anchor='w').pack(fill='x',pady=(0,6))
  scope_lbl=tk.Label(wrap,text='正在读取当前配对任务与可见范围…',font=(F,9,'bold'),bg='#f4f6fa',fg='#1e293b',anchor='w')
  scope_lbl.pack(fill='x',pady=(0,6))
  trow=tk.Frame(wrap,bg='#f4f6fa');trow.pack(fill='x',pady=(0,8))
  tk.Label(trow,text='目标任务：',font=(F,9),bg='#f4f6fa').pack(side='left')
  task_var=tk.StringVar(value='')
  task_combo=ttk.Combobox(trow,textvariable=task_var,state='readonly',width=58,font=(F,9))
  task_combo.pack(side='left',fill='x',expand=True,padx=(4,0))
  lb=tk.Listbox(wrap,height=10,width=76,font=(F,9),activestyle='none');lb.pack(fill='both',expand=True,pady=(0,8))
  items_state=[]
  tasks_state=[]

  def run_cli(*cli_args):
   p=sp.run(['node',str(ROOT/'artifact-cli.mjs'),*cli_args],capture_output=True,text=True,encoding='utf8',creationflags=sp.CREATE_NO_WINDOW)
   raw=(p.stdout or p.stderr or '').strip()
   try:return p.returncode,json.loads(raw)
   except Exception:return p.returncode,{'error':raw or 'failed'}

  def selected_task():
   idx=task_combo.current()
   if idx<0 or idx>=len(tasks_state):return None
   return tasks_state[idx]

  def reload_list():
   tasks_state.clear()
   rc_t,tdata=run_cli('tasks')
   if rc_t==0 and isinstance(tdata.get('tasks'),list):
    for t in tdata['tasks']:tasks_state.append(t)
    vals=[f"{t.get('title','未命名')} · {t.get('kind','')} · {t.get('workspace') or '无项目'} · {t.get('status','')} ({t.get('taskId','')[:8]})" for t in tasks_state]
    task_combo['values']=vals
    if vals and task_combo.current()<0:task_combo.current(0)
    proj_list=tdata.get('allowedProjects') or []
    perm_txt='手机可读交付物：已开启' if tdata.get('artifactsAllowed') else '手机可读交付物：未开启（请在主面板勾选）'
    scope_txt=f"项目限制：{', '.join(proj_list)}" if proj_list else '项目限制：全部已授权项目'
    scope_lbl.config(text=f"{perm_txt}  |  {scope_txt}")

   items_state.clear();lb.delete(0,'end')
   rc,data=run_cli('list')
   if rc==0 and isinstance(data.get('items'),list):
    for a in data['items']:
     items_state.append(a)
     sz=f"{a.get('size',0)/1024:.1f} KB" if a.get('size',0)<1048576 else f"{a.get('size',0)/1048576:.2f} MB"
     tid=a.get('taskId') or a.get('collabId') or '【未绑定任务】'
     proj=a.get('project') or '无项目'
     lb.insert('end',f"[{a.get('source','manual')}] {a.get('displayName','')} · {sz} · 任务:{tid[:12]} · 项目:{proj} · v{a.get('version',1)}")

  def add_file():
   tk_obj=selected_task()
   if not tk_obj:
    messagebox.showerror('AgentHub','请先选择一个真实任务（或先从手机发起一条任务）再发布交付物，避免手机端无法定位。',parent=dlg);return
   fp=filedialog.askopenfilename(parent=dlg,title='选择要授权给手机查看/保存的交付文件',filetypes=[('支持的文件','*.md;*.markdown;*.txt;*.png;*.jpg;*.jpeg;*.pdf')])
   if not fp:return
   cmd_args=['publish','--file',fp,'--source','manual','--taskId',tk_obj.get('taskId',''),'--strict']
   if tk_obj.get('workspace'):cmd_args+=['--project',tk_obj.get('workspace','')]
   rc,data=run_cli(*cmd_args)
   if rc!=0:
    err=data.get('error','failed')
    msg='文本包含敏感内容（密钥/私网地址/本地用户路径），已阻止发布，请脱敏后重试。' if err=='redactionRequired' else ('当前配对限定了项目范围，该任务项目不在允许范围内或未标明项目。' if err=='projectOutOfScope' else f'发布失败：{err}')
    messagebox.showerror('AgentHub',msg,parent=dlg);return
   reload_list()

  def rebind_sel():
   sel=lb.curselection()
   tk_obj=selected_task()
   if not sel or not tk_obj:
    messagebox.showerror('AgentHub','请同时选中下方一条交付物和上方目标任务。',parent=dlg);return
   art=items_state[sel[0]]
   cmd_args=['rebind','--id',art.get('artifactId',''),'--taskId',tk_obj.get('taskId','')]
   if tk_obj.get('workspace'):cmd_args+=['--project',tk_obj.get('workspace','')]
   rc,data=run_cli(*cmd_args)
   if rc!=0:
    messagebox.showerror('AgentHub',f"重新绑定失败：{data.get('error','failed')}",parent=dlg);return
   reload_list()

  def revoke_sel():
   sel=lb.curselection()
   if not sel:return
   art=items_state[sel[0]]
   if not messagebox.askyesno('撤回交付物',f"确认撤回「{art.get('displayName','')}」？手机端将无法继续预览或下载。",parent=dlg):return
   run_cli('revoke','--id',art.get('artifactId',''))
   reload_list()

  brow=tk.Frame(wrap,bg='#f4f6fa');brow.pack(fill='x')
  tk.Button(brow,text='＋ 发布到选中任务',command=add_file,font=(F,9),bg='#dbeafe',fg='#1d4ed8',relief='flat',padx=10,pady=5).pack(side='left',padx=(0,6))
  tk.Button(brow,text='重绑到选中任务',command=rebind_sel,font=(F,9),bg='#e0e7ff',fg='#3730a3',relief='flat',padx=10,pady=5).pack(side='left',padx=(0,6))
  tk.Button(brow,text='撤回选中文件',command=revoke_sel,font=(F,9),bg='#fee2e2',fg='#b91c1c',relief='flat',padx=10,pady=5).pack(side='left',padx=(0,6))
  tk.Button(brow,text='刷新',command=reload_list,font=(F,9),bg='#e2e8f4',fg='#192d53',relief='flat',padx=10,pady=5).pack(side='left')
  tk.Button(brow,text='关闭',command=dlg.destroy,font=(F,9),bg='#e2e8f4',fg='#192d53',relief='flat',padx=12,pady=5).pack(side='right')
  reload_list()

 def open_harness_manager():
  dlg=tk.Toplevel(win);dlg.title('管理本机 Harness（保存即生效，手机免升级）');dlg.configure(bg='#f4f6fa')
  dlg.transient(win);dlg.grab_set()
  cfg=read('harnesses.json')
  disabled=set(cfg.get('disabled',[])) if isinstance(cfg.get('disabled'),list) else set()
  overrides=dict(cfg.get('overrides',{})) if isinstance(cfg.get('overrides'),dict) else {}
  customs=[dict(x) for x in cfg.get('custom',[])] if isinstance(cfg.get('custom'),list) else []

  wrap=tk.Frame(dlg,bg='#f4f6fa',padx=18,pady=14);wrap.pack(fill='both',expand=True)
  tk.Label(wrap,text='内置 Harness（可启用/禁用，或覆盖命令路径）',font=(F,10,'bold'),bg='#f4f6fa',fg='#1e293b',anchor='w').pack(fill='x',pady=(0,6))

  b_vars={}
  for hid,hname,defcmd in BUILTIN_IDS:
   r=tk.Frame(wrap,bg='#f4f6fa');r.pack(fill='x',pady=2)
   en=tk.BooleanVar(value=hid not in disabled)
   tk.Checkbutton(r,text=hname,variable=en,width=16,anchor='w',bg='#f4f6fa',font=(F,9)).pack(side='left')
   cv=tk.StringVar(value=overrides.get(hid,{}).get('command',''))
   ent=tk.Entry(r,textvariable=cv,font=(F,9),width=30)
   if not defcmd:ent.config(state='disabled')
   ent.pack(side='left',fill='x',expand=True,padx=(6,0))
   b_vars[hid]=(en,cv,defcmd)
  tk.Label(wrap,text='命令路径留空则自动探测 PATH；如某工具未加入 PATH，可填入完整 exe/cmd 路径。',font=(F,8),bg='#f4f6fa',fg='#64748b',anchor='w').pack(fill='x',pady=(2,10))

  tk.Label(wrap,text='自定义 Harness（如 Kimi Code、Zcode 或其他 CLI）',font=(F,10,'bold'),bg='#f4f6fa',fg='#1e293b',anchor='w').pack(fill='x',pady=(0,4))
  lb=tk.Listbox(wrap,height=6,font=(F,9),activestyle='none');lb.pack(fill='x',pady=(0,6))
  def redraw_list():
   lb.delete(0,'end')
   for c in customs:
    st='启用' if c.get('enabled',True) else '停用'
    lb.insert('end',f"[{st}] {c.get('name',c.get('id',''))} ({c.get('id','')}) · {c.get('protocol','cli')} · {c.get('command','')} {' '.join(c.get('args',[]))}")
  redraw_list()

  def edit_custom(idx=None,preset=None):
   item=dict(preset) if preset else (dict(customs[idx]) if idx is not None else dict(PRESETS['通用命令行 CLI']))
   ed=tk.Toplevel(dlg);ed.title('编辑自定义 Harness');ed.configure(bg='#f4f6fa');ed.transient(dlg);ed.grab_set()
   f=tk.Frame(ed,bg='#f4f6fa',padx=16,pady=12);f.pack(fill='both',expand=True)
   fields={}
   specs=[
    ('id','唯一 ID（英文/数字，如 KimiCode）',item.get('id','')),
    ('name','显示名称（如 Kimi Code）',item.get('name','')),
    ('short','徽标缩写（1-2 字，如 KM）',item.get('short','')),
    ('color','主题色（Hex，如 #4F46E5）',item.get('color','#4F46E5')),
    ('desc','副标题说明',item.get('desc','自定义直连')),
    ('command','可执行命令或完整路径（如 kimi 或 C:\\...\\zcode.exe）',item.get('command','')),
    ('args','固定参数（空格分隔，如 acp 或 -p）',' '.join(item.get('args',[])) if isinstance(item.get('args'),list) else str(item.get('args',''))),
    ('resumeFlag','续聊参数（CLI 可选，如 --resume）',item.get('resumeFlag','')),
    ('modelFlag','模型参数（CLI 可选，如 --model）',item.get('modelFlag','')),
    ('effortFlag','思考强度参数（CLI 可选，如 --effort）',item.get('effortFlag',''))
   ]
   tk.Label(f,text='协议类型',font=(F,9),bg='#f4f6fa',anchor='w').pack(fill='x')
   proto_v=tk.StringVar(value=item.get('protocol','cli'))
   ttk.Combobox(f,textvariable=proto_v,state='readonly',values=['acp','claude-stream','dsh-json','cli'],font=(F,9)).pack(fill='x',pady=(0,4))
   for k,lbl,val in specs:
    tk.Label(f,text=lbl,font=(F,9),bg='#f4f6fa',anchor='w').pack(fill='x')
    v=tk.StringVar(value=str(val));tk.Entry(f,textvariable=v,font=(F,9),width=44).pack(fill='x',pady=(0,4))
    fields[k]=v
   pm_v=tk.StringVar(value=item.get('promptMode','arg'))
   r_pm=tk.Frame(f,bg='#f4f6fa');r_pm.pack(fill='x',pady=2)
   tk.Label(r_pm,text='Prompt 传递（CLI 模式）：',font=(F,9),bg='#f4f6fa').pack(side='left')
   tk.Radiobutton(r_pm,text='命令行参数',variable=pm_v,value='arg',bg='#f4f6fa',font=(F,9)).pack(side='left')
   tk.Radiobutton(r_pm,text='标准输入 stdin',variable=pm_v,value='stdin',bg='#f4f6fa',font=(F,9)).pack(side='left',padx=(8,0))
   en_v=tk.BooleanVar(value=item.get('enabled',True))
   px_v=tk.BooleanVar(value=bool(item.get('useProxy',False)))
   r_chk=tk.Frame(f,bg='#f4f6fa');r_chk.pack(fill='x',pady=3)
   tk.Checkbutton(r_chk,text='启用',variable=en_v,bg='#f4f6fa',font=(F,9)).pack(side='left')
   tk.Checkbutton(r_chk,text='使用本机 cli-proxy 代理',variable=px_v,bg='#f4f6fa',font=(F,9)).pack(side='left',padx=(12,0))
   def save_item():
    cid=re.sub(r'[^A-Za-z0-9_-]','',fields['id'].get().strip())[:32]
    cmd=fields['command'].get().strip()
    if not cid or not cmd:
     messagebox.showerror('AgentHub','请填写唯一 ID 和可执行命令。',parent=ed);return
    obj={
     'id':cid,'name':fields['name'].get().strip()[:24] or cid,
     'short':fields['short'].get().strip()[:3] or cid[:2].upper(),
     'color':fields['color'].get().strip() if re.match(r'^#[0-9a-fA-F]{6}$',fields['color'].get().strip()) else '#1D4ED8',
     'desc':fields['desc'].get().strip()[:24] or '自定义直连',
     'protocol':proto_v.get(),'command':cmd,
     'args':[a for a in fields['args'].get().strip().split() if a],
     'resumeFlag':fields['resumeFlag'].get().strip(),
     'modelFlag':fields['modelFlag'].get().strip(),
     'effortFlag':fields['effortFlag'].get().strip(),
     'promptMode':pm_v.get(),'useProxy':px_v.get(),'enabled':en_v.get()
    }
    if idx is None:customs.append(obj)
    else:customs[idx]=obj
    redraw_list();ed.destroy()
   tk.Button(f,text='确定',command=save_item,font=(F,10),bg='#1d4ed8',fg='#ffffff',relief='flat',pady=5).pack(fill='x',pady=(8,0))

  prow=tk.Frame(wrap,bg='#f4f6fa');prow.pack(fill='x',pady=3)
  preset_v=tk.StringVar(value='Kimi Code (ACP)')
  ttk.Combobox(prow,textvariable=preset_v,state='readonly',values=list(PRESETS.keys()),font=(F,9),width=20).pack(side='left',fill='x',expand=True)
  tk.Button(prow,text='+ 按预设新增',command=lambda:edit_custom(None,PRESETS[preset_v.get()]),font=(F,9),bg='#dbeafe',fg='#1e3a8a',relief='flat',padx=10,pady=4).pack(side='left',padx=(6,0))

  brow=tk.Frame(wrap,bg='#f4f6fa');brow.pack(fill='x',pady=4)
  def do_edit():
   sel=lb.curselection()
   if sel:edit_custom(sel[0])
  def do_del():
   sel=lb.curselection()
   if sel:customs.pop(sel[0]);redraw_list()
  tk.Button(brow,text='编辑选中',command=do_edit,font=(F,9),bg='#e2e8f4',fg='#192d53',relief='flat',padx=10,pady=4).pack(side='left',expand=True,fill='x',padx=2)
  tk.Button(brow,text='删除选中',command=do_del,font=(F,9),bg='#fee2e2',fg='#991b1b',relief='flat',padx=10,pady=4).pack(side='left',expand=True,fill='x',padx=2)

  def save_all():
   new_dis=[hid for hid,(en,_,_) in b_vars.items() if not en.get()]
   new_ov={}
   for hid,(_,cv,defcmd) in b_vars.items():
    val=cv.get().strip()
    if defcmd and val:new_ov[hid]={'command':val}
   write('harnesses.json',{'disabled':new_dis,'overrides':new_ov,'custom':customs})
   messagebox.showinfo('AgentHub','已保存 Harness 配置！手机端刷新即可立即生效，无需重启服务或重装 App。',parent=dlg)
   dlg.destroy()

  tk.Button(wrap,text='保存配置并立即生效',command=save_all,font=(F,10,'bold'),bg='#1d4ed8',fg='#ffffff',relief='flat',pady=7).pack(fill='x',pady=(10,0))

 key=winreg.CreateKey(winreg.HKEY_CURRENT_USER,RUN)
 try:winreg.QueryValueEx(key,'AgentHub'); auto=True
 except FileNotFoundError:auto=False
 autostart=tk.BooleanVar(value=auto)
 def toggle():
  if autostart.get():
   command='pwsh.exe -NoProfile -WindowStyle Hidden -File "'+str(ROOT/'autostart.ps1')+'"'
   winreg.SetValueEx(key,'AgentHub',0,winreg.REG_SZ,command)
  else:winreg.DeleteValue(key,'AgentHub')
 tk.Checkbutton(panel,text='Windows 登录后自动启动服务',variable=autostart,command=handle(toggle),bg='#f4f6fa',font=(F,10)).pack(anchor='w')

 def update():
  s=live();p=read('paired.json')
  ch_parts=[]
  et=s.get('easytier') or {}
  if et.get('state') in ('connected','starting'):
   ch_parts.append('P2P 已连' if et.get('nodeConnected') else 'P2P 连接中')
  if s.get('tunnelPort'):ch_parts.append('隧道')
  if s.get('ip'):ch_parts.append('私网')
  ch='+'.join(ch_parts) if ch_parts else '未就绪'
  perm_tags=[]
  if p:
   perm_tags.append('可发送' if p.get('control') else '只读')
   if p.get('approve'):perm_tags.append('可审批')
   if p.get('upload'):perm_tags.append('可上传')
  status.config(text=(f'服务在线（{ch}）' if s else '服务未就绪')+'   ·   '+(' / '.join(perm_tags) if perm_tags else '未配对'))
  if box.until:
   if box.until<=time.time()*1000 or (box.pair and not read('invite.json')):
    paired=box.pair and bool(p) and not read('invite.json');clear()
    if paired:info.config(text='配对成功！可在手机上直连会话。')
   elif not box.pair and not getattr(box,'tunnel',False) and s.get('download'):
    box.config(image=box.img);info.config(text='用相机扫码安装，已配对手机无需再点 ②')
  win.after(1200,update)

 update()
 def initial():
  try:refresh()
  except Exception:pass
  if '--update-phone' in sys.argv:
   if mode.get()=='tunnel' and tunnel_var.get().strip():
    offer(False)
   else:
    paired=read('paired.json').get('peer')
    if paired and paired in peer['values']:
     peer.set(paired);offer(False)
 win.after(120,handle(initial))
 win.mainloop()
