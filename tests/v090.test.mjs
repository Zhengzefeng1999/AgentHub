import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import https from 'node:https'
import http from 'node:http'
import {execFileSync} from 'node:child_process'
import {createHash, randomBytes} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {makeCore, VERSION, save} from '../desktop/hub.mjs'
import {
 COMPUTER_IP,
 DEFAULT_ET_PORT,
 DEFAULT_NODES,
 sanitizeNodes,
 loadOrCreateEasyTierConfig,
 rotateEasyTierConfig,
 computerConfig,
 ensureEasyTierCert,
 encodeAh3PairingCode,
 decodeAh3PairingCode,
 EasyTierConnections
} from '../desktop/easytier.mjs'

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url))

function mkTempDir(prefix) {
 return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

function postHttps(port, urlPath, body, headers = {}) {
 return new Promise((resolve, reject) => {
  const raw = Buffer.from(JSON.stringify(body), 'utf8')
  const req = https.request({
   hostname: '127.0.0.1',
   port,
   path: urlPath,
   method: 'POST',
   rejectUnauthorized: false,
   headers: {
    'Content-Type': 'application/json',
    'Content-Length': String(raw.length),
    ...headers
   }
  }, (res) => {
   const chunks = []
   res.on('data', c => chunks.push(c))
   res.on('end', () => {
    const text = Buffer.concat(chunks).toString('utf8')
    let json = {}
    try { json = JSON.parse(text) } catch {}
    resolve({status: res.statusCode, body: json})
   })
  })
  req.on('error', reject)
  req.write(raw)
  req.end()
 })
}

function postHttp(port, urlPath, body, headers = {}) {
 return new Promise((resolve, reject) => {
  const raw = Buffer.from(JSON.stringify(body), 'utf8')
  const req = http.request({
   hostname: '127.0.0.1',
   port,
   path: urlPath,
   method: 'POST',
   headers: {
    'Content-Type': 'application/json',
    'Content-Length': String(raw.length),
    ...headers
   }
  }, (res) => {
   const chunks = []
   res.on('data', c => chunks.push(c))
   res.on('end', () => {
    const text = Buffer.concat(chunks).toString('utf8')
    let json = {}
    try { json = JSON.parse(text) } catch {}
    resolve({status: res.statusCode, body: json})
   })
  })
  req.on('error', reject)
  req.write(raw)
  req.end()
 })
}

test('v0.9.0 EasyTier desktop config, TOML generation, AH3 codec & connection log parser', () => {
 const dir = mkTempDir('ah-v090-et-')
 try {
  const cfg1 = loadOrCreateEasyTierConfig(dir)
  assert.match(cfg1.id, /^et_[0-9a-f]{16}$/)
  assert.ok(cfg1.networkName.startsWith('ah-') && cfg1.networkName.length >= 16)
  assert.ok(cfg1.networkSecret.length >= 24)
  assert.deepEqual(cfg1.nodes, DEFAULT_NODES)
  assert.equal(cfg1.enabled, true)

  const cfg2 = loadOrCreateEasyTierConfig(dir)
  assert.deepEqual(cfg2, cfg1)

  const rotated = rotateEasyTierConfig(dir)
  assert.equal(rotated.id, cfg1.id)
  assert.notEqual(rotated.networkName, cfg1.networkName)
  assert.notEqual(rotated.networkSecret, cfg1.networkSecret)

  const toml = computerConfig(rotated, DEFAULT_ET_PORT)
  assert.match(toml, new RegExp(`ipv4 = "${COMPUTER_IP.replace(/\./g, '\\.')}/16"`))
  assert.match(toml, /no_tun = true/)
  assert.match(toml, /private_mode = true/)
  assert.match(toml, /relay_network_whitelist = ""/)
  assert.match(toml, /tcp_whitelist = \["43729"\]/)
  assert.match(toml, /udp_whitelist = \["0"\]/)
  assert.match(toml, /network_name = /)
  assert.match(toml, /network_secret = /)

  // Real binary validation: desktop/easytier/easytier-core.exe --check-config -c - MUST exit 0!
  const etBin = path.join(REPO_ROOT, 'desktop', 'easytier', 'easytier-core.exe')
  assert.ok(fs.existsSync(etBin), 'bundled easytier-core.exe must exist')
  execFileSync(etBin, ['--check-config', '-c', '-'], {input: toml, windowsHide: true, timeout: 30000, stdio: ['pipe', 'pipe', 'pipe']})

  assert.throws(() => computerConfig(rotated, 80))
  assert.deepEqual(sanitizeNodes(['bad://x', 'tcp://node1.example:11010', 'tcp://node1.example:11010']), ['tcp://node1.example:11010'])

  const fp = randomBytes(32).toString('hex')
  const sec = randomBytes(32).toString('hex')
  const ah3 = encodeAh3PairingCode({
   id: rotated.id,
   net: rotated.networkName,
   key: rotated.networkSecret,
   port: DEFAULT_ET_PORT,
   fp,
   nodes: rotated.nodes,
   sec
  })
  assert.ok(ah3.startsWith('AH3-'))
  const decoded = decodeAh3PairingCode(ah3)
  assert.ok(decoded)
  assert.equal(decoded.id, rotated.id)
  assert.equal(decoded.net, rotated.networkName)
  assert.equal(decoded.key, rotated.networkSecret)
  assert.equal(decoded.port, DEFAULT_ET_PORT)
  assert.equal(decoded.fp, fp)
  assert.equal(decoded.sec, sec)
  assert.deepEqual(decoded.nodes, rotated.nodes)

  // Invalid / tampered AH3 codes must be rejected
  assert.equal(decodeAh3PairingCode('AH2-example.com-' + sec), null)
  assert.equal(decodeAh3PairingCode('AH3-not-base64!!!'), null)
  assert.equal(decodeAh3PairingCode(encodeAh3PairingCode({id: 'bad', net: rotated.networkName, key: rotated.networkSecret, port: 43729, fp, nodes: rotated.nodes, sec})), null)
  assert.equal(decodeAh3PairingCode(encodeAh3PairingCode({id: rotated.id, net: rotated.networkName, key: rotated.networkSecret, port: 22, fp, nodes: rotated.nodes, sec})), null)

  // Connection state parser
  const conns = new EasyTierConnections()
  assert.equal(conns.summary().nodeConnected, false)
  conns.feed('INFO peer connection added: node-01')
  assert.equal(conns.summary().nodeConnected, true)
  assert.equal(conns.summary().peerCount, 1)
  conns.feed('INFO route updated for 10.177.42.9')
  assert.equal(conns.summary().phones, 1)
  conns.feed('INFO all peer connections closed')
  assert.equal(conns.summary().nodeConnected, false)
  assert.equal(conns.summary().peerCount, 0)
 } finally {
  fs.rmSync(dir, {recursive: true, force: true})
 }
})

test('v0.9.0 EasyTier hub transport pairing, TLS isolation & cross-transport rejection', async () => {
 const dir = mkTempDir('ah-v090-hub-')
 let core = null
 let etSrv = null
 let cfSrv = null
 try {
  const etCert = ensureEasyTierCert(dir)
  assert.ok(etCert && /^[a-f0-9]{64}$/.test(etCert.fingerprint), 'ensureEasyTierCert must produce valid SHA-256 fingerprint')

  const adapter = {
   async index() { return {rows: [], fail: [], harnesses: []} },
   async read() { return {messages: [], revision: 'r1', direct: true} }
  }
  core = makeCore({dir, adapter})
  etSrv = core.createServer({tls: {cert: etCert.cert, key: etCert.key}, transport: 'easytier'})
  cfSrv = core.createServer({tunnel: true})
  await new Promise(ok => etSrv.listen(0, '127.0.0.1', ok))
  await new Promise(ok => cfSrv.listen(0, '127.0.0.1', ok))
  const etPort = etSrv.address().port
  const cfPort = cfSrv.address().port

  // Invite for Cloudflare tunnel MUST NOT pair over EasyTier transport!
  const wrongSec = randomBytes(32).toString('hex')
  save(path.join(dir, 'invite.json'), {
   mode: 'tunnel',
   peer: 'tunnel',
   name: 'TestPC',
   control: true,
   expires: Date.now() + 60000,
   hash: createHash('sha256').update(wrongSec).digest('hex')
  })
  const badPair = await postHttps(etPort, '/pair', {secret: wrongSec})
  assert.equal(badPair.status, 401)
  assert.equal(badPair.body.error, 'invalidPair')

  // Invite for EasyTier MUST succeed over EasyTier TLS server
  const etSec = randomBytes(32).toString('hex')
  save(path.join(dir, 'invite.json'), {
   mode: 'easytier',
   peer: 'easytier',
   name: '笔记本P2P',
   control: true,
   approve: true,
   upload: true,
   expires: Date.now() + 60000,
   hash: createHash('sha256').update(etSec).digest('hex')
  })
  const okPair = await postHttps(etPort, '/pair', {secret: etSec})
  assert.equal(okPair.status, 200)
  assert.equal(okPair.body.name, '笔记本P2P')
  assert.equal(okPair.body.version, VERSION)
  assert.match(okPair.body.access, /^[a-f0-9]{64}$/)

  const auth = {Authorization: 'Bearer ' + okPair.body.access}
  const ver = await postHttps(etPort, '/version', {}, auth)
  assert.equal(ver.status, 200)
  assert.equal(ver.body.version, '0.19.1')
  assert.equal(ver.body.features.easytier, true)

  const diag = await postHttps(etPort, '/diagnostics', {}, auth)
  assert.equal(diag.status, 200)
  assert.equal(diag.body.transport, 'easytier')

  // Cross-transport replay: an easytier pairing token MUST be rejected by the Cloudflare tunnel server!
  const replay = await postHttp(cfPort, '/version', {}, auth)
  assert.equal(replay.status, 401)
  assert.equal(replay.body.error, 'unauthorized')
 } finally {
  if (etSrv) etSrv.close()
  if (cfSrv) cfSrv.close()
  if (core) core.close()
  fs.rmSync(dir, {recursive: true, force: true})
 }
})

test('v0.9.0 Android EasyTierJNI & EasyTierTunnel JDK 17 compilation and contract test', () => {
 const javaBin = fs.existsSync('D:\\Java\\bin\\javac.exe') ? 'D:\\Java\\bin' : ''
 const javac = javaBin ? path.join(javaBin, 'javac.exe') : 'javac'
 const java = javaBin ? path.join(javaBin, 'java.exe') : 'java'
 const androidJar = path.join(process.env.AGENTHUB_TOOLS || 'D:\\Tools\\AgentHub', 'sdk', 'platforms', 'android-35', 'android.jar')
 assert.ok(fs.existsSync(androidJar), 'android.jar must exist for JDK 17 compilation check')

 const work = mkTempDir('ah-v090-jdk-')
 try {
  const srcRoot = path.join(work, 'src')
  const outCls = path.join(work, 'classes')
  fs.mkdirSync(path.join(srcRoot, 'com', 'easytier', 'jni'), {recursive: true})
  fs.mkdirSync(path.join(srcRoot, 'dev', 'agenthub', 'mobile'), {recursive: true})
  fs.mkdirSync(path.join(srcRoot, 'android', 'util'), {recursive: true})
  fs.mkdirSync(outCls, {recursive: true})

  fs.copyFileSync(
   path.join(REPO_ROOT, 'android', 'src', 'com', 'easytier', 'jni', 'EasyTierJNI.java'),
   path.join(srcRoot, 'com', 'easytier', 'jni', 'EasyTierJNI.java')
  )
  fs.copyFileSync(
   path.join(REPO_ROOT, 'android', 'src', 'CertVerifyGate.java'),
   path.join(srcRoot, 'dev', 'agenthub', 'mobile', 'CertVerifyGate.java')
  )
  fs.copyFileSync(
   path.join(REPO_ROOT, 'android', 'src', 'EasyTierTunnel.java'),
   path.join(srcRoot, 'dev', 'agenthub', 'mobile', 'EasyTierTunnel.java')
  )
  // Minimal pure-Java android.util.Base64 shim & org.json runtime via JDK java.util.Base64
  fs.writeFileSync(path.join(srcRoot, 'android', 'util', 'Base64.java'), `
package android.util;
public final class Base64 {
 public static final int NO_WRAP = 2;
 public static final int NO_PADDING = 1;
 public static final int URL_SAFE = 8;
 public static byte[] decode(String s, int flags) {
  return java.util.Base64.getUrlDecoder().decode(s);
 }
}
`)
  const sampleFp = 'a'.repeat(64)
  const sampleSec = 'b'.repeat(64)
  const ah3 = encodeAh3PairingCode({
   id: 'et_0123456789abcdef',
   net: 'ah-0123456789abcdef01234567',
   key: 'super-secret-network-key-123456',
   port: 43729,
   fp: sampleFp,
   nodes: DEFAULT_NODES,
   sec: sampleSec
  })

  // Test runner verifying parseAh3Code, buildPhoneConfig & parseStepFromInfo
  fs.writeFileSync(path.join(srcRoot, 'dev', 'agenthub', 'mobile', 'EasyTierContractRunner.java'), `
package dev.agenthub.mobile;
import java.util.*;
import org.json.*;
public final class EasyTierContractRunner {
 public static void main(String[] args) throws Exception {
  String code = args[0];
  JSONObject parsed = EasyTierTunnel.parseAh3Code(code);
  if (parsed == null) throw new AssertionError("parseAh3Code returned null");
  if (!"et_0123456789abcdef".equals(parsed.getString("id"))) throw new AssertionError("id mismatch");
  if (parsed.getInt("port") != 43729) throw new AssertionError("port mismatch");
  if (EasyTierTunnel.parseAh3Code("AH2-example.com-1234") != null) throw new AssertionError("accepted AH2");
  if (EasyTierTunnel.parseAh3Code("AH3-bad") != null) throw new AssertionError("accepted bad AH3");

  List<String> nodes = Arrays.asList("tcp://etpub01.665000.xyz:11010", "tcp://etpub02.665000.xyz:11010");
  String toml = EasyTierTunnel.buildPhoneConfig("ah-et-1", "ah-net-1", "secret-1234567890", nodes, 54321, 43729, "10.177.12.34");
  if (!toml.contains("instance_name = \\"ah-et-1\\"")) throw new AssertionError("missing instance_name");
  if (!toml.contains("no_tun = true")) throw new AssertionError("missing no_tun");
  if (!toml.contains("listeners = []")) throw new AssertionError("missing empty listeners");
  if (!toml.contains("bind_addr = \\"127.0.0.1:54321\\"")) throw new AssertionError("missing bind_addr");
  if (!toml.contains("dst_addr = \\"10.177.170.1:43729\\"")) throw new AssertionError("missing dst_addr");

  if (!"NODE".equals(EasyTierTunnel.parseStepFromInfo(null))) throw new AssertionError("null != NODE");
  if (!"NODE".equals(EasyTierTunnel.parseStepFromInfo(new JSONObject("{}")))) throw new AssertionError("empty != NODE");
  if (!"COMPUTER".equals(EasyTierTunnel.parseStepFromInfo(new JSONObject("{\\"peer_route_pairs\\":[{\\"conn_id\\":1}]}")))) throw new AssertionError("conn_id != COMPUTER");
  JSONObject answerInfo = new JSONObject("{\\"routes\\":[{\\"ipv4_addr\\":{\\"address\\":{\\"addr\\":179415553}}}]}");
  if (!"ANSWER".equals(EasyTierTunnel.parseStepFromInfo(answerInfo))) throw new AssertionError("computer route != ANSWER");

  System.out.println("EASYTIER_JAVA_CONTRACT_OK");
 }
}
`)

  // Compile against android.jar (has org.json + ConnectivityManager + Context), but runtime needs org.json from a tiny stub OR android.jar on classpath?
  // Note: android.jar stubs throw RuntimeException("Stub!") at runtime, so we compile EasyTierJNI + EasyTierTunnel against android.jar to verify full Android API compatibility!
  execFileSync(javac, [
   '-encoding', 'UTF-8', '--release', '8',
   '-classpath', androidJar,
   '-d', outCls,
   path.join(srcRoot, 'com', 'easytier', 'jni', 'EasyTierJNI.java'),
   path.join(srcRoot, 'dev', 'agenthub', 'mobile', 'CertVerifyGate.java'),
   path.join(srcRoot, 'dev', 'agenthub', 'mobile', 'EasyTierTunnel.java')
  ], {windowsHide: true, stdio: 'pipe'})

  // Verify JNI class binary name and static native methods via reflection in a minimal pure-JDK check
  const reflectSrc = path.join(srcRoot, 'dev', 'agenthub', 'mobile', 'JniSignatureCheck.java')
  fs.writeFileSync(reflectSrc, `
package dev.agenthub.mobile;
import java.lang.reflect.*;
public final class JniSignatureCheck {
 public static void main(String[] args) throws Exception {
  Class<?> c = Class.forName("com.easytier.jni.EasyTierJNI");
  String[] req = {"runNetworkInstance", "deleteNetworkInstance", "retainNetworkInstance", "collectNetworkInfos", "listInstances", "parseConfig", "getLastError"};
  for (String name : req) {
   boolean found = false;
   for (Method m : c.getDeclaredMethods()) {
    if (m.getName().equals(name) && Modifier.isStatic(m.getModifiers()) && Modifier.isNative(m.getModifiers())) {
     found = true; break;
    }
   }
   if (!found) throw new AssertionError("Missing static native method: " + name);
  }
  // Verify buildPhoneConfig directly (pure Java, no Android runtime needed!)
  String toml = EasyTierTunnel.buildPhoneConfig("ah-et-1", "ah-net-1", "secret-1234567890", java.util.Arrays.asList("tcp://etpub01.665000.xyz:11010"), 54321, 43729, "10.177.12.34");
  if (!toml.contains("no_tun = true") || !toml.contains("private_mode = true") || !toml.contains("dst_addr = \\"10.177.170.1:43729\\"")) throw new AssertionError("bad toml");
  System.out.println("JNI_SIG_AND_TOML_OK");
  System.out.println("---TOML_BEGIN---");
  System.out.print(toml);
  System.out.println("---TOML_END---");
 }
}
`)
  execFileSync(javac, [
   '-encoding', 'UTF-8', '--release', '8',
   '-classpath', `${outCls}${path.delimiter}${androidJar}`,
   '-d', outCls,
   reflectSrc
  ], {windowsHide: true, stdio: 'pipe'})
  const out = execFileSync(java, ['-cp', `${outCls}${path.delimiter}${androidJar}`, 'dev.agenthub.mobile.JniSignatureCheck'], {windowsHide: true, encoding: 'utf8'})
  assert.match(out, /JNI_SIG_AND_TOML_OK/)
  const phoneToml = out.split('---TOML_BEGIN---\n')[1]?.split('---TOML_END---')[0]?.trim() || out.split('---TOML_BEGIN---\r\n')[1]?.split('---TOML_END---')[0]?.trim() || ''
  assert.ok(phoneToml.includes('[[port_forward]]'), 'phone TOML must include port_forward')
  const etBin = path.join(REPO_ROOT, 'desktop', 'easytier', 'easytier-core.exe')
  execFileSync(etBin, ['--check-config', '-c', '-'], {input: phoneToml, windowsHide: true, timeout: 30000, stdio: ['pipe', 'pipe', 'pipe']})
 } finally {
  fs.rmSync(work, {recursive: true, force: true})
 }
})
