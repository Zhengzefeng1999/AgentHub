import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {mkdtempSync} from 'node:fs'
import {makeHub,save,token} from '../desktop/hub.mjs'
import {digest} from '../desktop/history.mjs'
import {createCodexRuntimeAdapter} from '../desktop/codex-runtime.mjs'
import {createPiRuntimeAdapter} from '../desktop/pi-runtime.mjs'

function makeBaseDir(prefix){
 return mkdtempSync(path.join(process.env.AGENTHUB_HOME,prefix))
}

async function startTunnelHub(dir,adapter,codexRuntime=null,piRuntime=null){
 const srv=makeHub({dir,adapter,tunnel:true,codexRuntime,piRuntime})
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

function makeMockAppServer({instanceId='inst-1',confirmInterrupt=true}={}){
 let open=true
 const listeners=new Set()
 const interrupts=[]
 const threads={
  'native-A':{id:'native-A',turns:[{id:'turn-A1',status:'inProgress'}]},
  'native-B':{id:'native-B',turns:[{id:'turn-B1',status:'inProgress'}]}
 }
 const conn={
  instanceId,
  isOpen:()=>open,
  onNotification:fn=>{listeners.add(fn);return ()=>listeners.delete(fn)},
  close:()=>{open=false;for(const fn of listeners)fn({method:'__closed'})},
  call:async(method,params={})=>{
   if(!open)throw Error('closed')
   if(method==='thread/loaded/list')return {data:Object.keys(threads)}
   if(method==='thread/read'){
    const th=threads[params.threadId]
    if(!th)throw Error('not_found')
    return {thread:{id:th.id,turns:th.turns.map(x=>({...x}))}}
   }
   if(method==='turn/interrupt'){
    interrupts.push({...params})
    const th=threads[params.threadId]
    const t=th?.turns.find(x=>x.id===params.turnId)
    if(t&&confirmInterrupt){
     t.status='interrupted'
     setTimeout(()=>{
      for(const fn of listeners)fn({method:'turn/completed',params:{threadId:params.threadId,turn:{id:params.turnId,status:'interrupted'}}})
     },15)
    }
    return {ok:true}
   }
   throw Error('unsupported:'+method)
  }
 }
 return {conn,threads,interrupts}
}

test('v0.7.6 (76-01, 76-02, 76-03): turn-scoped CodexRuntimeAdapter stops ONLY A turn-A1, leaves B running, rejects stale ref after turn-A2, handles idempotent clicks & restart',async t=>{
 const dir=makeBaseDir('test-v076-codex-rt-')
 let mock=makeMockAppServer({instanceId:'inst-1',confirmInterrupt:true})
 const codexRt=createCodexRuntimeAdapter({
  dataDir:dir,
  transportFactory:async()=>mock.conn,
  confirmTimeoutMs:300
 })
 const adapter={
  index:async()=>({
   fail:[],capabilities:['Codex','Pi'],
   rows:[
    {id:'row-A',key:'native-A',kind:'Codex',title:'任务A',time:2000,busy:true,direct:true,workspace:'W'},
    {id:'row-B',key:'native-B',kind:'Codex',title:'任务B',time:1900,busy:true,direct:true,workspace:'W'}
   ]
  }),
  history:async(row)=>({revision:'rev-'+row.id,busy:true,direct:true,messages:[{role:'user',text:row.title}]}),
  options:async()=>({models:[],projects:[]}),
  runTurn:async()=>{}
 }
 const piRt=createPiRuntimeAdapter({
  dataDir:dir,
  transport:{
   getCapability:async()=>({supportsTurnAbort:true,instanceId:'pi-inst-1'}),
   getState:async(sid)=>({supportsTurnAbort:true,instanceId:'pi-inst-1',isStreaming:true,activeTurnId:'pi-t1',sessionId:sid}),
   abortTurn:async({instanceId,expectedTurnId})=>{
    if(instanceId==='pi-inst-1'&&expectedTurnId==='pi-t1'){piAborted++;return {turnScoped:true,outcome:'aborted',confirmed:true}}
    return {turnScoped:true,outcome:'turn_changed',reason:'turn_replaced'}
   },
   getTurnStatus:async()=>({outcome:'aborted'})
  }
 })
 const hub=await startTunnelHub(dir,adapter,codexRt,piRt)
 t.after(async()=>{try{await hub.close()}catch{};fs.rmSync(dir,{recursive:true,force:true})})

 const paired=await pairClient(hub.base,dir,{control:true})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+paired.access}

 // 1. /version declares turnAbort protocol support
 const ver=await (await fetch(hub.base+'/version',{method:'POST',headers:hdr,body:'{}'})).json()
 assert.equal(ver.version,'0.7.10')
 assert.equal(ver.features.turnAbort,true)
 assert.equal(ver.codexExternalAbort.available,true)

 // 2. 76-01: /history for A returns canAbort=true + scoped abortRef; stopping A stops ONLY turn-A1, B untouched!
 const histA=await (await fetch(hub.base+'/history',{method:'POST',headers:hdr,body:JSON.stringify({id:'row-A'})})).json()
 assert.equal(histA.runSource,'external_codex_runtime')
 assert.equal(histA.canAbort,true)
 assert.ok(histA.abortRef)

 const abA=await (await fetch(hub.base+'/abort',{
  method:'POST',headers:hdr,
  body:JSON.stringify({id:'row-A',abortRef:histA.abortRef,actionId:'act-a1-once'})
 })).json()
 assert.equal(abA.ok,true)
 assert.equal(abA.outcome,'aborted')
 assert.equal(abA.confirmed,true)
 assert.equal(mock.interrupts.length,1)
 assert.deepEqual(mock.interrupts[0],{threadId:'native-A',turnId:'turn-A1'})
 assert.equal(mock.threads['native-B'].turns[0].status,'inProgress','B must keep running untouched!')

 // 3. 76-03: Idempotent duplicate click with same actionId returns cached result with ZERO extra RPCs!
 const abADup=await (await fetch(hub.base+'/abort',{
  method:'POST',headers:hdr,
  body:JSON.stringify({id:'row-A',abortRef:histA.abortRef,actionId:'act-a1-once'})
 })).json()
 assert.equal(abADup.idempotent,true)
 assert.equal(abADup.outcome,'aborted')
 assert.equal(mock.interrupts.length,1,'duplicate actionId must NOT send second turn/interrupt')

 // 4. 76-02: Start a NEW turn-A2 on A, then replay the OLD abortRef from turn-A1 -> MUST reject as turn_changed and NOT touch turn-A2!
 mock.threads['native-A'].turns.push({id:'turn-A2',status:'inProgress'})
 const staleRes=await (await fetch(hub.base+'/abort',{
  method:'POST',headers:hdr,
  body:JSON.stringify({id:'row-A',abortRef:histA.abortRef,actionId:'act-stale-a1'})
 })).json()
 assert.equal(staleRes.ok,false)
 assert.equal(staleRes.outcome,'turn_changed')
 assert.equal(staleRes.stale,true)
 assert.equal(mock.threads['native-A'].turns[1].status,'inProgress','old abortRef must NEVER interrupt turn-A2!')
 assert.equal(mock.interrupts.length,1)

 // 5. 76-03: Desktop restarts (new instanceId) -> old abortRef for B invalidates immediately!
 const histB=await (await fetch(hub.base+'/history',{method:'POST',headers:hdr,body:JSON.stringify({id:'row-B'})})).json()
 assert.equal(histB.canAbort,true)
 mock.conn.close()
 mock=makeMockAppServer({instanceId:'inst-2-restarted',confirmInterrupt:true})
 const afterRestart=await (await fetch(hub.base+'/abort',{
  method:'POST',headers:hdr,
  body:JSON.stringify({id:'row-B',abortRef:histB.abortRef,actionId:'act-b-after-restart'})
 })).json()
 assert.equal(afterRestart.ok,false)
 assert.equal(afterRestart.outcome,'turn_changed')
 assert.equal(mock.interrupts.length,0,'restarted instance must reject old instance abortRef')
})

test('v0.7.6 (76-03 unconfirmed + /abort/status) & Hub natural-completion vs abort-intent separation',async t=>{
 const dir=makeBaseDir('test-v076-unconfirmed-')
 // Mock App Server that accepts turn/interrupt but delays turn/completed past confirmTimeoutMs
 const mock=makeMockAppServer({instanceId:'inst-slow',confirmInterrupt:false})
 const codexRt=createCodexRuntimeAdapter({
  dataDir:dir,
  transportFactory:async()=>mock.conn,
  confirmTimeoutMs:80
 })
 let releaseNatural=null
 const adapter={
  index:async()=>({
   fail:[],capabilities:['Codex'],
   rows:[
    {id:'row-A',key:'native-A',kind:'Codex',title:'慢中止任务',time:2000,busy:true,direct:true,workspace:'W'},
    {id:'row-nat',key:'native-nat',kind:'Codex',title:'自然完成竞态',time:1900,busy:false,direct:true,workspace:'W'}
   ]
  }),
  history:async(row)=>({revision:'rev-'+row.id,busy:row.id==='row-A',direct:true,messages:[{role:'user',text:row.title}]}),
  options:async()=>({models:[],projects:[]}),
  runTurn:async(_args,emit,onBound)=>{
   onBound({id:'row-nat',kind:'Codex',title:'自然完成竞态',time:Date.now(),direct:true,workspace:'W'})
   await new Promise(res=>{releaseNatural=res})
   // Resolves NORMALLY without throwing 'aborted' (simulating natural completion racing with abort intent!)
   emit('delta','自然完成的正文')
  }
 }
 const piRt=createPiRuntimeAdapter({
  dataDir:dir,
  transport:{
   getCapability:async()=>({supportsTurnAbort:true,instanceId:'pi-inst-1'}),
   getState:async(sid)=>({supportsTurnAbort:true,instanceId:'pi-inst-1',isStreaming:true,activeTurnId:'pi-t1',sessionId:sid}),
   abortTurn:async({instanceId,expectedTurnId})=>{
    if(instanceId==='pi-inst-1'&&expectedTurnId==='pi-t1'){piAborted++;return {turnScoped:true,outcome:'aborted',confirmed:true}}
    return {turnScoped:true,outcome:'turn_changed',reason:'turn_replaced'}
   },
   getTurnStatus:async()=>({outcome:'aborted'})
  }
 })
 const hub=await startTunnelHub(dir,adapter,codexRt,piRt)
 t.after(async()=>{try{await hub.close()}catch{};fs.rmSync(dir,{recursive:true,force:true})})

 const paired=await pairClient(hub.base,dir,{control:true})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+paired.access}

 // 1. Confirm timeout -> returns outcome='unconfirmed' (never falsely claims 'aborted'!)
 const histA=await (await fetch(hub.base+'/history',{method:'POST',headers:hdr,body:JSON.stringify({id:'row-A'})})).json()
 const abSlow=await (await fetch(hub.base+'/abort',{
  method:'POST',headers:hdr,
  body:JSON.stringify({id:'row-A',abortRef:histA.abortRef,actionId:'act-slow-1'})
 })).json()
 assert.equal(abSlow.outcome,'unconfirmed','must NOT report aborted before turn/completed confirmation')
 assert.equal(abSlow.stopped,false)

 // Complete turn on server -> read-only /abort/status resolves to 'aborted' WITHOUT sending a second turn/interrupt!
 mock.threads['native-A'].turns[0].status='interrupted'
 const stRes=await (await fetch(hub.base+'/abort/status',{
  method:'POST',headers:hdr,body:JSON.stringify({actionId:'act-slow-1'})
 })).json()
 assert.equal(stRes.found,true)
 assert.equal(stRes.outcome,'aborted')
 assert.equal(mock.interrupts.length,1,'/abort/status is read-only and must not send another interrupt')

 // 2. Hub natural-completion race: user clicks abort, but runTurn completes naturally -> task MUST be succeeded/already_completed, NOT aborted!
 const sendRes=await (await fetch(hub.base+'/send',{
  method:'POST',headers:hdr,
  body:JSON.stringify({kind:'Codex',id:'row-nat',revision:'rev-row-nat',text:'测试竞态',clientRequestId:'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'})
 })).json()
 assert.equal(sendRes.ok,true)
 await new Promise(r=>setTimeout(r,30))
 const abRaceP=fetch(hub.base+'/abort',{
  method:'POST',headers:hdr,
  body:JSON.stringify({id:'row-nat',runId:sendRes.runId,actionId:'act-race-1'})
 })
 releaseNatural()
 const abRace=await (await abRaceP).json()
 assert.equal(abRace.outcome,'already_completed','natural completion must report already_completed, not aborted')
})

test('v0.7.6 (76-04 & 76-05): read-only pair, kill-switch OFF, unavailable private stdio, legacy blind Codex abort rejected, Pi & AgentHub abort preserved',async t=>{
 const dir=makeBaseDir('test-v076-gating-')
 let killEnabled=false
 let piAborted=0
 const codexRt=createCodexRuntimeAdapter({
  dataDir:dir,
  isEnabled:()=>killEnabled,
  transportFactory:async()=>makeMockAppServer({instanceId:'inst-x'}).conn
 })
 const adapter={
  index:async()=>({
   fail:[],capabilities:['Codex','Pi'],
   rows:[
    {id:'row-codex',key:'native-A',kind:'Codex',title:'桌面Codex',time:2000,busy:true,direct:true,workspace:'W'},
    {id:'row-pi',key:'pi-sess-1',kind:'Pi',title:'外部Pi',time:1900,busy:true,direct:true,workspace:'W'}
   ]
  }),
  history:async(row)=>({revision:'rev-'+row.id,busy:true,direct:true,messages:[{role:'user',text:row.title}]}),
  abortSession:async(row)=>{if(row.kind==='Pi'){piAborted++;return true}return false},
  options:async()=>({models:[],projects:[]}),
  runTurn:async()=>{}
 }
 const piRt=createPiRuntimeAdapter({
  dataDir:dir,
  transport:{
   getCapability:async()=>({supportsTurnAbort:true,instanceId:'pi-inst-1'}),
   getState:async(sid)=>({supportsTurnAbort:true,instanceId:'pi-inst-1',isStreaming:true,activeTurnId:'pi-t1',sessionId:sid}),
   abortTurn:async({instanceId,expectedTurnId})=>{
    if(instanceId==='pi-inst-1'&&expectedTurnId==='pi-t1'){piAborted++;return {turnScoped:true,outcome:'aborted',confirmed:true}}
    return {turnScoped:true,outcome:'turn_changed',reason:'turn_replaced'}
   },
   getTurnStatus:async()=>({outcome:'aborted'})
  }
 })
 const hub=await startTunnelHub(dir,adapter,codexRt,piRt)
 t.after(async()=>{try{await hub.close()}catch{};fs.rmSync(dir,{recursive:true,force:true})})

 // 1. Kill-switch OFF -> external Codex canAbort=false, reason='external_abort_disabled', NO abortRef; Pi still abortable!
 const paired=await pairClient(hub.base,dir,{control:true})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+paired.access}
 const hCodexOff=await (await fetch(hub.base+'/history',{method:'POST',headers:hdr,body:JSON.stringify({id:'row-codex'})})).json()
 assert.equal(hCodexOff.canAbort,false)
 assert.equal(hCodexOff.abortReason,'external_abort_disabled')
 assert.equal(hCodexOff.abortRef,'')

 // 2. Legacy phone sending /abort with ONLY {id:'row-codex'} (no abortRef, no runId) -> REFUSED!
 const blindCodex=await (await fetch(hub.base+'/abort',{method:'POST',headers:hdr,body:JSON.stringify({id:'row-codex'})})).json()
 assert.equal(blindCodex.ok,false)
 assert.equal(blindCodex.outcome,'cannot_abort')
 assert.equal(blindCodex.reason,'abort_ref_required')

 // 3. 76-05: Turn-scoped external Pi abort works cleanly when Pi supports execution-side turn verification!
 const hPi=await (await fetch(hub.base+'/history',{method:'POST',headers:hdr,body:JSON.stringify({id:'row-pi'})})).json()
 assert.equal(hPi.canAbort,true)
 assert.equal(hPi.runSource,'external_pi_runtime')
 const abPi=await (await fetch(hub.base+'/abort',{method:'POST',headers:hdr,body:JSON.stringify({id:'row-pi',abortRef:hPi.abortRef,actionId:'act-pi-1'})})).json()
 assert.equal(abPi.ok,true)
 assert.equal(abPi.outcome,'aborted')
 assert.equal(piAborted,1)

 // 4. Read-only pairing -> canAbort=false, abortReason='readonly', /abort returns 403!
 const ro=await pairClient(hub.base,dir,{control:false})
 const roHdr={'Content-Type':'application/json',Authorization:'Bearer '+ro.access}
 const hRo=await (await fetch(hub.base+'/history',{method:'POST',headers:roHdr,body:JSON.stringify({id:'row-pi'})})).json()
 assert.equal(hRo.canAbort,false)
 assert.equal(hRo.abortReason,'readonly')
 const abRo=await fetch(hub.base+'/abort',{method:'POST',headers:roHdr,body:JSON.stringify({id:'row-pi'})})
 assert.equal(abRo.status,403)
})
