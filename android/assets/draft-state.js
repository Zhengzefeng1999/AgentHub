// AgentHub 0.7.5 DraftManager — Pure, UMD-compatible draft ownership & isolation module.
// Ensures first-time workspace selection preserves typed text, selection & attachments;
// handles project draft conflicts non-destructively with recoverable backups;
// isolates drafts by (host, pairId, kind, scope) and allocates fresh draft B on send.
(function(root, factory){
 const api = factory()
 if(typeof module === 'object' && module.exports) module.exports = api
 if(root) root.AgentHubDrafts = api
})(typeof globalThis !== 'undefined' ? globalThis : this, function(){

 const SCHEMA_VERSION = 1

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
  return !!(String(d.text || '').trim() || (Array.isArray(d.attachmentIds) && d.attachmentIds.length > 0))
 }

 function cloneDraft(d){
  if(!d) return null
  return {
   ...d,
   attachmentIds: Array.isArray(d.attachmentIds) ? d.attachmentIds.slice() : []
  }
 }

 function createDraftManager({ now = () => Date.now(), idGen = null } = {}){
  let seq = 0
  const nextId = (prefix) => idGen ? idGen(prefix) : `${prefix}_${now().toString(36)}_${(++seq).toString(36)}`
  const byId = new Map()      // draftId -> draft
  const byScope = new Map()   // scopeKey -> draftId
  const backups = new Map()   // draftId -> backup draft (from conflict resolution)
  const listeners = new Set()

  function emit(reason, payload = {}){
   for(const fn of listeners){
    try{ fn({ reason, ...payload }) }catch{}
   }
  }

  function createRecord({ host, pairId = '', kind, scopeType, formId = '', projectId = '', threadId = '', text = '', selStart = 0, selEnd = 0, attachmentIds = [] }){
   const ts = now()
   const rec = {
    schemaVersion: SCHEMA_VERSION,
    draftId: nextId('dft'),
    host: normStr(host),
    pairId: normStr(pairId),
    kind: normStr(kind),
    scopeType,
    formId: normStr(formId),
    projectId: normStr(projectId),
    threadId: normStr(threadId),
    text: String(text || ''),
    selStart: Number.isInteger(selStart) && selStart >= 0 ? selStart : 0,
    selEnd: Number.isInteger(selEnd) && selEnd >= 0 ? selEnd : 0,
    editVersion: 0,
    attachmentIds: Array.isArray(attachmentIds) ? [...new Set(attachmentIds.filter(Boolean).map(String))] : [],
    updatedAt: ts
   }
   const key = scopeKeyOf(rec)
   byId.set(rec.draftId, rec)
   if(key) byScope.set(key, rec.draftId)
   return rec
  }

  function get(draftId){
   return cloneDraft(byId.get(draftId) || backups.get(draftId) || null)
  }

  function getByScope(spec){
   const key = scopeKeyOf(spec)
   const id = key ? byScope.get(key) : ''
   return id ? cloneDraft(byId.get(id) || null) : null
  }

  function openNewForm({ host, pairId = '', kind, formId = '' }){
   const fid = normStr(formId) || nextId('frm')
   const key = scopeKeyOf({ host, pairId, kind, scopeType: 'new_unbound', formId: fid })
   if(key && byScope.has(key)){
    return cloneDraft(byId.get(byScope.get(key)))
   }
   const rec = createRecord({ host, pairId, kind, scopeType: 'new_unbound', formId: fid })
   emit('created', { draft: cloneDraft(rec) })
   return cloneDraft(rec)
  }

  function openProject({ host, pairId = '', kind, projectId }){
   const pid = normStr(projectId)
   if(!pid) return openNewForm({ host, pairId, kind })
   const key = scopeKeyOf({ host, pairId, kind, scopeType: 'new_project', projectId: pid })
   if(key && byScope.has(key)){
    return cloneDraft(byId.get(byScope.get(key)))
   }
   const rec = createRecord({ host, pairId, kind, scopeType: 'new_project', projectId: pid })
   emit('created', { draft: cloneDraft(rec) })
   return cloneDraft(rec)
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

  function edit(draftId, { text, selStart, selEnd } = {}){
   const rec = byId.get(draftId)
   if(!rec) return null
   if(typeof text === 'string') rec.text = text
   if(Number.isInteger(selStart) && selStart >= 0) rec.selStart = selStart
   if(Number.isInteger(selEnd) && selEnd >= 0) rec.selEnd = selEnd
   rec.editVersion += 1
   rec.updatedAt = now()
   emit('edited', { draft: cloneDraft(rec) })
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
  }

  // P1: First-time project selection migrates unbound draftId in-place, preserving text, selection & attachments.
  // If target project already has a non-empty draft, keep BOTH intact and report conflict!
  function assignFirstProject(draftId, projectId){
   const rec = byId.get(draftId)
   const pid = normStr(projectId)
   if(!rec || !pid) return { outcome: 'noop', draft: cloneDraft(rec) }
   if(rec.scopeType === 'new_project' && rec.projectId === pid){
    return { outcome: 'noop', draft: cloneDraft(rec) }
   }
   const targetSpec = { host: rec.host, pairId: rec.pairId, kind: rec.kind, scopeType: 'new_project', projectId: pid }
   const targetKey = scopeKeyOf(targetSpec)
   const existingId = targetKey ? byScope.get(targetKey) : ''
   const existing = existingId && existingId !== rec.draftId ? byId.get(existingId) : null

   // Case 1: Current unbound draft is EMPTY -> simply switch to existing project draft (or migrate empty record)
   if(!isNonEmptyDraft(rec) && existing && isNonEmptyDraft(existing)){
    const oldKey = scopeKeyOf(rec)
    if(oldKey && byScope.get(oldKey) === rec.draftId) byScope.delete(oldKey)
    byId.delete(rec.draftId)
    emit('switched', { draft: cloneDraft(existing) })
    return { outcome: 'switched_existing', draft: cloneDraft(existing) }
   }

   // Case 2: BOTH current unbound draft AND existing project draft are non-empty -> CONFLICT! Keep BOTH!
   if(isNonEmptyDraft(rec) && existing && isNonEmptyDraft(existing)){
    return {
     outcome: 'conflict',
     projectId: pid,
     currentDraft: cloneDraft(rec),
     existingDraft: cloneDraft(existing)
    }
   }

   // Case 3: No non-empty conflict -> migrate current draftId cleanly to new_project(pid)!
   const oldKey = scopeKeyOf(rec)
   if(oldKey && byScope.get(oldKey) === rec.draftId) byScope.delete(oldKey)
   if(existing && existing.draftId !== rec.draftId){
    byId.delete(existing.draftId)
   }
   rec.scopeType = 'new_project'
   rec.projectId = pid
   rec.updatedAt = now()
   if(targetKey) byScope.set(targetKey, rec.draftId)
   emit('migrated', { draft: cloneDraft(rec) })
   return { outcome: 'migrated', draft: cloneDraft(rec) }
  }

  // Resolve a project draft conflict without discarding either draft:
  // the unselected draft is preserved as a recoverable backup under the same (host, pairId, kind, projectId).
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
     existing.projectId = pid
     existing.updatedAt = now()
     backups.set(existing.draftId, existing)
    }
    const oldKey = scopeKeyOf(cur)
    if(oldKey && byScope.get(oldKey) === cur.draftId) byScope.delete(oldKey)
    cur.scopeType = 'new_project'
    cur.projectId = pid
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
    cur.scopeType = 'new_project'
    cur.projectId = pid
    cur.updatedAt = now()
    backups.set(cur.draftId, cur)
    const active = existing || openProject({ host: cur.host, pairId: cur.pairId, kind: cur.kind, projectId: pid })
    emit('conflict_resolved', { choice, activeDraft: cloneDraft(active), backupDraft: cloneDraft(cur) })
    return { outcome: 'resolved', choice, draft: cloneDraft(active), backup: cloneDraft(cur) }
   }

   return { outcome: 'noop', draft: cloneDraft(cur) }
  }

  function listBackups({ host, pairId = '', kind = '', projectId = '' } = {}){
   const h = normStr(host), p = normStr(pairId), k = normStr(kind), pid = normStr(projectId)
   const out = []
   for(const b of backups.values()){
    if(h && b.host !== h) continue
    if(p && b.pairId && b.pairId !== p) continue
    if(k && b.kind !== k) continue
    if(pid && b.projectId !== pid) continue
    if(isNonEmptyDraft(b)) out.push(cloneDraft(b))
   }
   out.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
   return out
  }

  function restoreBackup(backupDraftId, activeDraftId){
   const b = backups.get(backupDraftId)
   const cur = byId.get(activeDraftId)
   if(!b || !cur) return null
   if(b.host !== cur.host || (b.pairId && cur.pairId && b.pairId !== cur.pairId)) return null
   const prevActive = cloneDraft(cur)
   backups.delete(backupDraftId)
   // Swap current non-empty draft into backups so nothing is lost
   if(isNonEmptyDraft(cur)){
    const swapped = { ...prevActive, draftId: nextId('dft'), archivedConflict: true, updatedAt: now() }
    backups.set(swapped.draftId, swapped)
   }
   cur.text = b.text
   cur.selStart = b.selStart
   cur.selEnd = b.selEnd
   cur.attachmentIds = b.attachmentIds.slice()
   cur.editVersion += 1
   cur.updatedAt = now()
   emit('backup_restored', { draft: cloneDraft(cur) })
   return cloneDraft(cur)
  }

  function deleteBackup(backupDraftId){
   return backups.delete(backupDraftId)
  }

  // Switch between projects after a project is already chosen (saves A, opens/creates B)
  function switchProject(currentDraftId, toProjectId){
   const cur = byId.get(currentDraftId)
   const pid = normStr(toProjectId)
   if(!cur || !pid) return { outcome: 'noop', draft: cloneDraft(cur) }
   if(cur.scopeType === 'new_unbound'){
    return assignFirstProject(currentDraftId, pid)
   }
   if(cur.scopeType === 'new_project' && cur.projectId === pid){
    return { outcome: 'noop', draft: cloneDraft(cur) }
   }
   const next = openProject({ host: cur.host, pairId: cur.pairId, kind: cur.kind, projectId: pid })
   return { outcome: 'switched', draft: next }
  }

  // P2: Detach current draft A into a frozen submission snapshot and immediately allocate fresh draft B!
  function detachForSend(draftId){
   const rec = byId.get(draftId)
   if(!rec) return null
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
    attachmentIds: rec.attachmentIds.slice()
   }
   const oldKey = scopeKeyOf(rec)
   if(oldKey && byScope.get(oldKey) === rec.draftId) byScope.delete(oldKey)
   byId.delete(rec.draftId)

   // Allocate fresh empty draft B at the exact same scope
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
    attachmentIds: []
   })
   emit('detached_for_send', { snapshot, nextDraft: cloneDraft(freshB) })
   return { snapshot, nextDraft: cloneDraft(freshB) }
  }

  // P2 (75-05): When a new-session form binds to a real threadId later, migrate follow-up draft B
  // cleanly to that threadId without overwriting B or pulling A back into the composer!
  function migrateFormDraftToThread({ host, pairId = '', kind, formId = '', projectId = '', threadId }){
   const tid = normStr(threadId)
   if(!tid) return null
   const targetKey = scopeKeyOf({ host, pairId, kind, scopeType: 'thread', threadId: tid })
   // Prefer matching unbound formId first, then project draft if formId wasn't unbound
   let src = null
   if(formId){
    const fk = scopeKeyOf({ host, pairId, kind, scopeType: 'new_unbound', formId })
    if(fk && byScope.has(fk)) src = byId.get(byScope.get(fk))
   }
   if(!src && projectId){
    const pk = scopeKeyOf({ host, pairId, kind, scopeType: 'new_project', projectId })
    if(pk && byScope.has(pk)) src = byId.get(byScope.get(pk))
   }
   if(!src) return openThread({ host, pairId, kind, threadId: tid })
   const existingThreadId = targetKey ? byScope.get(targetKey) : ''
   const existingThread = existingThreadId && existingThreadId !== src.draftId ? byId.get(existingThreadId) : null
   if(existingThread && isNonEmptyDraft(existingThread) && !isNonEmptyDraft(src)){
    return cloneDraft(existingThread)
   }
   const oldKey = scopeKeyOf(src)
   if(oldKey && byScope.get(oldKey) === src.draftId) byScope.delete(oldKey)
   if(existingThread && existingThread.draftId !== src.draftId) byId.delete(existingThread.draftId)
   src.scopeType = 'thread'
   src.threadId = tid
   src.updatedAt = now()
   if(targetKey) byScope.set(targetKey, src.draftId)
   emit('migrated_to_thread', { draft: cloneDraft(src) })
   return cloneDraft(src)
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

  // Clear all drafts & backups for a forgotten or re-paired host (pairId mismatch never leaks old drafts!)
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

  // Opt-in encrypted persistence snapshot (ONLY called when user explicitly enables encrypted draft storage!)
  function exportSnapshot(){
   return {
    schemaVersion: SCHEMA_VERSION,
    savedAt: now(),
    drafts: [...byId.values()].filter(isNonEmptyDraft).map(cloneDraft),
    backups: [...backups.values()].filter(isNonEmptyDraft).map(cloneDraft)
   }
  }

  function importSnapshot(snap, activeHostsByHost = null){
   if(!snap || snap.schemaVersion !== SCHEMA_VERSION) return 0
   let count = 0
   const allowed = (rec) => {
    if(!rec || !rec.host || !rec.kind) return false
    if(activeHostsByHost){
     const d = activeHostsByHost.get(rec.host)
     if(!d) return false
     if(rec.pairId && d.pairId && rec.pairId !== d.pairId) return false
    }
    return isNonEmptyDraft(rec)
   }
   for(const raw of (Array.isArray(snap.drafts) ? snap.drafts : [])){
    if(!allowed(raw)) continue
    const rec = {
     ...raw,
     schemaVersion: SCHEMA_VERSION,
     attachmentIds: Array.isArray(raw.attachmentIds) ? raw.attachmentIds.slice() : []
    }
    const key = scopeKeyOf(rec)
    if(!key) continue
    byId.set(rec.draftId, rec)
    byScope.set(key, rec.draftId)
    count++
   }
   for(const raw of (Array.isArray(snap.backups) ? snap.backups : [])){
    if(!allowed(raw)) continue
    const rec = {
     ...raw,
     schemaVersion: SCHEMA_VERSION,
     archivedConflict: true,
     attachmentIds: Array.isArray(raw.attachmentIds) ? raw.attachmentIds.slice() : []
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
   openNewForm,
   openProject,
   openThread,
   edit,
   addAttachment,
   removeAttachment,
   removeAttachmentFromAll,
   assignFirstProject,
   resolveProjectConflict,
   switchProject,
   listBackups,
   restoreBackup,
   deleteBackup,
   detachForSend,
   migrateFormDraftToThread,
   discard,
   clearHost,
   listAll,
   exportSnapshot,
   importSnapshot,
   subscribe
  }
 }

 return { SCHEMA_VERSION, scopeKeyOf, isNonEmptyDraft, createDraftManager }
})
