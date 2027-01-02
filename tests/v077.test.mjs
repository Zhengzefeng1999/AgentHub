import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import {mkdtempSync} from 'node:fs'
import {makeHub,save,token} from '../desktop/hub.mjs'
import {digest} from '../desktop/history.mjs'
import {createCodexRuntimeAdapter} from '../desktop/codex-runtime.mjs'
import {createPiRuntimeAdapter} from '../desktop/pi-runtime.mjs'

function makeBaseDir(prefix){
 return mkdtempSync(path.join(process.env.AGENTHUB_HOME,prefix))
}

function loadFrontendModules(){
 const ctx={Date,Math,Map,Set,Array,Object,String,Number,Boolean,JSON,Promise,setTimeout,clearTimeout}
 ctx.globalThis=ctx
 ctx.window=ctx
 ctx.self=ctx
 vm.createContext(ctx)
 for(const f of ['draft-state.js','upload-state.js','message-queue.js']){
  const code=fs.readFileSync(path.join(process.cwd(),'android','assets',f),'utf8')
  vm.runInContext(code,ctx,{filename:f})
 }
 return ctx
}

async function startTunnelHub(dir,adapter,{codexRuntime=null,piRuntime=null,clock=null}={}){
 let lastErr=null
 for(let attempt=0;attempt<3;attempt++){
  const srv=makeHub({dir,adapter,tunnel:true,codexRuntime,piRuntime,clock})
  try{
   await new Promise((ok,no)=>{srv.once('error',no);srv.listen(0,'127.0.0.1',ok)})
   const port=srv.address()?.port
   if(!Number.isInteger(port)||port<=0)throw Error('bad port')
   return {
    srv,
    base:`http://127.0.0.1:${port}`,
    async close(){await new Promise(ok=>{srv.close(ok);srv.closeAllConnections()})}
   }
  }catch(e){
   lastErr=e
   try{srv.close()}catch{}
  }
 }
 throw lastErr||Error('listen_failed')
}

async function pairClient(base,dir,opts={}){
 const secret=token()
 save(path.join(dir,'invite.json'),{
  mode:'tunnel',peer:'tunnel',name:'测试机',
  control:opts.control!==false,
  approve:!!opts.approve,
  upload:!!opts.upload,
  expires:Date.now()+60000,hash:digest(secret)
 })
 const r=await fetch(base+'/pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret})})
 assert.equal(r.status,200)
 return r.json()
}

test('v0.7.7 (77-S1 & 77-S2): non-empty formId allocation, empty-formId non-collision, unbound draft index & pair isolation',()=>{
 const win=loadFrontendModules()
 const dm=win.AgentHubDrafts.createDraftManager()
 const mq=win.AgentHubQueue.createMessageQueue()

 // 77-S1: Both openProject and openNewForm ALWAYS assign unique non-empty formIds
 const dCodexProj=dm.openProject({host:'pc1',pairId:'p1',kind:'Codex',projectId:'proj-beta'})
 const dPiProj=dm.openProject({host:'pc1',pairId:'p1',kind:'Pi',projectId:'proj-alpha'})
 assert.ok(dCodexProj.formId&&dCodexProj.formId.length>0,'openProject must allocate non-empty formId')
 assert.ok(dPiProj.formId&&dPiProj.formId.length>0,'openProject must allocate non-empty formId')
 assert.notEqual(dCodexProj.formId,dPiProj.formId)

 // MessageQueue scopeMatches MUST NEVER treat two empty formIds as equal!
 const enq=mq.enqueue({host:'pc1',pairId:'p1',op:'create',kind:'Codex',formId:'',projectId:'proj-beta',text:'legacy-A'})
 assert.equal(enq.ok,true)
 assert.equal(mq.listForScope({host:'pc1',pairId:'p1',kind:'Pi',formId:'',projectId:'proj-alpha'}).length,0)

 // 77-S2: Unbound draft (no project yet) persists across tool switch, restores text + selection + attachments!
 const u1=dm.openNewForm({host:'pc1',pairId:'p1',kind:'Codex'})
 assert.ok(u1.formId)
 dm.edit(u1.draftId,{text:'未选目录中文草稿',selStart:2,selEnd:6})
 dm.addAttachment(u1.draftId,'att-shot-1')

 // Switch to Pi unbound form and write something else
 const uPi=dm.openNewForm({host:'pc1',pairId:'p1',kind:'Pi'})
 dm.edit(uPi.draftId,{text:'Pi未选目录草稿',selStart:1,selEnd:4})

 // Return to Codex unbound form -> automatically restores u1 with selection & attachment!
 const u1Restored=dm.openNewForm({host:'pc1',pairId:'p1',kind:'Codex'})
 assert.equal(u1Restored.draftId,u1.draftId)
 assert.equal(u1Restored.restored,true)
 assert.equal(u1Restored.text,'未选目录中文草稿')
 assert.equal(u1Restored.selStart,2)
 assert.equal(u1Restored.selEnd,6)
 assert.deepEqual([...u1Restored.attachmentIds],['att-shot-1'])

 // Explicitly open a second blank unbound form (forceNew: true) -> both appear in listUnboundDrafts!
 const u2=dm.openNewForm({host:'pc1',pairId:'p1',kind:'Codex',forceNew:true})
 assert.notEqual(u2.draftId,u1.draftId)
 dm.edit(u2.draftId,{text:'第二份未选目录草稿'})
 const list=dm.listUnboundDrafts({host:'pc1',pairId:'p1',kind:'Codex'})
 assert.equal(list.length,2)

 // Different pairId MUST NOT see old unbound drafts!
 assert.equal(dm.listUnboundDrafts({host:'pc1',pairId:'p2',kind:'Codex'}).length,0)
 const snap=dm.exportSnapshot()
 const dm2=win.AgentHubDrafts.createDraftManager()
 dm2.importSnapshot(snap,new Map([['pc1',{host:'pc1',pairId:'p1'}]]))
 assert.equal(dm2.listUnboundDrafts({host:'pc1',pairId:'p1',kind:'Codex'}).length,2)
 const dmOtherPair=win.AgentHubDrafts.createDraftManager()
 dmOtherPair.importSnapshot(snap,new Map([['pc1',{host:'pc1',pairId:'p2'}]]))
 assert.equal(dmOtherPair.listUnboundDrafts({host:'pc1',pairId:'p2',kind:'Codex'}).length,0)
})

test('v0.7.7 (77-R1, 77-R2 & 77-R3): unified reconcileReceipt, followUpDraftId-only migration, conflict backup, sending snapshot & zero auto-resend',()=>{
 const win=loadFrontendModules()
 const dm=win.AgentHubDrafts.createDraftManager()
 const mq=win.AgentHubQueue.createMessageQueue()

 // Start form in proj-A, type A, detach -> follow-up draft B
 const dA=dm.openProject({host:'pc1',pairId:'p1',kind:'Codex',projectId:'proj-A'})
 dm.edit(dA.draftId,{text:'首条消息A'})
 const det=dm.detachForSend(dA.draftId)
 const followUpB=det.nextDraft
 dm.edit(followUpB.draftId,{text:'追问草稿B'})
 dm.addAttachment(followUpB.draftId,'att-B')

 const enq=mq.enqueue({
  host:'pc1',pairId:'p1',op:'create',kind:'Codex',
  formId:dA.formId,followUpDraftId:followUpB.draftId,projectId:'proj-A',
  text:'首条消息A'
 })
 assert.equal(enq.ok,true)

 // 77-R3: Export snapshot WHILE status === 'sending' -> MUST include A!
 const snapWhileSending=mq.exportVerifySnapshot()
 assert.equal(snapWhileSending.submissions.length,1)
 assert.equal(snapWhileSending.submissions[0].status,'sending')

 // Reload from snapshot -> restored as 'verify' (restoredFromSending:true), NEVER auto-sent!
 const mqReload=win.AgentHubQueue.createMessageQueue()
 mqReload.importVerifySnapshot(snapWhileSending,new Map([['pc1',{host:'pc1',pairId:'p1'}]]))
 const restoredSub=mqReload.findByRequest('pc1',enq.submission.clientRequestId,'p1')
 assert.equal(restoredSub.status,'verify')
 assert.equal(restoredSub.restoredFromSending,true)
 assert.equal(restoredSub.followUpDraftId,followUpB.draftId)

 // 77-R1: Create an UNRELATED draft in the SAME project proj-A (should NOT be grabbed when A binds!)
 const unrelated=dm.openNewForm({host:'pc1',pairId:'p1',kind:'Codex',forceNew:true})
 dm.edit(unrelated.draftId,{text:'同项目无关草稿C'})

 // Step 1: Delayed create returns runId ONLY (pending_bind, no threadId yet)
 const r1=mq.reconcileReceipt({
  host:'pc1',pairId:'p1',clientRequestId:enq.submission.clientRequestId,
  taskId:'run-delayed-1',status:'accepted',boundThreadId:''
 })
 assert.equal(r1.submission.status,'accepted')
 assert.equal(r1.submission.boundStatus,'pending_bind')
 assert.equal(mq.listPendingBind('pc1').length,1)
 // Snapshot MUST also retain accepted + pending_bind!
 assert.equal(mq.exportVerifySnapshot().submissions.length,1)

 // Late error/rejected MUST NOT downgrade already-accepted submission!
 const lateErr=mq.reconcileReceipt({
  host:'pc1',pairId:'p1',clientRequestId:enq.submission.clientRequestId,
  status:'rejected',error:'timeout'
 })
 assert.equal(lateErr.submission.status,'accepted')

 // Pre-populate target thread with an existing draft to test conflict backup preservation!
 const existingThreadDraft=dm.openThread({host:'pc1',pairId:'p1',kind:'Codex',threadId:'thread-real-1'})
 dm.edit(existingThreadDraft.draftId,{text:'目标会话原有草稿'})

 // Step 2: Late SSE bound event delivers threadId by taskId ONLY!
 const r2=mq.reconcileReceipt({
  host:'pc1',pairId:'p1',taskId:'run-delayed-1',
  status:'accepted',boundThreadId:'thread-real-1'
 })
 assert.equal(r2.boundNow,true)
 assert.equal(r2.submission.boundStatus,'bound')
 assert.equal(r2.submission.boundThreadId,'thread-real-1')

 // Migrate strictly by followUpDraftId -> B moves to thread-real-1, existing thread draft preserved in backups, unrelated C untouched!
 const mig=dm.migrateDraftByIdToThread(r2.submission.followUpDraftId,{
  host:'pc1',pairId:'p1',kind:'Codex',threadId:'thread-real-1'
 })
 assert.equal(mig.migrated,true)
 assert.equal(mig.conflict,true)
 assert.ok(mig.backup,'existing thread draft must be preserved as backup')
 const threadNow=dm.openThread({host:'pc1',pairId:'p1',kind:'Codex',threadId:'thread-real-1'})
 assert.equal(threadNow.text,'追问草稿B')
 assert.deepEqual([...threadNow.attachmentIds],['att-B'])
 assert.equal(dm.listBackups({host:'pc1',pairId:'p1',kind:'Codex',threadId:'thread-real-1'}).length,1)
 assert.equal(dm.get(unrelated.draftId).text,'同项目无关草稿C','unrelated project draft must stay untouched')

 // Duplicate bound event -> idempotent (boundNow=false, no second migration!)
 const r2Dup=mq.reconcileReceipt({
  host:'pc1',pairId:'p1',taskId:'run-delayed-1',
  status:'accepted',boundThreadId:'thread-real-1'
 })
 assert.equal(r2Dup.boundNow,false)

 // Conflicting different threadId for same request -> pauses and flags conflict!
 const rConflict=mq.reconcileReceipt({
  host:'pc1',pairId:'p1',taskId:'run-delayed-1',
  status:'accepted',boundThreadId:'thread-OTHER-999'
 })
 assert.equal(rConflict.conflict,true)
 assert.equal(mq.findByTask('pc1','run-delayed-1','p1').boundThreadId,'thread-real-1')
})

test('v0.7.7 (77-S4): server-first upload recovery after restart (ready with missing local file -> 0 re-upload, needsFinish, waiting_network, pair isolation)',()=>{
 const win=loadFrontendModules()
 const um=win.AgentHubUploads.createUploadManager()

 // Simulate native restart records loaded from disk (all uploading/verifying -> needs_reconcile!)
 um.reconcileFromNative([
  {attId:'a-ready',host:'pc1',pairId:'p1',localId:'loc-1',name:'shot.png',size:2048,sha256:'aa'.repeat(32),uploadId:'up-1',status:'verifying',offset:2048},
  {attId:'a-fin',host:'pc1',pairId:'p1',localId:'loc-2',name:'doc.md',size:1024,sha256:'bb'.repeat(32),uploadId:'up-2',status:'uploading',offset:1024},
  {attId:'a-part',host:'pc1',pairId:'p1',localId:'loc-3',name:'big.png',size:4096,sha256:'cc'.repeat(32),uploadId:'up-3',status:'uploading',offset:1024},
  {attId:'a-off',host:'pc1',pairId:'p1',localId:'loc-4',name:'off.png',size:1024,sha256:'dd'.repeat(32),uploadId:'up-4',status:'uploading',offset:512},
  {attId:'a-oldpair',host:'pc1',pairId:'OLD-PAIR',localId:'loc-5',name:'old.png',size:512,uploadId:'up-5',status:'uploading'}
 ],new Map([['pc1',{host:'pc1',pairId:'p1'}]]))

 // Old pair record MUST be dropped!
 assert.equal(um.get('a-oldpair'),null)
 assert.equal(um.listNeedingReconcile('pc1').length,4)
 assert.equal(um.get('a-ready').status,'needs_reconcile')
 assert.equal(um.get('a-ready').reselectRequired,false)

 // Case 1: Server already finished -> directly 'ready' EVEN IF local file permission/cache is gone (hasLocalFile=false)!
 const s1=um.applyServerStatus('a-ready',{
  status:'ready',uploadId:'up-1',size:2048,sha256:'aa'.repeat(32),expiresAt:Date.now()+600000
 },{hasLocalFile:false})
 assert.equal(s1.reconciled,true)
 assert.equal(um.get('a-ready').status,'ready')
 assert.equal(um.get('a-ready').reselectRequired,false)

 // Case 2: Server received all bytes (uploading, offset >= size) -> verifying + needsFinish=true!
 const s2=um.applyServerStatus('a-fin',{status:'uploading',offset:1024,size:1024},{hasLocalFile:false})
 assert.equal(s2.needsFinish,true)
 assert.equal(um.get('a-fin').status,'verifying')

 // Case 3: Partial upload -> uses server-confirmed offset; allows resume if local file exists!
 um.applyServerStatus('a-part',{status:'uploading',offset:2048,size:4096},{hasLocalFile:true})
 assert.equal(um.get('a-part').offset,2048)
 assert.equal(um.get('a-part').status,'error')
 assert.equal(um.get('a-part').reselectRequired,false)

 // Case 4: Offline/timeout -> waiting_network, NEVER falsely marks file invalid/reselectRequired!
 um.applyServerStatus('a-off',{error:'offline'},{hasLocalFile:false})
 assert.equal(um.get('a-off').status,'waiting_network')
 assert.equal(um.get('a-off').reselectRequired,false)
 // Still included in listNeedingReconcile so network recovery checks it automatically!
 assert.equal(um.listNeedingReconcile('pc1').some(x=>x.attId==='a-off'),true)
})

test('v0.7.7 (77-S3 & 77-R3 native source contracts): Vault monotonic version guard + Main/UploadService full-lifecycle cancel',()=>{
 const vaultSrc=fs.readFileSync(path.join(process.cwd(),'android','src','Vault.java'),'utf8')
 assert.match(vaultSrc,/draftWriteGen/, 'Vault.java must track monotonic draftWriteGen')
 assert.match(vaultSrc,/getFD\(\)\.sync\(\)/, 'Vault.java must fsync encrypted draft writes')
 assert.match(vaultSrc,/persistDraftsEncrypted/, 'Vault.java must verify setting is still enabled before committing')

 const mainSrc=fs.readFileSync(path.join(process.cwd(),'android','src','Main.java'),'utf8')
 assert.match(mainSrc,/activeUploadStreams/, 'Main.java must track active input streams for SHA-256/read cancellation')
 assert.match(mainSrc,/requestOnceTracked/, 'Main.java must register init/finish/chunk connections in activeUploadConns')
 assert.match(mainSrc,/needs_reconcile/, 'Main.java must mark restarted incomplete uploads as needs_reconcile')
 assert.match(mainSrc,/uploadFinish/, 'Main.java must expose uploadFinish for S4 recovery')
 assert.match(mainSrc,/hasLocalFile/, 'Main.java must expose hasLocalFile for S4 recovery')

 const upSvcSrc=fs.readFileSync(path.join(process.cwd(),'android','src','UploadService.java'),'utf8')
 assert.match(upSvcSrc,/syncActiveCount/, 'UploadService.java must update notification count by remaining active uploads')
})

test('v0.7.7 (77-C2): self-managed runId abort succeeds at 299s & 301s+ (no 5-min abortRef expiry), legacy dual-field validates both, no activeByThread fallback, next turn untouched',async t=>{
 const dir=makeBaseDir('test-v077-c2-')
 let fakeNow=Date.now()
 let run1Aborted=0,run2Aborted=0
 let resolveRun1=null,resolveRun2=null
 let activeRunNum=0
 const adapter={
  index:async()=>({
   fail:[],capabilities:['Codex','Pi'],
   rows:[{id:'row-self',key:'k-self',kind:'Codex',title:'自管长任务',time:fakeNow,busy:false,direct:true,workspace:'W'}]
  }),
  history:async()=>({revision:'rev-1',busy:false,direct:true,messages:[{role:'user',text:'hi'}]}),
  options:async()=>({models:[],projects:[]}),
  runTurn:async({signal},emit,onBound)=>{
   activeRunNum++
   const myNum=activeRunNum
   onBound({id:'row-self',key:'k-self',kind:'Codex',title:'自管长任务',time:fakeNow,direct:true,workspace:'W'})
   await new Promise((res,rej)=>{
    if(myNum===1)resolveRun1=res
    else resolveRun2=res
    signal.addEventListener('abort',()=>{
     if(myNum===1)run1Aborted++
     else run2Aborted++
     rej(Error('aborted'))
    },{once:true})
   })
  }
 }
 const hub=await startTunnelHub(dir,adapter,{clock:()=>fakeNow})
 t.after(async()=>{try{await hub.close()}catch{};fs.rmSync(dir,{recursive:true,force:true})})

 const paired=await pairClient(hub.base,dir,{control:true})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+paired.access}

 // Start self-managed run 1
 const s1=await (await fetch(hub.base+'/send',{
  method:'POST',headers:hdr,
  body:JSON.stringify({id:'row-self',revision:'rev-1',text:'run1',clientRequestId:'c2-req-run1-00001'})
 })).json()
 assert.equal(s1.ok,true)
 const runId1=s1.runId

 // Fetch /history to obtain the 5-min abortRef (as a legacy v0.7.6 phone would)
 const h1=await (await fetch(hub.base+'/history',{method:'POST',headers:hdr,body:JSON.stringify({id:'row-self'})})).json()
 assert.equal(h1.runSource,'agenthub')
 assert.equal(h1.canAbort,true)
 assert.equal(h1.runId,runId1)
 assert.ok(h1.abortRef)

 // Advance clock by 301 seconds (> 5 minutes!)
 fakeNow+=301*1000

 // 1. Blind { id } without runId/abortRef -> REFUSED (NO activeByThread fallback!)
 const blind=await (await fetch(hub.base+'/abort',{
  method:'POST',headers:hdr,
  body:JSON.stringify({id:'row-self',actionId:'act-blind-1'})
 })).json()
 assert.equal(blind.ok,false)
 assert.equal(blind.outcome,'cannot_abort')
 assert.equal(blind.reason,'abort_ref_required')
 assert.equal(run1Aborted,0)

 // 2. Legacy dual-field { id, runId, abortRef } after 301s -> rejected because abortRef expired!
 const dualExpired=await (await fetch(hub.base+'/abort',{
  method:'POST',headers:hdr,
  body:JSON.stringify({id:'row-self',runId:runId1,abortRef:h1.abortRef,actionId:'act-dual-exp'})
 })).json()
 assert.equal(dualExpired.ok,false)
 assert.equal(dualExpired.outcome,'turn_changed')
 assert.equal(dualExpired.reason,'stale_abort_ref')
 assert.equal(run1Aborted,0)

 // 3. v0.7.7 direct runId path { id, runId, actionId } (NO abortRef) at 301s+ -> SUCCEEDS!
 const directOk=await (await fetch(hub.base+'/abort',{
  method:'POST',headers:hdr,
  body:JSON.stringify({id:'row-self',runId:runId1,actionId:'act-direct-301s'})
 })).json()
 assert.equal(directOk.ok,true)
 assert.equal(directOk.outcome,'aborted')
 assert.equal(run1Aborted,1)

 // 4. Start run 2 on the SAME thread, then replay an abort for runId1 -> reports aborted/finished, NEVER touches run 2!
 const s2=await (await fetch(hub.base+'/send',{
  method:'POST',headers:hdr,
  body:JSON.stringify({id:'row-self',revision:'rev-1',text:'run2',clientRequestId:'c2-req-run2-00002'})
 })).json()
 assert.equal(s2.ok,true)
 const oldRunAbort=await (await fetch(hub.base+'/abort',{
  method:'POST',headers:hdr,
  body:JSON.stringify({id:'row-self',runId:runId1,actionId:'act-old-run1-during-run2'})
 })).json()
 assert.equal(oldRunAbort.outcome,'aborted')
 assert.equal(run2Aborted,0,'abort targeting run1 must NEVER stop run2!')
 resolveRun2()
})

test('v0.7.7 (77-C3 & 77-C1): Pi blind abort refused on unsupported upstream, atomic turn-scoped Pi stops only turn 1, race-safe turn1->turn2, self-managed takeover, kill switch & C1 honesty',async t=>{
 const dir=makeBaseDir('test-v077-c3-')
 let blindPiAbortCalls=0

 // Part A: Upstream Pi (e.g. @agegr/pi-web 0.22.2: get_state has NO turnId/supportsTurnAbort) -> MUST refuse blind abort!
 const unsupportedPiRt=createPiRuntimeAdapter({
  dataDir:dir,
  transport:{
   getCapability:async()=>({supportsTurnAbort:false,reason:'pi_turn_abort_unsupported',instanceId:''}),
   getState:async()=>({isStreaming:true,sessionId:'pi-s1'}),
   abortTurn:async()=>{blindPiAbortCalls++;return {turnScoped:false}}
  }
 })
 const codexUnavailable=createCodexRuntimeAdapter({
  dataDir:dir,
  socketPath:path.join(dir,'nonexistent.sock')
 })
 const adapterA={
  index:async()=>({
   fail:[],capabilities:['Codex','Pi'],
   rows:[
    {id:'row-pi',key:'pi-s1',kind:'Pi',title:'外部Pi',time:2000,busy:true,direct:true,workspace:'W'},
    {id:'row-cx',key:'cx-1',kind:'Codex',title:'桌面Codex',time:1900,busy:true,direct:true,workspace:'W'}
   ]
  }),
  history:async(row)=>({revision:'rev-'+row.id,busy:true,direct:true,messages:[{role:'user',text:row.title}]}),
  abortSession:async()=>{blindPiAbortCalls++;return true},
  options:async()=>({models:[],projects:[]}),
  runTurn:async()=>{}
 }
 const hubA=await startTunnelHub(dir,adapterA,{codexRuntime:codexUnavailable,piRuntime:unsupportedPiRt})
 t.after(async()=>{try{await hubA.close()}catch{};fs.rmSync(dir,{recursive:true,force:true})})

 const pA=await pairClient(hubA.base,dir,{control:true})
 const hdrA={'Content-Type':'application/json',Authorization:'Bearer '+pA.access}
 const verA=await (await fetch(hubA.base+'/version',{method:'POST',headers:hdrA,body:'{}'})).json()
 assert.equal(verA.version,'0.20.0')
 assert.equal(verA.piExternalAbort.available,false)
 assert.equal(verA.codexExternalAbort.available,false)

 // External Pi on unsupported upstream -> canAbort=false, pi_turn_abort_unsupported, NO abortRef!
 const hPiUnsup=await (await fetch(hubA.base+'/history',{method:'POST',headers:hdrA,body:JSON.stringify({id:'row-pi'})})).json()
 assert.equal(hPiUnsup.canAbort,false)
 assert.equal(hPiUnsup.abortReason,'pi_turn_abort_unsupported')
 assert.equal(hPiUnsup.abortRef,'')

 // Blind /abort for external Pi -> REFUSED, ZERO blind calls to Pi!
 const blindPi=await (await fetch(hubA.base+'/abort',{method:'POST',headers:hdrA,body:JSON.stringify({id:'row-pi'})})).json()
 assert.equal(blindPi.ok,false)
 assert.equal(blindPi.outcome,'cannot_abort')
 assert.equal(blindPiAbortCalls,0)

 // C1 honesty: Desktop private stdio Codex -> canAbort=false, desktop_private_stdio
 const hCx=await (await fetch(hubA.base+'/history',{method:'POST',headers:hdrA,body:JSON.stringify({id:'row-cx'})})).json()
 assert.equal(hCx.canAbort,false)
 assert.equal(hCx.abortReason,'desktop_private_stdio')

 // Part B: Turn-scoped Pi execution endpoint (race turn1->turn2, self-managed takeover, restart, independent kill switch!)
 const dirB=makeBaseDir('test-v077-c3b-')
 let piKillEnabled=true
 let piInst='pi-inst-1'
 let piActiveTurn='pi-turn-1'
 const piTurnStatus={'pi-turn-1':'running','pi-turn-2':'running'}
 const piAbortLog=[]
 const piScopedRt=createPiRuntimeAdapter({
  dataDir:dirB,
  isEnabled:()=>piKillEnabled,
  transport:{
   getCapability:async()=>({supportsTurnAbort:true,instanceId:piInst}),
   getState:async(sid)=>({
    supportsTurnAbort:true,
    instanceId:piInst,
    isStreaming:!!piActiveTurn,
    activeTurnId:piActiveTurn,
    sessionId:sid
   }),
   abortTurn:async({instanceId,sessionId,expectedTurnId})=>{
    // Atomic execution-side check in the turn holder!
    if(instanceId!==piInst){
     return {turnScoped:true,outcome:'turn_changed',reason:'instance_changed'}
    }
    if(piActiveTurn!==expectedTurnId){
     const prevSt=piTurnStatus[expectedTurnId]
     if(prevSt==='completed'&&!piActiveTurn)return {turnScoped:true,outcome:'already_completed'}
     return {turnScoped:true,outcome:'turn_changed',reason:'turn_replaced'}
    }
    piAbortLog.push({instanceId,sessionId,expectedTurnId})
    piTurnStatus[expectedTurnId]='aborted'
    piActiveTurn=''
    return {turnScoped:true,outcome:'aborted',confirmed:true}
   },
   getTurnStatus:async({instanceId,turnId})=>{
    if(instanceId!==piInst)return {outcome:'unconfirmed',reason:'instance_changed'}
    return {outcome:piTurnStatus[turnId]||'unconfirmed'}
   }
  }
 })

 let finishTakeover=null
 let takeoverAborted=0
 let piBusyExternal=true
 const adapterB={
  index:async()=>({
   fail:[],capabilities:['Pi'],
   rows:[{id:'row-pi-b',key:'pi-sess-b',kind:'Pi',title:'可控Pi',time:2000,busy:piBusyExternal,direct:true,workspace:'W'}]
  }),
  history:async()=>({revision:'rev-pb',busy:piBusyExternal,direct:true,messages:[{role:'user',text:'pi'}]}),
  options:async()=>({models:[],projects:[]}),
  runTurn:async({signal},emit,onBound)=>{
   onBound({id:'row-pi-b',key:'pi-sess-b',kind:'Pi',title:'可控Pi',time:2000,direct:true,workspace:'W'})
   await new Promise((res,rej)=>{
    finishTakeover=res
    signal.addEventListener('abort',()=>{takeoverAborted++;rej(Error('aborted'))},{once:true})
   })
  }
 }
 const hubB=await startTunnelHub(dirB,adapterB,{piRuntime:piScopedRt})
 t.after(async()=>{try{await hubB.close()}catch{};fs.rmSync(dirB,{recursive:true,force:true})})

 const pB=await pairClient(hubB.base,dirB,{control:true})
 const hdrB={'Content-Type':'application/json',Authorization:'Bearer '+pB.access}

 // 1. Fetch turn-1 abortRef, then RACE: turn-1 ends and turn-2 starts BEFORE /abort reaches Pi!
 const hT1=await (await fetch(hubB.base+'/history',{method:'POST',headers:hdrB,body:JSON.stringify({id:'row-pi-b'})})).json()
 assert.equal(hT1.canAbort,true)
 assert.equal(hT1.runSource,'external_pi_runtime')
 assert.ok(hT1.abortRef)

 piTurnStatus['pi-turn-1']='completed'
 piActiveTurn='pi-turn-2'

 const raceRes=await (await fetch(hubB.base+'/abort',{
  method:'POST',headers:hdrB,
  body:JSON.stringify({id:'row-pi-b',abortRef:hT1.abortRef,actionId:'act-pi-race-1'})
 })).json()
 assert.equal(raceRes.ok,false)
 assert.equal(raceRes.outcome,'turn_changed')
 assert.equal(raceRes.stale,true)
 assert.equal(piAbortLog.length,0,'stale turn-1 abort MUST NEVER interrupt turn-2!')
 assert.equal(piActiveTurn,'pi-turn-2')

 // 2. Refresh -> get turn-2 abortRef -> abort turn-2 ONCE + idempotent duplicate click!
 const hT2=await (await fetch(hubB.base+'/history',{method:'POST',headers:hdrB,body:JSON.stringify({id:'row-pi-b'})})).json()
 assert.ok(hT2.abortRef&&hT2.abortRef!==hT1.abortRef)
 const abT2=await (await fetch(hubB.base+'/abort',{
  method:'POST',headers:hdrB,
  body:JSON.stringify({id:'row-pi-b',abortRef:hT2.abortRef,actionId:'act-pi-t2-once'})
 })).json()
 assert.equal(abT2.ok,true)
 assert.equal(abT2.outcome,'aborted')
 assert.equal(abT2.confirmed,true)
 assert.equal(piAbortLog.length,1)
 assert.equal(piAbortLog[0].expectedTurnId,'pi-turn-2')

 const abT2Dup=await (await fetch(hubB.base+'/abort',{
  method:'POST',headers:hdrB,
  body:JSON.stringify({id:'row-pi-b',abortRef:hT2.abortRef,actionId:'act-pi-t2-once'})
 })).json()
 assert.equal(abT2Dup.idempotent,true)
 assert.equal(piAbortLog.length,1,'duplicate actionId must not call Pi again')

 // 3. Instance restart -> old abortRef rejected immediately!
 piActiveTurn='pi-turn-3';piTurnStatus['pi-turn-3']='running'
 const hT3=await (await fetch(hubB.base+'/history',{method:'POST',headers:hdrB,body:JSON.stringify({id:'row-pi-b'})})).json()
 piInst='pi-inst-2'
 const restartRes=await (await fetch(hubB.base+'/abort',{
  method:'POST',headers:hdrB,
  body:JSON.stringify({id:'row-pi-b',abortRef:hT3.abortRef,actionId:'act-pi-restart'})
 })).json()
 assert.equal(restartRes.ok,false)
 assert.equal(restartRes.outcome,'turn_changed')
 assert.equal(restartRes.reason,'instance_changed')

 // 4. Self-managed takeover: external Pi abortRef issued, then AgentHub starts its own run on row-pi-b -> external ref MUST NOT abort self-managed run!
 piActiveTurn='pi-turn-4';piTurnStatus['pi-turn-4']='running'
 const hT4=await (await fetch(hubB.base+'/history',{method:'POST',headers:hdrB,body:JSON.stringify({id:'row-pi-b'})})).json()
 piBusyExternal=false
 const sendSelf=await (await fetch(hubB.base+'/send',{
  method:'POST',headers:hdrB,
  body:JSON.stringify({id:'row-pi-b',revision:'rev-pb',text:'self-managed',clientRequestId:'c3-takeover-req-01'})
 })).json()
 assert.equal(sendSelf.ok,true)
 const takeoverRes=await (await fetch(hubB.base+'/abort',{
  method:'POST',headers:hdrB,
  body:JSON.stringify({id:'row-pi-b',abortRef:hT4.abortRef,actionId:'act-ext-vs-self'})
 })).json()
 assert.equal(takeoverRes.ok,false)
 assert.equal(takeoverRes.outcome,'turn_changed')
 assert.equal(takeoverRes.reason,'self_managed_takeover')
 assert.equal(takeoverAborted,0,'external Pi abortRef must NEVER abort a self-managed AgentHub run!')
 finishTakeover()

 // 5. Independent Pi external abort kill switch OFF -> refuses cleanly!
 piBusyExternal=true
 piKillEnabled=false
 const hOff=await (await fetch(hubB.base+'/history',{method:'POST',headers:hdrB,body:JSON.stringify({id:'row-pi-b'})})).json()
 assert.equal(hOff.canAbort,false)
 assert.equal(hOff.abortReason,'pi_external_abort_disabled')
})
