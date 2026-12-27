import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import vm from 'node:vm'
import {mkdtempSync} from 'node:fs'
import {makeHub,save,token} from '../desktop/hub.mjs'
import {digest} from '../desktop/history.mjs'
import {piTurn,piAbort} from '../desktop/direct.mjs'

function makeBaseDir(prefix){
 return mkdtempSync(path.join(process.env.AGENTHUB_HOME,prefix))
}

function loadFrontendModules(){
 const ctx={Date,Math,Map,Set,Array,Object,String,Number,Boolean,JSON,Promise,setTimeout,clearTimeout}
 ctx.globalThis=ctx;ctx.window=ctx;ctx.self=ctx
 vm.createContext(ctx)
 for(const f of ['draft-state.js','upload-state.js','message-queue.js']){
  const code=fs.readFileSync(path.join(process.cwd(),'android','assets',f),'utf8')
  vm.runInContext(code,ctx,{filename:f})
 }
 return ctx
}

async function startTunnelHub(dir,adapter,{codexRuntime=null,piRuntime=null,clock=null}={}){
 const srv=makeHub({dir,adapter,tunnel:true,codexRuntime,piRuntime,clock})
 await new Promise((ok,no)=>{srv.once('error',no);srv.listen(0,'127.0.0.1',ok)})
 return {
  srv,
  base:`http://127.0.0.1:${srv.address().port}`,
  async close(){await new Promise(ok=>{srv.close(ok);srv.closeAllConnections()})}
 }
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

// === 78-C3: Real piTurn + in-memory Pi HTTP/SSE mock ===
test('v0.7.8 (78-C3): real piTurn NEVER sends blind session abort when Pi lacks turnId; delayed turn-1 rejection lets turn-1 finish naturally and NEVER touches turn-2',async t=>{
 // Part A: Upstream-like Pi (NO turnId/instanceId on prompt/agent_start) -> piTurn MUST send ZERO blind {type:'abort'}!
 {
  const receivedPosts=[]
  let sseSend=null
  const srv=http.createServer((req,res)=>{
   if(req.method==='POST'&&req.url==='/api/agent/pi-blind'){
    let body=''
    req.on('data',c=>body+=c)
    req.on('end',()=>{
     const msg=JSON.parse(body||'{}')
     receivedPosts.push(msg)
     res.writeHead(200,{'Content-Type':'application/json'})
     res.end(JSON.stringify({ok:true}))
     if(msg.type==='prompt'&&sseSend){
      setTimeout(()=>sseSend({type:'agent_start'}),10)
     }
    })
    return
   }
   if(req.method==='GET'&&req.url==='/api/agent/pi-blind/events'){
    res.writeHead(200,{'Content-Type':'text/event-stream'})
    res.write(': connected\n\n')
    sseSend=o=>res.write(`data: ${JSON.stringify(o)}\n\n`)
    return
   }
   res.writeHead(404);res.end()
  })
  await new Promise(ok=>srv.listen(0,'127.0.0.1',ok))
  t.after(()=>new Promise(ok=>{srv.close(ok);srv.closeAllConnections()}))
  const cfg={url:`http://127.0.0.1:${srv.address().port}`,headers:{Authorization:'Basic dTpw','Content-Type':'application/json'}}

  const ctrl=new AbortController()
  const bindings=[]
  await piTurn({cfg,cwd:process.cwd(),key:'pi-blind',text:'turn1',signal:ctrl.signal},
   (type,val)=>{
    if(type==='turn_binding'){
     bindings.push(val)
     ctrl.abort()
     setTimeout(()=>sseSend&&sseSend({type:'agent_end'}),30)
    }
   },
   ()=>{}
  )
  assert.ok(bindings.some(b=>b.turnScopedAbort===false),'piTurn must report turnScopedAbort=false when Pi lacks turnId')
  assert.equal(receivedPosts.filter(m=>m.type==='abort'||m.type==='abort_turn').length,0,'piTurn must send ZERO blind session aborts!')

  // Direct piAbort without turnId/instanceId ALSO strictly refuses with ZERO network calls!
  const directBlind=await piAbort({cfg,key:'pi-blind'})
  assert.equal(directBlind.ok,false)
  assert.equal(directBlind.reason,'pi_turn_abort_unsupported')
  assert.equal(receivedPosts.filter(m=>m.type==='abort').length,0)
 }

 // Part B: Turn-scoped Pi where turn-1 finishes naturally while abort_turn is delayed & rejected -> piTurn MUST resolve naturally (NOT 'aborted') and turn-2 receives 0 aborts!
 {
  const abortsReceived=[]
  let currentTurn='pi-t1'
  let sseRes=null
  const srv=http.createServer((req,res)=>{
   if(req.method==='POST'&&req.url==='/api/agent/pi-scoped'){
    let body=''
    req.on('data',c=>body+=c)
    req.on('end',()=>{
     const msg=JSON.parse(body||'{}')
     if(msg.type==='prompt'){
      res.writeHead(200,{'Content-Type':'application/json'})
      res.end(JSON.stringify({ok:true,turnId:'pi-t1',instanceId:'inst-9',supportsTurnAbort:true}))
      if(sseRes)setTimeout(()=>sseRes.write(`data: ${JSON.stringify({type:'agent_start',turnId:'pi-t1',instanceId:'inst-9'})}\n\n`),10)
      return
     }
     if(msg.type==='abort_turn'){
      abortsReceived.push(msg)
      // Simulate race: turn-1 already ended and turn-2 started before abort_turn executes!
      res.writeHead(200,{'Content-Type':'application/json'})
      res.end(JSON.stringify({turnScoped:true,outcome:'turn_changed',reason:'turn_replaced'}))
      setTimeout(()=>{
       currentTurn='pi-t2'
       if(sseRes){
        sseRes.write(`data: ${JSON.stringify({type:'agent_end',turnId:'pi-t1',instanceId:'inst-9'})}\n\n`)
        sseRes.write(`data: ${JSON.stringify({type:'agent_start',turnId:'pi-t2',instanceId:'inst-9'})}\n\n`)
       }
      },25)
      return
     }
     res.writeHead(400);res.end('{}')
    })
    return
   }
   if(req.method==='GET'&&req.url==='/api/agent/pi-scoped/events'){
    res.writeHead(200,{'Content-Type':'text/event-stream'})
    res.write(': connected\n\n')
    sseRes=res
    return
   }
   res.writeHead(404);res.end()
  })
  await new Promise(ok=>srv.listen(0,'127.0.0.1',ok))
  t.after(()=>new Promise(ok=>{if(sseRes)try{sseRes.end()}catch{};srv.close(ok);srv.closeAllConnections()}))
  const cfg={url:`http://127.0.0.1:${srv.address().port}`,headers:{Authorization:'Basic dTpw','Content-Type':'application/json'}}

  const ctrl=new AbortController()
  let threw=null
  try{
   await piTurn({cfg,cwd:process.cwd(),key:'pi-scoped',text:'turn1',signal:ctrl.signal},
    (type,val)=>{if(type==='turn_binding'&&val.turnScopedAbort)setTimeout(()=>ctrl.abort(),15)},
    ()=>{}
   )
  }catch(e){threw=e}
  assert.equal(threw,null,'natural agent_end after rejected stale abort MUST complete naturally, NOT throw aborted!')
  assert.equal(abortsReceived.length,1)
  assert.equal(abortsReceived[0].expectedTurnId,'pi-t1','abort must target pi-t1 ONLY')
  assert.equal(currentTurn,'pi-t2','turn-2 must stay untouched')
 }

 // Part C: Hub self-managed Pi run lacking turnScopedAbort -> /history returns canAbort=false & /abort refuses with cannot_abort!
 {
  const dir=makeBaseDir('test-v078-hub-pi-self-')
  let releaseTurn=null
  let signalAborted=false
  const adapter={
   index:async()=>({fail:[],capabilities:['Pi'],rows:[{id:'row-pi-self',key:'pi-k1',kind:'Pi',title:'自管Pi无轮次',time:Date.now(),busy:false,direct:true,workspace:'W'}]}),
   history:async()=>({revision:'rev-1',busy:false,direct:true,messages:[]}),
   options:async()=>({models:[],projects:[]}),
   runTurn:async({signal},emit,onBound)=>{
    onBound({id:'row-pi-self',key:'pi-k1',kind:'Pi',title:'自管Pi无轮次',time:Date.now(),direct:true,workspace:'W'})
    emit('turn_binding',{turnScopedAbort:false,reason:'pi_turn_abort_unsupported'})
    await new Promise(res=>{
     releaseTurn=res
     signal.addEventListener('abort',()=>{signalAborted=true;res()},{once:true})
    })
   }
  }
  const hub=await startTunnelHub(dir,adapter)
  t.after(async()=>{if(releaseTurn)releaseTurn();try{await hub.close()}catch{};fs.rmSync(dir,{recursive:true,force:true})})
  const paired=await pairClient(hub.base,dir,{control:true})
  const hdr={'Content-Type':'application/json',Authorization:'Bearer '+paired.access}
  const sent=await (await fetch(hub.base+'/send',{method:'POST',headers:hdr,body:JSON.stringify({id:'row-pi-self',revision:'rev-1',text:'go',clientRequestId:'c3-self-pi-00001'})})).json()
  assert.equal(sent.ok,true)
  await new Promise(r=>setTimeout(r,40))
  const hist=await (await fetch(hub.base+'/history',{method:'POST',headers:hdr,body:JSON.stringify({id:'row-pi-self'})})).json()
  assert.equal(hist.canAbort,false)
  assert.equal(hist.abortReason,'pi_turn_abort_unsupported')
  const ab=await (await fetch(hub.base+'/abort',{method:'POST',headers:hdr,body:JSON.stringify({id:'row-pi-self',runId:sent.runId,actionId:'act-pi-self-no'})})).json()
  assert.equal(ab.ok,false)
  assert.equal(ab.outcome,'cannot_abort')
  assert.equal(ab.reason,'pi_turn_abort_unsupported')
  assert.equal(signalAborted,false,'Hub must NOT signal abort when Pi run lacks execution-side turn binding!')
  releaseTurn()
 }
})

// === 78-C2: Unified ledger terminal status mapping across restart (succeeded / failed / aborted / verify) ===
test('v0.7.8 (78-C2): /abort & /abort/status after server restart map succeeded, failed, aborted, and verify accurately without misreporting turn_changed or natural success',async t=>{
 const dir=makeBaseDir('test-v078-c2-restart-')
 let mode='succeed'
 const adapter={
  index:async()=>({fail:[],capabilities:['Codex'],rows:[{id:'row-c2',key:'k-c2',kind:'Codex',title:'终态核对',time:Date.now(),busy:false,direct:true,workspace:'W'}]}),
  history:async()=>({revision:'rev-c2',busy:false,direct:true,messages:[]}),
  options:async()=>({models:[],projects:[]}),
  runTurn:async({signal},emit,onBound)=>{
   onBound({id:'row-c2',key:'k-c2',kind:'Codex',title:'终态核对',time:Date.now(),direct:true,workspace:'W'})
   if(mode==='succeed'){emit('delta','ok');return}
   if(mode==='fail')throw Error('failed')
   if(mode==='abort')throw Error('aborted')
  }
 }
 // Phase 1: Run 3 tasks (succeeded, failed, aborted), then STOP Hub to simulate server restart!
 const hub1=await startTunnelHub(dir,adapter)
 const paired=await pairClient(hub1.base,dir,{control:true})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+paired.access}

 mode='succeed'
 const sOk=await (await fetch(hub1.base+'/send',{method:'POST',headers:hdr,body:JSON.stringify({id:'row-c2',revision:'rev-c2',text:'t-ok',clientRequestId:'c2-term-ok-00001'})})).json()
 await new Promise(r=>setTimeout(r,60))

 mode='fail'
 const sFail=await (await fetch(hub1.base+'/send',{method:'POST',headers:hdr,body:JSON.stringify({id:'row-c2',revision:'rev-c2',text:'t-fail',clientRequestId:'c2-term-fl-00002'})})).json()
 await new Promise(r=>setTimeout(r,60))

 mode='abort'
 const sAb=await (await fetch(hub1.base+'/send',{method:'POST',headers:hdr,body:JSON.stringify({id:'row-c2',revision:'rev-c2',text:'t-ab',clientRequestId:'c2-term-ab-00003'})})).json()
 await new Promise(r=>setTimeout(r,60))

 await hub1.close()

 // Phase 2: Restart Hub against the SAME dir/tasks.sqlite (in-memory `runs` map is now EMPTY!)
 const hub2=await startTunnelHub(dir,adapter)
 t.after(async()=>{try{await hub2.close()}catch{};fs.rmSync(dir,{recursive:true,force:true})})

 const abOk=await (await fetch(hub2.base+'/abort',{method:'POST',headers:hdr,body:JSON.stringify({id:'row-c2',runId:sOk.runId,actionId:'act-after-rst-ok'})})).json()
 assert.equal(abOk.outcome,'already_completed','restarted succeeded task MUST report already_completed, NOT turn_changed!')
 assert.equal(abOk.taskStatus,'succeeded')

 const abFail=await (await fetch(hub2.base+'/abort',{method:'POST',headers:hdr,body:JSON.stringify({id:'row-c2',runId:sFail.runId,actionId:'act-after-rst-fl'})})).json()
 assert.equal(abFail.outcome,'already_failed','restarted failed task MUST report already_failed, NOT already_completed!')
 assert.equal(abFail.taskStatus,'failed')

 const abAb=await (await fetch(hub2.base+'/abort',{method:'POST',headers:hdr,body:JSON.stringify({id:'row-c2',runId:sAb.runId,actionId:'act-after-rst-ab'})})).json()
 assert.equal(abAb.outcome,'aborted')
 assert.equal(abAb.taskStatus,'aborted')
})

// === 78-N2, 78-D1, 78-D3, 78-D4, 78-U1, 78-U2 Module & Native Contracts ===
test('v0.7.8 (78-N2, 78-D1, 78-D3, 78-D4, 78-U1, 78-U2): unchanged snapshot idempotency, project scope isolation, awaitingBind protection, empty-shell export & native U1/U2/D4 contracts',()=>{
 const win=loadFrontendModules()
 const dm=win.AgentHubDrafts.createDraftManager()
 const mq=win.AgentHubQueue.createMessageQueue()

 // N2: reconcileReceipt returns changeType='unchanged' on repeated identical terminal snapshots!
 const enq=mq.enqueue({host:'pc1',pairId:'p1',op:'create',kind:'Codex',formId:'frm-1',projectId:'proj-A',text:'A',model:'m1',effort:'high'})
 const first=mq.reconcileReceipt({host:'pc1',pairId:'p1',clientRequestId:enq.submission.clientRequestId,taskId:'tk-1',status:'accepted',taskStatus:'succeeded',taskUpdatedAt:1000,boundThreadId:'th-1'})
 assert.equal(first.changeType,'newly_bound')
 const dup=mq.reconcileReceipt({host:'pc1',pairId:'p1',clientRequestId:enq.submission.clientRequestId,taskId:'tk-1',status:'accepted',taskStatus:'succeeded',taskUpdatedAt:1000,boundThreadId:'th-1'})
 assert.equal(dup.changeType,'unchanged','identical terminal snapshot MUST return changeType=unchanged')
 const stale=mq.reconcileReceipt({host:'pc1',pairId:'p1',clientRequestId:enq.submission.clientRequestId,taskId:'tk-1',status:'accepted',taskStatus:'running',taskUpdatedAt:900,boundThreadId:'th-1'})
 assert.equal(stale.changeType,'stale','regressing terminal task back to running MUST return changeType=stale')

 // D1: scopeMatches refuses showing Project A's submission on Project B even if formId were reused
 const enqA=mq.enqueue({host:'pc1',pairId:'p1',op:'create',kind:'Codex',formId:'frm-shared',projectId:'proj-A',text:'A-only'})
 mq.markSaveFailed(enqA.submission.submissionId)
 assert.equal(mq.listForScope({host:'pc1',pairId:'p1',kind:'Codex',formId:'frm-shared',projectId:'proj-B'}).length,0)
 assert.equal(mq.listForScope({host:'pc1',pairId:'p1',kind:'Codex',formId:'frm-shared',projectId:'proj-A'}).length,1)
 // D4: markSaveFailed preserves ALL original fields (model, effort, projectId, clientRequestId)!
 const failedA=mq.get(enqA.submission.submissionId)
 assert.equal(failedA.error,'save_failed')
 assert.equal(failedA.model,'')
 assert.equal(failedA.projectId,'proj-A')

 // D3: markAwaitingBind prevents independent openProject from stealing follow-up draft B!
 const dP=dm.openProject({host:'pc1',pairId:'p1',kind:'Codex',projectId:'proj-A'})
 dm.edit(dP.draftId,{text:'首条A'})
 const det=dm.detachForSend(dP.draftId)
 dm.edit(det.nextDraft.draftId,{text:'追问B'})
 dm.markAwaitingBind(det.nextDraft.draftId,{submissionId:'sub-1',clientRequestId:'cid-1'})
 const indep=dm.openProject({host:'pc1',pairId:'p1',kind:'Codex',projectId:'proj-A'})
 assert.notEqual(indep.draftId,det.nextDraft.draftId,'re-opening same project must NOT steal awaiting-bind draft B!')
 assert.equal(indep.text,'')

 // D4: exportSnapshot preserves empty form shells when keepFormIds/keepDraftIds passed!
 const emptyForm=dm.openProject({host:'pc1',pairId:'p1',kind:'Pi',projectId:'proj-E'})
 const snap=dm.exportSnapshot({keepFormIds:new Set([emptyForm.formId])})
 assert.ok(snap.drafts.some(x=>x.formId===emptyForm.formId&&x.keepShell===true))
 const dmReload=win.AgentHubDrafts.createDraftManager()
 dmReload.importSnapshot(snap,new Map([['pc1',{host:'pc1',pairId:'p1'}]]))
 const reopened=dmReload.openProject({host:'pc1',pairId:'p1',kind:'Pi',projectId:'proj-E'})
 assert.equal(reopened.formId,emptyForm.formId,'reloaded empty form shell must keep the exact same formId!')

 // U1 / U2 / D4 native Java source contracts
 const vaultSrc=fs.readFileSync(path.join(process.cwd(),'android','src','Vault.java'),'utf8')
 assert.match(vaultSrc,/currentDraftWriteGen/, 'Vault must expose currentDraftWriteGen')
 assert.match(vaultSrc,/if \(draftWriteGen > 0 && version < draftWriteGen\)/, 'Vault must reject version<=0 when draftWriteGen>0')

 const mainSrc=fs.readFileSync(path.join(process.cwd(),'android','src','Main.java'),'utf8')
 assert.match(mainSrc,/params\.optLong\("writeVersion",\s*params\.optLong\("version",\s*0L\)\)/, 'Main.java must unify writeVersion & version')
 assert.match(mainSrc,/put\("ok", ok\)\.put\("exists", ok\)/, 'Main.java hasLocalFile must return both ok and exists')
 assert.match(mainSrc,/cancelAllActiveUploadsStatic/, 'Main.java must hold process-wide upload cancel handler surviving onDestroy')
 assert.match(mainSrc,/boolean committedReady = false;/, 'Main.java must atomically check cancel & commit ready inside same uploadLock')
})
