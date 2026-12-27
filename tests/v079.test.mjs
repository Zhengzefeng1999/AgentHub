import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import vm from 'node:vm'
import {mkdtempSync} from 'node:fs'
import {makeCore,save,token} from '../desktop/hub.mjs'
import {piTurn} from '../desktop/direct.mjs'
import {digest} from '../desktop/history.mjs'

function makeBaseDir(prefix){
 return mkdtempSync(path.join(process.env.AGENTHUB_HOME,prefix))
}

function loadFrontendModule(relPath){
 const code=fs.readFileSync(path.join(process.cwd(),relPath),'utf8')
 const sandbox={console,Date,Math,JSON,Set,Map,Array,Object,String,Number,Boolean,RegExp,Error}
 sandbox.window=sandbox
 sandbox.globalThis=sandbox
 vm.createContext(sandbox)
 vm.runInContext(code,sandbox)
 return sandbox
}

async function startTunnelHub(dir,adapter,opts={}){
 const core=makeCore({dir,adapter,...opts})
 const srv=core.createServer({tunnel:true})
 await new Promise((ok,no)=>{srv.once('error',no);srv.listen(0,'127.0.0.1',ok)})
 return {
  srv,core,
  base:`http://127.0.0.1:${srv.address().port}`,
  async close(){
   await new Promise(ok=>{srv.close(ok);srv.closeAllConnections()})
   core.close()
  }
 }
}

async function pairClient(base,dir,{control=true,approve=true,upload=true}={}){
 const secret=token()
 save(path.join(dir,'invite.json'),{
  mode:'tunnel',peer:'tunnel',name:'测试机',control,approve,upload,
  expires:Date.now()+60000,hash:digest(secret)
 })
 const r=await fetch(base+'/pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret})})
 assert.equal(r.status,200)
 return r.json()
}

// === 79-C2: Verify parity before & after restart + persisted read-only /abort/status across restart ===
test('v0.7.9 (79-C2): uncertain/verify task matches before & after restart, and /abort/status resolves persisted actionId read-only across restart',async t=>{
 const dir=makeBaseDir('test-v079-c2-')
 t.after(()=>{try{fs.rmSync(dir,{recursive:true,force:true})}catch{}})

 let mode='uncertain'
 let abortCalls=0
 const adapter={
  index:async()=>({
   fail:[],capabilities:['Codex'],
   rows:[{id:'row-c2',key:'k-c2',kind:'Codex',title:'C2重启一致性',time:Date.now(),busy:false,direct:true,workspace:'W'}]
  }),
  history:async()=>({revision:'rev-1',busy:false,direct:true,messages:[]}),
  options:async()=>({models:[],projects:[]}),
  runTurn:async({signal},emit,onBound)=>{
   onBound({id:'row-c2',key:'k-c2',kind:'Codex',title:'C2重启一致性',time:Date.now(),direct:true,workspace:'W'})
   if(mode==='uncertain'){
    await new Promise(r=>setTimeout(r,20))
    throw Error('uncertain')
   }
   if(mode==='abortable'){
    await new Promise((res,rej)=>{
     signal.addEventListener('abort',()=>{abortCalls++;rej(Error('aborted'))},{once:true})
    })
   }
  }
 }

 const hub1=await startTunnelHub(dir,adapter)
 const paired=await pairClient(hub1.base,dir,{control:true})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+paired.access}

 // 1. Uncertain task -> BEFORE restart, /abort MUST report unconfirmed(task_verify), NOT already_failed!
 const sUnc=await (await fetch(hub1.base+'/send',{
  method:'POST',headers:hdr,body:JSON.stringify({id:'row-c2',revision:'rev-1',text:'uncertain task',clientRequestId:'c2-079-unc-0001'})
 })).json()
 assert.equal(sUnc.ok,true)
 await new Promise(r=>setTimeout(r,80))
 const abBefore=await (await fetch(hub1.base+'/abort',{
  method:'POST',headers:hdr,body:JSON.stringify({id:'row-c2',runId:sUnc.runId,actionId:'act-unc-before'})
 })).json()
 assert.equal(abBefore.outcome,'unconfirmed','in-memory uncertain task MUST report unconfirmed (verify), NOT already_failed')
 assert.equal(abBefore.reason,'task_verify')

 // 2. Normal aborted task -> record actionId 'act-ab-persist' BEFORE restart
 mode='abortable'
 const sAb=await (await fetch(hub1.base+'/send',{
  method:'POST',headers:hdr,body:JSON.stringify({id:'row-c2',revision:'rev-1',text:'abort task',clientRequestId:'c2-079-ab-0002'})
 })).json()
 await new Promise(r=>setTimeout(r,30))
 const abNow=await (await fetch(hub1.base+'/abort',{
  method:'POST',headers:hdr,body:JSON.stringify({id:'row-c2',runId:sAb.runId,actionId:'act-ab-persist'})
 })).json()
 assert.equal(abNow.outcome,'aborted')
 assert.equal(abortCalls,1)

 // RESTART Hub on the exact same directory!
 await hub1.close()
 const hub2=await startTunnelHub(dir,adapter)
 t.after(async()=>{try{await hub2.close()}catch{}})

 // 3. AFTER restart: uncertain task with fresh actionId STILL reports unconfirmed(task_verify) — 100% consistent!
 const abAfter=await (await fetch(hub2.base+'/abort',{
  method:'POST',headers:hdr,body:JSON.stringify({id:'row-c2',runId:sUnc.runId,actionId:'act-unc-after'})
 })).json()
 assert.equal(abAfter.outcome,'unconfirmed')
 assert.equal(abAfter.reason,'task_verify')

 // 4. AFTER restart: read-only /abort/status with original actionIds STILL returns found:true & exact outcomes with ZERO extra aborts!
 const stPersisted=await (await fetch(hub2.base+'/abort/status',{
  method:'POST',headers:hdr,body:JSON.stringify({actionId:'act-ab-persist'})
 })).json()
 assert.equal(stPersisted.found,true,'/abort/status must find persisted actionId after restart!')
 assert.equal(stPersisted.outcome,'aborted')
 assert.equal(stPersisted.confirmed,true)

 const stUncPersisted=await (await fetch(hub2.base+'/abort/status',{
  method:'POST',headers:hdr,body:JSON.stringify({actionId:'act-unc-before'})
 })).json()
 assert.equal(stUncPersisted.found,true)
 assert.equal(stUncPersisted.outcome,'unconfirmed')
 assert.equal(stUncPersisted.reason,'task_verify')
 assert.equal(abortCalls,1,'read-only /abort/status after restart MUST NOT trigger additional aborts')
})

// === 79-C3: Early unrelated agent_start before prompt response + instance change revocation + Hub self-managed Pi default-OFF ===
test('v0.7.9 (79-C3): piTurn ignores earlier unrelated agent_start before prompt reply, revokes on instance change, and Hub defaults self-managed Pi canAbort=false',async t=>{
 // Part A: Unrelated turn's agent_start arrives 40ms BEFORE our prompt POST replies with our own turnId!
 {
  const aborts=[]
  let sseWrite=null
  const srv=http.createServer((req,res)=>{
   if(req.method==='POST'&&req.url==='/api/agent/pi-race'){
    let body=''
    req.on('data',c=>body+=c)
    req.on('end',()=>{
     const msg=JSON.parse(body||'{}')
     if(msg.type==='prompt'){
      // Emit ANOTHER turn's start event BEFORE replying to our prompt!
      if(sseWrite)sseWrite({type:'agent_start',turnId:'other-turn-99',instanceId:'inst-1'})
      setTimeout(()=>{
       res.writeHead(200,{'Content-Type':'application/json'})
       res.end(JSON.stringify({ok:true,turnId:'my-turn-42',instanceId:'inst-1',supportsTurnAbort:true}))
       if(sseWrite){
        setTimeout(()=>sseWrite({type:'agent_start',turnId:'my-turn-42',instanceId:'inst-1'}),10)
       }
      },45)
      return
     }
     if(msg.type==='abort_turn'){
      aborts.push(msg)
      res.writeHead(200,{'Content-Type':'application/json'})
      res.end(JSON.stringify({turnScoped:true,outcome:'aborted',confirmed:true}))
      if(sseWrite)setTimeout(()=>sseWrite({type:'agent_end',turnId:'my-turn-42',instanceId:'inst-1',aborted:true}),10)
      return
     }
     res.writeHead(400);res.end('{}')
    })
    return
   }
   if(req.method==='GET'&&req.url==='/api/agent/pi-race/events'){
    res.writeHead(200,{'Content-Type':'text/event-stream'})
    res.write(': connected\n\n')
    sseWrite=o=>res.write(`data: ${JSON.stringify(o)}\n\n`)
    return
   }
   res.writeHead(404);res.end()
  })
  await new Promise(ok=>srv.listen(0,'127.0.0.1',ok))
  t.after(()=>new Promise(ok=>{srv.close(ok);srv.closeAllConnections()}))
  const cfg={url:`http://127.0.0.1:${srv.address().port}`,headers:{Authorization:'Basic dTpw','Content-Type':'application/json'}}

  const ctrl=new AbortController()
  const bindings=[]
  let err=null
  try{
   await piTurn({cfg,cwd:process.cwd(),key:'pi-race',text:'hello',signal:ctrl.signal},
    (type,val)=>{
     if(type==='turn_binding'){
      bindings.push(val)
      if(val.turnScopedAbort)setTimeout(()=>ctrl.abort(),25)
     }
    },
    ()=>{}
   )
  }catch(e){err=e}
  assert.equal(err?.message,'aborted')
  assert.equal(bindings.length,1)
  assert.equal(bindings[0].turnId,'my-turn-42','must bind ONLY to our prompt response turnId, NEVER to early other-turn-99!')
  assert.equal(aborts.length,1)
  assert.equal(aborts[0].expectedTurnId,'my-turn-42','abort MUST target my-turn-42, zero aborts to other-turn-99!')
 }

 // Part B: Instance changes mid-stream -> immediately revokes turnScopedAbort and refuses abort!
 {
  const aborts=[]
  let sseWrite=null
  const srv=http.createServer((req,res)=>{
   if(req.method==='POST'&&req.url==='/api/agent/pi-inst'){
    let body=''
    req.on('data',c=>body+=c)
    req.on('end',()=>{
     const msg=JSON.parse(body||'{}')
     if(msg.type==='prompt'){
      res.writeHead(200,{'Content-Type':'application/json'})
      res.end(JSON.stringify({ok:true,turnId:'my-t1',instanceId:'inst-A',supportsTurnAbort:true}))
      setTimeout(()=>{
       if(sseWrite){
        sseWrite({type:'agent_start',turnId:'my-t1',instanceId:'inst-A'})
        sseWrite({type:'agent_start',turnId:'new-t1',instanceId:'inst-B'})
        setTimeout(()=>sseWrite({type:'agent_end',turnId:'my-t1'}),40)
       }
      },15)
      return
     }
     if(msg.type==='abort_turn'||msg.type==='abort'){
      aborts.push(msg)
      res.writeHead(200,{'Content-Type':'application/json'})
      res.end('{}')
      return
     }
     res.writeHead(400);res.end('{}')
    })
    return
   }
   if(req.method==='GET'&&req.url==='/api/agent/pi-inst/events'){
    res.writeHead(200,{'Content-Type':'text/event-stream'})
    res.write(': connected\n\n')
    sseWrite=o=>res.write(`data: ${JSON.stringify(o)}\n\n`)
    return
   }
   res.writeHead(404);res.end()
  })
  await new Promise(ok=>srv.listen(0,'127.0.0.1',ok))
  t.after(()=>new Promise(ok=>{srv.close(ok);srv.closeAllConnections()}))
  const cfg={url:`http://127.0.0.1:${srv.address().port}`,headers:{Authorization:'Basic dTpw','Content-Type':'application/json'}}

  const ctrl=new AbortController()
  const bindings=[]
  let instErr=null
  try{
   await piTurn({cfg,cwd:process.cwd(),key:'pi-inst',text:'hello',signal:ctrl.signal},
    (type,val)=>{
     if(type==='turn_binding'){
      bindings.push(val)
      if(val.turnScopedAbort===false&&val.reason==='instance_changed')ctrl.abort()
     }
    },
    ()=>{}
   )
  }catch(e){instErr=e}
  assert.equal(instErr?.message,'uncertain','710-C3b: instance_changed must terminate as uncertain, never succeeded!')
  assert.equal(instErr?.detail,'instance_changed')
  assert.ok(bindings.some(b=>b.turnScopedAbort===false&&b.reason==='instance_changed'),'must revoke binding on instance change')
  assert.equal(aborts.length,0,'must send ZERO aborts after instance_changed!')
 }

 // Part C: Hub self-managed Pi starts with turnScopedAbort=false BEFORE turn_binding arrives!
 {
  const dir=makeBaseDir('test-v079-pi-default-off-')
  let releaseTurn=null
  let signalAborted=false
  const adapter={
   index:async()=>({fail:[],capabilities:['Pi'],rows:[{id:'row-pi-def',key:'pi-k',kind:'Pi',title:'自管Pi未绑定',time:Date.now(),busy:false,direct:true,workspace:'W'}]}),
   history:async()=>({revision:'rev-1',busy:false,direct:true,messages:[]}),
   options:async()=>({models:[],projects:[]}),
   runTurn:async({signal},emit,onBound)=>{
    onBound({id:'row-pi-def',key:'pi-k',kind:'Pi',title:'自管Pi未绑定',time:Date.now(),direct:true,workspace:'W'})
    // Do NOT emit turn_binding yet!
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
  const listRes=await (await fetch(hub.base+'/list',{method:'POST',headers:hdr,body:'{}'})).json()
  assert.equal(listRes.features.piSelfTurnAbort,true,'0.7.9 server must advertise features.piSelfTurnAbort=true')

  const sendRes=await (await fetch(hub.base+'/send',{
   method:'POST',headers:hdr,body:JSON.stringify({id:'row-pi-def',revision:'rev-1',text:'hello pi',clientRequestId:'c3-079-pi-def-001'})
  })).json()
  assert.equal(sendRes.ok,true)
  await new Promise(r=>setTimeout(r,30))

  const hist=await (await fetch(hub.base+'/history',{method:'POST',headers:hdr,body:JSON.stringify({id:'row-pi-def'})})).json()
  assert.equal(hist.canAbort,false,'self-managed Pi MUST default canAbort=false until turn_binding confirms!')
  assert.equal(hist.turnScopedAbort,false)

  const ab=await (await fetch(hub.base+'/abort',{
   method:'POST',headers:hdr,body:JSON.stringify({id:'row-pi-def',runId:sendRes.runId,actionId:'act-pi-unbound'})
  })).json()
  assert.equal(ab.ok,false)
  assert.equal(ab.outcome,'cannot_abort')
  assert.equal(signalAborted,false,'Hub MUST NOT trigger signal.abort() on unbound self-managed Pi!')
  releaseTurn()
 }
})

// === 79-N1/N2/D3/D4/U1: State modules & native Android contracts ===
test('v0.7.9 (79-N1, 79-N2, 79-D3, 79-D4, 79-U1): stale binding without terminal regression, releaseAwaitingBind conflict backup & native contracts',()=>{
 // 1. N1/N2: Stale running HTTP response arriving AFTER terminal snapshot fills missing boundThreadId WITHOUT regressing terminal state!
 const qMod=loadFrontendModule('android/assets/message-queue.js')
 const mq=qMod.AgentHubQueue.createMessageQueue()
 const enq=mq.enqueue({host:'cf:pc1',pairId:'p1',op:'create',kind:'Codex',formId:'frm_1',projectId:'proj-a',followUpDraftId:'drf_b',viewId:10,text:'A'})
 const rTerm=mq.reconcileReceipt({host:'cf:pc1',pairId:'p1',clientRequestId:enq.submission.clientRequestId,taskId:'tk-1',status:'accepted',taskStatus:'succeeded',taskUpdatedAt:5000})
 assert.equal(rTerm.isTerminal,true)
 assert.equal(rTerm.effectiveTaskStatus,'succeeded')
 // Late HTTP /create arrives WITHOUT terminal status (or with running) and carries boundThreadId!
 const rLate=mq.reconcileReceipt({host:'cf:pc1',pairId:'p1',clientRequestId:enq.submission.clientRequestId,taskId:'tk-1',status:'accepted',taskStatus:'running',taskUpdatedAt:4000,boundThreadId:'thr-1'})
 assert.equal(rLate.changeType,'stale','late running response MUST be classified stale')
 assert.equal(rLate.isTerminal,true,'merged state MUST stay terminal')
 assert.equal(rLate.effectiveTaskStatus,'succeeded')
 assert.equal(rLate.boundNow,true,'missing boundThreadId should still be filled')
 assert.equal(rLate.submission.boundThreadId,'thr-1')

 // D3: rebindView updates viewId explicitly
 const rebound=mq.rebindView(enq.submission.submissionId,42)
 assert.equal(rebound.viewId,42)

 // 2. D3: releaseAwaitingBind restores B when project slot is empty AND backs up B when newer draft C exists!
 const dMod=loadFrontendModule('android/assets/draft-state.js')
 const dm=dMod.AgentHubDrafts.createDraftManager()
 const dA=dm.openProject({host:'cf:pc1',pairId:'p1',kind:'Codex',projectId:'proj-a'})
 dm.edit(dA.draftId,{text:'A'})
 const det=dm.detachForSend(dA.draftId)
 dm.edit(det.nextDraft.draftId,{text:'追问B'})
 dm.markAwaitingBind(det.nextDraft.draftId,{submissionId:'s1',clientRequestId:'c1'})
 // User opens same project and starts writing newer draft C!
 const dC=dm.openProject({host:'cf:pc1',pairId:'p1',kind:'Codex',projectId:'proj-a'})
 dm.edit(dC.draftId,{text:'新草稿C'})
 // Submission A is rejected -> releaseAwaitingBind MUST keep BOTH C (active) and B (backup)!
 const rel=dm.releaseAwaitingBind(det.nextDraft.draftId)
 assert.equal(rel.outcome,'backed_up')
 assert.equal(dm.openProject({host:'cf:pc1',pairId:'p1',kind:'Codex',projectId:'proj-a'}).text,'新草稿C')
 const bks=dm.listBackups({host:'cf:pc1',pairId:'p1',kind:'Codex',projectId:'proj-a'})
 assert.equal(bks.length,1)
 assert.equal(bks[0].text,'追问B')

 // 3. D4 & U1 native Android source contracts
 const vaultSrc=fs.readFileSync(path.join(process.cwd(),'android','src','Vault.java'),'utf8')
 assert.match(vaultSrc,/applyPrefsSerialized/,'Vault.java must serialize preference updates')
 assert.match(vaultSrc,/wasEnabled && !nowEnabled/,'Vault.java must ONLY clear encrypted drafts on ON->OFF transition')
 assert.match(vaultSrc,/saveEncryptedDraftsDetailed/,'Vault.java must return structured stale_write/disabled/keystore_unavailable')

 const mainSrc=fs.readFileSync(path.join(process.cwd(),'android','src','Main.java'),'utf8')
 assert.match(mainSrc,/attemptKey\(String attId, int attempt\)/,'Main.java must key tracked connections/streams by attId#attempt')
 assert.match(mainSrc,/registerUploadConn/,'Main.java must check cancel inside uploadLock before registering connections')
 assert.match(mainSrc,/enteredVerifying/,'Main.java must atomically guard uploading->verifying inside uploadLock')
 assert.match(mainSrc,/Vault\.applyPrefsSerialized/,'Main.java setPrefs must use Vault.applyPrefsSerialized')
})
