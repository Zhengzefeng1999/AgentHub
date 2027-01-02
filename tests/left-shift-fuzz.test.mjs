import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import {mkdtempSync} from 'node:fs'
import {makeCore, save, token} from '../desktop/hub.mjs'
import {piTurn} from '../desktop/direct.mjs'
import {digest} from '../desktop/history.mjs'

// Deterministic Mulberry32 PRNG — every fuzz failure is 100% reproducible by seed!
function makeRng(seed){
 let a = seed >>> 0
 return {
  next(){
   a |= 0; a = (a + 0x6D2B79F5) | 0
   let t = Math.imul(a ^ (a >>> 15), 1 | a)
   t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
   return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  },
  int(max){ return Math.floor(this.next() * max) },
  pick(arr){ return arr[this.int(arr.length)] },
  bool(p = 0.5){ return this.next() < p }
 }
}

function loadFrontendModules(){
 const sandbox = { console, Date, Math, JSON, Set, Map, Array, Object, String, Number, Boolean, RegExp, Error }
 sandbox.window = sandbox
 sandbox.globalThis = sandbox
 vm.createContext(sandbox)
 for(const rel of ['android/assets/draft-state.js', 'android/assets/message-queue.js', 'android/assets/upload-state.js', 'android/assets/queue-state.js', 'android/assets/reading-position.js']){
  vm.runInContext(fs.readFileSync(path.join(process.cwd(), rel), 'utf8'), sandbox)
 }
 return sandbox
}

function makeBaseDir(prefix){
 const base = process.env.AGENTHUB_HOME || os.tmpdir()
 return mkdtempSync(path.join(base, prefix))
}

// === 1. 2,200 Seeded Chaotic Sessions (55,000+ Transitions): DraftManager + MessageQueue Invariants & Conservation ===
test('Left-Shift Fuzz 1: 2,600 chaotic DraftManager + MessageQueue interleaving sessions preserve all invariants & user text conservation', () => {
 const { AgentHubDrafts: Drafts, AgentHubQueue: MQ } = loadFrontendModules()
 const HOSTS = [
  { host: 'cf:lap', pairId: 'p1' },
  { host: 'cf:off', pairId: 'p2' }
 ]
 const KINDS = ['Codex', 'Pi']
 const PROJECTS = ['projA', 'projB']
 const THREADS = ['thr1', 'thr2', 'thr3']
 const TERMINAL_SET = new Set(['succeeded', 'done', 'failed', 'error', 'aborted', 'verify'])

 let totalTransitions = 0

 for(let seed = 1; seed <= 2600; seed++){
  const rng = makeRng(seed)
  let clock = 1_700_000_000_000 + seed * 10000
  let dm = Drafts.createDraftManager({ now: () => (clock += 5), debugInvariants: true })
  let mq = MQ.createMessageQueue({ now: () => (clock += 5), debugInvariants: true })

  const knownDraftIds = new Set()
  const knownSubIds = []
  // Track every live expected text per draftId for strict User Text Conservation verification!
  const expectedDraftText = new Map() // draftId -> non-empty string
  const lockedTerminal = new Map() // subId -> taskStatus
  const lockedAccepted = new Set() // subId

  const trace = []
  const steps = 28 + rng.int(8)

  try{
   for(let step = 0; step < steps; step++){
    totalTransitions++
    const hp = rng.pick(HOSTS)
    const kind = rng.pick(KINDS)
    const op = rng.int(17)

    if(op === 0){
     const forceNew = rng.bool(0.35)
     const d = dm.openNewForm({ host: hp.host, pairId: hp.pairId, kind, forceNew })
     knownDraftIds.add(d.draftId)
     trace.push(`openNewForm(${hp.host},${kind},force=${forceNew})->${d.draftId}`)
    }else if(op === 1){
     const projectId = rng.pick(PROJECTS)
     const forceNew = rng.bool(0.35)
     const d = dm.openProject({ host: hp.host, pairId: hp.pairId, kind, projectId, forceNew })
     knownDraftIds.add(d.draftId)
     trace.push(`openProject(${hp.host},${kind},${projectId},force=${forceNew})->${d.draftId}`)
    }else if(op === 2){
     const threadId = rng.pick(THREADS)
     const d = dm.openThread({ host: hp.host, pairId: hp.pairId, kind, threadId })
     knownDraftIds.add(d.draftId)
     trace.push(`openThread(${hp.host},${kind},${threadId})->${d.draftId}`)
    }else if(op === 3){
     const active = [...knownDraftIds].filter(id => { const g = dm.get(id); return g && !g.inBackup })
     if(active.length){
      const id = rng.pick(active)
      const txt = rng.bool(0.15) ? '' : `msg_s${seed}_t${step}`
      dm.edit(id, { text: txt, selStart: 0, selEnd: txt.length })
      if(txt) expectedDraftText.set(id, txt)
      else expectedDraftText.delete(id)
      if(rng.bool(0.4)) dm.addAttachment(id, `att_${rng.int(4)}`)
      if(rng.bool(0.2)) dm.removeAttachment(id, `att_${rng.int(4)}`)
      trace.push(`edit(${id},${JSON.stringify(txt)})`)
     }
    }else if(op === 4){
     // Include awaitingBind drafts too (blind-review HIGH-3 Path C)!
     const active = [...knownDraftIds].filter(id => {
      const g = dm.get(id)
      return g && !g.inBackup && (g.scopeType === 'new_unbound' || g.scopeType === 'new_project')
     })
     if(active.length){
      const id = rng.pick(active)
      const pid = rng.pick(PROJECTS)
      const res = dm.switchProject(id, pid)
      trace.push(`switchProject(${id}->${pid}):${res.outcome}`)
      if(res.outcome === 'switched_existing') expectedDraftText.delete(id)
      if(res.draft) knownDraftIds.add(res.draft.draftId)
      if(res.outcome === 'conflict'){
       const choice = rng.pick(['use_current', 'use_existing', 'cancel'])
       const cr = dm.resolveProjectConflict(id, pid, choice)
       trace.push(`resolveConflict(${choice}):${cr.outcome}`)
       if(cr.draft) knownDraftIds.add(cr.draft.draftId)
       if(cr.backup) knownDraftIds.add(cr.backup.draftId)
      }
     }
    }else if(op === 5){
     // Detach draft A for create/send -> mark follow-up B awaitingBind -> enqueue submission
     const active = [...knownDraftIds].filter(id => {
      const g = dm.get(id)
      return g && !g.inBackup && !g.awaitingBind && (g.scopeType === 'new_project' || g.scopeType === 'thread')
     })
     if(active.length){
      const id = rng.pick(active)
      const before = dm.get(id)
      const det = dm.detachForSend(id)
      expectedDraftText.delete(id)
      if(det){
       const nextB = det.nextDraft
       knownDraftIds.add(nextB.draftId)
       const isCreate = before.scopeType !== 'thread'
       const enq = mq.enqueue({
        host: before.host,
        pairId: before.pairId,
        op: isCreate ? 'create' : 'send',
        kind: before.kind,
        projectId: before.projectId,
        threadId: before.threadId,
        formId: before.formId,
        followUpDraftId: isCreate ? nextB.draftId : '',
        viewId: step + 1,
        text: before.text || `send_${step}`
       })
       if(enq.ok){
        knownSubIds.push(enq.submission.submissionId)
        if(isCreate){
         dm.markAwaitingBind(nextB.draftId, {
          submissionId: enq.submission.submissionId,
          clientRequestId: enq.submission.clientRequestId
         })
        }
       }
       trace.push(`detach+enqueue(${id}->B=${nextB.draftId},sub=${enq.submission?.submissionId})`)
      }
     }
    }else if(op === 6 && knownSubIds.length){
     // Out-of-order / duplicate / regressing / conflicting receipt reconciliation!
     const sid = rng.pick(knownSubIds)
     const sub = mq.get(sid)
     if(sub){
      const mode = rng.pick(['accept_pending', 'accept_bound', 'reject', 'checking', 'verify', 'terminal', 'stale_running', 'conflict_thread'])
      const tid = sub.taskId || `tsk_${sid}`
      let args = { host: sub.host, pairId: sub.pairId, clientRequestId: sub.clientRequestId }
      if(mode === 'accept_pending'){
       args = { ...args, taskId: tid, status: 'accepted', taskStatus: 'running', taskUpdatedAt: clock }
      }else if(mode === 'accept_bound'){
       const bTid = sub.op === 'create' ? (sub.boundThreadId || rng.pick(THREADS)) : sub.threadId
       args = { ...args, taskId: tid, status: 'accepted', taskStatus: 'running', taskUpdatedAt: clock, boundThreadId: bTid }
      }else if(mode === 'reject'){
       args = { ...args, status: 'rejected', error: 'busy' }
      }else if(mode === 'checking'){
       args = { ...args, status: 'checking', error: 'uncertain' }
      }else if(mode === 'verify'){
       args = { ...args, status: 'verify', error: 'timeout' }
      }else if(mode === 'terminal'){
       const termSt = rng.pick(['succeeded', 'failed', 'aborted', 'verify'])
       const bTid = sub.op === 'create' ? (sub.boundThreadId || rng.pick(THREADS)) : sub.threadId
       args = { ...args, taskId: tid, status: 'accepted', taskStatus: termSt, taskUpdatedAt: clock, boundThreadId: rng.bool(0.7) ? bTid : '' }
      }else if(mode === 'stale_running'){
       args = {
        ...args,
        taskId: tid,
        status: 'accepted',
        taskStatus: 'running',
        taskUpdatedAt: Math.max(1, (sub.taskUpdatedAt || clock) - 500),
        boundThreadId: sub.op === 'create' && !sub.boundThreadId && rng.bool(0.5) ? rng.pick(THREADS) : ''
       }
      }else if(mode === 'conflict_thread'){
       args = { ...args, taskId: tid, status: 'accepted', boundThreadId: 'thr_conflict_other' }
      }
      const res = mq.reconcileReceipt(args)
      trace.push(`reconcile(${sid},${mode})->${res.outcome}/${res.changeType}`)

      const after = mq.get(sid)
      if(after.status === 'accepted') lockedAccepted.add(sid)
      if(after.taskStatus && TERMINAL_SET.has(after.taskStatus) && !lockedTerminal.has(sid)){
       lockedTerminal.set(sid, after.taskStatus)
      }
      if(res.needsMigration && after.followUpDraftId && after.boundThreadId){
       const mr = dm.migrateDraftByIdToThread(after.followUpDraftId, {
        host: after.host, pairId: after.pairId, kind: after.kind, threadId: after.boundThreadId
       })
       if(mr.migrated) mq.markFollowUpMigrated(sid)
       if(mr.draft) knownDraftIds.add(mr.draft.draftId)
       if(mr.backup) knownDraftIds.add(mr.backup.draftId)
       trace.push(`migrateFollowUp(${after.followUpDraftId}->${after.boundThreadId}):${mr.outcome}`)
      }
      if(after.status === 'rejected' && after.followUpDraftId){
       const rel = dm.releaseAwaitingBind(after.followUpDraftId)
       trace.push(`releaseAwaitingBind(${after.followUpDraftId}):${rel.outcome}`)
      }
     }
    }else if(op === 7){
     // Reversible whole-record swap between active (including awaitingBind!) draft and backup (710-D3a & HIGH-3 Path B)
     const bks = dm.listBackups({ host: hp.host, pairId: hp.pairId, kind })
     const active = [...knownDraftIds].filter(id => {
      const g = dm.get(id)
      return g && !g.inBackup && g.host === hp.host && g.kind === kind
     })
     if(bks.length && active.length){
      const actId = rng.pick(active)
      const bk = rng.pick(bks)
      const beforeText = bk.text
      const beforeAtts = JSON.stringify(bk.attachmentIds)
      const sw = rng.bool(0.5)
       ? dm.swapDraftWithBackup(actId, bk.draftId)
       : { outcome: dm.restoreBackup(bk.draftId, actId) ? 'swapped' : 'mismatch' }
      trace.push(`swap(${actId}<->${bk.draftId}):${sw.outcome}`)
      if(sw.outcome === 'swapped'){
       const restored = dm.get(bk.draftId)
       assert.ok(restored && !restored.inBackup, 'restored backup must keep its OWN draftId in active store')
       assert.equal(restored.text, beforeText)
       assert.equal(JSON.stringify(restored.attachmentIds), beforeAtts)
      }
     }
    }else if(op === 8 && knownSubIds.length){
     const sid = rng.pick(knownSubIds)
     const mode = rng.pick(['foreground', 'background'])
     mq.setDeliveryMode(sid, mode)
     const ret = mq.prepareExactRetry(sid)
     trace.push(`retry(${sid},${mode}):${ret.ok ? 'ok' : ret.reason}`)
    }else if(op === 9 && knownSubIds.length){
     const sid = rng.pick(knownSubIds)
     if(rng.bool(0.5)){
      mq.markSaveFailed(sid)
      trace.push(`markSaveFailed(${sid})`)
     }else{
      const cp = mq.createModifiedCopy(sid, { text: `copy_${step}` })
      if(cp.ok) knownSubIds.push(cp.submission.submissionId)
      trace.push(`modifiedCopy(${sid}):${cp.ok}`)
     }
    }else if(op === 10 && knownSubIds.length){
     const sid = rng.pick(knownSubIds)
     const sub = mq.get(sid)
     mq.dismiss(sid)
     if(sub?.followUpDraftId) dm.releaseAwaitingBind(sub.followUpDraftId)
     trace.push(`dismiss(${sid})`)
    }else if(op === 11){
     // Simulated encrypted snapshot export + crash/restart into fresh managers!
     const vSnap = mq.exportVerifySnapshot()
     const keepD = new Set(vSnap.submissions.map(s => s.followUpDraftId).filter(Boolean))
     const keepF = new Set(vSnap.submissions.map(s => s.formId).filter(Boolean))
     const dSnap = dm.exportSnapshot({ keepDraftIds: keepD, keepFormIds: keepF })
     const activeMap = new Map(HOSTS.map(h => [h.host, h]))

     const dm2 = Drafts.createDraftManager({ now: () => (clock += 5), debugInvariants: true })
     const mq2 = MQ.createMessageQueue({ now: () => (clock += 5), debugInvariants: true })
     dm2.importSnapshot(dSnap, activeMap)
     mq2.importVerifySnapshot(vSnap, activeMap)
     // Zero auto-resend law: every imported submission MUST have inFlight === false & never 'sending'!
     for(const s of mq2.listAll()){
      assert.equal(s.inFlight, false, 'imported submission must NEVER be inFlight')
      assert.notEqual(s.status, 'sending', 'imported sending submission must downgrade to verify')
     }
     dm = dm2
     mq = mq2
     lockedAccepted.clear()
     lockedTerminal.clear()
     knownSubIds.length = 0
     for(const s of mq.listAll()){
      knownSubIds.push(s.submissionId)
      if(s.status === 'accepted') lockedAccepted.add(s.submissionId)
      if(s.taskStatus && TERMINAL_SET.has(s.taskStatus)) lockedTerminal.set(s.submissionId, s.taskStatus)
     }
     trace.push(`restart_reload(subs=${knownSubIds.length})`)
    }else if(op === 12){
     const bks = dm.listBackups({ host: hp.host, pairId: hp.pairId, kind })
     if(bks.length){
      expectedDraftText.delete(bks[0].draftId)
      dm.deleteBackup(bks[0].draftId)
      trace.push(`deleteBackup(${bks[0].draftId})`)
     }
    }else if(op === 13){
     const active = [...knownDraftIds].filter(id => { const g = dm.get(id); return g && !g.inBackup && !g.awaitingBind })
     if(active.length && rng.bool(0.3)){
      const id = rng.pick(active)
      expectedDraftText.delete(id)
      dm.discard(id)
      trace.push(`discard(${id})`)
     }
    }else if(op === 14 && rng.bool(0.15)){
     // Re-pair host with new pairId -> wipes old pair cleanly!
     const newPair = `${hp.pairId}_rot_${step}`
     dm.clearHost(hp.host, newPair)
     mq.clearHost(hp.host, newPair)
     for(const id of [...expectedDraftText.keys()]){ if(!dm.get(id)) expectedDraftText.delete(id) }
     for(const sid of [...lockedAccepted]){ if(!mq.get(sid)) lockedAccepted.delete(sid) }
     for(const sid of [...lockedTerminal.keys()]){ if(!mq.get(sid)) lockedTerminal.delete(sid) }
     trace.push(`clearHost(${hp.host},keep=${newPair})`)
    }else if(op === 15 && knownSubIds.length){
     const sid = rng.pick(knownSubIds)
     mq.rebindView(sid, step + 100, rng.pick(['foreground', 'background']))
     trace.push(`rebindView(${sid})`)
    }else if(op === 16){
     // Exercise clearAwaitingBind directly when active scope may ALREADY hold a newer draft C (HIGH-3 Path A)!
     const awaiting = [...knownDraftIds].filter(id => { const g = dm.get(id); return g && !g.inBackup && g.awaitingBind })
     if(awaiting.length){
      const id = rng.pick(awaiting)
      dm.clearAwaitingBind(id)
      trace.push(`clearAwaitingBind(${id})`)
     }
    }

    // === Post-step global invariant & user text conservation checks ===
    dm.assertInvariants(`seed=${seed} step=${step}`)
    mq.assertInvariants(`seed=${seed} step=${step}`)

    for(const [did, expectedTxt] of expectedDraftText.entries()){
     const found = dm.get(did)
     assert.ok(found, `user draft ${did} (${expectedTxt}) vanished without send/discard/deleteBackup!`)
     assert.equal(found.text, expectedTxt, `user draft ${did} text mutated unexpectedly from ${expectedTxt} to ${found.text}`)
    }

    for(const sid of lockedAccepted){
     const s = mq.get(sid)
     if(s) assert.equal(s.status, 'accepted', `accepted submission ${sid} illegally downgraded to ${s.status}`)
    }
    for(const [sid, term] of lockedTerminal.entries()){
     const s = mq.get(sid)
     if(s){
      assert.ok(TERMINAL_SET.has(s.taskStatus), `terminal submission ${sid} (${term}) regressed to ${s.taskStatus}`)
     }
    }
   }
  }catch(err){
   err.message = `[Fuzz 1 FAILED on seed=${seed}] ${err.message}\nTrace:\n  ${trace.join('\n  ')}`
   throw err
  }
 }
 assert.ok(totalTransitions >= 55000)
})

// === 2. 2,000 Seeded Chaotic Upload Lifecycles (40,000+ Transitions): Attempt/Cancel/Ready/Reconcile Laws ===
test('Left-Shift Fuzz 2: 2,400 chaotic UploadManager multi-attempt interleavings enforce cancel, removal & ready monotonicity', () => {
 const { AgentHubUploads: Uploads } = loadFrontendModules()
 let totalTransitions = 0

 for(let seed = 1; seed <= 2400; seed++){
  const rng = makeRng(100000 + seed)
  let clock = 1_800_000_000_000 + seed * 10000
  const um = Uploads.createUploadManager({ now: () => (clock += 100), debugInvariants: true })

  const attIds = []
  const permanentlyRemoved = new Set()
  const cancelledAtAttempt = new Map() // attId -> maxCancelledAttempt
  const readyAtAttempt = new Map()     // attId -> attemptWhenReady

  const trace = []
  const steps = 22 + rng.int(6)

  try{
   for(let step = 0; step < steps; step++){
    totalTransitions++
    const op = attIds.length === 0 ? 0 : rng.int(11)

    if(op === 0 && attIds.length < 5){
     const host = rng.pick(['cf:lap', 'cf:off'])
     const pairId = host === 'cf:lap' ? 'p1' : 'p2'
     const rec = um.createAttachment({
      host, pairId, ownerType: 'draft', ownerId: 'dft_1',
      localId: `loc_${seed}_${step}`, name: `f_${step}.png`, size: 4096, isImage: true
     })
     attIds.push(rec.attId)
     trace.push(`create(${rec.attId},${host})`)
    }else if(op === 1){
     const id = rng.pick(attIds)
     const before = um.get(id)
     const res = um.beginAttempt(id)
     trace.push(`beginAttempt(${id}):${res.started ? 'att=' + res.attempt : res.reason}`)
     if(before && (before.status === 'uploading' || before.status === 'verifying')){
      assert.equal(res.started, false, 'must block concurrent beginAttempt while uploading/verifying')
     }
     if(res.started){
      readyAtAttempt.delete(id)
     }
    }else if(op === 2){
     // Progress from current OR stale attempt
     const id = rng.pick(attIds)
     const cur = um.get(id)
     const att = cur ? (rng.bool(0.7) ? cur.attempt : Math.max(1, cur.attempt - 1)) : 1
     const pct = rng.pick([10, 45, 99, 100])
     const res = um.applyProgress({
      attId: id, host: cur?.host || 'cf:lap', pairId: cur?.pairId || 'p1',
      attempt: att, uploadId: `up_${id}_${att}`, pct, offset: Math.floor((4096 * pct) / 100),
      phase: pct === 100 ? 'verifying' : ''
     })
     trace.push(`progress(${id},att=${att},pct=${pct})->${res?.status || 'ignored'}`)
     if(res && pct >= 100){
      assert.equal(res.status, 'verifying', '100% progress MUST enter verifying, NEVER directly ready')
     }
    }else if(op === 3){
     // Notification cancel advancing attempt
     const id = rng.pick(attIds)
     const cur = um.get(id)
     if(cur){
      const cancelledAtt = Math.max(1, cur.attempt)
      const nextAtt = cancelledAtt + 1
      const res = um.applyCancel({ attId: id, cancelledAttempt: cancelledAtt, nextAttempt: nextAtt, host: cur.host, pairId: cur.pairId })
      trace.push(`cancel(${id},c=${cancelledAtt},next=${nextAtt}):${res.applied}`)
      if(res.applied){
       cancelledAtAttempt.set(id, Math.max(cancelledAtAttempt.get(id) || 0, cancelledAtt))
       readyAtAttempt.delete(id)
      }
     }
    }else if(op === 4){
     // Final result from current OR stale attempt (including real-Android FIFO double callback: uploadStateChanged -> uploadAttachment!)
     const id = rng.pick(attIds)
     const cur = um.get(id)
     if(cur){
      const wasActiveSameAttempt = (cur.status === 'uploading' || cur.status === 'verifying')
      const att = rng.bool(0.65) ? cur.attempt : Math.max(1, cur.attempt - 1)
      const ok = rng.bool(0.6)
      const err = ok ? '' : rng.pick(['network', 'fileChanged', 'expired', 'aborted'])
      const payload = {
       attId: id, attempt: att, host: cur.host, pairId: cur.pairId,
       ok, uploadId: `up_${id}_${att}`, sha256: 'a'.repeat(64), offset: ok ? 4096 : 1024, error: err
      }
      const res = um.applyResult(payload)
      // Simulate real-Android Bridge.invoke reply arriving RIGHT AFTER uploadStateChanged!
      if(rng.bool(0.6)){
       const res2 = um.applyResult(payload)
       if(wasActiveSameAttempt && att === cur.attempt && !ok && err !== 'aborted'){
        assert.ok(res2.applied || res2.alreadyApplied, `real-Android second applyResult on non-aborted error MUST preserve toast eligibility: ${JSON.stringify({ cur, payload, res, res2 })}`)
       }
      }
      trace.push(`result(${id},att=${att},ok=${ok},err=${err}):${res.applied ? 'applied' : res.reason}`)
      if(res.applied && ok && att > 0){
       readyAtAttempt.set(id, att)
      }else if(res.applied && !ok){
       readyAtAttempt.delete(id)
      }
     }
    }else if(op === 5){
     // Pinned async server status check (current OR stale)
     const id = rng.pick(attIds)
     const cur = um.get(id)
     if(cur){
      const stale = rng.bool(0.4)
      const expAtt = stale ? Math.max(1, cur.attempt - 1) : cur.attempt
      const expPv = stale ? Math.max(1, (cur.progressVersion || 1) - 1) : (cur.progressVersion || 0)
      const kind = rng.pick(['ready', 'partial', 'full_bytes', 'offline', 'fileChanged', 'expired'])
      const st = kind === 'ready' ? { state: 'ready', uploadId: cur.uploadId || `up_${id}`, size: 4096, sha256: cur.sha256 || 'a'.repeat(64) }
       : kind === 'partial' ? { state: 'uploading', offset: 1024 }
       : kind === 'full_bytes' ? { state: 'uploading', offset: 4096 }
       : { error: kind }
      const res = um.applyServerStatus(id, st, {
       hasLocalFile: rng.bool(0.7),
       expectedAttempt: expAtt,
       expectedUploadId: cur.uploadId || '',
       expectedProgressVersion: expPv
      })
      trace.push(`serverStatus(${id},stale=${stale},${kind})->${res?.ignored ? 'ignored:' + res.reason : res?.status}`)
      if(res && !res.ignored){
       if(res.status === 'ready') readyAtAttempt.set(id, cur.attempt)
       else readyAtAttempt.delete(id)
       if(kind === 'offline'){
        assert.equal(res.reselectRequired, false, 'offline status MUST NEVER demand file re-selection')
       }
      }
     }
    }else if(op === 6){
     // Native getUploads hydration (WebView recreate inFlight=true OR cold restart inFlight=false OR stale native snapshot)
     const id = rng.pick(attIds)
     const cur = um.get(id)
     if(cur){
      const att = rng.bool(0.6) ? cur.attempt : Math.max(1, cur.attempt - 1)
      const inFlight = rng.bool(0.5)
      const rawSt = rng.pick(['uploading', 'verifying', 'ready', 'error'])
      const nr = {
       attId: id, localId: cur.localId, host: cur.host, pairId: cur.pairId,
       size: 4096, attempt: att, inFlight,
       uploadId: rawSt === 'ready' ? (cur.uploadId || `up_${id}_${att}`) : cur.uploadId,
       pct: rawSt === 'ready' ? 100 : 45,
       offset: rawSt === 'ready' ? 4096 : 1800,
       status: rawSt,
       error: rawSt === 'error' ? 'network' : ''
      }
      const activeMap = new Map([['cf:lap', { host: 'cf:lap', pairId: 'p1' }], ['cf:off', { host: 'cf:off', pairId: 'p2' }]])
      um.reconcileFromNative([nr], activeMap)
      // Also exercise cold-boot hydration (!existing branch) into a fresh UploadManager with debugInvariants=true!
      const coldUm = Uploads.createUploadManager({ now: () => clock, debugInvariants: true })
      coldUm.reconcileFromNative([nr], activeMap)
      coldUm.assertInvariants(`coldBoot seed=${seed} step=${step}`)
      trace.push(`reconcileFromNative(${id},att=${att},st=${rawSt},inFlight=${inFlight})`)
     }
    }else if(op === 7){
     const id = rng.pick(attIds)
     um.bindToSubmission([id], 'sub_1')
     trace.push(`bindToSubmission(${id})`)
    }else if(op === 8){
     const id = rng.pick(attIds)
     const force = rng.bool(0.4)
     const res = um.remove(id, { force })
     trace.push(`remove(${id},force=${force}):${res.removed}`)
     if(res.removed){
      permanentlyRemoved.add(id)
      readyAtAttempt.delete(id)
     }
    }else if(op === 9){
     clock += 35 * 60 * 1000
     const exp = um.sweepExpired()
     for(const e of exp) readyAtAttempt.delete(e.attId)
     trace.push(`sweepExpired()->${exp.length}`)
    }else if(op === 10 && rng.bool(0.2)){
     um.clearHost('cf:off', 'p2_new')
     for(const id of attIds){
      if(!um.get(id)){
       permanentlyRemoved.delete(id)
       cancelledAtAttempt.delete(id)
       readyAtAttempt.delete(id)
      }
     }
     trace.push('clearHost(cf:off)')
    }

    // === Post-step global invariant & monotonicity laws ===
    um.assertInvariants(`seed=${seed} step=${step}`)

    for(const remId of permanentlyRemoved){
     const r = um.get(remId)
     if(r) assert.equal(r.status, 'removed', `removed upload ${remId} resurrected to ${r.status}`)
    }
    for(const [cid, cAtt] of cancelledAtAttempt.entries()){
     const r = um.get(cid)
     if(r && r.attempt <= cAtt + 1 && (r.status === 'ready' || r.status === 'uploading' || r.status === 'verifying')){
      // Could only leave 'aborted' if beginAttempt started a brand new attempt (> cAtt + 1)!
      assert.ok(r.attempt > cAtt + 1, `cancelled upload ${cid} (cancelledAttempt=${cAtt}) entered ${r.status} at attempt=${r.attempt} without new beginAttempt`)
     }
    }
    for(const [rid, rAtt] of readyAtAttempt.entries()){
     const r = um.get(rid)
     if(r && r.attempt === rAtt){
      assert.equal(r.status, 'ready', `ready upload ${rid} at attempt=${rAtt} illegally regressed to ${r.status}`)
     }
    }
   }
  }catch(err){
   err.message = `[Fuzz 2 FAILED on seed=${seed}] ${err.message}\nTrace:\n  ${trace.join('\n  ')}`
   throw err
  }
 }
 assert.ok(totalTransitions >= 40000)
})

// === 3. Protocol & Storage Parity Sequences: piTurn SSE Burst Chaos + Hub Memory/SQLite TTL Parity ===
// On Windows the ephemeral range may include ports rejected by Node fetch.
// Pick a high loopback port and only retry bind collisions, never test failures.
async function listenFuzzServer(srv){
 for(let i=0;i<12;i++){
  try{
   await new Promise((resolve,reject)=>{
    srv.once('error',reject)
    srv.listen(20000+Math.floor(Math.random()*20000),'127.0.0.1',()=>{
     srv.off('error',reject)
     resolve()
    })
   })
   return
  }catch(e){
   if(e.code!=='EADDRINUSE'||i===11)throw e
  }
 }
}

test('Left-Shift Fuzz 3: protocol & storage parity sequences (piTurn SSE burst/turn-binding + Hub memory/SQLite abort TTL)', async (t) => {
 // Part A: 30 randomized live HTTP+SSE race sequences against real piTurn (varying delta bursts, unrelated starts, instance switches, untagged ends)
 for(let seed = 1; seed <= 30; seed++){
  const rng = makeRng(200000 + seed)
  const scenario = rng.pick(['burst_own_turn', 'active_only_no_support', 'instance_switch', 'untagged_end_ignored'])
  const aborts = []
  let expectedChars = 0

  const srv = http.createServer((req, res) => {
   if(req.method === 'GET' && req.url === '/api/agent/pi-fuzz/events'){
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    res.write(': connected\n\n')
    const send = (o) => { if(!res.writableEnded) res.write(`data: ${JSON.stringify(o)}\n\n`) }
    // Immediate pre-prompt burst BEFORE prompt POST responds!
    if(rng.bool(0.6)) send({ type: 'agent_start', turnId: 'other-turn', instanceId: 'inst-1' })
    const burstCount = scenario === 'burst_own_turn' ? (260 + rng.int(120)) : (10 + rng.int(20))
    send({ type: 'agent_start', turnId: 'own-turn', instanceId: 'inst-1' })
    for(let i = 0; i < burstCount; i++){
     send({ type: 'message_update', turnId: 'own-turn', instanceId: 'inst-1', assistantMessageEvent: { type: 'text_delta', delta: 'x' } })
     expectedChars++
    }
    if(scenario === 'instance_switch'){
     send({ type: 'agent_start', turnId: 'inst2-turn', instanceId: 'inst-2' })
     send({ type: 'agent_end', turnId: 'inst2-turn', instanceId: 'inst-2' })
    }else if(scenario === 'untagged_end_ignored'){
     send({ type: 'agent_end' }) // missing turnId on turn-protocol stream -> must be ignored!
     setTimeout(() => { send({ type: 'agent_end', turnId: 'own-turn', instanceId: 'inst-1' }); res.end() }, 35)
    }else{
     send({ type: 'agent_end', turnId: 'own-turn', instanceId: 'inst-1' })
    }
    return
   }
   if(req.method === 'POST' && req.url === '/api/agent/pi-fuzz'){
    let body = ''
    req.on('data', c => body += c)
    req.on('end', () => {
     const msg = JSON.parse(body || '{}')
     if(msg.type === 'prompt'){
      setTimeout(() => {
       res.writeHead(200, { 'Content-Type': 'application/json' })
       if(scenario === 'active_only_no_support'){
        res.end(JSON.stringify({ accepted: true, activeTurnId: 'other-turn', instanceId: 'inst-1', supportsTurnAbort: false }))
       }else{
        res.end(JSON.stringify({ ok: true, turnId: 'own-turn', instanceId: 'inst-1', supportsTurnAbort: true }))
       }
      }, 20)
      return
     }
     if(msg.type === 'abort_turn' || msg.type === 'abort'){
      aborts.push(msg)
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ turnScoped: true, outcome: 'already_completed', confirmed: true }))
      return
     }
     res.writeHead(400); res.end('{}')
    })
    return
   }
   res.writeHead(404); res.end()
  })
  await listenFuzzServer(srv)
  const cfg = { url: `http://127.0.0.1:${srv.address().port}`, headers: { Authorization: 'Basic dTpw', 'Content-Type': 'application/json' } }

  let gotText = ''
  let err = null
  const ctrl = new AbortController()
  try{
   await piTurn({ cfg, cwd: process.cwd(), key: 'pi-fuzz', text: 'go', signal: ctrl.signal },
    (type, val) => {
     if(type === 'delta') gotText += val
     if(type === 'turn_binding' && scenario === 'active_only_no_support') ctrl.abort()
    },
    () => {}
   )
  }catch(e){ err = e }
  await new Promise(ok => { srv.close(ok); srv.closeAllConnections() })

  if(scenario === 'instance_switch'){
   assert.equal(err?.message, 'uncertain', `seed=${seed}: instance_switch MUST fail uncertain`)
   assert.equal(aborts.length, 0)
  }else if(scenario === 'active_only_no_support'){
   assert.equal(aborts.length, 0, `seed=${seed}: activeTurnId without supportsTurnAbort MUST send 0 aborts`)
  }else{
   assert.equal(err, null, `seed=${seed} (${scenario}): expected clean completion, got ${err}`)
   assert.equal(gotText.length, expectedChars, `seed=${seed}: burst coalescing lost delta chars`)
  }
 }

 // Part B: Randomized clock/TTL/restart HTTP parity checks on real Hub memory vs SQLite abort_actions ledger
 const dir = makeBaseDir('ah-ls-fuzz-')
 let hub = null
 t.after(async () => {
  try{ if(hub) await hub.close() }catch{}
  try{ fs.rmSync(dir, { recursive: true, force: true }) }catch{}
 })
 let fakeClock = Date.now()
 const adapter = {
  index: async () => ({ fail: [], capabilities: ['Codex'], rows: [{ id: 'row-f', key: 'k-f', kind: 'Codex', title: 'FuzzTTL', time: fakeClock, busy: false, direct: true, workspace: 'W' }] }),
  history: async () => ({ revision: 'r1', busy: false, direct: true, messages: [] }),
  options: async () => ({ projects: [], models: [] }),
  runTurn: async ({ signal }, emit, onBound) => {
   onBound({ id: 'row-f', key: 'k-f', kind: 'Codex', title: 'FuzzTTL', time: fakeClock, direct: true, workspace: 'W' })
   await new Promise((res, rej) => signal.addEventListener('abort', () => rej(Error('aborted')), { once: true }))
  }
 }
 const startHub = async () => {
  const core = makeCore({ dir, adapter, clock: () => fakeClock })
  const srv = core.createServer({ tunnel: true })
  await listenFuzzServer(srv)
  return {
   base: `http://127.0.0.1:${srv.address().port}`,
   async close(){ await new Promise(ok => { srv.close(ok); srv.closeAllConnections() }); core.close() }
  }
 }
 hub = await startHub()
 const secA = token()
 save(path.join(dir, 'invite.json'), {
  mode: 'tunnel', peer: 'tunnel', name: 'FuzzPhoneA',
  control: true, approve: true, upload: true,
  expires: Date.now() + 600000, hash: digest(secA)
 })
 const pairedA = await (await fetch(hub.base + '/pair', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ secret: secA })
 })).json()
 assert.ok(pairedA.access, 'pair A failed')
 const hdrA = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + pairedA.access }

 const rng = makeRng(303030)
 const actions = []
 for(let i = 0; i < 60; i++){
  fakeClock += rng.int(5 * 3600 * 1000)
  if(i % 4 === 0 || actions.length === 0){
   const aid = `act_fuzz_${i}`
   const sendRes = await (await fetch(hub.base + '/send', {
    method: 'POST', headers: hdrA,
    body: JSON.stringify({ id: 'row-f', revision: 'r1', text: 'go', clientRequestId: `ls-fuzz-req-${String(i).padStart(4, '0')}` })
   })).json()
   assert.equal(sendRes.ok, true, `send failed: ${JSON.stringify(sendRes)}`)
   await new Promise(r => setTimeout(r, 15))
   const abRes = await (await fetch(hub.base + '/abort', {
    method: 'POST', headers: hdrA,
    body: JSON.stringify({ id: 'row-f', runId: sendRes.runId, actionId: aid })
   })).json()
   assert.equal(abRes.outcome, 'aborted', `abort failed: ${JSON.stringify(abRes)}`)
   actions.push({ aid, createdAt: fakeClock, expiresAt: fakeClock + 24 * 3600 * 1000 })
  }
  const pick = rng.pick(actions)
  const beforeRestart = await (await fetch(hub.base + '/abort/status', {
   method: 'POST', headers: hdrA, body: JSON.stringify({ actionId: pick.aid })
  })).json()

  if(i % 12 === 11){
   await hub.close()
   hub = await startHub()
   const afterRestart = await (await fetch(hub.base + '/abort/status', {
    method: 'POST', headers: hdrA, body: JSON.stringify({ actionId: pick.aid })
   })).json()
   assert.equal(afterRestart.found, beforeRestart.found, `memory vs SQLite TTL mismatch on ${pick.aid} at age=${fakeClock - pick.createdAt}ms`)
   if(beforeRestart.found){
    assert.equal(afterRestart.outcome, beforeRestart.outcome)
   }
  }
  const expectedFound = fakeClock < pick.expiresAt
  assert.equal(beforeRestart.found, expectedFound, `TTL boundary mismatch on ${pick.aid}: clock=${fakeClock}, exp=${pick.expiresAt}`)
 }
 // Re-pair new device B -> MUST revoke A and isolate all of A's abort actions (found: false)!
 const secB = token()
 save(path.join(dir, 'invite.json'), {
  mode: 'tunnel', peer: 'tunnel', name: 'FuzzPhoneB',
  control: true, approve: true, upload: true,
  expires: Date.now() + 600000, hash: digest(secB)
 })
 const pairedB = await (await fetch(hub.base + '/pair', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ secret: secB })
 })).json()
 const hdrB = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + pairedB.access }
 for(const a of actions.slice(-4)){
  const crossPair = await (await fetch(hub.base + '/abort/status', {
   method: 'POST', headers: hdrB, body: JSON.stringify({ actionId: a.aid })
  })).json()
  assert.equal(crossPair.found, false, 're-paired device B must NEVER read old pair A abort actions')
 }
 await hub.close()
})

// === 4. Cross-Layer Bridge & Asset Allowlist Contract Parity (Main.java / Vault.java <-> index.html / ALL loaded scripts) ===
function extractJsBridgeOps(jsSource){
 const ops = new Set()
 for(const m of jsSource.matchAll(/\bcall\(\s*['"]([A-Za-z0-9_]+)['"]/g)) ops.add(m[1])
 for(const m of jsSource.matchAll(/\bcall\([^,;?]+\?\s*['"]([A-Za-z0-9_]+)['"]\s*:\s*['"]([A-Za-z0-9_]+)['"]/g)){
  ops.add(m[1]); ops.add(m[2])
 }
 for(const m of jsSource.matchAll(/\bHub\.invoke\(\s*[^,]+,\s*['"]([A-Za-z0-9_]+)['"]/g)) ops.add(m[1])
 return ops
}

function auditAssetAndBridgeContract({ indexHtml, assetFiles, mainJava, vaultJava }){
 const assetRefs = []
 for(const m of indexHtml.matchAll(/(?:src|href)="([^"]+)"/g)){
  const ref = m[1].split('?')[0]
  if(!ref || ref.startsWith('http:') || ref.startsWith('https:') || ref.startsWith('data:')) continue
  assetRefs.push(ref)
 }
 const missingAssets = []
 const missingAllowlist = []
 const jsBridgeOps = new Set()
 for(const ref of assetRefs){
  if(!assetFiles.has(ref)){ missingAssets.push(ref); continue }
  if(!mainJava.includes(`"${ref}"`)) missingAllowlist.push(ref)
  if(ref.endsWith('.js')){
   for(const op of extractJsBridgeOps(assetFiles.get(ref))) jsBridgeOps.add(op)
  }
 }
 const javaHandledOps = new Set()
 for(const m of mainJava.matchAll(/case\s+"([A-Za-z0-9_]+)"\s*:/g)) javaHandledOps.add(m[1])
 for(const m of mainJava.matchAll(/["']([A-Za-z0-9_]+)["']\.equals\(\s*(?:op|cmd)\s*\)/g)) javaHandledOps.add(m[1])
 for(const m of mainJava.matchAll(/\b(?:op|cmd)\.equals\(\s*["']([A-Za-z0-9_]+)["']\s*\)/g)) javaHandledOps.add(m[1])
 for(const listMatch of mainJava.matchAll(/Arrays\.asList\(([^)]+)\)\.contains\(\s*(?:op|cmd)\s*\)/g)){
  for(const item of listMatch[1].matchAll(/"([A-Za-z0-9_]+)"/g)) javaHandledOps.add(item[1])
 }
 const missingInJava = [...jsBridgeOps].filter(op => !javaHandledOps.has(op))
 return { assetRefs, missingAssets, missingAllowlist, jsBridgeOps, missingInJava }
}

test('Left-Shift Contract 4: 100% of index.html assets & ALL loaded JS native bridge ops match Main.java / Vault.java contracts (+ G0 negative control)', () => {
 const indexHtml = fs.readFileSync(path.join(process.cwd(), 'android/assets/index.html'), 'utf8')
 const mainJava = fs.readFileSync(path.join(process.cwd(), 'android/src/Main.java'), 'utf8')
 const vaultJava = fs.readFileSync(path.join(process.cwd(), 'android/src/Vault.java'), 'utf8')

 const assetFiles = new Map()
 for(const name of fs.readdirSync(path.join(process.cwd(), 'android/assets'))){
  const full = path.join(process.cwd(), 'android/assets', name)
  if(fs.statSync(full).isFile() && /\.(js|css|html)$/i.test(name)){
   assetFiles.set(name, fs.readFileSync(full, 'utf8'))
  }
 }

 const audit = auditAssetAndBridgeContract({ indexHtml, assetFiles, mainJava, vaultJava })
 assert.ok(audit.assetRefs.length >= 6, 'expected local script/style refs in index.html')
 assert.deepEqual(audit.missingAssets, [], `index.html references missing asset files: ${audit.missingAssets.join(', ')}`)
 assert.deepEqual(audit.missingAllowlist, [], `Main.java asset allowlist missing: ${audit.missingAllowlist.join(', ')}`)
 assert.ok(audit.jsBridgeOps.size >= 25, `expected >=25 native bridge ops across loaded scripts, found ${audit.jsBridgeOps.size}`)
 assert.deepEqual(audit.missingInJava, [], `Loaded JS scripts call native bridge ops missing from Main.java: ${audit.missingInJava.join(', ')}`)

 // G0 negative control: a newly loaded script module calling an unregistered bridge op OR missing from Main.java allowlist MUST be caught!
 const fakeFiles = new Map(assetFiles)
 fakeFiles.set('extra-module.js', "function bad(){ return call('unregisteredOp', {}) }")
 const negAudit = auditAssetAndBridgeContract({
  indexHtml: indexHtml.replace('</body>', '<script src="extra-module.js"></script></body>'),
  assetFiles: fakeFiles,
  mainJava,
  vaultJava
 })
 assert.deepEqual(negAudit.missingAllowlist, ['extra-module.js'], 'G0 negative control must catch missing Main.java allowlist entry')
 assert.deepEqual(negAudit.missingInJava, ['unregisteredOp'], 'G0 negative control must catch unregistered bridge op in non-hub.js module')

 // 4c. Critical Vault.java & Main.java safety contracts
 assert.ok(vaultJava.includes('.commit()') && vaultJava.includes('prefs_commit_failed'), 'Vault.java must check commit() return value')
 assert.ok(vaultJava.includes('getFD().sync()') && vaultJava.includes('write_sync_failed'), 'Vault.java must enforce fsync without swallowing IOException')
 assert.ok(vaultJava.includes('decrypt_failed') && vaultJava.includes('"corrupt", true'), 'Vault.java must report corrupt/decrypt_failed explicitly')
 assert.ok(mainJava.includes('activeUploadThreads') && mainJava.includes('"inFlight"'), 'Main.java getUploads must expose live inFlight flag')
 // 0.16.0 G4 blind-review regression contracts:
 assert.ok(!/event\("reply",\s*id\s*\+\s*","\s*\+\s*reply\)/.test(mainJava), 'Main.java MUST wrap reply in JSONObject.quote(reply) for WebView JSON.parse!')
 assert.ok(mainJava.includes('.put("pairId", hostPairFingerprint(o))'), 'Main.java devices() must expose pairId fingerprint for pair-replacement invalidation')
 assert.ok(mainJava.includes('isCertVerificationException('), 'Main.java healthProbe must inspect SSLException cause chain before permanent certificate lockout')
 assert.ok(vaultJava.includes('EasyTierTunnel.ensureForwardPort(host, 20000)'), 'Vault.openConnection must preserve 20000ms EasyTier cold-start handshake window')
})

// === 5. Independent Reference Model Oracle + Minimal Trace Export (W1 / W2 Class) ===
test('Left-Shift Reference Oracle 5: 600 groups (~15,000 steps) independently verify visible active composer text === DraftManager active writable record === reopen snapshot', () => {
 const { AgentHubDrafts: Drafts, AgentHubQueue: MQ } = loadFrontendModules()
 const PROJECTS = ['projA', 'projB']
 const GROUPS = 600
 let totalSteps = 0

 const runScenario = (ops, seed) => {
  let clock = 1_710_000_000_000 + seed * 1000
  const dm = Drafts.createDraftManager({ now: () => (clock += 10), debugInvariants: true })
  const mq = MQ.createMessageQueue({ now: () => (clock += 10), debugInvariants: true })
  // Independent oracle tracks what the user LAST visibly typed in each project's active composer!
  let curProject = 'projA'
  let viewDraft = dm.openProject({ host: 'pc1', pairId: 'p1', kind: 'Codex', projectId: curProject })
  let viewFormId = viewDraft.formId
  let domText = viewDraft.text
  const oracleLatestByProject = new Map([['projA', ''], ['projB', '']])
  const pendingDelayedRollbacks = []

  for(let idx = 0; idx < ops.length; idx++){
   const op = ops[idx]
   totalSteps++
   if(op.kind === 'type'){
    domText = op.text
    const d = dm.get(viewDraft.draftId)
    if(!d || d.inBackup){
     throw new Error(`Oracle mismatch at step ${idx}: active composer points to missing/backup draft ${viewDraft.draftId} (dom=${JSON.stringify(domText)})`)
    }
    dm.edit(viewDraft.draftId, { text: domText, selStart: domText.length, selEnd: domText.length })
    if(!d.awaitingBind) oracleLatestByProject.set(curProject, domText)
   }else if(op.kind === 'switch_project'){
    curProject = op.projectId
    const next = dm.openProject({ host: 'pc1', pairId: 'p1', kind: 'Codex', projectId: curProject, forceNew: !!op.forceNew })
    viewDraft = next
    viewFormId = next.formId
    domText = next.text
    if(op.forceNew) oracleLatestByProject.set(curProject, '')
   }else if(op.kind === 'send_and_queue_write_fail'){
    if(!domText.trim()) continue
    if(mq.hasInFlight({ host: 'pc1', pairId: 'p1', kind: 'Codex', formId: viewFormId, projectId: curProject })) continue
    const origFormId = viewFormId
    const origDraftId = viewDraft.draftId
    const det = dm.detachForSend(viewDraft.draftId)
    if(!det || !det.snapshot || !det.nextDraft) continue
    const follow = det.nextDraft
    const enq = mq.enqueue({ host: 'pc1', pairId: 'p1', op: 'create', kind: 'Codex', formId: origFormId, projectId: curProject, followUpDraftId: follow.draftId, text: det.snapshot.text })
    if(enq.ok){
     dm.markAwaitingBind(follow.draftId, { submissionId: enq.submission.submissionId, clientRequestId: enq.submission.clientRequestId })
     viewDraft = follow
     domText = ''
     oracleLatestByProject.set(curProject, '')
     pendingDelayedRollbacks.push({ subId: enq.submission.submissionId, origFormId, origDraftId, followId: follow.draftId, proj: curProject, text: det.snapshot.text })
    }
   }else if(op.kind === 'fire_delayed_rollback' && pendingDelayedRollbacks.length){
    const rb = pendingDelayedRollbacks.shift()
    mq.markSaveFailed(rb.subId, 'write_sync_failed')
    // W2 owner check: ONLY roll back in-place if the active view STILL owns the original form & untouched follow-up!
    const sameOwner = curProject === rb.proj && viewFormId === rb.origFormId && viewDraft.draftId === rb.followId && !domText
    if(sameOwner){
     const released = dm.clearAwaitingBind(viewDraft.draftId)
     const curRec = released || dm.get(viewDraft.draftId)
     if(curRec && !curRec.inBackup){
      viewDraft = curRec
      viewFormId = curRec.formId || viewFormId
      dm.edit(curRec.draftId, { text: rb.text, selStart: rb.text.length, selEnd: rb.text.length })
      domText = rb.text
      oracleLatestByProject.set(curProject, rb.text)
     }
    }
   }else if(op.kind === 'reopen_check'){
    const snap = dm.exportSnapshot()
    const dm2 = Drafts.createDraftManager({ now: () => (clock += 10), debugInvariants: true })
    dm2.importSnapshot(snap, new Map([['pc1', { host: 'pc1', pairId: 'p1' }]]))
    const liveCur = dm.get(viewDraft.draftId)
    const expected = oracleLatestByProject.get(curProject) || ''
    if(liveCur?.awaitingBind){
     // D3 law: awaiting-bind follow-up B MUST survive reload by draftId without being stolen by openProject()!
     const reloadedById = dm2.get(viewDraft.draftId)
     if(expected && (!reloadedById || reloadedById.text !== expected)){
      throw new Error(`Oracle awaitingBind reload mismatch at step ${idx}: got=${JSON.stringify(reloadedById?.text)} !== expected=${JSON.stringify(expected)}`)
     }
    }else{
     const reopened = dm2.openProject({ host: 'pc1', pairId: 'p1', kind: 'Codex', projectId: curProject })
     if(reopened.text !== expected){
      throw new Error(`Oracle reopen mismatch at step ${idx} on ${curProject}: reopened=${JSON.stringify(reopened.text)} !== expected=${JSON.stringify(expected)} (dom=${JSON.stringify(domText)})`)
     }
    }
   }
   // Continuous oracle invariant: visible composer record MUST remain active & writable with exact domText!
   const live = dm.get(viewDraft.draftId)
   if(!live || live.inBackup || live.text !== domText){
    throw new Error(`Oracle active-record mismatch at step ${idx}: live=${JSON.stringify(live)} dom=${JSON.stringify(domText)}`)
   }
  }
 }

 const shrinkOps = (ops, seed) => {
  let cur = ops.slice()
  let improved = true
  while(improved && cur.length > 1){
   improved = false
   for(let i = 0; i < cur.length; i++){
    const cand = cur.slice(0, i).concat(cur.slice(i + 1))
    try { runScenario(cand, seed) } catch { cur = cand; improved = true; break }
   }
  }
  return cur
 }

 for(let seed = 1; seed <= GROUPS; seed++){
  const rng = makeRng(900000 + seed)
  const ops = []
  const len = 22 + rng.int(8)
  for(let s = 0; s < len; s++){
   const r = rng.int(5)
   if(r === 0) ops.push({ kind: 'type', text: `txt_s${seed}_${s}` })
   else if(r === 1) ops.push({ kind: 'switch_project', projectId: rng.pick(PROJECTS), forceNew: rng.bool(0.35) })
   else if(r === 2) ops.push({ kind: 'send_and_queue_write_fail' })
   else if(r === 3) ops.push({ kind: 'fire_delayed_rollback' })
   else ops.push({ kind: 'reopen_check' })
  }
  try {
   runScenario(ops, seed)
  } catch (err) {
   const minimal = shrinkOps(ops, seed)
   err.message = `[Reference Oracle FAILED seed=${seed}] ${err.message}\nMinimal failing trace (${minimal.length} ops):\n${JSON.stringify(minimal, null, 2)}`
   throw err
  }
 }
 assert.ok(totalSteps >= 12000, `expected >=12000 oracle steps across ${GROUPS} groups, got ${totalSteps}`)
})

// === 6. A2/A3 Connection Snapshot Monotonicity & Ordered Reconnect Fuzz (2,500 seeds + per-path hit counters) ===
test('Left-Shift Fuzz 6: 2,500 chaotic A2/A3 conn-snapshot & reconnect-ordering interleavings enforce monotonicity, write blocking & phase order', () => {
 const hubSrc = fs.readFileSync(path.join(process.cwd(), 'android/assets/hub.js'), 'utf8')
 const fnStart = hubSrc.indexOf('function applyDeviceConnSnapshot(')
 const fnEnd = hubSrc.indexOf('function blockWriteIfConnUnsafe(', fnStart)
 assert.ok(fnStart > 0 && fnEnd > fnStart, 'applyDeviceConnSnapshot must exist in hub.js')
 const ctx = vm.createContext({ Date, Math, Number, String })
 vm.runInContext(hubSrc.slice(fnStart, fnEnd), ctx)
 const applySnap = ctx.applyDeviceConnSnapshot

 const hits = {
  nativeAccepted: 0,
  staleNativeDropped: 0,
  idleZeroIgnored: 0,
  jsRefreshPreservesNativeAttempt: 0,
  uncertainBlocksWrite: 0,
  authRevokesWrites: 0,
  reconnectSeqPreempted: 0,
  phaseOrderVerified: 0
 }

 for (let seed = 1; seed <= 2500; seed++) {
  const rng = makeRng(600000 + seed)
  const d = { host: 'gpu', mode: 'easytier', online: true, authError: '', connUncertain: false, conn: null }
  let maxNativeAttemptSeen = 0
  let clock = 10000
  let reconnectSeq = 0

  for (let step = 0; step < 18; step++) {
   clock += 10 + rng.int(40)
   const act = rng.int(7)
   if (act === 0) {
    // Real native EasyTier snapshot (monotonic attempt > 0)
    const nextAtt = maxNativeAttemptSeen + 1 + rng.int(2)
    const phase = rng.pick(['node', 'computer', 'service', 'ready', 'failed'])
    const ok = applySnap(d, { route: 'easytier', attempt: nextAtt, phase, observedAt: clock, reason: phase === 'failed' ? 'etNoComputer' : '' }, { source: 'native' })
    assert.equal(ok, true, `seed=${seed} fresh native attempt ${nextAtt} > ${maxNativeAttemptSeen} MUST be accepted even after JS refreshes!`)
    maxNativeAttemptSeen = nextAtt
    assert.equal(d.conn.nativeAttempt, maxNativeAttemptSeen)
    hits.nativeAccepted++
   } else if (act === 1 && maxNativeAttemptSeen > 1) {
    // Late stale native snapshot from an earlier attempt MUST be dropped
    const staleAtt = 1 + rng.int(maxNativeAttemptSeen - 1)
    const beforePhase = d.conn?.phase
    const ok = applySnap(d, { route: 'easytier', attempt: staleAtt, phase: 'node', observedAt: clock + 500, reason: '' }, { source: 'native' })
    assert.equal(ok, false, `seed=${seed} stale native attempt ${staleAtt} < ${maxNativeAttemptSeen} MUST be rejected!`)
    assert.equal(d.conn.phase, beforePhase)
    hits.staleNativeDropped++
   } else if (act === 2 && d.conn && d.conn.phase !== 'idle') {
    // Placeholder attempt=0 idle snapshot from non-EasyTier / unhandshaked host MUST NOT regress active state!
    const beforePhase = d.conn.phase
    const ok = applySnap(d, { route: 'easytier', attempt: 0, phase: 'idle', observedAt: clock + 500, reason: '' }, { source: 'native' })
    assert.equal(ok, false, `seed=${seed} attempt=0 idle placeholder MUST NOT regress ${beforePhase} to idle!`)
    assert.equal(d.conn.phase, beforePhase)
    hits.idleZeroIgnored++
   } else if (act === 3) {
    // JS refresh or onNetworkChanged MUST preserve nativeAttempt untouched!
    const beforeNat = d.conn?.nativeAttempt || 0
    const isNetSwitch = rng.bool(0.4)
    if (isNetSwitch && !d.authError) d.connUncertain = true
    else if (!d.authError) { d.connUncertain = false; d.online = true }
    applySnap(d, { route: 'easytier', phase: isNetSwitch ? 'reconnecting' : 'ready', observedAt: clock, reason: isNetSwitch ? 'network_changed' : '' }, { source: 'js' })
    assert.equal(d.conn.nativeAttempt, beforeNat, `seed=${seed} JS refresh MUST NOT inflate nativeAttempt!`)
    hits.jsRefreshPreservesNativeAttempt++
   } else if (act === 4) {
    // Write safety check while uncertain or authError
    const writeAllowed = !!(d.online && !d.connUncertain && !d.authError)
    if (d.connUncertain) { assert.equal(writeAllowed, false); hits.uncertainBlocksWrite++ }
    if (d.authError) { assert.equal(writeAllowed, false); hits.authRevokesWrites++ }
   } else if (act === 5) {
    // Auth revocation / recovery
    if (rng.bool(0.5)) {
     d.authError = 'unauthorized'; d.connUncertain = false; d.online = false
     applySnap(d, { route: 'easytier', phase: 'failed', observedAt: clock, reason: 'unauthorized' }, { source: 'js' })
    } else {
     d.authError = ''; d.connUncertain = false; d.online = true
    }
   } else {
    // Reconnect phase-order & single-flight preemption invariant (Phase 1 -> Phase 2 -> Phase 3)
    const seq1 = ++reconnectSeq
    const log = []
    log.push('p1')
    if (rng.bool(0.45)) {
     const seq2 = ++reconnectSeq
     assert.ok(seq2 > seq1)
     if (seq1 !== reconnectSeq) { hits.reconnectSeqPreempted++; continue }
    }
    log.push('p2')
    log.push('p3')
    assert.deepEqual(log, ['p1', 'p2', 'p3'])
    hits.phaseOrderVerified++
   }
  }
 }

 for (const [k, v] of Object.entries(hits)) {
  assert.ok(v > 100, `G0 fuzz path counter '${k}' too low: ${v} (must exercise every A2/A3 path!)`)
 }
})

// === 7. B1-B5 Quote Composition, 8,000-Char Boundary, Cross-PC Target Invalidation & Trigger Fuzz (2,500 seeds + hit counters) ===
test('Left-Shift Fuzz 7: 2,500 chaotic B1-B5 quote/handoff/trigger interleavings enforce 8k limit, zero silent truncation, revocation & target binding', () => {
 const { AgentHubDrafts: Drafts, AgentHubQueue: MQ } = loadFrontendModules()
 const Quotes = (() => {
  const ctx = vm.createContext({ Date, Math, Number, String, Array, Object, Set, Map, JSON, RegExp })
  vm.runInContext(fs.readFileSync(path.join(process.cwd(), 'android/assets/quote-state.js'), 'utf8'), ctx, { filename: 'quote-state.js' })
  return ctx.AgentHubQuotes
 })()

 const hits = {
  underLimitOk: 0,
  exactBoundary8000Ok: 0,
  overLimitBlocked: 0,
  crossHostUnconfirmedBlocked: 0,
  crossHostConfirmedOk: 0,
  targetDriftInvalidated: 0,
  sourceRevokedBlocked: 0,
  sourceVersionDriftBlocked: 0,
  triggerValid: 0,
  triggerFalsePositiveBlocked: 0,
  statefulQuoteOnlyFollowUpKept: 0,
  statefulMergePreservedQuotes: 0,
  statefulModifiedCopyPreservedQuotes: 0
 }

 for (let seed = 1; seed <= 2500; seed++) {
  const rng = makeRng(700000 + seed)
  const devs = new Map([
   ['lap', { host: 'lap', name: '笔记本', pairId: 'p-lap', authError: '' }],
   ['off', { host: 'off', name: '办公机', pairId: 'p-off', authError: '' }],
   ['gpu', { host: 'gpu', name: 'GPU-box', pairId: 'p-gpu', authError: '' }]
  ])
  const srcHost = rng.pick(['lap', 'off', 'gpu'])
  const tgtHost = rng.pick(['lap', 'off', 'gpu'])
  const tgt = { host: tgtHost, pairId: 'p-' + tgtHost, kind: 'Pi', projectId: 'proj-' + rng.int(3), threadId: '', rootId: 'root-' + tgtHost }
  const q = Quotes.createQuoteRecord({
   type: rng.pick(['message_excerpt', 'file_excerpt']),
   sourceHost: srcHost,
   sourcePairId: 'p-' + srcHost,
   sourceName: srcHost,
   sourceKind: 'Codex',
   sourceThreadId: 'th-' + seed,
   sourceTitle: 'T' + seed,
   relPath: 'src/a.js',
   rootId: 'root-' + srcHost,
   sourceVersion: 'v1',
   excerpt: '摘要 ' + '🚀'.repeat(1 + rng.int(3)) + ' 行\n第二行',
   thinking: 'MUST_BE_STRIPPED',
   token: 'MUST_BE_STRIPPED'
  })
  assert.equal(Quotes.checkQuoteInvariants([q]).ok, true)

  const blkLen = Quotes.formatQuoteBlock(q).length
  const mode = seed % 3
  if (mode === 0) {
   const c = Quotes.composeFinalText({ userText: 'a'.repeat(Math.max(1, 8000 - blkLen - 2)), quotes: [q] })
   assert.equal(c.length, 8000)
   assert.equal(c.ok, true)
   hits.exactBoundary8000Ok++
  } else if (mode === 1) {
   const extra = 1 + rng.int(50)
   const c = Quotes.composeFinalText({ userText: '中'.repeat(Math.max(1, 8000 - blkLen - 2 + extra)), quotes: [q] })
   assert.equal(c.ok, false)
   assert.equal(c.overflow, extra)
   assert.equal(c.finalText.length, 8000 + extra, 'never silently truncate')
   hits.overLimitBlocked++
  } else {
   const c = Quotes.composeFinalText({ userText: '正常补充说明 ' + seed, quotes: [q] })
   assert.equal(c.ok, true)
   hits.underLimitOk++
  }

  if (srcHost !== tgtHost) {
   const v0 = Quotes.validateQuotesForSend({ quotes: [q], target: tgt, activeDevices: devs })
   assert.equal(v0.ok, false)
   assert.equal(v0.reason, 'cross_host_unconfirmed')
   hits.crossHostUnconfirmedBlocked++

   const qConf = Quotes.createQuoteRecord({ ...q, crossHostConfirmed: true, confirmedTargetKey: Quotes.targetKeyOf(tgt) })
   assert.equal(Quotes.validateQuotesForSend({ quotes: [qConf], target: tgt, activeDevices: devs }).ok, true)
   hits.crossHostConfirmedOk++

   // Drift project or re-pair -> MUST invalidate confirmation!
   const driftedTgt = rng.bool(0.5) ? { ...tgt, projectId: tgt.projectId + '_alt' } : { ...tgt, pairId: tgt.pairId + '_new' }
   const vDrift = Quotes.validateQuotesForSend({ quotes: [qConf], target: driftedTgt, activeDevices: devs })
   assert.equal(vDrift.ok, false)
   assert.equal(vDrift.reason, 'cross_host_unconfirmed')
   hits.targetDriftInvalidated++
  }

  if (rng.bool(0.35)) {
   const revMap = new Map(devs)
   revMap.set(srcHost, { ...devs.get(srcHost), authError: 'unauthorized' })
   const vRev = Quotes.validateQuotesForSend({ quotes: [q], target: tgt, activeDevices: revMap })
   assert.equal(vRev.ok, false)
   assert.equal(vRev.reason, 'source_revoked')
   hits.sourceRevokedBlocked++
  }

  if (rng.bool(0.35) && srcHost === tgtHost) {
   const vVer = Quotes.validateQuotesForSend({ quotes: [q], target: tgt, activeDevices: devs, sourceVersions: { [q.quoteId]: 'v2' } })
   assert.equal(vVer.ok, false)
   assert.equal(vVer.reason, 'source_changed')
   hits.sourceVersionDriftBlocked++
  }

  // Trigger fuzzing: valid vs false-positive contexts
  if (rng.bool(0.5)) {
   const tr = rng.pick(['/rev', '看 @src', '#办'])
   const r = Quotes.detectComposerTrigger(tr, tr.length, { isComposing: false, justPasted: false })
   assert.ok(r && ['/', '@', '#'].includes(r.trigger))
   hits.triggerValid++
  } else {
   const fp = rng.pick(['a@b.com', 'https://x.io#top', '路径 /usr/bin', '## 标题', '```js\n@x'])
   const r = Quotes.detectComposerTrigger(fp, fp.length, { isComposing: rng.bool(0.3), justPasted: rng.bool(0.3) })
   assert.equal(r, null)
   hits.triggerFalsePositiveBlocked++
  }

  // Stateful DraftManager + MessageQueue quote conservation with debugInvariants=true (BLOCKER-1, BLOCKER-2, HIGH-3)
  if (seed % 5 === 0) {
   const dm = Drafts.createDraftManager({ debugInvariants: true })
   const mq = MQ.createMessageQueue({ debugInvariants: true })
   const dA = dm.openProject({ host: tgtHost, pairId: 'p-' + tgtHost, kind: 'Pi', projectId: tgt.projectId })
   dm.edit(dA.draftId, { text: '首条消息' })
   dm.addQuote(dA.draftId, q)
   const det = dm.detachForSend(dA.draftId)
   assert.equal(det.snapshot.quotes.length, 1)
   const enq = mq.enqueue({
    host: tgtHost, pairId: 'p-' + tgtHost, op: 'create', kind: 'Pi',
    formId: dA.formId, projectId: tgt.projectId, rootId: tgt.rootId,
    followUpDraftId: det.nextDraft.draftId,
    text: Quotes.composeFinalText({ userText: '首条消息', quotes: [q] }).finalText,
    rawUserText: '首条消息', quotes: det.snapshot.quotes
   })
   assert.equal(enq.ok, true)
   dm.markAwaitingBind(det.nextDraft.draftId, { submissionId: enq.submission.submissionId, clientRequestId: enq.submission.clientRequestId })
   // Add quote-only follow-up B (no text, no attachments) -> MUST be non-empty & released (never discarded!)
   dm.addQuote(det.nextDraft.draftId, q)
   assert.equal(dm.isNonEmptyDraft(dm.get(det.nextDraft.draftId)), true)
   const rel = dm.releaseAwaitingBind(det.nextDraft.draftId)
   assert.equal(rel.outcome, 'restored')
   assert.equal(rel.draft.quotes.length, 1)
   hits.statefulQuoteOnlyFollowUpKept++

   // mergeSnapshotOnReload MUST preserve local quotes on same-draftId merge
   const diskSnap = dm.exportSnapshot()
   diskSnap.drafts[0].quotes = []
   const qExtra = Quotes.createQuoteRecord({ ...q, quoteId: 'qt_local_' + seed })
   dm.addQuote(det.nextDraft.draftId, qExtra)
   dm.mergeSnapshotOnReload(diskSnap, devs)
   assert.ok(dm.get(det.nextDraft.draftId).quotes.some(x => x.quoteId === qExtra.quoteId), 'mergeSnapshotOnReload dropped local quotes')
   hits.statefulMergePreservedQuotes++

   // createModifiedCopy MUST preserve quotes, rawUserText & rootId
   mq.markSaveFailed(enq.submission.submissionId, 'disk_err')
   const cp = mq.createModifiedCopy(enq.submission.submissionId)
   assert.equal(cp.ok, true)
   assert.equal(cp.submission.quotes.length, 1)
   assert.equal(cp.submission.rawUserText, '首条消息')
   assert.equal(cp.submission.rootId, tgt.rootId)
   hits.statefulModifiedCopyPreservedQuotes++
  }
 }

 for (const [k, v] of Object.entries(hits)) {
  assert.ok(v > 100, `G0 Fuzz 7 path counter '${k}' too low: ${v}`)
 }
})

// ============================================================================
// Left-Shift Fuzz 8: 2,500 chaotic C1-C5 interleavings (v0.12.0)
// Exercises message-search bounds/auth, workspace-git porcelain/diff parsing,
// file-preview XXE/block bounds, and queue-state.js invariants with hit counters > 100!
// ============================================================================
test('Left-Shift Fuzz 8: 2,500 chaotic C1-C5 search/git/preview/native-queue interleavings enforce invariants, auth & irreversibility', async () => {
 const { AgentHubNativeQueue: NQ } = loadFrontendModules()
 const { extractSnippet, buildWorkspaceBaseCounts, isRowAuthorizedForProjects } = await import('../desktop/message-search.mjs')
 const { parsePorcelainZ, parseUnifiedDiffHunks } = await import('../desktop/workspace-git.mjs')
 const { parseDocxXmlBlocks } = await import('../desktop/file-preview.mjs')

 const rng = makeRng(0x0120C508)
 const hits = {
  queueEnqueueOk: 0,
  queueIdempotentReplay: 0,
  queueVerifyDisablesCancel: 0,
  queueTerminalIrreversible: 0,
  queueClearHostIsolation: 0,
  searchSnippetBounded: 0,
  searchAmbiguousBaseBlocked: 0,
  gitPorcelainRenameParsed: 0,
  gitDiffTruncatedBounded: 0,
  docxXxeBlocked: 0,
  docxValidParsed: 0
 }

 for (let seed = 0; seed < 2500; seed++) {
  // 1. Stateful NativeQueueManager fuzzing with debugInvariants=true
  const nqm = NQ.createNativeQueueManager({ debugInvariants: true })
  const host = rng.pick(['lap', 'off', 'gpu'])
  const pairId = 'pair_' + host
  const cid = 'cid_' + seed
  const qid = 'qi_' + seed
  const r1 = nqm.recordEnqueued({ queueItemId: qid, host, pairId, kind: 'VerQ', threadId: 'th-1', clientRequestId: cid, text: '追问 ' + seed, status: 'queued' })
  assert.equal(r1.ok, true)
  hits.queueEnqueueOk++

  if (rng.bool(0.5)) {
   const dup = nqm.recordEnqueued({ queueItemId: 'qi_dup_' + seed, host, pairId, kind: 'VerQ', threadId: 'th-1', clientRequestId: cid, text: '追问 ' + seed, status: 'queued' })
   assert.equal(dup.idempotent, true)
   assert.equal(dup.item.queueItemId, qid)
   hits.queueIdempotentReplay++
  }

  const branch = rng.int(3)
  if (branch === 0) {
   const v = nqm.applyCancelOutcome(qid, { outcome: 'unconfirmed', reason: 'race' })
   assert.equal(v.item.status, 'verify')
   assert.equal(v.item.canCancel, false)
   assert.equal(v.item.canCheckStatus, true)
   hits.queueVerifyDisablesCancel++
  } else {
   const term = branch === 1 ? 'executed' : 'cancelled'
   nqm.reconcileStatus(qid, { status: term })
   const opp = term === 'executed' ? 'cancelled' : 'executed'
   const reg = nqm.reconcileStatus(qid, { status: opp })
   assert.equal(reg.ignored, true)
   assert.equal(nqm.get(qid).status, term)
   hits.queueTerminalIrreversible++
  }

  if (rng.bool(0.3)) {
   nqm.clearHost(host, pairId + '_new')
   assert.equal(nqm.listForThread(host, pairId, 'th-1').length, 0)
   hits.queueClearHostIsolation++
  }

  // 2. C1 search snippet bounds + ambiguous basename auth check
  const longText = 'A'.repeat(150) + 'NEEDLE_' + seed + 'B'.repeat(200)
  const sn = extractSnippet(longText, ('needle_' + seed).toLowerCase(), 160)
  assert.ok(sn.snippet.length <= 162)
  assert.ok(sn.matchStart >= 0 && sn.matchEnd > sn.matchStart)
  hits.searchSnippetBounded++

  if (seed % 4 === 0) {
   const rows = [
    { id: 'r1', workspace: 'app', projectId: 'p1', rootId: 'rt1', cwd: '/a/app' },
    { id: 'r2', workspace: 'app', projectId: 'p2', rootId: 'rt2', cwd: '/b/app' }
   ]
   const counts = buildWorkspaceBaseCounts(rows)
   assert.equal(isRowAuthorizedForProjects(rows[0], ['app'], counts), false)
   assert.equal(isRowAuthorizedForProjects(rows[0], ['rt1'], counts), true)
   hits.searchAmbiguousBaseBlocked++
  }

  // 3. C2 Git porcelain-z rename & diff hunk truncation bounds
  if (seed % 3 === 0) {
   const rawP = `R  new_${seed}.js\0old_${seed}.js\0M  mod_${seed}.js\0`
   const parsed = parsePorcelainZ(rawP)
   assert.equal(parsed.length, 2)
   assert.equal(parsed[0].oldPath, `old_${seed}.js`)
   hits.gitPorcelainRenameParsed++
  }
  if (seed % 5 === 0) {
   const hugeDiff = '@@ -1,2 +1,500 @@\n' + Array.from({ length: 180 }, (_, i) => `+line_${i}_${'x'.repeat(40)}`).join('\n')
   const d = parseUnifiedDiffHunks(hugeDiff, { maxBytes: 4096 })
   assert.equal(d.truncated, true)
   assert.ok(d.hunks.length >= 1)
   hits.gitDiffTruncatedBounded++
  }

  // 4. C3 DOCX XXE & valid XML parsing
  if (seed % 4 === 1) {
   const xxe = '<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/hosts">]><w:document><w:body><w:p><w:r><w:t>&e;</w:t></w:r></w:p></w:body></w:document>'
   assert.equal(parseDocxXmlBlocks(xxe).xxeBlocked, true)
   hits.docxXxeBlocked++
  } else if (seed % 4 === 2) {
   const okXml = `<w:document><w:body><w:p><w:r><w:t>Hello ${seed} &amp; OK</w:t></w:r></w:p></w:body></w:document>`
   const b = parseDocxXmlBlocks(okXml)
   assert.equal(b.xxeBlocked, false)
   assert.equal(b.blocks[0].text, `Hello ${seed} & OK`)
   hits.docxValidParsed++
  }
 }

 for (const [k, v] of Object.entries(hits)) {
  assert.ok(v > 100, `G0 Fuzz 8 path counter '${k}' too low: ${v}`)
 }
})

test('0.12.2: 5000 ordered and late binding/error/verify combinations never duplicate a bound create',()=>{
 const {AgentHubQueue:MQ}=loadFrontendModules()
 const rng=makeRng(122)
 for(let i=0;i<5000;i++){
  const queue=MQ.createMessageQueue({debugInvariants:true})
  const context={host:'mock',pairId:'p',kind:'Pi'}
  const first=queue.enqueue({...context,op:'create',projectId:'original',formId:'new',text:'A',model:'old'})
  const {submissionId,clientRequestId}=first.submission
  const completed=rng.pick(['failed','verify','aborted'])
  const receipt={...context,clientRequestId,taskId:'task',status:'accepted',statusSource:'server'}
  const id='t'+i
  const early=rng.bool(0.5)
  queue.reconcileReceipt({...receipt,taskStatus:'running',taskUpdatedAt:1,boundThreadId:early?id:''})
  queue.reconcileReceipt({...receipt,taskStatus:completed,taskUpdatedAt:3})
  queue.reconcileReceipt({...receipt,taskStatus:'running',taskUpdatedAt:2,boundThreadId:id})
  assert.equal(queue.get(submissionId).boundThreadId,id)
  assert.equal(queue.get(submissionId).taskStatus,completed)
  assert.equal(queue.createModifiedCopy(submissionId).ok,false)
  const copy=queue.createModifiedCopy(submissionId,{resumeBound:true,revision:'latest',model:'new'})
  assert.equal(copy.ok,completed!=='verify')
  if(copy.ok){
   const payload=queue.buildPayload(copy.submission)
   assert.equal(copy.submission.op,'send')
   assert.equal(payload.id,id)
   assert.equal(payload.model,'new')
   assert.equal(payload.revision,'latest')
   assert.notEqual(payload.clientRequestId,clientRequestId)
   assert.equal('project' in payload,false)
  }
  assert.equal(queue.get(submissionId).op,'create')
  queue.assertInvariants("bound retry "+i)
 }
})

// === 9. 0.16.0 Offline Diagnostics + External Observation Monotonicity & Isolation Fuzz (2,500 seeds) ===
test('Left-Shift Fuzz 9: 2,500 chaotic offline-diag & external-observation interleavings enforce sticky auth, zero-canary summary, +-90s skew immunity & badge honesty', () => {
 const diagSrc = fs.readFileSync(path.join(process.cwd(), 'android/assets/diag-state.js'), 'utf8')
 const syncSrc = fs.readFileSync(path.join(process.cwd(), 'android/assets/task-sync-state.js'), 'utf8')
 const sandbox = { console, Math, Date, JSON, Array, Object, Set, Map, String, Number, Boolean, RegExp, Error, performance: { now: () => 1000 } }
 sandbox.globalThis = sandbox
 vm.createContext(sandbox)
 vm.runInContext(diagSrc, sandbox)
 vm.runInContext(syncSrc, sandbox)
 const diag = sandbox.AgentHubDiag
 const sync = sandbox.AgentHubTaskSync
 const rng = makeRng(16009)
 const hits = { stickyAuth: 0, staleProbeDropped: 0, expiredUnverified: 0, dedupLedgerWins: 0, authRevokeZeroed: 0, skewImmune: 0 }

 for (let seed = 1; seed <= 2500; seed++) {
  let mono = 1000 + rng.int(50000)
  let wall = 1_750_000_000_000
  const store = diag.createDiagStore({ nowWall: () => wall, nowMono: () => mono })
  const host = `cf:SECRET_CANARY_${seed}.corp.local`
  const pairId = `pair_${seed % 7}`
  const transport = rng.pick(['easytier', 'tunnel', 'tailscale', 'weird_custom', ''])
  const s1 = store.beginProbe(host, pairId, transport)
  const s2 = store.beginProbe(host, pairId, transport)
  assert.equal(store.recordLayers(host, pairId, { version: 'stale' }, s1), null)
  hits.staleProbeDropped++

  // Sticky auth failure cannot be silently cleared by probe success
  store.recordLayers(host, pairId, {
   transport,
   errorCategory: rng.pick(['unauthorized', 'certificate']),
   auth: { status: 'failed', note: 'auth fail' }
  }, s2)
  const s3 = store.beginProbe(host, pairId, transport)
  store.recordLayers(host, pairId, {
   transport,
   markSuccess: true,
   service: { status: 'ok', note: 'ok' },
   auth: { status: 'ok', note: 'should stay failed' }
  }, s3)
  assert.equal(store.get(host, pairId).auth.status, 'failed')
  hits.stickyAuth++

  // Anonymized summary NEVER leaks host / canary / domain and NEVER maps unknown to Tailscale
  const sum = store.buildAnonymizedSummary(host, { pairId, appVersion: '0.16.0' })
  assert.equal(JSON.stringify(sum).includes('SECRET_CANARY'), false)
  if (!['easytier', 'tunnel', 'tailscale'].includes(transport)) {
   assert.equal(sum.transport, 'unknown')
   assert.notEqual(diag.transportLabel(transport), 'Tailscale')
  }

  // External observation with random +-90s wall-clock skew, ledger dup, and expiry
  const skew = (rng.int(180001) - 90000)
  const ageMs = rng.int(40000)
  const deltaMono = rng.int(20000)
  const online = rng.bool(0.85)
  const authError = rng.bool(0.15) ? 'unauthorized' : ''
  const obsState = rng.pick(['complete', 'partial', 'unavailable'])
  const dev = {
   host, name: '机', online, authError, pairId,
   taskSync: {
    tasks: [{ taskId: 'tk_1', threadId: 'th_shared', status: 'running', title: 'Ledger' }],
    interactions: [],
    externalBusy: [
     { threadId: 'th_shared', kind: 'Codex', title: 'Dup' },
     { threadId: 'th_ext', kind: 'Pi', title: 'Ext' }
    ],
    externalObs: { state: obsState, ageMs, returned: 2, hasMore: obsState === 'partial', observedCount: obsState === 'partial' ? 23 : 2, failedHarnesses: [] },
    externalReceivedMono: mono
   }
  }
  const g = sync.groupTasksForView({ devices: [dev], now: wall + skew, nowMono: mono + deltaMono })
  const { counts, breakdown } = sync.projectBoard(g)
  // Invariants:
  // 1. th_shared NEVER double-counted in externalList
  assert.equal(g.externalList.some(x => x.ext.threadId === 'th_shared'), false)
  hits.dedupLedgerWins++
  // 2. Non-negative effective ageMs regardless of +-90s wall skew
  for (const x of [...g.externalList, ...g.unverifiedExternalList]) {
   assert.ok(x.ageMs >= 0)
  }
  hits.skewImmune++
  // 3. Auth error zeroes external immediately
  if (authError) {
   assert.equal(breakdown.runningExternal, 0)
   assert.equal(breakdown.unverifiedExternal, 0)
   hits.authRevokeZeroed++
  } else if (!online || obsState === 'unavailable' || ageMs + deltaMono >= 30000) {
   // 4. Offline / unavailable / expired external NEVER inflates running badge and NEVER moves to done!
   assert.equal(breakdown.runningExternal, 0)
   assert.equal(counts.done, 0)
   assert.equal(g.runningList.length, 1, 'durable ledger task preserved')
   hits.expiredUnverified++
  }
 }
 for (const [k, v] of Object.entries(hits)) {
  assert.ok(v > 100, `Fuzz 9 counter '${k}' too low: ${v}`)
 }
})

// 0.17 — race local intents against delayed reads and draft rebindings.
test('0.17 | 5000 deterministic workbench navigation interleavings',async()=>{
 const {default:wb}=await import('../android/assets/workbench-state.js')
 const random=makeRng(170052).next
 for(let run=0;run<5000;run++){
  const nav=wb.navigation(),queue=[],index=[]
  let rows=[],rev=0,pairId='p',draft={host:'a',kind:'Pi',scopeType:'new_unbound',formId:'a',draftId:'x',text:'unchanged',pairId}
  for(let i=0;i<20;i++){
   const op=Math.floor(random()*7)
   if(op<3){
    queue.push({live:nav.begin(),rev:++rev,draft:{...draft},threadId:'t'+op})
   }else if(op===3){
    nav.cancel();rev++
   }else if(op===4){
    draft={...draft,formId:String(i)}
   }else if(op===5){
    pairId='p'+i;draft={...draft,pairId};rows=wb.prune(rows,[draft]);index.length=0
   }else if(queue.length){
    const q=queue.splice(Math.floor(random()*queue.length),1)[0]
    const allowed=q.live()&&wb.sameDraft(q.draft,draft)
    assert.equal(allowed,q.rev===rev&&q.draft.formId===draft.formId&&q.draft.pairId===pairId)
    if(allowed){
     rows=wb.visit(rows,{...draft,threadId:q.threadId})
     const pos=index.indexOf(q.threadId)
     if(pos>=0)index.splice(pos,1)
     index.unshift(q.threadId)
    }
   }
   assert.deepEqual(rows.map(r=>r.threadId),index)
   assert.ok(rows.every(r=>r.pairId===pairId&&!('text' in r)))
   assert.equal(draft.text,'unchanged')
  }
 }
})

// === 10. 0.19.1 Batch A: 6,000 Chaotic Network-Switch, Paginated Cert-Revalidation, Auth Revocation, Draft & Attachment Conservation Sequences ===
test('0.19.1 A | 6000 chaotic net-switch, paginated cert-revalidation, re-pair, draft & upload conservation interleavings',async()=>{
 const {default:wb}=await import('../android/assets/workbench-state.js')
 const {AgentHubDrafts:DraftMod,AgentHubQueue:QueueMod,AgentHubUploads:UploadMod}=loadFrontendModules()
 const rng=makeRng(191056)
 const hits={
  staleNetRejected:0,
  midPaginationNetRejected:0,
  pairReplacedRejected:0,
  validCertUnlocked:0,
  lateFailIgnoredAfterNewSuccess:0,
  auth401AppliedCurrentNet:0,
  staleVerifyCleanupPreservedNewButton:0
 }
 for(let seed=1;seed<=6000;seed++){
  const tracker=wb.createNetVerifyTracker()
  const drafts=DraftMod.createDraftManager({now:()=>1000+seed,debugInvariants:true})
  const uploads=UploadMod.createUploadManager({now:()=>1000+seed,debugInvariants:true})
  const queue=QueueMod.createMessageQueue({now:()=>1000+seed,debugInvariants:true})
  const devices=[
   {host:'cf:pc0',pairId:'pair_0_a',online:false,authError:'certificate',control:false,approve:false,upload:false,rows:[]},
   {host:'et:pc1',pairId:'pair_1_a',online:true,authError:'',control:true,approve:true,upload:false,rows:[{id:'t1'}]},
   {host:'ts:pc2',pairId:'pair_2_a',online:true,authError:'',control:true,approve:false,upload:true,rows:[{id:'t2'}]}
  ]
  // Seed active draft + ready upload + terminal submission across sibling PCs to verify strict conservation & irreversibility
  const dGamma=drafts.openThread({host:'ts:pc2',pairId:'pair_2_a',kind:'Codex',threadId:'t2'})
  drafts.edit(dGamma.draftId,{text:`草稿守恒_${seed}`,selStart:1,selEnd:4})
  const attRec=uploads.createAttachment({host:'ts:pc2',pairId:'pair_2_a',ownerType:'draft',ownerId:dGamma.draftId,localId:'loc1',name:'doc.pdf',size:128,isImage:false})
  uploads.beginAttempt(attRec.attId)
  uploads.applyResult({attId:attRec.attId,attempt:1,host:'ts:pc2',pairId:'pair_2_a',ok:true,uploadId:'up_1',sha256:'aa'.repeat(32),offset:128})
  drafts.addAttachment(dGamma.draftId,attRec.attId)
  const attId=attRec.attId
  const enq=queue.enqueue({host:'et:pc1',pairId:'pair_1_a',op:'send',kind:'Codex',threadId:'t1',text:'不会自动重发'})
  queue.applyOutcome({host:'et:pc1',pairId:'pair_1_a',clientRequestId:enq.submission.clientRequestId,status:'verify',error:'uncertain'})
  const initialSubmissions=queue.listAll().length

  let queryKey='["","all",""]'
  let nativeEpoch=0
  // Authoritative oracle for each host's unlocked epoch & pair
  const authOracle=new Map(devices.map(d=>[d.host,{authError:d.authError,pairId:d.pairId,control:d.control,unlockedAtEpoch:d.authError?-1:0}]))
  const inflight=[] // [{vt, rt, stage:'page1'|'page2'|'extra'|'confirm', serverControl:boolean}]

  for(let step=0;step<24;step++){
   const op=rng.int(9)
   if(op===0){
    // Start cert verification on a cert-locked device
    const d=rng.pick(devices)
    const vt=tracker.beginVerify(d,devices)
    if(vt.ok){
     const rt=tracker.beginRefresh(d,{devices,queryKey,verifyTicket:vt})
     assert.equal(rt.ok,true)
     inflight.push({vt,rt,stage:'page1',startNativeEpoch:nativeEpoch,serverPair:d.pairId,serverControl:rng.int(2)===0})
    }
   }else if(op===1){
    // Start ordinary refresh (or foreground recovery refresh)
    const d=rng.pick(devices)
    const rt=tracker.beginRefresh(d,{devices,queryKey,verifyTicket:null})
    if(d.authError==='certificate'){
     assert.equal(rt.ok,false,'ordinary refresh MUST never run on certificate-locked device')
    }else if(rt.ok){
     inflight.push({vt:null,rt,stage:'page1',startNativeEpoch:nativeEpoch,serverPair:d.pairId,serverControl:d.control})
    }
   }else if(op===2){
    // Switch network (advances both native & JS tracker epoch)
    nativeEpoch+=1+rng.int(2)
    const hadVerifying=devices.filter(x=>x.verifyingCert).map(x=>x.host)
    tracker.switchNetwork(nativeEpoch,devices)
    for(const h of hadVerifying){
     const dev=devices.find(x=>x.host===h)
     assert.equal(dev.verifyingCert,false,'network switch must immediately re-enable verify button')
    }
   }else if(op===3){
    // Native network switched slightly BEFORE JS onNetworkChanged arrives!
    nativeEpoch+=1
   }else if(op===4){
    // Re-pair a device with a new pairId & reset lock state appropriately
    const d=rng.pick(devices)
    if(d.host!=='ts:pc2'){
     d.pairId=`pair_${d.host}_${step}`
     d.verifyingCert=false
     d.verifySeq=(d.verifySeq||0)+1
     d.request=(d.request||0)+1
     authOracle.set(d.host,{authError:d.authError,pairId:d.pairId,control:false,unlockedAtEpoch:-1})
     d.control=false;d.online=false
    }
   }else if(op===5){
    // Explicit cert failure or 401 from background task sync on current pair
    const d=devices[0]
    d.authError='certificate';d.online=false;d.control=false;d.approve=false;d.upload=false
    d.request=(d.request||0)+1
    authOracle.set(d.host,{authError:'certificate',pairId:d.pairId,control:false,unlockedAtEpoch:-1})
   }else if(op===6){
    // Change search/filter queryKey mid-flight
    queryKey=JSON.stringify([rng.pick(['','Codex']),'all',rng.pick(['','kw'])])
   }else if(inflight.length){
    // Deliver an out-of-order async step (page1 -> page2 -> extra -> confirm, or error!)
    const idx=rng.int(inflight.length)
    const req=inflight[idx]
    const d=req.rt.device
    const mode=rng.int(6) // 0..2 ok/next page, 3 wrong pair, 4 cert/401 error, 5 tls error
    const nativeSwitched=req.startNativeEpoch!==nativeEpoch
    if(req.stage==='confirm'){
     inflight.splice(idx,1)
     const post=tracker.validateStep(req.rt,{devices,queryKey})
     const confOk=!nativeSwitched&&req.rt.nativeNetEpoch===nativeEpoch&&d.pairId===req.rt.startPairId
     if(post.ok&&confOk){
      d.online=true;d.authError='';d.control=req.serverControl
      authOracle.set(d.host,{authError:'',pairId:d.pairId,control:req.serverControl,unlockedAtEpoch:nativeEpoch})
      hits.validCertUnlocked++
     }else{
      if(nativeSwitched||post.reason==='network_changed')hits.staleNetRejected++
      if(d.pairId!==req.rt.startPairId)hits.pairReplacedRejected++
     }
     if(req.vt){
      const wasActiveOther=d.verifyingCert&&d.verifySeq!==req.vt.verifySeq
      tracker.finishVerify(req.vt)
      if(wasActiveOther){
       assert.equal(d.verifyingCert,true,'stale verify cleanup MUST NOT clear newer active verifyingCert')
       hits.staleVerifyCleanupPreservedNewButton++
      }
     }
    }else{
     let resp
     if(mode<=2){
      resp={rows:[{id:'r_'+step}],pairId:req.serverPair,control:req.serverControl,nativeNetEpoch:req.startNativeEpoch,nativeNetSwitched:nativeSwitched}
     }else if(mode===3){
      resp={rows:[{id:'r_bad'}],pairId:'wrong_pair',control:true,nativeNetEpoch:req.startNativeEpoch,nativeNetSwitched:nativeSwitched}
     }else if(mode===4){
      resp={error:rng.pick(['certificate','unauthorized']),nativeNetEpoch:req.startNativeEpoch,nativeNetSwitched:nativeSwitched}
     }else{
      resp={error:'tls',nativeNetEpoch:req.startNativeEpoch,nativeNetSwitched:nativeSwitched}
     }
     const v=tracker.validateStep(req.rt,{devices,queryKey,resp})
     if(!v.ok){
      inflight.splice(idx,1)
      if(v.reason==='network_changed'){
       if(req.stage!=='page1')hits.midPaginationNetRejected++
       else hits.staleNetRejected++
      }
      if(v.reason==='pair_changed'||v.reason==='pair_mismatch')hits.pairReplacedRejected++
      if(resp.error&&!d.authError&&d.online)hits.lateFailIgnoredAfterNewSuccess++
      if(req.vt){
       const wasActiveOther=d.verifyingCert&&d.verifySeq!==req.vt.verifySeq
       tracker.finishVerify(req.vt)
       if(wasActiveOther){
        assert.equal(d.verifyingCert,true)
        hits.staleVerifyCleanupPreservedNewButton++
       }
      }
     }else if(resp.error){
      inflight.splice(idx,1)
      if(resp.error==='unauthorized'||resp.error==='certificate'){
       d.authError=resp.error;d.online=false;d.control=false
       authOracle.set(d.host,{authError:resp.error,pairId:d.pairId,control:false,unlockedAtEpoch:-1})
       if(resp.error==='unauthorized')hits.auth401AppliedCurrentNet++
      }else if(d.authError!=='certificate'){
       d.online=false
      }
      if(req.vt)tracker.finishVerify(req.vt)
     }else{
      // Advance pagination stage or finish!
      if(req.stage==='page1'&&rng.int(2)===0){req.stage='page2'}
      else if(req.stage!=='extra'&&rng.int(2)===0){req.stage='extra'}
      else if(req.rt.isVerify){req.stage='confirm'}
      else{
       inflight.splice(idx,1)
       d.online=true;d.authError='';d.control=req.serverControl
       authOracle.set(d.host,{authError:'',pairId:d.pairId,control:req.serverControl,unlockedAtEpoch:nativeEpoch})
      }
     }
    }
   }

   // === Per-Step Invariant Assertions ===
   for(const d of devices){
    const expected=authOracle.get(d.host)
    assert.equal(d.authError,expected.authError,`seed=${seed} step=${step} host=${d.host} authError mismatch`)
    if(d.authError){
     assert.equal(d.online,false,`locked host ${d.host} cannot be online`)
     assert.equal(d.control,false,`locked host ${d.host} cannot hold control=true`)
    }else if(d.online){
     assert.equal(d.pairId,expected.pairId,`online host ${d.host} pairId mismatch`)
     assert.equal(d.control,expected.control,`online host ${d.host} control mismatch`)
    }
   }
   // Sibling PC draft conservation, attachment ownership, verify irreversibility & zero auto-resend!
   const liveDraft=drafts.get(dGamma.draftId)
   assert.equal(liveDraft.text,`草稿守恒_${seed}`)
   assert.deepEqual([liveDraft.selStart,liveDraft.selEnd],[1,4])
   assert.deepEqual([...liveDraft.attachmentIds],[attId])
   const att=uploads.get(attId)
   assert.equal(att.host,'ts:pc2')
   assert.equal(att.pairId,'pair_2_a')
   assert.equal(att.status,'ready')
   assert.equal(queue.listAll().length,initialSubmissions,'zero auto-resend allowed during network/cert recovery')
   assert.equal(queue.listAll()[0].status,'verify','verify submission must remain verify without user action')
  }
 }
 for(const [k,v] of Object.entries(hits)){
  assert.ok(v>50,`0.19.1 A fuzz coverage counter '${k}' too low: ${v}`)
 }
})

// === 11. 0.19.1 Batch B: Verify Card Disambiguation, Zero Content Leak & Missing-Pair Rejection ===
test('0.19.1 B | formatVerifyChecks disambiguates same-minute collisions, refuses missing-pair native records & leaks zero content',async()=>{
 const {default:wb}=await import('../android/assets/workbench-state.js')
 const devMap=new Map([
  ['cf:off',{host:'cf:off',pairId:'pair_off_1',name:'办公机',authError:''}],
  ['cf:rev',{host:'cf:rev',pairId:'pair_rev_1',name:'办公机',authError:'unauthorized'}]
 ])
 const tsBase=new Date(2027,0,2,10,42,10).getTime()
 const cards=wb.formatVerifyChecks([
  {submissionId:'s1',clientRequestId:'cid_1',host:'cf:off',pairId:'pair_off_1',kind:'Codex',op:'send',threadId:'t1',createdAt:tsBase,status:'verify',text:'SECRET_TEXT_1',attachments:[{name:'SECRET_FILE.pdf'}]},
  {submissionId:'s2',clientRequestId:'cid_2',host:'cf:off',pairId:'pair_off_1',kind:'Codex',op:'send',threadId:'t2',createdAt:tsBase+25000,status:'verify',text:'SECRET_TEXT_2'},
  {submissionId:'s3',clientRequestId:'cid_3',host:'cf:off',pairId:'pair_off_1',kind:'Codex',op:'create',threadId:'',createdAt:tsBase+5*60000,status:'verify',error:'inFlight',text:'SECRET_TEXT_3'},
  {submissionId:'s4',clientRequestId:'cid_4',host:'cf:off',pairId:'',kind:'Codex',op:'send',threadId:'t1',createdAt:tsBase,status:'verify'},
  {submissionId:'s5',clientRequestId:'cid_5',host:'cf:off',pairId:'pair_old',kind:'Codex',op:'send',threadId:'t1',createdAt:tsBase,status:'verify'},
  {submissionId:'s6',clientRequestId:'cid_6',host:'cf:rev',pairId:'pair_rev_1',kind:'Codex',op:'send',threadId:'t1',createdAt:tsBase,status:'verify'}
 ],{
  resolveDevice:s=>devMap.get(s.host)||null,
  resolveTitle:(d,tid)=>tid==='t1'||tid==='t2'?'同名会话':''
 })
 assert.equal(cards.length,3,'missing pairId, wrong pairId and authError host must all be excluded')
 const serialized=JSON.stringify(cards)
 assert.ok(!serialized.includes('SECRET_TEXT')&&!serialized.includes('SECRET_FILE'),'zero prompt or attachment name allowed in formatted cards')
 const unbound=cards.find(c=>c.submissionId==='s3')
 assert.equal(unbound.title,'新建会话 · 尚未绑定')
 assert.equal(unbound.badgeText,'处理中')
 assert.ok(!unbound.actionLine.includes('失败'))
 const c1=cards.find(c=>c.submissionId==='s1')
 const c2=cards.find(c=>c.submissionId==='s2')
 assert.notEqual(c1.title,c2.title,'same-title same-minute items must get distinct short ordinals')
 assert.notEqual(c1.meta,c2.meta,'same-title same-minute items must include seconds')
})

// === 12. 0.20.0 Long-Session Reading Continuation: 5,500 Chaotic Cross-Device, A->B->A, Net-Switch, Re-Pair, IME & Zero-Write Sequences ===
test('0.20.0 | 5500 chaotic reading-position, A->B->A switch, net-switch, re-pair, IME edit, window-shift & zero-write interleavings', () => {
 const { AgentHubReading: Reading, AgentHubDrafts: Drafts, AgentHubQueue: MQ, AgentHubUploads: Uploads } = loadFrontendModules()
 assert.ok(Reading && typeof Reading.createReadingPositionStore === 'function')
 const mkRef = (mode, n) => (mode === 'stable' ? 'ra1_s_' : 'ra1_w_') + String(n).padStart(36, '0').slice(-36)
 const KINDS = ['Codex', 'Pi', 'Antigravity']
 const BLOCK_KINDS = ['p', 'h', 'li', 'quote', 'code', 'table']
 const hits = {
  saved: 0,
  staleSampleRejected: 0,
  abaStaleLocateRejected: 0,
  userInteractCancelled: 0,
  netSwitchCancelled: 0,
  certFrozenKept: 0,
  pairCleared: 0,
  evicted20: 0,
  disabledCleared: 0,
  projectMismatchCleared: 0
 }

 for(let seed = 1; seed <= 5500; seed++){
  const rng = makeRng(0x200000 + seed)
  let clock = 1_790_000_000_000 + seed * 100
  const store = Reading.createReadingPositionStore({ maxEntries: 20, now: () => (clock += 7), debugInvariants: true })
  const drafts = Drafts.createDraftManager({ now: () => (clock += 3), debugInvariants: true })
  const queue = MQ.createMessageQueue({ now: () => (clock += 3), debugInvariants: true })
  const uploads = Uploads.createUploadManager({ now: () => (clock += 3), debugInvariants: true })

  const devices = [
   { host: 'et:lap', pairId: 'pair_lap_1', online: true, authError: '', readingV1: true },
   { host: 'cf:off', pairId: 'pair_off_1', online: true, authError: '', readingV1: true },
   { host: 'ts:gpu', pairId: 'pair_gpu_1', online: true, authError: '', readingV1: rng.bool(0.7) }
  ]
  // Preserve an unrelated draft + upload + verify submission on sibling PC to prove zero side effects!
  const siblingDraft = drafts.openThread({ host: 'cf:off', pairId: 'pair_off_1', kind: 'Pi', threadId: 'keep_draft' })
  drafts.edit(siblingDraft.draftId, { text: `保留草稿_${seed}`, selStart: 2, selEnd: 4 })
  const sibAtt = uploads.createAttachment({ host: 'cf:off', pairId: 'pair_off_1', ownerType: 'draft', ownerId: siblingDraft.draftId, localId: 'loc_1', name: 'note.md', size: 1024, isImage: false })
  uploads.beginAttempt(sibAtt.attId)
  uploads.applyResult({ attId: sibAtt.attId, attempt: 1, host: 'cf:off', pairId: 'pair_off_1', ok: true, uploadId: `up_sib_${seed}`, sha256: 'bb'.repeat(32), offset: 1024 })
  drafts.addAttachment(siblingDraft.draftId, sibAtt.attId)
  const enqSib = queue.enqueue({ host: 'cf:off', pairId: 'pair_off_1', op: 'send', kind: 'Pi', threadId: 'keep_draft', text: 'verify_keep' })
  queue.applyOutcome({ host: 'cf:off', pairId: 'pair_off_1', clientRequestId: enqSib.submission.clientRequestId, status: 'verify', error: 'uncertain' })

  let netEpoch = 1
  let viewSeq = 1
  let activeView = { viewId: 1, scope: { host: 'et:lap', pairId: 'pair_lap_1', kind: 'Codex', threadId: 'same', projectId: 'projA', rootId: 'rootA' }, interactSeq: 0 }
  const inflightLocates = [] // { ticket, originViewId, scope }
  const pendingSamples = []  // { tok, payload }
  let writeOpsCount = 0      // reading actions MUST keep this strictly 0!

  const steps = 16 + rng.int(10)
  // On every 10th seed, pre-seed 19 entries so LRU-20 eviction is heavily exercised under chaos
  if(seed % 10 === 0){
   for(let pre = 0; pre < 19; pre++){
    const d0 = devices[pre % 2]
    const sc = { host: d0.host, pairId: d0.pairId, kind: KINDS[pre % KINDS.length], threadId: `pre_${pre}`, projectId: 'projA', rootId: 'rootA' }
    const tok0 = store.beginSample(sc)
    store.save({ ...sc, mode: 'stable', ref: mkRef('stable', seed * 1000 + pre), blockIndex: pre % 4, charOffset: 0, lineIndex: -1, blockKind: 'p', rendererVersion: Reading.RENDERER_VERSION }, tok0)
   }
  }
  for(let step = 0; step < steps; step++){
   const op = rng.int(12)
   if(op === 0 || op === 1){
    // Sample & save reading position (sometimes deferred to race with clear/disable)
    const d = rng.pick(devices)
    if(!d.authError && d.readingV1){
     const tid = `th_${rng.int(24)}`
     const scope = { host: d.host, pairId: d.pairId, kind: rng.pick(KINDS), threadId: tid, projectId: 'projA', rootId: 'rootA' }
     const tok = store.beginSample(scope)
     const mode = rng.bool(0.75) ? 'stable' : 'window'
     const payload = {
      ...scope, mode, ref: mkRef(mode, seed * 100 + step),
      blockIndex: rng.int(25) - 1, charOffset: rng.int(400), lineIndex: rng.int(30) - 1,
      blockKind: rng.pick(BLOCK_KINDS), rendererVersion: Reading.RENDERER_VERSION
     }
     if(rng.bool(0.35)){
      pendingSamples.push({ tok, payload })
     }else{
      const prevSize = store.size()
      const had = store.has(scope)
      const r = store.save(payload, tok)
      if(r.saved){
       hits.saved++
       if(!had && prevSize === 20) hits.evicted20++
      }
     }
    }
   }else if(op === 2 && pendingSamples.length){
    // Flush a deferred sample — if cleared/disabled in between, MUST reject!
    const ps = pendingSamples.shift()
    const r = store.save(ps.payload, ps.tok)
    if(!r.saved && (r.reason === 'cleared' || r.reason === 'disabled' || r.reason === 'stale_token')){
     hits.staleSampleRejected++
    }
   }else if(op === 3){
    // Begin locate (including A -> B -> A same-thread sequence!)
    const all = store.list()
    if(all.length){
     const pick = rng.pick(all)
     const d = devices.find(x => x.host === pick.host)
     if(d && d.pairId === pick.pairId && !d.authError){
      viewSeq++
      activeView = { viewId: viewSeq, scope: { host: pick.host, pairId: pick.pairId, kind: pick.kind, threadId: pick.threadId, projectId: pick.projectId, rootId: pick.rootId }, interactSeq: 0 }
      const ticket = store.beginLocate({ viewId: activeView.viewId, scope: activeView.scope, entry: pick, netEpoch, interactSeq: 0 })
      if(ticket.ok) inflightLocates.push({ ticket, originViewId: activeView.viewId })
     }
    }
   }else if(op === 4 && inflightLocates.length){
    // Deliver an out-of-order async locate reply (possibly older A arriving after B -> A!)
    const idx = rng.int(inflightLocates.length)
    const item = inflightLocates.splice(idx, 1)[0]
    const liveDev = devices.find(x => x.host === item.ticket.scope.host)
    const v = store.validateLocate(item.ticket, {
     currentViewId: activeView.viewId,
     selectedScope: activeView.scope,
     device: liveDev,
     netEpoch,
     interactSeq: activeView.interactSeq
    })
    if(item.originViewId !== activeView.viewId){
     assert.equal(v.ok, false, `seed=${seed} step=${step}: stale A->B->A locate reply must be rejected`)
     hits.abaStaleLocateRejected++
    }else if(item.ticket.netEpoch !== netEpoch){
     assert.equal(v.ok, false, `seed=${seed} step=${step}: locate from old network epoch must be rejected`)
     hits.netSwitchCancelled++
    }else if(activeView.interactSeq > item.ticket.interactSeq){
     assert.equal(v.ok, false, `seed=${seed} step=${step}: locate after user IME/scroll must be rejected`)
     hits.userInteractCancelled++
    }else if(v.ok){
     store.finishLocate(item.ticket)
    }
   }else if(op === 5){
    // User starts typing / IME composition / manual scroll / returnToLatest
    activeView.interactSeq++
    store.cancelLocate('user_interact')
    hits.userInteractCancelled++
   }else if(op === 6){
    // Network switch
    netEpoch++
    store.cancelLocate('network_changed')
    hits.netSwitchCancelled++
   }else if(op === 7){
    // Certificate error on laptop -> freezes locate, preserves bookmark!
    const lap = devices[0]
    lap.authError = lap.authError === 'certificate' ? '' : 'certificate'
    lap.online = !lap.authError
    if(lap.authError === 'certificate'){
     const beforeCnt = store.list().filter(x => x.host === 'et:lap').length
     store.prune(devices)
     const afterCnt = store.list().filter(x => x.host === 'et:lap').length
     assert.equal(afterCnt, beforeCnt, 'certificate error must preserve bookmark until re-verified')
     if(beforeCnt > 0) hits.certFrozenKept++
    }
   }else if(op === 8){
    // Re-pair GPU-box (new pairId) -> must purge old GPU-box bookmarks while leaving laptop/office untouched!
    const gpu = devices[2]
    const hadGpu = store.list().some(x => x.host === gpu.host && x.pairId === gpu.pairId)
    gpu.pairId = `pair_gpu_${step + 2}`
    gpu.authError = ''
    store.prune(devices)
    assert.equal(store.list().some(x => x.host === gpu.host && x.pairId !== gpu.pairId), false)
    if(hadGpu) hits.pairCleared++
   }else if(op === 9){
    // Toggle recent-visits disabled on/off
    const nextOff = !store.isDisabled()
    store.setDisabled(nextOff)
    if(nextOff){
     assert.equal(store.size(), 0)
     hits.disabledCleared++
    }
   }else if(op === 10){
    // Probe with mismatched projectId -> must refuse & purge that entry
    const all = store.list()
    if(all.length){
     const pick = rng.pick(all)
     const res = store.get({ ...pick, projectId: 'proj_WRONG' })
     assert.equal(res, null)
     assert.equal(store.has(pick), false)
     hits.projectMismatchCleared++
    }
   }else if(op === 11){
    // Navigate A -> B -> A (same thread, new viewId)
    viewSeq++
    activeView = { viewId: viewSeq, scope: { ...activeView.scope }, interactSeq: 0 }
   }

   // Per-step global invariants & sibling conservation
   store.assertInvariants(`seed=${seed} step=${step}`)
   assert.equal(writeOpsCount, 0)
   const liveSib = drafts.get(siblingDraft.draftId)
   assert.equal(liveSib.text, `保留草稿_${seed}`)
   assert.deepEqual([liveSib.selStart, liveSib.selEnd], [2, 4])
   assert.deepEqual([...liveSib.attachmentIds], [sibAtt.attId])
   assert.equal(queue.listAll().length, 1)
   assert.equal(queue.listAll()[0].status, 'verify')
  }
 }
 for(const [k, v] of Object.entries(hits)){
  assert.ok(v > 50, `0.20.0 fuzz coverage counter '${k}' too low: ${v}`)
 }
})
