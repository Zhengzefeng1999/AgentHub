import path from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes} from 'node:crypto'

export const ACTIVE_TASK_STATUSES=Object.freeze(['accepted','running','waiting_approval','waiting_input','aborting'])
const ACTIVE_STATUSES=new Set(ACTIVE_TASK_STATUSES)
const TERMINAL_STATUSES=new Set(['succeeded','failed','aborted','acknowledged'])
const MAX_INTERACTION_TTL_MS=600000
const DEFAULT_INTERACTION_TTL_MS=120000
const MAX_EVENT_AGE_MS=7*24*3600*1000
const MAX_TASK_AGE_MS=30*24*3600*1000
const SENSITIVE_KEY_RE=/(?:^|[_\-.])(pass(?:word|wd)?|pwd|secret|token|api[_-]?key|auth(?:orization)?|cookie|session[_-]?id|credential|private[_-]?key|access[_-]?key|client[_-]?secret|bearer)(?:$|[_\-.])/i

// Standards 1 + Spec 4: Single canonical deadline calculator shared by hub & ledger.
// Explicit expiresAt (even if already in the past) is NEVER extended using ttlMs/default!
export function computeInteractionDeadline({ttlMs=DEFAULT_INTERACTION_TTL_MS,expiresAt=null,now=Date.now()}={}){
 const maxAt=now+MAX_INTERACTION_TTL_MS
 if(expiresAt!==undefined&&expiresAt!==null&&expiresAt!==''){
  const expNum=Number(expiresAt)
  if(Number.isFinite(expNum)){
   return Math.min(Math.floor(expNum),maxAt)
  }
 }
 const rawTtl=Number(ttlMs)
 const safeTtl=Number.isFinite(rawTtl)&&rawTtl>0?Math.max(1,Math.min(Math.ceil(rawTtl),MAX_INTERACTION_TTL_MS)):DEFAULT_INTERACTION_TTL_MS
 return now+safeTtl
}

const genId=(n=12)=>randomBytes(n).toString('hex')

export function redactField(raw,maxLen=600){
 let s=String(raw||'')
 s=s.replace(/(Authorization\s*:\s*Bearer\s+)[^\s'"]+/gi,'$1[REDACTED]')
 s=s.replace(/(Bearer\s+)[A-Za-z0-9._\-]{16,}/gi,'$1[REDACTED]')
 s=s.replace(/\b(sk-[A-Za-z0-9_\-]{12,}|ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z\-_]{20,}|xox[baprs]-[A-Za-z0-9\-]{12,})\b/g,'[REDACTED]')
 // Redact JSON-style key/value pairs like "password": "..." or 'apiKey': '...'
 s=s.replace(/(["']?(?:api[_-]?key|token|secret|password|passwd|pwd|cookie|authorization|credential|private[_-]?key|access[_-]?key|client[_-]?secret)["']?\s*[=:]\s*["'])([^"'\r\n]{1,200})(["'])/gi,'$1[REDACTED]$3')
 s=s.replace(/((?:api[_-]?key|token|secret|password|passwd|pwd|cookie|authorization|credential|private[_-]?key|access[_-]?key)\s*[=:]\s*)([^\s'",;{}\[\]&]{4,})/gi,'$1[REDACTED]')
 if(s.length>maxLen)return {text:s.slice(0,maxLen)+'…[已截断]',truncated:true}
 return {text:s,truncated:false}
}

export function isSensitiveKey(key){
 return SENSITIVE_KEY_RE.test(String(key||''))
}

export function sanitizeSummaryForStore(summary){
 if(!summary||typeof summary!=='object')return {}
 const scrub=val=>{
  if(typeof val==='string')return redactField(val,1200).text
  if(Array.isArray(val))return val.map(scrub)
  if(val&&typeof val==='object'){
   const out={}
   for(const [k,v] of Object.entries(val)){
    if(isSensitiveKey(k))out[k]='[REDACTED]'
    else out[k]=scrub(v)
   }
   return out
  }
  return val
 }
 return scrub(summary)
}

export function redactText(raw,maxLen=600){
 return redactField(raw,maxLen).text
}

function rowToTask(r){
 if(!r)return null
 return {
  taskId:r.task_id,
  runId:r.task_id,
  pairId:r.pair_id,
  clientRequestId:r.client_request_id||'',
  kind:r.kind,
  threadId:r.thread_id||'',
  title:r.title||'',
  workspace:r.workspace||'',
  projectId:r.project_id||'',
  modelRequested:r.model_requested||'',
  modelConfirmed:r.model_confirmed||'',
  effortRequested:r.effort_requested||'',
  effortConfirmed:r.effort_confirmed||'',
  status:r.status,
  statusVersion:r.status_version,
  latestAction:r.latest_action||'',
  errorCode:r.error_code||'',
  errorDetail:r.error_detail||'',
  source:r.source||'agenthub',
  startedAt:r.started_at,
  updatedAt:r.updated_at,
  finishedAt:r.finished_at||0
 }
}

function sanitizeResolutionForStore(res){
 if(!res||typeof res!=='object')return null
 const out={}
 if(typeof res.action==='string')out.action=res.action.slice(0,32)
 if(typeof res.reason==='string')out.reason=res.reason.slice(0,64)
 if(typeof res.delivery==='string'&&['confirmed','failed','uncertain'].includes(res.delivery))out.delivery=res.delivery
 if(typeof res.answeredCount==='number')out.answeredCount=res.answeredCount
 else if(res.answers&&typeof res.answers==='object')out.answeredCount=Object.keys(res.answers).length
 return out
}

function rowToInteraction(r){
 if(!r)return null
 let summary={}
 try{summary=JSON.parse(r.summary_json||'{}')}catch{}
 let resolution=null
 try{if(r.resolution_json)resolution=sanitizeResolutionForStore(JSON.parse(r.resolution_json))}catch{}
 return {
  interactionId:r.interaction_id,
  pairId:r.pair_id,
  taskId:r.task_id,
  threadId:r.thread_id||'',
  kind:r.kind,
  type:r.interaction_type,
  title:r.title||'',
  summary,
  status:r.status,
  version:r.version,
  createdAt:r.created_at,
  expiresAt:r.expires_at,
  resolvedAt:r.resolved_at||0,
  resolution
 }
}

export function createLedger(dir){
 const db=new DatabaseSync(path.join(dir,'tasks.sqlite'))
 db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=3000;')
 db.exec(`
  CREATE TABLE IF NOT EXISTS meta (
   key TEXT PRIMARY KEY,
   value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS runs (
   task_id TEXT PRIMARY KEY,
   pair_id TEXT NOT NULL,
   client_request_id TEXT,
   request_hash TEXT NOT NULL DEFAULT '',
   kind TEXT NOT NULL,
   thread_id TEXT NOT NULL DEFAULT '',
   title TEXT NOT NULL DEFAULT '',
   workspace TEXT NOT NULL DEFAULT '',
   project_id TEXT NOT NULL DEFAULT '',
   model_requested TEXT NOT NULL DEFAULT '',
   model_confirmed TEXT NOT NULL DEFAULT '',
   effort_requested TEXT NOT NULL DEFAULT '',
   effort_confirmed TEXT NOT NULL DEFAULT '',
   status TEXT NOT NULL,
   status_version INTEGER NOT NULL DEFAULT 1,
   latest_action TEXT NOT NULL DEFAULT '',
   error_code TEXT NOT NULL DEFAULT '',
   error_detail TEXT NOT NULL DEFAULT '',
   source TEXT NOT NULL DEFAULT 'agenthub',
   started_at INTEGER NOT NULL,
   updated_at INTEGER NOT NULL,
   finished_at INTEGER NOT NULL DEFAULT 0
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_runs_pair_req
   ON runs(pair_id, client_request_id)
   WHERE client_request_id IS NOT NULL AND client_request_id <> '';
  CREATE INDEX IF NOT EXISTS idx_runs_pair_updated ON runs(pair_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_runs_status ON runs(status);

  CREATE TABLE IF NOT EXISTS task_events (
   cursor INTEGER PRIMARY KEY AUTOINCREMENT,
   generation TEXT NOT NULL,
   pair_id TEXT NOT NULL,
   task_id TEXT NOT NULL,
   type TEXT NOT NULL,
   payload TEXT NOT NULL,
   created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_events_pair_cursor ON task_events(pair_id, cursor);

  CREATE TABLE IF NOT EXISTS interactions (
   interaction_id TEXT PRIMARY KEY,
   pair_id TEXT NOT NULL,
   task_id TEXT NOT NULL,
   thread_id TEXT NOT NULL DEFAULT '',
   kind TEXT NOT NULL,
   interaction_type TEXT NOT NULL,
   title TEXT NOT NULL,
   summary_json TEXT NOT NULL,
   status TEXT NOT NULL,
   version INTEGER NOT NULL DEFAULT 1,
   created_at INTEGER NOT NULL,
   expires_at INTEGER NOT NULL,
   resolved_at INTEGER NOT NULL DEFAULT 0,
   client_action_id TEXT NOT NULL DEFAULT '',
   resolution_json TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS idx_inter_pair_status ON interactions(pair_id, status, created_at DESC);

  CREATE TABLE IF NOT EXISTS abort_actions (
   pair_id TEXT NOT NULL,
   action_id TEXT NOT NULL,
   abort_ref TEXT NOT NULL DEFAULT '',
   run_id TEXT NOT NULL DEFAULT '',
   thread_id TEXT NOT NULL DEFAULT '',
   run_source TEXT NOT NULL DEFAULT '',
   instance_id TEXT NOT NULL DEFAULT '',
   native_thread_id TEXT NOT NULL DEFAULT '',
   turn_id TEXT NOT NULL DEFAULT '',
   outcome TEXT NOT NULL,
   task_status TEXT NOT NULL DEFAULT '',
   confirmed INTEGER NOT NULL DEFAULT 0,
   reason TEXT NOT NULL DEFAULT '',
   created_at INTEGER NOT NULL,
   updated_at INTEGER NOT NULL,
   expires_at INTEGER NOT NULL,
   PRIMARY KEY (pair_id, action_id)
  );
  CREATE INDEX IF NOT EXISTS idx_abort_actions_exp ON abort_actions(expires_at);
 `)

 const generation=genId(8)
 const listeners=new Set()
 let isClosed=false

 const inTx=fn=>{
  if(isClosed)return null
  db.exec('BEGIN IMMEDIATE')
  try{
   const out=fn()
   db.exec('COMMIT')
   return out
  }catch(e){
   try{db.exec('ROLLBACK')}catch{}
   throw e
  }
 }

 const notify=events=>{
  for(const ev of events){
   for(const fn of listeners)try{fn(ev)}catch{}
  }
 }

 const appendEvent=(pairId,taskId,type,payload)=>{
  const now=Date.now()
  const serialized=JSON.stringify(payload)
  const info=db.prepare(
   'INSERT INTO task_events (generation, pair_id, task_id, type, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(generation,pairId,taskId,type,serialized,now)
  const cursor=Number(info.lastInsertRowid)
  return {cursor,generation,pairId,taskId,type,payload,createdAt:now}
 }

 // Boot recovery: mark any in-flight tasks as 'verify' and pending interactions as 'invalidated'.
 const bootEvents=inTx(()=>{
  const now=Date.now()
  db.prepare('INSERT OR REPLACE INTO meta(key,value) VALUES(?,?)').run('schema_version','1')
  db.prepare('INSERT OR REPLACE INTO meta(key,value) VALUES(?,?)').run('generation',generation)
  const emitted=[]
  const stuck=db.prepare(
   "SELECT * FROM runs WHERE status IN ('accepted','running','waiting_approval','waiting_input','aborting')"
  ).all()
  for(const r of stuck){
   const nextVer=(r.status_version||1)+1
   db.prepare(
    "UPDATE runs SET status='verify', status_version=?, latest_action=?, error_code='restarted', updated_at=? WHERE task_id=?"
   ).run(nextVer,'服务已重启，请核对原会话结果',now,r.task_id)
   const updated=rowToTask(db.prepare('SELECT * FROM runs WHERE task_id=?').get(r.task_id))
   emitted.push(appendEvent(r.pair_id,r.task_id,'task_verify',{task:updated}))
  }
  const staleInters=db.prepare("SELECT * FROM interactions WHERE status IN ('pending','resolving')").all()
  for(const inter of staleInters){
   const nextVer=(inter.version||1)+1
   const nextSt=inter.status==='resolving'?'verify':'invalidated'
   let resJson=inter.resolution_json
   if(inter.status==='resolving'){
    let prev={}
    try{if(inter.resolution_json)prev=JSON.parse(inter.resolution_json)}catch{}
    resJson=JSON.stringify(sanitizeResolutionForStore({...prev,delivery:'uncertain',reason:'restarted'}))
   }
   db.prepare(
    "UPDATE interactions SET status=?, version=?, resolved_at=?, resolution_json=? WHERE interaction_id=?"
   ).run(nextSt,nextVer,now,resJson,inter.interaction_id)
   const updated=rowToInteraction(db.prepare('SELECT * FROM interactions WHERE interaction_id=?').get(inter.interaction_id))
   emitted.push(appendEvent(inter.pair_id,inter.task_id,'interaction_resolved',{interaction:updated}))
  }
  // S1 migration: scrub any legacy raw answers from interactions & task_events persisted by 0.6.0
  const legacyInters=db.prepare("SELECT interaction_id, resolution_json FROM interactions WHERE resolution_json LIKE '%\"answers\"%'").all()
  for(const li of legacyInters){
   try{
    const clean=sanitizeResolutionForStore(JSON.parse(li.resolution_json))
    db.prepare('UPDATE interactions SET resolution_json=? WHERE interaction_id=?').run(clean?JSON.stringify(clean):'',li.interaction_id)
   }catch{
    db.prepare("UPDATE interactions SET resolution_json='' WHERE interaction_id=?").run(li.interaction_id)
   }
  }
  const legacyEvs=db.prepare("SELECT cursor, payload FROM task_events WHERE payload LIKE '%\"answers\"%'").all()
  for(const le of legacyEvs){
   try{
    const p=JSON.parse(le.payload)
    if(p?.interaction?.resolution)p.interaction.resolution=sanitizeResolutionForStore(p.interaction.resolution)
    db.prepare('UPDATE task_events SET payload=? WHERE cursor=?').run(JSON.stringify(p),le.cursor)
   }catch{}
  }
  // N1 migration: scrub any legacy unsanitized approval summaries containing sensitive key/value pairs
  const allInters=db.prepare('SELECT interaction_id, summary_json FROM interactions').all()
  for(const row of allInters){
   try{
    const parsed=JSON.parse(row.summary_json||'{}')
    const cleaned=sanitizeSummaryForStore(parsed)
    const nextStr=JSON.stringify(cleaned)
    if(nextStr!==row.summary_json){
     db.prepare('UPDATE interactions SET summary_json=? WHERE interaction_id=?').run(nextStr,row.interaction_id)
    }
   }catch{}
  }
  const interEvs=db.prepare("SELECT cursor, payload FROM task_events WHERE type IN ('interaction_created','interaction_resolved')").all()
  for(const evRow of interEvs){
   try{
    const p=JSON.parse(evRow.payload||'{}')
    if(p?.interaction?.summary){
     const cleaned=sanitizeSummaryForStore(p.interaction.summary)
     const before=evRow.payload
     p.interaction.summary=cleaned
     const after=JSON.stringify(p)
     if(after!==before){
      db.prepare('UPDATE task_events SET payload=? WHERE cursor=?').run(after,evRow.cursor)
     }
    }
   }catch{}
  }
  return emitted
 })
 // Boot events have no live subscribers yet, but are persisted in task_events.
 void bootEvents

 function currentCursor(){
  const r=db.prepare('SELECT COALESCE(MAX(cursor), 0) AS c FROM task_events').get()
  return Number(r?.c||0)
 }

 function minCursor(){
  const r=db.prepare('SELECT COALESCE(MIN(cursor), 0) AS c FROM task_events').get()
  return Number(r?.c||0)
 }

 function registerRequest({
  taskId,pairId,clientRequestId='',requestHash='',kind,threadId='',title='',
  workspace='',projectId='',modelRequested='',effortRequested='',source='agenthub'
 }){
  const res=inTx(()=>{
   if(clientRequestId){
    const existing=db.prepare(
     'SELECT * FROM runs WHERE pair_id=? AND client_request_id=?'
    ).get(pairId,clientRequestId)
    if(existing){
     if(existing.request_hash&&requestHash&&existing.request_hash!==requestHash){
      return {conflict:true,task:rowToTask(existing),events:[]}
     }
     return {duplicate:true,task:rowToTask(existing),events:[]}
    }
   }
   const now=Date.now()
   const id=taskId||genId(12)
   db.prepare(`
    INSERT INTO runs (
     task_id, pair_id, client_request_id, request_hash, kind, thread_id, title,
     workspace, project_id, model_requested, model_confirmed, effort_requested, effort_confirmed,
     status, status_version, latest_action, error_code, error_detail, source, started_at, updated_at, finished_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, '', 'accepted', 1, '已受理，准备执行', '', '', ?, ?, ?, 0)
   `).run(
    id,pairId,clientRequestId||null,requestHash||'',kind,threadId||'',
    String(title||'').slice(0,120),String(workspace||'').slice(0,120),String(projectId||'').slice(0,80),
    String(modelRequested||'').slice(0,180),String(effortRequested||'').slice(0,32),
    source||'agenthub',now,now
   )
   const task=rowToTask(db.prepare('SELECT * FROM runs WHERE task_id=?').get(id))
   const ev=appendEvent(pairId,id,'task_created',{task})
   return {duplicate:false,conflict:false,task,events:[ev]}
  })
  notify(res.events)
  return {duplicate:!!res.duplicate,conflict:!!res.conflict,task:res.task}
 }

 function updateTask(taskId,patch={},eventType='task_updated'){
  if(isClosed)return null
  const res=inTx(()=>{
   const cur=db.prepare('SELECT * FROM runs WHERE task_id=?').get(taskId)
   if(!cur)return {task:null,events:[]}
   const now=Date.now()
   const nextStatus=patch.status??cur.status
   const nextVer=(cur.status_version||1)+1
   const finishedAt=patch.finishedAt!==undefined
    ?patch.finishedAt
    :(TERMINAL_STATUSES.has(nextStatus)&&!cur.finished_at?now:cur.finished_at)
   db.prepare(`
    UPDATE runs SET
     thread_id=?, title=?, workspace=?, project_id=?,
     model_confirmed=?, effort_confirmed=?,
     status=?, status_version=?, latest_action=?,
     error_code=?, error_detail=?, updated_at=?, finished_at=?
    WHERE task_id=?
   `).run(
    patch.threadId!==undefined?String(patch.threadId):cur.thread_id,
    patch.title!==undefined?String(patch.title).slice(0,120):cur.title,
    patch.workspace!==undefined?String(patch.workspace).slice(0,120):cur.workspace,
    patch.projectId!==undefined?String(patch.projectId).slice(0,80):cur.project_id,
    patch.modelConfirmed!==undefined?String(patch.modelConfirmed).slice(0,180):cur.model_confirmed,
    patch.effortConfirmed!==undefined?String(patch.effortConfirmed).slice(0,32):cur.effort_confirmed,
    nextStatus,
    nextVer,
    patch.latestAction!==undefined?String(patch.latestAction).slice(0,160):cur.latest_action,
    patch.errorCode!==undefined?String(patch.errorCode).slice(0,48):cur.error_code,
    patch.errorDetail!==undefined?redactText(patch.errorDetail,240):cur.error_detail,
    now,
    finishedAt,
    taskId
   )
   const task=rowToTask(db.prepare('SELECT * FROM runs WHERE task_id=?').get(taskId))
   const evType=eventType||(TERMINAL_STATUSES.has(nextStatus)?'task_finished':'task_updated')
   const ev=appendEvent(cur.pair_id,taskId,evType,{task})
   return {task,events:[ev]}
  })
  notify(res.events)
  return res.task
 }

 function createInteraction({
  interactionId,pairId,taskId,threadId='',kind,type,title,summary,ttlMs=DEFAULT_INTERACTION_TTL_MS,expiresAt:explicitExpiresAt=null
 }){
  const res=inTx(()=>{
   const now=Date.now()
   const id=interactionId||('int_'+genId(10))
   const expiresAt=computeInteractionDeadline({ttlMs,expiresAt:explicitExpiresAt,now})
   const alreadyExpired=expiresAt<=now
   const cleanSummary=sanitizeSummaryForStore(summary||{})
   const initStatus=alreadyExpired?'expired':'pending'
   const initResolvedAt=alreadyExpired?now:0
   const initResJson=alreadyExpired?JSON.stringify({reason:'timeout'}):''
   db.prepare(`
    INSERT INTO interactions (
     interaction_id, pair_id, task_id, thread_id, kind, interaction_type, title,
     summary_json, status, version, created_at, expires_at, resolved_at, client_action_id, resolution_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, '', ?)
   `).run(
    id,pairId,taskId,threadId||'',kind,type,String(title||'需要确认').slice(0,120),
    JSON.stringify(cleanSummary),initStatus,now,expiresAt,initResolvedAt,initResJson
   )
   let updatedTask=null
   if(!alreadyExpired){
    const taskRow=db.prepare('SELECT * FROM runs WHERE task_id=?').get(taskId)
    if(taskRow&&ACTIVE_STATUSES.has(taskRow.status)){
     const nextSt=type==='user_input'?'waiting_input':'waiting_approval'
     const nextAction=type==='user_input'?'等待你的回答':'等待你审批确认'
     db.prepare('UPDATE runs SET status=?, status_version=?, latest_action=?, updated_at=? WHERE task_id=?')
      .run(nextSt,(taskRow.status_version||1)+1,nextAction,now,taskId)
     updatedTask=rowToTask(db.prepare('SELECT * FROM runs WHERE task_id=?').get(taskId))
    }
   }
   const interaction=rowToInteraction(db.prepare('SELECT * FROM interactions WHERE interaction_id=?').get(id))
   const ev=appendEvent(pairId,taskId,alreadyExpired?'interaction_resolved':'interaction_created',{interaction,...(updatedTask?{task:updatedTask}:{})})
   return {interaction,events:[ev]}
  })
  notify(res.events)
  return res.interaction
 }

 // Issue A: Atomically claim a single-use decision BEFORE delivering to the target tool,
 // separating "user decision received" from "tool delivery confirmed".
 function claimInteraction({
  interactionId,pairId,taskId='',expectedVersion=0,clientActionId='',resolution=null
 }){
  if(isClosed)return {outcome:'closed',interaction:null}
  const res=inTx(()=>{
   const row=db.prepare('SELECT * FROM interactions WHERE interaction_id=?').get(interactionId)
   if(!row)return {outcome:'missing',interaction:null,events:[]}
   if(pairId&&row.pair_id!==pairId)return {outcome:'forbidden',interaction:null,events:[]}
   if(taskId&&row.task_id!==taskId)return {outcome:'mismatch',interaction:null,events:[]}
   if(clientActionId&&row.client_action_id&&row.client_action_id===clientActionId){
    return {outcome:'idempotent',interaction:rowToInteraction(row),events:[]}
   }
   if(row.status==='expired'){
    return {outcome:'expired',interaction:rowToInteraction(row),events:[]}
   }
   if(row.status!=='pending'){
    return {outcome:'already_resolved',interaction:rowToInteraction(row),events:[]}
   }
   const now=Date.now()
   if(row.expires_at<=now){
    const nv=(row.version||1)+1
    db.prepare("UPDATE interactions SET status='expired', version=?, resolved_at=? WHERE interaction_id=?")
     .run(nv,now,interactionId)
    const inter=rowToInteraction(db.prepare('SELECT * FROM interactions WHERE interaction_id=?').get(interactionId))
    const ev=appendEvent(row.pair_id,row.task_id,'interaction_resolved',{interaction:inter})
    return {outcome:'expired',interaction:inter,events:[ev]}
   }
   if(expectedVersion&&row.version!==expectedVersion){
    return {outcome:'conflict',interaction:rowToInteraction(row),events:[]}
   }
   const nv=(row.version||1)+1
   const safeRes=sanitizeResolutionForStore(resolution)
   db.prepare(`
    UPDATE interactions SET status='resolving', version=?, client_action_id=?, resolution_json=?
    WHERE interaction_id=?
   `).run(nv,clientActionId||'',safeRes?JSON.stringify(safeRes):'',interactionId)
   const inter=rowToInteraction(db.prepare('SELECT * FROM interactions WHERE interaction_id=?').get(interactionId))
   return {outcome:'ok',interaction:inter,events:[]}
  })
  notify(res.events)
  return {outcome:res.outcome,interaction:res.interaction}
 }

 function finalizeInteraction({
  interactionId,pairId,nextStatus,resolution=null,forceSystem=false
 }){
  if(isClosed)return {outcome:'closed',interaction:null}
  const res=inTx(()=>{
   const row=db.prepare('SELECT * FROM interactions WHERE interaction_id=?').get(interactionId)
   if(!row)return {outcome:'missing',interaction:null,events:[]}
   if(!forceSystem&&pairId&&row.pair_id!==pairId)return {outcome:'forbidden',interaction:null,events:[]}
   if(row.status!=='resolving'&&!(forceSystem&&row.status==='pending')){
    return {outcome:'already_resolved',interaction:rowToInteraction(row),events:[]}
   }
   const now=Date.now()
   const nv=(row.version||1)+1
   const safeRes=sanitizeResolutionForStore(resolution)
   db.prepare(`
    UPDATE interactions SET status=?, version=?, resolved_at=?, resolution_json=?
    WHERE interaction_id=?
   `).run(nextStatus,nv,now,safeRes?JSON.stringify(safeRes):row.resolution_json||'',interactionId)
   const taskRow=db.prepare('SELECT * FROM runs WHERE task_id=?').get(row.task_id)
   let updatedTask=null
   if(taskRow&&(taskRow.status==='waiting_approval'||taskRow.status==='waiting_input')){
    const otherPending=db.prepare(
     "SELECT interaction_type FROM interactions WHERE task_id=? AND status='pending' ORDER BY created_at ASC LIMIT 1"
    ).get(row.task_id)
    const nextTaskStatus=otherPending?(otherPending.interaction_type==='user_input'?'waiting_input':'waiting_approval'):'running'
    const act=otherPending
     ?(otherPending.interaction_type==='user_input'?'等待你的回答':'等待你审批确认')
     :nextStatus==='approved'?'已批准，继续执行…'
     :nextStatus==='answered'?'已提交回答，继续执行…'
     :nextStatus==='declined'?'已拒绝授权，继续处理…'
     :nextStatus==='verify'?'交互回写未确认送达，请查看原会话核对'
     :'交互已结束'
    db.prepare("UPDATE runs SET status=?, status_version=?, latest_action=?, updated_at=? WHERE task_id=?")
     .run(nextTaskStatus,(taskRow.status_version||1)+1,act,now,row.task_id)
    updatedTask=rowToTask(db.prepare('SELECT * FROM runs WHERE task_id=?').get(row.task_id))
   }
   const inter=rowToInteraction(db.prepare('SELECT * FROM interactions WHERE interaction_id=?').get(interactionId))
   const ev=appendEvent(row.pair_id,row.task_id,'interaction_resolved',{interaction:inter,task:updatedTask})
   return {outcome:'ok',interaction:inter,events:[ev]}
  })
  notify(res.events)
  return {outcome:res.outcome,interaction:res.interaction}
 }

 function ackInteraction({interactionId,pairId,taskId='',expectedVersion=0}){
  if(isClosed)return {outcome:'closed',interaction:null,task:null}
  const res=inTx(()=>{
   const row=db.prepare('SELECT * FROM interactions WHERE interaction_id=?').get(interactionId)
   if(!row)return {outcome:'missing',interaction:null,task:null,events:[]}
   if(pairId&&row.pair_id!==pairId)return {outcome:'forbidden',interaction:null,task:null,events:[]}
   if(taskId&&row.task_id!==taskId)return {outcome:'mismatch',interaction:null,task:null,events:[]}
   if(row.status==='acknowledged'){
    const taskRow=db.prepare('SELECT * FROM runs WHERE task_id=?').get(row.task_id)
    return {outcome:'idempotent',interaction:rowToInteraction(row),task:rowToTask(taskRow),events:[]}
   }
   if(row.status!=='verify')return {outcome:'already_resolved',interaction:rowToInteraction(row),task:null,events:[]}
   if(expectedVersion&&row.version!==expectedVersion)return {outcome:'conflict',interaction:rowToInteraction(row),task:null,events:[]}
   const now=Date.now()
   const nv=(row.version||1)+1
   db.prepare("UPDATE interactions SET status='acknowledged', version=?, resolved_at=? WHERE interaction_id=?")
    .run(nv,now,interactionId)
   const inter=rowToInteraction(db.prepare('SELECT * FROM interactions WHERE interaction_id=?').get(interactionId))
   // Spec 3: Only for tasks in 'verify' specifically due to interaction delivery uncertainty,
   // exit the pending-verify list once the LAST verify/resolving interaction is acknowledged —
   // preserving historical fact and NEVER marking the task as 'succeeded'!
   let updatedTask=null
   const taskRow=db.prepare('SELECT * FROM runs WHERE task_id=?').get(row.task_id)
   if(taskRow&&taskRow.status==='verify'&&taskRow.error_code==='interaction_delivery_uncertain'){
    const remaining=db.prepare(
     "SELECT COUNT(*) AS c FROM interactions WHERE task_id=? AND status IN ('verify','resolving')"
    ).get(row.task_id)?.c||0
    if(remaining===0){
     db.prepare(
      "UPDATE runs SET status='acknowledged', status_version=?, latest_action=?, updated_at=?, finished_at=? WHERE task_id=?"
     ).run(
      (taskRow.status_version||1)+1,
      '交互回写未确认送达（已核对）',
      now,
      taskRow.finished_at||now,
      row.task_id
     )
     updatedTask=rowToTask(db.prepare('SELECT * FROM runs WHERE task_id=?').get(row.task_id))
    }
   }
   const ev=appendEvent(row.pair_id,row.task_id,'interaction_resolved',{interaction:inter,...(updatedTask?{task:updatedTask}:{})})
   return {outcome:'ok',interaction:inter,task:updatedTask,events:[ev]}
  })
  notify(res.events)
  return {outcome:res.outcome,interaction:res.interaction,task:res.task||null}
 }

 // Spec 1 + Spec 3: Atomically finalize a completed run that experienced interaction delivery failure/uncertainty.
 // If ALL failed/uncertain interactions were already acknowledged before run end (and none remain unsettled),
 // exit verify as 'acknowledged' (NEVER 'succeeded'); otherwise end in 'verify'.
 function finishUncertainInteractionTask(taskId,{finishedAt=Date.now(),hasUnsettledDelivery=false}={}){
  if(isClosed)return null
  const res=inTx(()=>{
   const cur=db.prepare('SELECT * FROM runs WHERE task_id=?').get(taskId)
   if(!cur)return {task:null,events:[]}
   const now=Date.now()
   const unacked=db.prepare(
    "SELECT COUNT(*) AS c FROM interactions WHERE task_id=? AND status IN ('verify','resolving')"
   ).get(taskId)?.c||0
   const acked=db.prepare(
    "SELECT COUNT(*) AS c FROM interactions WHERE task_id=? AND status='acknowledged'"
   ).get(taskId)?.c||0
   const allAcked=!hasUnsettledDelivery&&unacked===0&&acked>0
   const nextStatus=allAcked?'acknowledged':'verify'
   const latestAction=allAcked?'交互回写未确认送达（已核对）':'交互回写未确认送达，请查看原会话核对'
   const nextVer=(cur.status_version||1)+1
   db.prepare(
    "UPDATE runs SET status=?, status_version=?, latest_action=?, error_code='interaction_delivery_uncertain', updated_at=?, finished_at=? WHERE task_id=?"
   ).run(nextStatus,nextVer,latestAction,now,finishedAt||now,taskId)
   const task=rowToTask(db.prepare('SELECT * FROM runs WHERE task_id=?').get(taskId))
   const ev=appendEvent(cur.pair_id,taskId,allAcked?'task_finished':'task_verify',{task})
   return {task,events:[ev]}
  })
  notify(res.events)
  return res.task
 }

 function resolveInteraction({
  interactionId,pairId,taskId='',expectedVersion=0,nextStatus,clientActionId='',resolution=null,forceSystem=false
 }){
  if(isClosed)return {outcome:'closed',interaction:null}
  const res=inTx(()=>{
   const row=db.prepare('SELECT * FROM interactions WHERE interaction_id=?').get(interactionId)
   if(!row)return {outcome:'missing',interaction:null,events:[]}
   if(!forceSystem&&pairId&&row.pair_id!==pairId)return {outcome:'forbidden',interaction:null,events:[]}
   if(taskId&&row.task_id!==taskId)return {outcome:'mismatch',interaction:null,events:[]}
   if(clientActionId&&row.client_action_id&&row.client_action_id===clientActionId){
    return {outcome:'idempotent',interaction:rowToInteraction(row),events:[]}
   }
   if(row.status==='expired'){
    return {outcome:'expired',interaction:rowToInteraction(row),events:[]}
   }
   if(row.status!=='pending'){
    return {outcome:'already_resolved',interaction:rowToInteraction(row),events:[]}
   }
   const now=Date.now()
   if(!forceSystem&&row.expires_at<=now){
    const nv=(row.version||1)+1
    db.prepare("UPDATE interactions SET status='expired', version=?, resolved_at=? WHERE interaction_id=?")
     .run(nv,now,interactionId)
    const inter=rowToInteraction(db.prepare('SELECT * FROM interactions WHERE interaction_id=?').get(interactionId))
    const ev=appendEvent(row.pair_id,row.task_id,'interaction_resolved',{interaction:inter})
    return {outcome:'expired',interaction:inter,events:[ev]}
   }
   if(expectedVersion&&row.version!==expectedVersion){
    return {outcome:'conflict',interaction:rowToInteraction(row),events:[]}
   }
   const nv=(row.version||1)+1
   const safeRes=sanitizeResolutionForStore(resolution)
   db.prepare(`
    UPDATE interactions SET status=?, version=?, resolved_at=?, client_action_id=?, resolution_json=?
    WHERE interaction_id=?
   `).run(nextStatus,nv,now,clientActionId||'',safeRes?JSON.stringify(safeRes):'',interactionId)
   const taskRow=db.prepare('SELECT * FROM runs WHERE task_id=?').get(row.task_id)
   let updatedTask=null
   if(taskRow&&(taskRow.status==='waiting_approval'||taskRow.status==='waiting_input')){
    const act=nextStatus==='approved'?'已批准，继续执行…':nextStatus==='answered'?'已提交回答，继续执行…':nextStatus==='declined'?'已拒绝授权，继续处理…':'交互已结束'
    db.prepare("UPDATE runs SET status='running', status_version=?, latest_action=?, updated_at=? WHERE task_id=?")
     .run((taskRow.status_version||1)+1,act,now,row.task_id)
    updatedTask=rowToTask(db.prepare('SELECT * FROM runs WHERE task_id=?').get(row.task_id))
   }
   const inter=rowToInteraction(db.prepare('SELECT * FROM interactions WHERE interaction_id=?').get(interactionId))
   const ev=appendEvent(row.pair_id,row.task_id,'interaction_resolved',{interaction:inter,task:updatedTask})
   return {outcome:'ok',interaction:inter,events:[ev]}
  })
  notify(res.events)
  return {outcome:res.outcome,interaction:res.interaction}
 }

 function invalidatePairInteractions(pairId,reason='revoked'){
  if(isClosed)return 0
  const res=inTx(()=>{
   const now=Date.now()
   const pending=db.prepare("SELECT * FROM interactions WHERE pair_id=? AND status IN ('pending','resolving','verify')").all(pairId)
   const events=[]
   for(const row of pending){
    db.prepare("UPDATE interactions SET status='invalidated', version=?, resolved_at=?, resolution_json=? WHERE interaction_id=?")
     .run((row.version||1)+1,now,JSON.stringify({reason}),row.interaction_id)
    const inter=rowToInteraction(db.prepare('SELECT * FROM interactions WHERE interaction_id=?').get(row.interaction_id))
    events.push(appendEvent(row.pair_id,row.task_id,'interaction_resolved',{interaction:inter}))
   }
   return events
  })
  notify(res)
  return res.length
 }

 function getTask(taskId){
  return rowToTask(db.prepare('SELECT * FROM runs WHERE task_id=?').get(taskId))
 }

 function lookup({pairId,clientRequestId='',taskId=''}){
  if(taskId){
   const r=db.prepare('SELECT * FROM runs WHERE pair_id=? AND task_id=?').get(pairId,taskId)
   return rowToTask(r)
  }
  if(clientRequestId){
   const r=db.prepare('SELECT * FROM runs WHERE pair_id=? AND client_request_id=?').get(pairId,clientRequestId)
   return rowToTask(r)
  }
  return null
 }

 function getInteraction(interactionId){
  return rowToInteraction(db.prepare('SELECT * FROM interactions WHERE interaction_id=?').get(interactionId))
 }

function encodePageCursor(obj){
 return Buffer.from(JSON.stringify(obj),'utf8').toString('base64url')
}
function decodePageCursor(token,bucket){
 if(typeof token!=='string'||!token||token.length>512)return null
 try{
  const parsed=JSON.parse(Buffer.from(token,'base64url').toString('utf8'))
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return null
  if(typeof parsed.id!=='string'||!parsed.id||parsed.id.length>120)return null
  if(!Number.isSafeInteger(parsed.c)||parsed.c<0)return null
  if(bucket==='pending'){
   if(!Number.isSafeInteger(parsed.e)||parsed.e<0)return null
   return {e:parsed.e,c:parsed.c,id:parsed.id}
  }
  if(bucket==='verify'){
   if(!Number.isSafeInteger(parsed.r)||parsed.r<0)return null
   return {r:parsed.r,c:parsed.c,id:parsed.id}
  }
  return null
 }catch{
  return null
 }
}

 function expireOverdueInteractions(pairId,now){
  const overdue=db.prepare("SELECT interaction_id FROM interactions WHERE pair_id=? AND status='pending' AND expires_at<=?").all(pairId,now)
  for(const o of overdue){
   resolveInteraction({interactionId:o.interaction_id,pairId,nextStatus:'expired',forceSystem:true})
  }
 }

 function snapshot(pairId,{limit=50,pendingLimit=50,verifyLimit=50}={}){
  // Expire overdue pending interactions lazily so snapshots never present stale approvals.
  const now=Date.now()
  expireOverdueInteractions(pairId,now)
  const taskLim=Number.isInteger(limit)&&limit>0?Math.min(limit,100):50
  const pendLim=Number.isInteger(pendingLimit)&&pendingLimit>0?Math.min(pendingLimit,100):50
  const verLim=Number.isInteger(verifyLimit)&&verifyLimit>0?Math.min(verifyLimit,100):50

  // M0 (v0.6.8) + W3 (0.7.11): Capture active tasks, verify tasks, recent tasks, and interaction buckets separately!
  // Active running tasks are NEVER crowded out by 50+ newer verify rows.
  return inTx(()=>{
   const cur=currentCursor()
   const activeTotal=Number(db.prepare(
    "SELECT COUNT(*) AS cnt FROM runs WHERE pair_id=? AND status IN ('accepted','running','waiting_approval','waiting_input','aborting')"
   ).get(pairId)?.cnt||0)
   const verifyTaskTotal=Number(db.prepare(
    "SELECT COUNT(*) AS cnt FROM runs WHERE pair_id=? AND status='verify'"
   ).get(pairId)?.cnt||0)
   const activeCap=Math.max(taskLim,100)
   const runningRows=db.prepare(
    "SELECT * FROM runs WHERE pair_id=? AND status IN ('accepted','running','waiting_approval','waiting_input','aborting') ORDER BY updated_at DESC LIMIT ?"
   ).all(pairId,activeCap)
   const verifyTaskRows=db.prepare(
    "SELECT * FROM runs WHERE pair_id=? AND status='verify' ORDER BY updated_at DESC LIMIT ?"
   ).all(pairId,verLim)
   const recentRows=db.prepare(
    "SELECT * FROM runs WHERE pair_id=? AND status IN ('succeeded','failed','aborted','acknowledged') ORDER BY updated_at DESC LIMIT ?"
   ).all(pairId,Math.min(taskLim,30))

   const pendingTotal=Number(db.prepare(
    "SELECT COUNT(*) AS cnt FROM interactions WHERE pair_id=? AND status='pending' AND expires_at>?"
   ).get(pairId,now)?.cnt||0)
   const verifyTotal=Number(db.prepare(
    "SELECT COUNT(*) AS cnt FROM interactions WHERE pair_id=? AND status='verify'"
   ).get(pairId)?.cnt||0)

   const pendingRaw=db.prepare(`
    SELECT * FROM interactions
    WHERE pair_id=? AND status='pending' AND expires_at>?
    ORDER BY expires_at ASC, created_at ASC, interaction_id ASC
    LIMIT ?
   `).all(pairId,now,pendLim+1)
   const pendingHasMore=pendingRaw.length>pendLim
   const pendingSlice=pendingHasMore?pendingRaw.slice(0,pendLim):pendingRaw
   const pendingLast=pendingSlice.at(-1)
   const pendingNextCursor=pendingHasMore&&pendingLast
    ?encodePageCursor({e:pendingLast.expires_at,c:pendingLast.created_at,id:pendingLast.interaction_id})
    :null

   const verifyRaw=db.prepare(`
    SELECT * FROM interactions
    WHERE pair_id=? AND status='verify'
    ORDER BY resolved_at DESC, created_at DESC, interaction_id DESC
    LIMIT ?
   `).all(pairId,verLim+1)
   const verifyHasMore=verifyRaw.length>verLim
   const verifySlice=verifyHasMore?verifyRaw.slice(0,verLim):verifyRaw
   const verifyLast=verifySlice.at(-1)
   const verifyNextCursor=verifyHasMore&&verifyLast
    ?encodePageCursor({r:verifyLast.resolved_at||0,c:verifyLast.created_at,id:verifyLast.interaction_id})
    :null

   const pendingItems=pendingSlice.map(rowToInteraction)
   const verifyItems=verifySlice.map(rowToInteraction)
   // Legacy clients (<=0.6.7) read flat `interactions`: prioritize active pending first, fill remaining slots with verify.
   const legacyLimit=Math.max(50,taskLim,pendLim)
   const verifyFill=Math.max(0,legacyLimit-pendingItems.length)
   const combinedInteractions=[...pendingItems,...verifyItems.slice(0,verifyFill)]

   return {
    generation,
    cursor:cur,
    tasks:[...runningRows,...verifyTaskRows,...recentRows].map(rowToTask),
    taskMeta:{
     snapshotCursor:cur,
     activeTotal,
     activeReturned:runningRows.length,
     activeComplete:runningRows.length>=activeTotal,
     verifyTotal:verifyTaskTotal,
     verifyReturned:verifyTaskRows.length,
     verifyComplete:verifyTaskRows.length>=verifyTaskTotal
    },
    interactions:combinedInteractions,
    pendingInteractions:pendingItems,
    verifyInteractions:verifyItems,
    interactionMeta:{
     snapshotCursor:cur,
     pendingTotal,
     verifyTotal,
     pendingReturned:pendingItems.length,
     verifyReturned:verifyItems.length,
     pendingHasMore,
     verifyHasMore,
     pendingNextCursor,
     verifyNextCursor,
     pendingComplete:!pendingHasMore,
     verifyComplete:!verifyHasMore,
     complete:!pendingHasMore&&!verifyHasMore,
     legacyLimit
    }
   }
  })
 }

 // M0 (v0.6.8): Fetch subsequent interaction pages pinned to the initial snapshot's generation & cursor watermark.
 function snapshotInteractionsPage(pairId,{
  snapshotGeneration='',snapshotCursor=0,bucket='',cursorToken='',limit=50
 }={}){
  if(bucket!=='pending'&&bucket!=='verify')return {invalid:true}
  if(!Number.isSafeInteger(snapshotCursor)||snapshotCursor<0)return {invalid:true}
  const keyset=cursorToken?decodePageCursor(cursorToken,bucket):null
  if(cursorToken&&!keyset)return {invalid:true}
  const pageLim=Number.isInteger(limit)&&limit>0?Math.min(limit,100):50

  const now=Date.now()
  expireOverdueInteractions(pairId,now)

  return inTx(()=>{
   const cur=currentCursor()
   const floor=minCursor()
   if(!snapshotGeneration||snapshotGeneration!==generation){
    return {snapshotExpired:true,reason:'generation_changed',generation,cursor:cur,bucket,items:[]}
   }
   if(snapshotCursor>cur){
    return {snapshotExpired:true,reason:'cursor_ahead',generation,cursor:cur,bucket,items:[]}
   }
   if(snapshotCursor>0&&floor>0&&snapshotCursor<floor-1){
    return {snapshotExpired:true,reason:'cursor_pruned',generation,cursor:cur,bucket,items:[]}
   }

   if(bucket==='pending'){
    const total=Number(db.prepare(
     "SELECT COUNT(*) AS cnt FROM interactions WHERE pair_id=? AND status='pending' AND expires_at>?"
    ).get(pairId,now)?.cnt||0)
    const raw=keyset
     ?db.prepare(`
      SELECT * FROM interactions
      WHERE pair_id=? AND status='pending' AND expires_at>?
        AND (expires_at>? OR (expires_at=? AND created_at>?) OR (expires_at=? AND created_at=? AND interaction_id>?))
      ORDER BY expires_at ASC, created_at ASC, interaction_id ASC
      LIMIT ?
     `).all(pairId,now,keyset.e,keyset.e,keyset.c,keyset.e,keyset.c,keyset.id,pageLim+1)
     :db.prepare(`
      SELECT * FROM interactions
      WHERE pair_id=? AND status='pending' AND expires_at>?
      ORDER BY expires_at ASC, created_at ASC, interaction_id ASC
      LIMIT ?
     `).all(pairId,now,pageLim+1)
    const hasMore=raw.length>pageLim
    const slice=hasMore?raw.slice(0,pageLim):raw
    const last=slice.at(-1)
    const nextCursor=hasMore&&last?encodePageCursor({e:last.expires_at,c:last.created_at,id:last.interaction_id}):null
    return {
     snapshotExpired:false,
     generation,
     snapshotCursor,
     cursor:cur,
     bucket:'pending',
     items:slice.map(rowToInteraction),
     hasMore,
     nextCursor,
     total
    }
   }

   const total=Number(db.prepare(
    "SELECT COUNT(*) AS cnt FROM interactions WHERE pair_id=? AND status='verify'"
   ).get(pairId)?.cnt||0)
   const raw=keyset
    ?db.prepare(`
     SELECT * FROM interactions
     WHERE pair_id=? AND status='verify'
       AND (resolved_at<? OR (resolved_at=? AND created_at<?) OR (resolved_at=? AND created_at=? AND interaction_id<?))
     ORDER BY resolved_at DESC, created_at DESC, interaction_id DESC
     LIMIT ?
    `).all(pairId,keyset.r,keyset.r,keyset.c,keyset.r,keyset.c,keyset.id,pageLim+1)
    :db.prepare(`
     SELECT * FROM interactions
     WHERE pair_id=? AND status='verify'
     ORDER BY resolved_at DESC, created_at DESC, interaction_id DESC
     LIMIT ?
    `).all(pairId,pageLim+1)
   const hasMore=raw.length>pageLim
   const slice=hasMore?raw.slice(0,pageLim):raw
   const last=slice.at(-1)
   const nextCursor=hasMore&&last?encodePageCursor({r:last.resolved_at||0,c:last.created_at,id:last.interaction_id}):null
   return {
    snapshotExpired:false,
    generation,
    snapshotCursor,
    cursor:cur,
    bucket:'verify',
    items:slice.map(rowToInteraction),
    hasMore,
    nextCursor,
    total
   }
  })
 }

 function eventsSince(pairId,clientGeneration,afterCursor,maxEvents=2000){
  const cur=currentCursor()
  const floor=minCursor()
  if(clientGeneration&&clientGeneration!==generation){
   return {expired:true,reason:'generation_changed',generation,cursor:cur,events:[]}
  }
  if(afterCursor>0&&floor>0&&afterCursor<floor-1){
   return {expired:true,reason:'cursor_pruned',generation,cursor:cur,events:[]}
  }
  if(afterCursor>cur){
   return {expired:true,reason:'cursor_ahead',generation,cursor:cur,events:[]}
  }
  // Paginate up to fixed watermark `cur` so >400 backlog events NEVER silently drop terminal states (S3).
  const out=[]
  let pageCursor=afterCursor
  const pageSize=400
  while(pageCursor<cur){
   const rows=db.prepare(
    'SELECT * FROM task_events WHERE pair_id=? AND cursor>? AND cursor<=? ORDER BY cursor ASC LIMIT ?'
   ).all(pairId,pageCursor,cur,pageSize)
   if(!rows.length)break
   for(const r of rows){
    out.push({
     cursor:r.cursor,
     generation:r.generation,
     pairId:r.pair_id,
     taskId:r.task_id,
     type:r.type,
     payload:JSON.parse(r.payload),
     createdAt:r.created_at
    })
    pageCursor=r.cursor
    if(out.length>maxEvents){
     return {expired:true,reason:'backlog_too_large',generation,cursor:cur,events:[]}
    }
   }
   if(rows.length<pageSize)break
  }
  return {
   expired:false,
   generation,
   cursor:cur,
   events:out
  }
 }

 function saveAbortAction(rec){
  if(!rec?.pairId||!rec?.actionId)return null
  const now=Number(rec.updatedAt)||Date.now()
  const created=Number(rec.createdAt)||now
  const expires=Number(rec.expiresAt)||(now+24*3600*1000)
  return inTx(()=>{
   db.prepare(`
    INSERT INTO abort_actions (
     pair_id, action_id, abort_ref, run_id, thread_id, run_source,
     instance_id, native_thread_id, turn_id, outcome, task_status,
     confirmed, reason, created_at, updated_at, expires_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(pair_id, action_id) DO UPDATE SET
     outcome=excluded.outcome,
     task_status=excluded.task_status,
     confirmed=excluded.confirmed,
     reason=excluded.reason,
     updated_at=excluded.updated_at,
     expires_at=excluded.expires_at
   `).run(
    String(rec.pairId),String(rec.actionId),String(rec.abortRef||''),
    String(rec.runId||''),String(rec.threadId||''),String(rec.runSource||''),
    String(rec.instanceId||''),String(rec.nativeThreadId||''),String(rec.turnId||''),
    String(rec.outcome||'unconfirmed'),String(rec.taskStatus||''),
    rec.confirmed?1:0,String(rec.reason||''),created,now,expires
   )
   return {
    pairId:String(rec.pairId),actionId:String(rec.actionId),abortRef:String(rec.abortRef||''),
    runId:String(rec.runId||''),threadId:String(rec.threadId||''),runSource:String(rec.runSource||''),
    instanceId:String(rec.instanceId||''),nativeThreadId:String(rec.nativeThreadId||''),turnId:String(rec.turnId||''),
    outcome:String(rec.outcome||'unconfirmed'),taskStatus:String(rec.taskStatus||''),
    confirmed:!!rec.confirmed,reason:String(rec.reason||''),createdAt:created,updatedAt:now,expiresAt:expires
   }
  })
 }

 function getAbortAction(pairId,actionId,now=Date.now(),{includeExpired=false}={}){
  if(!pairId||!actionId||isClosed)return null
  const r=db.prepare('SELECT * FROM abort_actions WHERE pair_id=? AND action_id=?').get(String(pairId),String(actionId))
  if(!r)return null
  if(!includeExpired&&Number(r.expires_at)>0&&Number(r.expires_at)<=now)return null
  return {
   pairId:r.pair_id,
   actionId:r.action_id,
   abortRef:r.abort_ref||'',
   runId:r.run_id||'',
   threadId:r.thread_id||'',
   runSource:r.run_source||'',
   instanceId:r.instance_id||'',
   nativeThreadId:r.native_thread_id||'',
   turnId:r.turn_id||'',
   outcome:r.outcome||'unconfirmed',
   taskStatus:r.task_status||'',
   confirmed:!!r.confirmed,
   reason:r.reason||'',
   createdAt:Number(r.created_at)||0,
   updatedAt:Number(r.updated_at)||0,
   expiresAt:Number(r.expires_at)||0
  }
 }

 function deleteAbortActionsForPair(pairId){
  if(!pairId)return
  inTx(()=>{
   db.prepare('DELETE FROM abort_actions WHERE pair_id=?').run(String(pairId))
  })
 }

 function prune(){
  const now=Date.now()
  inTx(()=>{
   db.prepare('DELETE FROM task_events WHERE created_at<?').run(now-MAX_EVENT_AGE_MS)
   db.prepare("DELETE FROM runs WHERE status IN ('succeeded','failed','aborted','acknowledged') AND updated_at<?").run(now-MAX_TASK_AGE_MS)
   db.prepare("DELETE FROM interactions WHERE status<>'pending' AND created_at<?").run(now-MAX_TASK_AGE_MS)
   // T3 (0.7.11): Retain action target fingerprints for MAX_TASK_AGE_MS (30d) so expired actionIds cannot be reused on a new target!
   db.prepare('DELETE FROM abort_actions WHERE created_at<?').run(now-MAX_TASK_AGE_MS)
  })
 }

 const pruneTimer=setInterval(()=>{try{prune()}catch{}},30*60*1000).unref()

 return {
  generation,
  currentCursor,
  registerRequest,
  updateTask,
  finishUncertainInteractionTask,
  createInteraction,
  claimInteraction,
  finalizeInteraction,
  ackInteraction,
  resolveInteraction,
  invalidatePairInteractions,
  saveAbortAction,
  getAbortAction,
  deleteAbortActionsForPair,
  getTask,
  lookup,
  getInteraction,
  snapshot,
  snapshotInteractionsPage,
  eventsSince,
  prune,
  subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)},
  close(){isClosed=true;clearInterval(pruneTimer);try{db.close()}catch{}}
 }
}
