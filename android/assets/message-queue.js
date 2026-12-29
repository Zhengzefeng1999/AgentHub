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
   quotes: Array.isArray(s.quotes) ? s.quotes.map(q => q ? { ...q } : null).filter(Boolean) : [],
   boundRow: s.boundRow ? { ...s.boundRow } : null
  }
 }

 function createMessageQueue({ now = () => Date.now(), uuidGen = defaultUuid, debugInvariants = false } = {}){
  let seq = 0
  const byId = new Map()      // submissionId -> record
  const byReqKey = new Map()  // `${host}|${clientRequestId}` -> submissionId
  const byTaskKey = new Map() // `${host}|${taskId}` -> submissionId
  const listeners = new Set()

  function checkInvariants(){
   const violations = []
   const validStatuses = new Set(['sending', 'checking', 'accepted', 'rejected', 'verify'])
   const validModes = new Set(['foreground', 'background'])
   for(const [id, rec] of byId.entries()){
    if(!rec || rec.submissionId !== id) violations.push(`byId key mismatch: ${id}`)
    if(!rec.host || !rec.clientRequestId) violations.push(`submission ${id} missing host or clientRequestId`)
    if(!validStatuses.has(rec.status)) violations.push(`submission ${id} has invalid status ${rec.status}`)
    if(!validModes.has(rec.deliveryMode || 'foreground')) violations.push(`submission ${id} has invalid deliveryMode ${rec.deliveryMode}`)
    const rk = `${rec.host}|${rec.clientRequestId}`
    if(byReqKey.get(rk) !== id) violations.push(`submission ${id} missing/mismatched in byReqKey[${rk}]`)
    if(rec.dismissed && rec.inFlight) violations.push(`dismissed submission ${id} still marked inFlight=true`)
    if(rec.inFlight && rec.status !== 'sending' && rec.status !== 'checking'){
     violations.push(`submission ${id} marked inFlight=true while status=${rec.status}`)
    }
    if(!rec.inFlight && (rec.status === 'sending' || rec.status === 'checking') && !rec.dismissed){
     violations.push(`active ${rec.status} submission ${id} has inFlight=false`)
    }
    if(rec.op === 'send' && rec.boundStatus !== 'bound'){
     violations.push(`send submission ${id} has non-bound boundStatus=${rec.boundStatus}`)
    }
    if(rec.op === 'create' && rec.boundStatus === 'bound' && !normStr(rec.boundThreadId)){
     violations.push(`create submission ${id} marked bound without boundThreadId`)
    }
   }
   for(const [rk, id] of byReqKey.entries()){
    const rec = byId.get(id)
    if(!rec) violations.push(`byReqKey[${rk}] points to missing submission ${id}`)
    else if(`${rec.host}|${rec.clientRequestId}` !== rk) violations.push(`byReqKey[${rk}] key mismatch for ${id}`)
   }
   for(const [tk, id] of byTaskKey.entries()){
    const rec = byId.get(id)
    if(!rec) violations.push(`byTaskKey[${tk}] points to missing submission ${id}`)
    else if(`${rec.host}|${rec.taskId}` !== tk) violations.push(`byTaskKey[${tk}] key mismatch for ${id}`)
   }
   return { ok: violations.length === 0, violations }
  }

  function assertInvariants(context = ''){
   const res = checkInvariants()
   if(!res.ok){
    const prefix = context ? `[MessageQueue invariant failed @ ${context}] ` : '[MessageQueue invariant failed] '
    const err = new Error(prefix + res.violations.join('; '))
    err.violations = res.violations
    throw err
   }
   return res
  }

  function emit(reason, sub){
   if(debugInvariants) assertInvariants(reason)
   const snap = sub && sub.submissionId ? cloneSub(sub) : cloneSub(sub)
   for(const fn of listeners){
    try{ fn({ reason, submission: snap }) }catch{}
   }
  }

  // S1 + D1: Strictly refuse matching two empty formIds AND enforce projectId match on create forms!
  function scopeMatches(sub, { host, pairId = '', kind = '', threadId = '', formId = '', projectId = '', includeRestoredForProject = false }){
   if(!sub || sub.dismissed) return false
   if(host && sub.host !== normStr(host)) return false
   if(pairId && sub.pairId && sub.pairId !== normStr(pairId)) return false
   if(kind && sub.kind !== normStr(kind)) return false
   const tid = normStr(threadId)
   if(tid){
    return sub.threadId === tid || sub.boundThreadId === tid
   }
   const fid = normStr(formId)
   const pid = normStr(projectId)
   if(fid && sub.op === 'create' && !sub.boundThreadId){
    if(!!sub.formId && sub.formId === fid){
     if(pid && sub.projectId && sub.projectId !== pid) return false
     return true
    }
    if(includeRestoredForProject && pid && sub.projectId === pid && (sub.restoredFromSending || sub.status === 'verify' || sub.status === 'rejected')){
     return true
    }
    return false
   }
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
   host, pairId = '', op = 'send', kind, threadId = '', formId = '', projectId = '', rootId = '',
   followUpDraftId = '', viewId = 0,
   revision = '', model = '', modelName = '', effort = '', text = '',
   rawUserText = null, quotes = [],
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
    rootId: normStr(rootId),
    followUpDraftId: normStr(followUpDraftId),
    followUpMigrated: false,
    viewId: Number(viewId) || 0,
    deliveryMode: 'foreground',
    revision: String(revision || ''),
    model: String(model || ''),
    modelName: String(modelName || ''),
    effort: String(effort || ''),
    text: String(text || ''),
    rawUserText: rawUserText === null ? String(text || '') : String(rawUserText || ''),
    quotes: Array.isArray(quotes) ? quotes.filter(Boolean).map(q => ({ ...q })) : [],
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
    taskStatus: '',
    taskUpdatedAt: 0,
    taskStatusAuthoritative: false,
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

  // D3: List in-flight / awaiting-bind create submissions for a specific (host, pairId, kind, projectId)
  function listPendingCreates({ host, pairId = '', kind = '', projectId = '' } = {}){
   const h = normStr(host), p = normStr(pairId), k = normStr(kind), pid = normStr(projectId)
   const out = []
   for(const sub of byId.values()){
    if(sub.dismissed || sub.op !== 'create' || sub.boundThreadId) continue
    if(h && sub.host !== h) continue
    if(p && sub.pairId && sub.pairId !== p) continue
    if(k && sub.kind !== k) continue
    if(pid && sub.projectId !== pid) continue
    if(sub.status === 'sending' || sub.status === 'checking' || (sub.status === 'accepted' && sub.boundStatus === 'pending_bind')){
     out.push(cloneSub(sub))
    }
   }
   out.sort((a, b) => b.createdAt - a.createdAt)
   return out
  }

  // D4: List all recoverable (verify / rejected) unbound create submissions for (host, pairId, kind)
  function listRecoverableCreates({ host, pairId = '', kind = '', projectId = '' } = {}){
   const h = normStr(host), p = normStr(pairId), k = normStr(kind), pid = normStr(projectId)
   const out = []
   for(const sub of byId.values()){
    if(sub.dismissed || sub.op !== 'create' || sub.boundThreadId) continue
    if(h && sub.host !== h) continue
    if(p && sub.pairId && sub.pairId !== p) continue
    if(k && sub.kind !== k) continue
    if(pid && sub.projectId !== pid) continue
    if(sub.status === 'verify' || sub.status === 'rejected' || sub.restoredFromSending){
     out.push(cloneSub(sub))
    }
   }
   out.sort((a, b) => b.updatedAt - a.updatedAt)
   return out
  }

  // D4: Transition original submission directly to recoverable rejected state on encrypted save failure (preserving ALL fields!)
  function markSaveFailed(submissionId, errorDetail = '本机加密保存失败，未发送到电脑，原内容已保留可重试'){
   const rec = byId.get(submissionId)
   if(!rec || rec.dismissed) return null
   if(rec.status === 'accepted') return cloneSub(rec)
   rec.status = 'rejected'
   rec.inFlight = false
   rec.error = 'save_failed'
   rec.errorDetail = String(errorDetail || '')
   rec.updatedAt = now()
   emit('updated', rec)
   return cloneSub(rec)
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
   const resume=old.op==='create'&&!!old.boundThreadId
   if(old.status==='accepted'&&old.taskStatus==='verify')return {ok:false,reason:'verify'}
   if(resume&&(!overrides.resumeBound||!overrides.revision))return {ok:false,reason:'bound_thread_required'}
   return enqueue({
    host: old.host,
    pairId: old.pairId,
    op: resume ? 'send' : old.op,
    kind: old.kind,
    threadId: resume ? old.boundThreadId : (overrides.threadId !== undefined ? overrides.threadId : old.threadId),
    formId: resume ? '' : old.formId,
    projectId: overrides.projectId !== undefined ? overrides.projectId : old.projectId,
    rootId: overrides.rootId !== undefined ? overrides.rootId : (old.rootId || ''),
    followUpDraftId: overrides.followUpDraftId !== undefined ? overrides.followUpDraftId : '',
    viewId: overrides.viewId !== undefined ? overrides.viewId : old.viewId,
    revision: overrides.revision !== undefined ? overrides.revision : old.revision,
    model: overrides.model !== undefined ? overrides.model : old.model,
    modelName: overrides.modelName !== undefined ? overrides.modelName : old.modelName,
    effort: overrides.effort !== undefined ? overrides.effort : old.effort,
    text: overrides.text !== undefined ? overrides.text : old.text,
    rawUserText: overrides.rawUserText !== undefined ? overrides.rawUserText : old.rawUserText,
    quotes: overrides.quotes !== undefined ? overrides.quotes : old.quotes,
    attachmentIds: overrides.attachmentIds !== undefined ? overrides.attachmentIds : old.attachmentIds,
    attachments: overrides.attachments !== undefined ? overrides.attachments : old.attachments
   })
  }

  const TERMINAL_TASK_STATUSES = new Set(['succeeded', 'done', 'failed', 'error', 'aborted', 'verify', 'acknowledged'])
  const ACCEPTED_ERROR_TASK_STATUSES = new Set(['failed', 'error', 'aborted', 'verify'])

  // N1 + N2 + R1 + R2 (0.7.8): Single unified receipt & binding reconciliation function!
  // Returns explicit changeType: 'newly_bound' | 'status_changed' | 'unchanged' | 'stale' | 'conflict'
  // so repeated identical snapshots NEVER trigger redundant refreshes or interrupt newer turns!
  function reconcileReceipt({
   host, pairId = '', clientRequestId = '', taskId = '',
   status = 'accepted', taskStatus = '', taskUpdatedAt = 0,
   statusSource = '',
   boundThreadId = '', boundRow = null,
   error = '', errorDetail = ''
  }){
   const h = normStr(host)
   let id = clientRequestId ? byReqKey.get(`${h}|${normStr(clientRequestId)}`) : ''
   if(!id && taskId) id = byTaskKey.get(`${h}|${normStr(taskId)}`)
   const rec = id ? byId.get(id) : null
   if(!rec) return { found: false, outcome: 'not_found', changeType: 'stale', conflict: false, boundNow: false, submission: null, needsMigration: false }
   if(pairId && rec.pairId && rec.pairId !== normStr(pairId)){
    return { found: false, outcome: 'pair_mismatch', changeType: 'stale', conflict: false, boundNow: false, submission: null, needsMigration: false }
   }

   // Late failure/checking cannot downgrade an already accepted submission!
   if(rec.status === 'accepted' && status !== 'accepted'){
    return { found: true, outcome: 'ignored_late_downgrade', changeType: 'stale', conflict: false, boundNow: false, submission: cloneSub(rec), needsMigration: false }
   }

   const incomingTid = normStr(boundThreadId || boundRow?.id || '')
   // Detect conflicting thread binding for the same submission (never silently overwrite!)
   if(rec.boundThreadId && incomingTid && rec.boundThreadId !== incomingTid){
    rec.error = 'binding_conflict'
    rec.errorDetail = '同一请求收到不同的会话编号，已暂停自动迁移并保留两份现场'
    rec.updatedAt = now()
    emit('binding_conflict', rec)
    return { found: true, outcome: 'target_conflict', changeType: 'conflict', conflict: true, boundNow: false, submission: cloneSub(rec), needsMigration: false }
   }

   const normTaskSt = normStr(taskStatus)
   const normTaskUpd = Number(taskUpdatedAt) || 0
   const incomingAuthoritative = statusSource === 'server' || (statusSource !== 'stream' && normTaskUpd > 0)
   const alreadyTerminal = !!(rec.taskStatus && TERMINAL_TASK_STATUSES.has(rec.taskStatus))
   // N1 + N2 (0.7.9) + T4 (0.7.11): Reject older/stale running responses after terminal state!
   // Separate local stream close (non-authoritative, taskUpdatedAt=0) from authoritative server ledger receipts:
   // - Never let phone clock block an authoritative server receipt (e.g. verify) from correcting a local stream-end state!
   // - Reject genuine older server snapshots (normTaskUpd < rec.taskUpdatedAt) and non-terminal regressions after terminal.
   const isRegressingStatus = alreadyTerminal && (!normTaskSt || !TERMINAL_TASK_STATUSES.has(normTaskSt))
   const isOlderTimestamp = rec.taskUpdatedAt > 0 && normTaskUpd > 0 && normTaskUpd < rec.taskUpdatedAt
   const isLocalAfterAuthoritative = alreadyTerminal && rec.taskStatusAuthoritative === true && !incomingAuthoritative && normTaskSt && normTaskSt !== rec.taskStatus
   if(isRegressingStatus || isOlderTimestamp || isLocalAfterAuthoritative){
    let boundNow = false
    if(incomingTid && !rec.boundThreadId){
     rec.boundThreadId = incomingTid
     rec.boundStatus = 'bound'
     if(boundRow && typeof boundRow === 'object') rec.boundRow = { ...boundRow }
     rec.updatedAt = now()
     boundNow = true
     emit('bound', rec)
    }
    const needsMigration = rec.op === 'create' && !!rec.boundThreadId && !!rec.followUpDraftId && !rec.followUpMigrated
    return {
     found: true,
     outcome: boundNow ? 'stale_bound_only' : (isRegressingStatus ? 'stale_task_status' : 'stale_task_timestamp'),
     changeType: 'stale',
     conflict: false,
     boundNow,
     isTerminal: alreadyTerminal,
     effectiveTaskStatus: rec.taskStatus || '',
     submission: cloneSub(rec),
     followUpDraftId: rec.followUpDraftId,
     boundThreadId: rec.boundThreadId,
     needsMigration
    }
   }

   const prevStatus = rec.status
   const prevTaskId = rec.taskId
   const prevTaskStatus = rec.taskStatus || ''
   const prevTaskAuthoritative = !!rec.taskStatusAuthoritative
   const prevBoundStatus = rec.boundStatus
   const prevError = rec.error || ''
   const prevErrorDetail = rec.errorDetail || ''
   const wasBound = !!rec.boundThreadId

   const nextBoundStatus = incomingTid
    ? 'bound'
    : (status === 'accepted' && rec.op === 'create' && !rec.boundThreadId ? 'pending_bind' : rec.boundStatus)
   const normTid = normStr(taskId)
   const nextTaskId = normTid ? normTid : rec.taskId
   const nextTaskStatus = normTaskSt || rec.taskStatus || ''
   const nextAuthoritative = normTaskSt ? incomingAuthoritative : prevTaskAuthoritative
   const keepAcceptedError = status === 'accepted' && ACCEPTED_ERROR_TASK_STATUSES.has(nextTaskStatus)
   const nextError = status === 'accepted'
    ? (keepAcceptedError ? (normStr(error) || rec.error || '') : '')
    : (error !== undefined ? String(error || '') : rec.error)
   const nextErrorDetail = status === 'accepted'
    ? (keepAcceptedError ? (String(errorDetail || '').trim() || rec.errorDetail || '') : '')
    : (errorDetail !== undefined ? String(errorDetail || '') : rec.errorDetail)

   const newlyBound = rec.op === 'create' && !wasBound && !!incomingTid
   const promotedAuthoritative = !prevTaskAuthoritative && nextAuthoritative && !!normTaskSt && TERMINAL_TASK_STATUSES.has(normTaskSt)
   const changed = newlyBound
    || prevStatus !== status
    || prevTaskId !== nextTaskId
    || prevTaskStatus !== nextTaskStatus
    || promotedAuthoritative
    || prevBoundStatus !== nextBoundStatus
    || prevError !== nextError
    || prevErrorDetail !== nextErrorDetail
    || (!!boundRow && !rec.boundRow)

   const needsMigration = rec.op === 'create' && !!(incomingTid || rec.boundThreadId) && !!rec.followUpDraftId && !rec.followUpMigrated

   if(!changed){
    if(normTaskUpd > (rec.taskUpdatedAt || 0)) rec.taskUpdatedAt = normTaskUpd
    return {
     found: true,
     outcome: 'unchanged',
     changeType: 'unchanged',
     conflict: false,
     boundNow: false,
     isTerminal: !!(rec.taskStatus && TERMINAL_TASK_STATUSES.has(rec.taskStatus)),
     effectiveTaskStatus: rec.taskStatus || '',
     submission: cloneSub(rec),
     followUpDraftId: rec.followUpDraftId,
     boundThreadId: rec.boundThreadId,
     needsMigration
    }
   }

   rec.status = status
   rec.inFlight = !rec.dismissed && (status === 'sending' || status === 'checking')
   if(normTid){
    if(rec.taskId && rec.taskId !== normTid && byTaskKey.get(`${h}|${rec.taskId}`) === rec.submissionId){
     byTaskKey.delete(`${h}|${rec.taskId}`)
    }
    rec.taskId = normTid
    byTaskKey.set(`${h}|${rec.taskId}`, rec.submissionId)
   }
   if(normTaskSt) rec.taskStatus = normTaskSt
   rec.taskStatusAuthoritative = nextAuthoritative
   if(normTaskUpd > (rec.taskUpdatedAt || 0)) rec.taskUpdatedAt = normTaskUpd
   if(boundRow && typeof boundRow === 'object'){
    rec.boundRow = { ...boundRow }
   }
   if(incomingTid){
    rec.boundThreadId = incomingTid
    rec.boundStatus = 'bound'
   }else if(status === 'accepted' && rec.op === 'create' && !rec.boundThreadId){
    rec.boundStatus = 'pending_bind'
   }
   rec.error = nextError
   rec.errorDetail = nextErrorDetail
   rec.updatedAt = now()
   const changeType = newlyBound ? 'newly_bound' : 'status_changed'
   emit(newlyBound ? 'bound' : 'updated', rec)
   return {
    found: true,
    outcome: newlyBound ? 'newly_bound' : (rec.boundStatus === 'pending_bind' ? 'pending_bind' : 'updated'),
    changeType,
    conflict: false,
    boundNow: newlyBound,
    isTerminal: !!(rec.taskStatus && TERMINAL_TASK_STATUSES.has(rec.taskStatus)),
    effectiveTaskStatus: rec.taskStatus || '',
    submission: cloneSub(rec),
    followUpDraftId: rec.followUpDraftId,
    boundThreadId: rec.boundThreadId,
    needsMigration
   }
  }

  // 710-D3b: Explicit foreground vs background delivery mode on retry so '仅后台重试' NEVER steals the active view!
  function setDeliveryMode(submissionId, mode = 'foreground'){
   const rec = byId.get(submissionId)
   if(!rec || rec.dismissed) return null
   rec.deliveryMode = mode === 'background' ? 'background' : 'foreground'
   rec.updatedAt = now()
   if(debugInvariants) assertInvariants('setDeliveryMode')
   return cloneSub(rec)
  }

  // D3 (0.7.9): Explicitly rebind an in-flight/pending/retried submission to the user's chosen active view
  // without weakening strict viewId isolation for unrelated views!
  function rebindView(submissionId, newViewId, mode = 'foreground', newFormId = undefined){
   const rec = byId.get(submissionId)
   if(!rec || rec.dismissed) return null
   rec.viewId = Number(newViewId) || 0
   rec.deliveryMode = mode === 'background' ? 'background' : 'foreground'
   if(typeof newFormId === 'string' && normStr(newFormId)) rec.formId = normStr(newFormId)
   rec.updatedAt = now()
   if(debugInvariants) assertInvariants('rebindView')
   return cloneSub(rec)
  }

  function setFollowUpDraftId(submissionId, followUpDraftId){
   const rec = byId.get(submissionId)
   if(!rec) return null
   rec.followUpDraftId = normStr(followUpDraftId)
   rec.updatedAt = now()
   if(debugInvariants) assertInvariants('setFollowUpDraftId')
   return cloneSub(rec)
  }

  function markFollowUpMigrated(submissionId){
   const rec = byId.get(submissionId)
   if(!rec) return false
   rec.followUpMigrated = true
   rec.updatedAt = now()
   if(debugInvariants) assertInvariants('markFollowUpMigrated')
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
    const wasInFlight = raw.status === 'sending' || raw.status === 'checking'
    const rec = {
     ...raw,
     schemaVersion: SCHEMA_VERSION,
     host: normStr(raw.host),
     clientRequestId: normStr(raw.clientRequestId),
     taskId: normStr(raw.taskId || ''),
     deliveryMode: raw.deliveryMode === 'background' ? 'background' : 'foreground',
     inFlight: false,
     restoredFromSending: wasInFlight || !!raw.restoredFromSending,
     status: wasInFlight ? 'verify' : raw.status,
     boundStatus: raw.boundStatus || (raw.op === 'create' ? (raw.boundThreadId ? 'bound' : 'unbound') : 'bound'),
     errorDetail: wasInFlight ? '应用在发送或核对中退出，已保留原文与原请求编号，请先核对电脑回执（未自动重发）' : (raw.errorDetail || '')
    }
    byId.set(rec.submissionId, rec)
    byReqKey.set(`${rec.host}|${rec.clientRequestId}`, rec.submissionId)
    if(rec.taskId) byTaskKey.set(`${rec.host}|${rec.taskId}`, rec.submissionId)
    count++
   }
   if(debugInvariants) assertInvariants('importVerifySnapshot')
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
   listPendingCreates,
   listRecoverableCreates,
   hasInFlight,
   buildPayload,
   prepareExactRetry,
   createModifiedCopy,
   markSaveFailed,
   reconcileReceipt,
   rebindView,
   setDeliveryMode,
   setFollowUpDraftId,
   markFollowUpMigrated,
   applyOutcome,
   dismiss,
   clearHost,
   exportVerifySnapshot,
   importVerifySnapshot,
   checkInvariants,
   assertInvariants,
   subscribe
  }
 }

 return { SCHEMA_VERSION, createMessageQueue }
})
