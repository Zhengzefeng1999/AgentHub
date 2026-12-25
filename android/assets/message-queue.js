// AgentHub 0.7.5 MessageQueue — Immutable submission ledger separating submitted message A
// from active draft B. Guarantees A's errors/timeouts/delayed receipts NEVER overwrite B,
// preserves exact clientRequestId + frozen payload on retry, blocks mutated retries under old IDs,
// and cleanly rebinds new-session submissions when threadId resolves.
(function(root, factory){
 const api = factory()
 if(typeof module === 'object' && module.exports) module.exports = api
 if(root) root.AgentHubQueue = api
})(typeof globalThis !== 'undefined' ? globalThis : this, function(){

 const SCHEMA_VERSION = 1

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
  const listeners = new Set()

  function emit(reason, sub){
   const snap = cloneSub(sub)
   for(const fn of listeners){
    try{ fn({ reason, submission: snap }) }catch{}
   }
  }

  function scopeMatches(sub, { host, pairId = '', kind = '', op = '', threadId = '', formId = '', projectId = '' }){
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
    return sub.formId === fid
   }
   const pid = normStr(projectId)
   if(pid && sub.op === 'create' && !sub.boundThreadId){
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

  // Create a frozen submission A with a single immutable UUID v4 clientRequestId.
  // Prevents double-click duplicate submissions for the same scope while an identical send is inFlight!
  function enqueue({
   host, pairId = '', op = 'send', kind, threadId = '', formId = '', projectId = '',
   revision = '', model = '', modelName = '', effort = '', text = '',
   attachmentIds = [], attachments = [], clientRequestId = ''
  }){
   const h = normStr(host), k = normStr(kind)
   const scope = { host: h, pairId, kind: k, threadId, formId, projectId }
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
    formId: normStr(formId),
    projectId: normStr(projectId),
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

  function listForScope(scope){
   const out = []
   for(const sub of byId.values()){
    if(scopeMatches(sub, scope)) out.push(cloneSub(sub))
   }
   out.sort((a, b) => a.createdAt - b.createdAt)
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

  // Exact retry: reuses the EXACT frozen snapshot and original clientRequestId.
  // Never reuses clientRequestId if caller tries to mutate content/target/model/effort/attachments!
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

  // Explicit new submission when user edits content/model/revision after rejection or verify:
  // Generates a BRAND-NEW clientRequestId while keeping the old submission record intact for verification!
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
    revision: overrides.revision !== undefined ? overrides.revision : old.revision,
    model: overrides.model !== undefined ? overrides.model : old.model,
    modelName: overrides.modelName !== undefined ? overrides.modelName : old.modelName,
    effort: overrides.effort !== undefined ? overrides.effort : old.effort,
    text: overrides.text !== undefined ? overrides.text : old.text,
    attachmentIds: overrides.attachmentIds !== undefined ? overrides.attachmentIds : old.attachmentIds,
    attachments: overrides.attachments !== undefined ? overrides.attachments : old.attachments
   })
  }

  // Unified outcome handler matched strictly by (host, pairId, clientRequestId).
  // Never touches any active composer draft B!
  function applyOutcome({ host, pairId = '', clientRequestId, status, taskId = '', boundThreadId = '', boundRow = null, error = '', errorDetail = '' }){
   const id = byReqKey.get(`${normStr(host)}|${normStr(clientRequestId)}`)
   const rec = id ? byId.get(id) : null
   if(!rec) return null
   if(pairId && rec.pairId && rec.pairId !== normStr(pairId)) return null

   // Once accepted with a taskId, late rejected/checking responses cannot downgrade it!
   if(rec.status === 'accepted' && status !== 'accepted') return cloneSub(rec)

   rec.status = status
   rec.inFlight = status === 'sending' || status === 'checking'
   if(taskId) rec.taskId = String(taskId)
   if(boundThreadId) rec.boundThreadId = normStr(boundThreadId)
   if(boundRow && typeof boundRow === 'object'){
    rec.boundRow = { ...boundRow }
    if(boundRow.id) rec.boundThreadId = normStr(boundRow.id)
   }
   if(status === 'accepted'){
    rec.error = ''
    rec.errorDetail = ''
   }else{
    if(error !== undefined) rec.error = String(error || '')
    if(errorDetail !== undefined) rec.errorDetail = String(errorDetail || '')
   }
   rec.updatedAt = now()
   emit('updated', rec)
   return cloneSub(rec)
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
    }
   }
   emit('host_cleared', { host: h })
  }

  function exportVerifySnapshot(){
   return {
    schemaVersion: SCHEMA_VERSION,
    savedAt: now(),
    submissions: [...byId.values()].filter(s => !s.dismissed && (s.status === 'verify' || s.status === 'checking' || s.status === 'rejected')).map(cloneSub)
   }
  }

  function importVerifySnapshot(snap, activeHostsByHost = null){
   if(!snap || snap.schemaVersion !== SCHEMA_VERSION) return 0
   let count = 0
   for(const raw of (Array.isArray(snap.submissions) ? snap.submissions : [])){
    if(!raw || !raw.host || !raw.clientRequestId) continue
    if(activeHostsByHost){
     const d = activeHostsByHost.get(raw.host)
     if(!d || (raw.pairId && d.pairId && raw.pairId !== d.pairId)) continue
    }
    if(byReqKey.has(`${raw.host}|${raw.clientRequestId}`)) continue
    const rec = {
     ...raw,
     schemaVersion: SCHEMA_VERSION,
     inFlight: false,
     status: raw.status === 'sending' ? 'verify' : raw.status
    }
    byId.set(rec.submissionId, rec)
    byReqKey.set(`${rec.host}|${rec.clientRequestId}`, rec.submissionId)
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
   listForScope,
   hasInFlight,
   buildPayload,
   prepareExactRetry,
   createModifiedCopy,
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
