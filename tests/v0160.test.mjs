import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import http from 'node:http'
import { createRequire } from 'node:module'
import { makeCore } from '../desktop/hub.mjs'

function postJson(port, urlPath, body, accessKey = '') {
 return new Promise((resolve, reject) => {
  const raw = JSON.stringify(body || {})
  const headers = { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(raw) }
  if (accessKey) headers['Authorization'] = 'Bearer ' + accessKey
  const req = http.request({ host: '127.0.0.1', port, path: urlPath, method: 'POST', headers }, res => {
   const chunks = []
   res.on('data', c => chunks.push(c))
   res.on('end', () => {
    const txt = Buffer.concat(chunks).toString('utf8')
    let json = null
    try { json = JSON.parse(txt) } catch {}
    resolve({ status: res.statusCode, json, text: txt })
   })
  })
  req.on('error', reject)
  req.write(raw)
  req.end()
 })
}

const require = createRequire(import.meta.url)
const diag = require('../android/assets/diag-state.js')

function mkDir(prefix = 'ah-v0160-') {
 return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

function writePaired(dir, overrides = {}) {
 const access = crypto.randomBytes(32).toString('hex')
 const hash = crypto.createHash('sha256').update(access).digest('hex')
 const pair = {
  pairId: 'pair_' + crypto.randomBytes(6).toString('hex'),
  name: '测试手机',
  hash,
  mode: 'tunnel',
  control: true,
  approve: true,
  upload: true,
  collab: true,
  artifacts: true,
  allowedProjects: [],
  ...overrides
 }
 fs.writeFileSync(path.join(dir, 'paired.json'), JSON.stringify(pair, null, 2))
 return { ...pair, access }
}

test('A01 & A02: offline diag store preserves unknown layers, restores historical samples non-fresh, and normalizes transports without Tailscale fallback', () => {
 assert.equal(diag.normalizeTransport('easytier'), 'easytier')
 assert.equal(diag.normalizeTransport('p2p'), 'easytier')
 assert.equal(diag.normalizeTransport('tunnel'), 'tunnel')
 assert.equal(diag.normalizeTransport('cloudflare'), 'tunnel')
 assert.equal(diag.normalizeTransport('tailscale'), 'tailscale')
 assert.equal(diag.normalizeTransport('custom_mesh'), 'unknown')
 assert.equal(diag.normalizeTransport(''), 'unknown')

 assert.equal(diag.transportLabel('easytier'), 'EasyTier')
 assert.equal(diag.transportLabel('tunnel'), 'Cloudflare')
 assert.equal(diag.transportLabel('tailscale'), 'Tailscale')
 assert.equal(diag.transportLabel('custom_mesh'), '未知通道')
 assert.notEqual(diag.transportLabel('custom_mesh'), 'Tailscale')

 let wall = 1_700_000_000_000
 let mono = 100
 const store = diag.createDiagStore({ nowWall: () => wall, nowMono: () => mono })
 const rec = store.ensure('cf:office.example.com', 'pair_1', 'tunnel')
 assert.equal(rec.network.status, 'unknown')
 assert.equal(rec.service.status, 'unknown')
 assert.equal(rec.auth.status, 'unknown')
 assert.equal(rec.list.status, 'unknown')
 assert.equal(rec.harness.status, 'unknown')

 const seq = store.beginProbe('cf:office.example.com', 'pair_1', 'tunnel')
 store.recordLayers('cf:office.example.com', 'pair_1', {
  transport: 'tunnel',
  version: '0.16.0',
  latencyMs: 145,
  httpStatus: 200,
  markSuccess: true,
  network: { status: 'ok', note: '手机网络已连接' },
  route: { status: 'ok', note: 'Cloudflare 通道可达' },
  service: { status: 'ok', note: 'AgentHub v0.16.0' },
  auth: { status: 'ok', note: '有效' }
 }, seq)

 const exported = store.exportPersisted()
 assert.equal(Object.keys(exported).length, 1)
 const persistedEntry = exported['cf:office.example.com']
 assert.equal(persistedEntry.transport, 'tunnel')
 assert.equal(persistedEntry.version, '0.16.0')
 assert.equal(persistedEntry.lastSuccessAt, wall)
 // Must NOT store messages, paths, or raw errors
 assert.equal('rawError' in persistedEntry, false)
 assert.equal('messages' in persistedEntry, false)

 // Cold restart: import persisted summary into a brand new store
 const store2 = diag.createDiagStore({ nowWall: () => wall + 600_000, nowMono: () => 50 })
 const activeHosts = new Map([['cf:office.example.com', { host: 'cf:office.example.com', pairId: 'pair_1', mode: 'tunnel' }]])
 assert.equal(store2.importPersisted(exported, activeHosts), 1)
 const restored = store2.get('cf:office.example.com', 'pair_1')
 assert.equal(restored.lastSuccessAt, wall)
 assert.equal(restored.lastSuccessMono, 0, 'restored sample MUST have observedMono=0 so post-restart never treats it as fresh live evidence')
 assert.equal(restored.service.status, 'unknown', 'unmeasured layer after cold start stays unknown, not failed or ok')

 // Re-pair invalidation: different pairId drops old persisted entry
 const store3 = diag.createDiagStore()
 const repairedHosts = new Map([['cf:office.example.com', { host: 'cf:office.example.com', pairId: 'pair_NEW', mode: 'tunnel' }]])
 assert.equal(store3.importPersisted(exported, repairedHosts), 0)
})

test('A03: POST /health bypasses adapter.list/options/collab/run completely, while /diagnostics summary & per-harness cap concurrency at 2', async () => {
 const dir = mkDir()
 const pair = writePaired(dir)
 let listCalls = 0
 let optionsCalls = 0
 let collabCalls = 0
 let releaseCodexOpt
 let releasePiOpt
 const codexOptStarted = new Promise(r => { releaseCodexOpt = r })
 const slowGate = { codex: null, pi: null }

 const adapter = {
  async index() {
   listCalls++
   await new Promise(r => setTimeout(r, 800))
   return {
    rows: [{ id: 't1', kind: 'Codex', title: 'Test', workspace: 'D:/work/p1', projectId: 'p1', time: Date.now(), busy: false }],
    fail: [],
    harnesses: [
     { id: 'Codex', name: 'Codex', protocol: 'stdio', supportsModels: true, features: {} },
     { id: 'Pi', name: 'Pi', protocol: 'http', supportsModels: true, features: {} },
     { id: 'OpenCode', name: 'OpenCode', protocol: 'http', supportsModels: true, features: {} }
    ]
   }
  },
  async options(kind) {
   optionsCalls++
   if (kind === 'Codex') {
    releaseCodexOpt()
    await new Promise(r => { slowGate.codex = r })
    return { models: [{ id: 'gpt-5', name: 'GPT-5' }] }
   }
   if (kind === 'Pi') {
    if (releasePiOpt) releasePiOpt()
    await new Promise(r => { slowGate.pi = r })
    return { models: [{ id: 'claude', name: 'Claude' }] }
   }
   return { models: [{ id: 'oc-1', name: 'OC-1' }] }
  }
 }
 const collabExporter = async () => { collabCalls++; return { tasks: [] } }
 const core = makeCore({ dir, adapter, collabExporter })
 const srv = core.createServer({ transport: 'tunnel' })
 await new Promise(r => srv.listen(0, '127.0.0.1', r))
 const { port } = srv.address()

 try {
  // 1. POST /health must NOT call list/options/collab and must return rapidly
  const t0 = Date.now()
  const h1 = await postJson(port, '/health', {}, pair.access)
  const elapsed = Date.now() - t0
  assert.equal(h1.status, 200)
  const hRes = h1.json
  assert.equal(hRes.ok, true)
  assert.equal(hRes.pairId, pair.pairId)
  assert.equal(hRes.transport, 'tunnel')
  assert.equal(hRes.features.healthV1, true)
  assert.equal(hRes.features.diagnosticsV2, true)
  assert.equal(listCalls, 0, '/health MUST NOT call adapter.list')
  assert.equal(optionsCalls, 0, '/health MUST NOT call adapter.options')
  assert.equal(collabCalls, 0, '/health MUST NOT call collabExporter')
  assert.ok(elapsed < 500, `expected fast /health, got ${elapsed}ms`)

  // 2. Unauthorized /health MUST be rejected with 401
  const bad = await postJson(port, '/health', {}, 'bad_key')
  assert.equal(bad.status, 401)

  // 3. POST /diagnostics mode='summary' does NOT invoke slow adapter.options
  const sum = await postJson(port, '/diagnostics', { mode: 'summary', force: true }, pair.access)
  assert.equal(sum.status, 200)
  const sumRes = sum.json
  assert.equal(sumRes.mode, 'summary')
  assert.equal(optionsCalls, 0, 'diagnostics summary MUST NOT serially probe models')
  assert.equal(sumRes.harnesses.length, 3)
  assert.equal(sumRes.harnesses[0].modelStatus, 'unchecked')

  // 4. POST /diagnostics mode='harness' coalesces duplicates and caps concurrent probes at 2 per pairId
  const piStarted = new Promise(r => { releasePiOpt = r })
  const pCodex1 = postJson(port, '/diagnostics', { mode: 'harness', harnessId: 'Codex' }, pair.access)
  await codexOptStarted
  const pCodex2 = postJson(port, '/diagnostics', { mode: 'harness', harnessId: 'Codex' }, pair.access)
  const pPi = postJson(port, '/diagnostics', { mode: 'harness', harnessId: 'Pi' }, pair.access)
  await piStarted

  // 3rd distinct harness while 2 are active returns busy cleanly without spawning a 3rd probe
  const oc = await postJson(port, '/diagnostics', { mode: 'harness', harnessId: 'OpenCode' }, pair.access)
  assert.equal(oc.status, 200)
  assert.equal(oc.json.harness.modelStatus, 'busy')
  assert.equal(optionsCalls, 2, 'duplicate Codex coalesced and 3rd OpenCode rejected as busy')

  // Meanwhile /health STILL finishes instantly while 2 model probes are stuck!
  const tHealth2 = Date.now()
  const h2 = await postJson(port, '/health', {}, pair.access)
  assert.equal(h2.status, 200)
  assert.equal(h2.json.ok, true)
  assert.ok(Date.now() - tHealth2 < 200)

  slowGate.codex()
  slowGate.pi()
  const [c1, c2, piRes] = await Promise.all([pCodex1, pCodex2, pPi])
  assert.equal(c1.json.harness.modelStatus, 'ok')
  assert.equal(c2.json.harness.modelCount, 1)
  assert.equal(piRes.json.harness.modelStatus, 'ok')
 } finally {
  await new Promise(r => srv.close(r))
  core.close()
  fs.rmSync(dir, { recursive: true, force: true })
 }
})

test('A04 & A05: error classification separates gateway/auth/cert/404, sticky auth invariant holds, stale probes dropped, and summary strips all sensitive canaries', () => {
 const gw = diag.classifyDiagError('gatewayError', { httpStatus: 502, transport: 'tunnel' })
 const unauth = diag.classifyDiagError('unauthorized', { httpStatus: 401, transport: 'tunnel' })
 const cert = diag.classifyDiagError('certificate', { transport: 'tailscale' })
 const old404 = diag.classifyDiagError('unsupported', { httpStatus: 404, transport: 'tunnel' })
 const to = diag.classifyDiagError('timeout', { transport: 'tunnel' })

 assert.equal(gw.category, 'gateway_error')
 assert.equal(gw.stopAutoRetry, false)
 assert.equal(gw.isLegacyUnsupported, false)
 assert.equal(unauth.category, 'unauthorized')
 assert.equal(unauth.stopAutoRetry, true)
 assert.equal(unauth.isLegacyUnsupported, false)
 assert.equal(cert.category, 'certificate')
 assert.equal(cert.stopAutoRetry, true)
 assert.equal(cert.isLegacyUnsupported, false)
 assert.equal(old404.isLegacyUnsupported, true)
 assert.equal(to.isLegacyUnsupported, false)
 assert.notEqual(gw.detail, unauth.detail)
 assert.notEqual(unauth.detail, cert.detail)

 const store = diag.createDiagStore()
 const host = 'cf:SECRET_CANARY_DOMAIN.corp.local'
 const s1 = store.beginProbe(host, 'pair_1', 'tunnel')
 store.recordLayers(host, 'pair_1', {
  transport: 'tunnel',
  httpStatus: 401,
  errorCategory: 'unauthorized',
  auth: { status: 'failed', note: '配对已失效' }
 }, s1)

 // Sticky auth failure: a subsequent probe success MUST NOT silently reset auth to ok!
 const s2 = store.beginProbe(host, 'pair_1', 'tunnel')
 store.recordLayers(host, 'pair_1', {
  transport: 'tunnel',
  httpStatus: 200,
  markSuccess: true,
  service: { status: 'ok', note: 'ok' },
  auth: { status: 'ok', note: 'should not overwrite' }
 }, s2)
 assert.equal(store.get(host, 'pair_1').auth.status, 'failed')

 // Stale probe rejection: s1 is older than s2 and MUST be ignored
 assert.equal(store.isProbeCurrent(host, 'pair_1', s1), false)
 assert.equal(store.recordLayers(host, 'pair_1', { version: '0.0.1-stale' }, s1), null)
 assert.notEqual(store.get(host, 'pair_1').version, '0.0.1-stale')

 // Anonymized summary MUST NOT leak host, device name, domain, path, or secret canary
 const summary = store.buildAnonymizedSummary(host, {
  pairId: 'pair_1',
  appVersion: '0.16.0',
  advice: '请检查网络'
 })
 const json = JSON.stringify(summary)
 assert.equal(json.includes('SECRET_CANARY'), false)
 assert.equal(json.includes('corp.local'), false)
 assert.equal(summary.transport, 'tunnel')
 assert.equal(summary.layers.auth, 'failed')
 assert.equal('device' in summary, false)
 assert.equal('host' in summary, false)
})
