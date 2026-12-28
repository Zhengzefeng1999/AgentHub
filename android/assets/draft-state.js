// AgentHub 0.7.7 DraftManager — Unified form/draft/submission/thread identity & isolation.
// - Every new-session form (unbound OR remembered project) ALWAYS holds a unique non-empty formId (S1).
// - Tracks an explicit index of unbound drafts per (host, pairId, kind) so switching tools/devices/notifications
//   or restarting with encrypted drafts enabled restores the exact text, selection & attachments (S2).
// - Migrates follow-up draft B strictly by followUpDraftId (never grabbing another draft by projectId)
//   and preserves both drafts on target-thread conflict (R1/R2).
(function(root, factory){
 const api = factory()
 if(typeof module === 'object' && module.exports) module.exports = api
 if(root) root.AgentHubDrafts = api
})(typeof globalThis !== 'undefined' ? globalThis : this, function(){

 const SCHEMA_VERSION = 2

 function normStr(v){ return String(v == null ? '' : v).trim() }

 function scopeKeyOf(d){
  const host = normStr(d.host)
  const pairId = normStr(d.pairId)
  const kind = normStr(d.kind)
  if(!host || !kind) return ''
  if(d.scopeType === 'new_unbound'){
   const fid = normStr(d.formId)
   return fid ? JSON.stringify([host, pairId, kind, '__unbound__', fid]) : ''
  }
  if(d.scopeType === 'new_project'){
   const pid = normStr(d.projectId)
   return pid ? JSON.stringify([host, pairId, kind, '__project__', pid]) : ''
  }
  if(d.scopeType === 'thread'){
   const tid = normStr(d.threadId)
   return tid ? JSON.stringify([host, pairId, kind, '__thread__', tid]) : ''
  }
  return ''
 }

 function isNonEmptyDraft(d){
  if(!d) return false
  return !!(String(d.text || '').trim() || (Array.isArray(d.attachmentIds) && d.attachmentIds.length > 0) || (Array.isArray(d.quotes) && d.quotes.length > 0))
 }

 function cloneDraft(d){
  if(!d) return null
  return {
   ...d,
   attachmentIds: Array.isArray(d.attachmentIds) ? d.attachmentIds.slice() : [],
   quotes: Array.isArray(d.quotes) ? d.quotes.map(q => q ? { ...q } : null).filter(Boolean) : []
  }
 }

 function createDraftManager({ now = () => Date.now(), idGen = null, debugInvariants = false } = {}){
  let seq = 0
  const byId = new Map()      // draftId -> draft
  const byScope = new Map()   // scopeKey -> draftId
  const backups = new Map()   // draftId -> backup draft (from project or thread conflict resolution)
  const listeners = new Set()
  const nextId = (prefix) => {
   if(idGen) return idGen(prefix)
   let id = ''
   do{
    id = `${prefix}_${now().toString(36)}_${(++seq).toString(36)}`
   }while(byId.has(id) || backups.has(id))
   return id
  }

  function evictOccupiedScope(key, incomingDraftId){
   if(!key || !byScope.has(key)) return null
   const prevId = byScope.get(key)
   if(!prevId || prevId === incomingDraftId) return null
   const prev = byId.get(prevId)
   byId.delete(prevId)
   if(prev && isNonEmptyDraft(prev)){
    prev.archivedConflict = true
    prev.awaitingBind = false
    prev.pendingSubmissionId = ''
    prev.pendingClientRequestId = ''
    prev.updatedAt = now()
    backups.set(prev.draftId, prev)
    return cloneDraft(prev)
   }
   return null
  }

  function checkInvariants(){
   const violations = []
   for(const [id, rec] of byId.entries()){
    if(!rec || rec.draftId !== id) violations.push(`byId key mismatch: ${id}`)
    if(backups.has(id)) violations.push(`draftId ${id} exists in BOTH byId and backups`)
    if((rec.scopeType === 'new_unbound' || rec.scopeType === 'new_project') && !normStr(rec.formId)){
     violations.push(`active new-session draft ${id} (${rec.scopeType}) missing formId`)
    }
    if(Array.isArray(rec.attachmentIds)){
     const uniq = new Set(rec.attachmentIds)
     if(uniq.size !== rec.attachmentIds.length) violations.push(`draft ${id} has duplicate attachmentIds`)
    }else{
     violations.push(`draft ${id} attachmentIds is not an array`)
    }
    if(rec.quotes !== undefined && !Array.isArray(rec.quotes)){
     violations.push(`draft ${id} quotes is not an array`)
    }
    const key = scopeKeyOf(rec)
    if(!key){
     violations.push(`draft ${id} (${rec.scopeType}) produced empty scopeKey`)
    }else if(rec.awaitingBind){
     if(byScope.get(key) === id) violations.push(`awaitingBind draft ${id} must NOT occupy byScope[${key}]`)
    }else{
     if(byScope.get(key) !== id) violations.push(`non-awaitingBind draft ${id} is orphaned from byScope[${key}] (actual=${byScope.get(key) || 'none'})`)
    }
   }
   for(const [key, id] of byScope.entries()){
    const rec = byId.get(id)
    if(!rec){
     violations.push(`byScope[${key}] points to missing draftId ${id}`)
    }else{
     if(scopeKeyOf(rec) !== key) violations.push(`byScope[${key}] points to draft ${id} with mismatched key ${scopeKeyOf(rec)}`)
     if(rec.awaitingBind) violations.push(`byScope[${key}] points to awaitingBind draft ${id}`)
    }
   }
   for(const [id, b] of backups.entries()){
    if(!b || b.draftId !== id) violations.push(`backups key mismatch: ${id}`)
    if(b.awaitingBind) violations.push(`backup draft ${id} still has awaitingBind=true`)
    if(!b.archivedConflict) violations.push(`backup draft ${id} missing archivedConflict=true`)
    if(Array.isArray(b.attachmentIds)){
     const uniq = new Set(b.attachmentIds)
     if(uniq.size !== b.attachmentIds.length) violations.push(`backup ${id} has duplicate attachmentIds`)
    }
   }
   return { ok: violations.length === 0, violations }
  }

  function assertInvariants(context = ''){
   const res = checkInvariants()
   if(!res.ok){
    const prefix = context ? `[DraftManager invariant failed @ ${context}] ` : '[DraftManager invariant failed] '
    const err = new Error(prefix + res.violations.join('; '))
    err.violations = res.violations
    throw err
   }
   return res
  }

  function emit(reason, payload = {}){
   if(debugInvariants) assertInvariants(reason)
   for(const fn of listeners){
    try{ fn({ reason, ...payload }) }catch{}
   }
  }

  function createRecord({ host, pairId = '', kind, scopeType, formId = '', projectId = '', threadId = '', text = '', selStart = 0, selEnd = 0, attachmentIds = [], quotes = [] }){
   const ts = now()
   const resolvedFormId = (scopeType === 'new_unbound' || scopeType === 'new_project')
    ? (normStr(formId) || nextId('frm'))
    : normStr(formId)
   const rec = {
    schemaVersion: SCHEMA_VERSION,
    draftId: nextId('dft'),
    host: normStr(host),
    pairId: normStr(pairId),
    kind: normStr(kind),
    scopeType,
    formId: resolvedFormId,
    projectId: normStr(projectId),
    threadId: normStr(threadId),
    text: String(text || ''),
    selStart: Number.isInteger(selStart) && selStart >= 0 ? selStart : 0,
    selEnd: Number.isInteger(selEnd) && selEnd >= 0 ? selEnd : 0,
    editVersion: 0,
    attachmentIds: Array.isArray(attachmentIds) ? [...new Set(attachmentIds.filter(Boolean).map(String))] : [],
    quotes: Array.isArray(quotes) ? quotes.filter(Boolean).map(q => ({ ...q })) : [],
    updatedAt: ts
   }
   const key = scopeKeyOf(rec)
   if(key) evictOccupiedScope(key, rec.draftId)
   byId.set(rec.draftId, rec)
   if(key) byScope.set(key, rec.draftId)
   return rec
  }

  function get(draftId){
   const active = byId.get(draftId)
   if(active) return cloneDraft(active)
   const bk = backups.get(draftId)
   if(bk) return { ...cloneDraft(bk), inBackup: true }
   return null
  }

  function getByScope(spec){
   const key = scopeKeyOf(spec)
   const id = key ? byScope.get(key) : ''
   return id ? cloneDraft(byId.get(id) || null) : null
  }

  // S2: List all non-empty unbound drafts for (host, pairId, kind), newest first
  function listUnboundDrafts({ host, pairId = '', kind = '' } = {}){
   const h = normStr(host), p = normStr(pairId), k = normStr(kind)
   const out = []
   for(const rec of byId.values()){
    if(rec.scopeType !== 'new_unbound') continue
    if(h && rec.host !== h) continue
    if(p && rec.pairId && rec.pairId !== p) continue
    if(k && rec.kind !== k) continue
    if(isNonEmptyDraft(rec)) out.push(cloneDraft(rec))
   }
   out.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
   return out
  }

  // S1 + S2: Always assign a non-empty formId; when forceNew=false & formId not given,
  // restore the existing non-empty unbound draft for (host, pairId, kind) automatically!
  function openNewForm({ host, pairId = '', kind, formId = '', forceNew = false }){
   const h = normStr(host), p = normStr(pairId), k = normStr(kind)
   const reqFid = normStr(formId)
   if(reqFid){
    const key = scopeKeyOf({ host: h, pairId: p, kind: k, scopeType: 'new_unbound', formId: reqFid })
    if(key && byScope.has(key)){
     return cloneDraft(byId.get(byScope.get(key)))
    }
    const rec = createRecord({ host: h, pairId: p, kind: k, scopeType: 'new_unbound', formId: reqFid })
    emit('created', { draft: cloneDraft(rec) })
    return cloneDraft(rec)
   }
   if(!forceNew){
    const existingUnbound = listUnboundDrafts({ host: h, pairId: p, kind: k })
    if(existingUnbound.length > 0){
     return { ...existingUnbound[0], restored: true }
    }
   }
   const rec = createRecord({ host: h, pairId: p, kind: k, scopeType: 'new_unbound', formId: nextId('frm') })
   emit('created', { draft: cloneDraft(rec) })
   return cloneDraft(rec)
  }

  // S1 + D3: Remembered project drafts ALWAYS carry a unique non-empty formId and NEVER steal an awaiting-bind follow-up draft!
  function openProject({ host, pairId = '', kind, projectId, formId = '', forceNew = false }){
   const pid = normStr(projectId)
   if(!pid) return openNewForm({ host, pairId, kind, formId, forceNew })
   const key = scopeKeyOf({ host, pairId, kind, scopeType: 'new_project', projectId: pid })
   if(!forceNew && key && byScope.has(key)){
    const existing = byId.get(byScope.get(key))
    if(existing && !existing.awaitingBind){
     if(!existing.formId){
      existing.formId = normStr(formId) || nextId('frm')
     }
     return cloneDraft(existing)
    }
   }
   const rec = createRecord({ host, pairId, kind, scopeType: 'new_project', projectId: pid, formId: normStr(formId) || nextId('frm') })
   emit('created', { draft: cloneDraft(rec) })
   return cloneDraft(rec)
  }

  // D3: Detach a follow-up draft from the default project reuse slot while submission A is awaiting thread binding!
  function markAwaitingBind(draftId, { submissionId = '', clientRequestId = '' } = {}){
   const rec = byId.get(draftId)
   if(!rec) return null
   const oldKey = scopeKeyOf(rec)
   if(oldKey && byScope.get(oldKey) === draftId) byScope.delete(oldKey)
   rec.awaitingBind = true
   rec.pendingSubmissionId = normStr(submissionId)
   rec.pendingClientRequestId = normStr(clientRequestId)
   rec.updatedAt = now()
   emit('awaiting_bind', { draft: cloneDraft(rec) })
   return cloneDraft(rec)
  }

  function clearAwaitingBind(draftId){
   const rec = byId.get(draftId)
   if(!rec) return null
   rec.awaitingBind = false
   rec.pendingSubmissionId = ''
   rec.pendingClientRequestId = ''
   const key = scopeKeyOf(rec)
   if(key){
    evictOccupiedScope(key, rec.draftId)
    byScope.set(key, rec.draftId)
   }
   rec.updatedAt = now()
   if(debugInvariants) assertInvariants('clearAwaitingBind')
   return cloneDraft(rec)
  }

  // D3 (0.7.9): Release an awaiting-bind follow-up draft B when submission A is rejected or dismissed!
  // If project slot is empty (or holds an empty draft), restore B right back as the active project draft;
  // if the user already wrote a newer non-empty draft C in that project, preserve B in backups so BOTH C and B stay accessible!
  function releaseAwaitingBind(draftId){
   const rec = byId.get(draftId)
   if(!rec) return { outcome: 'missing', draft: null }
   rec.awaitingBind = false
   rec.pendingSubmissionId = ''
   rec.pendingClientRequestId = ''
   const nonEmpty = isNonEmptyDraft(rec)
   const key = scopeKeyOf(rec)
   if(!key){
    rec.updatedAt = now()
    return { outcome: nonEmpty ? 'restored' : 'empty', draft: cloneDraft(rec) }
   }
   const existingId = byScope.get(key)
   const existing = existingId && existingId !== rec.draftId ? byId.get(existingId) : null
   if(!existing || !isNonEmptyDraft(existing)){
    if(existing && existing.draftId !== rec.draftId) byId.delete(existing.draftId)
    byScope.set(key, rec.draftId)
    rec.updatedAt = now()
    emit('released_awaiting_bind', { outcome: 'restored', draft: cloneDraft(rec) })
    return { outcome: nonEmpty ? 'restored' : 'empty', draft: cloneDraft(rec) }
   }
   if(nonEmpty){
    // Both existing project draft C and follow-up B have content -> move B into backups so NEITHER is lost!
    byId.delete(rec.draftId)
    rec.archivedConflict = true
    rec.updatedAt = now()
    backups.set(rec.draftId, rec)
    emit('released_awaiting_bind', { outcome: 'backed_up', draft: cloneDraft(rec), activeDraft: cloneDraft(existing) })
    return { outcome: 'backed_up', draft: cloneDraft(rec), activeDraft: cloneDraft(existing) }
   }
   byId.delete(rec.draftId)
   return { outcome: 'empty', draft: null }
  }

  function openThread({ host, pairId = '', kind, threadId }){
   const tid = normStr(threadId)
   const key = scopeKeyOf({ host, pairId, kind, scopeType: 'thread', threadId: tid })
   if(key && byScope.has(key)){
    return cloneDraft(byId.get(byScope.get(key)))
   }
   const rec = createRecord({ host, pairId, kind, scopeType: 'thread', threadId: tid })
   emit('created', { draft: cloneDraft(rec) })
   return cloneDraft(rec)
  }

  function edit(draftId, { text, selStart, selEnd, quotes } = {}){
   const rec = byId.get(draftId)
   if(!rec) return null
   if(typeof text === 'string') rec.text = text
   if(Number.isInteger(selStart) && selStart >= 0) rec.selStart = selStart
   if(Number.isInteger(selEnd) && selEnd >= 0) rec.selEnd = selEnd
   if(Array.isArray(quotes)) rec.quotes = quotes.filter(Boolean).map(q => ({ ...q }))
   rec.editVersion += 1
   rec.updatedAt = now()
   emit('edited', { draft: cloneDraft(rec) })
   return cloneDraft(rec)
  }

  function addQuote(draftId, quote){
   const rec = byId.get(draftId)
   if(!rec || !quote || typeof quote !== 'object') return null
   if(!Array.isArray(rec.quotes)) rec.quotes = []
   const qid = normStr(quote.quoteId)
   if(qid && rec.quotes.some(x => x.quoteId === qid)){
    rec.quotes = rec.quotes.map(x => x.quoteId === qid ? { ...quote } : x)
   }else{
    rec.quotes.push({ ...quote })
   }
   rec.editVersion += 1
   rec.updatedAt = now()
   emit('quote_added', { draft: cloneDraft(rec), quoteId: qid })
   return cloneDraft(rec)
  }

  function removeQuote(draftId, quoteId){
   const rec = byId.get(draftId)
   const qid = normStr(quoteId)
   if(!rec || !qid || !Array.isArray(rec.quotes)) return null
   const before = rec.quotes.length
   rec.quotes = rec.quotes.filter(x => x.quoteId !== qid)
   if(rec.quotes.length !== before){
    rec.editVersion += 1
    rec.updatedAt = now()
    emit('quote_removed', { draft: cloneDraft(rec), quoteId: qid })
   }
   return cloneDraft(rec)
  }

  function addAttachment(draftId, attId){
   const rec = byId.get(draftId)
   const aid = normStr(attId)
   if(!rec || !aid) return null
   if(!rec.attachmentIds.includes(aid)){
    rec.attachmentIds.push(aid)
    rec.editVersion += 1
    rec.updatedAt = now()
    emit('attachment_added', { draft: cloneDraft(rec), attId: aid })
   }
   return cloneDraft(rec)
  }

  function removeAttachment(draftId, attId){
   const rec = byId.get(draftId)
   const aid = normStr(attId)
   if(!rec || !aid) return null
   const before = rec.attachmentIds.length
   rec.attachmentIds = rec.attachmentIds.filter(x => x !== aid)
   if(rec.attachmentIds.length !== before){
    rec.editVersion += 1
    rec.updatedAt = now()
    emit('attachment_removed', { draft: cloneDraft(rec), attId: aid })
   }
   return cloneDraft(rec)
  }

  function removeAttachmentFromAll(attId){
   const aid = normStr(attId)
   if(!aid) return
   for(const rec of byId.values()){
    if(rec.attachmentIds.includes(aid)){
     rec.attachmentIds = rec.attachmentIds.filter(x => x !== aid)
     rec.updatedAt = now()
    }
   }
   for(const rec of backups.values()){
    if(rec.attachmentIds.includes(aid)){
     rec.attachmentIds = rec.attachmentIds.filter(x => x !== aid)
     rec.updatedAt = now()
    }
   }
   if(debugInvariants) assertInvariants('removeAttachmentFromAll')
  }

  function assignFirstProject(draftId, projectId){
   const rec = byId.get(draftId)
   const pid = normStr(projectId)
   if(!rec || !pid) return { outcome: 'noop', draft: cloneDraft(rec) }
   if(rec.scopeType === 'new_project' && rec.projectId === pid){
    if(!rec.formId) rec.formId = nextId('frm')
    return { outcome: 'noop', draft: cloneDraft(rec) }
   }
   const targetSpec = { host: rec.host, pairId: rec.pairId, kind: rec.kind, scopeType: 'new_project', projectId: pid }
   const targetKey = scopeKeyOf(targetSpec)
   const existingId = targetKey ? byScope.get(targetKey) : ''
   const existing = existingId && existingId !== rec.draftId ? byId.get(existingId) : null

   if(!isNonEmptyDraft(rec) && existing && isNonEmptyDraft(existing)){
    const oldKey = scopeKeyOf(rec)
    if(oldKey && byScope.get(oldKey) === rec.draftId) byScope.delete(oldKey)
    byId.delete(rec.draftId)
    if(!existing.formId) existing.formId = nextId('frm')
    emit('switched', { draft: cloneDraft(existing) })
    return { outcome: 'switched_existing', draft: cloneDraft(existing) }
   }

   if(isNonEmptyDraft(rec) && existing && isNonEmptyDraft(existing)){
    return {
     outcome: 'conflict',
     projectId: pid,
     currentDraft: cloneDraft(rec),
     existingDraft: cloneDraft(existing)
    }
   }

   const oldKey = scopeKeyOf(rec)
   if(oldKey && byScope.get(oldKey) === rec.draftId) byScope.delete(oldKey)
   if(existing && existing.draftId !== rec.draftId){
    byId.delete(existing.draftId)
   }
   rec.scopeType = 'new_project'
   rec.projectId = pid
   rec.awaitingBind = false
   rec.pendingSubmissionId = ''
   rec.pendingClientRequestId = ''
   if(!rec.formId) rec.formId = nextId('frm')
   rec.updatedAt = now()
   if(targetKey) byScope.set(targetKey, rec.draftId)
   emit('migrated', { draft: cloneDraft(rec) })
   return { outcome: 'migrated', draft: cloneDraft(rec) }
  }

  function resolveProjectConflict(currentDraftId, projectId, choice){
   const cur = byId.get(currentDraftId)
   const pid = normStr(projectId)
   if(!cur || !pid) return { outcome: 'noop', draft: cloneDraft(cur) }
   const targetKey = scopeKeyOf({ host: cur.host, pairId: cur.pairId, kind: cur.kind, scopeType: 'new_project', projectId: pid })
   const existingId = targetKey ? byScope.get(targetKey) : ''
   const existing = existingId ? byId.get(existingId) : null

   if(choice === 'cancel'){
    return { outcome: 'cancelled', draft: cloneDraft(cur) }
   }

   if(choice === 'use_current'){
    if(existing && existing.draftId !== cur.draftId){
     byId.delete(existing.draftId)
     existing.archivedConflict = true
     existing.awaitingBind = false
     existing.pendingSubmissionId = ''
     existing.pendingClientRequestId = ''
     existing.projectId = pid
     existing.updatedAt = now()
     backups.set(existing.draftId, existing)
    }
    const oldKey = scopeKeyOf(cur)
    if(oldKey && byScope.get(oldKey) === cur.draftId) byScope.delete(oldKey)
    cur.scopeType = 'new_project'
    cur.projectId = pid
    cur.awaitingBind = false
    cur.pendingSubmissionId = ''
    cur.pendingClientRequestId = ''
    if(!cur.formId) cur.formId = nextId('frm')
    cur.updatedAt = now()
    if(targetKey) byScope.set(targetKey, cur.draftId)
    emit('conflict_resolved', { choice, activeDraft: cloneDraft(cur), backupDraft: cloneDraft(existing) })
    return { outcome: 'resolved', choice, draft: cloneDraft(cur), backup: cloneDraft(existing) }
   }

   if(choice === 'use_existing'){
    const oldKey = scopeKeyOf(cur)
    if(oldKey && byScope.get(oldKey) === cur.draftId) byScope.delete(oldKey)
    byId.delete(cur.draftId)
    cur.archivedConflict = true
    cur.awaitingBind = false
    cur.pendingSubmissionId = ''
    cur.pendingClientRequestId = ''
    cur.scopeType = 'new_project'
    cur.projectId = pid
    cur.updatedAt = now()
    backups.set(cur.draftId, cur)
    const active = existing || openProject({ host: cur.host, pairId: cur.pairId, kind: cur.kind, projectId: pid })
    if(!active.formId) active.formId = nextId('frm')
    emit('conflict_resolved', { choice, activeDraft: cloneDraft(active), backupDraft: cloneDraft(cur) })
    return { outcome: 'resolved', choice, draft: cloneDraft(active), backup: cloneDraft(cur) }
   }

   return { outcome: 'noop', draft: cloneDraft(cur) }
  }

  function listBackups({ host, pairId = '', kind = '', projectId = '', threadId = '' } = {}){
   const h = normStr(host), p = normStr(pairId), k = normStr(kind), pid = normStr(projectId), tid = normStr(threadId)
   const out = []
   for(const b of backups.values()){
    if(h && b.host !== h) continue
    if(p && b.pairId && b.pairId !== p) continue
    if(k && b.kind !== k) continue
    if(tid){
     if(b.threadId !== tid) continue
    }else if(pid){
     if(b.projectId !== pid || b.threadId) continue
    }
    if(isNonEmptyDraft(b)) out.push(cloneDraft(b))
   }
   out.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
   return out
  }

  function restoreBackup(backupDraftId, activeDraftId){
   const sw = swapDraftWithBackup(activeDraftId, backupDraftId)
   if(sw.outcome !== 'swapped' || !sw.activeDraft) return null
   emit('backup_restored', { draft: sw.activeDraft })
   return sw.activeDraft
  }

  // 710-D3a: Whole-record reversible swap between current active draft C and target draft B (whether B is in backups or awaitingBind)!
  // Strictly verifies (host, pairId, kind, projectId/threadId), NEVER overwrites C without preserving C in backups, and NEVER mixes attachments!
  function swapDraftWithBackup(activeDraftId, targetDraftId){
   const cur = byId.get(activeDraftId)
   const targetInBackups = backups.has(targetDraftId)
   const target = targetInBackups ? backups.get(targetDraftId) : byId.get(targetDraftId)
   if(!cur || !target) return { outcome: 'missing', activeDraft: cloneDraft(cur), backupDraft: null }
   if(cur.draftId === target.draftId){
    if(target.awaitingBind) clearAwaitingBind(target.draftId)
    return { outcome: 'noop', activeDraft: cloneDraft(byId.get(target.draftId) || cur), backupDraft: null }
   }
   if(target.host !== cur.host || (target.pairId && cur.pairId && target.pairId !== cur.pairId) || (target.kind && cur.kind && target.kind !== cur.kind)){
    return { outcome: 'mismatch', activeDraft: cloneDraft(cur), backupDraft: null }
   }
   if(cur.scopeType === 'new_project' && target.projectId && cur.projectId && target.projectId !== cur.projectId){
    return { outcome: 'mismatch', activeDraft: cloneDraft(cur), backupDraft: null }
   }
   if(cur.scopeType === 'thread' && target.threadId && cur.threadId && target.threadId !== cur.threadId){
    return { outcome: 'mismatch', activeDraft: cloneDraft(cur), backupDraft: null }
   }
   const ts = now()
   let savedBackup = null
   // Preserve current active draft C into backups if non-empty (keeping its exact text, selection, and attachmentIds!)
   const curKey = scopeKeyOf(cur)
   if(curKey && byScope.get(curKey) === cur.draftId) byScope.delete(curKey)
   byId.delete(cur.draftId)
   if(isNonEmptyDraft(cur)){
    cur.archivedConflict = true
    cur.awaitingBind = false
    cur.pendingSubmissionId = ''
    cur.pendingClientRequestId = ''
    cur.updatedAt = ts
    backups.set(cur.draftId, cur)
    savedBackup = cloneDraft(cur)
   }
   // Promote target draft B cleanly into active slot with its OWN text, selection & attachmentIds (zero mixing!)
   if(targetInBackups){
    backups.delete(target.draftId)
   }else{
    const tKey = scopeKeyOf(target)
    if(tKey && byScope.get(tKey) === target.draftId) byScope.delete(tKey)
   }
   target.archivedConflict = false
   target.awaitingBind = false
   target.pendingSubmissionId = ''
   target.pendingClientRequestId = ''
   target.scopeType = cur.scopeType
   target.projectId = cur.projectId
   target.threadId = cur.threadId
   if(cur.scopeType === 'new_project' || cur.scopeType === 'new_unbound'){
    target.formId = cur.formId || target.formId || nextId('frm')
   }else if(!target.formId && cur.formId){
    target.formId = cur.formId
   }
   target.updatedAt = ts
   const newKey = scopeKeyOf(target)
   if(newKey) evictOccupiedScope(newKey, target.draftId)
   byId.set(target.draftId, target)
   if(newKey) byScope.set(newKey, target.draftId)
   emit('draft_swapped', { activeDraft: cloneDraft(target), backupDraft: savedBackup })
   return { outcome: 'swapped', activeDraft: cloneDraft(target), backupDraft: savedBackup }
  }

  // W1 (0.7.11): Decouple foreground active new-form draft from background retry follow-up migration!
  // Keeps foreground draft active & writable with a fresh formId (exclusive sendable attachment owner),
  // while freezing a separate awaitingBind follow-up copy for the background thread!
  function forkForBackgroundRetry(followUpDraftId, { submissionId = '', clientRequestId = '' } = {}){
   const fid = normStr(followUpDraftId)
   if(!fid) return { forked: false, foregroundDraft: null, backgroundDraft: null }
   if(backups.has(fid)){
    return { forked: false, foregroundDraft: null, backgroundDraft: cloneDraft(backups.get(fid)) }
   }
   const orig = byId.get(fid)
   if(!orig) return { forked: false, foregroundDraft: null, backgroundDraft: null }
   if(orig.scopeType === 'thread'){
    return { forked: false, foregroundDraft: null, backgroundDraft: cloneDraft(orig) }
   }
   const oldKey = scopeKeyOf(orig)
   if(oldKey && byScope.get(oldKey) === orig.draftId) byScope.delete(oldKey)
   orig.awaitingBind = false
   orig.pendingSubmissionId = ''
   orig.pendingClientRequestId = ''
   orig.formId = nextId('frm')
   orig.updatedAt = now()
   const newKey = scopeKeyOf(orig)
   if(newKey){
    evictOccupiedScope(newKey, orig.draftId)
    byScope.set(newKey, orig.draftId)
   }

   let bgRec = null
   const hasText = !!String(orig.text || '').trim()
   const attCount = Array.isArray(orig.attachmentIds) ? orig.attachmentIds.length : 0
   const quoteCount = Array.isArray(orig.quotes) ? orig.quotes.length : 0
   if(hasText || attCount > 0 || quoteCount > 0){
    const note = attCount > 0 ? `\n[原草稿中的 ${attCount} 个附件已留在新建页]` : ''
    bgRec = {
     schemaVersion: SCHEMA_VERSION,
     draftId: nextId('dft'),
     host: orig.host,
     pairId: orig.pairId,
     kind: orig.kind,
     scopeType: orig.scopeType,
     formId: nextId('frm'),
     projectId: orig.projectId,
     threadId: '',
     text: String(orig.text || '') + note,
     selStart: orig.selStart || 0,
     selEnd: orig.selEnd || 0,
     editVersion: orig.editVersion || 1,
     attachmentIds: [],
     quotes: Array.isArray(orig.quotes) ? orig.quotes.map(q => ({ ...q })) : [],
     awaitingBind: true,
     pendingSubmissionId: normStr(submissionId),
     pendingClientRequestId: normStr(clientRequestId),
     updatedAt: now()
    }
    byId.set(bgRec.draftId, bgRec)
   }
   if(debugInvariants) assertInvariants('forkForBackgroundRetry')
   return { forked: true, foregroundDraft: cloneDraft(orig), backgroundDraft: cloneDraft(bgRec) }
  }

  function hasAnyNonEmpty(){
   for(const d of byId.values()) if(isNonEmptyDraft(d)) return true
   for(const b of backups.values()) if(isNonEmptyDraft(b)) return true
   return false
  }

  // S1 (0.7.11): Merge a newly-recovered encrypted disk snapshot with any drafts typed during a temporary read-failure window!
  function mergeSnapshotOnReload(snap, activeHostsByHost = null){
   if(!hasAnyNonEmpty()){
    const imported = importSnapshot(snap, activeHostsByHost)
    return { imported, hadLocalChanges: false }
   }
   const localActive = [...byId.values()].filter(isNonEmptyDraft).map(cloneDraft)
   const localBackups = [...backups.values()].filter(isNonEmptyDraft).map(cloneDraft)
   const imported = importSnapshot(snap, activeHostsByHost)
   for(const loc of localActive){
    const existingById = byId.get(loc.draftId)
    if(existingById){
     if((loc.editVersion || 0) >= (existingById.editVersion || 0) || (loc.updatedAt || 0) >= (existingById.updatedAt || 0)){
      existingById.text = loc.text
      existingById.selStart = loc.selStart
      existingById.selEnd = loc.selEnd
      existingById.attachmentIds = [...new Set([...(existingById.attachmentIds || []), ...(loc.attachmentIds || [])])]
      existingById.quotes = Array.isArray(loc.quotes) ? loc.quotes.filter(Boolean).map(q => ({ ...q })) : (existingById.quotes || [])
      existingById.editVersion = Math.max(existingById.editVersion || 0, loc.editVersion || 0) + 1
      existingById.updatedAt = Math.max(existingById.updatedAt || 0, loc.updatedAt || 0)
     }else{
      const copy = { ...loc, draftId: nextId('dft'), awaitingBind: false, archivedConflict: true, updatedAt: now() }
      backups.set(copy.draftId, copy)
     }
     continue
    }
    const rec = {
     ...loc,
     schemaVersion: SCHEMA_VERSION,
     formId: (loc.scopeType === 'new_unbound' || loc.scopeType === 'new_project') ? (normStr(loc.formId) || nextId('frm')) : normStr(loc.formId),
     attachmentIds: Array.isArray(loc.attachmentIds) ? [...new Set(loc.attachmentIds.filter(Boolean).map(String))] : [],
     quotes: Array.isArray(loc.quotes) ? loc.quotes.filter(Boolean).map(q => ({ ...q })) : []
    }
    const key = scopeKeyOf(rec)
    if(!key) continue
    backups.delete(rec.draftId)
    if(!rec.awaitingBind) evictOccupiedScope(key, rec.draftId)
    byId.set(rec.draftId, rec)
    if(!rec.awaitingBind) byScope.set(key, rec.draftId)
   }
   for(const lb of localBackups){
    if(byId.has(lb.draftId) || backups.has(lb.draftId)) continue
    backups.set(lb.draftId, { ...lb, awaitingBind: false, archivedConflict: true })
   }
   if(debugInvariants) assertInvariants('mergeSnapshotOnReload')
   return { imported, hadLocalChanges: true }
  }

  function deleteBackup(backupDraftId){
   const ok = backups.delete(backupDraftId)
   if(debugInvariants) assertInvariants('deleteBackup')
   return ok
  }

  function switchProject(currentDraftId, toProjectId){
   const cur = byId.get(currentDraftId)
   const pid = normStr(toProjectId)
   if(!cur || !pid) return { outcome: 'noop', draft: cloneDraft(cur) }
   if(cur.scopeType === 'new_unbound'){
    return assignFirstProject(currentDraftId, pid)
   }
   if(cur.scopeType === 'new_project' && cur.projectId === pid){
    if(!cur.formId) cur.formId = nextId('frm')
    return { outcome: 'noop', draft: cloneDraft(cur) }
   }
   const next = openProject({ host: cur.host, pairId: cur.pairId, kind: cur.kind, projectId: pid })
   return { outcome: 'switched', draft: next }
  }

  function detachForSend(draftId){
   const rec = byId.get(draftId)
   if(!rec) return null
   if((rec.scopeType === 'new_unbound' || rec.scopeType === 'new_project') && !rec.formId){
    rec.formId = nextId('frm')
   }
   const snapshot = {
    sourceDraftId: rec.draftId,
    host: rec.host,
    pairId: rec.pairId,
    kind: rec.kind,
    scopeType: rec.scopeType,
    formId: rec.formId,
    projectId: rec.projectId,
    threadId: rec.threadId,
    text: rec.text,
    attachmentIds: rec.attachmentIds.slice(),
    quotes: Array.isArray(rec.quotes) ? rec.quotes.map(q => ({ ...q })) : []
   }
   const oldKey = scopeKeyOf(rec)
   if(oldKey && byScope.get(oldKey) === rec.draftId) byScope.delete(oldKey)
   byId.delete(rec.draftId)

   // Allocate fresh empty draft B at the exact same scope (carrying the SAME formId so B belongs to THIS form!)
   const freshB = createRecord({
    host: rec.host,
    pairId: rec.pairId,
    kind: rec.kind,
    scopeType: rec.scopeType,
    formId: rec.formId,
    projectId: rec.projectId,
    threadId: rec.threadId,
    text: '',
    selStart: 0,
    selEnd: 0,
    attachmentIds: [],
    quotes: []
   })
   emit('detached_for_send', { snapshot, nextDraft: cloneDraft(freshB) })
   return { snapshot, nextDraft: cloneDraft(freshB) }
  }

  // R1 + R2 + 710-D3a: Migrate the SPECIFIC follow-up draft B by its exact followUpDraftId to threadId!
  // Searches BOTH active drafts AND backups so retrying A after C was written still migrates ONLY B while keeping C intact in the project!
  function migrateDraftByIdToThread(followUpDraftId, { host, pairId = '', kind, threadId }){
   const tid = normStr(threadId)
   const fid = normStr(followUpDraftId)
   if(!tid) return { outcome: 'noop', draft: null }
   const fromBackup = fid ? (!byId.has(fid) && backups.has(fid)) : false
   const src = fid ? (byId.get(fid) || backups.get(fid)) : null
   if(!src){
    return { outcome: 'missing_source', draft: openThread({ host, pairId, kind, threadId: tid }) }
   }
   // Guard ownership: never migrate across hosts/pairs/kinds
   if(normStr(host) && src.host !== normStr(host)) return { outcome: 'mismatch', draft: null }
   if(normStr(pairId) && src.pairId && src.pairId !== normStr(pairId)) return { outcome: 'mismatch', draft: null }
   if(normStr(kind) && src.kind !== normStr(kind)) return { outcome: 'mismatch', draft: null }

   // Idempotent: already migrated to this exact thread!
   if(src.scopeType === 'thread' && src.threadId === tid && !fromBackup){
    src.awaitingBind = false
    src.pendingSubmissionId = ''
    src.pendingClientRequestId = ''
    const tKey = scopeKeyOf(src)
    if(tKey && byScope.get(tKey) !== src.draftId){
     evictOccupiedScope(tKey, src.draftId)
     byScope.set(tKey, src.draftId)
    }
    if(debugInvariants) assertInvariants('already_migrated')
    return { outcome: 'already_migrated', migrated: true, conflict: false, draft: cloneDraft(src) }
   }

   const targetKey = scopeKeyOf({ host: src.host, pairId: src.pairId, kind: src.kind, scopeType: 'thread', threadId: tid })
   const existingId = targetKey ? byScope.get(targetKey) : ''
   const existing = existingId && existingId !== src.draftId ? byId.get(existingId) : null

   // Detach src cleanly from whichever store it lived in (leaving any active project draft C untouched!)
   if(fromBackup){
    backups.delete(src.draftId)
    src.archivedConflict = false
   }else{
    const oldKey = scopeKeyOf(src)
    if(oldKey && byScope.get(oldKey) === src.draftId) byScope.delete(oldKey)
   }

   // If followUpDraft B is EMPTY, remove empty shell and return active thread draft
   if(!isNonEmptyDraft(src)){
    byId.delete(src.draftId)
    const active = existing ? cloneDraft(existing) : openThread({ host: src.host, pairId: src.pairId, kind: src.kind, threadId: tid })
    return { outcome: 'empty_dropped', migrated: true, conflict: false, draft: active }
   }

   byId.set(src.draftId, src)

   // If target thread ALREADY has a different non-empty draft -> preserve BOTH!
   // Keep newly migrated follow-up B active (so live typing is never interrupted) AND archive existing thread draft as backup!
   if(existing && isNonEmptyDraft(existing)){
    byId.delete(existing.draftId)
    existing.archivedConflict = true
    existing.updatedAt = now()
    backups.set(existing.draftId, existing)
    src.scopeType = 'thread'
    src.threadId = tid
    src.awaitingBind = false
    src.pendingSubmissionId = ''
    src.updatedAt = now()
    if(targetKey) byScope.set(targetKey, src.draftId)
    emit('thread_conflict', { activeDraft: cloneDraft(src), backupDraft: cloneDraft(existing) })
    return { outcome: 'conflict', migrated: true, conflict: true, draft: cloneDraft(src), backup: cloneDraft(existing) }
   }

   // Clean migration of followUpDraft B into thread(tid), removing it from the new-session form so no residue remains!
   const oldKey = scopeKeyOf(src)
   if(oldKey && byScope.get(oldKey) === src.draftId) byScope.delete(oldKey)
   if(existing && existing.draftId !== src.draftId) byId.delete(existing.draftId)
   src.scopeType = 'thread'
   src.threadId = tid
   src.awaitingBind = false
   src.pendingSubmissionId = ''
   src.updatedAt = now()
   if(targetKey) byScope.set(targetKey, src.draftId)
   emit('migrated_to_thread', { draft: cloneDraft(src) })
   return { outcome: 'migrated', migrated: true, conflict: false, draft: cloneDraft(src) }
  }

  // Legacy fallback wrapper kept for older callers (only matches exact formId; never steals unrelated project drafts!)
  function migrateFormDraftToThread({ host, pairId = '', kind, followUpDraftId = '', formId = '', threadId }){
   if(followUpDraftId){
    return migrateDraftByIdToThread(followUpDraftId, { host, pairId, kind, threadId }).draft
   }
   const fid = normStr(formId)
   if(fid){
    for(const rec of byId.values()){
     if(rec.host === normStr(host) && rec.kind === normStr(kind) && rec.formId === fid && rec.scopeType !== 'thread'){
      return migrateDraftByIdToThread(rec.draftId, { host, pairId, kind, threadId }).draft
     }
    }
   }
   return openThread({ host, pairId, kind, threadId })
  }

  function discard(draftId){
   const rec = byId.get(draftId)
   if(!rec) return false
   const key = scopeKeyOf(rec)
   if(key && byScope.get(key) === draftId) byScope.delete(key)
   byId.delete(draftId)
   emit('discarded', { draftId })
   return true
  }

  function clearHost(host, keepPairId = ''){
   const h = normStr(host), kp = normStr(keepPairId)
   for(const [id, rec] of [...byId.entries()]){
    if(rec.host === h && (!kp || rec.pairId !== kp)){
     const key = scopeKeyOf(rec)
     if(key && byScope.get(key) === id) byScope.delete(key)
     byId.delete(id)
    }
   }
   for(const [id, rec] of [...backups.entries()]){
    if(rec.host === h && (!kp || rec.pairId !== kp)) backups.delete(id)
   }
   emit('host_cleared', { host: h })
  }

  function listAll(){
   return [...byId.values()].filter(isNonEmptyDraft).map(cloneDraft)
  }

  // D4 (0.7.8): Preserve empty follow-up/form shells referenced by pending submissions so restart keeps formId intact!
  function exportSnapshot({ keepDraftIds = null, keepFormIds = null } = {}){
   const keepD = keepDraftIds instanceof Set ? keepDraftIds : (Array.isArray(keepDraftIds) ? new Set(keepDraftIds) : null)
   const keepF = keepFormIds instanceof Set ? keepFormIds : (Array.isArray(keepFormIds) ? new Set(keepFormIds) : null)
   const shouldKeep = (d) => {
    if(isNonEmptyDraft(d)) return true
    if(keepD && keepD.has(d.draftId)) return true
    if(keepF && d.formId && keepF.has(d.formId)) return true
    return false
   }
   return {
    schemaVersion: SCHEMA_VERSION,
    savedAt: now(),
    drafts: [...byId.values()].filter(shouldKeep).map(d => {
     const c = cloneDraft(d)
     if(!isNonEmptyDraft(d)) c.keepShell = true
     return c
    }),
    backups: [...backups.values()].filter(isNonEmptyDraft).map(cloneDraft)
   }
  }

  // Backward-compatible with schemaVersion 1 (v0.7.5/v0.7.6) AND schemaVersion 2 (v0.7.7/v0.7.8)!
  function importSnapshot(snap, activeHostsByHost = null){
   if(!snap || (snap.schemaVersion !== 1 && snap.schemaVersion !== SCHEMA_VERSION)) return 0
   let count = 0
   const allowed = (rec, allowShell = false) => {
    if(!rec || !rec.host || !rec.kind) return false
    if(activeHostsByHost){
     const d = activeHostsByHost.get(rec.host)
     if(!d) return false
     if(rec.pairId && d.pairId && rec.pairId !== d.pairId) return false
    }
    return isNonEmptyDraft(rec) || (allowShell && !!rec.keepShell)
   }
   for(const raw of (Array.isArray(snap.drafts) ? snap.drafts : [])){
    if(!allowed(raw, true)) continue
    const rec = {
     ...raw,
     schemaVersion: SCHEMA_VERSION,
     formId: (raw.scopeType === 'new_unbound' || raw.scopeType === 'new_project') ? (normStr(raw.formId) || nextId('frm')) : normStr(raw.formId),
     attachmentIds: Array.isArray(raw.attachmentIds) ? [...new Set(raw.attachmentIds.filter(Boolean).map(String))] : [],
     quotes: Array.isArray(raw.quotes) ? raw.quotes.filter(Boolean).map(q => ({ ...q })) : []
    }
    const key = scopeKeyOf(rec)
    if(!key) continue
    if(byId.has(rec.draftId)){
     const prevOld = byId.get(rec.draftId)
     const prevKey = prevOld ? scopeKeyOf(prevOld) : ''
     if(prevKey && byScope.get(prevKey) === rec.draftId) byScope.delete(prevKey)
    }
    backups.delete(rec.draftId)
    if(!rec.awaitingBind) evictOccupiedScope(key, rec.draftId)
    byId.set(rec.draftId, rec)
    if(!rec.awaitingBind) byScope.set(key, rec.draftId)
    count++
   }
   for(const raw of (Array.isArray(snap.backups) ? snap.backups : [])){
    if(!allowed(raw)) continue
    if(byId.has(raw.draftId)) continue
    const rec = {
     ...raw,
     schemaVersion: SCHEMA_VERSION,
     awaitingBind: false,
     archivedConflict: true,
     attachmentIds: Array.isArray(raw.attachmentIds) ? [...new Set(raw.attachmentIds.filter(Boolean).map(String))] : [],
     quotes: Array.isArray(raw.quotes) ? raw.quotes.filter(Boolean).map(q => ({ ...q })) : []
    }
    backups.set(rec.draftId, rec)
    count++
   }
   emit('imported', { count })
   return count
  }

  function subscribe(fn){
   listeners.add(fn)
   return () => listeners.delete(fn)
  }

  return {
   SCHEMA_VERSION,
   scopeKeyOf,
   isNonEmptyDraft,
   get,
   getByScope,
   listUnboundDrafts,
   openNewForm,
   openProject,
   markAwaitingBind,
   clearAwaitingBind,
   releaseAwaitingBind,
   openThread,
   edit,
   addQuote,
   removeQuote,
   addAttachment,
   removeAttachment,
   removeAttachmentFromAll,
   assignFirstProject,
   resolveProjectConflict,
   switchProject,
   listBackups,
   restoreBackup,
   swapDraftWithBackup,
   forkForBackgroundRetry,
   hasAnyNonEmpty,
   mergeSnapshotOnReload,
   deleteBackup,
   detachForSend,
   migrateDraftByIdToThread,
   migrateFormDraftToThread,
   discard,
   clearHost,
   listAll,
   exportSnapshot,
   importSnapshot,
   checkInvariants,
   assertInvariants,
   subscribe
  }
 }

 return { SCHEMA_VERSION, scopeKeyOf, isNonEmptyDraft, createDraftManager }
})
