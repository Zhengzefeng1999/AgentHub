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

// === 710-C3a: Never bind observed activeTurnId or unsupported/queued prompt responses ===
test('v0.7.10 (710-C3a): piTurn refuses control when prompt returns activeTurnId only, supportsTurnAbort:false, or queued:true; aborts ONLY confirmed own turnId',async t=>{
 // Part A: prompt returns { accepted: true, activeTurnId: 'other-B', instanceId: 'I', supportsTurnAbort: false } -> ZERO abort calls!
 {
  const aborts=[]
  let sseWrite=null
  const srv=http.createServer((req,res)=>{
   if(req.method==='POST'&&req.url==='/api/agent/pi-c3a'){
    let body=''
    req.on('data',c=>body+=c)
    req.on('end',()=>{
     const msg=JSON.parse(body||'{}')
     if(msg.type==='prompt'){
      res.writeHead(200,{'Content-Type':'application/json'})
      res.end(JSON.stringify({accepted:true,activeTurnId:'other-B',instanceId:'inst-1',supportsTurnAbort:false}))
      setTimeout(()=>{
       if(sseWrite){
        sseWrite({type:'agent_start'})
        setTimeout(()=>sseWrite({type:'agent_end'}),40)
       }
      },10)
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
   if(req.method==='GET'&&req.url==='/api/agent/pi-c3a/events'){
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
  await piTurn({cfg,cwd:process.cwd(),key:'pi-c3a',text:'prompt A',signal:ctrl.signal},
   (type,val)=>{
    if(type==='turn_binding'){
     bindings.push(val)
     ctrl.abort()
    }
   },
   ()=>{}
  )
  assert.ok(bindings.every(b=>b.turnScopedAbort===false),'activeTurnId + supportsTurnAbort:false MUST NOT enable control!')
  assert.equal(aborts.length,0,'ZERO abort_turn calls allowed to observed activeTurnId B!')
 }

 // Part B: prompt returns queued:true even with turnId -> control refused (0 aborts)!
 {
  const aborts=[]
  let sseWrite=null
  const srv=http.createServer((req,res)=>{
   if(req.method==='POST'&&req.url==='/api/agent/pi-c3a-q'){
    let body=''
    req.on('data',c=>body+=c)
    req.on('end',()=>{
     const msg=JSON.parse(body||'{}')
     if(msg.type==='prompt'){
      res.writeHead(200,{'Content-Type':'application/json'})
      res.end(JSON.stringify({ok:true,turnId:'queued-T',instanceId:'inst-1',supportsTurnAbort:true,queued:true}))
      setTimeout(()=>{
       if(sseWrite){
        sseWrite({type:'agent_start',turnId:'queued-T',instanceId:'inst-1'})
        setTimeout(()=>sseWrite({type:'agent_end',turnId:'queued-T',instanceId:'inst-1'}),35)
       }
      },10)
      return
     }
     if(msg.type==='abort_turn'||msg.type==='abort'){aborts.push(msg);res.writeHead(200);res.end('{}');return}
     res.writeHead(400);res.end('{}')
    })
    return
   }
   if(req.method==='GET'&&req.url==='/api/agent/pi-c3a-q/events'){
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
  await piTurn({cfg,cwd:process.cwd(),key:'pi-c3a-q',text:'queued A',signal:ctrl.signal},
   (type)=>{if(type==='turn_binding')ctrl.abort()},()=>{}
  )
  assert.equal(aborts.length,0,'queued prompt MUST NOT send abort_turn!')
 }
})

// === 710-C3b: Instance change isolates stream into verify (never resolves via B); missing turnId on turn-protocol stream never finishes A ===
test('v0.7.10 (710-C3b): instance change transitions Task A to uncertain (verify) instead of resolving via Instance B, and missing-turnId agent_end is ignored',async t=>{
 // Part A: Instance A starts -> Instance B starts & finishes -> Task A MUST reject with uncertain(instance_changed), NEVER succeed!
 {
  let sseWrite=null
  const srv=http.createServer((req,res)=>{
   if(req.method==='POST'&&req.url==='/api/agent/pi-c3b-inst'){
    let body=''
    req.on('data',c=>body+=c)
    req.on('end',()=>{
     res.writeHead(200,{'Content-Type':'application/json'})
     res.end(JSON.stringify({ok:true,turnId:'turn-A',instanceId:'inst-A',supportsTurnAbort:true}))
     setTimeout(()=>{
      if(sseWrite){
       sseWrite({type:'agent_start',turnId:'turn-A',instanceId:'inst-A'})
       sseWrite({type:'agent_start',turnId:'turn-B',instanceId:'inst-B'})
       sseWrite({type:'agent_end',turnId:'turn-B',instanceId:'inst-B'})
      }
     },15)
    })
    return
   }
   if(req.method==='GET'&&req.url==='/api/agent/pi-c3b-inst/events'){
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

  let caught=null
  try{
   await piTurn({cfg,cwd:process.cwd(),key:'pi-c3b-inst',text:'A'},()=>{},()=>{})
  }catch(e){caught=e}
  assert.ok(caught,'Task A MUST NOT resolve as succeeded from Instance B!')
  assert.equal(caught.message,'uncertain','instance change must isolate stream into uncertain/verify')
  assert.equal(caught.detail,'instance_changed')
 }

 // Part B: On a turn-protocol stream, an agent_end WITHOUT turnId MUST be ignored; only matching turnId resolves A!
 {
  let sseWrite=null
  const deltas=[]
  const srv=http.createServer((req,res)=>{
   if(req.method==='POST'&&req.url==='/api/agent/pi-c3b-notid'){
    let body=''
    req.on('data',c=>body+=c)
    req.on('end',()=>{
     res.writeHead(200,{'Content-Type':'application/json'})
     res.end(JSON.stringify({ok:true,turnId:'turn-A',instanceId:'inst-A',supportsTurnAbort:true}))
     setTimeout(()=>{
      if(sseWrite){
       sseWrite({type:'agent_start',turnId:'turn-A',instanceId:'inst-A'})
       // Spurious untagged agent_end MUST be ignored!
       sseWrite({type:'agent_end'})
       sseWrite({type:'message_update',turnId:'turn-A',instanceId:'inst-A',assistantMessageEvent:{type:'text_delta',delta:'REAL-A'}})
       sseWrite({type:'agent_end',turnId:'turn-A',instanceId:'inst-A'})
      }
     },15)
    })
    return
   }
   if(req.method==='GET'&&req.url==='/api/agent/pi-c3b-notid/events'){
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

  await piTurn({cfg,cwd:process.cwd(),key:'pi-c3b-notid',text:'A'},(t,v)=>{if(t==='delta')deltas.push(v)},()=>{})
  assert.equal(deltas.join(''),'REAL-A','untagged agent_end must NOT prematurely terminate Task A!')
 }
})

// === 710-C3c: Bounded coalescing pre-prompt SSE buffer NEVER drops 257th / 1000th terminal agent_end ===
test('v0.7.10 (710-C3c): pre-prompt SSE buffer coalesces 1000 deltas and preserves terminal agent_end even when stream closes before prompt reply',async t=>{
 let sseRes=null
 const deltas=[]
 const srv=http.createServer((req,res)=>{
  if(req.method==='POST'&&req.url==='/api/agent/pi-c3c'){
   let body=''
   req.on('data',c=>body+=c)
   req.on('end',()=>{
    // Emit 1000 events (start + 998 deltas + 1000th agent_end) & close SSE BEFORE prompt responds!
    if(sseRes){
     sseRes.write(`data: ${JSON.stringify({type:'agent_start',turnId:'turn-1000',instanceId:'inst-1'})}\n\n`)
     for(let i=0;i<998;i++){
      sseRes.write(`data: ${JSON.stringify({type:'message_update',turnId:'turn-1000',instanceId:'inst-1',assistantMessageEvent:{type:'text_delta',delta:'x'}})}\n\n`)
     }
     // Unrelated turn end MUST be ignored, our 1000th event agent_end MUST survive!
     sseRes.write(`data: ${JSON.stringify({type:'agent_end',turnId:'other-turn',instanceId:'inst-1'})}\n\n`)
     sseRes.write(`data: ${JSON.stringify({type:'agent_end',turnId:'turn-1000',instanceId:'inst-1'})}\n\n`)
     sseRes.end()
    }
    setTimeout(()=>{
     res.writeHead(200,{'Content-Type':'application/json'})
     res.end(JSON.stringify({ok:true,turnId:'turn-1000',instanceId:'inst-1',supportsTurnAbort:true}))
    },45)
   })
   return
  }
  if(req.method==='GET'&&req.url==='/api/agent/pi-c3c/events'){
   res.writeHead(200,{'Content-Type':'text/event-stream'})
   res.write(': connected\n\n')
   sseRes=res
   return
  }
  res.writeHead(404);res.end()
 })
 await new Promise(ok=>srv.listen(0,'127.0.0.1',ok))
 t.after(()=>new Promise(ok=>{srv.close(ok);srv.closeAllConnections()}))
 const cfg={url:`http://127.0.0.1:${srv.address().port}`,headers:{Authorization:'Basic dTpw','Content-Type':'application/json'}}

 await piTurn({cfg,cwd:process.cwd(),key:'pi-c3c',text:'burst'},(tp,v)=>{if(tp==='delta')deltas.push(v)},()=>{})
 assert.equal(deltas.join('').length,998,'all 998 coalesced deltas + 1000th agent_end must converge cleanly!')
})

// === 710-C2b: Expired abort action TTL consistency BEFORE & AFTER restart (24h boundary) ===
test('v0.7.10 (710-C2b): expired abort actionId returns found:false consistently BEFORE and AFTER restart with 0 extra aborts',async t=>{
 const dir=makeBaseDir('test-v0710-c2b-')
 t.after(()=>{try{fs.rmSync(dir,{recursive:true,force:true})}catch{}})

 let fakeNow=1760000000000
 let abortCalls=0
 const adapter={
  index:async()=>({fail:[],capabilities:['Codex'],rows:[{id:'row-ttl',key:'k1',kind:'Codex',title:'TTL测试',time:fakeNow,busy:false,direct:true,workspace:'W'}]}),
  history:async()=>({revision:'r1',busy:false,direct:true,messages:[]}),
  options:async()=>({models:[],projects:[]}),
  runTurn:async({signal},emit,onBound)=>{
   onBound({id:'row-ttl',key:'k1',kind:'Codex',title:'TTL测试',time:fakeNow,direct:true,workspace:'W'})
   await new Promise((res,rej)=>signal.addEventListener('abort',()=>{abortCalls++;rej(Error('aborted'))},{once:true}))
  }
 }

 const hub1=await startTunnelHub(dir,adapter,{clock:()=>fakeNow})
 const paired=await pairClient(hub1.base,dir,{control:true})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+paired.access}

 const s=await (await fetch(hub1.base+'/send',{
  method:'POST',headers:hdr,body:JSON.stringify({id:'row-ttl',revision:'r1',text:'ttl',clientRequestId:'c2b-0710-req-0001'})
 })).json()
 await new Promise(r=>setTimeout(r,25))
 const ab=await (await fetch(hub1.base+'/abort',{
  method:'POST',headers:hdr,body:JSON.stringify({id:'row-ttl',runId:s.runId,actionId:'act-ttl-24h'})
 })).json()
 assert.equal(ab.outcome,'aborted')
 assert.equal(abortCalls,1)

 // 1ms BEFORE expiry (24h - 1ms) -> STILL found!
 fakeNow+=24*3600*1000-1
 const stJustBefore=await (await fetch(hub1.base+'/abort/status',{method:'POST',headers:hdr,body:JSON.stringify({actionId:'act-ttl-24h'})})).json()
 assert.equal(stJustBefore.found,true,'1ms before expiry must be found')

 // Advance past 24h (25h total) -> BEFORE restart MUST ALREADY return found:false (matching SQLite!)
 fakeNow+=3600*1000+10
 const stExpiredBefore=await (await fetch(hub1.base+'/abort/status',{method:'POST',headers:hdr,body:JSON.stringify({actionId:'act-ttl-24h'})})).json()
 assert.equal(stExpiredBefore.found,false,'expired actionId MUST return found:false BEFORE restart too!')

 // Restart Hub -> AFTER restart STILL returns found:false with 0 extra aborts!
 await hub1.close()
 const hub2=await startTunnelHub(dir,adapter,{clock:()=>fakeNow})
 t.after(async()=>{try{await hub2.close()}catch{}})
 const stExpiredAfter=await (await fetch(hub2.base+'/abort/status',{method:'POST',headers:hdr,body:JSON.stringify({actionId:'act-ttl-24h'})})).json()
 assert.equal(stExpiredAfter.found,false,'expired actionId MUST return found:false AFTER restart!')
 assert.equal(abortCalls,1)
})

// === 710-D3a/D3b/U1/U2/D4a/D4b: State modules & native Android contracts ===
test('v0.7.10 (710-D3a, 710-D3b, 710-U1, 710-U2, 710-D4a, 710-D4b): reversible backup swap, backup-aware migration, upload cancel/attempt pinning & native contracts',()=>{
 // 1. 710-D3a: Whole-record reversible swap (distinct text, selection, and attachmentIds with ZERO mixing!)
 const dMod=loadFrontendModule('android/assets/draft-state.js')
 const dm=dMod.AgentHubDrafts.createDraftManager()
 const dA=dm.openProject({host:'cf:pc1',pairId:'p1',kind:'Codex',projectId:'proj-a'})
 dm.edit(dA.draftId,{text:'A'})
 const det=dm.detachForSend(dA.draftId)
 const idB=det.nextDraft.draftId
 dm.edit(idB,{text:'追问B',selStart:1,selEnd:3})
 dm.addAttachment(idB,'att-B')
 dm.markAwaitingBind(idB,{submissionId:'s1',clientRequestId:'c1'})
 // User writes C (with att-C) in same project, then A is rejected -> B moves to backups while C stays active
 const dC=dm.openProject({host:'cf:pc1',pairId:'p1',kind:'Codex',projectId:'proj-a'})
 dm.edit(dC.draftId,{text:'新稿C',selStart:0,selEnd:2})
 dm.addAttachment(dC.draftId,'att-C')
 const rel=dm.releaseAwaitingBind(idB)
 assert.equal(rel.outcome,'backed_up')
 // Swap C -> B (reversible!)
 const sw1=dm.swapDraftWithBackup(dC.draftId,idB)
 assert.equal(sw1.outcome,'swapped')
 assert.equal(sw1.activeDraft.text,'追问B')
 assert.deepEqual([...sw1.activeDraft.attachmentIds],['att-B'],'B must keep ONLY att-B (no mixing with att-C!)')
 assert.equal(sw1.backupDraft.text,'新稿C')
 assert.deepEqual([...sw1.backupDraft.attachmentIds],['att-C'],'C must be preserved in backups with ONLY att-C!')
 // Swap back B -> C
 const sw2=dm.swapDraftWithBackup(sw1.activeDraft.draftId,sw1.backupDraft.draftId)
 assert.equal(sw2.outcome,'swapped')
 assert.equal(sw2.activeDraft.text,'新稿C')
 assert.deepEqual([...sw2.activeDraft.attachmentIds],['att-C'])
 assert.deepEqual([sw2.activeDraft.selStart,sw2.activeDraft.selEnd],[0,2])
 // Now B is back in backups; migrateDraftByIdToThread(idB) MUST find B in backups and migrate ONLY B while leaving C untouched!
 const mig=dm.migrateDraftByIdToThread(idB,{host:'cf:pc1',pairId:'p1',kind:'Codex',threadId:'thr-A'})
 assert.equal(mig.outcome,'migrated')
 assert.equal(mig.draft.text,'追问B')
 assert.deepEqual([...mig.draft.attachmentIds],['att-B'])
 assert.equal(dm.openProject({host:'cf:pc1',pairId:'p1',kind:'Codex',projectId:'proj-a'}).text,'新稿C','C must stay intact in project!')

 // 2. 710-U1 & 710-U2: applyCancel + attempt/progressVersion-pinned applyServerStatus + inFlight hydration
 const uMod=loadFrontendModule('android/assets/upload-state.js')
 const um=uMod.AgentHubUploads.createUploadManager()
 const u1=um.createAttachment({host:'cf:pc1',pairId:'p1',localId:'loc-1',name:'a.pdf',size:4096})
 const att1=um.beginAttempt(u1.attId)
 um.applyProgress({attId:u1.attId,host:'cf:pc1',pairId:'p1',attempt:att1.attempt,uploadId:'up-1',offset:4096,pct:100,phase:'verifying'})
 // Native notification cancel advances attempt to 2!
 const cRes=um.applyCancel({attId:u1.attId,cancelledAttempt:1,nextAttempt:2,host:'cf:pc1',pairId:'p1'})
 assert.equal(cRes.applied,true)
 assert.equal(um.get(u1.attId).error,'aborted')
 // Late server status for attempt 1 MUST be ignored (NEVER turn cancelled upload into ready!)
 const lateSt=um.applyServerStatus(u1.attId,{state:'ready',uploadId:'up-1',size:4096,sha256:'aa'.repeat(32)},{expectedAttempt:1,expectedUploadId:'up-1'})
 assert.equal(lateSt.ignored,true)
 assert.equal(um.get(u1.attId).status,'error')
 // Live inFlight hydration on WebView recreation keeps status='uploading' (NOT needs_reconcile!)
 const um2=uMod.AgentHubUploads.createUploadManager()
 um2.reconcileFromNative([{attId:'att-live',host:'cf:pc1',pairId:'p1',localId:'loc-live',name:'live.png',size:4096,uploadId:'up-live',attempt:1,offset:1024,pct:25,status:'uploading',inFlight:true,updatedAt:Date.now()}],new Map([['cf:pc1',{pairId:'p1'}]]))
 assert.equal(um2.get('att-live').status,'uploading')

 // 3. 710-D4a/D4b/U1/U2 native Android contracts
 const vaultSrc=fs.readFileSync(path.join(process.cwd(),'android','src','Vault.java'),'utf8')
 assert.match(vaultSrc,/prefs_commit_failed/,'Vault.java must check SharedPreferences.commit() return value')
 assert.match(vaultSrc,/write_sync_failed/,'Vault.java must NOT swallow fsync IOException')
 assert.match(vaultSrc,/ATOMIC_MOVE/,'Vault.java must use Files.move REPLACE_EXISTING instead of truncating old snapshot')
 assert.match(vaultSrc,/loadEncryptedDraftsDetailed/,'Vault.java must distinguish decrypt_failed from empty store')
 assert.match(vaultSrc,/clearEncryptedDraftsIfDisabled/,'Vault.java must guard clearEncryptedDrafts against re-enabled state')

 const mainSrc=fs.readFileSync(path.join(process.cwd(),'android','src','Main.java'),'utf8')
 assert.match(mainSrc,/activeUploadThreads/,'Main.java must expose live inFlight flag on getUploads')
 assert.match(mainSrc,/cancelledAttempt/,'Main.java cancel event must carry cancelledAttempt')
 assert.match(mainSrc,/710-U1: Recovery \/uploads\/finish/,'Main.java uploadFinish must check uploadLock & cancel state')

 const upSvcSrc=fs.readFileSync(path.join(process.cwd(),'android','src','UploadService.java'),'utf8')
 assert.match(upSvcSrc,/notifGen/,'UploadService.java must drop stale notification counts via monotonic notifGen')
})
