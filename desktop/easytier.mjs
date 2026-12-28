import fs from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import {spawn, execFileSync} from 'node:child_process'
import {randomBytes, X509Certificate} from 'node:crypto'
import {fileURLToPath} from 'node:url'

export const COMPUTER_IP = '10.177.170.1'
export const DEFAULT_ET_PORT = 43729
export const DEFAULT_NODES = [
 'tcp://etpub01.665000.xyz:11010',
 'tcp://etpub02.665000.xyz:11010'
]

const NODE_RE = /^(tcp|udp|wg|ws|wss):\/\/[A-Za-z0-9.\[\]:-]{1,180}:[0-9]{1,5}$/
const BACKOFF_MS = [1000, 5000, 30000]

export function easytierBinaryPath() {
 return fileURLToPath(new URL('./easytier/easytier-core.exe', import.meta.url))
}

function writeAtomic(file, obj) {
 const tmp = `${file}.${randomBytes(5).toString('hex')}`
 fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), {mode: 0o600})
 fs.renameSync(tmp, file)
}

function readJson(file) {
 try {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
 } catch (e) {
  if (e && e.code === 'ENOENT') return null
  return null
 }
}

export function sanitizeNodes(raw) {
 const arr = Array.isArray(raw)
  ? raw
  : (typeof raw === 'string' ? raw.split(/[\s,;]+/) : [])
 const out = []
 const seen = new Set()
 for (const item of arr) {
  const s = String(item || '').trim()
  if (!s || !NODE_RE.test(s) || seen.has(s)) continue
  seen.add(s)
  out.push(s)
  if (out.length >= 6) break
 }
 return out.length ? out : [...DEFAULT_NODES]
}

export function loadOrCreateEasyTierConfig(dir) {
 const cfgPath = path.join(dir, 'easytier.json')
 const existing = readJson(cfgPath)
 if (
  existing &&
  typeof existing.id === 'string' && /^et_[0-9a-f]{12,24}$/.test(existing.id) &&
  typeof existing.networkName === 'string' && existing.networkName.length >= 8 &&
  typeof existing.networkSecret === 'string' && existing.networkSecret.length >= 16
 ) {
  return {
   id: existing.id,
   networkName: existing.networkName,
   networkSecret: existing.networkSecret,
   nodes: sanitizeNodes(existing.nodes),
   enabled: existing.enabled !== false
  }
 }
 const created = {
  id: 'et_' + randomBytes(8).toString('hex'),
  networkName: 'ah-' + randomBytes(12).toString('hex'),
  networkSecret: randomBytes(24).toString('base64url'),
  nodes: [...DEFAULT_NODES],
  enabled: true
 }
 writeAtomic(cfgPath, created)
 return created
}

export function rotateEasyTierConfig(dir) {
 const cur = loadOrCreateEasyTierConfig(dir)
 const next = {
  ...cur,
  networkName: 'ah-' + randomBytes(12).toString('hex'),
  networkSecret: randomBytes(24).toString('base64url')
 }
 writeAtomic(path.join(dir, 'easytier.json'), next)
 return next
}

export function computerConfig(cfg, tlsPort = DEFAULT_ET_PORT) {
 const port = Number.parseInt(String(tlsPort), 10)
 if (!Number.isInteger(port) || port < 1024 || port > 65535) {
  throw new Error('Invalid EasyTier TLS port')
 }
 const netName = String(cfg?.networkName || '').trim()
 const netSecret = String(cfg?.networkSecret || '').trim()
 if (!netName || !netSecret) throw new Error('Missing EasyTier network credentials')
 const nodes = sanitizeNodes(cfg?.nodes)
 const lines = [
  `ipv4 = ${JSON.stringify(`${COMPUTER_IP}/16`)}`,
  'dhcp = false',
  'listeners = ["tcp://0.0.0.0:0", "udp://0.0.0.0:0"]',
  'mapped_listeners = []',
  'exit_nodes = []',
  'routes = []',
  `tcp_whitelist = [${JSON.stringify(String(port))}]`,
  'udp_whitelist = ["0"]',
  '',
  '[network_identity]',
  `network_name = ${JSON.stringify(netName)}`,
  `network_secret = ${JSON.stringify(netSecret)}`,
  ''
 ]
 for (const uri of nodes) {
  lines.push('[[peer]]')
  lines.push(`uri = ${JSON.stringify(uri)}`)
 }
 lines.push(
  '',
  '[flags]',
  'no_tun = true',
  'private_mode = true',
  'relay_network_whitelist = ""',
  ''
 )
 return lines.join('\n')
}

export function certFingerprintSha256(certPem) {
 const x = new X509Certificate(certPem)
 return x.fingerprint256.replace(/:/g, '').toLowerCase()
}

function generateLoopbackCert(dir) {
 const suffix = randomBytes(5).toString('hex')
 const tmpKey = path.join(dir, `et.key.${suffix}.tmp`)
 const tmpCrt = path.join(dir, `et.crt.${suffix}.tmp`)
 const commitTmp = () => {
  if (!fs.existsSync(tmpKey) || !fs.existsSync(tmpCrt)) return false
  try { fs.chmodSync(tmpKey, 0o600) } catch {}
  fs.renameSync(tmpKey, path.join(dir, 'et.key'))
  fs.renameSync(tmpCrt, path.join(dir, 'et.crt'))
  return true
 }
 const cleanTmp = () => {
  try { fs.unlinkSync(tmpKey) } catch {}
  try { fs.unlinkSync(tmpCrt) } catch {}
 }

 // Fast path: try openssl first (~40ms) so high-concurrency startup never stalls waiting for Python imports
 try {
  execFileSync('openssl', [
   'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
   '-keyout', tmpKey,
   '-out', tmpCrt,
   '-days', '1825',
   '-subj', '/CN=AgentHub-EasyTier',
   '-addext', 'subjectAltName=IP:127.0.0.1'
  ], {windowsHide: true, timeout: 15000, stdio: 'pipe'})
  if (commitTmp()) return true
 } catch {
  cleanTmp()
 }

 const toolsRoot = process.env.AGENTHUB_TOOLS || 'D:\\Tools\\AgentHub'
 const pyCandidates = [
  path.join(toolsRoot, 'venv', 'Scripts', 'python.exe'),
  path.join(toolsRoot, 'python', 'python.exe'),
  'python',
  'D:\\Python\\python.exe'
 ]
 const pyScript = [
  'import datetime as dt, ipaddress, pathlib, sys',
  'from cryptography import x509',
  'from cryptography.hazmat.primitives import hashes, serialization',
  'from cryptography.hazmat.primitives.asymmetric import rsa',
  'from cryptography.x509.oid import NameOID',
  'key_out = pathlib.Path(sys.argv[1])',
  'crt_out = pathlib.Path(sys.argv[2])',
  'key = rsa.generate_private_key(public_exponent=65537, key_size=2048)',
  'now = dt.datetime.now(dt.timezone.utc)',
  'name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "AgentHub-EasyTier")])',
  'cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())',
  ' .serial_number(x509.random_serial_number()).not_valid_before(now - dt.timedelta(minutes=15))',
  ' .not_valid_after(now + dt.timedelta(days=1825))',
  ' .add_extension(x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address("127.0.0.1"))]), critical=False)',
  ' .sign(key, hashes.SHA256()))',
  'key_out.write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))',
  'crt_out.write_bytes(cert.public_bytes(serialization.Encoding.PEM))'
 ].join('\n')

 for (const cand of pyCandidates) {
  if (cand !== 'python' && !fs.existsSync(cand)) continue
  try {
   execFileSync(cand, ['-c', pyScript, tmpKey, tmpCrt], {windowsHide: true, timeout: 45000, stdio: 'pipe'})
   if (commitTmp()) return true
  } catch {
   cleanTmp()
  }
 }
 cleanTmp()
 return false
}

export function ensureEasyTierCert(dir) {
 const crtPath = path.join(dir, 'et.crt')
 const keyPath = path.join(dir, 'et.key')
 if (!fs.existsSync(crtPath) || !fs.existsSync(keyPath)) {
  if (!generateLoopbackCert(dir)) return null
 }
 try {
  const cert = fs.readFileSync(crtPath)
  const key = fs.readFileSync(keyPath)
  const fingerprint = certFingerprintSha256(cert)
  return {cert, key, fingerprint, crtPath, keyPath}
 } catch {
  return null
 }
}

export function encodeAh3PairingCode({id, net: networkName, key: networkSecret, port = DEFAULT_ET_PORT, fp, nodes, sec}) {
 const payload = {
  v: 3,
  id: String(id || ''),
  net: String(networkName || ''),
  key: String(networkSecret || ''),
  port: Number(port) || DEFAULT_ET_PORT,
  fp: String(fp || '').toLowerCase(),
  nodes: sanitizeNodes(nodes),
  sec: String(sec || '').toLowerCase()
 }
 return 'AH3-' + Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
}

export function decodeAh3PairingCode(raw) {
 const s = String(raw || '').trim()
 if (!s.startsWith('AH3-')) return null
 try {
  const obj = JSON.parse(Buffer.from(s.slice(4), 'base64url').toString('utf8'))
  if (!obj || obj.v !== 3) return null
  if (!/^et_[0-9a-f]{12,24}$/.test(String(obj.id || ''))) return null
  if (typeof obj.net !== 'string' || obj.net.length < 8 || obj.net.length > 128) return null
  if (typeof obj.key !== 'string' || obj.key.length < 16 || obj.key.length > 128) return null
  const port = Number(obj.port)
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return null
  if (!/^[a-f0-9]{64}$/.test(String(obj.fp || ''))) return null
  if (!/^[a-f0-9]{64}$/.test(String(obj.sec || ''))) return null
  const nodes = sanitizeNodes(obj.nodes)
  if (!nodes.length) return null
  return {
   v: 3,
   id: obj.id,
   net: obj.net,
   key: obj.key,
   port,
   fp: obj.fp,
   nodes,
   sec: obj.sec
  }
 } catch {
  return null
 }
}

// Tracks EasyTier peer/node connection state from easytier-core stdout/stderr logs
export class EasyTierConnections {
 constructor() {
  this.peers = new Set()
  this.nodeConnected = false
  this.directPeers = new Set()
 }

 reset() {
  this.peers.clear()
  this.directPeers.clear()
  this.nodeConnected = false
 }

 feed(line) {
  const s = String(line || '')
  let changed = false
  const addPeer = s.match(/peer\s+(?:connection\s+)?added[:=\s]+([A-Za-z0-9_-]+)/i)
  if (addPeer) {
   this.peers.add(addPeer[1])
   this.nodeConnected = true
   changed = true
  }
  const rmPeer = s.match(/peer\s+(?:connection\s+)?removed[:=\s]+([A-Za-z0-9_-]+)/i)
  if (rmPeer) {
   this.peers.delete(rmPeer[1])
   this.directPeers.delete(rmPeer[1])
   changed = true
  }
  if (/connected to peer|handshake succeeded|new peer added|add_new_peer_conn|peer_conn_added|connector connected/i.test(s)) {
   if (!this.nodeConnected) {
    this.nodeConnected = true
    changed = true
   }
  }
  const phoneIp = s.match(/\b(10\.177\.(?:[0-9]|[1-9][0-9]|1[0-6][0-9])\.(?:[1-9]|[1-9][0-9]|1[0-9]{2}|2[0-4][0-9]|25[0-4]))\b/)
  if (phoneIp && phoneIp[1] !== COMPUTER_IP) {
   if (!this.directPeers.has(phoneIp[1])) {
    this.directPeers.add(phoneIp[1])
    changed = true
   }
  }
  if (/all peer connections closed|disconnected from all peers/i.test(s)) {
   if (this.nodeConnected || this.peers.size > 0) {
    this.nodeConnected = false
    this.peers.clear()
    changed = true
   }
  }
  return changed
 }

 summary() {
  return {
   nodeConnected: this.nodeConnected,
   peerCount: this.peers.size,
   phones: this.directPeers.size
  }
 }
}

async function freeLoopbackPort() {
 return await new Promise((resolve, reject) => {
  const srv = net.createServer()
  srv.unref()
  srv.once('error', reject)
  srv.listen(0, '127.0.0.1', () => {
   const addr = srv.address()
   const p = typeof addr === 'object' && addr ? addr.port : 0
   srv.close(() => resolve(p))
  })
 })
}

export function createEasyTierRunner({
 dir,
 tlsPort = DEFAULT_ET_PORT,
 binaryPath = easytierBinaryPath(),
 onLog = () => {},
 onState = () => {}
}) {
 let child = null
 let stopped = false
 let restartTimer = null
 let backoffIdx = 0
 let startedAt = 0
 let activeSignature = ''
 let state = 'stopped'
 let lastError = ''
 const conns = new EasyTierConnections()

 const emit = () => {
  const sum = conns.summary()
  onState({
   state,
   nodeConnected: sum.nodeConnected,
   peerCount: sum.peerCount,
   phones: sum.phones,
   port: tlsPort,
   lastError
  })
 }

 const clearRestart = () => {
  if (restartTimer) {
   clearTimeout(restartTimer)
   restartTimer = null
  }
 }

 const killChild = () => {
  const c = child
  child = null
  if (!c) return
  // Keep error listeners attached (never strip 'error' before kill() so EPIPE/kill errors never become uncaughtException!)
  try { c.kill() } catch {}
 }

 const configSignature = (cfg) => JSON.stringify({
  enabled: cfg.enabled !== false,
  networkName: cfg.networkName,
  networkSecret: cfg.networkSecret,
  nodes: sanitizeNodes(cfg.nodes)
 })

 const startInternal = async (cfg) => {
  if (stopped) return
  clearRestart()
  if (cfg.enabled === false) {
   killChild()
   conns.reset()
   state = 'disabled'
   lastError = ''
   emit()
   return
  }
  if (!fs.existsSync(binaryPath)) {
   killChild()
   conns.reset()
   state = 'missing_binary'
   lastError = 'easytier-core.exe missing'
   emit()
   return
  }
  killChild()
  conns.reset()
  state = 'starting'
  lastError = ''
  emit()

  let rpcPort
  try {
   rpcPort = await freeLoopbackPort()
  } catch (e) {
   state = 'restarting'
   lastError = 'rpc_port_failed'
   emit()
   scheduleRestart()
   return
  }
  if (stopped) return

  const toml = computerConfig(cfg, tlsPort)
  const proc = spawn(binaryPath, ['-c', '-', '--rpc-portal', `127.0.0.1:${rpcPort}`], {
   cwd: path.dirname(binaryPath),
   windowsHide: true,
   stdio: ['pipe', 'pipe', 'pipe']
  })
  child = proc
  startedAt = Date.now()
  activeSignature = configSignature(cfg)
  onLog('easytier_spawn', `pid=${proc.pid} port=${tlsPort}`)

  // Guard async stdin EPIPE/EOF errors so an early child exit NEVER crashes service.mjs!
  proc.stdin?.on('error', (err) => {
   if (child !== proc) return
   lastError = String(err?.code || err?.message || 'stdin_error').slice(0, 80)
   onLog('easytier_stdin_error', lastError)
  })

  const makeLineReader = () => {
   let rem = ''
   return (buf) => {
    if (child !== proc) return
    rem += String(buf || '')
    const lines = rem.split(/\r?\n/)
    rem = lines.pop() || ''
    if (rem.length > 4096) rem = rem.slice(-1024)
    let changed = false
    for (const ln of lines) {
     if (!ln.trim()) continue
     if (conns.feed(ln)) changed = true
    }
    if (changed) {
     if (conns.nodeConnected && state !== 'connected') state = 'connected'
     emit()
    }
   }
  }

  proc.stdout?.on('data', makeLineReader())
  proc.stderr?.on('data', makeLineReader())
  proc.on('error', (err) => {
   if (child !== proc) return
   lastError = String(err?.code || err?.message || 'spawn_error').slice(0, 80)
   onLog('easytier_error', lastError)
  })
  proc.on('exit', (code, signal) => {
   if (child !== proc) return
   child = null
   conns.reset()
   if (stopped) {
    state = 'stopped'
    emit()
    return
   }
   if (Date.now() - startedAt > 60000) backoffIdx = 0
   lastError = `exit=${code ?? signal ?? 'unknown'}`
   state = 'restarting'
   onLog('easytier_exit', lastError)
   emit()
   scheduleRestart()
  })

  try {
   proc.stdin.write(toml, 'utf8')
   proc.stdin.end()
  } catch (e) {
   lastError = 'stdin_write_failed'
   onLog('easytier_stdin_error', lastError)
  }
 }

 const scheduleRestart = () => {
  if (stopped) return
  clearRestart()
  const wait = BACKOFF_MS[Math.min(backoffIdx, BACKOFF_MS.length - 1)]
  backoffIdx = Math.min(backoffIdx + 1, BACKOFF_MS.length - 1)
  restartTimer = setTimeout(() => {
   restartTimer = null
   if (stopped) return
   const cfg = loadOrCreateEasyTierConfig(dir)
   startInternal(cfg)
  }, wait)
  restartTimer.unref?.()
 }

 return {
  async ensure() {
   if (stopped) return
   const cfg = loadOrCreateEasyTierConfig(dir)
   const sig = configSignature(cfg)
   if (child && activeSignature === sig) return
   if (!child && state === 'restarting' && activeSignature === sig) return
   activeSignature = sig
   await startInternal(cfg)
  },
  getStatus() {
   const cfg = loadOrCreateEasyTierConfig(dir)
   const sum = conns.summary()
   return {
    id: cfg.id,
    enabled: cfg.enabled !== false,
    state,
    nodeConnected: sum.nodeConnected,
    peerCount: sum.peerCount,
    phones: sum.phones,
    port: tlsPort,
    nodes: cfg.nodes,
    lastError
   }
  },
  stop() {
   stopped = true
   clearRestart()
   killChild()
   conns.reset()
   state = 'stopped'
   emit()
  }
 }
}
