import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import {createHash} from 'node:crypto'
import {makeHub,save} from '../desktop/hub.mjs'
import {digest} from '../desktop/history.mjs'
import {createUploadManager} from '../desktop/uploads.mjs'
import {harnessFeatures,autoProbeLocalCapabilities} from '../desktop/harnesses.mjs'
import {
 rootIdFor,listWorkspaceRoots,listDirectory,readWorkspaceFile,saveUploadedFileToWorkspace
} from '../desktop/workspace-files.mjs'

function mkTmp(prefix){
 return fs.mkdtempSync(path.join(os.tmpdir(),prefix))
}

function sha256(buf){
 return createHash('sha256').update(buf).digest('hex')
}

test('v0.10.0 workspace-files containment, sensitive blocking, markdown/html/image/binary read & safe upload', async () => {
 const ws = mkTmp('ah-ws-root-')
 const outside = mkTmp('ah-ws-outside-')
 try {
  fs.mkdirSync(path.join(ws, 'docs'), {recursive: true})
  fs.mkdirSync(path.join(ws, '.git'), {recursive: true})
  fs.mkdirSync(path.join(ws, '.ssh'), {recursive: true})
  fs.writeFileSync(path.join(ws, '目录说明.md'), '# D 盘目录说明\n\n| 目录 | 用途 |\n| --- | --- |\n| 工作/ | 代码仓库 |\n', 'utf8')
  fs.writeFileSync(path.join(ws, 'docs', 'report.html'), '<h1>Report</h1><script>alert(1)</script>', 'utf8')
  fs.writeFileSync(path.join(ws, 'docs', 'icon.svg'), '<svg><script>alert(1)</script></svg>', 'utf8')
  fs.writeFileSync(path.join(ws, '.env'), 'SECRET=123', 'utf8')
  fs.writeFileSync(path.join(ws, '.env.local'), 'SECRET=456', 'utf8')
  fs.writeFileSync(path.join(ws, 'private.key'), 'KEY', 'utf8')
  fs.writeFileSync(path.join(ws, '.git', 'config'), '[core]', 'utf8')
  fs.writeFileSync(path.join(ws, '.hidden-note.txt'), 'hi hidden', 'utf8')
  fs.writeFileSync(path.join(ws, 'bin.dat'), Buffer.from([0x00, 0x01, 0x02, 0x03]))
  // 1x1 PNG
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
  fs.writeFileSync(path.join(ws, 'pixel.png'), png)
  fs.writeFileSync(path.join(outside, 'secret.txt'), 'OUTSIDE', 'utf8')

  // Optional symlink escape test (works on platforms/permissions that allow symlinks or junctions)
  let symlinkCreated = false
  try {
   fs.symlinkSync(outside, path.join(ws, 'escape-link'), process.platform === 'win32' ? 'junction' : 'dir')
   symlinkCreated = true
  } catch {}

  // B1: os.homedir() & drive roots MUST be rejected by listWorkspaceRoots
  const rootsWithHome = listWorkspaceRoots([os.homedir(), ws, ws])
  assert.equal(rootsWithHome.length, 1, 'os.homedir() must NEVER be exposed as a workspace root')
  assert.equal(rootsWithHome[0].id, rootIdFor(fs.realpathSync(ws)))

  // H2: Ambiguous bare basename in allowedProjects MUST NOT expose colliding directories across parents
  const parentA = mkTmp('ah-col-a-')
  const parentB = mkTmp('ah-col-b-')
  const appA = path.join(parentA, 'app')
  const appB = path.join(parentB, 'app')
  fs.mkdirSync(appA); fs.mkdirSync(appB)
  try {
   const coll = listWorkspaceRoots([appA, appB], {allowedProjects: ['app']})
   assert.equal(coll.length, 0, 'ambiguous bare basename must not match colliding dirs')
   const exactId = listWorkspaceRoots([appA, appB], {allowedProjects: [rootIdFor(fs.realpathSync(appA))]})
   assert.equal(exactId.length, 1)
   assert.equal(exactId[0].dir, fs.realpathSync(appA))
  } finally {
   fs.rmSync(parentA, {recursive: true, force: true})
   fs.rmSync(parentB, {recursive: true, force: true})
  }

  // Directory listing hides dot-files by default and ALWAYS hides sensitive files & escaping symlinks
  const listDefault = listDirectory(ws, '')
  const namesDefault = listDefault.entries.map(e => e.name)
  assert.ok(namesDefault.includes('docs'))
  assert.ok(namesDefault.includes('目录说明.md'))
  assert.ok(namesDefault.includes('pixel.png'))
  assert.ok(!namesDefault.includes('.env'))
  assert.ok(!namesDefault.includes('.env.local'))
  assert.ok(!namesDefault.includes('private.key'))
  assert.ok(!namesDefault.includes('.hidden-note.txt'))
  assert.ok(!namesDefault.includes('.ssh'))
  if (symlinkCreated) assert.ok(!namesDefault.includes('escape-link'), 'escaping symlink must be filtered')
  // Directories sort before files
  assert.equal(listDefault.entries[0].isDir, true)

  // showHidden reveals benign dot-file, still hides sensitive ones
  const listHidden = listDirectory(ws, '', {showHidden: true})
  const namesHidden = listHidden.entries.map(e => e.name)
  assert.ok(namesHidden.includes('.hidden-note.txt'))
  assert.ok(!namesHidden.includes('.env'))
  assert.ok(!namesHidden.includes('private.key'))

  // Direct reads
  const md = readWorkspaceFile(ws, '目录说明.md')
  assert.equal(md.kind, 'markdown')
  assert.ok(md.content.includes('D 盘目录说明'))

  const html = readWorkspaceFile(ws, 'docs/report.html')
  assert.equal(html.kind, 'html')

  const svg = readWorkspaceFile(ws, 'docs/icon.svg')
  assert.equal(svg.kind, 'text', 'SVG must be treated as source-only text, never rendered image')

  const img = readWorkspaceFile(ws, 'pixel.png')
  assert.equal(img.kind, 'image')
  assert.ok(img.dataUrl.startsWith('data:image/png;base64,'))

  const bin = readWorkspaceFile(ws, 'bin.dat')
  assert.equal(bin.kind, 'binary')

  // Traversal, Windows trailing dots/spaces, reserved names & sensitive file blocks (B2)
  for (const bad of ['../secret.txt', 'docs/../../secret.txt', '/etc/passwd', 'C:\\Windows\\win.ini', 'private.key.', '.env.', 'docs/CON.txt', '.git /config']) {
   assert.throws(() => readWorkspaceFile(ws, bad), e => e.message === 'pathDenied' || e.message === 'sensitiveFile')
  }
  for (const sens of ['.env', '.env.local', 'private.key', '.git/config', '.git/HEAD']) {
   assert.throws(() => readWorkspaceFile(ws, sens), e => e.message === 'sensitiveFile')
  }
  if (symlinkCreated) {
   assert.throws(() => readWorkspaceFile(ws, 'escape-link/secret.txt'), e => e.message === 'pathDenied')
  }
  // Intra-workspace symlink pointing to .env must ALSO be blocked after realpathSync!
  try {
   fs.symlinkSync(path.join(ws, '.env'), path.join(ws, 'innocent.txt'), 'file')
   assert.throws(() => readWorkspaceFile(ws, 'innocent.txt'), e => e.message === 'sensitiveFile')
  } catch (e) {
   if (e?.code !== 'EPERM' && e?.code !== 'EACCES') throw e
  }

  // Non-overwriting save upload + B2/B3 extension & trailing-dot blocking
  const srcFile = path.join(outside, 'note.md')
  fs.writeFileSync(srcFile, '# Hello', 'utf8')
  const sv1 = saveUploadedFileToWorkspace(ws, 'docs', {filePath: srcFile, filename: 'note.md', allowedExts: ['.md', '.markdown']})
  assert.equal(sv1.name, 'note.md')
  assert.equal(sv1.relPath, 'docs/note.md')
  const sv2 = saveUploadedFileToWorkspace(ws, 'docs', {filePath: srcFile, filename: 'note.md', allowedExts: ['.md', '.markdown']})
  assert.equal(sv2.name, 'note (1).md')
  assert.throws(() => saveUploadedFileToWorkspace(ws, '', {filePath: srcFile, filename: '.env'}), e => e.message === 'sensitiveFile')
  assert.throws(() => saveUploadedFileToWorkspace(ws, '', {filePath: srcFile, filename: 'paired.json.'}), e => e.message === 'invalid')
  assert.throws(() => saveUploadedFileToWorkspace(ws, '', {filePath: srcFile, filename: 'evil.bat', allowedExts: ['.txt']}), e => e.message === 'unsupportedFile')
  assert.throws(() => saveUploadedFileToWorkspace(ws, '', {filePath: srcFile, filename: 'sneaky.html', allowedExts: ['.txt']}), e => e.message === 'unsupportedFile')
 } finally {
  fs.rmSync(ws, {recursive: true, force: true})
  fs.rmSync(outside, {recursive: true, force: true})
 }
})

test('v0.10.0 uploads expanded safe types (JSON/HTML/CSV/PY/DOCX) & magic-byte validation', () => {
 const dir = mkTmp('ah-up-0100-')
 const mgr = createUploadManager(dir)
 try {
  // Valid JSON uploaded with generic octet-stream MIME from Android SAF
  const jsonBuf = Buffer.from('{"hello":"world"}', 'utf8')
  const u1 = mgr.initUpload({pairId: 'p1', filename: 'config.json', mimeType: 'application/octet-stream', size: jsonBuf.length, sha256: sha256(jsonBuf)})
  mgr.appendChunk({pairId: 'p1', uploadId: u1.uploadId, offset: 0, buffer: jsonBuf})
  const f1 = mgr.finishUpload({pairId: 'p1', uploadId: u1.uploadId})
  assert.equal(f1.mimeType, 'application/json')

  // Valid DOCX (PK\x03\x04 magic bytes)
  const docxBuf = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00])
  const u2 = mgr.initUpload({pairId: 'p1', filename: 'spec.docx', mimeType: 'application/octet-stream', size: docxBuf.length, sha256: sha256(docxBuf)})
  mgr.appendChunk({pairId: 'p1', uploadId: u2.uploadId, offset: 0, buffer: docxBuf})
  const f2 = mgr.finishUpload({pairId: 'p1', uploadId: u2.uploadId})
  assert.equal(f2.filename, 'spec.docx')

  // Fake DOCX without PK header must fail finish with invalidFile
  const badDocx = Buffer.from('NOT A ZIP FILE', 'utf8')
  const u3 = mgr.initUpload({pairId: 'p1', filename: 'fake.docx', mimeType: 'application/octet-stream', size: badDocx.length, sha256: sha256(badDocx)})
  mgr.appendChunk({pairId: 'p1', uploadId: u3.uploadId, offset: 0, buffer: badDocx})
  assert.throws(() => mgr.finishUpload({pairId: 'p1', uploadId: u3.uploadId}), e => e.message === 'invalidFile')

  // B4: Disallowed executables/scripts/SVG MUST fail init with unsupportedFile EVEN when sent with mimeType: text/plain!
  for (const badName of ['tool.exe', 'drop.bat', 'run.cmd', 'pwn.vbs', 'x.hta', 'x.svg', 'script.ps1', 'script.sh']) {
   const b = Buffer.from('echo hi', 'utf8')
   assert.throws(
    () => mgr.initUpload({pairId: 'p1', filename: badName, mimeType: 'text/plain', size: b.length, sha256: sha256(b)}),
    e => e.message === 'unsupportedFile',
    `${badName} as text/plain must be rejected`
   )
  }
 } finally {
  mgr.close()
  fs.rmSync(dir, {recursive: true, force: true})
 }
})

test('v0.10.0 wildcard model capability (*), live auto-probe for Pi/CLI & manual probe preservation', async () => {
 const dir = mkTmp('ah-cap-0100-')
 const prevHome = process.env.AGENTHUB_HOME
 // Mock local Pi Web server
 const piSrv = http.createServer((req, res) => {
  if (req.url === '/api/sessions') {
   res.writeHead(200, {'Content-Type': 'application/json'})
   res.end(JSON.stringify({sessions: []}))
   return
  }
  res.writeHead(404); res.end()
 })
 await new Promise(ok => piSrv.listen(0, '127.0.0.1', ok))
 const piPort = piSrv.address().port
 try {
  process.env.AGENTHUB_HOME = dir
  const harnesses = [
   {id: 'Pi', protocol: 'pi'},
   {id: 'Codex', protocol: 'codex', command: 'codex'}
  ]
  const res = await autoProbeLocalCapabilities(dir, {
   piConfigProvider: () => ({url: `http://127.0.0.1:${piPort}`, headers: {}}),
   harnesses,
   versionDetector: () => 'codex-cli 0.99.0'
  })
  assert.equal(res.updated, true)
  // Wildcard '*' matches ANY requested model for Pi and Codex
  const piFeat = harnessFeatures({id: 'Pi', protocol: 'pi'}, {model: 'anthropic::claude-sonnet-4'})
  assert.equal(piFeat.images, 'verified')
  assert.equal(piFeat.files, 'verified')

  const cxFeat = harnessFeatures({id: 'Codex', protocol: 'codex'}, {currentToolVersion: 'codex-cli 0.99.0', model: 'gpt-5.4'})
  assert.equal(cxFeat.images, 'verified')
  assert.equal(cxFeat.files, 'verified')

  // Version bump still invalidates CLI auto-probe
  const cxStale = harnessFeatures({id: 'Codex', protocol: 'codex'}, {currentToolVersion: 'codex-cli 0.100.0', model: 'gpt-5.4'})
  assert.equal(cxStale.images, 'unverified')
  assert.equal(cxStale.staleReason, 'tool_version_changed')

  // H1: Explicit manual probes (BOTH verified model-specific AND failed 'unverified' AND legacy flat!) MUST NOT be overwritten!
  const manualCap = {
   Codex: {
    items: {
     images: {status: 'verified', probedAt: '2026-12-28T00:00:00Z', toolVersion: 'codex-cli 0.99.0', actualModel: 'model-B', source: 'manual-e2e'},
     files: {status: 'unverified', probedAt: '2026-12-28T00:00:00Z', toolVersion: 'codex-cli 0.99.0', actualModel: '', source: 'manual-e2e'}
    }
   },
   Antigravity: {
    images: 'verified', files: 'unverified', probedAt: '2026-12-28T00:00:00Z', toolVersion: 'agy 1.0', model: 'gemini-pro', source: 'local-e2e'
   }
  }
  fs.writeFileSync(path.join(dir, 'capabilities.json'), JSON.stringify(manualCap), 'utf8')
  await autoProbeLocalCapabilities(dir, {
   piConfigProvider: () => null,
   harnesses: [
    {id: 'Codex', protocol: 'codex', command: 'codex'},
    {id: 'Antigravity', protocol: 'antigravity', command: 'agy'},
    {id: 'OpenCode', protocol: 'opencode', command: 'opencode'}
   ],
   versionDetector: h => h.id === 'Codex' ? 'codex-cli 0.99.0' : h.id === 'Antigravity' ? 'agy 1.0' : 'opencode 1.2'
  })
  const afterManual = harnessFeatures({id: 'Codex', protocol: 'codex'}, {currentToolVersion: 'codex-cli 0.99.0', model: 'model-C'})
  assert.equal(afterManual.images, 'unverified', 'manual model-B probe must be preserved and reject model-C')
  assert.equal(afterManual.files, 'unverified', 'manual failed/unverified probe must NOT be overwritten to verified')
  const agyLegacy = harnessFeatures({id: 'Antigravity', protocol: 'antigravity'}, {currentToolVersion: 'agy 1.0', model: 'other-model'})
  assert.equal(agyLegacy.images, 'unverified', 'legacy flat manual model probe must be preserved')
  const ocFeat = harnessFeatures({id: 'OpenCode', protocol: 'opencode'}, {currentToolVersion: 'opencode 1.2', model: 'deepseek-r1'})
  assert.equal(ocFeat.files, 'verified', 'OpenCode workspace-staged files auto-probed')
  assert.equal(ocFeat.images, 'unverified', 'OpenCode images must NOT be auto-wildcarded without probe')
 } finally {
  process.env.AGENTHUB_HOME = prevHome
  piSrv.close()
  fs.rmSync(dir, {recursive: true, force: true})
 }
})

test('v0.10.0 hub /files/* endpoints & direct upload into workspace', async () => {
 const dir = mkTmp('ah-hub-files-')
 const ws = mkTmp('ah-hub-ws-')
 fs.writeFileSync(path.join(ws, 'README.md'), '# Workspace Ready', 'utf8')
 fs.writeFileSync(path.join(ws, '.env'), 'SECRET=1', 'utf8')
 const access = 'a'.repeat(64)
 save(path.join(dir, 'paired.json'), {
  pairId: 'p010', mode: 'tunnel', peer: 'tunnel', hash: digest(access),
  control: true, approve: true, upload: true, collab: false, artifacts: false, at: Date.now()
 })
 const adapter = {
  index: async () => ({
   rows: [{id: 't1', kind: 'Pi', title: 'Pi Chat', time: Date.now(), cwd: ws, workspace: path.basename(ws), rootId: rootIdFor(fs.realpathSync(ws))}],
   fail: [],
   capabilities: ['Pi'],
   harnesses: [{id: 'Pi', name: 'Pi', protocol: 'pi', features: {images: 'verified', files: 'verified'}}]
  }),
  listAllWorkspaceDirs: async () => [{dir: ws, projectIds: ['proj1']}],
  history: async () => ({messages: [], busy: false, partial: false, revision: 'r1'}),
  isKnownKind: k => k === 'Pi'
 }
 const srv = makeHub({dir, adapter, tunnel: true})
 await new Promise(ok => srv.listen(0, '127.0.0.1', ok))
 const base = `http://127.0.0.1:${srv.address().port}`
 const hdr = {Authorization: `Bearer ${access}`, 'Content-Type': 'application/json'}
 try {
  const ver = await (await fetch(`${base}/version`, {method: 'POST', headers: hdr, body: '{}'})).json()
  assert.equal(ver.version, '0.10.0')
  assert.equal(ver.features.workspaceFiles, true)

  const rootsRes = await (await fetch(`${base}/files/roots`, {method: 'POST', headers: hdr, body: '{}'})).json()
  assert.equal(rootsRes.roots.length, 1)
  const rid = rootsRes.roots[0].id

  const listRes = await (await fetch(`${base}/files/list`, {method: 'POST', headers: hdr, body: JSON.stringify({rootId: rid, path: ''})})).json()
  assert.deepEqual(listRes.entries.map(e => e.name), ['README.md'])

  const readRes = await (await fetch(`${base}/files/read`, {method: 'POST', headers: hdr, body: JSON.stringify({rootId: rid, path: 'README.md'})})).json()
  assert.equal(readRes.kind, 'markdown')
  assert.equal(readRes.content, '# Workspace Ready')

  const sensRes = await fetch(`${base}/files/read`, {method: 'POST', headers: hdr, body: JSON.stringify({rootId: rid, path: '.env'})})
  assert.equal(sensRes.status, 403)
  assert.equal((await sensRes.json()).error, 'sensitiveFile')

  // Upload a markdown file and save directly into workspace root
  const payload = Buffer.from('# Uploaded Notes\n', 'utf8')
  const init = await (await fetch(`${base}/uploads/init`, {
   method: 'POST', headers: hdr,
   body: JSON.stringify({filename: 'notes.md', mimeType: 'text/markdown', size: payload.length, sha256: sha256(payload)})
  })).json()
  await fetch(`${base}/uploads/chunk`, {
   method: 'POST',
   headers: {Authorization: `Bearer ${access}`, 'Content-Type': 'application/octet-stream', 'X-Upload-Id': init.uploadId, 'X-Upload-Offset': '0'},
   body: payload
  })
  await fetch(`${base}/uploads/finish`, {method: 'POST', headers: hdr, body: JSON.stringify({uploadId: init.uploadId})})
  // B3: Attempting to rename a .md upload to .bat via /files/save-upload MUST be rejected (400 unsupportedFile)!
  const badRename = await fetch(`${base}/files/save-upload`, {
   method: 'POST', headers: hdr,
   body: JSON.stringify({rootId: rid, dir: '', uploadId: init.uploadId, filename: 'evil.bat'})
  })
  assert.equal(badRename.status, 400)
  assert.equal((await badRename.json()).error, 'unsupportedFile')

  const saved = await (await fetch(`${base}/files/save-upload`, {
   method: 'POST', headers: hdr,
   body: JSON.stringify({rootId: rid, dir: '', uploadId: init.uploadId, filename: 'notes.md'})
  })).json()
  assert.equal(saved.ok, true)
  assert.equal(saved.relPath, 'notes.md')
  assert.equal(fs.readFileSync(path.join(ws, 'notes.md'), 'utf8'), '# Uploaded Notes\n')
 } finally {
  await new Promise(ok => srv.close(ok))
  fs.rmSync(dir, {recursive: true, force: true})
  fs.rmSync(ws, {recursive: true, force: true})
 }
})
