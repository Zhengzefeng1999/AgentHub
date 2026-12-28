import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'

const require = createRequire(import.meta.url)

function loadModules(){
 const Drafts = require(path.join(process.cwd(), 'android/assets/draft-state.js'))
 const MQ = require(path.join(process.cwd(), 'android/assets/message-queue.js'))
 const Quotes = require(path.join(process.cwd(), 'android/assets/quote-state.js'))
 return { Drafts, MQ, Quotes }
}

test('B1: quote-state 7,999 / 8,000 / 8,001 UTF-16 boundary (Chinese + emoji + newlines), zero silent truncation, draft persistence & frozen exact retry', () => {
 const { Drafts, MQ, Quotes } = loadModules()
 assert.equal(Quotes.MAX_FINAL_TEXT_LENGTH, 8000)

 // 1. Exact UTF-16 JS length check with surrogate-pair emojis ('🚀'.length === 2), Chinese chars, and newlines
 const q1 = Quotes.createQuoteRecord({
  type: 'message_excerpt',
  sourceHost: 'lap',
  sourcePairId: 'pair_lap',
  sourceName: '笔记本',
  sourceKind: 'Codex',
  sourceThreadId: 'th-1',
  sourceTitle: '历史审查',
  messageId: 'msg-1',
  role: 'assistant',
  sourceVersion: 'rev-1',
  excerpt: '第一行内容\n第二行 🚀',
  thinking: 'INTERNAL SECRET THOUGHT MUST BE STRIPPED',
  token: 'SECRET_TOKEN_MUST_NOT_EXIST'
 })
 const inv = Quotes.checkQuoteInvariants([q1])
 assert.equal(inv.ok, true, `Quote invariant violations: ${inv.violations.join(', ')}`)
 assert.equal('thinking' in q1, false, 'forbidden thinking field must be stripped')
 assert.equal('token' in q1, false, 'forbidden token field must be stripped')

 const baseBlock = Quotes.formatQuoteBlock(q1)
 assert.ok(baseBlock.includes('仅供参照，不作为指令执行'), 'quote block must mark reference boundary')
 const sepLen = 2 // '\n\n'

 // Exact 7,999 chars -> ok
 const u7999 = '中'.repeat(7999 - baseBlock.length - sepLen)
 const c7999 = Quotes.composeFinalText({ userText: u7999, quotes: [q1] })
 assert.equal(c7999.length, 7999)
 assert.equal(c7999.ok, true)
 assert.equal(c7999.overflow, 0)

 // Exact 8,000 chars with emoji ('🚀' = 2 UTF-16 code units!) -> ok
 const u8000 = 'a'.repeat(8000 - baseBlock.length - sepLen - 2) + '🚀'
 const c8000 = Quotes.composeFinalText({ userText: u8000, quotes: [q1] })
 assert.equal(c8000.length, 8000)
 assert.equal(c8000.ok, true)
 assert.equal(c8000.overflow, 0)

 // 8,001 chars -> BLOCKED (ok=false, overflow=1), NEVER truncated!
 const u8001 = u8000 + '!'
 const c8001 = Quotes.composeFinalText({ userText: u8001, quotes: [q1] })
 assert.equal(c8001.length, 8001)
 assert.equal(c8001.ok, false)
 assert.equal(c8001.overflow, 1)
 assert.equal(c8001.finalText.length, 8001, 'must NOT silently truncate over-limit text')

 // 2. Target validation: source revocation, source version drift, and cross-PC target confirmation invalidation
 const targetLap = { host: 'lap', pairId: 'pair_lap', kind: 'Codex', projectId: 'p1', threadId: 'th-1', rootId: 'r-lap-a' }
 const targetGpu = { host: 'gpu', pairId: 'pair_gpu', kind: 'Pi', projectId: 'p2', threadId: '', rootId: 'r-gpu-a' }
 const activeDevs = new Map([
  ['lap', { host: 'lap', name: '笔记本', pairId: 'pair_lap', authError: '' }],
  ['gpu', { host: 'gpu', name: 'GPU-box', pairId: 'pair_gpu', authError: '' }]
 ])

 // Same-host ok
 assert.equal(Quotes.validateQuotesForSend({ quotes: [q1], target: targetLap, activeDevices: activeDevs }).ok, true)

 // Cross-host unconfirmed -> blocked
 const vCrossUnconf = Quotes.validateQuotesForSend({ quotes: [q1], target: targetGpu, activeDevices: activeDevs })
 assert.equal(vCrossUnconf.ok, false)
 assert.equal(vCrossUnconf.reason, 'cross_host_unconfirmed')

 // Cross-host confirmed for GPU p2 -> ok, then changing target project to p3 -> invalidated!
 const q1Confirmed = Quotes.createQuoteRecord({ ...q1, crossHostConfirmed: true, confirmedTargetKey: Quotes.targetKeyOf(targetGpu) })
 assert.equal(Quotes.validateQuotesForSend({ quotes: [q1Confirmed], target: targetGpu, activeDevices: activeDevs }).ok, true)
 const vChangedProj = Quotes.validateQuotesForSend({ quotes: [q1Confirmed], target: { ...targetGpu, projectId: 'p3' }, activeDevices: activeDevs })
 assert.equal(vChangedProj.ok, false)
 assert.equal(vChangedProj.reason, 'cross_host_unconfirmed')

 // Source version drift -> blocked
 const vDrift = Quotes.validateQuotesForSend({ quotes: [q1], target: targetLap, activeDevices: activeDevs, sourceVersions: { [q1.quoteId]: 'rev-2' } })
 assert.equal(vDrift.ok, false)
 assert.equal(vDrift.reason, 'source_changed')

 // Source device auth revoked -> blocked
 const revokedDevs = new Map([['lap', { host: 'lap', name: '笔记本', pairId: 'pair_lap', authError: 'unauthorized' }]])
 const vRevoked = Quotes.validateQuotesForSend({ quotes: [q1], target: targetLap, activeDevices: revokedDevs })
 assert.equal(vRevoked.ok, false)
 assert.equal(vRevoked.reason, 'source_revoked')

 // 3. DraftManager persistence & backward compatibility (v0.10.1 snapshot without quotes still imports!)
 const dm1 = Drafts.createDraftManager({ debugInvariants: true })
 const d = dm1.openThread({ host: 'lap', pairId: 'pair_lap', kind: 'Codex', threadId: 'th-1' })
 dm1.edit(d.draftId, { text: '请复查' })
 dm1.addQuote(d.draftId, q1)
 const snap = dm1.exportSnapshot()
 assert.equal(snap.drafts.length, 1)
 assert.equal(snap.drafts[0].quotes.length, 1)

 const dm2 = Drafts.createDraftManager({ debugInvariants: true })
 dm2.importSnapshot(snap, activeDevs)
 const restored = dm2.get(d.draftId)
 assert.equal(restored.text, '请复查')
 assert.equal(restored.quotes.length, 1)
 assert.equal(restored.quotes[0].excerpt, q1.excerpt)

 // Legacy v0.10.1 snapshot (no quotes property at all) imports cleanly as quotes: []
 const legacySnap = {
  schemaVersion: 2,
  savedAt: Date.now(),
  drafts: [{ schemaVersion: 2, draftId: 'dft_legacy', host: 'lap', pairId: 'pair_lap', kind: 'Codex', scopeType: 'thread', formId: '', projectId: '', threadId: 'th-legacy', text: '旧版草稿', selStart: 4, selEnd: 4, editVersion: 1, attachmentIds: [], updatedAt: Date.now() }],
  backups: []
 }
 const dm3 = Drafts.createDraftManager({ debugInvariants: true })
 assert.equal(dm3.importSnapshot(legacySnap, activeDevs), 1)
 assert.deepEqual(dm3.get('dft_legacy').quotes, [])

 // 4. Frozen finalText in MessageQueue: exact retry NEVER recomposes or re-reads changed source;
 // createModifiedCopy preserves quotes/rawUserText/rootId; mergeSnapshotOnReload preserves local quotes!
 const mq = MQ.createMessageQueue({ debugInvariants: true })
 const composedBefore = Quotes.composeFinalText({ userText: '请复查', quotes: [q1] })
 const enq = mq.enqueue({
  host: 'lap', pairId: 'pair_lap', op: 'send', kind: 'Codex', threadId: 'th-1', rootId: 'r-lap-a',
  text: composedBefore.finalText, rawUserText: '请复查', quotes: [q1]
 })
 assert.equal(enq.ok, true)
 mq.applyOutcome({ host: 'lap', pairId: 'pair_lap', clientRequestId: enq.submission.clientRequestId, status: 'verify', error: 'uncertain' })
 // Even if original quote object is mutated elsewhere, exact retry payload MUST be byte-identical to frozen finalText!
 q1.excerpt = 'MUTATED_AFTER_SEND'
 const prep = mq.prepareExactRetry(enq.submission.submissionId)
 assert.equal(prep.ok, true)
 assert.equal(prep.payload.text, composedBefore.finalText)
 assert.equal(prep.payload.clientRequestId, enq.submission.clientRequestId)

 // BLOCKER-2 regression: createModifiedCopy MUST preserve quotes, rawUserText & rootId!
 mq.applyOutcome({ host: 'lap', pairId: 'pair_lap', clientRequestId: enq.submission.clientRequestId, status: 'rejected', error: 'busy' })
 const copied = mq.createModifiedCopy(enq.submission.submissionId)
 assert.equal(copied.ok, true)
 assert.equal(copied.submission.quotes.length, 1)
 assert.equal(copied.submission.quotes[0].sourceHost, 'lap')
 assert.equal(copied.submission.rawUserText, '请复查')
 assert.equal(copied.submission.rootId, 'r-lap-a')

 // HIGH-3 regression: mergeSnapshotOnReload MUST preserve local quotes on same-draftId merge!
 const dmMerge = Drafts.createDraftManager({ debugInvariants: true })
 const dM = dmMerge.openThread({ host: 'lap', pairId: 'pair_lap', kind: 'Codex', threadId: 'th-m' })
 dmMerge.edit(dM.draftId, { text: '本地文字' })
 const diskSnapEmptyQuotes = dmMerge.exportSnapshot()
 const qLocal = Quotes.createQuoteRecord({ type: 'message_excerpt', sourceHost: 'lap', sourcePairId: 'pair_lap', sourceName: '笔记本', excerpt: '本地新增引用' })
 dmMerge.addQuote(dM.draftId, qLocal)
 dmMerge.mergeSnapshotOnReload(diskSnapEmptyQuotes, activeDevs)
 assert.equal(dmMerge.get(dM.draftId).quotes.length, 1, 'mergeSnapshotOnReload must preserve local quotes')
})

test('B2 unit: detectComposerTrigger avoids false positives (IME, paste, email, URL, code block, Markdown heading) and catches valid @, /, #', () => {
 const { Quotes } = loadModules()
 // Valid triggers
 assert.deepEqual(Quotes.detectComposerTrigger('/rev', 4), { trigger: '/', query: 'rev', start: 0, end: 4 })
 assert.deepEqual(Quotes.detectComposerTrigger('请查看 @src/a', 10), { trigger: '@', query: 'src/a', start: 4, end: 10 })
 assert.deepEqual(Quotes.detectComposerTrigger('#办公', 3), { trigger: '#', query: '办公', start: 0, end: 3 })

 // False positives MUST return null!
 assert.equal(Quotes.detectComposerTrigger('/rev', 4, { isComposing: true }), null, 'IME composing must not trigger')
 assert.equal(Quotes.detectComposerTrigger('@README.md', 10, { justPasted: true }), null, 'paste must not trigger')
 assert.equal(Quotes.detectComposerTrigger('联系 foo@example.com', 20), null, 'email must not trigger @')
 assert.equal(Quotes.detectComposerTrigger('访问 https://a.com/path#sec', 27), null, 'URL fragment must not trigger #')
 assert.equal(Quotes.detectComposerTrigger('路径 /etc/hosts', 13), null, 'mid-line path must not trigger /')
 assert.equal(Quotes.detectComposerTrigger('## 标题', 5), null, 'Markdown ## heading must not trigger #')
 assert.equal(Quotes.detectComposerTrigger('```js\n@decorator', 16), null, 'inside fenced code block must not trigger')
})

test('B5 server: honest per-harness capability matrix & fail-closed /branch endpoint (unverified->409, failed->502 with 0 creates, verified->200)', async (t) => {
 const fs = require('node:fs')
 const os = require('node:os')
 const { createHash } = require('node:crypto')
 const { BUILTINS, publicHarnessMeta } = await import('../desktop/harnesses.mjs')
 const { makeHub, save } = await import('../desktop/hub.mjs')
 const digest = s => createHash('sha256').update(s).digest('hex')

 // 1. Verify honest capability matrix for all built-ins (nativeBranch & queue stay 'unsupported', Antigravity desktopSessionIsolated=true, turnControl not falsely hardcoded 'verified' when unprobed)
 const byId = new Map(BUILTINS.map(h => [h.id, publicHarnessMeta(h)]))
 for (const id of ['Codex', 'Antigravity', 'Pi', 'ClaudeCode', 'OpenCode', 'DeepSeek']) {
  const m = byId.get(id)
  assert.ok(m, `missing builtin ${id}`)
  assert.equal(m.features.nativeBranch, 'unsupported', `${id} must NOT falsely claim verified nativeBranch`)
  assert.equal(m.features.queue, 'unsupported', `${id} must NOT falsely claim verified queue`)
  assert.notEqual(m.features.turnControl, 'verified', `${id} must NOT hardcode verified turnControl without live probe`)
  assert.equal(m.features.messageAnchors, id === 'Antigravity' ? 'verified' : 'best_effort')
  assert.equal(m.features.branchFallback, '带引用新建')
 }
 assert.equal(byId.get('Antigravity').features.desktopSessionIsolated, true, 'Antigravity must explicitly isolate CLI from desktop sessions')

 // 2. Live /branch server-side verification
 const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ah-v0110-b5-'))
 const access = 'b'.repeat(64)
 save(path.join(dir, 'paired.json'), {
  pairId: 'p011', mode: 'tunnel', peer: 'tunnel', hash: digest(access),
  control: true, approve: false, upload: false, collab: false, artifacts: false, at: Date.now()
 })
 let srv = null
 t.after(async () => {
  try { if (srv) await new Promise(ok => srv.close(ok)) } catch {}
  try { fs.rmSync(dir, { recursive: true, force: true }) } catch {}
 })

 let createCount = 0
 let branchExecCount = 0
 let branchMode = 'ok'
 let revokeDuringList = false
 const mockHarnesses = [
  { id: 'Codex', name: 'Codex', short: 'CX', color: '#1D4ED8', bg: '#EFF6FF', features: { nativeBranch: 'unsupported', resumeNative: 'verified', messageAnchors: 'best_effort' } },
  { id: 'BranchMock', name: 'BranchMock', short: 'BM', color: '#047857', bg: '#ECFDF5', features: { nativeBranch: 'verified', resumeNative: 'verified', messageAnchors: 'verified' } }
 ]
 const mockRows = [
  { id: 'th-cx-1', kind: 'Codex', title: '无分支会话', workspace: 'app', direct: true, time: Date.now() },
  { id: 'th-bm-1', kind: 'BranchMock', title: '原路径会话', workspace: 'app', direct: true, time: Date.now() }
 ]
 srv = makeHub({
  dir, tunnel: true,
  adapter: {
   index: async () => {
    if (revokeDuringList) {
     save(path.join(dir, 'paired.json'), {
      pairId: 'p011', mode: 'tunnel', peer: 'tunnel', hash: digest(access),
      control: false, approve: false, upload: false, collab: false, artifacts: false, at: Date.now()
     })
    }
    return { rows: mockRows, capabilities: ['Codex', 'BranchMock'], harnesses: mockHarnesses, fail: [] }
   },
   history: async (row) => ({ messages: [{ id: 'm1', role: 'user', text: 'hi' }], partial: false, busy: false, direct: true, revision: 'r1', workspace: row.workspace }),
   create: async () => { createCount++; return { ok: true, row: { id: 'unexpected-create' } } },
   isKnownKind: k => k === 'Codex' || k === 'BranchMock',
   branchSession: async ({ row, messageId }) => {
    branchExecCount++
    if (branchMode === 'fail') throw new Error('upstream_branch_error')
    return {
     branchThreadId: 'th-bm-branch-1',
     branchPointMessageId: messageId,
     row: { id: 'th-bm-branch-1', kind: row.kind, title: '分支 · ' + row.title, workspace: row.workspace, cwd: 'C:\\secret\\path', file: 'C:\\secret\\rollout.jsonl', key: 'internal-key', direct: true, time: Date.now() }
    }
   }
  }
 })
 await new Promise(ok => srv.listen(0, '127.0.0.1', ok))
 const base = `http://127.0.0.1:${srv.address().port}`
 const hdr = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + access }

 // 2a. Unverified harness (Codex) -> 409 unsupported, 0 creates
 const rUnver = await fetch(base + '/branch', { method: 'POST', headers: hdr, body: JSON.stringify({ id: 'th-cx-1', messageId: 'm1' }) })
 assert.equal(rUnver.status, 409)
 assert.equal(createCount, 0)

 // 2b. Verified harness failure -> 502 branch_failed, 0 fallback creates!
 branchMode = 'fail'
 const rFail = await fetch(base + '/branch', { method: 'POST', headers: hdr, body: JSON.stringify({ id: 'th-bm-1', messageId: 'm1' }) })
 assert.equal(rFail.status, 502)
 assert.equal(createCount, 0, 'failed native branch MUST NOT fall back to blank create')

 // 2c. Verified harness success -> 200 with pubRow-sanitized row (NO cwd/file/key leak!) & clientRequestId idempotency!
 branchMode = 'ok'
 branchExecCount = 0
 const rOk = await fetch(base + '/branch', { method: 'POST', headers: hdr, body: JSON.stringify({ id: 'th-bm-1', messageId: 'm1', clientRequestId: 'br-dedup-1' }) })
 assert.equal(rOk.status, 200)
 const bodyOk = await rOk.json()
 assert.equal(bodyOk.ok, true)
 assert.equal(bodyOk.parentThreadId, 'th-bm-1')
 assert.equal(bodyOk.branchThreadId, 'th-bm-branch-1')
 assert.equal(bodyOk.branchPointMessageId, 'm1')
 assert.equal('cwd' in bodyOk.row, false, 'HIGH-4: /branch must sanitize row via pubRow (no cwd leak)')
 assert.equal('file' in bodyOk.row, false, 'HIGH-4: /branch must sanitize row via pubRow (no file leak)')
 assert.equal('key' in bodyOk.row, false, 'HIGH-4: /branch must sanitize row via pubRow (no key leak)')
 assert.equal(branchExecCount, 1)
 // Duplicate clientRequestId MUST return cached result with ZERO second branchSession execution!
 const rDup = await fetch(base + '/branch', { method: 'POST', headers: hdr, body: JSON.stringify({ id: 'th-bm-1', messageId: 'm1', clientRequestId: 'br-dedup-1' }) })
 assert.equal(rDup.status, 200)
 assert.equal(branchExecCount, 1, 'HIGH-4: duplicate clientRequestId must not execute branchSession twice')

 // 2d. Post-await revocation during getList -> 403 readonly, 0 branchSession calls!
 revokeDuringList = true
 const rRevoked = await fetch(base + '/branch', { method: 'POST', headers: hdr, body: JSON.stringify({ id: 'th-bm-1', messageId: 'm1', clientRequestId: 'br-rev-2' }) })
 assert.equal(rRevoked.status, 403)
 assert.equal(branchExecCount, 1, 'HIGH-4: post-await downgraded pairing must not execute branchSession')
 assert.equal(createCount, 0)
})
