// AgentHub 0.7.5 UploadManager — Page-independent upload state & ownership registry.
// Tracks each attachment by (attId, attempt, host, pairId) so leaving a chat/new-session
// page while uploading still delivers progress/ready/error to the owning draft or submission,
// prevents duplicate concurrent uploads, blocks late callbacks from resurrecting removed files,
// detects 30s stalls and 30-min PC upload TTL expiry, and reconciles with native upload state.
(function(root, factory){
 const api = factory()
 if(typeof module === 'object' && module.exports) module.exports = api
 if(root) root.AgentHubUploads = api
})(typeof globalThis !== 'undefined' ? globalThis : this, function(){

 const SCHEMA_VERSION = 1
 const DEFAULT_STALL_MS = 30000

 function normStr(v){ return String(v == null ? '' : v).trim() }

 function cloneRec(r){
  return r ? { ...r } : null
 }

 function createUploadManager({ now = () => Date.now(), idGen = null, debugInvariants = false } = {}){
  let seq = 0
  const nextId = (prefix) => idGen ? idGen(prefix) : `${prefix}_${now().toString(36)}_${(++seq).toString(36)}`
  const records = new Map()   // attId -> record
  const byLocalId = new Map() // `${host}|${localId}` -> attId
  const listeners = new Set()

  const VALID_UPLOAD_STATUSES = new Set(['pending', 'uploading', 'verifying', 'ready', 'error', 'expired', 'removed', 'needs_reconcile', 'waiting_network'])

  function checkInvariants(){
   const violations = []
   for(const [id, rec] of records.entries()){
    if(!rec || rec.attId !== id) violations.push(`records key mismatch: ${id}`)
    if(!VALID_UPLOAD_STATUSES.has(rec.status)) violations.push(`upload ${id} has invalid status ${rec.status}`)
    if(!Number.isInteger(rec.attempt) || rec.attempt < 0) violations.push(`upload ${id} has invalid attempt ${rec.attempt}`)
    if(typeof rec.pct !== 'number' || rec.pct < 0 || rec.pct > 100) violations.push(`upload ${id} has out-of-range pct ${rec.pct}`)
    if(rec.status === 'ready'){
     if(!normStr(rec.uploadId)) violations.push(`ready upload ${id} missing uploadId`)
     if(rec.pct !== 100) violations.push(`ready upload ${id} has pct=${rec.pct} !== 100`)
     if(rec.error) violations.push(`ready upload ${id} still carries error=${rec.error}`)
     if(rec.reselectRequired) violations.push(`ready upload ${id} has reselectRequired=true`)
    }
    if(rec.status === 'removed' && rec.uploadId){
     violations.push(`removed upload ${id} did not clear uploadId`)
    }
   }
   for(const [lk, aid] of byLocalId.entries()){
    const rec = records.get(aid)
    if(!rec) violations.push(`byLocalId[${lk}] points to missing attId ${aid}`)
    else if(rec.status === 'removed') violations.push(`byLocalId[${lk}] still points to removed attId ${aid}`)
    else if(`${rec.host}|${rec.localId}` !== lk) violations.push(`byLocalId[${lk}] mismatch for ${aid}`)
   }
   return { ok: violations.length === 0, violations }
  }

  function assertInvariants(context = ''){
   const res = checkInvariants()
   if(!res.ok){
    const prefix = context ? `[UploadManager invariant failed @ ${context}] ` : '[UploadManager invariant failed] '
    const err = new Error(prefix + res.violations.join('; '))
    err.violations = res.violations
    throw err
   }
   return res
  }

  function emit(reason, rec){
   if(debugInvariants) assertInvariants(reason)
   const snap = cloneRec(rec)
   for(const fn of listeners){
    try{ fn({ reason, record: snap }) }catch{}
   }
  }

  function createAttachment({ host, pairId = '', ownerType = 'draft', ownerId = '', localId = '', name = 'file', mimeType = '', size = 0, isImage = false, preview = '' }){
   const ts = now()
   const rec = {
    schemaVersion: SCHEMA_VERSION,
    attId: nextId('att'),
    localId: normStr(localId),
    host: normStr(host),
    pairId: normStr(pairId),
    ownerType: ownerType === 'submission' ? 'submission' : 'draft',
    ownerId: normStr(ownerId),
    name: String(name || 'file'),
    mimeType: String(mimeType || ''),
    size: Number(size) || 0,
    isImage: !!isImage,
    preview: String(preview || ''),
    uploadId: '',
    attempt: 0,
    progressVersion: 0,
    nativeRev: 0,
    sha256: '',
    offset: 0,
    pct: 0,
    expiresAt: 0,
    status: 'pending', // pending | uploading | verifying | ready | error | expired | removed
    error: '',
    reselectRequired: false,
    lastProgressAt: ts,
    updatedAt: ts
   }
   records.set(rec.attId, rec)
   if(rec.host && rec.localId) byLocalId.set(`${rec.host}|${rec.localId}`, rec.attId)
   emit('created', rec)
   return cloneRec(rec)
  }

  function get(attId){
   return cloneRec(records.get(attId) || null)
  }

  function findByLocalId(host, localId){
   const aid = byLocalId.get(`${normStr(host)}|${normStr(localId)}`)
   return aid ? cloneRec(records.get(aid) || null) : null
  }

  function listForIds(attIds){
   if(!Array.isArray(attIds)) return []
   const out = []
   for(const id of attIds){
    const r = records.get(id)
    if(r && r.status !== 'removed') out.push(cloneRec(r))
   }
   return out
  }

  function listActiveForHost(host){
   const h = normStr(host)
   const out = []
   for(const r of records.values()){
    if(r.host === h && r.status !== 'removed') out.push(cloneRec(r))
   }
   return out
  }

  // Begin an upload or resume attempt. Strictly blocks concurrent uploads on the same attId!
  function beginAttempt(attId){
   const rec = records.get(attId)
   if(!rec || rec.status === 'removed') return { started: false, reason: 'removed', record: cloneRec(rec) }
   if(rec.status === 'uploading' || rec.status === 'verifying'){
    return { started: false, reason: 'already_running', record: cloneRec(rec) }
   }
   if(rec.reselectRequired){
    return { started: false, reason: 'reselect_required', record: cloneRec(rec) }
   }
   rec.attempt += 1
   rec.progressVersion = (rec.progressVersion || 0) + 1
   rec.status = 'uploading'
   rec.error = ''
   if(!rec.uploadId) rec.pct = 0
   rec.lastProgressAt = now()
   rec.updatedAt = rec.lastProgressAt
   emit('started', rec)
   return { started: true, attempt: rec.attempt, record: cloneRec(rec) }
  }

  // Match progress strictly by (attId | localId) + attempt + host/pairId. Never resurrects removed items or regresses same-attempt progress!
  function applyProgress({ attId = '', localId = '', host = '', pairId = '', attempt = 0, rev = 0, uploadId = '', pct = 0, offset = null, phase = '' }){
   let rec = attId ? records.get(attId) : null
   if(!rec && host && localId){
    const aid = byLocalId.get(`${normStr(host)}|${normStr(localId)}`)
    if(aid) rec = records.get(aid)
   }
   if(!rec || rec.status === 'removed') return null
   if(host && rec.host !== normStr(host)) return null
   if(pairId && rec.pairId && rec.pairId !== normStr(pairId)) return null
   if(attempt > 0 && attempt !== rec.attempt) return null
   if(rec.status !== 'uploading' && rec.status !== 'verifying') return null
   const incomingRev = Number(rev) || 0
   if(incomingRev > 0 && (rec.nativeRev || 0) > 0 && incomingRev < rec.nativeRev) return null

   const p = Math.max(0, Math.min(100, Number(pct) || 0))
   // S4 (0.7.11): Within the same attempt, NEVER regress verifying->uploading or lower offset/pct!
   if(rec.status === 'verifying' && phase !== 'verifying' && p < 100) return null
   if(typeof offset === 'number' && offset >= 0 && offset < (rec.offset || 0)) return null
   if(p < (rec.pct || 0)) return null

   if(incomingRev > (rec.nativeRev || 0)) rec.nativeRev = incomingRev
   if(uploadId) rec.uploadId = String(uploadId)
   if(typeof offset === 'number' && offset >= 0) rec.offset = offset
   rec.pct = p
   rec.progressVersion = (rec.progressVersion || 0) + 1
   if(phase === 'verifying' || p >= 100){
    // 100% bytes sent -> enter 'verifying' until PC confirms SHA-256! Never sendable until 'ready'.
    rec.status = 'verifying'
   }
   rec.lastProgressAt = now()
   rec.updatedAt = rec.lastProgressAt
   emit('progress', rec)
   return cloneRec(rec)
  }

  // 710-U1: Dedicated cancel handler accepting native notification cancel (which advances attempt to nextAttempt)!
  // Rejects all older in-flight callbacks/reconciles from attempt <= cancelledAttempt!
  function applyCancel({ attId, cancelledAttempt = 0, nextAttempt = 0, rev = 0, host = '', pairId = '' }){
   const rec = records.get(attId)
   if(!rec || rec.status === 'removed') return { applied: false, reason: 'removed' }
   if(host && rec.host !== normStr(host)) return { applied: false, reason: 'host_mismatch' }
   if(pairId && rec.pairId && rec.pairId !== normStr(pairId)) return { applied: false, reason: 'pair_mismatch' }
   if(cancelledAttempt > 0 && cancelledAttempt < rec.attempt) return { applied: false, reason: 'stale_cancel' }
   if(nextAttempt > 0 && cancelledAttempt === 0 && nextAttempt <= rec.attempt) return { applied: false, reason: 'stale_cancel' }
   const ts = now()
   if(Number(rev) > (rec.nativeRev || 0)) rec.nativeRev = Number(rev)
   rec.attempt = Math.max(rec.attempt + 1, Number(nextAttempt) || 0)
   rec.progressVersion = (rec.progressVersion || 0) + 1
   rec.status = 'error'
   rec.error = 'aborted'
   rec.reselectRequired = false
   rec.needsFinish = false
   rec.updatedAt = ts
   emit('cancelled', rec)
   return { applied: true, record: cloneRec(rec) }
  }

  // Apply final result from native uploadAttachment regardless of which page is currently open!
  function applyResult({ attId, attempt, rev = 0, host = '', pairId = '', ok = false, uploadId = '', sha256 = '', offset = null, expiresAt = 0, error = '' }){
   const rec = records.get(attId)
   if(!rec || rec.status === 'removed') return { applied: false, reason: 'removed' }
   if(host && rec.host !== normStr(host)) return { applied: false, reason: 'host_mismatch' }
   if(pairId && rec.pairId && rec.pairId !== normStr(pairId)) return { applied: false, reason: 'pair_mismatch' }
   if(attempt > 0 && attempt !== rec.attempt) return { applied: false, reason: 'stale_attempt' }
   if(rec.status === 'pending') return { applied: false, reason: 'not_started' }
   if(rec.status === 'error' && rec.error === 'aborted') return { applied: false, reason: 'cancelled' }
   if(rec.status === 'ready'){
    return { applied: false, alreadyApplied: !!(ok && uploadId), reason: 'already_ready', record: cloneRec(rec) }
   }
   if(!(ok && uploadId) && (rec.status === 'error' || rec.status === 'expired') && rec.error === String(error || 'failed')){
    return { applied: false, alreadyApplied: true, reason: 'already_error', record: cloneRec(rec) }
   }
   if(Number(rev) > (rec.nativeRev || 0)) rec.nativeRev = Number(rev)

   const ts = now()
   if(ok && uploadId){
    rec.status = 'ready'
    rec.uploadId = String(uploadId)
    rec.sha256 = String(sha256 || rec.sha256 || '')
    rec.pct = 100
    if(typeof offset === 'number' && offset >= 0) rec.offset = offset
    else if(rec.size > 0) rec.offset = rec.size
    rec.expiresAt = Number(expiresAt) > 0 ? Number(expiresAt) : (ts + 30 * 60 * 1000)
    rec.error = ''
    rec.reselectRequired = false
    rec.lastProgressAt = ts
    rec.updatedAt = ts
    rec.progressVersion = (rec.progressVersion || 0) + 1
    emit('ready', rec)
    return { applied: true, record: cloneRec(rec) }
   }

   const err = String(error || 'failed')
   rec.status = err === 'expired' ? 'expired' : 'error'
   rec.error = err
   rec.progressVersion = (rec.progressVersion || 0) + 1
   if(err === 'fileChanged' || err === 'missing' || err === 'permissionDenied'){
    rec.uploadId = ''
    rec.offset = 0
    rec.pct = 0
    rec.reselectRequired = true
   }else{
    if(uploadId) rec.uploadId = String(uploadId)
    if(typeof offset === 'number' && offset >= 0) rec.offset = offset
   }
   rec.updatedAt = ts
   emit('error', rec)
   return { applied: true, record: cloneRec(rec) }
  }

  function listNeedingReconcile(host = ''){
   const h = normStr(host)
   const out = []
   for(const rec of records.values()){
    if(rec.status === 'removed') continue
    if(h && rec.host !== h) continue
    if(rec.status === 'needs_reconcile' || rec.status === 'waiting_network'){
     out.push(cloneRec(rec))
    }
   }
   return out
  }

  // Reconcile against desktop /uploads/status (S4 + 710-U1 + 710-U2: strictly pinned to attempt/uploadId/progressVersion!)
  function applyServerStatus(attId, st, { hasLocalFile = false, expectedAttempt = 0, expectedUploadId = '', expectedProgressVersion = 0 } = {}){
   const rec = records.get(attId)
   if(!rec || rec.status === 'removed') return null
   // 710-U1/U2: NEVER let a stale/cancelled query overwrite a newer upload attempt or progress!
   if(rec.status === 'error' && rec.error === 'aborted') return { ...cloneRec(rec), ignored: true, reason: 'cancelled' }
   if(expectedAttempt > 0 && rec.attempt !== expectedAttempt) return { ...cloneRec(rec), ignored: true, reason: 'stale_attempt' }
   if(expectedUploadId && rec.uploadId && rec.uploadId !== expectedUploadId) return { ...cloneRec(rec), ignored: true, reason: 'stale_upload_id' }
   if(expectedProgressVersion > 0 && (rec.progressVersion || 0) !== expectedProgressVersion) return { ...cloneRec(rec), ignored: true, reason: 'stale_progress' }
   const ts = now()
   if(!st || st.error){
    const err = st?.error || 'offline'
    if(err === 'missing' || err === 'expired'){
     rec.uploadId = ''
     rec.offset = 0
     rec.pct = 0
     rec.status = 'expired'
     rec.error = 'expired'
     rec.reselectRequired = !hasLocalFile
    }else if(err === 'offline' || err === 'timeout'){
     if(rec.status === 'ready') return { ...cloneRec(rec), ignored: true, reason: 'already_ready' }
     // S4: Offline / timeout MUST NEVER falsely claim source file is invalid!
     rec.status = 'waiting_network'
     rec.error = err
     rec.reselectRequired = false
    }else if(err === 'fileChanged'){
     rec.uploadId = ''
     rec.offset = 0
     rec.pct = 0
     rec.status = 'error'
     rec.error = 'fileChanged'
     rec.reselectRequired = true
    }else if(rec.status === 'uploading' || rec.status === 'verifying' || rec.status === 'needs_reconcile'){
     rec.status = 'error'
     rec.error = err
     rec.reselectRequired = !hasLocalFile
    }
    rec.updatedAt = ts
    emit('reconciled', rec)
    return cloneRec(rec)
   }
   const stState = String(st.state || st.status || '')
   if(stState === 'ready'){
    const resolvedUid = normStr(st.uploadId || rec.uploadId)
    const sizeMatch = !rec.size || !st.size || Number(st.size) === rec.size
    const shaMatch = !rec.sha256 || !st.sha256 || String(st.sha256).toLowerCase() === rec.sha256.toLowerCase()
    if(resolvedUid && sizeMatch && shaMatch){
     // S4: Already verified & ready on PC -> restore directly to ready with ZERO re-upload and ZERO re-select!
     if(rec.attempt < 1) rec.attempt = 1
     rec.status = 'ready'
     rec.uploadId = resolvedUid
     rec.sha256 = String(st.sha256 || rec.sha256 || '')
     rec.offset = Number(st.size) || rec.size
     rec.pct = 100
     rec.expiresAt = Number(st.expiresAt) || rec.expiresAt
     rec.error = ''
     rec.reselectRequired = false
     rec.needsFinish = false
     rec.lastProgressAt = ts
     rec.updatedAt = ts
     emit('reconciled', rec)
     return { ...cloneRec(rec), reconciled: true, needsFinish: false }
    }
    rec.uploadId = ''
    rec.offset = 0
    rec.pct = 0
    rec.status = 'error'
    rec.error = 'fileChanged'
    rec.reselectRequired = true
    rec.needsFinish = false
    rec.updatedAt = ts
    emit('reconciled', rec)
    return { ...cloneRec(rec), reconciled: true, needsFinish: false }
   }
   if(stState === 'uploading'){
    if(rec.status === 'ready'){
     return { ...cloneRec(rec), ignored: true, reason: 'already_ready' }
    }
    if(typeof st.offset === 'number' && st.offset >= 0){
     rec.offset = st.offset
     rec.pct = rec.size > 0 ? Math.min(99, Math.floor((st.offset * 100) / rec.size)) : rec.pct
    }
    if(st.expiresAt) rec.expiresAt = Number(st.expiresAt)
    if(rec.size > 0 && rec.offset >= rec.size){
     // All bytes already uploaded on PC; ready for idempotent /uploads/finish verification!
     if(rec.attempt < 1) rec.attempt = 1
     rec.pct = 100
     rec.status = 'verifying'
     rec.error = ''
     rec.reselectRequired = false
     rec.needsFinish = true
    }else if(rec.status !== 'ready'){
     rec.status = 'error'
     rec.error = 'interrupted'
     rec.reselectRequired = !hasLocalFile
     rec.needsFinish = false
    }
    rec.updatedAt = ts
    emit('reconciled', rec)
    return { ...cloneRec(rec), reconciled: true, needsFinish: !!rec.needsFinish }
   }
   return { ...cloneRec(rec), reconciled: false, needsFinish: false }
  }

  // Bind attachments to a frozen submission A so editing B or switching pages NEVER cancels A's uploads!
  function bindToSubmission(attIds, submissionId){
   const sid = normStr(submissionId)
   if(!Array.isArray(attIds) || !sid) return []
   const bound = []
   for(const id of attIds){
    const rec = records.get(id)
    if(!rec || rec.status === 'removed') continue
    rec.ownerType = 'submission'
    rec.ownerId = sid
    rec.updatedAt = now()
    bound.push(cloneRec(rec))
   }
   if(debugInvariants) assertInvariants('bindToSubmission')
   return bound
  }

  // Remove an attachment: invalidates current attempt so late callbacks can NEVER resurrect it!
  // Refuses to cancel remote upload if already bound to a submission unless force=true.
  function remove(attId, { force = false } = {}){
   const rec = records.get(attId)
   if(!rec) return { removed: false, cancelUploadId: '', localId: '' }
   if(rec.ownerType === 'submission' && !force){
    return { removed: false, protectedBySubmission: true, cancelUploadId: '', localId: '' }
   }
   const cancelUploadId = rec.uploadId || ''
   const localId = rec.localId || ''
   const host = rec.host
   rec.attempt += 1 // Invalidates any in-flight callback!
   rec.status = 'removed'
   rec.uploadId = ''
   rec.updatedAt = now()
   if(host && localId && byLocalId.get(`${host}|${localId}`) === attId) byLocalId.delete(`${host}|${localId}`)
   emit('removed', rec)
   return { removed: true, host, cancelUploadId, localId, attempt: rec.attempt }
  }

  function findStalled(stallMs = DEFAULT_STALL_MS){
   const cutoff = now() - stallMs
   const out = []
   for(const rec of records.values()){
    if((rec.status === 'uploading' || rec.status === 'verifying') && rec.lastProgressAt <= cutoff){
     out.push(cloneRec(rec))
    }
   }
   return out
  }

  function sweepExpired(){
   const ts = now()
   const expired = []
   for(const rec of records.values()){
    if(rec.status === 'ready' && rec.ownerType === 'draft' && rec.expiresAt > 0 && ts >= rec.expiresAt){
     rec.status = 'expired'
     rec.error = 'expired'
     rec.updatedAt = ts
     expired.push(cloneRec(rec))
     emit('expired', rec)
    }
   }
   return expired
  }

  function snapshotVersions(){
   const out = new Map()
   for(const [id, rec] of records.entries()){
    if(rec && rec.status !== 'removed') out.set(id, rec.progressVersion || 0)
   }
   return out
  }

  function reconcileFromNative(nativeList, activeHostsByHost = null, { expectedVersions = null } = {}){
   const staleIds = []
   if(!Array.isArray(nativeList)) return { staleIds }
   const ts = now()
   for(const nr of nativeList){
    if(!nr || !nr.attId || !nr.host) continue
    if(activeHostsByHost){
     const d = activeHostsByHost.get(nr.host)
     if(!d || (nr.pairId && d.pairId && nr.pairId !== d.pairId)) continue
    }
    const existing = records.get(nr.attId)
    if(existing){
     if(existing.status === 'removed') continue
     const incomingAtt = Number(nr.attempt) || 0
     const incomingRev = Number(nr.rev) || 0
     if(incomingAtt < existing.attempt) continue
     if(incomingRev > 0 && (existing.nativeRev || 0) > 0 && incomingRev < existing.nativeRev) continue
     const rawSt = String(nr.status || existing.status)
     if(rawSt === 'removed') continue
     const safeRaw = VALID_UPLOAD_STATUSES.has(rawSt) ? rawSt : 'error'
     const isLiveInFlight = nr.inFlight === true && (safeRaw === 'uploading' || safeRaw === 'verifying')
     const normSt = isLiveInFlight ? safeRaw : ((safeRaw === 'uploading' || safeRaw === 'verifying') ? 'needs_reconcile' : safeRaw)
     if(incomingAtt === existing.attempt){
      if(existing.status === 'ready') continue
      if(existing.status === 'error' && existing.error === 'aborted') continue
      // S4 (0.7.11): Same-attempt snapshot MUST NEVER regress verifying->uploading or lower offset/pct!
      if(existing.status === 'verifying' && normSt === 'uploading') continue
      if(normSt === 'uploading' || normSt === 'verifying' || normSt === 'needs_reconcile'){
       if(typeof nr.offset === 'number' && nr.offset < (existing.offset || 0)) continue
       if(typeof nr.pct === 'number' && nr.pct < (existing.pct || 0)) continue
      }
     }
     if(incomingRev === 0 && expectedVersions instanceof Map && expectedVersions.has(existing.attId)){
      if((existing.progressVersion || 0) !== expectedVersions.get(existing.attId)){
       staleIds.push(existing.attId)
       continue
      }
     }
     const nextUploadId = nr.uploadId ? String(nr.uploadId) : existing.uploadId
     if(normSt === 'ready' && !normStr(nextUploadId)) continue
     existing.attempt = Math.max(1, existing.attempt, incomingAtt)
     if(incomingRev > (existing.nativeRev || 0)) existing.nativeRev = incomingRev
     existing.uploadId = nextUploadId
     if(nr.sha256) existing.sha256 = String(nr.sha256)
     if(typeof nr.offset === 'number') existing.offset = nr.offset
     if(normSt === 'ready') existing.pct = 100
     else if(typeof nr.pct === 'number') existing.pct = Math.max(0, Math.min(100, nr.pct))
     if(nr.expiresAt) existing.expiresAt = Number(nr.expiresAt)
     existing.status = normSt
     if(normSt === 'ready' || normSt === 'needs_reconcile' || isLiveInFlight){
      existing.error = ''
      existing.reselectRequired = false
     }else if(typeof nr.error === 'string'){
      existing.error = nr.error
      if(typeof nr.reselectRequired === 'boolean') existing.reselectRequired = nr.reselectRequired
     }
     existing.progressVersion = (existing.progressVersion || 0) + 1
     existing.updatedAt = ts
     emit('reconciled', existing)
    }else if(nr.status !== 'removed'){
     const rawSt = String(nr.status || 'error')
     const safeRaw = VALID_UPLOAD_STATUSES.has(rawSt) ? rawSt : 'error'
     // S4 + 710-U2: Distinguish live in-flight native uploads across WebView recreation from post-restart interrupted uploads!
     const isLiveInFlight = nr.inFlight === true && (safeRaw === 'uploading' || safeRaw === 'verifying')
     const prelimSt = isLiveInFlight ? safeRaw : ((safeRaw === 'uploading' || safeRaw === 'verifying') ? 'needs_reconcile' : safeRaw)
     const nextUid = normStr(nr.uploadId)
     const normSt = (prelimSt === 'ready' && !nextUid) ? 'needs_reconcile' : prelimSt
     const cleanErr = normSt === 'ready' || normSt === 'needs_reconcile' || isLiveInFlight
     const rec = {
      schemaVersion: SCHEMA_VERSION,
      attId: String(nr.attId),
      localId: normStr(nr.localId),
      host: normStr(nr.host),
      pairId: normStr(nr.pairId),
      ownerType: nr.ownerType === 'submission' ? 'submission' : 'draft',
      ownerId: normStr(nr.ownerId),
      name: String(nr.name || 'file'),
      mimeType: String(nr.mimeType || ''),
      size: Number(nr.size) || 0,
      isImage: !!nr.isImage,
      preview: String(nr.preview || ''),
      uploadId: nextUid,
      attempt: Math.max(1, Math.trunc(Number(nr.attempt) || 0)),
      progressVersion: 1,
      nativeRev: Math.max(0, Number(nr.rev) || 0),
      sha256: String(nr.sha256 || ''),
      offset: Number(nr.offset) || 0,
      pct: normSt === 'ready' ? 100 : Math.max(0, Math.min(100, Number(nr.pct) || 0)),
      expiresAt: Number(nr.expiresAt) || 0,
      status: normSt,
      error: cleanErr ? '' : String(nr.error || ''),
      reselectRequired: cleanErr ? false : !!nr.reselectRequired,
      lastProgressAt: Number(nr.updatedAt) || ts,
      updatedAt: ts
     }
     records.set(rec.attId, rec)
     if(rec.host && rec.localId) byLocalId.set(`${rec.host}|${rec.localId}`, rec.attId)
     emit('reconciled', rec)
    }
   }
   return { staleIds }
  }

  function clearHost(host, keepPairId = ''){
   const h = normStr(host), kp = normStr(keepPairId)
   const cancelled = []
   for(const [id, rec] of [...records.entries()]){
    if(rec.host === h && (!kp || rec.pairId !== kp)){
     if(rec.uploadId && rec.ownerType !== 'submission') cancelled.push({ host: h, uploadId: rec.uploadId, localId: rec.localId })
     rec.attempt += 1
     rec.status = 'removed'
     records.delete(id)
     if(rec.localId) byLocalId.delete(`${h}|${rec.localId}`)
    }
   }
   if(debugInvariants) assertInvariants('clearHost')
   return cancelled
  }

  function subscribe(fn){
   listeners.add(fn)
   return () => listeners.delete(fn)
  }

  return {
   SCHEMA_VERSION,
   DEFAULT_STALL_MS,
   createAttachment,
   get,
   findByLocalId,
   listForIds,
   listActiveForHost,
   beginAttempt,
   applyProgress,
   applyCancel,
   applyResult,
   applyServerStatus,
   bindToSubmission,
   remove,
   findStalled,
   listNeedingReconcile,
   sweepExpired,
   snapshotVersions,
   reconcileFromNative,
   clearHost,
   checkInvariants,
   assertInvariants,
   subscribe
  }
 }

 return { SCHEMA_VERSION, DEFAULT_STALL_MS, createUploadManager }
})
