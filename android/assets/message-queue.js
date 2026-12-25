// AgentHub 0.7.7 MessageQueue — Immutable submission ledger with unified receipt reconciliation.
// - Separates submitted A from follow-up draft B via explicit followUpDraftId & non-empty formId (S1/R1/R2).
// - Single reconcileReceipt() handles HTTP response, SSE bound/gap, task snapshot, background reconcile & Tasks tab check.
// - Never matches two empty formIds together; prevents duplicate migrations & detects target conflicts.
// - Persists sending / pending_bind / checking / verify / rejected states for opt-in encrypted restart recovery (R3).
(function(root, factory){
 const api = factory()
 if(typeof module === 'object' && module.exports) module.exports = api
 if(root) root.AgentHubQueue = api
})(typeof globalThis !== 'undefined' ? globalThis : this, function(){

 const SCHEMA_VERSION = 2

 function normStr(v){ return String(v == null ? '' : v).trim() }

 function defaultUuid(){
  if(typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
   const r = Math.random() * 16 | 0
   return (c === 'x' ? r : (r & 3 | 8)).toString(16)
  })
 }

 function cloneSub(s){
  if(!s) return null
  return {
   ...s,
   attachmentIds: Array.isArray(s.attachmentIds) ? s.attachmentIds.slice() : [],
   attachments: Array.isArray(s.attachments) ? s.attachments.map(a => ({ ...a })) : [],
   boundRow: s.boundRow ? { ...s.boundRow } : null
  }
 }

 function createMessageQueue({ now = () => Date.now(), uuidGen = defaultUuid } = {}){
  let seq = 0
  const byId = new Map()      // submissionId -> record
  const byReqKey = new Map()  // `${host}|${clientRequestId}` -> submissionId
  const byTaskKey = new Map() // `${host}|${taskId}` -> submissionId
  const listeners = new Set()

  function emit(reason, sub){
   const snap = cloneSub(sub)
   for(const fn of listeners){
    try{ fn({ reason, submission: snap }) }catch{}
   }
  }

  // S1: Strictly refuse matching two empty formIds!
  function scopeMatches(sub, { host, pairId = '', kind = '', threadId = '', formId = '', projectId = '' }){
   if(!sub || sub.dismissed) return false
   if(host && sub.host !== normStr(host)) return false
   if(pairId && sub.pairId && sub.pairId !== normStr(pairId)) return false
   if(kind && sub.kind !== normStr(kind)) return false
   const tid = normStr(threadId)
   if(tid){
    return sub.threadId === tid || sub.boundThreadId === tid
   }
   const fid = normStr(formId)
   if(fid && sub.op === 'create' && !sub.boundThreadId){
    return !!sub.formId && sub.formId === fid
   }
   const pid = normStr(projectId)
   if(pid && sub.op === 'create' && !sub.boundThreadId && !fid){
    return sub.projectId === pid
   }
   return false
  }

  function hasInFlight(scope){
   for(const sub of byId.values()){
    if(!scopeMatches(sub, scope)) continue
    if(sub.inFlight || sub.status === 'sending' || sub.status === 'checking') return true
   }
   return false
  }

  function enqueue({
   host, pairId = '', op = 'send', kind, threadId = '', formId = '', projectId = '',
   followUpDraftId = '', viewId = 0,
   revision = '', model = '', modelName = '', effort = '', text = '',
   attachmentIds = [], attachments = [], clientRequestId = ''
  }){
   const h = normStr(host), k = normStr(kind), fid = normStr(formId)
   const scope = { host: h, pairId, kind: k, threadId, formId: fid, projectId }
   if(hasInFlight(scope)){
    return { ok: false, reason: 'in_flight' }
   }
   const ts = now()
   const cid = normStr(clientRequestId) || uuidGen()
   const subId = `sub_${ts.toString(36)}_${(++seq).toString(36)}`
   const rec = {
    schemaVersion: SCHEMA_VERSION,
    submissionId: subId,
    clientRequestId: cid,
    host: h,
    pairId: normStr(pairId),
    op: op === 'create' ? 'create' : 'send',
    kind: k,
    threadId: normStr(threadId),
    formId: fid,
    projectId: normStr(projectId),
    followUpDraftId: normStr(followUpDraftId),
    followUpMigrated: false,
    viewId: Number(viewId) || 0,
    revision: String(revision || ''),
    model: String(model || ''),
    modelName: String(modelName || ''),
    effort: String(effort || ''),
    text: String(text || ''),
    attachmentIds: Array.isArray(attachmentIds) ? attachmentIds.slice() : [],
    attachments: Array.isArray(attachments) ? attachments.map(a => ({
     attId: String(a.attId || ''),
     uploadId: String(a.uploadId || ''),
     name: String(a.name || ''),
     sha256: String(a.sha256 || ''),
     size: Number(a.size) || 0,
     isImage: !!a.isImage
    })) : [],
    status: 'sending', // sending | checking | accepted | rejected | verify
    boundStatus: op === 'create' ? 'unbound' : 'bound', // unbound | pending_bind | bound
    error: '',
    errorDetail: '',
    taskId: '',
    boundThreadId: normStr(threadId),
    boundRow: null,
    inFlight: true,
    attempts: 1,
    dismissed: false,
    createdAt: ts,
    updatedAt: ts
   }
   byId.set(subId, rec)
   byReqKey.set(`${h}|${cid}`, subId)
   emit('enqueued', rec)
   return { ok: true, submission: cloneSub(rec) }
  }

  function get(submissionId){
   return cloneSub(byId.get(submissionId) || null)
  }

  function findByRequest(host, clientRequestId, pairId = ''){
   const id = byReqKey.get(`${normStr(host)}|${normStr(clientRequestId)}`)
   const rec = id ? byId.get(id) : null
   if(!rec) return null
   if(pairId && rec.pairId && rec.pairId !== normStr(pairId)) return null
   return cloneSub(rec)
  }

  function findByTask(host, taskId, pairId = ''){
   const id = byTaskKey.get(`${normStr(host)}|${normStr(taskId)}`)
   const rec = id ? byId.get(id) : null
   if(!rec) return null
   if(pairId && rec.pairId && rec.pairId !== normStr(pairId)) return null
   return cloneSub(rec)
  }

  function listForScope(scope){
   const out = []
   for(const sub of byId.values()){
    if(scopeMatches(sub, scope)) out.push(cloneSub(sub))
   }
   out.sort((a, b) => a.createdAt - b.createdAt)
   return out
  }

  function listAll(){
   return [...byId.values()].filter(s => !s.dismissed).map(cloneSub)
  }

  function listPendingBind(host = ''){
   const h = normStr(host)
   const out = []
   for(const sub of byId.values()){
    if(sub.dismissed) continue
    if(h && sub.host !== h) continue
    if(sub.op === 'create' && !sub.boundThreadId && (sub.boundStatus === 'pending_bind' || sub.status === 'checking' || sub.status === 'verify')){
     out.push(cloneSub(sub))
    }
   }
   return out
  }

  function buildPayload(sub){
   const uploadIds = (sub.attachments || []).map(a => a.uploadId).filter(Boolean)
   const digests = (sub.attachments || []).map(a => a.sha256).filter(Boolean)
   if(sub.op === 'create'){
    return {
     host: sub.host,
     kind: sub.kind,
     project: sub.projectId,
     model: sub.model,
     effort: sub.effort,
     text: sub.text,
     clientRequestId: sub.clientRequestId,
     ...(uploadIds.length ? { attachments: uploadIds } : {}),
     ...(digests.length ? { attachmentDigests: digests } : {})
    }
   }
   return {
    host: sub.host,
    kind: sub.kind,
    id: sub.threadId,
    revision: sub.revision,
    model: sub.model,
    effort: sub.effort,
    text: sub.text,
    clientRequestId: sub.clientRequestId,
    ...(uploadIds.length ? { attachments: uploadIds } : {}),
    ...(digests.length ? { attachmentDigests: digests } : {})
   }
  }

  function prepareExactRetry(submissionId, overrides = null){
   const rec = byId.get(submissionId)
   if(!rec || rec.dismissed) return { ok: false, reason: 'missing' }
   if(rec.inFlight) return { ok: false, reason: 'in_flight' }
   if(rec.status === 'accepted') return { ok: false, reason: 'already_accepted', submission: cloneSub(rec) }
   if(overrides && typeof overrides === 'object'){
    const changed =
     (overrides.text !== undefined && String(overrides.text) !== rec.text) ||
     (overrides.model !== undefined && String(overrides.model) !== rec.model) ||
     (overrides.effort !== undefined && String(overrides.effort) !== rec.effort) ||
     (overrides.threadId !== undefined && normStr(overrides.threadId) !== rec.threadId) ||
     (overrides.projectId !== undefined && normStr(overrides.projectId) !== rec.projectId) ||
     (overrides.revision !== undefined && String(overrides.revision) !== rec.revision) ||
     (Array.isArray(overrides.attachments) && JSON.stringify(overrides.attachments.map(a => a.sha256 || a.uploadId)) !== JSON.stringify(rec.attachments.map(a => a.sha256 || a.uploadId)))
    if(changed){
     return { ok: false, reason: 'content_modified_requires_new_request', submission: cloneSub(rec) }
    }
   }
   rec.status = 'sending'
   rec.inFlight = true
   rec.error = ''
   rec.errorDetail = ''
   rec.attempts += 1
   rec.updatedAt = now()
   emit('retrying', rec)
   return { ok: true, submission: cloneSub(rec), payload: buildPayload(rec) }
  }

  function createModifiedCopy(submissionId, overrides = {}){
   const old = byId.get(submissionId)
   if(!old) return { ok: false, reason: 'missing' }
   return enqueue({
    host: old.host,
    pairId: old.pairId,
    op: old.op,
    kind: old.kind,
    threadId: overrides.threadId !== undefined ? overrides.threadId : old.threadId,
    formId: old.formId,
    projectId: overrides.projectId !== undefined ? overrides.projectId : old.projectId,
    followUpDraftId: overrides.followUpDraftId !== undefined ? overrides.followUpDraftId : '',
    viewId: overrides.viewId !== undefined ? overrides.viewId : old.viewId,
    revision: overrides.revision !== undefined ? overrides.revision : old.revision,
    model: overrides.model !== undefined ? overrides.model : old.model,
    modelName: overrides.modelName !== undefined ? overrides.modelName : old.modelName,
    effort: overrides.effort !== undefined ? overrides.effort : old.effort,
    text: overrides.text !== undefined ? overrides.text : old.text,
    attachmentIds: overrides.attachmentIds !== undefined ? overrides.attachmentIds : old.attachmentIds,
    attachments: overrides.attachments !== undefined ? overrides.attachments : old.attachments
   })
  }

  // R1 + R2 (0.7.7): Single unified receipt & binding reconciliation function!
  // Called by HTTP response, SSE bound/gap, task snapshot, background reconcile, chat card & Tasks tab!
  function reconcileReceipt({
   host, pairId = '', clientRequestId = '', taskId = '',
   status = 'accepted', boundThreadId = '', boundRow = null,
   error = '', errorDetail = ''
  }){
   const h = normStr(host)
   let id = clientRequestId ? byReqKey.get(`${h}|${normStr(clientRequestId)}`) : ''
   if(!id && taskId) id = byTaskKey.get(`${h}|${normStr(taskId)}`)
   const rec = id ? byId.get(id) : null
   if(!rec) return { found: false, outcome: 'not_found', submission: null, needsMigration: false }
   if(pairId && rec.pairId && rec.pairId !== normStr(pairId)){
    return { found: false, outcome: 'pair_mismatch', submission: null, needsMigration: false }
   }

   // Late failure/checking cannot downgrade an already accepted submission!
   if(rec.status === 'accepted' && status !== 'accepted'){
    return { found: true, outcome: 'ignored_late_downgrade', submission: cloneSub(rec), needsMigration: false }
   }

   const incomingTid = normStr(boundThreadId || boundRow?.id || '')
   // Detect conflicting thread binding for the same submission (never silently overwrite!)
   if(rec.boundThreadId && incomingTid && rec.boundThreadId !== incomingTid){
    rec.error = 'binding_conflict'
    rec.errorDetail = '同一请求收到不同的会话编号，已暂停自动迁移并保留两份现场'
    rec.updatedAt = now()
    emit('binding_conflict', rec)
    return { found: true, outcome: 'target_conflict', conflict: true, boundNow: false, submission: cloneSub(rec), needsMigration: false }
   }

   const wasBound = !!rec.boundThreadId
   rec.status = status
   rec.inFlight = status === 'sending' || status === 'checking'
   if(taskId){
    rec.taskId = String(taskId)
    byTaskKey.set(`${h}|${rec.taskId}`, rec.submissionId)
   }
   if(boundRow && typeof boundRow === 'object'){
    rec.boundRow = { ...boundRow }
   }
   if(incomingTid){
    rec.boundThreadId = incomingTid
    rec.boundStatus = 'bound'
   }else if(status === 'accepted' && rec.op === 'create' && !rec.boundThreadId){
    rec.boundStatus = 'pending_bind'
   }
   if(status === 'accepted'){
    rec.error = ''
    rec.errorDetail = ''
   }else{
    if(error !== undefined) rec.error = String(error || '')
    if(errorDetail !== undefined) rec.errorDetail = String(errorDetail || '')
   }
   rec.updatedAt = now()
   const newlyBound = rec.op === 'create' && !wasBound && !!rec.boundThreadId
   const needsMigration = rec.op === 'create' && !!rec.boundThreadId && !!rec.followUpDraftId && !rec.followUpMigrated
   emit(newlyBound ? 'bound' : 'updated', rec)
   return {
    found: true,
    outcome: newlyBound ? 'newly_bound' : (rec.boundStatus === 'pending_bind' ? 'pending_bind' : 'updated'),
    conflict: false,
    boundNow: newlyBound,
    submission: cloneSub(rec),
    followUpDraftId: rec.followUpDraftId,
    boundThreadId: rec.boundThreadId,
    needsMigration
   }
  }

  function markFollowUpMigrated(submissionId){
   const rec = byId.get(submissionId)
   if(!rec) return false
   rec.followUpMigrated = true
   rec.updatedAt = now()
   return true
  }

  // Backward-compatible alias delegating to unified reconcileReceipt
  function applyOutcome(args){
   const res = reconcileReceipt(args)
   return res.submission
  }

  function dismiss(submissionId){
   const rec = byId.get(submissionId)
   if(!rec) return false
   rec.dismissed = true
   rec.inFlight = false
   rec.updatedAt = now()
   emit('dismissed', rec)
   return true
  }

  function clearHost(host, keepPairId = ''){
   const h = normStr(host), kp = normStr(keepPairId)
   for(const [id, rec] of [...byId.entries()]){
    if(rec.host === h && (!kp || rec.pairId !== kp)){
     byId.delete(id)
     byReqKey.delete(`${h}|${rec.clientRequestId}`)
     if(rec.taskId) byTaskKey.delete(`${h}|${rec.taskId}`)
    }
   }
   emit('host_cleared', { host: h })
  }

  // R3 (0.7.7): Include sending, checking, verify, rejected, AND accepted+pending_bind!
  function exportVerifySnapshot(){
   return {
    schemaVersion: SCHEMA_VERSION,
    savedAt: now(),
    submissions: [...byId.values()].filter(s =>
     !s.dismissed && (
      s.status === 'sending' ||
      s.status === 'checking' ||
      s.status === 'verify' ||
      s.status === 'rejected' ||
      (s.status === 'accepted' && s.boundStatus === 'pending_bind')
     )
    ).map(cloneSub)
   }
  }

  function importVerifySnapshot(snap, activeHostsByHost = null){
   if(!snap || (snap.schemaVersion !== 1 && snap.schemaVersion !== SCHEMA_VERSION)) return 0
   let count = 0
   for(const raw of (Array.isArray(snap.submissions) ? snap.submissions : [])){
    if(!raw || !raw.host || !raw.clientRequestId) continue
    if(activeHostsByHost){
     const d = activeHostsByHost.get(raw.host)
     if(!d || (raw.pairId && d.pairId && raw.pairId !== d.pairId)) continue
    }
    if(byReqKey.has(`${raw.host}|${raw.clientRequestId}`)) continue
    const wasSending = raw.status === 'sending'
    const rec = {
     ...raw,
     schemaVersion: SCHEMA_VERSION,
     inFlight: false,
     restoredFromSending: wasSending || !!raw.restoredFromSending,
     status: wasSending ? 'verify' : raw.status,
     boundStatus: raw.boundStatus || (raw.op === 'create' ? (raw.boundThreadId ? 'bound' : 'unbound') : 'bound'),
     errorDetail: wasSending ? '应用在发送中退出，已保留原文与原请求编号，请先核对电脑回执（未自动重发）' : (raw.errorDetail || '')
    }
    byId.set(rec.submissionId, rec)
    byReqKey.set(`${rec.host}|${rec.clientRequestId}`, rec.submissionId)
    if(rec.taskId) byTaskKey.set(`${rec.host}|${rec.taskId}`, rec.submissionId)
    count++
   }
   return count
  }

  function subscribe(fn){
   listeners.add(fn)
   return () => listeners.delete(fn)
  }

  return {
   SCHEMA_VERSION,
   enqueue,
   get,
   findByRequest,
   findByTask,
   listForScope,
   listAll,
   listPendingBind,
   hasInFlight,
   buildPayload,
   prepareExactRetry,
   createModifiedCopy,
   reconcileReceipt,
   markFollowUpMigrated,
   applyOutcome,
   dismiss,
   clearHost,
   exportVerifySnapshot,
   importVerifySnapshot,
   subscribe
  }
 }

 return { SCHEMA_VERSION, createMessageQueue }
})
