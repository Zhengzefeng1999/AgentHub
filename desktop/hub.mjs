import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import https from 'node:https'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes,createHash} from 'node:crypto'
import {digest} from './history.mjs'
import {PROTOCOL,initPiQueue,piTarget,putPiItem,withdrawPiIntent,stopPiTurn,cancelPiItem,expirePiTurns} from './pi-followup.mjs'
import {measureRun,runStore} from './runtime-stats.mjs'
import {outputMeter} from './output-meter.mjs'
import {createLedger,computeInteractionDeadline} from './ledger.mjs'
import {createUploadManager,MAX_CHUNK_BYTES,allowedExtensionsForMime} from './uploads.mjs'
import {createOrchestrationBridge} from './orchestration.mjs'
import {createArtifactStore,MAX_ARTIFACT_CHUNK_BYTES} from './artifacts.mjs'
import {createCodexRuntimeAdapter} from './codex-runtime.mjs'
import {createPiRuntimeAdapter} from './pi-runtime.mjs'
import {
 listWorkspaceRoots,listDirectory,readWorkspaceFile,statWorkspaceFile,saveUploadedFileToWorkspace,rootIdFor
} from './workspace-files.mjs'
import {createMessageSearch,buildWorkspaceBaseCounts,isRowAuthorizedForProjects} from './message-search.mjs'
import {getGitSummary,getGitFileDiff} from './workspace-git.mjs'
import {
 previewPdfPage,previewDocx,previewAudioChunk,DEFAULT_PREVIEW_FEATURES
} from './file-preview.mjs'

export const VERSION='0.19.1'
export const token=()=>randomBytes(32).toString('hex')
export function save(file,value){
 const tmp=file+'.'+randomBytes(5).toString('hex')
 fs.writeFileSync(tmp,JSON.stringify(value),{mode:0o600})
 fs.renameSync(tmp,file)
}
export function load(file,otherwise=null){try{return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''))}catch(e){if(e.code==='ENOENT')return otherwise;throw e}}

const errors=new Set([
 'busy','draft','focus','changed','locked','mismatch','select','oneLine','uncertain',
 'piUnavailable','piConfig','format','model','project','unsupported','quota','protocol',
 'failed','invalid','unauthorized','invalidPair','readonly','missing','duplicate',
 'unavailable','rateLimited','aborted','conflict','expired','already_resolved',
 'approvalDisabled','uploadDisabled','attachmentUnsupported','attachmentNotReady',
 'unsupportedFile','fileTooLarge','tooManyFiles','invalidFile','imageTooLarge',
 'offsetMismatch','incomplete','checksum','quotaExceeded','diskFull','forbidden','confirmOnDesktop','fileChanged','manifestCorrupted',
 'interactionDeliveryFailed','interactionDeliveryUncertain','interactionResolving','emptyAnswer',
 'collabDisabled','artifactsDisabled','unsupportedArtifactType','redactionRequired','artifactRevoked','artifactChanged','projectOutOfScope','bindingRequired','unknownTask',
 'sensitiveFile','pathDenied','notDirectory','notFile','turn_changed'
])
function problem(status,message,extra=null){throw Object.assign(Error(message),{status,...(extra?{extra}:{})})}

function extractPiAnswer(answers){
 if(!answers||typeof answers!=='object'||Array.isArray(answers))return ''
 const raw=answers.pi_ui
 if(Array.isArray(raw))return raw.find(x=>typeof x==='string'&&x.trim())||''
 return typeof raw==='string'&&raw.trim()?raw:''
}

function isLoopback(addr=''){
 return addr==='127.0.0.1'||addr==='::1'||addr==='::ffff:127.0.0.1'
}

function pairIdOf(d){
 if(!d)return ''
 return typeof d.pairId==='string'&&d.pairId?d.pairId:String(d.hash||'').slice(0,16)
}

function pubRow(r,runId){
 return {
  id:r.id,
  kind:r.kind,
  title:r.title,
  time:r.time,
  busy:!!(r.busy||runId),
  direct:r.direct!==false,
  desktop:!!r.desktop,
  workspace:r.workspace||'',
  projectId:r.projectId||'',
  rootId:r.rootId||(r.cwd?rootIdFor(r.cwd):''),
  ...(runId?{runId}:{})
 }
}

export function makeCore({dir,adapter,apkPath='',versionPath='',deliverySettleMs=15000,collabExporter=null,artifactShareChecker=null,codexRuntime=null,piRuntime=null,previewFeatures=null,clock=null}){
 const previewFlags={
  pdfPreview:previewFeatures?.pdfPreview!==undefined?!!previewFeatures.pdfPreview:DEFAULT_PREVIEW_FEATURES.pdfPreview,
  audioPreview:previewFeatures?.audioPreview!==undefined?!!previewFeatures.audioPreview:DEFAULT_PREVIEW_FEATURES.audioPreview,
  docxPreview:previewFeatures?.docxPreview!==undefined?!!previewFeatures.docxPreview:DEFAULT_PREVIEW_FEATURES.docxPreview
 }
 const nowMs=()=>typeof clock==='function'?Number(clock()):Date.now()
 const settleMs=Number.isFinite(Number(deliverySettleMs))&&Number(deliverySettleMs)>0?Math.max(50,Math.floor(Number(deliverySettleMs))):15000
 const database=new DatabaseSync(path.join(dir,'receipts.sqlite'))
 database.exec('CREATE TABLE IF NOT EXISTS sent (request TEXT PRIMARY KEY, at INTEGER NOT NULL)')
 database.exec(`CREATE TABLE IF NOT EXISTS queue_items (
  queue_item_id TEXT PRIMARY KEY,
  pair_id TEXT NOT NULL,
  client_request_id TEXT NOT NULL,
  thread_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  instance_id TEXT NOT NULL DEFAULT '',
  turn_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  text_preview TEXT NOT NULL DEFAULT '',
  request_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
 )`)
 try{database.exec("ALTER TABLE queue_items ADD COLUMN text_preview TEXT NOT NULL DEFAULT ''")}catch{}
 database.exec('CREATE INDEX IF NOT EXISTS idx_queue_pair_req ON queue_items(pair_id, client_request_id)')
 initPiQueue(database)
 expirePiTurns(database)
 const stats=runStore(database)
 const ledger=createLedger(dir)
 const uploads=createUploadManager(dir)
 const artifacts=createArtifactStore(dir,{shareChecker:artifactShareChecker})
 const codexRt=codexRuntime||createCodexRuntimeAdapter({dataDir:dir})
 const piRt=piRuntime||createPiRuntimeAdapter({dataDir:dir,piConfigProvider:adapter?.getPiConfig||null})
 const aliasCfg=load(path.join(dir,'alias.json'))||{}
 const orchestration=createOrchestrationBridge({dir,exporter:collabExporter,deviceName:aliasCfg.name||''})
 const device=path.join(dir,'paired.json'), invite=path.join(dir,'invite.json'), dlFile=path.join(dir,'download.json')
 let current,until=0,listSampledAt=0,loading
 const runs=new Map()
 const activeByThread=new Map()
 const pendingWaiters=new Map() // interactionId -> {resolve,timer,taskId,pairId,type}
 const inflightRequests=new Map() // `${pairId}|${clientRequestId}` -> {clientRequestId,pairId,op,kind,threadId,startedAt,requestHash}
 const abortRefs=new Map() // abortRef -> {abortRef,pairId,threadId,runSource,runId,instanceId,nativeThreadId,turnId,kind,expiresAt}
 const abortActions=new Map() // `${pairId}|${actionId}` -> {actionId,pairId,abortRef,runId,threadId,runSource,instanceId,nativeThreadId,turnId,outcome,confirmed,reason,updatedAt}
 const inflightAborts=new Map() // `${pairId}|${actionId}` -> {req:{reqRunId,abortRef,reqThreadId},promise}
 const branchInflight=new Map() // `${pairId}|${clientRequestId}` -> Promise
 const branchCache=new Map()    // `${pairId}|${clientRequestId}` -> {result,expiresAt}
 const compactInflight=new Map() // threadId -> { pairId, startedAt }
 const queueEnqueueInflight=new Map() // `${pairId}|${clientRequestId}` -> Promise
 const queueCancelInflight=new Map()  // `${pairId}|${queueItemId}` -> Promise
 const steerInflight=new Map()        // `${pairId}|${clientRequestId}` -> Promise
 const steerCache=new Map()           // `${pairId}|${clientRequestId}` -> {result,requestHash,expiresAt}
 const diagHarnessInflight=new Map()  // `${pairId}|${harnessId}` -> Promise (max 2 concurrent per pairId)
 let pairFails=0,pairLockedUntil=0
 let apkMetaCache=null
 let lastKnownPairId=(()=>{const d=load(device);return d?pairIdOf(d):''})()

 const issueAbortRef=({pairId,threadId,runSource,runId='',instanceId='',nativeThreadId='',turnId='',kind=''})=>{
  const now=nowMs()
  for(const [k,v] of abortRefs){
   if(v.expiresAt<=now)abortRefs.delete(k)
   else if(v.pairId===pairId&&v.threadId===threadId&&v.runSource===runSource&&v.runId===runId&&v.instanceId===instanceId&&v.turnId===turnId){
    v.expiresAt=now+5*60*1000
    return v.abortRef
   }
  }
  const ref='abr_'+token().slice(0,24)
  abortRefs.set(ref,{
   abortRef:ref,pairId,threadId,runSource,runId,instanceId,nativeThreadId,turnId,kind,
   expiresAt:now+5*60*1000
  })
  return ref
 }

 const invalidateAbortRefsForRun=(runId)=>{
  for(const [k,v] of abortRefs)if(v.runId===runId)abortRefs.delete(k)
 }

 const mapTerminalToAbortOutcome=(rawStatus)=>{
  const st=String(rawStatus||'').toLowerCase()
  if(st==='aborted')return {outcome:'aborted',confirmed:true,taskStatus:'aborted',reason:'',ok:true,accepted:true,stopped:true}
  if(st==='done'||st==='succeeded')return {outcome:'already_completed',confirmed:true,taskStatus:'succeeded',reason:'',ok:true,accepted:false,stopped:false}
  if(st==='error'||st==='failed')return {outcome:'already_failed',confirmed:true,taskStatus:'failed',reason:'task_failed',ok:true,accepted:false,stopped:false}
  if(st==='verify'||st==='acknowledged')return {outcome:'unconfirmed',confirmed:false,taskStatus:st,reason:'task_verify',ok:false,accepted:false,stopped:false}
  return null
 }

 const computeAbortCapability=async({d,row,view,runId})=>{
  const isBusy=!!(view?.busy||runId)
  if(!isBusy)return {runSource:'none',canAbort:false,abortReason:'not_running',abortRef:''}
  if(!d.control){
   return {runSource:runId?'agenthub':'external_desktop',canAbort:false,abortReason:'readonly',abortRef:''}
  }
  if(runId){
   const liveRun=runs.get(runId)
   if(liveRun&&liveRun.turnScopedAbort!==true){
    return {runSource:'agenthub',canAbort:false,turnScopedAbort:false,abortReason:liveRun.turnAbortReason||'pi_turn_abort_unsupported',abortRef:''}
   }
   const ref=issueAbortRef({pairId:d.pairId,threadId:row.id,runSource:'agenthub',runId,kind:row.kind})
   return {runSource:'agenthub',canAbort:true,turnScopedAbort:true,abortReason:'',abortRef:ref}
  }
  if(row.kind==='Pi'&&row.key){
   const probe=await piRt.probeActiveTurn(row.key)
   if(probe.controllable&&probe.instanceId&&probe.turnId){
    const ref=issueAbortRef({
     pairId:d.pairId,threadId:row.id,runSource:'external_pi_runtime',
     instanceId:probe.instanceId,nativeThreadId:probe.sessionId,turnId:probe.turnId,kind:'Pi'
    })
    return {runSource:'external_pi_runtime',canAbort:true,abortReason:'',abortRef:ref}
   }
   return {runSource:'external_pi',canAbort:false,abortReason:probe.reason||'pi_turn_abort_unsupported',abortRef:''}
  }
  if(row.kind==='Codex'&&row.key){
   const probe=await codexRt.probeActiveTurn(row.key)
   if(probe.controllable&&probe.instanceId&&probe.turnId){
    const ref=issueAbortRef({
     pairId:d.pairId,threadId:row.id,runSource:'external_codex_runtime',
     instanceId:probe.instanceId,nativeThreadId:probe.threadId,turnId:probe.turnId,kind:'Codex'
    })
    return {runSource:'external_codex_runtime',canAbort:true,abortReason:'',abortRef:ref}
   }
   return {runSource:'external_desktop',canAbort:false,abortReason:probe.reason||'desktop_private_stdio',abortRef:''}
  }
  return {runSource:'external_desktop',canAbort:false,abortReason:'external_unsupported',abortRef:''}
 }

 const getValidAbortAction=(pairId,actionId,{includeExpired=false}={})=>{
  if(!pairId||!actionId)return null
  const now=nowMs()
  const actKey=`${pairId}|${actionId}`
  const mem=abortActions.get(actKey)
  if(mem){
   if(!includeExpired&&Number(mem.expiresAt)>0&&Number(mem.expiresAt)<=now){
    return null
   }
   return mem
  }
  const dbAct=ledger.getAbortAction(pairId,actionId,now,{includeExpired})
  if(dbAct){
   abortActions.set(actKey,dbAct)
   return dbAct
  }
  return null
 }

 const matchesAbortTarget=(stored,{reqRunId='',abortRef='',reqThreadId=''}={})=>{
  if(!stored)return false
  const sRef=String(stored.abortRef||'').trim()
  const sRun=String(stored.runId||'').trim()
  const sTid=String(stored.threadId||'').trim()
  if(sRef||abortRef){
   if(sRef!==abortRef)return false
   if(reqRunId&&sRun&&sRun!==reqRunId)return false
   return true
  }
  if(sRun||reqRunId){
   if(sRun!==reqRunId)return false
   if(reqThreadId&&sTid&&sTid!==reqThreadId)return false
   return true
  }
  return sTid===reqThreadId
 }

 const reconcilePendingAbortRecord=async(pairId,actKey,act)=>{
  if(!act)return null
  if(act.outcome!=='requested'&&act.outcome!=='unconfirmed'&&act.outcome!=='in_progress')return act
  let next=act
  if(act.runSource==='agenthub'&&act.runId){
   const r0=runs.get(act.runId)
   const mapped=r0
    ?mapTerminalToAbortOutcome(r0.status)
    :(()=>{const lt=ledger.getTask(act.runId);return (lt&&lt.pairId===pairId)?mapTerminalToAbortOutcome(lt.status):null})()
   if(mapped){
    next={...act,outcome:mapped.outcome,confirmed:mapped.confirmed,taskStatus:mapped.taskStatus,reason:mapped.reason||act.reason||'',updatedAt:nowMs()}
   }else if(act.outcome==='in_progress'){
    next={...act,outcome:'unconfirmed',confirmed:false,reason:'restarted_unconfirmed',updatedAt:nowMs()}
   }
  }else if(act.runSource==='external_codex_runtime'&&act.instanceId&&act.nativeThreadId&&act.turnId){
   const live=await codexRt.queryTurnOutcome({instanceId:act.instanceId,threadId:act.nativeThreadId,turnId:act.turnId})
   if(live.outcome==='aborted'||live.outcome==='already_completed'||live.outcome==='already_failed'){
    next={...act,outcome:live.outcome,confirmed:true,updatedAt:nowMs()}
   }else if(act.outcome==='in_progress'){
    next={...act,outcome:live.outcome||'unconfirmed',confirmed:false,reason:'restarted_unconfirmed',updatedAt:nowMs()}
   }
  }else if(act.runSource==='external_pi_runtime'&&act.instanceId&&act.nativeThreadId&&act.turnId){
   const live=await piRt.queryTurnOutcome({instanceId:act.instanceId,sessionId:act.nativeThreadId,turnId:act.turnId})
   if(live.outcome==='aborted'||live.outcome==='already_completed'||live.outcome==='already_failed'){
    next={...act,outcome:live.outcome,confirmed:true,updatedAt:nowMs()}
   }else if(act.outcome==='in_progress'){
    next={...act,outcome:live.outcome||'unconfirmed',confirmed:false,reason:'restarted_unconfirmed',updatedAt:nowMs()}
   }
  }else if(act.outcome==='in_progress'){
   next={...act,outcome:'unconfirmed',confirmed:false,reason:'restarted_unconfirmed',updatedAt:nowMs()}
  }
  if(next!==act){
   abortActions.set(actKey,next)
   try{ledger.saveAbortAction(next)}catch{}
  }
  return next
 }

 const cancelWaitersForPair=(pairId,reason='revoked')=>{
  for(const [k,v] of [...abortRefs])if(v.pairId===pairId)abortRefs.delete(k)
  for(const [k,v] of [...abortActions])if(v.pairId===pairId)abortActions.delete(k)
  try{ledger.deleteAbortActionsForPair(pairId)}catch{}
  for(const [iid,w] of [...pendingWaiters]){
   if(w.pairId===pairId){
    clearTimeout(w.timer)
    pendingWaiters.delete(iid)
    try{w.resolve({action:'cancel',reason})}catch{}
   }
  }
  ledger.invalidatePairInteractions(pairId,reason)
  uploads.invalidatePair(pairId)
  artifacts.revokePairArtifacts(pairId)
  orchestration.removeLinksForPair(pairId)
  messageSearch.invalidatePair(pairId)
  try{database.prepare('DELETE FROM queue_items WHERE pair_id=?').run(pairId)}catch{}
 }

 const cancelWaitersForTask=(taskId,reason='task_ended')=>{
  for(const [iid,w] of [...pendingWaiters]){
   if(w.taskId===taskId){
    clearTimeout(w.timer)
    pendingWaiters.delete(iid)
    ledger.resolveInteraction({interactionId:iid,pairId:w.pairId,nextStatus:'cancelled',forceSystem:true,resolution:{reason}})
    try{w.resolve({action:'cancel',reason})}catch{}
   }
  }
 }

 const readUpdateInfo=()=>{
  if(!apkPath||!fs.existsSync(apkPath))return null
  try{
   const st=fs.statSync(apkPath)
   if(apkMetaCache&&apkMetaCache.mtimeMs===st.mtimeMs&&apkMetaCache.size===st.size)return apkMetaCache.info
   let ver='',code=0,sha256=''
   if(versionPath&&fs.existsSync(versionPath)){
    const v=JSON.parse(fs.readFileSync(versionPath,'utf8').replace(/^\uFEFF/,''))
    if(v.version)ver=String(v.version)
    if(Number.isInteger(v.code))code=v.code
    if(typeof v.sha256==='string')sha256=v.sha256.toLowerCase()
   }
   if(!code||!ver||!sha256||sha256!==createHash('sha256').update(fs.readFileSync(apkPath)).digest('hex'))return null
   const info={version:ver,code,sha256,size:st.size}
   apkMetaCache={mtimeMs:st.mtimeMs,size:st.size,info}
   return info
  }catch{return null}
 }

 const pruneRuns=()=>{
  const cutoff=Date.now()-30*60*1000
  for(const [id,r] of runs){
   if(r.status!=='running'&&r.finishedAt<cutoff)runs.delete(id)
  }
  while(runs.size>30){
   const oldest=[...runs.values()].filter(r=>r.status!=='running').sort((a,b)=>a.finishedAt-b.finishedAt)[0]
   if(!oldest)break
   runs.delete(oldest.id)
  }
 }

 const cleanupTimer=setInterval(()=>{
  pruneRuns()
  try{expirePiTurns(database)}catch{} // a busy extension will be checked again on the next read
 },60000).unref()
 const getList=async(force=false)=>{
  if(!force&&current&&until>nowMs())return current
  if(!loading)loading=adapter.index().then(r=>{
   listSampledAt=nowMs()
   current=r
   until=listSampledAt+4000
   return r
  }).finally(()=>loading=null)
  return loading
 }
 const messageSearch=createMessageSearch({adapter,getList,clock:nowMs})

 function authorize(peer,key,transport){
  const kindTransport=transport===true?'tunnel':(transport===false?'tailscale':(transport||'tailscale'))
  const d=load(device)
  const livePairId=d?pairIdOf(d):''
  // F04: If paired.json was removed or replaced externally (e.g. desktop panel revoke), run the SAME cleanup immediately!
  if(lastKnownPairId&&lastKnownPairId!==livePairId){
   const oldId=lastKnownPairId
   lastKnownPairId=livePairId
   cancelWaitersForPair(oldId,'revoked')
  }else if(livePairId){
   lastKnownPairId=livePairId
  }
  if(!d||!key||d.hash!==digest(key))problem(401,'unauthorized')
  if(kindTransport==='tunnel'){
   if(!isLoopback(peer))problem(403,'denied')
   if(d.mode&&d.mode!=='tunnel'&&d.peer!==peer)problem(401,'unauthorized')
  }else if(kindTransport==='easytier'){
   if(!isLoopback(peer))problem(403,'denied')
   if(d.mode!=='easytier')problem(401,'unauthorized')
  }else{
   if(d.mode!=='tunnel'&&d.mode!=='easytier'&&d.peer!==peer)problem(401,'unauthorized')
   if(d.mode==='easytier')problem(401,'unauthorized')
  }
  return {
   ...d,
   pairId:pairIdOf(d),
   control:!!d.control,
   // New sensitive permissions default OFF for upgraded pairings (never inherited!)
   approve:!!d.approve,
   upload:!!d.upload,
   collab:!!d.collab,
   artifacts:!!d.artifacts,
   allowedProjects:Array.isArray(d.allowedProjects)?d.allowedProjects.map(String).filter(Boolean):[]
  }
 }
 const sameScope=(a,b)=>{
  const na=[...(Array.isArray(a)?a:[])].map(x=>String(x||'').trim().toLowerCase()).filter(Boolean).sort()
  const nb=[...(Array.isArray(b)?b:[])].map(x=>String(x||'').trim().toLowerCase()).filter(Boolean).sort()
  if(na.length!==nb.length)return false
  for(let i=0;i<na.length;i++)if(na[i]!==nb[i])return false
  return true
 }

 function createRun({
  runId,pairId,kind,row,revision,project,model,effort,text,contentId,
  attachments=[],allowApprove=false
 }){
  pruneRuns()
  const ctrl=new AbortController()
  const run={
   seq:0,bytes:0,
   id:runId,
   pairId,
   kind,
   threadId:row?.id||'',
   row:row?pubRow(row,runId):null,
   status:'running',
   turnScopedAbort:kind==='Pi'?false:true,
   turnAbortReason:kind==='Pi'?'pi_turn_binding_pending':'',
   nativeTurnId:'',
   nativeInstanceId:'',
   events:[],
   listeners:new Set(),
   inflightDeliveries:new Set(),
   hasUncertainInteraction:false,
   interactionDeliveryState:'',
   createdAt:Date.now(),
   finishedAt:0,
   abort(){
    if(!ctrl.signal.aborted){
     ledger.updateTask(runId,{status:'aborting',latestAction:'已请求中止，等待确认…'})
     cancelWaitersForTask(runId,'aborted')
     ctrl.abort()
    }
   }
  }
  runs.set(runId,run)
  if(row?.id)activeByThread.set(row.id,runId)
  if(attachments.length)uploads.bindToTask(attachments.map(a=>a.uploadId),runId)
  ledger.updateTask(runId,{status:'running',latestAction:'开始执行…'})

  let boundResolve
  const boundPromise=new Promise(r=>boundResolve=r)
  const push=(type,payload={})=>{
   const ev={seq:++run.seq,type,...payload}
   const size=Buffer.byteLength(JSON.stringify(ev))
   run.events.push({ev,size})
   run.bytes+=size
   while(run.bytes>2*1024*1024||run.events.length>8192){
    run.bytes-=run.events.shift().size
   }
   for(const fn of run.listeners)try{fn(ev)}catch{}
  }
  const logRun=(ev,extra='')=>{
   try{fs.appendFileSync(path.join(dir,'net.log'),`${new Date().toISOString()} run:${ev} id=${runId.slice(0,8)} kind=${kind} ${extra}\n`)}catch{}
  }
  let sawThink=false,sawDelta=false,lastActionUpdate=0
  const touchAction=txt=>{
   const now=Date.now()
   if(now-lastActionUpdate<450)return
   lastActionUpdate=now
   ledger.updateTask(runId,{latestAction:String(txt||'').slice(0,140)})
  }
  const meter=outputMeter(sample=>{
   run.rate={...sample,sampledAt:Date.now()}
   push('rate',run.rate)
  })
  run.metrics=measureRun({meter})
  run.statsProject=row?.projectId||project||''
  const emit=(type,value)=>{
   run.metrics.record(type,value)
   if(type==='thinking'||type==='delta'||type==='tool_input_delta')meter.add(value)
   else if(type==='tool_start'||type==='tool_end'||type==='parameters'||type==='generation_start'||type==='generation_end')meter.reset()
   if(type==='parameters'){
    const m=String(value.model||'').slice(0,180)
    const ef=String(value.effort||'').slice(0,32)
    push(type,{model:m,effort:ef,confirmed:value.confirmed!==false})
    ledger.updateTask(runId,{modelConfirmed:m,effortConfirmed:ef})
   }else if(type==='thinking'){
    if(!sawThink){sawThink=true;logRun('first_think',`ms=${Date.now()-run.createdAt}`);touchAction('思考中…')}
    push('thinking',{delta:String(value||'')})
   }else if(type==='delta'){
    if(!sawDelta){sawDelta=true;logRun('first_delta',`ms=${Date.now()-run.createdAt}`);touchAction('正在回复…')}
    push('delta',{delta:String(value||'')})
   }else if(type==='status'){
    const txt=String(value||'')
    push('status',{text:txt})
    touchAction(txt)
   }else if(type==='tool_start'&&value&&typeof value==='object'){
    const nm=String(value.name||'tool')
    push('tool_start',{toolId:String(value.toolId||''),name:nm,detail:String(value.detail||''),startedAt:Number(value.startedAt)||Date.now()})
    ledger.updateTask(runId,{latestAction:`运行工具：${nm}`})
   }else if(type==='turn_binding'&&value&&typeof value==='object'){
    run.turnScopedAbort=!!value.turnScopedAbort
    run.turnAbortReason=String(value.reason||'')
    if(value.turnId)run.nativeTurnId=String(value.turnId)
    if(value.instanceId)run.nativeInstanceId=String(value.instanceId)
    push('turn_binding',{turnScopedAbort:run.turnScopedAbort,reason:run.turnAbortReason})
   }else if(type==='tool_end'&&value&&typeof value==='object'){
    push('tool_end',{toolId:String(value.toolId||''),name:String(value.name||'tool'),ok:value.ok!==false,durationMs:Number(value.durationMs)||0})
    touchAction(value.ok===false?'工具报错，继续处理…':'工具完成，继续生成…')
   }
  }
  const onBound=boundRow=>{
   run.threadId=boundRow.id
   run.statsProject=boundRow.projectId||run.statsProject
   run.row=pubRow(boundRow,runId)
   activeByThread.set(boundRow.id,runId)
   ledger.updateTask(runId,{
    threadId:boundRow.id,
    title:boundRow.title||'',
    workspace:boundRow.workspace||'',
    projectId:boundRow.projectId||''
   })
   push('bound',{row:run.row})
   boundResolve(run.row)
  }

  const onInteraction=async({type,title,summary,ttlMs=120000,expiresAt:explicitExpiresAt=null,deliver=null})=>{
   if(ctrl.signal.aborted)return {action:'cancel'}
   // Re-check current pair permissions live before exposing an approval request
   const liveDevice=load(device)
   if(!liveDevice||pairIdOf(liveDevice)!==pairId)return {action:'cancel'}
   if(type!=='user_input'&&!liveDevice.approve)return {action:'decline'}
   // Standards 1 + Spec 4: Use shared deadline calculation; explicit past expiresAt is NEVER extended!
   const now=Date.now()
   const deadlineAt=computeInteractionDeadline({ttlMs,expiresAt:explicitExpiresAt,now})
   const inter=ledger.createInteraction({
    pairId,taskId:runId,threadId:run.threadId,kind,type,title,summary,
    ttlMs,
    expiresAt:deadlineAt
   })
   if(inter.status==='expired'||inter.expiresAt<=Date.now()){
    push('interaction_resolved',{interactionId:inter.interactionId,status:'expired'})
    return {action:'timeout'}
   }
   meter.reset()
   push('interaction',{interaction:inter})
   return new Promise(resolve=>{
    const remainMs=Math.max(1,inter.expiresAt-Date.now())
    const timer=setTimeout(()=>{
     if(!pendingWaiters.has(inter.interactionId))return
     pendingWaiters.delete(inter.interactionId)
     ledger.resolveInteraction({
      interactionId:inter.interactionId,pairId,nextStatus:'expired',forceSystem:true,resolution:{reason:'timeout'}
     })
     push('interaction_resolved',{interactionId:inter.interactionId,status:'expired'})
     resolve({action:'timeout'})
    },remainMs)
    pendingWaiters.set(inter.interactionId,{resolve,timer,taskId:runId,pairId,type,deliver,expiresAt:inter.expiresAt})
   })
  }

  // Spec 1: Bounded wait for all claimed in-flight interaction deliveries before publishing terminal task state.
  const waitForInflightDeliveries=async()=>{
   const deadline=Date.now()+settleMs
   while(run.inflightDeliveries.size){
    if(ctrl.signal.aborted)return {settled:false,aborted:true}
    const remain=deadline-Date.now()
    if(remain<=0)return {settled:false,aborted:false}
    const batch=[...run.inflightDeliveries]
    let timer=null
    let onAb=null
    const racers=[
     Promise.allSettled(batch).then(()=>'batch'),
     new Promise(res=>{timer=setTimeout(()=>res('timeout'),remain)}),
     new Promise(res=>{
      onAb=()=>res('abort')
      ctrl.signal.addEventListener('abort',onAb,{once:true})
     })
    ]
    const winner=await Promise.race(racers)
    if(timer)clearTimeout(timer)
    if(onAb)ctrl.signal.removeEventListener('abort',onAb)
    if(winner==='timeout')return {settled:false,aborted:false}
    if(winner==='abort')return {settled:false,aborted:true}
   }
   return {settled:true,aborted:!!ctrl.signal.aborted}
  }

  ;(async()=>{
   try{
    await adapter.runTurn({
     kind,row,revision,project,model,effort,text,
     attachments,allowApprove,onInteraction,signal:ctrl.signal
    },emit,onBound)
    cancelWaitersForTask(runId,'completed')
    const settle=await waitForInflightDeliveries()
    const unsettled=!settle.settled
    if(unsettled&&!settle.aborted){
     run.hasUncertainInteraction=true
     run.interactionDeliveryState='uncertain'
    }
    run.finishedAt=Date.now()
    until=0
    invalidateAbortRefsForRun(runId)
    if(run.threadId&&activeByThread.get(run.threadId)===runId)activeByThread.delete(run.threadId)
    if(run.row)run.row={...run.row,busy:false,runId:undefined}
    // P4 (0.7.6): Separate abort INTENT from actual terminal outcome!
    // If adapter.runTurn resolved normally (did NOT throw 'aborted'), the turn completed naturally —
    // NEVER misclassify a natural completion as 'aborted' solely because ctrl.signal.aborted was set!
    if(run.hasUncertainInteraction||unsettled){
     // Spec 1 + Spec 3: NEVER mark task as 'succeeded' or broadcast 'done' after any failed/uncertain/unsettled interaction!
     const errCode=run.interactionDeliveryState==='failed'?'interactionDeliveryFailed':'interactionDeliveryUncertain'
     const tk=ledger.finishUncertainInteractionTask(runId,{
      finishedAt:run.finishedAt,
      hasUnsettledDelivery:unsettled||run.inflightDeliveries.size>0
     })
     run.status=tk?.status==='acknowledged'?'acknowledged':'verify'
     push('error',{error:errCode,verify:tk?.status==='verify',acknowledged:tk?.status==='acknowledged',row:run.row})
     logRun('verify',`${errCode} status=${run.status} events=${run.events.length} ms=${Date.now()-run.createdAt}`)
    }else{
     run.status='done'
     ledger.updateTask(runId,{status:'succeeded',latestAction:'已完成',finishedAt:run.finishedAt},'task_finished')
     push('done',{row:run.row})
     logRun('done',`events=${run.events.length} ms=${Date.now()-run.createdAt}`)
    }
    boundResolve(run.row)
   }catch(e){
    cancelWaitersForTask(runId,'failed')
    const code=e?.message==='aborted'?'aborted':(errors.has(e?.message)?e.message:'failed')
    if(['model','project','unsupported','quota','busy','aborted'].includes(code)){
     try{database.prepare('DELETE FROM sent WHERE request=?').run(contentId)}catch{}
    }
    run.status=code==='aborted'?'aborted':(code==='uncertain'?'verify':'error')
    run.finishedAt=Date.now()
    until=0
    invalidateAbortRefsForRun(runId)
    if(run.threadId&&activeByThread.get(run.threadId)===runId)activeByThread.delete(run.threadId)
    if(run.row)run.row={...run.row,busy:false,runId:undefined}
    const detail=typeof e?.detail==='string'?e.detail.slice(0,240):''
    if(code==='aborted'){
     ledger.updateTask(runId,{status:'aborted',latestAction:'已中止',errorCode:'aborted',finishedAt:run.finishedAt},'task_finished')
     push('aborted',{row:run.row})
     logRun('aborted',`ms=${Date.now()-run.createdAt}`)
    }else if(code==='uncertain'){
     ledger.updateTask(runId,{status:'verify',latestAction:'结果待核实，请查看原会话',errorCode:'uncertain',errorDetail:detail},'task_verify')
     logRun('error',code)
     push('error',{error:code,verify:true,detail})
    }else{
     ledger.updateTask(runId,{status:'failed',latestAction:`失败（${code}）`,errorCode:code,errorDetail:detail,finishedAt:run.finishedAt},'task_finished')
     logRun('error',code)
     push('error',{error:code,detail})
    }
    boundResolve(null)
   }finally{
    try{stats.save(run)}catch{logRun("stats_unavailable")}
    uploads.releaseTask(runId)
   }
  })()

  return {run,boundPromise}
 }

 async function dispatch(url,b,peer,key,transport){
  const kindTransport=transport===true?'tunnel':(transport===false?'tailscale':(transport||'tailscale'))
  if(url==='/pair'){
   if(Date.now()<pairLockedUntil)problem(429,'rateLimited')
   const ticket=load(invite)
   const peerOk=kindTransport==='tunnel'
    ?(isLoopback(peer)&&ticket?.mode==='tunnel')
    :(kindTransport==='easytier'
      ?(isLoopback(peer)&&ticket?.mode==='easytier')
      :(ticket?.peer===peer&&ticket?.mode!=='easytier'))
   if(!ticket||ticket.expires<Date.now()||!peerOk||ticket.hash!==digest(String(b.secret||''))){
    pairFails++
    if(pairFails>=6){pairLockedUntil=Date.now()+300000;pairFails=0}
    problem(401,'invalidPair')
   }
   pairFails=0
   fs.unlinkSync(invite)
   const prevDev=load(device)
   if(prevDev)cancelWaitersForPair(pairIdOf(prevDev),'repaired')
   const access=token()
   const hash=digest(access)
   const pairId=hash.slice(0,16)
   save(device,{
    pairId,
    mode:kindTransport,
    ...(kindTransport==='tunnel' && ticket.tunnelHost ? {tunnelHost:ticket.tunnelHost} : {}),
    peer:kindTransport==='tailscale'?peer:kindTransport,
    hash,
    control:!!ticket.control,
    approve:!!ticket.approve,
    upload:!!ticket.upload,
    collab:!!ticket.collab,
    artifacts:!!ticket.artifacts,
    allowedProjects:Array.isArray(ticket.allowedProjects)?ticket.allowedProjects.map(String).filter(Boolean):[],
    at:Date.now()
   })
   // paired.json is authoritative. A cache write failure must not lose the new access token.
   if(kindTransport==='tunnel' && ticket.tunnelHost){
    try{save(path.join(dir,'tunnel.json'),{host:ticket.tunnelHost})}catch{}
   }
   lastKnownPairId=pairId
   return {
    access,name:ticket.name,
    control:!!ticket.control,
    approve:!!ticket.approve,
    upload:!!ticket.upload,
    collab:!!ticket.collab,
    artifacts:!!ticket.artifacts,
    pairId,
    version:VERSION,
    apiVersion:2
   }
  }
 const d=authorize(peer,key,kindTransport)
 if(url==='/health'){
  // A2 (0.16.0): Strictly lightweight authenticated health probe — ZERO index/model/collab/run side effects!
  return {
   ok:true,
   version:VERSION,
   apiVersion:2,
   pairId:d.pairId,
   generation:ledger.generation,
   transport:kindTransport,
   serverTime:Date.now(),
   features:{
    healthV1:true,
    diagnosticsV2:true,
    externalObservationV1:true,
    readingPositionV1:true
   }
  }
 }
 if(url==='/forget'){
   cancelWaitersForPair(d.pairId,'revoked')
   lastKnownPairId=''
   try{fs.unlinkSync(device)}catch{}
   return {ok:true}
  }
  if(url==='/version'){
   const codexCap=await codexRt.getCapabilitySummary()
   const piCap=await piRt.getCapabilitySummary()
   return {
    version:VERSION,
    apiVersion:2,
    features:{healthV1:true,diagnosticsV2:true,externalObservationV1:true,readingPositionV1:true,snapshotPaging:true,collab:true,artifacts:true,diagnostics:true,turnAbort:true,piTurnAbort:true,piSelfTurnAbort:true,easytier:true,workspaceFiles:true,nativeBranch:typeof adapter.branchSession==='function',nativeCompact:typeof adapter.compactSession==='function',nativeQueue:typeof adapter.enqueueFollowUp==='function',nativeSteer:typeof adapter.steerTurn==='function',sessionInfo:true,messageSearch:true,gitDiff:true,fileStat:true,...previewFlags},
    codexExternalAbort:codexCap,
    piExternalAbort:piCap,
    update:readUpdateInfo()
   }
  }
  if(url==='/stats'){
   if(b.threadId!=null&&(typeof b.threadId!=='string'||!b.threadId||b.threadId.length>512))problem(400,'invalid')
   let scope=null
   if(d.allowedProjects.length){
    const {rows}=await getList(false)
    const cur=authorize(peer,key,kindTransport)
    if(cur.pairId!==d.pairId||JSON.stringify(cur.allowedProjects)!==JSON.stringify(d.allowedProjects))problem(403,'unauthorized')
    const counts=buildWorkspaceBaseCounts(rows)
    scope=new Set(rows.filter(r=>isRowAuthorizedForProjects(r,d.allowedProjects,counts)).map(r=>r.id))
   }
   return stats.report(d,b,runs,scope)
  }
  if(url==='/quota'){
   if(adapter.readQuota)return await adapter.readQuota()
   return {updatedAt:Date.now(),pools:[],note:'当前设备未提供额度数据'}
  }
  if(url==='/collab/list'){
   if(!d.collab)problem(403,'collabDisabled')
   const res=await orchestration.listForPair({
    pairId:d.pairId,
    allowedProjects:d.allowedProjects,
    force:!!b.force,
    limit:Number.isInteger(b.limit)?b.limit:50,
    offset:Number.isInteger(b.offset)?b.offset:0
   })
   const authArts=d.artifacts?artifacts.listArtifacts({pairId:d.pairId,allowedProjects:d.allowedProjects}):[]
   // F07 + W5 (0.7.11): Count artifacts strictly by composite (originDevice, collabId); legacy empty-origin artifacts
   // ONLY attach when collabId is unique across the FULL authorized graph (never per-page or first-100 slice)!
   const artCountByKey=new Map()
   const legacyArtCountByCid=new Map()
   for(const a of authArts){
    if(!a.collabId)continue
    const ao=String(a.originDevice||'').trim().toLowerCase()
    if(ao){
     const k=`${ao}|${a.collabId}`
     artCountByKey.set(k,(artCountByKey.get(k)||0)+1)
    }else{
     legacyArtCountByCid.set(a.collabId,(legacyArtCountByCid.get(a.collabId)||0)+1)
    }
   }
   const items=res.items.map(it=>{
    const k=`${String(it.originDevice||'').trim().toLowerCase()}|${it.collabId}`
    const exact=artCountByKey.get(k)||0
    const uniqueOrigin=it.uniqueOriginInGraph===true
    const legacy=uniqueOrigin?(legacyArtCountByCid.get(it.collabId)||0):0
    return {
     ...it,
     authorizedArtifactCount:exact+legacy
    }
   })
   return {...res,items,pairId:d.pairId,artifactsAllowed:d.artifacts,serverTime:Date.now()}
  }
  if(url==='/collab/detail'){
   if(!d.collab)problem(403,'collabDisabled')
   const ref=typeof b.ref==='string'?b.ref.trim():''
   const collabId=typeof b.collabId==='string'?b.collabId.trim():''
   const originDevice=typeof b.originDevice==='string'?b.originDevice.trim():''
   if(!ref&&!collabId)problem(400,'invalid')
   const detail=await orchestration.detailForPair({
    pairId:d.pairId,ref,collabId,originDevice,allowedProjects:d.allowedProjects,force:!!b.force
   })
   if(!detail)problem(404,'missing')
   // W5 (0.7.11): Use full-graph uniqueness flag computed across ALL authorized items (never truncated to limit 100)!
   const uniqueOrigin=detail.item.uniqueOriginInGraph===true
   const authArts=d.artifacts?artifacts.listArtifacts({
    pairId:d.pairId,
    collabId:detail.item.collabId,
    originDevice:detail.item.originDevice,
    allowLegacyUnscopedOrigin:uniqueOrigin,
    allowedProjects:d.allowedProjects
   }):[]
   return {
    ...detail,
    artifacts:authArts,
    artifactsAllowed:d.artifacts,
    pairId:d.pairId,
    serverTime:Date.now()
   }
  }
  if(url==='/artifacts/list'){
   if(!d.artifacts)problem(403,'artifactsDisabled')
   const taskId=typeof b.taskId==='string'?b.taskId.trim():''
   const collabId=typeof b.collabId==='string'?b.collabId.trim():''
   const originDevice=typeof b.originDevice==='string'?b.originDevice.trim():''
   const uniqueOrigin=(collabId&&originDevice)?await orchestration.isCollabOriginUnique({pairId:d.pairId,collabId,allowedProjects:d.allowedProjects}):false
   const items=artifacts.listArtifacts({
    pairId:d.pairId,taskId,collabId,originDevice,allowLegacyUnscopedOrigin:uniqueOrigin,allowedProjects:d.allowedProjects
   })
   return {items,pairId:d.pairId,serverTime:Date.now()}
  }
  if(url==='/artifacts/preview'){
   if(!d.artifacts)problem(403,'artifactsDisabled')
   const artifactId=typeof b.artifactId==='string'?b.artifactId.trim():''
   const taskId=typeof b.taskId==='string'?b.taskId.trim():''
   const collabId=typeof b.collabId==='string'?b.collabId.trim():''
   const originDevice=typeof b.originDevice==='string'?b.originDevice.trim():''
   const uniqueOrigin=(collabId&&originDevice)?await orchestration.isCollabOriginUnique({pairId:d.pairId,collabId,allowedProjects:d.allowedProjects}):true
   return artifacts.previewArtifact({
    pairId:d.pairId,artifactId,taskId,collabId,originDevice,allowLegacyUnscopedOrigin:uniqueOrigin,allowedProjects:d.allowedProjects
   })
  }
  if(url==='/artifacts/verify'){
   if(!d.artifacts)problem(403,'artifactsDisabled')
   const artifactId=typeof b.artifactId==='string'?b.artifactId.trim():''
   const taskId=typeof b.taskId==='string'?b.taskId.trim():''
   const collabId=typeof b.collabId==='string'?b.collabId.trim():''
   const originDevice=typeof b.originDevice==='string'?b.originDevice.trim():''
   const expectedVersion=Number.isInteger(b.expectedVersion)?b.expectedVersion:0
   const expectedSha256=typeof b.expectedSha256==='string'?b.expectedSha256.trim():''
   const uniqueOrigin=(collabId&&originDevice)?await orchestration.isCollabOriginUnique({pairId:d.pairId,collabId,allowedProjects:d.allowedProjects}):true
   return artifacts.verifyArtifactAccess({
    pairId:d.pairId,artifactId,expectedVersion,expectedSha256,taskId,collabId,originDevice,allowLegacyUnscopedOrigin:uniqueOrigin,allowedProjects:d.allowedProjects
   })
  }
  if(url==='/diagnostics'){
   const diagMode=typeof b.mode==='string'?b.mode.trim():''
   const sameDiagScope=(a,b2)=>{
    const na=[...(Array.isArray(a)?a:[])].map(x=>String(x||'').trim().toLowerCase()).filter(Boolean).sort()
    const nb=[...(Array.isArray(b2)?b2:[])].map(x=>String(x||'').trim().toLowerCase()).filter(Boolean).sort()
    if(na.length!==nb.length)return false
    for(let i=0;i<na.length;i++)if(na[i]!==nb[i])return false
    return true
   }
   const recheckDiagAuth=()=>{
    const cur=authorize(peer,key,kindTransport)
    if(cur.pairId!==d.pairId||!sameDiagScope(cur.allowedProjects,d.allowedProjects)||cur.control!==d.control||cur.collab!==d.collab){
     problem(403,'unauthorized')
    }
    return cur
   }
   if(diagMode==='harness'){
    const targetId=typeof b.harnessId==='string'?b.harnessId.trim():''
    if(!targetId||targetId.length>64)problem(400,'invalid')
    const {fail,harnesses}=await getList(!!b.force)
    recheckDiagAuth()
    const h=(Array.isArray(harnesses)?harnesses:[]).find(x=>x&&x.id===targetId)
    if(!h)problem(404,'missing')
    const failed=Array.isArray(fail)&&fail.includes(h.id)
    const inflightKey=`${d.pairId}|${h.id}`
    let activeForPair=0
    for(const k of diagHarnessInflight.keys())if(k.startsWith(d.pairId+'|'))activeForPair++
    if(!diagHarnessInflight.has(inflightKey)&&activeForPair>=2){
     return {
      ok:true,mode:'harness',version:VERSION,transport:kindTransport,checkedAt:Date.now(),
      harness:{id:h.id,name:h.name,protocol:h.protocol,available:!failed,modelStatus:'busy',modelCount:0,modelNote:'当前已有 2 项客户端正在检测，请稍候重试',features:h.features||{}}
     }
    }
    let promise=diagHarnessInflight.get(inflightKey)
    if(!promise){
     promise=(async()=>{
      let modelStatus='skipped',modelCount=0,modelNote=''
      if(failed){
       modelStatus='error';modelNote='客户端服务不可达或未启动'
      }else if(adapter.options&&h.supportsModels!==false){
       try{
        const opt=await Promise.race([
         adapter.options(h.id,'models',false),
         new Promise((_,rej)=>setTimeout(()=>rej(Error('timeout')),3500))
        ])
        const list=Array.isArray(opt?.models)?opt.models:[]
        modelCount=list.length
        modelStatus=list.length?'ok':'empty'
        modelNote=list.length?`已读取 ${list.length} 个模型`:'客户端返回空模型列表'
       }catch(e){
        modelStatus=e?.message==='timeout'?'timeout':'error'
        modelNote=e?.message==='timeout'?'读取模型列表超时（3.5s）':'未能读取模型列表'
       }
      }
      return {id:h.id,name:h.name,protocol:h.protocol,available:!failed,modelStatus,modelCount,modelNote,features:h.features||{}}
     })().finally(()=>diagHarnessInflight.delete(inflightKey))
     diagHarnessInflight.set(inflightKey,promise)
    }
    const harnessResult=await promise
    recheckDiagAuth()
    return {
     ok:true,mode:'harness',version:VERSION,apiVersion:2,transport:kindTransport,
     permissions:{control:d.control,approve:d.approve,upload:d.upload,collab:d.collab,artifacts:d.artifacts,projectScopeCount:d.allowedProjects.length},
     harness:harnessResult,
     checkedAt:Date.now()
    }
   }
   const {rows,fail,harnesses}=await getList(!!b.force)
   recheckDiagAuth()
   const orchDiag=d.collab?await orchestration.diagnose():{state:'permission_off',note:'电脑端尚未开启「允许查看协作任务」'}
   const harnessList=Array.isArray(harnesses)?harnesses:[]
   const harnessChecks=[]
   if(diagMode==='summary'){
    // A3 (0.16.0): Fast summary returns immediately without blocking on serial model probes!
    for(const h of harnessList.slice(0,12)){
     const failed=Array.isArray(fail)&&fail.includes(h.id)
     harnessChecks.push({
      id:h.id,name:h.name,protocol:h.protocol,
      available:!failed,
      modelStatus:failed?'error':(h.supportsModels===false?'skipped':'unchecked'),
      modelCount:0,
      modelNote:failed?'客户端服务不可达或未启动':(h.supportsModels===false?'无需模型列表':'未检测（可按需单测）'),
      features:h.features||{}
     })
    }
   }else{
    for(const h of harnessList.slice(0,12)){
     const failed=Array.isArray(fail)&&fail.includes(h.id)
     let modelStatus='skipped',modelCount=0,modelNote=''
     if(adapter.options&&h.supportsModels!==false&&!failed){
      try{
       const opt=await Promise.race([
        adapter.options(h.id,'models',false),
        new Promise((_,rej)=>setTimeout(()=>rej(Error('timeout')),3500))
       ])
       const list=Array.isArray(opt?.models)?opt.models:[]
       modelCount=list.length
       modelStatus=list.length?'ok':'empty'
       modelNote=list.length?`已读取 ${list.length} 个模型`:'客户端返回空模型列表'
      }catch(e){
       modelStatus='error'
       modelNote=e?.message==='timeout'?'读取模型列表超时':'未能读取模型列表'
      }
     }else if(failed){
      modelStatus='error';modelNote='客户端服务不可达或未启动'
     }
     harnessChecks.push({
      id:h.id,name:h.name,protocol:h.protocol,
      available:!failed,
      modelStatus,modelCount,modelNote,
      features:h.features||{}
     })
    }
   }
   recheckDiagAuth()
   const counts=buildWorkspaceBaseCounts(rows)
   const authRows=(rows||[]).filter(r=>isRowAuthorizedForProjects(r,d.allowedProjects,counts))
   const wsCount=new Set(authRows.map(r=>r.workspace).filter(Boolean)).size
   return {
    version:VERSION,
    apiVersion:2,
    mode:diagMode||'full',
    transport:kindTransport,
    permissions:{control:d.control,approve:d.approve,upload:d.upload,collab:d.collab,artifacts:d.artifacts,projectScopeCount:d.allowedProjects.length},
    workspaces:{recentCount:wsCount},
    harnesses:harnessChecks,
    orchestration:orchDiag,
    checkedAt:Date.now()
   }
  }
  if(url==='/tasks/snapshot'){
   if(typeof b.interactionBucket==='string'&&b.interactionBucket){
    const page=ledger.snapshotInteractionsPage(d.pairId,{
     snapshotGeneration:typeof b.snapshotGeneration==='string'?b.snapshotGeneration.trim():'',
     snapshotCursor:Number.isSafeInteger(b.snapshotCursor)?b.snapshotCursor:-1,
     bucket:b.interactionBucket.trim(),
     cursorToken:typeof b.interactionCursor==='string'?b.interactionCursor.trim():'',
     limit:Number.isInteger(b.pageLimit)&&b.pageLimit>0?Math.min(b.pageLimit,100):50
    })
    if(page.invalid)problem(400,'invalid')
    return {...page,pairId:d.pairId,serverTime:Date.now()}
   }
   // S4 + C2 (0.16.0): Fetch external busy list BEFORE taking ledger snapshot so snapshot cursor is never older than concurrent events,
   // and compute authorization filtering & cross-source dedup BEFORE counting & truncating!
   const activeLedgerThreads=new Set(activeByThread.keys())
   try{
    const activeSnap=ledger.snapshot(d.pairId,{limit:100,pendingLimit:1,verifyLimit:1})
    for(const tk of (activeSnap.tasks||[])){
     if(tk?.threadId&&['accepted','running','waiting_approval','waiting_input','aborting'].includes(tk.status)){
      activeLedgerThreads.add(tk.threadId)
     }
    }
   }catch{}
   const extLimit=Number.isInteger(b.externalLimit)&&b.externalLimit>0?Math.min(b.externalLimit,100):20
   let externalBusy=[]
   let externalObservation={state:'unavailable',ageMs:0,returned:0,hasMore:false,observedCount:0,failedHarnesses:[]}
   try{
    const {rows,fail}=await getList(!!b.forceExternal)
    // C2: Re-verify live authorization & project scope BEFORE filtering/counting so revoked titles/counts NEVER leak!
    const liveAuth=authorize(peer,key,kindTransport)
    if(liveAuth.pairId!==d.pairId||!sameScope(liveAuth.allowedProjects,d.allowedProjects))problem(403,'unauthorized')
    const counts=buildWorkspaceBaseCounts(rows)
    const seenExt=new Set()
    const authorizedDeduped=[]
    for(const r of (rows||[])){
     if(!r||!r.busy||!r.id)continue
     if(!isRowAuthorizedForProjects(r,liveAuth.allowedProjects,counts))continue
     if(activeLedgerThreads.has(r.id))continue
     const dedupKey=`${r.kind||''}|${r.id}`
     if(seenExt.has(dedupKey))continue
     seenExt.add(dedupKey)
     authorizedDeduped.push(r)
    }
    const observedCount=authorizedDeduped.length
    externalBusy=authorizedDeduped.slice(0,extLimit).map(r=>({
     threadId:r.id,kind:r.kind,title:r.title,workspace:r.workspace||'',updatedAt:r.time,source:'external'
    }))
    const hasMore=observedCount>externalBusy.length
    const failedHarnesses=Array.isArray(fail)?fail.map(String).filter(Boolean):[]
    const ageMs=listSampledAt>0?Math.max(0,nowMs()-listSampledAt):0
    externalObservation={
     state:(failedHarnesses.length>0||hasMore)?'partial':'complete',
     ageMs,
     returned:externalBusy.length,
     hasMore,
     observedCount,
     failedHarnesses
    }
   }catch(e){
    if(e?.status===401||e?.status===403)throw e
    if(b.externalOnly===true)problem(503,'offline')
    externalBusy=[]
    externalObservation={state:'unavailable',ageMs:0,returned:0,hasMore:false,observedCount:0,failedHarnesses:[]}
   }
   if(b.externalOnly===true){
    const currentPair=authorize(peer,key,kindTransport)
    if(currentPair.pairId!==d.pairId||!sameScope(currentPair.allowedProjects,d.allowedProjects))problem(403,'unauthorized')
    return {pairId:d.pairId,generation:ledger.generation,externalBusy,externalObservation,serverTime:nowMs()}
   }
   const snap=ledger.snapshot(d.pairId,{
    limit:Number.isInteger(b.limit)&&b.limit>0?Math.min(b.limit,100):50,
    pendingLimit:Number.isInteger(b.pendingLimit)&&b.pendingLimit>0?Math.min(b.pendingLimit,100):50,
    verifyLimit:Number.isInteger(b.verifyLimit)&&b.verifyLimit>0?Math.min(b.verifyLimit,100):50
   })
   const postAuth=authorize(peer,key,kindTransport)
   if(postAuth.pairId!==d.pairId||!sameScope(postAuth.allowedProjects,d.allowedProjects))problem(403,'unauthorized')
   const enrichedTasks=(snap.tasks||[]).map(tk=>{
    const liveRun=runs.get(tk.taskId)
    if(!liveRun)return tk
    return {
     ...tk,
     turnScopedAbort:liveRun.turnScopedAbort===true,
     canAbort:!!(d.control&&liveRun.turnScopedAbort===true),
     abortReason:!d.control?'readonly':(liveRun.turnScopedAbort===true?'':(liveRun.turnAbortReason||'pi_turn_abort_unsupported'))
    }
   })
   return {
    ...snap,
    tasks:enrichedTasks,
    pairId:d.pairId,
    externalBusy,
    externalObservation,
    features:{externalTaskRefresh:true,externalObservationV1:true,healthV1:true,diagnosticsV2:true,snapshotPaging:true,collab:true,artifacts:true,diagnostics:true,turnAbort:true,piTurnAbort:true,piSelfTurnAbort:true},
    permissions:{control:d.control,approve:d.approve,upload:d.upload,collab:d.collab,artifacts:d.artifacts},
    serverTime:nowMs()
   }
  }
  if(url==='/tasks/lookup'){
   const cid=typeof b.clientRequestId==='string'?b.clientRequestId.trim():''
   const tid=typeof b.taskId==='string'?b.taskId.trim():''
   if(!cid&&!tid)problem(400,'invalid')
   const task=ledger.lookup({pairId:d.pairId,clientRequestId:cid,taskId:tid})
   if(!task){
    // R3: Report in-flight submissions that are still indexing/reading history so clients NEVER misclassify them as unreceived!
    const inflight=cid?inflightRequests.get(`${d.pairId}|${cid}`):null
    if(inflight){
     return {
      found:true,
      inFlight:true,
      task:null,
      pending:{
       clientRequestId:inflight.clientRequestId,
       op:inflight.op,
       kind:inflight.kind,
       threadId:inflight.threadId,
       status:'accepted',
       startedAt:inflight.startedAt
      },
      generation:ledger.generation
     }
    }
    return {found:false,inFlight:false,task:null,generation:ledger.generation}
   }
   const activeRun=runs.get(task.taskId)
   return {found:true,inFlight:false,task,row:activeRun?.row||null,generation:ledger.generation}
  }
  if(url==='/interactions/resolve'){
   if(!d.control)problem(403,'readonly')
   const interactionId=typeof b.interactionId==='string'?b.interactionId.trim():''
   const taskId=typeof b.taskId==='string'?b.taskId.trim():''
   const expectedVersion=Number.isInteger(b.expectedVersion)?b.expectedVersion:0
   const action=typeof b.action==='string'?b.action.trim():''
   const clientActionId=typeof b.clientActionId==='string'?b.clientActionId.trim().slice(0,64):''
   if(!interactionId||!['approve','decline','cancel','answer','ack'].includes(action))problem(400,'invalid')
   const existing=ledger.getInteraction(interactionId)
   if(!existing||existing.pairId!==d.pairId)problem(404,'missing')
   if(action==='ack'){
    const ackRes=ledger.ackInteraction({interactionId,pairId:d.pairId,taskId,expectedVersion})
    if(ackRes.outcome==='ok'||ackRes.outcome==='idempotent'){
     return {ok:true,outcome:ackRes.outcome,interaction:ackRes.interaction,...(ackRes.task?{task:ackRes.task}:{})}
    }
    const code=ackRes.outcome==='missing'?404:ackRes.outcome==='forbidden'?403:409
    problem(code,ackRes.outcome)
   }
   const isApproval=existing.type!=='user_input'
   if(isApproval&&!d.approve)problem(403,'approvalDisabled')
   if(isApproval&&action==='answer')problem(400,'invalid')
   if(!isApproval&&action==='approve')problem(400,'invalid')
   // Spec 6: Validate Pi user_input answers BEFORE claiming so empty answers never turn into cancelled:true or consume pending todo!
   if(!isApproval&&action==='answer'&&existing.kind==='Pi'){
    if(!extractPiAnswer(b.answers)){
     problem(400,'emptyAnswer')
    }
   }
   // R2: Server-side strict allowlist — mobile approval requires explicit allowMobileApprove===true and no truncation/unclear scope.
   if(isApproval&&action==='approve'&&(existing.summary?.allowMobileApprove!==true||existing.summary?.truncated||existing.summary?.scopeUnclear)){
    problem(409,'confirmOnDesktop')
   }
   // Check if live waiter exists (only live connections can be answered!)
   const waiter=pendingWaiters.get(interactionId)
   if(!waiter&&existing.status==='pending'){
    ledger.resolveInteraction({interactionId,pairId:d.pairId,nextStatus:'invalidated',forceSystem:true,resolution:{reason:'connection_gone'}})
    problem(409,'expired')
   }
   const nextStatus=action==='approve'?'approved':action==='answer'?'answered':action==='decline'?'declined':'cancelled'
   // S1: Pass raw answers ONLY to the live in-memory waiter; NEVER store or emit raw answers in SQLite, events, or HTTP reply!
   const liveResolution={action,...(action==='answer'&&b.answers&&typeof b.answers==='object'?{answers:b.answers}:{})}
   const storedResolution={action,...(action==='answer'?{answeredCount:b.answers&&typeof b.answers==='object'?Object.keys(b.answers).length:0}:{})}

   // Issue A: Atomically claim single-use decision FIRST, then confirm delivery to tool BEFORE reporting HTTP 200!
   const claim=ledger.claimInteraction({
    interactionId,pairId:d.pairId,taskId,expectedVersion,clientActionId,resolution:storedResolution
   })
   if(claim.outcome==='idempotent'){
    const st=claim.interaction?.status||''
    const deliv=claim.interaction?.resolution?.delivery||''
    // Spec 2: Replays while resolving MUST return explicit non-2xx in-progress; replays after ack MUST preserve original failure/uncertainty!
    if(st==='resolving'){
     problem(409,'interactionResolving',{
      outcome:'in_progress',delivery:'pending',interaction:claim.interaction
     })
    }
    if(st==='verify'||st==='acknowledged'||deliv==='failed'||deliv==='uncertain'){
     const finalDeliv=deliv||'failed'
     problem(502,finalDeliv==='uncertain'?'interactionDeliveryUncertain':'interactionDeliveryFailed',{
      outcome:'idempotent',delivery:finalDeliv,interaction:claim.interaction
     })
    }
    if(['approved','answered','declined','cancelled'].includes(st)){
     return {ok:true,outcome:'idempotent',delivery:deliv||'confirmed',interaction:claim.interaction}
    }
    problem(409,st==='expired'?'expired':'already_resolved',{
     outcome:'idempotent',interaction:claim.interaction
    })
   }
   if(claim.outcome!=='ok'){
    const code=claim.outcome==='missing'?404:claim.outcome==='forbidden'?403:409
    problem(code,claim.outcome)
   }
   if(waiter){
    clearTimeout(waiter.timer)
    pendingWaiters.delete(interactionId)
   }

   // Spec 1: Register claimed in-flight delivery BEFORE awaiting waiter.deliver so early agent_end waits for settlement.
   const r=runs.get(claim.interaction.taskId)
   let releaseDelivery=null
   let deliveryPromise=null
   if(r){
    deliveryPromise=new Promise(resolve=>{releaseDelivery=resolve})
    r.inflightDeliveries.add(deliveryPromise)
   }

   try{
    let delivered=true,uncertain=false,deliveryReason=''
    if(waiter&&typeof waiter.deliver==='function'){
     try{
      const resDeliv=await waiter.deliver(liveResolution)
      delivered=!!resDeliv?.delivered
      uncertain=!!resDeliv?.uncertain
      deliveryReason=String(resDeliv?.reason||'').slice(0,64)
     }catch(e){
      delivered=false;uncertain=true;deliveryReason=String(e?.message||'deliver_error').slice(0,64)
     }
    }

    if(!delivered){
     if(r){
      r.hasUncertainInteraction=true
      if(uncertain||!r.interactionDeliveryState)r.interactionDeliveryState=uncertain?'uncertain':'failed'
     }
     const deliveryState=uncertain?'uncertain':'failed'
     const fin=ledger.finalizeInteraction({
      interactionId,pairId:d.pairId,nextStatus:'verify',
      resolution:{...storedResolution,delivery:deliveryState,reason:deliveryReason||'delivery_failed'}
     })
     if(waiter){try{waiter.resolve({...liveResolution,delivered:false,uncertain})}catch{}}
     if(r){
      const ev={seq:++r.seq,type:'interaction_resolved',interactionId,status:'verify',delivery:deliveryState}
      r.events.push({ev,size:Buffer.byteLength(JSON.stringify(ev))})
      for(const fn of r.listeners)try{fn(ev)}catch{}
     }
     problem(502,uncertain?'interactionDeliveryUncertain':'interactionDeliveryFailed',{
      delivery:deliveryState,interaction:fin.interaction
     })
    }

    const fin=ledger.finalizeInteraction({
     interactionId,pairId:d.pairId,nextStatus,
     resolution:{...storedResolution,delivery:'confirmed'}
    })
    if(waiter){try{waiter.resolve({...liveResolution,delivered:true})}catch{}}
    if(r){
     const ev={seq:++r.seq,type:'interaction_resolved',interactionId,status:nextStatus,delivery:'confirmed'}
     r.events.push({ev,size:Buffer.byteLength(JSON.stringify(ev))})
     for(const fn of r.listeners)try{fn(ev)}catch{}
    }
    return {ok:true,outcome:'ok',delivery:'confirmed',interaction:fin.interaction}
   }finally{
    if(r&&deliveryPromise)r.inflightDeliveries.delete(deliveryPromise)
    if(releaseDelivery)releaseDelivery()
   }
  }
  if(url==='/uploads/init'){
   if(!d.control)problem(403,'readonly')
   if(!d.upload)problem(403,'uploadDisabled')
   return uploads.initUpload({
    pairId:d.pairId,
    filename:b.filename,
    mimeType:b.mimeType,
    size:b.size,
    sha256:b.sha256
   })
  }
  if(url==='/uploads/status'){
   if(!d.control)problem(403,'readonly')
   return uploads.statusUpload({pairId:d.pairId,uploadId:b.uploadId})
  }
  if(url==='/uploads/finish'){
   if(!d.control)problem(403,'readonly')
   if(!d.upload)problem(403,'uploadDisabled')
   return uploads.finishUpload({pairId:d.pairId,uploadId:b.uploadId})
  }
  if(url==='/uploads/cancel'){
   if(!d.control)problem(403,'readonly')
   return uploads.cancelUpload({pairId:d.pairId,uploadId:b.uploadId})
  }
  if(url==='/files/roots'||url==='/files/list'||url==='/files/read'||url==='/files/stat'||url==='/files/preview'||url==='/files/save-upload'||url==='/files/git/summary'||url==='/files/git/diff'){
   const rawItems=[]
   if(typeof adapter.listAllWorkspaceDirs==='function'){
    try{rawItems.push(...await adapter.listAllWorkspaceDirs())}catch{}
   }
   try{
    const {rows}=await getList(false)
    for(const r of rows||[]){
     if(r?.cwd)rawItems.push({dir:r.cwd,projectIds:r.projectId?[r.projectId]:[]})
    }
   }catch{}
  const sameAllowedProjects=(a,b)=>{
   const na=[...(Array.isArray(a)?a:[])].map(x=>String(x||'').trim().toLowerCase()).filter(Boolean).sort()
   const nb=[...(Array.isArray(b)?b:[])].map(x=>String(x||'').trim().toLowerCase()).filter(Boolean).sort()
   if(na.length!==nb.length)return false
   for(let i=0;i<na.length;i++)if(na[i]!==nb[i])return false
   return true
  }
   const roots=listWorkspaceRoots(rawItems,{allowedProjects:d.allowedProjects})
   if(url==='/files/roots'){
    return {
     roots:roots.map(({id,name,hint,projectIds})=>({id,name,hint,projectIds:Array.isArray(projectIds)?projectIds:[]})),
     control:d.control,
     upload:d.upload
    }
   }
   const rootId=typeof b.rootId==='string'?b.rootId.trim():''
   const root=roots.find(r=>r.id===rootId)
   if(!root)problem(404,'missing')
   if(url==='/files/list'){
    const listing=listDirectory(root.dir,typeof b.path==='string'?b.path:'', {showHidden:!!b.showHidden})
    return {rootId:root.id,rootName:root.name,control:d.control,upload:d.upload,...listing}
   }
   if(url==='/files/read'){
    const doc=readWorkspaceFile(root.dir,typeof b.path==='string'?b.path:'')
    return {rootId:root.id,rootName:root.name,...doc}
   }
   if(url==='/files/stat'){
    const st=statWorkspaceFile(root.dir,typeof b.path==='string'?b.path:'')
    return {rootId:root.id,rootName:root.name,...st}
   }
   if(url==='/files/preview'){
    const rel=typeof b.path==='string'?b.path:''
    const fmt=typeof b.format==='string'?b.format.trim().toLowerCase():''
    const ext=path.extname(rel).toLowerCase()
    const targetFmt=fmt||(ext==='.pdf'?'pdf':ext==='.docx'?'docx':['.mp3','.wav','.ogg','.m4a','.aac','.flac','.webm'].includes(ext)?'audio':'')
    if(targetFmt==='pdf'){
     if(!previewFlags.pdfPreview)problem(403,'unsupportedFile')
     const pv=await previewPdfPage(root.dir,rel,{page:Number.isInteger(b.page)?b.page:1,asyncMode:true})
     const current=authorize(peer,key,kindTransport)
     if(current.pairId!==d.pairId)problem(401,'unauthorized')
     if(!sameAllowedProjects(d.allowedProjects,current.allowedProjects))problem(403,'projectOutOfScope')
     return {rootId:root.id,rootName:root.name,...pv}
    }
    if(targetFmt==='docx'){
     if(!previewFlags.docxPreview)problem(403,'unsupportedFile')
     const pv=previewDocx(root.dir,rel)
     return {rootId:root.id,rootName:root.name,...pv}
    }
    if(targetFmt==='audio'){
     if(!previewFlags.audioPreview)problem(403,'unsupportedFile')
     const pv=previewAudioChunk(root.dir,rel,{
      offset:Number.isSafeInteger(b.offset)?b.offset:0,
      chunkBytes:Number.isInteger(b.chunkBytes)?b.chunkBytes:undefined
     })
     return {rootId:root.id,rootName:root.name,...pv}
    }
    problem(400,'unsupportedFile')
   }
  const assertRowAuthorized=(allRows,row,allowedProjects)=>{
   if(!Array.isArray(allowedProjects)||!allowedProjects.length)return
   const baseCounts=buildWorkspaceBaseCounts(allRows)
   if(!isRowAuthorizedForProjects(row,allowedProjects,baseCounts))problem(403,'projectOutOfScope')
  }
   if(url==='/files/git/summary'){
    // Count active AgentHub + external busy tasks on this workspace for honest attribution
    let activeCount=0
    for(const r of runs.values()){
     if(r.status==='running'&&(!r.row?.rootId||r.row.rootId===root.id))activeCount++
    }
    try{
     const {rows}=await getList(false)
     for(const r of rows||[]){
      if(r?.busy&&!activeByThread.has(r.id)&&(r.rootId===root.id||(r.cwd&&rootIdFor(r.cwd)===root.id)))activeCount++
     }
    }catch{}
    const sum=await getGitSummary(root.dir,{activeTasksCount:activeCount})
    const liveAuth=authorize(peer,key,kindTransport)
    if(liveAuth.pairId!==d.pairId)problem(401,'unauthorized')
    if(!sameAllowedProjects(d.allowedProjects,liveAuth.allowedProjects))problem(403,'projectOutOfScope')
    return {rootId:root.id,rootName:root.name,...sum}
   }
   if(url==='/files/git/diff'){
    const scope=typeof b.scope==='string'?b.scope.trim():'all'
    const diff=await getGitFileDiff(root.dir,{
     relPath:typeof b.path==='string'?b.path:'',
     scope,
     maxBytes:Number.isInteger(b.maxBytes)?b.maxBytes:undefined
    })
    const liveAuth=authorize(peer,key,kindTransport)
    if(liveAuth.pairId!==d.pairId)problem(401,'unauthorized')
    if(!sameAllowedProjects(d.allowedProjects,liveAuth.allowedProjects))problem(403,'projectOutOfScope')
    return {rootId:root.id,rootName:root.name,...diff}
   }
   if(url==='/files/save-upload'){
    if(!d.control)problem(403,'readonly')
    if(!d.upload)problem(403,'uploadDisabled')
    const uploadId=typeof b.uploadId==='string'?b.uploadId.trim():''
    if(!uploadId)problem(400,'invalid')
    const list=uploads.validateAttachments({pairId:d.pairId,uploadIds:[uploadId]})
    const att=list[0]
    if(!att)problem(404,'missing')
    const saved=saveUploadedFileToWorkspace(root.dir,typeof b.dir==='string'?b.dir:'',{
     filePath:att.filePath,
     filename:typeof b.filename==='string'&&b.filename.trim()?b.filename.trim():att.filename,
     allowedExts:allowedExtensionsForMime(att.mimeType)
    })
    try{uploads.cancelUpload({pairId:d.pairId,uploadId})}catch{}
    return {rootId:root.id,rootName:root.name,...saved}
   }
  }
  if(url==='/list'){
   const {rows,fail,capabilities,harnesses}=await getList()
   authorize(peer,key,kindTransport)
   const maxRows=Number.isInteger(b.limit)&&b.limit>0?Math.min(b.limit,300):80
   const all=new Map(rows.map(r=>[r.id,r]))
   for(const {row} of runs.values())if(row&&!all.has(row.id))all.set(row.id,row)
   const q=typeof b.q==='string'?b.q.trim().toLowerCase():''
   const labels=new Map((harnesses||[]).map(h=>[h.id,h.name]))
   const cursor=b.before
   const wantIds=Array.isArray(b.ids)?new Set(b.ids.slice(0,100).map(String)):null
   const ordered=[...all.values()].filter(r=>
    (wantIds?wantIds.has(r.id):true)
    &&(!b.kind||r.kind===b.kind)&&(!q||[r.title,r.workspace,r.kind,labels.get(r.kind)].some(v=>String(v||'').toLowerCase().includes(q)))
    &&(!Array.isArray(cursor)||r.time<cursor[0]||(r.time===cursor[0]&&r.id>cursor[1])))
    .sort((a,b)=>b.time-a.time||(a.id<b.id?-1:a.id>b.id?1:0))
   const out=ordered.slice(0,maxRows).map(r=>pubRow(r,activeByThread.get(r.id)))
   const last=out.at(-1),remaining=ordered.length-out.length
   return {
    before:remaining&&last?[last.time,last.id]:null,remaining,
    version:VERSION,
    apiVersion:2,
    pairId:d.pairId,
    compose:true,
    streaming:true,
    transport:kindTransport,
    control:d.control,
    approve:d.approve,
    upload:d.upload,
    collab:d.collab,
    artifacts:d.artifacts,
    permissions:{control:d.control,approve:d.approve,upload:d.upload,collab:d.collab,artifacts:d.artifacts},
    features:{healthV1:true,diagnosticsV2:true,externalObservationV1:true,readingPositionV1:true,tasks:true,runStats:true,taskMetrics:true,externalTaskRefresh:true,interactions:true,uploads:true,quota:true,snapshotPaging:true,collab:true,artifacts:true,diagnostics:true,turnAbort:true,piTurnAbort:true,piSelfTurnAbort:true,easytier:true,workspaceFiles:true,nativeBranch:typeof adapter.branchSession==='function',nativeCompact:typeof adapter.compactSession==='function',nativeQueue:typeof adapter.enqueueFollowUp==='function',nativeSteer:typeof adapter.steerTurn==='function',sessionInfo:true,messageSearch:true,gitDiff:true,fileStat:true,...previewFlags,generation:ledger.generation},
    codexExternalAbort:await codexRt.getCapabilitySummary(),
    piExternalAbort:await piRt.getCapabilitySummary(),
    capabilities:capabilities||['Codex','Antigravity','Pi'],
    harnesses:Array.isArray(harnesses)?harnesses:[],
    fail,
    update:readUpdateInfo(),
    rows:out
   }
  }
  const enforceRowProjectScope=(allRows,row,allowedProjects)=>{
   if(!Array.isArray(allowedProjects)||!allowedProjects.length)return
   const baseCounts=buildWorkspaceBaseCounts(allRows)
   if(!isRowAuthorizedForProjects(row,allowedProjects,baseCounts))problem(403,'projectOutOfScope')
  }
  if(url==='/search/messages'){
   const res=await messageSearch.searchMessages({
    pairId:d.pairId,
    allowedProjects:d.allowedProjects,
    query:typeof b.query==='string'?b.query:(typeof b.q==='string'?b.q:''),
    kind:typeof b.kind==='string'?b.kind:'',
    cursor:typeof b.cursor==='string'?b.cursor:'',
    limit:Number.isInteger(b.limit)?b.limit:20,
    maxScanSessions:Number.isInteger(b.maxScanSessions)?b.maxScanSessions:60,
    maxDurationMs:Number.isInteger(b.maxDurationMs)?b.maxDurationMs:3000,
    maxResponseBytes:Number.isInteger(b.maxResponseBytes)?b.maxResponseBytes:131072
   })
   const liveAuth=authorize(peer,key,kindTransport)
   if(liveAuth.pairId!==d.pairId)problem(401,'unauthorized')
   if(!sameScope(d.allowedProjects,liveAuth.allowedProjects))problem(403,'projectOutOfScope')
   return res
  }
  if(url==='/history/context'){
   const res=await messageSearch.loadMessageContext({
    pairId:d.pairId,
    allowedProjects:d.allowedProjects,
    threadId:typeof b.id==='string'?b.id:'',
    messageId:typeof b.messageId==='string'?b.messageId:'',
    readingRef:typeof b.readingRef==='string'?b.readingRef:'',
    beforeCount:Number.isInteger(b.beforeCount)?b.beforeCount:20,
    afterCount:Number.isInteger(b.afterCount)?b.afterCount:20
   })
   const liveAuth=authorize(peer,key,kindTransport)
   if(liveAuth.pairId!==d.pairId)problem(401,'unauthorized')
   if(!sameScope(d.allowedProjects,liveAuth.allowedProjects))problem(403,'projectOutOfScope')
   return res
  }
  // === C5: HONEST NATIVE FOLLOW-UP QUEUE & CURRENT-TURN STEERING (FAIL-CLOSED, SQLITE-PERSISTED) ===
  const formatQueueRow=r=>r?({
   queueItemId:r.queue_item_id,
   clientRequestId:r.client_request_id,
   threadId:r.thread_id,
   kind:r.kind,
   instanceId:r.instance_id||'',
   turnId:r.turn_id||'',
   status:r.status,
   reason:r.reason||'',
   text:r.text_preview||'',
   createdAt:r.created_at,
   updatedAt:r.updated_at
  }):null
  const saveQueueRow=(rec)=>{
   database.prepare(`INSERT OR REPLACE INTO queue_items
    (queue_item_id,pair_id,client_request_id,thread_id,kind,instance_id,turn_id,status,reason,text_preview,request_hash,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    rec.queueItemId,rec.pairId,rec.clientRequestId,rec.threadId,rec.kind,
    rec.instanceId||'',rec.turnId||'',rec.status,rec.reason||'',String(rec.textPreview||'').slice(0,140),rec.requestHash,rec.createdAt,rec.updatedAt
   )
  }
  const getQueueByReq=(pairId,cid)=>database.prepare('SELECT * FROM queue_items WHERE pair_id=? AND client_request_id=?').get(pairId,cid)
  const getQueueById=(pairId,qid)=>database.prepare('SELECT * FROM queue_items WHERE pair_id=? AND queue_item_id=?').get(pairId,qid)

  if(url==='/queue/status'||url==='/queue/cancel')expirePiTurns(database)
  if((url==='/queue/enqueue'||url==='/steer')&&b.protocol===PROTOCOL){
   const mode=url==='/steer'?'steer':'queue'
   const {id,clientRequestId:cid}=b
   const text=typeof b.text==='string'?b.text.trim():''
   const instance=mode==='steer'?b.expectedInstanceId:b.targetInstanceId
   const turn=mode==='steer'?b.expectedTurnId:b.targetTurnId
   if(!d.control)problem(403,'readonly')
   if(typeof id!=='string'||!id||typeof cid!=='string'||!/^[a-zA-Z0-9_-]{8,64}$/.test(cid)||
      !text||text.length>8000||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)||
      typeof instance!=='string'||!instance||typeof turn!=='string'||!turn)problem(400,'invalid')
   const {rows}=await getList(false)
   const auth=authorize(peer,key,kindTransport)
   if(!auth.control)problem(403,'readonly')
   const row=rows.find(r=>r.id===id)
   if(!row||row.kind!=='Pi'||digest('Pi|'+row.key)!==id)problem(409,'unsupported')
   enforceRowProjectScope(rows,row,auth.allowedProjects)
   const reqHash=digest(JSON.stringify([PROTOCOL,mode,id,instance,turn,text]))
   const result=putPiItem(database,{id,instance,turn,mode,text,cid,reqHash,auth},problem)
   return {ok:true,idempotent:result.idempotent,item:formatQueueRow(result.item)}
  }

  if(url==='/queue/enqueue'){
   if(!d.control)problem(403,'readonly')
   const id=typeof b.id==='string'?b.id.trim():''
   const text=typeof b.text==='string'?b.text.trim():''
   const cid=typeof b.clientRequestId==='string'&&/^[a-zA-Z0-9_-]{8,64}$/.test(b.clientRequestId.trim())?b.clientRequestId.trim():''
   if(!id||!text||text.length>8000||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)||!cid)problem(400,'invalid')
   const reqHash=digest(JSON.stringify({op:'queue_enqueue',id,text,model:b.model||'',effort:b.effort||''}))
   const existing=getQueueByReq(d.pairId,cid)
   if(existing){
    if(existing.request_hash!==reqHash)problem(409,'conflict')
    // H4: Re-check allowedProjects even on idempotent replay!
    if(d.allowedProjects.length){
     const ld=await getList(false)
     const r0=(ld.rows||[]).find(r=>r.id===existing.thread_id)
     if(!r0)problem(403,'projectOutOfScope')
     enforceRowProjectScope(ld.rows||[],r0,d.allowedProjects)
    }
    return {ok:true,idempotent:true,item:formatQueueRow(existing)}
   }
   const dedupKey=`${d.pairId}|${cid}`
   const inflight=queueEnqueueInflight.get(dedupKey)
   if(inflight){
    // M3: Concurrent same clientRequestId with different payload MUST return 409 conflict!
    if(inflight.reqHash!==reqHash)problem(409,'conflict')
    return await inflight.promise
   }
   const execEnqueue=async()=>{
    const listData=await getList(true)
    const liveAuth=authorize(peer,key,kindTransport)
    if(!liveAuth.control)problem(403,'readonly')
    const row=(listData.rows||[]).find(r=>r.id===id)
    if(!row)problem(404,'missing')
    // H4: Enforce allowedProjects BEFORE invoking adapter!
    enforceRowProjectScope(listData.rows||[],row,liveAuth.allowedProjects)
    const hMeta=(listData.harnesses||[]).find(h=>h.id===row.kind)
    if(!hMeta||hMeta.features?.queue!=='verified'||typeof adapter.enqueueFollowUp!=='function'){
     problem(409,'unsupported')
    }
    let qRes
    try{
     qRes=await adapter.enqueueFollowUp({
      row,text,model:b.model||'',effort:b.effort||'',clientRequestId:cid,
      targetInstanceId:typeof b.targetInstanceId==='string'?b.targetInstanceId:'',
      targetTurnId:typeof b.targetTurnId==='string'?b.targetTurnId:'',
      pairId:liveAuth.pairId
     })
    }catch(e){
     const m=String(e?.message||'failed')
     if(m==='unsupported')problem(409,'unsupported')
     problem(502,'failed')
    }
    const qid=String(qRes?.queueItemId||'').trim()
    if(!qRes||qRes.ok===false||!qid)problem(502,'failed')
    const now=nowMs()
    const rec={
     queueItemId:qid,pairId:liveAuth.pairId,clientRequestId:cid,threadId:row.id,kind:row.kind,
     instanceId:String(qRes.instanceId||''),turnId:String(qRes.turnId||''),
     status:['queued','executing','executed','cancelled','verify'].includes(qRes.status)?qRes.status:'queued',
     reason:String(qRes.reason||''),textPreview:text.slice(0,140),requestHash:reqHash,createdAt:now,updatedAt:now
    }
    saveQueueRow(rec)
    return {ok:true,idempotent:false,item:formatQueueRow(getQueueById(liveAuth.pairId,qid))}
   }
   const prom=execEnqueue()
   queueEnqueueInflight.set(dedupKey,{reqHash,promise:prom})
   try{return await prom}finally{queueEnqueueInflight.delete(dedupKey)}
  }

  if(url==='/queue/status'){
   // Read-only status query: works EVEN IF capability toggle was later disabled, and NEVER creates/re-executes any turn!
   const qid=typeof b.queueItemId==='string'?b.queueItemId.trim():''
   const cid=typeof b.clientRequestId==='string'?b.clientRequestId.trim():''
   const tid=typeof b.id==='string'?b.id.trim():''
   if(!qid&&!cid&&!tid)problem(400,'invalid')
   if(!qid&&!cid&&tid){
    if(d.allowedProjects.length){
     const ld=await getList(false)
     const r0=(ld.rows||[]).find(r=>r.id===tid)
     if(!r0)problem(403,'projectOutOfScope')
     enforceRowProjectScope(ld.rows||[],r0,d.allowedProjects)
    }
    const auth=authorize(peer,key,kindTransport)
    if(JSON.stringify(auth.allowedProjects)!==JSON.stringify(d.allowedProjects))problem(403,'projectOutOfScope')
    const rows=database.prepare(`SELECT * FROM queue_items WHERE pair_id=? AND thread_id=?
      AND (status NOT IN ('executed','cancelled') OR queue_item_id NOT GLOB 'pi[qs]_*' OR rowid IN (
       SELECT rowid FROM queue_items WHERE pair_id=? AND thread_id=? AND status IN ('executed','cancelled') ORDER BY rowid DESC LIMIT 8))
      ORDER BY created_at,rowid`).all(auth.pairId,tid,auth.pairId,tid)
    const target=auth.control?piTarget(database,tid):null
    return {ok:true,items:rows.map(formatQueueRow),piTarget:target}
   }
   let stored=qid?getQueueById(d.pairId,qid):getQueueByReq(d.pairId,cid)
   if(!stored)return {ok:true,found:false,item:null}
   if(d.allowedProjects.length){
    const ld=await getList(false)
    const r0=(ld.rows||[]).find(r=>r.id===stored.thread_id)
    if(!r0)problem(403,'projectOutOfScope')
    enforceRowProjectScope(ld.rows||[],r0,d.allowedProjects)
   }
   if((stored.status==='queued'||stored.status==='executing'||stored.status==='verify')&&typeof adapter.queryQueueItem==='function'){
    try{
     const live=await adapter.queryQueueItem({
      queueItemId:stored.queue_item_id,threadId:stored.thread_id,kind:stored.kind,
      instanceId:stored.instance_id,turnId:stored.turn_id,pairId:d.pairId
     })
     if(live&&['queued','executing','executed','cancelled','verify'].includes(live.status)){
      // H2: Atomic terminal monotonicity in SQLite — NEVER overwrite a concurrent terminal 'executed'/'cancelled' commit!
      const nextReason=String(live.reason||'')
      database.prepare("UPDATE queue_items SET status=?, reason=CASE WHEN ?!='' THEN ? ELSE reason END, updated_at=? WHERE queue_item_id=? AND status NOT IN ('executed','cancelled')")
       .run(live.status,nextReason,nextReason,nowMs(),stored.queue_item_id)
      stored=getQueueById(d.pairId,stored.queue_item_id)
     }
    }catch{
     // H2: Conditional UPDATE only if still non-terminal in live SQLite!
     database.prepare("UPDATE queue_items SET status='verify', reason='query_failed', updated_at=? WHERE queue_item_id=? AND status IN ('queued','executing')")
      .run(nowMs(),stored.queue_item_id)
     stored=getQueueById(d.pairId,stored.queue_item_id)
    }
   }
   const liveAuth=authorize(peer,key,kindTransport)
   if(liveAuth.pairId!==d.pairId)problem(401,'unauthorized')
   if(!sameScope(d.allowedProjects,liveAuth.allowedProjects))problem(403,'projectOutOfScope')
   return {ok:true,found:true,item:formatQueueRow(stored)}
  }

  if((url==='/queue/cancel'||url==='/abort')&&b.protocol===PROTOCOL){
   if(!d.control)problem(403,'readonly')
   const {rows}=await getList(false)
   const auth=authorize(peer,key,kindTransport)
   if(!auth.control)problem(403,'readonly')
   const row=rows.find(r=>r.id===b.id&&r.kind==='Pi')
   if(!row||digest('Pi|'+row.key)!==b.id)problem(409,'turn_changed')
   enforceRowProjectScope(rows,row,auth.allowedProjects)
   if(url==='/abort')return stopPiTurn(database,auth,b,problem)
   if(typeof b.clientRequestId!=='string'||!/^[a-zA-Z0-9_-]{8,64}$/.test(b.clientRequestId))problem(400,'invalid')
   return {ok:true,outcome:withdrawPiIntent(database,auth.pairId,b.clientRequestId,b.id,problem)}
  }
  if(url==='/queue/cancel'){
   if(!d.control)problem(403,'readonly')
   const qid=typeof b.queueItemId==='string'?b.queueItemId.trim():''
   if(!qid)problem(400,'invalid')
   const stored0=getQueueById(d.pairId,qid)
   if(!stored0)problem(404,'missing')
   // H4: Enforce allowedProjects on /queue/cancel too!
   if(d.allowedProjects.length){
    const ld=await getList(false)
    const r0=(ld.rows||[]).find(r=>r.id===stored0.thread_id)
    if(!r0)problem(403,'projectOutOfScope')
    enforceRowProjectScope(ld.rows||[],r0,d.allowedProjects)
   }
   if(stored0.kind==='Pi'&&/^pi[qs]_/.test(qid)){
    const auth=authorize(peer,key,kindTransport)
    if(!auth.control)problem(403,'readonly')
    if(JSON.stringify(auth.allowedProjects)!==JSON.stringify(d.allowedProjects))problem(403,'projectOutOfScope')
    const item=cancelPiItem(database,auth.pairId,qid)
    if(!item)problem(404,'missing')
    return {ok:true,item:formatQueueRow(item),outcome:item.status}
   }
   // Terminal or already-unconfirmed items: settle strictly without duplicate upstream cancellation!
   if(stored0.status==='cancelled')return {ok:true,idempotent:true,outcome:'cancelled',item:formatQueueRow(stored0)}
   if(stored0.status==='executed')return {ok:true,idempotent:true,outcome:'executed',item:formatQueueRow(stored0)}
   const inflightKey=`${d.pairId}|${qid}`
   if(queueCancelInflight.has(inflightKey))return await queueCancelInflight.get(inflightKey)
   const execCancel=async()=>{
    let outcome='verify',reason='cancel_unsupported'
    if(typeof adapter.cancelQueueItem==='function'){
     try{
      const cRes=await adapter.cancelQueueItem({
       queueItemId:stored0.queue_item_id,threadId:stored0.thread_id,kind:stored0.kind,
       instanceId:stored0.instance_id,turnId:stored0.turn_id,pairId:d.pairId
      })
      if(cRes?.outcome==='cancelled'||cRes?.status==='cancelled'){outcome='cancelled';reason='cancelled'}
      else if(cRes?.outcome==='executed'||cRes?.outcome==='already_executed'||cRes?.status==='executed'){outcome='executed';reason='already_executed'}
      else{outcome='verify';reason=String(cRes?.reason||'cancel_unconfirmed')}
     }catch(e){
      outcome='verify';reason=String(e?.message||'cancel_error').slice(0,64)
     }
    }
    const postAuth=authorize(peer,key,kindTransport)
    if(postAuth.pairId!==d.pairId)problem(401,'unauthorized')
    // Conditional UPDATE preserves any terminal status already committed
    database.prepare("UPDATE queue_items SET status=?, reason=?, updated_at=? WHERE queue_item_id=? AND status NOT IN ('executed','cancelled')")
     .run(outcome,reason,nowMs(),qid)
    const updated=getQueueById(d.pairId,qid)
    const finalStatus=updated?.status||outcome
    return {ok:finalStatus==='cancelled'||finalStatus==='executed',outcome:finalStatus,reason:updated?.reason||reason,item:formatQueueRow(updated)}
   }
   const prom=execCancel()
   queueCancelInflight.set(inflightKey,prom)
   try{return await prom}finally{queueCancelInflight.delete(inflightKey)}
  }

  if(url==='/steer'){
   if(!d.control)problem(403,'readonly')
   const id=typeof b.id==='string'?b.id.trim():''
   const text=typeof b.text==='string'?b.text.trim():''
   const expectedInstanceId=typeof b.expectedInstanceId==='string'?b.expectedInstanceId.trim():''
   const expectedTurnId=typeof b.expectedTurnId==='string'?b.expectedTurnId.trim():''
   const cid=typeof b.clientRequestId==='string'&&/^[a-zA-Z0-9_-]{8,64}$/.test(b.clientRequestId.trim())?b.clientRequestId.trim():''
   if(!id||!text||text.length>8000||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)||!expectedInstanceId||!expectedTurnId||!cid)problem(400,'invalid')
   const reqHash=digest(JSON.stringify({op:'steer',id,text,expectedInstanceId,expectedTurnId}))
   const dedupKey=`${d.pairId}|${cid}`
   const prevSteer=steerCache.get(dedupKey)
   if(prevSteer&&prevSteer.expiresAt>nowMs()){
    if(prevSteer.requestHash!==reqHash)problem(409,'conflict')
    return {...prevSteer.result,idempotent:true}
   }
   const inflightSteer=steerInflight.get(dedupKey)
   if(inflightSteer){
    // M3: Concurrent same clientRequestId with mutated payload MUST return 409 conflict!
    if(inflightSteer.reqHash!==reqHash)problem(409,'conflict')
    return await inflightSteer.promise
   }
   const execSteer=async()=>{
    const listData=await getList(true)
    const liveAuth=authorize(peer,key,kindTransport)
    if(!liveAuth.control)problem(403,'readonly')
    const row=(listData.rows||[]).find(r=>r.id===id)
    if(!row)problem(404,'missing')
    // H4: Enforce allowedProjects BEFORE steering!
    enforceRowProjectScope(listData.rows||[],row,liveAuth.allowedProjects)
    const hMeta=(listData.harnesses||[]).find(h=>h.id===row.kind)
    if(!hMeta||hMeta.features?.steer!=='verified'||typeof adapter.steerTurn!=='function'){
     problem(409,'unsupported')
    }
    // Strictly verify live (instanceId, turnId) match BEFORE steering — NEVER convert to next-turn or abort old turn!
    const liveRunId=activeByThread.get(row.id)
    const liveRun=liveRunId?runs.get(liveRunId):null
    const liveView=await adapter.history(row)
    const liveInst=liveRun?.nativeInstanceId||liveView?.activeTurn?.instanceId||''
    const liveTurn=liveRun?.nativeTurnId||liveView?.activeTurn?.turnId||''
    if(!liveInst||!liveTurn||liveInst!==expectedInstanceId||liveTurn!==expectedTurnId){
     problem(409,'turn_changed')
    }
    let stRes
    try{
     stRes=await adapter.steerTurn({
      row,text,expectedInstanceId,expectedTurnId,clientRequestId:cid,pairId:liveAuth.pairId
     })
    }catch(e){
     const m=String(e?.message||'failed')
     if(m==='turn_changed'||m==='expired')problem(409,'turn_changed')
     if(m==='unsupported')problem(409,'unsupported')
     problem(502,'failed')
    }
    if(!stRes||stRes.ok===false){
     if(stRes?.reason==='turn_changed'||stRes?.reason==='expired')problem(409,'turn_changed')
     problem(502,String(stRes?.error||'failed'))
    }
    const result={ok:true,steered:true,threadId:row.id,instanceId:expectedInstanceId,turnId:expectedTurnId}
    steerCache.set(dedupKey,{result,requestHash:reqHash,expiresAt:nowMs()+300000})
    return result
   }
   const prom=execSteer()
   steerInflight.set(dedupKey,{reqHash,promise:prom})
   try{return await prom}finally{steerInflight.delete(dedupKey)}
  }

  if(url==='/compact'){
   if(!d.control)problem(403,'readonly')
   const id=typeof b.id==='string'?b.id.trim():''
   if(!id||b.confirmed!==true)problem(400,'invalid')
   if(activeByThread.has(id)||compactInflight.has(id))problem(409,'busy')
   const listData=await getList(true)
   const liveAuth=authorize(peer,key,kindTransport)
   if(!liveAuth.control)problem(403,'readonly')
   const row=(listData.rows||[]).find(r=>r.id===id)
   if(!row)problem(404,'missing')
   // H4: Enforce allowedProjects BEFORE compacting!
   enforceRowProjectScope(listData.rows||[],row,liveAuth.allowedProjects)
   if(row.busy||activeByThread.has(row.id)||compactInflight.has(row.id))problem(409,'busy')
   const hMeta=(listData.harnesses||[]).find(h=>h.id===row.kind)
   if(!hMeta||hMeta.features?.nativeCompact!=='verified'||typeof adapter.compactSession!=='function'){
    problem(409,'unsupported')
   }
   compactInflight.set(row.id,{pairId:liveAuth.pairId,startedAt:nowMs()})
   try{
    const res=await adapter.compactSession({row,revision:typeof b.revision==='string'?b.revision:'',pairId:liveAuth.pairId})
    const postAuth=authorize(peer,key,kindTransport)
    if(postAuth.pairId!==liveAuth.pairId)problem(401,'unauthorized')
    if(!sameScope(liveAuth.allowedProjects,postAuth.allowedProjects))problem(403,'projectOutOfScope')
    until=0
    if(!res||res.ok===false){
     problem(502,String(res?.error||'failed'))
    }
    return {
     ok:true,
     threadId:row.id,
     beforeTokens:typeof res.beforeTokens==='number'?res.beforeTokens:null,
     afterTokens:typeof res.afterTokens==='number'?res.afterTokens:null,
     summary:typeof res.summary==='string'?res.summary.slice(0,240):'',
     compactedAt:nowMs()
    }
   }catch(e){
    if(e?.status)throw e
    const msg=String(e?.message||'failed')
    if(msg==='unsupported')problem(409,'unsupported')
    if(msg==='busy')problem(409,'busy')
    problem(502,'failed')
   }finally{
    compactInflight.delete(row.id)
   }
  }
  if(url==='/branch'){
   if(!d.control)problem(403,'readonly')
   const id=typeof b.id==='string'?b.id.trim():''
   const messageId=typeof b.messageId==='string'?b.messageId.trim():''
   const clientRequestId=typeof b.clientRequestId==='string'?b.clientRequestId.trim().slice(0,80):''
   if(!id)problem(400,'invalid')
   const dedupKey=clientRequestId?`${d.pairId}|${clientRequestId}`:''
   if(dedupKey){
    const prevDone=branchCache.get(dedupKey)
    if(prevDone&&prevDone.expiresAt>nowMs())return prevDone.result
    const inFlight=branchInflight.get(dedupKey)
    if(inFlight)return await inFlight
   }
   const execBranch=async()=>{
    const listData=await getList(true)
    const liveAuth=authorize(peer,key,kindTransport)
    if(!liveAuth.control)problem(403,'readonly')
    const row=(listData.rows||[]).find(r=>r.id===id)
    if(!row)problem(404,'missing')
    const hMeta=(listData.harnesses||[]).find(h=>h.id===row.kind)
    if(!hMeta||hMeta.features?.nativeBranch!=='verified'||typeof adapter.branchSession!=='function'){
     problem(409,'unsupported')
    }
    let br
    try{
     br=await adapter.branchSession({row,messageId,revision:typeof b.revision==='string'?b.revision:'',pairId:liveAuth.pairId})
    }catch(e){
     const msg=String(e?.message||'branch_failed')
     if(msg==='unsupported')problem(409,'unsupported')
     problem(502,'branch_failed')
    }
    if(!br||!br.branchThreadId||!br.row)problem(502,'branch_failed')
    const result={
     ok:true,
     parentThreadId:row.id,
     branchThreadId:br.branchThreadId,
     branchPointMessageId:br.branchPointMessageId||messageId,
     row:pubRow(br.row)
    }
    if(dedupKey)branchCache.set(dedupKey,{result,expiresAt:nowMs()+300000})
    return result
   }
   if(!dedupKey)return await execBranch()
   const prom=execBranch()
   branchInflight.set(dedupKey,prom)
   try{return await prom}finally{branchInflight.delete(dedupKey)}
  }
  if(url==='/abort/status'){
   const actionId=typeof b.actionId==='string'?b.actionId.trim():''
   if(!actionId)problem(400,'invalid')
   const actKey=`${d.pairId}|${actionId}`
   const inflight=inflightAborts.get(actKey)
   if(inflight){
    await inflight.promise.catch(()=>{})
   }
   let act=getValidAbortAction(d.pairId,actionId,{includeExpired:false})
   if(!act)return {found:false,outcome:'unconfirmed',confirmed:false}
   act=await reconcilePendingAbortRecord(d.pairId,actKey,act)
   return {
    found:true,
    actionId:act.actionId,
    outcome:act.outcome,
    taskStatus:act.taskStatus||'',
    confirmed:!!act.confirmed,
    reason:act.reason||'',
    stopped:act.outcome==='aborted',
    accepted:act.outcome==='aborted'||act.outcome==='requested'
   }
  }
  if(url==='/abort'){
   if(!d.control)problem(403,'readonly')
   const actionId=typeof b.actionId==='string'&&/^[a-zA-Z0-9_-]{6,64}$/.test(b.actionId.trim())?b.actionId.trim():''
   const actKey=actionId?`${d.pairId}|${actionId}`:''
   const reqRunId=typeof b.runId==='string'?b.runId.trim():''
   const reqThreadId=typeof b.id==='string'?b.id.trim():''
   const abortRef=typeof b.abortRef==='string'?b.abortRef.trim():''
   const reqTarget={reqRunId,abortRef,reqThreadId}

   // T3 (0.7.11): Single-flight deduplication + target fingerprint conflict check BEFORE any await!
   if(actKey){
    const inflight=inflightAborts.get(actKey)
    if(inflight){
     if(!matchesAbortTarget(inflight.req,reqTarget)){
      return {
       ok:false,idempotent:false,conflict:true,stale:true,
       actionId,outcome:'turn_changed',taskStatus:'',confirmed:true,
       reason:'action_target_conflict',accepted:false,stopped:false
      }
     }
     const shared=await inflight.promise
     return {...shared,idempotent:true}
    }
    const existingAny=getValidAbortAction(d.pairId,actionId,{includeExpired:true})
    if(existingAny){
     if(!matchesAbortTarget(existingAny,reqTarget)){
      return {
       ok:false,idempotent:false,conflict:true,stale:true,
       actionId,outcome:'turn_changed',taskStatus:'',confirmed:true,
       reason:'action_target_conflict',accepted:false,stopped:false
      }
     }
     if(Number(existingAny.expiresAt)>0&&Number(existingAny.expiresAt)<=nowMs()){
      // Expired actionId replay (e.g. >=24h later with maintained abortRef): NEVER execute upstream a 2nd time!
      const finalOut=existingAny.outcome==='in_progress'?'unconfirmed':existingAny.outcome
      return {
       ok:false,idempotent:true,expired:true,stale:true,
       actionId:existingAny.actionId,
       outcome:finalOut,
       taskStatus:existingAny.taskStatus||'',
       confirmed:!!existingAny.confirmed,
       reason:'action_expired',
       accepted:false,
       stopped:finalOut==='aborted'
      }
     }
     const prev=await reconcilePendingAbortRecord(d.pairId,actKey,existingAny)
     return {
      ok:prev.outcome==='aborted'||prev.outcome==='already_completed'||prev.outcome==='already_failed'||prev.outcome==='requested',
      idempotent:true,
      actionId:prev.actionId,
      outcome:prev.outcome,
      taskStatus:prev.taskStatus||'',
      confirmed:!!prev.confirmed,
      reason:prev.reason||'',
      stale:prev.outcome==='turn_changed',
      accepted:prev.outcome==='aborted'||prev.outcome==='requested',
      stopped:prev.outcome==='aborted'
     }
    }
   }

   const initNow=nowMs()
   const initExpiresAt=initNow+24*3600*1000
   const saveAction=(rec)=>{
    if(actKey){
     const now=nowMs()
     const full={actionId,pairId:d.pairId,...rec,createdAt:initNow,updatedAt:now,expiresAt:initExpiresAt}
     abortActions.set(actKey,full)
     try{ledger.saveAbortAction(full)}catch{}
     while(abortActions.size>80){
      const firstKey=abortActions.keys().next().value
      if(firstKey)abortActions.delete(firstKey)
     }
    }
    return rec
   }

   if(actKey){
    const refPreview=abortRef?abortRefs.get(abortRef):null
    saveAction({
     abortRef,
     runId:reqRunId||(refPreview?.runSource==='agenthub'?refPreview.runId:''),
     threadId:reqThreadId||refPreview?.threadId||'',
     runSource:refPreview?.runSource||(reqRunId?'agenthub':'unknown'),
     instanceId:refPreview?.instanceId||'',
     nativeThreadId:refPreview?.nativeThreadId||'',
     turnId:refPreview?.turnId||'',
     outcome:'in_progress',
     taskStatus:'',
     confirmed:false,
     reason:''
    })
   }

   // C2 + C3 (0.7.8): Validate AgentHub-owned runs strictly by (pairId, runId, threadId) with unified ledger status mapping & Pi turn-scope check!
   const executeAgentHubAbort=async(targetRunId,expectedThreadId,refTag='')=>{
    const run=runs.get(targetRunId)
    if(!run){
     const lt=ledger.getTask(targetRunId)
     if(lt&&lt.pairId===d.pairId&&(!expectedThreadId||!lt.threadId||lt.threadId===expectedThreadId)){
      const mapped=mapTerminalToAbortOutcome(lt.status)
      if(mapped){
       const rec=saveAction({abortRef:refTag,runId:targetRunId,threadId:lt.threadId||expectedThreadId,runSource:'agenthub',outcome:mapped.outcome,taskStatus:mapped.taskStatus,confirmed:mapped.confirmed,reason:mapped.reason})
       return {ok:mapped.ok,accepted:mapped.accepted,stopped:mapped.stopped,...rec}
      }
     }
     const rec=saveAction({abortRef:refTag,runId:targetRunId,threadId:expectedThreadId,runSource:'agenthub',outcome:'turn_changed',confirmed:true,reason:'run_not_found'})
     return {ok:false,accepted:false,stopped:false,stale:true,...rec}
    }
    if(run.pairId!==d.pairId){
     const rec=saveAction({abortRef:refTag,runId:targetRunId,threadId:expectedThreadId,runSource:'agenthub',outcome:'turn_changed',confirmed:true,reason:'pair_mismatch'})
     return {ok:false,accepted:false,stopped:false,stale:true,...rec}
    }
    if(expectedThreadId&&run.threadId&&run.threadId!==expectedThreadId){
     const rec=saveAction({abortRef:refTag,runId:targetRunId,threadId:expectedThreadId,runSource:'agenthub',outcome:'turn_changed',confirmed:true,reason:'thread_mismatch'})
     return {ok:false,accepted:false,stopped:false,stale:true,...rec}
    }
    const existingTerm=mapTerminalToAbortOutcome(run.status)
    if(existingTerm){
     const rec=saveAction({abortRef:refTag,runId:run.id,threadId:run.threadId,runSource:'agenthub',outcome:existingTerm.outcome,taskStatus:existingTerm.taskStatus,confirmed:existingTerm.confirmed,reason:existingTerm.reason})
     return {ok:existingTerm.ok,accepted:existingTerm.accepted,stopped:existingTerm.stopped,...rec}
    }
    // C3 (0.7.9): Self-managed Pi run MUST NOT fall back to session-wide blind abort unless turn binding is explicitly confirmed!
    if(run.turnScopedAbort!==true){
     const rec=saveAction({abortRef:refTag,runId:run.id,threadId:run.threadId,runSource:'agenthub',outcome:'cannot_abort',confirmed:true,reason:run.turnAbortReason||'pi_turn_abort_unsupported'})
     return {ok:false,accepted:false,stopped:false,...rec}
    }
    if(run.status==='running'){
     run.abortRequested=true
     run.abort()
     await new Promise(resolve=>setTimeout(resolve,120))
    }
    until=0
    const afterTerm=mapTerminalToAbortOutcome(run.status)
    if(afterTerm){
     const rec=saveAction({abortRef:refTag,runId:run.id,threadId:run.threadId,runSource:'agenthub',outcome:afterTerm.outcome,taskStatus:afterTerm.taskStatus,confirmed:afterTerm.confirmed,reason:afterTerm.reason})
     return {ok:afterTerm.ok,accepted:afterTerm.accepted,stopped:afterTerm.stopped,...rec}
    }
    const rec=saveAction({abortRef:refTag,runId:run.id,threadId:run.threadId,runSource:'agenthub',outcome:'requested',taskStatus:'aborting',confirmed:false,reason:''})
    return {ok:true,accepted:true,stopped:false,...rec}
   }

   const executeAbortBody=async()=>{
    // 1. C2 Direct AgentHub runId path (v0.7.7 phone sends runId WITHOUT abortRef -> works >5 min without stale_abort_ref!)
    if(reqRunId&&!abortRef){
     return await executeAgentHubAbort(reqRunId,reqThreadId,'')
    }

    // 2. Legacy dual-field request ({ runId, abortRef } from v0.7.6 phone): execute ONLY when both verify to the same active task!
    if(reqRunId&&abortRef){
     const refObj=abortRefs.get(abortRef)
     if(!refObj||refObj.pairId!==d.pairId||refObj.expiresAt<=nowMs()){
      const rec=saveAction({abortRef,runId:reqRunId,runSource:'agenthub',outcome:'turn_changed',confirmed:true,reason:'stale_abort_ref'})
      return {ok:false,accepted:false,stopped:false,stale:true,...rec}
     }
     if(refObj.runSource!=='agenthub'||refObj.runId!==reqRunId||(reqThreadId&&refObj.threadId&&refObj.threadId!==reqThreadId)){
      const rec=saveAction({abortRef,runId:reqRunId,runSource:'agenthub',outcome:'turn_changed',confirmed:true,reason:'abort_ref_mismatch'})
      return {ok:false,accepted:false,stopped:false,stale:true,...rec}
     }
     return await executeAgentHubAbort(reqRunId,reqThreadId||refObj.threadId,abortRef)
    }

    // 3. Opaque abortRef path (external Codex runtime, external Pi runtime, or AgentHub ref)
    if(abortRef){
     const refObj=abortRefs.get(abortRef)
     if(!refObj||refObj.pairId!==d.pairId||refObj.expiresAt<=nowMs()){
      const rec=saveAction({abortRef,runSource:'unknown',outcome:'turn_changed',confirmed:true,reason:'stale_abort_ref'})
      return {ok:false,accepted:false,stopped:false,stale:true,...rec}
     }
     if(refObj.runSource==='agenthub'){
      return await executeAgentHubAbort(refObj.runId,reqThreadId||refObj.threadId,abortRef)
     }
     if(refObj.runSource==='external_codex_runtime'){
      if(refObj.threadId&&activeByThread.has(refObj.threadId)){
       const rec=saveAction({abortRef,threadId:refObj.threadId,runSource:'external_codex_runtime',outcome:'turn_changed',confirmed:true,reason:'self_managed_takeover'})
       return {ok:false,accepted:false,stopped:false,stale:true,...rec}
      }
      const res=await codexRt.interruptTurn({
       instanceId:refObj.instanceId,
       threadId:refObj.nativeThreadId,
       turnId:refObj.turnId
      })
      until=0
      const rec=saveAction({
       abortRef,runSource:'external_codex_runtime',
       instanceId:refObj.instanceId,nativeThreadId:refObj.nativeThreadId,turnId:refObj.turnId,
       outcome:res.outcome||'unconfirmed',confirmed:!!res.confirmed,reason:res.reason||''
      })
      return {
       ok:!!res.ok,
       accepted:res.outcome==='aborted'||res.outcome==='requested',
       stopped:res.outcome==='aborted',
       stale:!!res.stale||res.outcome==='turn_changed',
       ...rec
      }
     }
     if(refObj.runSource==='external_pi_runtime'){
      // C3: External Pi abortRef MUST NOT abort a self-managed AgentHub run that just took over this session!
      if(refObj.threadId&&activeByThread.has(refObj.threadId)){
       const rec=saveAction({abortRef,threadId:refObj.threadId,runSource:'external_pi_runtime',outcome:'turn_changed',confirmed:true,reason:'self_managed_takeover'})
       return {ok:false,accepted:false,stopped:false,stale:true,...rec}
      }
      const res=await piRt.interruptTurn({
       instanceId:refObj.instanceId,
       sessionId:refObj.nativeThreadId,
       turnId:refObj.turnId
      })
      until=0
      const rec=saveAction({
       abortRef,threadId:refObj.threadId,runSource:'external_pi_runtime',
       instanceId:refObj.instanceId,nativeThreadId:refObj.nativeThreadId,turnId:refObj.turnId,
       outcome:res.outcome||'unconfirmed',confirmed:!!res.confirmed,reason:res.reason||''
      })
      return {
       ok:!!res.ok,
       accepted:res.outcome==='aborted'||res.outcome==='requested',
       stopped:res.outcome==='aborted',
       stale:!!res.stale||res.outcome==='turn_changed',
       ...rec
      }
     }
     const rec=saveAction({abortRef,threadId:refObj.threadId||reqThreadId,runSource:refObj.runSource||'unknown',outcome:'cannot_abort',confirmed:true,reason:'unsupported_abort_source'})
     return {ok:false,accepted:false,stopped:false,...rec}
    }

    // 4. C2 & C3: STRICTLY REFUSE blind { id }-only abort requests (no runId, no abortRef) — NEVER fall back to activeByThread.get(b.id) or blind Pi session abort!
    until=0
    const rec=saveAction({threadId:reqThreadId,runSource:'unknown',outcome:'cannot_abort',confirmed:true,reason:'abort_ref_required'})
    return {ok:false,accepted:false,stopped:false,...rec}
   }

   const opPromise=executeAbortBody()
   if(actKey){
    inflightAborts.set(actKey,{req:{abortRef,runId:reqRunId,threadId:reqThreadId},promise:opPromise})
   }
   try{
    return await opPromise
   }finally{
    if(actKey)inflightAborts.delete(actKey)
   }
  }
  if(!['/history','/send','/options','/create'].includes(url))problem(404,'missing')
  if(url!=='/history'&&!d.control)problem(403,'readonly')
  const creating=url==='/create'
  const validKind=k=>typeof k==='string'&&k.length>0&&k.length<=32&&(adapter.isKnownKind?adapter.isKnownKind(k):['Codex','Antigravity','Pi'].includes(k))
  if((creating||url==='/options')&&!validKind(b.kind))problem(400,'invalid')
  if(url==='/options'){
   if(!['models','projects'].includes(b.part))problem(400,'invalid')
   const result=await adapter.options(b.kind,b.part,!!b.force)
   authorize(peer,key,kindTransport)
   return result
  }
  const clientRequestId=typeof b.clientRequestId==='string'&&/^[a-zA-Z0-9_-]{12,64}$/.test(b.clientRequestId)?b.clientRequestId:''
  const inflightKey=(url==='/send'||url==='/create')&&clientRequestId?`${d.pairId}|${clientRequestId}`:''
  if(inflightKey){
   const alreadyLedger=ledger.lookup({pairId:d.pairId,clientRequestId})
   if(!alreadyLedger){
    if(inflightRequests.has(inflightKey))problem(409,'duplicate')
    inflightRequests.set(inflightKey,{
     clientRequestId,
     pairId:d.pairId,
     op:creating?'create':'send',
     kind:typeof b.kind==='string'?b.kind:'',
     threadId:creating?'':String(b.id||''),
     startedAt:Date.now()
    })
   }
  }
  try{
  const {rows,fail}=await getList(url!=='/history')
  const row=creating?null:rows.find(r=>r.id===b.id)
  if(!creating&&!row)problem(404,'missing')
  if(creating&&fail.includes(b.kind))problem(503,'unavailable')
  const view=creating?{}:await adapter.history(row)
  authorize(peer,key,kindTransport)
  if(url==='/history'){
   const runId=activeByThread.get(row.id)||null
   const cap=await computeAbortCapability({d,row,view,runId})
   const liveRun=runId?runs.get(runId):null
   const snapTasks=ledger.snapshot(d.pairId,{limit:20,pendingLimit:1,verifyLimit:1})?.tasks||[]
   const latestTask=snapTasks.find(t=>t.threadId===row.id)||null
   const vInfo=(view.sessionInfo&&typeof view.sessionInfo==='object')?view.sessionInfo:{}
   const mergedModel=vInfo.model||(latestTask?.modelConfirmed||latestTask?.modelRequested||null)
   const mergedEffort=vInfo.effort||(latestTask?.effortConfirmed||latestTask?.effortRequested||null)
   const mergedElapsed=typeof vInfo.elapsedMs==='number'
    ?vInfo.elapsedMs
    :(liveRun?Math.max(0,nowMs()-liveRun.createdAt)
      :(latestTask&&latestTask.createdAt&&latestTask.finishedAt?Math.max(0,latestTask.finishedAt-latestTask.createdAt):null))
   return {
    kind:row.kind,title:row.title,control:d.control,approve:d.approve,upload:d.upload,
    ...view,serverNow:Date.now(),
    busy:!!(view.busy||runId||compactInflight.has(row.id)),
    compacting:compactInflight.has(row.id),
    runId,
    runSource:cap.runSource,
    turnScopedAbort:cap.turnScopedAbort===true,
    canAbort:cap.canAbort,
    abortReason:cap.abortReason,
    abortRef:cap.abortRef,
    activeTurn:(liveRun&&liveRun.nativeInstanceId&&liveRun.nativeTurnId)
     ?{instanceId:liveRun.nativeInstanceId,turnId:liveRun.nativeTurnId}
     :(view.activeTurn&&view.activeTurn.instanceId&&view.activeTurn.turnId?view.activeTurn:null),
    sessionInfo:{
     model:mergedModel||null,
     effort:mergedEffort||null,
     elapsedMs:typeof mergedElapsed==='number'&&Number.isFinite(mergedElapsed)?mergedElapsed:null,
     contextTokens:typeof vInfo.contextTokens==='number'&&Number.isFinite(vInfo.contextTokens)?vInfo.contextTokens:null,
     contextWindow:typeof vInfo.contextWindow==='number'&&Number.isFinite(vInfo.contextWindow)?vInfo.contextWindow:null,
     costUsd:typeof vInfo.costUsd==='number'&&Number.isFinite(vInfo.costUsd)?vInfo.costUsd:null
    }
   }
  }
  const kind=creating?b.kind:row.kind
  const text=typeof b.text==='string'?b.text.trim():''
  const model=b.model??''
  const effort=b.effort??''
  const reqToken=typeof b.request==='string'?b.request:''
  if(typeof model!=='string'||model.length>180||/[\x00-\x1f\x7f]/.test(model))problem(400,'model')
  if(typeof effort!=='string'||effort.length>32||/[^a-zA-Z0-9_-]/.test(effort))problem(400,'model')
  if(creating&&(typeof b.project!=='string'||!b.project||b.project.length>80))problem(400,'project')
  if(!text||text.length>8000||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)||(!clientRequestId&&!(/^[a-f0-9-]{32,40}$/.test(reqToken))))problem(400,'invalid')
  if(!creating&&(row.direct===false||view.direct===false))problem(403,'unsupported')

  const attIds=Array.isArray(b.attachments)?b.attachments.map(String).filter(Boolean):[]
  const clientAttDigests=Array.isArray(b.attachmentDigests)
   ?b.attachmentDigests.map(x=>String(x||'').toLowerCase()).filter(x=>/^[a-f0-9]{64}$/.test(x))
   :[]
  const makeRequestHash=attShas=>digest(JSON.stringify({
   op:creating?'create':'send',
   kind,
   target:creating?b.project:row.id,
   model,effort,text,
   att:attShas
  }))

  // P2 (0.7.5): Check persistent ledger by clientRequestId BEFORE rejecting expired temporary uploads!
  // If the original request already executed (>30m ago or after restart), recover the existing task
  // while STILL rejecting same clientRequestId with mutated text/model/effort/attachments (409 conflict)!
  if(clientRequestId){
   const existingTask=ledger.lookup({pairId:d.pairId,clientRequestId})
   if(existingTask){
    let existingAttShas=[]
    if(attIds.length){
     const peek=uploads.peekDigests?uploads.peekDigests({pairId:d.pairId,uploadIds:attIds}):{foundAll:false,digests:[]}
     if(peek.foundAll)existingAttShas=peek.digests
     else if(clientAttDigests.length===attIds.length)existingAttShas=clientAttDigests
     else existingAttShas=attIds // Different/missing digests cannot match stored sha256 hash
    }
    const existingHash=makeRequestHash(existingAttShas)
    const chk=ledger.registerRequest({pairId:d.pairId,clientRequestId,requestHash:existingHash,kind})
    if(chk.conflict)problem(409,'conflict')
    const existingRun=runs.get(existingTask.taskId)
    return {ok:true,idempotent:true,runId:existingTask.taskId,task:existingTask,row:existingRun?.row||null}
   }
  }

  // First execution MUST strictly validate permissions, ready attachments, and harness feature support!
  let attachments=[]
  if(attIds.length){
   if(!d.upload)problem(403,'uploadDisabled')
   attachments=uploads.validateAttachments({pairId:d.pairId,uploadIds:attIds})
   const feat=adapter.getHarnessFeatures?.(kind,{model})
   if(feat){
    if(attachments.some(a=>a.isImage)&&feat.images!=='verified')problem(400,'attachmentUnsupported')
    if(attachments.some(a=>!a.isImage)&&feat.files!=='verified')problem(400,'attachmentUnsupported')
   }
  }

  const requestHash=makeRequestHash(attachments.map(a=>a.sha256))

  if(!creating&&kind==='Antigravity'&&!b.revision)problem(409,'changed')
  if(!creating&&(activeByThread.has(row.id)||compactInflight.has(row.id)||view.busy))problem(409,'busy')
  if(!creating&&b.revision&&b.revision!==view.revision)problem(409,'changed')

  const target=creating?'new:'+kind+':'+b.project:row.id+(view.revision||'')
  const reqId=digest(d.hash+(clientRequestId||reqToken))
  const contentId=digest(d.hash+target+text+attachments.map(a=>a.sha256).join(','))
  if(database.prepare('SELECT 1 FROM sent WHERE request=? AND at>?').get(contentId,Date.now()-30000))problem(409,'duplicate')
  if(!database.prepare('INSERT OR IGNORE INTO sent VALUES(?,?)').run(reqId,Date.now()).changes)problem(409,'duplicate')
  database.prepare('INSERT OR REPLACE INTO sent VALUES(?,?)').run(contentId,Date.now())

  const runId=token().slice(0,24)
  const reg=ledger.registerRequest({
   taskId:runId,
   pairId:d.pairId,
   clientRequestId,
   requestHash,
   kind,
   threadId:row?.id||'',
   title:row?.title||text.slice(0,80),
   workspace:row?.workspace||'',
   projectId:creating?b.project:(row?.projectId||''),
   modelRequested:model,
   effortRequested:effort,
   source:'agenthub'
  })
  if(reg.conflict)problem(409,'conflict')
  if(reg.duplicate){
   const existingRun=runs.get(reg.task.taskId)
   return {ok:true,idempotent:true,runId:reg.task.taskId,task:reg.task,row:existingRun?.row||null}
  }

  const {run,boundPromise}=createRun({
   runId,pairId:d.pairId,kind,row,revision:b.revision,project:b.project,
   model,effort,text,contentId,attachments,allowApprove:d.approve
  })
  if(creating){
   const bound=await Promise.race([boundPromise,new Promise(r=>setTimeout(()=>r(null),600))])
   return {ok:true,runId:run.id,task:ledger.getTask(run.id),row:bound||run.row,pending:!bound}
  }
  return {ok:true,runId:run.id,task:ledger.getTask(run.id),row:run.row}
  }finally{
   if(inflightKey)inflightRequests.delete(inflightKey)
  }
 }

 function handleTaskEvents(req,res,body,peer,key,transport){
  const d=authorize(peer,key,transport)
  const clientGen=typeof body.generation==='string'?body.generation:''
  const afterCursor=Number.isInteger(body.afterCursor)&&body.afterCursor>=0?body.afterCursor:0
  req.setTimeout(0)
  res.setTimeout(0)
  req.socket?.setNoDelay?.(true)
  res.writeHead(200,{
   'Content-Type':'text/event-stream; charset=utf-8',
   'Cache-Control':'no-cache, no-store, no-transform',
   'Content-Encoding':'identity',
   'Connection':'keep-alive',
   'X-Accel-Buffering':'no'
  })
  res.flushHeaders?.()
  res.write(': open\n\n')
  const writeEv=ev=>{if(!res.writableEnded)res.write(`data: ${JSON.stringify(ev)}\n\n`)}
  let closed=false
  let unsub=null
  let metricsTimer=null
  let replaying=true
  let lastCursor=afterCursor
  const buffered=[]
  const cleanup=()=>{
   if(closed)return
   closed=true
   clearInterval(hb)
   clearInterval(metricsTimer)
   if(unsub){unsub();unsub=null}
  }
  const hb=setInterval(()=>{
   try{
    const cur=authorize(peer,key,transport)
    if(cur.pairId!==d.pairId)throw Error('changed')
    if(!res.writableEnded)res.write(': ping\n\n')
   }catch{cleanup();if(!res.writableEnded)res.end()}
  },8000)
  req.on('close',cleanup)
  res.on('close',cleanup)

  // S3 + R4: Subscribe BEFORE reading backlog so events emitted during catch-up are buffered & deduplicated.
  unsub=ledger.subscribe(ev=>{
   if(ev.pairId!==d.pairId)return
   if(replaying){buffered.push(ev);return}
   if(ev.cursor<=lastCursor)return
   try{
    const cur=authorize(peer,key,transport)
    if(cur.pairId!==d.pairId)throw Error('changed')
    lastCursor=ev.cursor
    writeEv({...ev,replay:false})
   }catch{cleanup();if(!res.writableEnded)res.end()}
  })

  const hist=ledger.eventsSince(d.pairId,clientGen,afterCursor,2000)
  if(hist.expired){
   writeEv({type:'cursor_expired',reason:hist.reason,generation:hist.generation,cursor:hist.cursor})
   cleanup();res.end()
   return
  }
  for(const ev of hist.events){
   writeEv({...ev,replay:true})
   if(ev.cursor>lastCursor)lastCursor=ev.cursor
  }
  writeEv({type:'replay_done',generation:hist.generation,cursor:lastCursor})
  replaying=false
  for(const ev of buffered){
   if(ev.cursor<=lastCursor)continue
   lastCursor=ev.cursor
   writeEv({...ev,replay:false})
  }
  buffered.length=0
  // Ephemeral measurements bypass the durable ledger and its replay cursor.
  if(body.liveMetrics===true&&!closed){
   const publish=()=>{
    if(closed||res.writableEnded||res.writableNeedDrain)return
    const now=Date.now(),samples=[]
    for(const run of runs.values()){
     if(run.pairId!==d.pairId||run.status!=='running'||run.finishedAt)continue
     const age=now-run.rate?.sampledAt
     samples.push({taskId:run.id,elapsedMs:Math.max(0,now-run.createdAt),
      tps:age>=0&&age<2500&&run.rate.tps>0?run.rate.tps:0})
    }
    if(!samples.length)return
    try{
     if(authorize(peer,key,transport).pairId!==d.pairId)throw Error('changed')
     writeEv({type:'task_metrics',pairId:d.pairId,generation:hist.generation,samples})
    }catch{cleanup();if(!res.writableEnded)res.end()}
   }
   metricsTimer=setInterval(publish,1500)
   publish()
  }
 }

 function handleStream(req,res,body,peer,key,transport){
  authorize(peer,key,transport)
  const runId=typeof body.runId==='string'?body.runId:''
  const afterSeq=Number.isInteger(body.afterSeq)&&body.afterSeq>=0?body.afterSeq:0
  const run=runs.get(runId)
  if(!run){
   res.writeHead(404,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'})
   res.end(JSON.stringify({error:'missing'}))
   return
  }
  req.setTimeout(0)
  res.setTimeout(0)
  req.socket?.setNoDelay?.(true)
  res.writeHead(200,{
   'Content-Type':'text/event-stream; charset=utf-8',
   'Cache-Control':'no-cache, no-store, no-transform',
   'Content-Encoding':'identity',
   'Connection':'keep-alive',
   'X-Accel-Buffering':'no'
  })
  res.flushHeaders?.()
  res.write(': open\n\n')
  // Piggyback measurements at delivery time, preserving the existing seq/replay contract.
  let nextSample=0
  const writeEv=ev=>{
   if(run.status==='running'&&(performance.now()>=nextSample||ev.type==='tool_start'||ev.type==='parameters')){
    ev={...ev,progress:run.metrics.read()}
    nextSample=performance.now()+500
   }
   // Compute age when sending, including buffered events on reconnect.
   if(ev.type==='tool_start')ev={...ev,elapsedMs:Math.max(0,Date.now()-ev.startedAt)}
   if(ev.type==='rate')ev={...ev,ageMs:Math.max(0,Date.now()-ev.sampledAt)}
   if(!res.writableEnded)res.write(`data: ${JSON.stringify(ev)}\n\n`)
  }
  let closed=false
  const cleanup=()=>{
   if(closed)return
   closed=true
   clearInterval(hb)
   run.listeners.delete(onEv)
  }
  const onEv=ev=>{
   try{
    authorize(peer,key,transport)
    writeEv(ev)
    if(ev.type==='done'||ev.type==='error'||ev.type==='aborted'){cleanup();res.end()}
   }catch{
    cleanup();if(!res.writableEnded)res.end()
   }
  }
  const hb=setInterval(()=>{
   try{
    authorize(peer,key,transport)
    if(!res.writableEnded)res.write(': ping\n\n')
   }catch{cleanup();if(!res.writableEnded)res.end()}
  },8000)
  req.on('close',cleanup)
  res.on('close',cleanup)

  const floor=(run.events[0]?.ev.seq??run.seq+1)-1
  if(afterSeq<floor)writeEv({type:'gap',seq:floor,row:run.row})
  for(const {ev} of run.events){
   if(ev.seq>afterSeq)writeEv(ev)
  }
  if(run.status!=='running'){
   cleanup();res.end();return
  }
  run.listeners.add(onEv)
 }

 function serveApk(res,info){
  res.writeHead(200,{
   'Content-Type':'application/vnd.android.package-archive',
   'Content-Disposition':'attachment; filename="AgentHub.apk"',
   'Content-Length':String(info.size),
   'X-Apk-Sha256':info.sha256,
   'X-Apk-Version':info.version,
   'X-Apk-Code':String(info.code),
   'Cache-Control':'no-store'
  })
  fs.createReadStream(apkPath).on('error',()=>res.destroy()).pipe(res)
 }

 function createServer({tls=null,tunnel=false,transport=null}={}){
  const kindTransport=transport||(tunnel?'tunnel':'tailscale')
  const logTag=kindTransport==='easytier'?'et':(kindTransport==='tunnel'?'cf':'ts')
  const handler=async(req,res)=>{
   const t0=Date.now(), peer=req.socket.remoteAddress||'', url=req.url||''
   const logNet=(ev,extra='')=>{
    try{fs.appendFileSync(path.join(dir,'net.log'),`${new Date().toISOString()} ${logTag}:${ev} peer=${peer} url=${url.split('?')[0].slice(0,40)} ${extra}\n`)}catch{}
   }
   const send=(status,result)=>{
    if(res.headersSent)return
    const raw=Buffer.from(JSON.stringify(result),'utf8')
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Content-Length':String(raw.length),'Connection':'close'})
    res.end(raw)
    logNet('res',`status=${status} bytes=${raw.length} ms=${Date.now()-t0}`)
   }
   try{
    // Temporary one-time QR APK download over tunnel: GET /dl/<64hex>/AgentHub.apk
    if(kindTransport==='tunnel'&&req.method==='GET'&&url.startsWith('/dl/')){
     const cfg=load(dlFile)
     const info=readUpdateInfo()
     if(!isLoopback(peer)||!cfg||cfg.expires<Date.now()||!info||url!=='/dl/'+cfg.secret+'/AgentHub.apk'){
      res.writeHead(403,{'Cache-Control':'no-store'});res.end();return
     }
     logNet('dl_apk',`bytes=${info.size}`)
     serveApk(res,info)
     return
    }
    if(req.method!=='POST'||req.headers.origin)problem(403,'denied')
    const key=req.headers.authorization?.match(/^Bearer ([0-9a-f]{64})$/)?.[1]
    const ct=String(req.headers['content-type']||'')

    // Binary chunk upload route dispatched BEFORE the 32 KiB JSON parser!
    if(url==='/uploads/chunk'){
     if(!ct.startsWith('application/octet-stream'))problem(415,'invalid')
     const d=authorize(peer,key,kindTransport)
     if(!d.control)problem(403,'readonly')
     if(!d.upload)problem(403,'uploadDisabled')
     const uploadId=String(req.headers['x-upload-id']||'')
     const offset=Number.parseInt(String(req.headers['x-upload-offset']||''),10)
     if(!Number.isInteger(offset)||offset<0)problem(400,'invalid')
     let size=0
     const chunks=[]
     for await(const chunk of req){
      size+=chunk.length
      if(size>MAX_CHUNK_BYTES)problem(413,'fileTooLarge')
      chunks.push(chunk)
     }
     const result=uploads.appendChunk({pairId:d.pairId,uploadId,offset,buffer:Buffer.concat(chunks)})
     send(200,result)
     return
    }

    if(!ct.startsWith('application/json'))problem(403,'denied')
    if(url==='/apk'){
     authorize(peer,key,kindTransport)
     const info=readUpdateInfo()
     if(!info)problem(404,'missing')
     logNet('ota_apk',`ver=${info.version} bytes=${info.size}`)
     serveApk(res,info)
     return
    }
    let size=0,data=[]
    for await(const chunk of req){size+=chunk.length;if(size>32768)problem(413,'invalid');data.push(chunk)}
    let body;try{body=JSON.parse(Buffer.concat(data))}catch{problem(400,'invalid')}
    if(!body||typeof body!=='object')problem(400,'invalid')
    if(url==='/stream'){
     logNet('stream_open')
     handleStream(req,res,body,peer,key,kindTransport)
     return
    }
    if(url==='/tasks/events'){
     logNet('tasks_events_open')
     handleTaskEvents(req,res,body,peer,key,kindTransport)
     return
    }
    if(url==='/artifacts/chunk'){
     const d=authorize(peer,key,kindTransport)
     if(!d.artifacts)problem(403,'artifactsDisabled')
     const cidChunk=typeof body.collabId==='string'?body.collabId.trim():''
     const origChunk=typeof body.originDevice==='string'?body.originDevice.trim():''
     const uniqueChunk=(cidChunk&&origChunk)?await orchestration.isCollabOriginUnique({pairId:d.pairId,collabId:cidChunk,allowedProjects:d.allowedProjects}):true
     const chunk=artifacts.readArtifactChunk({
      pairId:d.pairId,
      artifactId:typeof body.artifactId==='string'?body.artifactId.trim():'',
      offset:Number.isSafeInteger(body.offset)?body.offset:0,
      length:Number.isInteger(body.length)?Math.min(body.length,MAX_ARTIFACT_CHUNK_BYTES):MAX_ARTIFACT_CHUNK_BYTES,
      expectedVersion:Number.isInteger(body.expectedVersion)?body.expectedVersion:0,
      expectedSha256:typeof body.expectedSha256==='string'?body.expectedSha256.trim():'',
      taskId:typeof body.taskId==='string'?body.taskId.trim():'',
      collabId:cidChunk,
      originDevice:origChunk,
      allowLegacyUnscopedOrigin:uniqueChunk,
      allowedProjects:d.allowedProjects
     })
     res.writeHead(200,{
      'Content-Type':'application/octet-stream',
      'Content-Length':String(chunk.buffer.length),
      'X-Artifact-Offset':String(chunk.offset),
      'X-Artifact-Next-Offset':String(chunk.nextOffset),
      'X-Artifact-Total':String(chunk.totalSize),
      'X-Artifact-Sha256':chunk.sha256,
      'X-Artifact-Version':String(chunk.version),
      'X-Artifact-Eof':chunk.eof?'1':'0',
      'Cache-Control':'no-store',
      'Connection':'close'
     })
     res.end(chunk.buffer)
     logNet('artifact_chunk',`bytes=${chunk.buffer.length} eof=${chunk.eof?1:0}`)
     return
    }
    const result=await dispatch(url,body,peer,key,kindTransport)
    send(200,result)
   }catch(e){send(e.status||503,{error:e.status||errors.has(e.message)?e.message:'unavailable',...(e.extra&&typeof e.extra==='object'?e.extra:{})})}
  }
  const server=tls?https.createServer({...tls,minVersion:'TLSv1.2'},handler):http.createServer(handler)
  server.requestTimeout=0
  server.headersTimeout=15000
  server.maxConnections=64
  return server
 }

 return {
  createServer,
  ledger,
  uploads,
  artifacts,
  orchestration,
  close(){
   clearInterval(cleanupTimer)
   for(const [iid,w] of [...pendingWaiters]){
    clearTimeout(w.timer)
    pendingWaiters.delete(iid)
    try{w.resolve({action:'cancel'})}catch{}
   }
   uploads.close()
   artifacts.close()
   codexRt.close()
   piRt.close()
   ledger.close()
   try{database.close()}catch{}
  }
 }
}

// Backwards-compatible wrapper for tests
export function makeHub({dir,tls,adapter,apkPath='',versionPath='',tunnel=false,transport=null,collabExporter=null,artifactShareChecker=null,codexRuntime=null,piRuntime=null,clock=null}){
 const core=makeCore({dir,adapter,apkPath,versionPath,collabExporter,artifactShareChecker,codexRuntime,piRuntime,clock})
 const srv=core.createServer({tls,tunnel,transport})
 srv.on('close',()=>core.close())
 return srv
}
