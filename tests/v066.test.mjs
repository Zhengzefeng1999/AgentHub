import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import {mkdtempSync} from 'node:fs'
import {createHash,randomUUID} from 'node:crypto'
import vm from 'node:vm'
import {makeCore,save,token} from '../desktop/hub.mjs'
import {computeInteractionDeadline,createLedger} from '../desktop/ledger.mjs'
import {piTurn,buildCodexServerRequestHandler} from '../desktop/direct.mjs'
import {digest,stageWorkspaceFiles,cleanupWorkspaceCopies,cleanupOrphanedWorkspaceCopies} from '../desktop/history.mjs'
import {harnessFeatures} from '../desktop/harnesses.mjs'
import {createProbeEventCollector,mergeCapabilityProbeRecord} from '../desktop/probe-capabilities.mjs'

function makeBaseDir(prefix){
 return mkdtempSync(path.join(process.env.AGENTHUB_HOME,prefix))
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

async function waitFor(fn,timeoutMs=4000,stepMs=25){
 const end=Date.now()+timeoutMs
 while(Date.now()<end){
  const v=await fn()
  if(v)return v
  await new Promise(r=>setTimeout(r,stepMs))
 }
 throw new Error('waitFor timed out')
}

async function createMockPiServer({
 responseMode='ok',responseModes=null,responseDelayMs=0,finishOnUiResponse=false,
 holdResponse=false,uiMethod='select',uiTimeout=30000,emitDuplicate=true,extraUiRequests=[]
}){
 const uiResponses=[]
 let sseSend=null
 let finishSse=null
 const heldResponses=[]
 const srv=http.createServer((req,res)=>{
  if(req.method==='POST'&&req.url==='/api/agent/pi-s1'){
   let body=''
   req.on('data',c=>body+=c)
   req.on('end',()=>{
    const msg=JSON.parse(body||'{}')
    if(msg.type==='prompt'){
     res.writeHead(200,{'Content-Type':'application/json'})
     res.end(JSON.stringify({ok:true,turnId:'mock-turn-1',instanceId:'mock-inst-1',supportsTurnAbort:true}))
     return
    }
    if(msg.type==='abort_turn'){
     res.writeHead(200,{'Content-Type':'application/json'})
     res.end(JSON.stringify({turnScoped:true,outcome:'aborted',confirmed:true}))
     if(sseSend){sseSend({type:'agent_end',turnId:'mock-turn-1',instanceId:'mock-inst-1',aborted:true})}
     return
    }
    if(msg.type==='extension_ui_response'){
     const idx=uiResponses.length
     uiResponses.push(msg)
     const mode=Array.isArray(responseModes)?(responseModes[idx]??responseMode):responseMode
     if(finishOnUiResponse&&(finishOnUiResponse===true||idx+1>=finishOnUiResponse)){
      if(finishSse)finishSse()
     }
     const sendFinal=()=>{
      if(res.writableEnded||req.socket.destroyed)return
      if(mode==='503'){
       res.writeHead(503,{'Content-Type':'application/json'})
       res.end(JSON.stringify({error:'busy'}))
       return
      }
      if(mode==='drop'){
       // Simulate connection reset / unknown delivery outcome
       req.socket.destroy()
       return
      }
      res.writeHead(200,{'Content-Type':'application/json'})
      res.end(JSON.stringify({ok:true}))
     }
     if(holdResponse){
      heldResponses.push(sendFinal)
      return
     }
     if(responseDelayMs>0){
      setTimeout(sendFinal,responseDelayMs)
      return
     }
     sendFinal()
     return
    }
    res.writeHead(200,{'Content-Type':'application/json'})
    res.end(JSON.stringify({ok:true}))
   })
   return
  }
  if(req.method==='GET'&&req.url==='/api/agent/pi-s1/events'){
   res.writeHead(200,{'Content-Type':'text/event-stream'})
   sseSend=obj=>{if(!res.writableEnded)res.write(`data: ${JSON.stringify(obj)}\n\n`)}
   finishSse=()=>{
    if(!res.writableEnded){
     sseSend({type:'message_start',turnId:'mock-turn-1',instanceId:'mock-inst-1',message:{role:'assistant'}})
     sseSend({type:'message_update',turnId:'mock-turn-1',instanceId:'mock-inst-1',assistantMessageEvent:{type:'text_delta',delta:'finished'}})
     sseSend({type:'agent_end',turnId:'mock-turn-1',instanceId:'mock-inst-1'})
     res.end()
    }
   }
   setTimeout(()=>{
    sseSend({type:'agent_start',turnId:'mock-turn-1',instanceId:'mock-inst-1'})
    const reqEv=uiMethod==='confirm'
     ?{type:'extension_ui_request',turnId:'mock-turn-1',instanceId:'mock-inst-1',id:'ui-req-1',method:'confirm',title:'确认执行',message:'允许运行检查命令吗？',timeout:uiTimeout}
     :{type:'extension_ui_request',turnId:'mock-turn-1',instanceId:'mock-inst-1',id:'ui-req-1',method:'select',title:'请选择格式',message:'输出哪种格式？',options:['Markdown','HTML'],timeout:uiTimeout}
    sseSend(reqEv)
    if(emitDuplicate)sseSend({...reqEv,title:'重复广播'})
    for(const extra of extraUiRequests)sseSend({turnId:'mock-turn-1',instanceId:'mock-inst-1',...extra})
   },30)
   return
  }
  res.writeHead(404);res.end()
 })
 await new Promise(ok=>srv.listen(0,'127.0.0.1',ok))
 return {
  url:`http://127.0.0.1:${srv.address().port}`,
  uiResponses,
  emitUi:ev=>{if(sseSend)sseSend({turnId:'mock-turn-1',instanceId:'mock-inst-1',...ev})},
  sendDup:()=>{
   if(sseSend)sseSend({type:'extension_ui_request',turnId:'mock-turn-1',instanceId:'mock-inst-1',id:'ui-req-1',method:uiMethod,title:'再次广播',message:'重复事件',options:['Markdown'],timeout:uiTimeout})
  },
  releaseResponses:()=>{while(heldResponses.length)heldResponses.shift()()},
  finish:()=>finishSse&&finishSse(),
  close:()=>new Promise(ok=>{while(heldResponses.length)heldResponses.shift()();srv.close(ok);srv.closeAllConnections()})
 }
}

async function readSseEvents(url,headers,body){
 const r=await fetch(url,{method:'POST',headers,body:JSON.stringify(body)})
 const txt=await r.text()
 return txt.split('\n\n').flatMap(chunk=>chunk.split('\n').filter(l=>l.startsWith('data:')).map(l=>JSON.parse(l.slice(5).trim())))
}

function loadFrontendAttachmentEvaluator(){
 const src=fs.readFileSync(new URL('../android/assets/hub.js',import.meta.url),'utf8')
 const start=src.indexOf('function evalHarnessAttachmentSupport(')
 assert.ok(start>0,'evalHarnessAttachmentSupport must exist in android/assets/hub.js')
 const end=src.indexOf('function harnessAttachmentSupport(',start)
 assert.ok(end>start,'harnessAttachmentSupport must follow evalHarnessAttachmentSupport')
 const fnSrc=src.slice(start,end)
 const ctx={}
 vm.runInNewContext(fnSrc+';this.fn=evalHarnessAttachmentSupport;',ctx)
 return ctx.fn
}

test('Issue A: Pi HTTP 503 rejection returns non-200 to phone, marks interaction & finished task as verify, never resends, and supports ack',async t=>{
 const dir=makeBaseDir('test-issue-a-503-')
 const pi=await createMockPiServer({responseMode:'503',uiMethod:'select',uiTimeout:25000})
 const row={id:'pi-row-1',key:'pi-s1',kind:'Pi',title:'Pi 测试',time:Date.now(),direct:true,workspace:'ws'}
 const adapter={
  index:async()=>({fail:[],capabilities:['Pi'],rows:[row]}),
  history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}),
  runTurn:async({onInteraction,allowApprove,signal},emit,onBound)=>{
   onBound(row)
   return piTurn({
    cfg:{url:pi.url,headers:{Authorization:'Basic dTpw'}},
    cwd:dir,key:'pi-s1',model:'',effort:'',text:'hi',
    allowApprove,onInteraction,signal
   },emit,()=>{})
  }
 }
 const hub=await startTunnelHub(dir,adapter)
 t.after(async()=>{await hub.close();await pi.close();fs.rmSync(dir,{recursive:true,force:true})})

 const {access}=await pairClient(hub.base,dir,{control:true,approve:true})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
 const sendRes=await fetch(hub.base+'/send',{
  method:'POST',headers:hdr,body:JSON.stringify({id:'pi-row-1',revision:'v1',text:'hello',clientRequestId:randomUUID()})
 })
 assert.equal(sendRes.status,200)
 const {runId}=await sendRes.json()

 const snap1=await waitFor(async()=>{
  const s=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
  return s.interactions.length===1?s:null
 })
 const inter=snap1.interactions[0]
 assert.equal(inter.status,'pending')

 const actId='act-503-'+randomUUID().slice(0,8)
 const resReply=await fetch(hub.base+'/interactions/resolve',{
  method:'POST',headers:hdr,
  body:JSON.stringify({interactionId:inter.interactionId,taskId:runId,expectedVersion:inter.version,action:'answer',answers:{pi_ui:['Markdown']},clientActionId:actId})
 })
 assert.equal(resReply.status,502,'HTTP 503 from Pi MUST NOT return HTTP 200 to phone')
 const body502=await resReply.json()
 assert.equal(body502.error,'interactionDeliveryFailed')
 assert.equal(body502.delivery,'failed')
 assert.equal(body502.interaction.status,'verify')
 assert.equal(pi.uiResponses.length,1,'must send exactly once to Pi, never auto-retry')

 // Duplicate broadcast MUST NOT create a second interaction; ledger still keeps verify visible in snapshot
 pi.sendDup()
 await new Promise(r=>setTimeout(r,80))
 const snap2=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
 assert.equal(snap2.interactions.length,1,'verify interaction must remain visible in snapshot')
 assert.equal(snap2.interactions[0].status,'verify')

 // Even when Pi later emits agent_end, task MUST finish as verify (NEVER succeeded!)
 pi.finish()
 const finalSnap=await waitFor(async()=>{
  const s=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
  const tk=s.tasks.find(x=>x.taskId===runId)
  return tk&&tk.finishedAt>0?s:null
 })
 const finalTask=finalSnap.tasks.find(x=>x.taskId===runId)
 assert.equal(finalTask.status,'verify','task with rejected interaction MUST NOT become succeeded!')
 assert.equal(finalTask.errorCode,'interaction_delivery_uncertain')

 // Idempotent retry with same clientActionId still reports 502 failure and does NOT resend to Pi
 const retryRes=await fetch(hub.base+'/interactions/resolve',{
  method:'POST',headers:hdr,
  body:JSON.stringify({interactionId:inter.interactionId,taskId:runId,expectedVersion:inter.version,action:'answer',answers:{pi_ui:['Markdown']},clientActionId:actId})
 })
 assert.equal(retryRes.status,502)
 assert.equal(pi.uiResponses.length,1,'idempotent retry MUST NOT resend to Pi')

 // User acknowledges after verifying on desktop -> verify card clears
 const ackRes=await fetch(hub.base+'/interactions/resolve',{
  method:'POST',headers:hdr,
  body:JSON.stringify({interactionId:inter.interactionId,taskId:runId,expectedVersion:snap2.interactions[0].version,action:'ack'})
 })
 assert.equal(ackRes.status,200)
 const afterAck=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
 assert.equal(afterAck.interactions.length,0)
})

test('Issue A: Pi uncertain delivery (connection drop) on confirm approval marks verify, NEVER auto-resends, and confirmed HTTP 200 succeeds cleanly',async t=>{
 // Part 1: Dropped connection on confirm approval -> uncertain, single send, task ends verify
 const dir1=makeBaseDir('test-issue-a-drop-')
 const piDrop=await createMockPiServer({responseMode:'drop',uiMethod:'confirm',uiTimeout:25000})
 const row1={id:'pi-drop-1',key:'pi-s1',kind:'Pi',title:'Pi 审批中断',time:Date.now(),direct:true,workspace:'ws'}
 const hub1=await startTunnelHub(dir1,{
  index:async()=>({fail:[],capabilities:['Pi'],rows:[row1]}),
  history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}),
  runTurn:async({onInteraction,allowApprove,signal},emit,onBound)=>{
   onBound(row1)
   return piTurn({cfg:{url:piDrop.url,headers:{Authorization:'Basic dTpw'}},cwd:dir1,key:'pi-s1',model:'',effort:'',text:'hi',allowApprove,onInteraction,signal},emit,()=>{})
  }
 })
 t.after(async()=>{await hub1.close();await piDrop.close();fs.rmSync(dir1,{recursive:true,force:true})})

 const p1=await pairClient(hub1.base,dir1,{control:true,approve:true})
 const h1={'Content-Type':'application/json',Authorization:'Bearer '+p1.access}
 const {runId:r1}=await (await fetch(hub1.base+'/send',{method:'POST',headers:h1,body:JSON.stringify({id:'pi-drop-1',revision:'v1',text:'go',clientRequestId:randomUUID()})})).json()
 const s1=await waitFor(async()=>{
  const s=await (await fetch(hub1.base+'/tasks/snapshot',{method:'POST',headers:h1,body:'{}'})).json()
  return s.interactions.length===1?s:null
 })
 const resp1=await fetch(hub1.base+'/interactions/resolve',{
  method:'POST',headers:h1,
  body:JSON.stringify({interactionId:s1.interactions[0].interactionId,taskId:r1,expectedVersion:1,action:'approve',clientActionId:'act-drop-1'})
 })
 assert.equal(resp1.status,502)
 const b1=await resp1.json()
 assert.equal(b1.error,'interactionDeliveryUncertain')
 assert.equal(b1.delivery,'uncertain')
 assert.equal(piDrop.uiResponses.length,1,'uncertain approval MUST NEVER be resent automatically!')
 piDrop.finish()
 const end1=await waitFor(async()=>{
  const s=await (await fetch(hub1.base+'/tasks/snapshot',{method:'POST',headers:h1,body:'{}'})).json()
  const tk=s.tasks.find(x=>x.taskId===r1)
  return tk&&tk.finishedAt>0?tk:null
 })
 assert.equal(end1.status,'verify')

 // Part 2: Confirmed HTTP 200 delivery -> phone gets 200, ledger is answered, task ends succeeded
 const dir2=makeBaseDir('test-issue-a-ok-')
 const piOk=await createMockPiServer({responseMode:'ok',uiMethod:'select',uiTimeout:25000})
 const row2={id:'pi-ok-1',key:'pi-s1',kind:'Pi',title:'Pi 正常确认',time:Date.now(),direct:true,workspace:'ws'}
 const hub2=await startTunnelHub(dir2,{
  index:async()=>({fail:[],capabilities:['Pi'],rows:[row2]}),
  history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}),
  runTurn:async({onInteraction,allowApprove,signal},emit,onBound)=>{
   onBound(row2)
   return piTurn({cfg:{url:piOk.url,headers:{Authorization:'Basic dTpw'}},cwd:dir2,key:'pi-s1',model:'',effort:'',text:'hi',allowApprove,onInteraction,signal},emit,()=>{})
  }
 })
 t.after(async()=>{await hub2.close();await piOk.close();fs.rmSync(dir2,{recursive:true,force:true})})

 const p2=await pairClient(hub2.base,dir2,{control:true,approve:true})
 const h2={'Content-Type':'application/json',Authorization:'Bearer '+p2.access}
 const {runId:r2}=await (await fetch(hub2.base+'/send',{method:'POST',headers:h2,body:JSON.stringify({id:'pi-ok-1',revision:'v1',text:'go',clientRequestId:randomUUID()})})).json()
 const s2=await waitFor(async()=>{
  const s=await (await fetch(hub2.base+'/tasks/snapshot',{method:'POST',headers:h2,body:'{}'})).json()
  return s.interactions.length===1?s:null
 })
 const resp2=await fetch(hub2.base+'/interactions/resolve',{
  method:'POST',headers:h2,
  body:JSON.stringify({interactionId:s2.interactions[0].interactionId,taskId:r2,expectedVersion:1,action:'answer',answers:{pi_ui:['HTML']},clientActionId:'act-ok-1'})
 })
 assert.equal(resp2.status,200)
 const b2=await resp2.json()
 assert.equal(b2.ok,true)
 assert.equal(b2.delivery,'confirmed')
 assert.equal(b2.interaction.status,'answered')
 assert.deepEqual(piOk.uiResponses,[{type:'extension_ui_response',id:'ui-req-1',value:'HTML'}])
 piOk.finish()
 const end2=await waitFor(async()=>{
  const s=await (await fetch(hub2.base+'/tasks/snapshot',{method:'POST',headers:h2,body:'{}'})).json()
  const tk=s.tasks.find(x=>x.taskId===r2)
  return tk&&tk.finishedAt>0?tk:null
 })
 assert.equal(end2.status,'succeeded')
})

test('Issue B: Shorter tool-provided timeout (1.2s / 3s) is obeyed across Pi adapter, hub timer, and ledger — accepted before deadline, rejected after',async t=>{
 // Case 1: 3000ms deadline -> ledger window MUST be ~3000ms (NOT 10000ms!) and answering before deadline succeeds
 const dir1=makeBaseDir('test-issue-b-ok-')
 const pi1=await createMockPiServer({responseMode:'ok',uiMethod:'select',uiTimeout:3000,emitDuplicate:false})
 const row1={id:'pi-b1',key:'pi-s1',kind:'Pi',title:'短期限内',time:Date.now(),direct:true,workspace:'ws'}
 const hub1=await startTunnelHub(dir1,{
  index:async()=>({fail:[],capabilities:['Pi'],rows:[row1]}),
  history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}),
  runTurn:async({onInteraction,allowApprove,signal},emit,onBound)=>{
   onBound(row1)
   return piTurn({cfg:{url:pi1.url,headers:{Authorization:'Basic dTpw'}},cwd:dir1,key:'pi-s1',model:'',effort:'',text:'hi',allowApprove,onInteraction,signal},emit,()=>{})
  }
 })
 t.after(async()=>{await hub1.close();await pi1.close();fs.rmSync(dir1,{recursive:true,force:true})})

 const p1=await pairClient(hub1.base,dir1,{control:true,approve:true})
 const h1={'Content-Type':'application/json',Authorization:'Bearer '+p1.access}
 const {runId:r1}=await (await fetch(hub1.base+'/send',{method:'POST',headers:h1,body:JSON.stringify({id:'pi-b1',revision:'v1',text:'short ok',clientRequestId:randomUUID()})})).json()
 const s1=await waitFor(async()=>{
  const s=await (await fetch(hub1.base+'/tasks/snapshot',{method:'POST',headers:h1,body:'{}'})).json()
  return s.interactions.length===1?s:null
 })
 const span1=s1.interactions[0].expiresAt-s1.interactions[0].createdAt
 assert.ok(span1>0&&span1<=3200,`expected ~3000ms deadline, NOT 10000ms floor; got ${span1}ms`)
 const okResp=await fetch(hub1.base+'/interactions/resolve',{
  method:'POST',headers:h1,
  body:JSON.stringify({interactionId:s1.interactions[0].interactionId,taskId:r1,expectedVersion:1,action:'answer',answers:{pi_ui:['Markdown']},clientActionId:'b-ok'})
 })
 assert.equal(okResp.status,200)
 pi1.finish()

 // Case 2: 900ms deadline -> after 1150ms ledger & timer expire it, resolve is rejected with 409, and Pi gets cancelled:true
 const dir2=makeBaseDir('test-issue-b-exp-')
 const pi2=await createMockPiServer({responseMode:'ok',uiMethod:'select',uiTimeout:900,emitDuplicate:false})
 const row2={id:'pi-b2',key:'pi-s1',kind:'Pi',title:'短期限超时',time:Date.now(),direct:true,workspace:'ws'}
 const hub2=await startTunnelHub(dir2,{
  index:async()=>({fail:[],capabilities:['Pi'],rows:[row2]}),
  history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}),
  runTurn:async({onInteraction,allowApprove,signal},emit,onBound)=>{
   onBound(row2)
   return piTurn({cfg:{url:pi2.url,headers:{Authorization:'Basic dTpw'}},cwd:dir2,key:'pi-s1',model:'',effort:'',text:'hi',allowApprove,onInteraction,signal},emit,()=>{})
  }
 })
 t.after(async()=>{await hub2.close();await pi2.close();fs.rmSync(dir2,{recursive:true,force:true})})

 const p2=await pairClient(hub2.base,dir2,{control:true,approve:true})
 const h2={'Content-Type':'application/json',Authorization:'Bearer '+p2.access}
 const {runId:r2}=await (await fetch(hub2.base+'/send',{method:'POST',headers:h2,body:JSON.stringify({id:'pi-b2',revision:'v1',text:'short expire',clientRequestId:randomUUID()})})).json()
 const s2=await waitFor(async()=>{
  const s=await (await fetch(hub2.base+'/tasks/snapshot',{method:'POST',headers:h2,body:'{}'})).json()
  return s.interactions.length===1?s:null
 })
 const inter2=s2.interactions[0]
 const span2=inter2.expiresAt-inter2.createdAt
 assert.ok(span2>0&&span2<=1100,`expected ~900ms deadline, got ${span2}ms`)

 await new Promise(r=>setTimeout(r,1150))
 const lateResp=await fetch(hub2.base+'/interactions/resolve',{
  method:'POST',headers:h2,
  body:JSON.stringify({interactionId:inter2.interactionId,taskId:r2,expectedVersion:1,action:'answer',answers:{pi_ui:['Markdown']},clientActionId:'b-late'})
 })
 assert.equal(lateResp.status,409,'submission after tool deadline MUST be rejected!')
 const stored2=hub2.core.ledger.getInteraction(inter2.interactionId)
 assert.equal(stored2.status,'expired')
 await waitFor(()=>pi2.uiResponses.length>=1)
 assert.deepEqual(pi2.uiResponses[0],{type:'extension_ui_response',id:'ui-req-1',cancelled:true})
 pi2.finish()
})

test('Issue D: Probe collector consumes confirmed parameters events and separates requestedModel vs actualModel',t=>{
 const prevHome=process.env.AGENTHUB_HOME
 const tmp=mkdtempSync(path.join(prevHome,'test-issue-d-'))
 t.after(()=>{process.env.AGENTHUB_HOME=prevHome;fs.rmSync(tmp,{recursive:true,force:true})})
 process.env.AGENTHUB_HOME=tmp

 const docCol=createProbeEventCollector()
 docCol.onEvent('meta',{model:'wrong-meta'})
 docCol.onEvent('parameters',{model:'unconfirmed-model',confirmed:false})
 docCol.onEvent('parameters',{model:'model-B',effort:'high',confirmed:true})
 docCol.onEvent('delta','DOC-123456')
 assert.equal(docCol.actualModel,'model-B')
 assert.equal(docCol.reply,'DOC-123456')

 const imgCol=createProbeEventCollector()
 imgCol.onEvent('parameters',{model:'model-B',confirmed:true})
 imgCol.onEvent('delta','IMG-654321')
 assert.equal(imgCol.actualModel,'model-B')

 const merged=mergeCapabilityProbeRecord({},'Codex',{
  tool:'Codex',toolVersion:'codex-cli 0.172.0',requestedModel:'',actualModel:docCol.actualModel,
  probedAt:'2026-12-24T00:30:00Z',
  results:{
   files:{passed:true,requestedModel:'',actualModel:docCol.actualModel},
   images:{passed:true,requestedModel:'',actualModel:imgCol.actualModel}
  }
 })
 assert.equal(merged.Codex.items.files.requestedModel,'')
 assert.equal(merged.Codex.items.files.actualModel,'model-B')
 assert.equal(merged.Codex.items.images.actualModel,'model-B')

 fs.writeFileSync(path.join(tmp,'capabilities.json'),JSON.stringify(merged),'utf8')

 // Selecting the actual probed model-B MUST pass!
 const okB=harnessFeatures({id:'Codex',protocol:'codex'},{currentToolVersion:'codex-cli 0.172.0',model:'model-B'})
 assert.equal(okB.files,'verified')
 assert.equal(okB.images,'verified')
 assert.equal(okB.details.files.actualModel,'model-B')
 assert.equal(okB.details.files.requestedModel,'')

 // Selecting another model-C MUST downgrade to model_mismatch!
 const badC=harnessFeatures({id:'Codex',protocol:'codex'},{currentToolVersion:'codex-cli 0.172.0',model:'model-C'})
 assert.equal(badC.files,'unverified')
 assert.equal(badC.images,'unverified')
 assert.equal(badC.staleByCapability.files,'model_mismatch')
 assert.equal(badC.staleByCapability.images,'model_mismatch')
})

test('Issue E: Manifest entry-level validation rejects [null], missing fields, bad sha256, and mixed valid+corrupted arrays without modifying file or throwing on cleanup',t=>{
 const dir=makeBaseDir('test-issue-e-')
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const wsDir=path.join(dir,'ws')
 fs.mkdirSync(wsDir,{recursive:true})
 const src=path.join(dir,'doc.txt')
 fs.writeFileSync(src,'hello-issue-e','utf8')
 const sha=createHash('sha256').update('hello-issue-e').digest('hex')
 const manifestPath=path.join(dir,'workspace-attachments.json')

 const validEntry={path:path.join(wsDir,'.agenthub-attachments','ok.txt'),sha256:'a'.repeat(64),createdAt:Date.now()}
 const badPayloads=[
  '[null]',
  '[{}]',
  JSON.stringify([{path:path.join(wsDir,'missing-sha.txt')}]),
  JSON.stringify([{path:path.join(wsDir,'bad-sha.txt'),sha256:'not-a-hex'}]),
  JSON.stringify([validEntry,null]),
  JSON.stringify([validEntry,{path:'',sha256:'b'.repeat(64)}])
 ]

 for(const raw of badPayloads){
  fs.writeFileSync(manifestPath,raw,'utf8')
  assert.throws(()=>{
   stageWorkspaceFiles(wsDir,[{uploadId:'e0011223',filename:'doc.txt',filePath:src,sha256:sha,isImage:false}],dir)
  },/manifestCorrupted/,`must reject invalid manifest payload: ${raw}`)
  assert.equal(fs.existsSync(path.join(wsDir,'.agenthub-attachments')),false,'must stage 0 files on invalid manifest')
  assert.equal(fs.readFileSync(manifestPath,'utf8'),raw,'must preserve invalid manifest untouched')

  // Cleanup MUST NOT throw TypeError and MUST report corrupted without modifying file
  const orphanRes=cleanupOrphanedWorkspaceCopies(dir)
  assert.equal(orphanRes.corrupted,true)
  assert.equal(fs.readFileSync(manifestPath,'utf8'),raw)

  const directClean=cleanupWorkspaceCopies([validEntry],dir)
  assert.equal(directClean.corrupted,true)
  assert.equal(fs.readFileSync(manifestPath,'utf8'),raw)
 }
})

test('Spec 1: Early agent_end waits for claimed in-flight deliveries (reversed/normal 503, 200 control, multi-interaction, bounded timeout & abort)',async t=>{
 // (a) Reversed timing: Pi emits agent_end immediately, then returns HTTP 503 after 450ms -> task MUST end verify and stream MUST NOT push done!
 {
  const dir=makeBaseDir('test-spec1-rev503-')
  const pi=await createMockPiServer({responseMode:'503',responseDelayMs:450,finishOnUiResponse:true,emitDuplicate:false})
  const row={id:'pi-s1-rev',key:'pi-s1',kind:'Pi',title:'早结束503',time:Date.now(),direct:true,workspace:'ws'}
  const hub=await startTunnelHub(dir,{
   index:async()=>({fail:[],capabilities:['Pi'],rows:[row]}),
   history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}),
   runTurn:async({onInteraction,allowApprove,signal},emit,onBound)=>{
    onBound(row)
    return piTurn({cfg:{url:pi.url,headers:{Authorization:'Basic dTpw'}},cwd:dir,key:'pi-s1',model:'',effort:'',text:'hi',allowApprove,onInteraction,signal},emit,()=>{})
   }
  })
  t.after(async()=>{await hub.close();await pi.close();fs.rmSync(dir,{recursive:true,force:true})})

  const {access}=await pairClient(hub.base,dir,{control:true,approve:true})
  const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
  const {runId}=await (await fetch(hub.base+'/send',{method:'POST',headers:hdr,body:JSON.stringify({id:'pi-s1-rev',revision:'v1',text:'go',clientRequestId:randomUUID()})})).json()
  const streamPromise=readSseEvents(hub.base+'/stream',hdr,{runId,afterSeq:0})
  const snap=await waitFor(async()=>{
   const s=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
   return s.interactions.length===1?s:null
  })
  const res=await fetch(hub.base+'/interactions/resolve',{
   method:'POST',headers:hdr,
   body:JSON.stringify({interactionId:snap.interactions[0].interactionId,taskId:runId,expectedVersion:1,action:'answer',answers:{pi_ui:['Markdown']},clientActionId:'spec1-rev'})
  })
  assert.equal(res.status,502)
  const streamEvents=await streamPromise
  assert.equal(streamEvents.some(e=>e.type==='done'),false,'stream MUST NOT emit done when interaction failed')
  assert.equal(streamEvents.at(-1).type,'error')
  assert.equal(streamEvents.at(-1).error,'interactionDeliveryFailed')

  const finalTask=await waitFor(async()=>{
   const s=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
   const tk=s.tasks.find(x=>x.taskId===runId)
   return tk&&tk.finishedAt>0?tk:null
  })
  assert.equal(finalTask.status,'verify','reversed timing MUST still finish task as verify, NEVER succeeded')
  assert.equal(finalTask.errorCode,'interaction_delivery_uncertain')
 }

 // (b) Success control: Pi emits agent_end immediately, then returns HTTP 200 after 300ms -> task succeeds & stream pushes done
 {
  const dir=makeBaseDir('test-spec1-rev200-')
  const pi=await createMockPiServer({responseMode:'ok',responseDelayMs:300,finishOnUiResponse:true,emitDuplicate:false})
  const row={id:'pi-s1-ok',key:'pi-s1',kind:'Pi',title:'早结束200',time:Date.now(),direct:true,workspace:'ws'}
  const hub=await startTunnelHub(dir,{
   index:async()=>({fail:[],capabilities:['Pi'],rows:[row]}),
   history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}),
   runTurn:async({onInteraction,allowApprove,signal},emit,onBound)=>{
    onBound(row)
    return piTurn({cfg:{url:pi.url,headers:{Authorization:'Basic dTpw'}},cwd:dir,key:'pi-s1',model:'',effort:'',text:'hi',allowApprove,onInteraction,signal},emit,()=>{})
   }
  })
  t.after(async()=>{await hub.close();await pi.close();fs.rmSync(dir,{recursive:true,force:true})})

  const {access}=await pairClient(hub.base,dir,{control:true,approve:true})
  const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
  const {runId}=await (await fetch(hub.base+'/send',{method:'POST',headers:hdr,body:JSON.stringify({id:'pi-s1-ok',revision:'v1',text:'go',clientRequestId:randomUUID()})})).json()
  const streamPromise=readSseEvents(hub.base+'/stream',hdr,{runId,afterSeq:0})
  const snap=await waitFor(async()=>{
   const s=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
   return s.interactions.length===1?s:null
  })
  const res=await fetch(hub.base+'/interactions/resolve',{
   method:'POST',headers:hdr,
   body:JSON.stringify({interactionId:snap.interactions[0].interactionId,taskId:runId,expectedVersion:1,action:'answer',answers:{pi_ui:['HTML']},clientActionId:'spec1-ok'})
  })
  assert.equal(res.status,200)
  const streamEvents=await streamPromise
  assert.equal(streamEvents.at(-1).type,'done')
  const finalTask=await waitFor(async()=>{
   const s=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
   const tk=s.tasks.find(x=>x.taskId===runId)
   return tk&&tk.finishedAt>0?tk:null
  })
  assert.equal(finalTask.status,'succeeded')
 }

 // (c) Multiple interactions: first fails 503 delayed, second succeeds 200 & triggers early agent_end -> task MUST still end verify!
 {
  const dir=makeBaseDir('test-spec1-multi-')
  const pi=await createMockPiServer({
   responseModes:['503','ok'],responseDelayMs:250,finishOnUiResponse:2,emitDuplicate:false,
   extraUiRequests:[{type:'extension_ui_request',id:'ui-req-2',method:'select',title:'第二项',message:'再选',options:['A','B'],timeout:25000}]
  })
  const row={id:'pi-s1-multi',key:'pi-s1',kind:'Pi',title:'多交互',time:Date.now(),direct:true,workspace:'ws'}
  const hub=await startTunnelHub(dir,{
   index:async()=>({fail:[],capabilities:['Pi'],rows:[row]}),
   history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}),
   runTurn:async({onInteraction,allowApprove,signal},emit,onBound)=>{
    onBound(row)
    return piTurn({cfg:{url:pi.url,headers:{Authorization:'Basic dTpw'}},cwd:dir,key:'pi-s1',model:'',effort:'',text:'hi',allowApprove,onInteraction,signal},emit,()=>{})
   }
  })
  t.after(async()=>{await hub.close();await pi.close();fs.rmSync(dir,{recursive:true,force:true})})

  const {access}=await pairClient(hub.base,dir,{control:true,approve:true})
  const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
  const {runId}=await (await fetch(hub.base+'/send',{method:'POST',headers:hdr,body:JSON.stringify({id:'pi-s1-multi',revision:'v1',text:'go',clientRequestId:randomUUID()})})).json()
  const snap=await waitFor(async()=>{
   const s=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
   return s.interactions.length===2?s:null
  })
  const [rA,rB]=await Promise.all([
   fetch(hub.base+'/interactions/resolve',{method:'POST',headers:hdr,body:JSON.stringify({interactionId:snap.interactions[0].interactionId,taskId:runId,expectedVersion:1,action:'answer',answers:{pi_ui:['Markdown']},clientActionId:'m-1'})}),
   fetch(hub.base+'/interactions/resolve',{method:'POST',headers:hdr,body:JSON.stringify({interactionId:snap.interactions[1].interactionId,taskId:runId,expectedVersion:1,action:'answer',answers:{pi_ui:['A']},clientActionId:'m-2'})})
  ])
  assert.deepEqual([rA.status,rB.status].sort(),[200,502])
  const finalTask=await waitFor(async()=>{
   const s=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
   const tk=s.tasks.find(x=>x.taskId===runId)
   return tk&&tk.finishedAt>0?tk:null
  })
  assert.equal(finalTask.status,'verify')
 }

 // (d) Bounded timeout & abort: wedged delivery with early agent_end MUST terminate cleanly as verify (never hang or succeed)
 {
  const dir=makeBaseDir('test-spec1-bound-')
  const pi=await createMockPiServer({responseMode:'ok',holdResponse:true,finishOnUiResponse:true,emitDuplicate:false})
  const row={id:'pi-s1-bound',key:'pi-s1',kind:'Pi',title:'有界超时',time:Date.now(),direct:true,workspace:'ws'}
  const hub=await startTunnelHub(dir,{
   index:async()=>({fail:[],capabilities:['Pi'],rows:[row]}),
   history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}),
   runTurn:async({onInteraction,allowApprove,signal},emit,onBound)=>{
    onBound(row)
    return piTurn({cfg:{url:pi.url,headers:{Authorization:'Basic dTpw'}},cwd:dir,key:'pi-s1',model:'',effort:'',text:'hi',allowApprove,onInteraction,signal},emit,()=>{})
   }
  },{deliverySettleMs:250})
  t.after(async()=>{await hub.close();await pi.close();fs.rmSync(dir,{recursive:true,force:true})})

  const {access}=await pairClient(hub.base,dir,{control:true,approve:true})
  const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
  const {runId}=await (await fetch(hub.base+'/send',{method:'POST',headers:hdr,body:JSON.stringify({id:'pi-s1-bound',revision:'v1',text:'go',clientRequestId:randomUUID()})})).json()
  const snap=await waitFor(async()=>{
   const s=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
   return s.interactions.length===1?s:null
  })
  const pendingResolve=fetch(hub.base+'/interactions/resolve',{
   method:'POST',headers:hdr,
   body:JSON.stringify({interactionId:snap.interactions[0].interactionId,taskId:runId,expectedVersion:1,action:'answer',answers:{pi_ui:['Markdown']},clientActionId:'bound-1'})
  })
  const finalTask=await waitFor(async()=>{
   const s=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
   const tk=s.tasks.find(x=>x.taskId===runId)
   return tk&&tk.finishedAt>0?tk:null
  },2500)
  assert.equal(finalTask.status,'verify','bounded wait timeout MUST end as verify, NEVER succeeded or hang')
  pi.releaseResponses()
  await pendingResolve
 }

 // (e) Abort during wedged in-flight delivery breaks out promptly without hanging or marking succeeded!
 {
  const dir=makeBaseDir('test-spec1-abort-')
  const pi=await createMockPiServer({responseMode:'ok',holdResponse:true,finishOnUiResponse:true,emitDuplicate:false})
  const row={id:'pi-s1-ab',key:'pi-s1',kind:'Pi',title:'在途回写中止',time:Date.now(),direct:true,workspace:'ws'}
  const hub=await startTunnelHub(dir,{
   index:async()=>({fail:[],capabilities:['Pi'],rows:[row]}),
   history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}),
   runTurn:async({onInteraction,allowApprove,signal},emit,onBound)=>{
    onBound(row)
    return piTurn({cfg:{url:pi.url,headers:{Authorization:'Basic dTpw'}},cwd:dir,key:'pi-s1',model:'',effort:'',text:'hi',allowApprove,onInteraction,signal},emit,()=>{})
   }
  },{deliverySettleMs:10000})
  t.after(async()=>{await hub.close();await pi.close();fs.rmSync(dir,{recursive:true,force:true})})

  const {access}=await pairClient(hub.base,dir,{control:true,approve:true})
  const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
  const {runId}=await (await fetch(hub.base+'/send',{method:'POST',headers:hdr,body:JSON.stringify({id:'pi-s1-ab',revision:'v1',text:'go',clientRequestId:randomUUID()})})).json()
  const snap=await waitFor(async()=>{
   const s=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
   return s.interactions.length===1?s:null
  })
  const pendingResolve=fetch(hub.base+'/interactions/resolve',{
   method:'POST',headers:hdr,
   body:JSON.stringify({interactionId:snap.interactions[0].interactionId,taskId:runId,expectedVersion:1,action:'answer',answers:{pi_ui:['Markdown']},clientActionId:'ab-1'})
  })
  await new Promise(r=>setTimeout(r,80))
  const abRes=await fetch(hub.base+'/abort',{method:'POST',headers:hdr,body:JSON.stringify({id:'pi-s1-ab',runId})})
  assert.equal(abRes.status,200)
  const finalTask=await waitFor(async()=>{
   const s=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
   const tk=s.tasks.find(x=>x.taskId===runId)
   return tk&&tk.finishedAt>0?tk:null
  },1500)
  assert.notEqual(finalTask.status,'succeeded','abort during unsettled delivery MUST NOT mark succeeded')
  pi.releaseResponses()
  await pendingResolve
 }
})

test('Spec 2: Replaying same clientActionId while resolving returns non-200 in_progress, after ack preserves 502, approval never resends, and success remains idempotent',async t=>{
 // (a) 503 rejection: replay during 450ms wait -> 409 interactionResolving; after 503 -> 502; after ack -> still 502; Pi sees 1 request total!
 {
  const dir=makeBaseDir('test-spec2-503-')
  const pi=await createMockPiServer({responseMode:'503',responseDelayMs:450,emitDuplicate:false})
  const row={id:'pi-s2-1',key:'pi-s1',kind:'Pi',title:'重放503',time:Date.now(),direct:true,workspace:'ws'}
  const hub=await startTunnelHub(dir,{
   index:async()=>({fail:[],capabilities:['Pi'],rows:[row]}),
   history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}),
   runTurn:async({onInteraction,allowApprove,signal},emit,onBound)=>{
    onBound(row)
    return piTurn({cfg:{url:pi.url,headers:{Authorization:'Basic dTpw'}},cwd:dir,key:'pi-s1',model:'',effort:'',text:'hi',allowApprove,onInteraction,signal},emit,()=>{})
   }
  })
  t.after(async()=>{await hub.close();await pi.close();fs.rmSync(dir,{recursive:true,force:true})})

  const {access}=await pairClient(hub.base,dir,{control:true,approve:true})
  const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
  const {runId}=await (await fetch(hub.base+'/send',{method:'POST',headers:hdr,body:JSON.stringify({id:'pi-s2-1',revision:'v1',text:'go',clientRequestId:randomUUID()})})).json()
  const snap=await waitFor(async()=>{
   const s=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
   return s.interactions.length===1?s:null
  })
  const inter=snap.interactions[0]
  const payload=JSON.stringify({interactionId:inter.interactionId,taskId:runId,expectedVersion:1,action:'answer',answers:{pi_ui:['Markdown']},clientActionId:'act-s2-503'})

  const p1=fetch(hub.base+'/interactions/resolve',{method:'POST',headers:hdr,body:payload})
  await new Promise(r=>setTimeout(r,80))
  const rMid=await fetch(hub.base+'/interactions/resolve',{method:'POST',headers:hdr,body:payload})
  assert.equal(rMid.status,409,'replay while resolving MUST NOT return HTTP 200')
  const bMid=await rMid.json()
  assert.equal(bMid.error,'interactionResolving')
  assert.equal(bMid.outcome,'in_progress')
  assert.equal(bMid.delivery,'pending')

  const r1=await p1
  assert.equal(r1.status,502)
  assert.equal(pi.uiResponses.length,1,'Pi must receive only 1 request')

  const snapVerify=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
  const ackRes=await fetch(hub.base+'/interactions/resolve',{
   method:'POST',headers:hdr,
   body:JSON.stringify({interactionId:inter.interactionId,taskId:runId,expectedVersion:snapVerify.interactions[0].version,action:'ack'})
  })
  assert.equal(ackRes.status,200)

  // Replay original failed clientActionId AFTER ack -> MUST still return 502 (NEVER 200!)
  const rAfterAck=await fetch(hub.base+'/interactions/resolve',{method:'POST',headers:hdr,body:payload})
  assert.equal(rAfterAck.status,502,'replay after ack MUST preserve original 502 failure, NEVER 200')
  const bAfterAck=await rAfterAck.json()
  assert.equal(bAfterAck.error,'interactionDeliveryFailed')
  assert.equal(bAfterAck.delivery,'failed')
  assert.equal(pi.uiResponses.length,1,'replay after ack MUST NOT resend to Pi')
  pi.finish()
 }

 // (b) Dropped approval (uncertain): replay during wait -> 409, after ack -> 502 uncertain, approval sent ONLY once;
 //     plus confirmed success replay -> idempotent 200
 {
  const dir=makeBaseDir('test-spec2-drop-')
  const pi=await createMockPiServer({responseMode:'drop',responseDelayMs:300,uiMethod:'confirm',emitDuplicate:false})
  const row={id:'pi-s2-drop',key:'pi-s1',kind:'Pi',title:'审批重放',time:Date.now(),direct:true,workspace:'ws'}
  const hub=await startTunnelHub(dir,{
   index:async()=>({fail:[],capabilities:['Pi'],rows:[row]}),
   history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}),
   runTurn:async({onInteraction,allowApprove,signal},emit,onBound)=>{
    onBound(row)
    return piTurn({cfg:{url:pi.url,headers:{Authorization:'Basic dTpw'}},cwd:dir,key:'pi-s1',model:'',effort:'',text:'hi',allowApprove,onInteraction,signal},emit,()=>{})
   }
  })
  t.after(async()=>{await hub.close();await pi.close();fs.rmSync(dir,{recursive:true,force:true})})

  const {access}=await pairClient(hub.base,dir,{control:true,approve:true})
  const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
  const {runId}=await (await fetch(hub.base+'/send',{method:'POST',headers:hdr,body:JSON.stringify({id:'pi-s2-drop',revision:'v1',text:'go',clientRequestId:randomUUID()})})).json()
  const snap=await waitFor(async()=>{
   const s=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
   return s.interactions.length===1?s:null
  })
  const inter=snap.interactions[0]
  const payload=JSON.stringify({interactionId:inter.interactionId,taskId:runId,expectedVersion:1,action:'approve',clientActionId:'act-s2-drop'})

  const p1=fetch(hub.base+'/interactions/resolve',{method:'POST',headers:hdr,body:payload})
  await new Promise(r=>setTimeout(r,60))
  const rMid=await fetch(hub.base+'/interactions/resolve',{method:'POST',headers:hdr,body:payload})
  assert.equal(rMid.status,409)
  assert.equal((await rMid.json()).error,'interactionResolving')

  const r1=await p1
  assert.equal(r1.status,502)
  assert.equal((await r1.json()).error,'interactionDeliveryUncertain')
  assert.equal(pi.uiResponses.length,1,'approval MUST NOT auto-resend')

  const snapVerify=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
  await fetch(hub.base+'/interactions/resolve',{method:'POST',headers:hdr,body:JSON.stringify({interactionId:inter.interactionId,taskId:runId,expectedVersion:snapVerify.interactions[0].version,action:'ack'})})
  const rAfterAck=await fetch(hub.base+'/interactions/resolve',{method:'POST',headers:hdr,body:payload})
  assert.equal(rAfterAck.status,502)
  const bAfterAck=await rAfterAck.json()
  assert.equal(bAfterAck.error,'interactionDeliveryUncertain')
  assert.equal(bAfterAck.delivery,'uncertain')
  assert.equal(pi.uiResponses.length,1)
  pi.finish()
 }

 {
  const dir=makeBaseDir('test-spec2-ok-')
  const pi=await createMockPiServer({responseMode:'ok',responseDelayMs:120,emitDuplicate:false})
  const row={id:'pi-s2-ok',key:'pi-s1',kind:'Pi',title:'成功重放',time:Date.now(),direct:true,workspace:'ws'}
  const hub=await startTunnelHub(dir,{
   index:async()=>({fail:[],capabilities:['Pi'],rows:[row]}),
   history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}),
   runTurn:async({onInteraction,allowApprove,signal},emit,onBound)=>{
    onBound(row)
    return piTurn({cfg:{url:pi.url,headers:{Authorization:'Basic dTpw'}},cwd:dir,key:'pi-s1',model:'',effort:'',text:'hi',allowApprove,onInteraction,signal},emit,()=>{})
   }
  })
  t.after(async()=>{await hub.close();await pi.close();fs.rmSync(dir,{recursive:true,force:true})})

  const {access}=await pairClient(hub.base,dir,{control:true,approve:true})
  const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
  const {runId}=await (await fetch(hub.base+'/send',{method:'POST',headers:hdr,body:JSON.stringify({id:'pi-s2-ok',revision:'v1',text:'go',clientRequestId:randomUUID()})})).json()
  const snap=await waitFor(async()=>{
   const s=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
   return s.interactions.length===1?s:null
  })
  const payload=JSON.stringify({interactionId:snap.interactions[0].interactionId,taskId:runId,expectedVersion:1,action:'answer',answers:{pi_ui:['HTML']},clientActionId:'act-s2-ok'})
  const r1=await fetch(hub.base+'/interactions/resolve',{method:'POST',headers:hdr,body:payload})
  assert.equal(r1.status,200)
  const r2=await fetch(hub.base+'/interactions/resolve',{method:'POST',headers:hdr,body:payload})
  assert.equal(r2.status,200)
  const b2=await r2.json()
  assert.equal(b2.outcome,'idempotent')
  assert.equal(b2.delivery,'confirmed')
  assert.equal(pi.uiResponses.length,1)
  pi.finish()
 }
})

test('Spec 3: Task exits verify after last interaction ack (never succeeded), supports pre-end ack, multi-interaction, restart & preserves other verify sources',async t=>{
 // (a) Ack BEFORE run finishes ("先核对再结束") -> finishes as acknowledged (never verify or succeeded)
 {
  const dir=makeBaseDir('test-spec3-preack-')
  const pi=await createMockPiServer({responseMode:'503',emitDuplicate:false})
  const row={id:'pi-s3-pre',key:'pi-s1',kind:'Pi',title:'先核对再结束',time:Date.now(),direct:true,workspace:'ws'}
  const hub=await startTunnelHub(dir,{
   index:async()=>({fail:[],capabilities:['Pi'],rows:[row]}),
   history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}),
   runTurn:async({onInteraction,allowApprove,signal},emit,onBound)=>{
    onBound(row)
    return piTurn({cfg:{url:pi.url,headers:{Authorization:'Basic dTpw'}},cwd:dir,key:'pi-s1',model:'',effort:'',text:'hi',allowApprove,onInteraction,signal},emit,()=>{})
   }
  })
  t.after(async()=>{await hub.close();await pi.close();fs.rmSync(dir,{recursive:true,force:true})})

  const {access}=await pairClient(hub.base,dir,{control:true,approve:true})
  const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
  const {runId}=await (await fetch(hub.base+'/send',{method:'POST',headers:hdr,body:JSON.stringify({id:'pi-s3-pre',revision:'v1',text:'go',clientRequestId:randomUUID()})})).json()
  const snap=await waitFor(async()=>{
   const s=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
   return s.interactions.length===1?s:null
  })
  const inter=snap.interactions[0]
  assert.equal((await fetch(hub.base+'/interactions/resolve',{method:'POST',headers:hdr,body:JSON.stringify({interactionId:inter.interactionId,taskId:runId,expectedVersion:1,action:'answer',answers:{pi_ui:['Markdown']},clientActionId:'s3-pre'})})).status,502)
  const snapV=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
  // Ack BEFORE pi.finish()
  assert.equal((await fetch(hub.base+'/interactions/resolve',{method:'POST',headers:hdr,body:JSON.stringify({interactionId:inter.interactionId,taskId:runId,expectedVersion:snapV.interactions[0].version,action:'ack'})})).status,200)
  pi.finish()
  const finalSnap=await waitFor(async()=>{
   const s=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
   const tk=s.tasks.find(x=>x.taskId===runId)
   return tk&&tk.finishedAt>0?s:null
  })
  const tk=finalSnap.tasks.find(x=>x.taskId===runId)
  assert.equal(tk.status,'acknowledged','pre-acked uncertain task must exit verify as acknowledged, NEVER succeeded or stuck verify')
  assert.equal(tk.errorCode,'interaction_delivery_uncertain')
 }

 // (b) Multiple verify interactions + restart preservation + non-interaction verify sources (restarted / uncertain) stay verify!
 {
  const dir=makeBaseDir('test-spec3-ledger-')
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  let ledger=createLedger(dir)
  // Task 1: two failed interactions, finished as verify (interaction_delivery_uncertain), then restarted before ack
  const t1=ledger.registerRequest({taskId:'tk-multi',pairId:'p1',kind:'Pi',title:'多项核对'}).task
  const i1=ledger.createInteraction({pairId:'p1',taskId:t1.taskId,kind:'Pi',type:'user_input',title:'Q1',summary:{},ttlMs:30000})
  const i2=ledger.createInteraction({pairId:'p1',taskId:t1.taskId,kind:'Pi',type:'user_input',title:'Q2',summary:{},ttlMs:30000})
  ledger.claimInteraction({interactionId:i1.interactionId,pairId:'p1',clientActionId:'c1'})
  ledger.finalizeInteraction({interactionId:i1.interactionId,pairId:'p1',nextStatus:'verify',resolution:{action:'answer',delivery:'failed'}})
  ledger.claimInteraction({interactionId:i2.interactionId,pairId:'p1',clientActionId:'c2'})
  ledger.finalizeInteraction({interactionId:i2.interactionId,pairId:'p1',nextStatus:'verify',resolution:{action:'answer',delivery:'failed'}})
  ledger.finishUncertainInteractionTask(t1.taskId,{finishedAt:Date.now()})

  // Task 2: still running with resolving interaction -> restart turns task into verify (restarted)!
  const t2=ledger.registerRequest({taskId:'tk-restarted',pairId:'p1',kind:'Pi',title:'重启待核实'}).task
  ledger.updateTask(t2.taskId,{status:'running'})
  const i3=ledger.createInteraction({pairId:'p1',taskId:t2.taskId,kind:'Pi',type:'user_input',title:'Q3',summary:{},ttlMs:30000})
  ledger.claimInteraction({interactionId:i3.interactionId,pairId:'p1',clientActionId:'c3'})

  // Task 3: verify from stream uncertain error (NOT interaction_delivery_uncertain)
  const t3=ledger.registerRequest({taskId:'tk-uncertain',pairId:'p1',kind:'Pi',title:'流中断待核实'}).task
  const i4=ledger.createInteraction({pairId:'p1',taskId:t3.taskId,kind:'Pi',type:'user_input',title:'Q4',summary:{},ttlMs:30000})
  ledger.claimInteraction({interactionId:i4.interactionId,pairId:'p1',clientActionId:'c4'})
  ledger.finalizeInteraction({interactionId:i4.interactionId,pairId:'p1',nextStatus:'verify',resolution:{action:'answer',delivery:'failed'}})
  ledger.updateTask(t3.taskId,{status:'verify',errorCode:'uncertain',latestAction:'流中断'},'task_verify')

  // Simulate restart
  ledger.close()
  ledger=createLedger(dir)

  // Ack first of two interactions on t1 -> t1 MUST stay verify!
  const a1=ledger.ackInteraction({interactionId:i1.interactionId,pairId:'p1'})
  assert.equal(a1.outcome,'ok')
  assert.equal(ledger.getTask(t1.taskId).status,'verify')

  // Ack second (last) interaction on t1 -> t1 exits verify to acknowledged (NOT succeeded!), history retained!
  const a2=ledger.ackInteraction({interactionId:i2.interactionId,pairId:'p1'})
  assert.equal(a2.outcome,'ok')
  assert.equal(a2.task.status,'acknowledged')
  assert.equal(a2.task.errorCode,'interaction_delivery_uncertain')
  const snap=ledger.snapshot('p1')
  assert.equal(snap.tasks.find(x=>x.taskId===t1.taskId).status,'acknowledged')

  // Ack interaction on t2 (restarted) -> t2 MUST STAY verify!
  const a3=ledger.ackInteraction({interactionId:i3.interactionId,pairId:'p1'})
  assert.equal(a3.outcome,'ok')
  assert.equal(ledger.getTask(t2.taskId).status,'verify')
  assert.equal(ledger.getTask(t2.taskId).errorCode,'restarted')

  // Ack interaction on t3 (uncertain) -> t3 MUST STAY verify!
  const a4=ledger.ackInteraction({interactionId:i4.interactionId,pairId:'p1'})
  assert.equal(a4.outcome,'ok')
  assert.equal(ledger.getTask(t3.taskId).status,'verify')
  assert.equal(ledger.getTask(t3.taskId).errorCode,'uncertain')
  ledger.close()
 }
})

test('Spec 4 + Standards 1: Explicit past expiresAt is never extended in helper, ledger, or hub onInteraction',async t=>{
 const now=Date.now()
 assert.equal(computeInteractionDeadline({ttlMs:3000,expiresAt:now-1,now}),now-1)
 assert.equal(computeInteractionDeadline({ttlMs:3000,expiresAt:now,now}),now)
 assert.equal(computeInteractionDeadline({ttlMs:3000,expiresAt:null,now}),now+3000)
 assert.equal(computeInteractionDeadline({ttlMs:3000,expiresAt:undefined,now}),now+3000)
 assert.equal(computeInteractionDeadline({ttlMs:120000,expiresAt:now+900,now}),now+900)
 assert.equal(computeInteractionDeadline({ttlMs:120000,expiresAt:now+9999999,now}),now+600000)

 // Direct ledger test: past by 1ms + 3000ms TTL MUST NOT extend by 3001ms and MUST NOT be claimable!
 const dir=makeBaseDir('test-spec4-exp-')
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const ledger=createLedger(dir)
 const tk=ledger.registerRequest({taskId:'tk-exp',pairId:'p1',kind:'Pi',title:'已过期测试'}).task
 const pastExp=Date.now()-1
 const inter=ledger.createInteraction({pairId:'p1',taskId:tk.taskId,kind:'Pi',type:'user_input',title:'过期提问',summary:{},ttlMs:3000,expiresAt:pastExp})
 assert.equal(inter.expiresAt,pastExp,'explicit past expiresAt must never be extended')
 assert.equal(inter.status,'expired')
 const claim=ledger.claimInteraction({interactionId:inter.interactionId,pairId:'p1',clientActionId:'late-claim'})
 assert.equal(claim.outcome,'expired','already-expired interaction must not be claimable')
 assert.equal(ledger.snapshot('p1').interactions.length,0)
 ledger.close()

 // Hub onInteraction with explicit past expiresAt returns timeout immediately without creating pending card
 const dir2=makeBaseDir('test-spec4-hub-')
 let interOutcome=null
 const row={id:'r-exp',key:'k1',kind:'Pi',title:'hub过期',time:Date.now(),direct:true,workspace:'ws'}
 const hub=await startTunnelHub(dir2,{
  index:async()=>({fail:[],capabilities:['Pi'],rows:[row]}),
  history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}),
  runTurn:async({onInteraction},emit,onBound)=>{
   onBound(row)
   interOutcome=await onInteraction({type:'user_input',title:'已过期限',summary:{},ttlMs:3000,expiresAt:Date.now()-1})
  }
 })
 t.after(async()=>{await hub.close();fs.rmSync(dir2,{recursive:true,force:true})})
 const {access}=await pairClient(hub.base,dir2,{control:true,approve:true})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
 await fetch(hub.base+'/send',{method:'POST',headers:hdr,body:JSON.stringify({id:'r-exp',revision:'v1',text:'go',clientRequestId:randomUUID()})})
 await waitFor(()=>interOutcome!==null)
 assert.equal(interOutcome.action,'timeout')
 const snap=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
 assert.equal(snap.interactions.length,0)
})

test('Spec 5 + Standards 2: Backend & frontend attachment model eligibility stay identical on bidirectional mixed records, empty vs missing & legacy flat records',t=>{
 const prevHome=process.env.AGENTHUB_HOME
 const tmp=mkdtempSync(path.join(prevHome,'test-spec5-'))
 t.after(()=>{process.env.AGENTHUB_HOME=prevHome;fs.rmSync(tmp,{recursive:true,force:true})})
 process.env.AGENTHUB_HOME=tmp
 const frontendEval=loadFrontendAttachmentEvaluator()
 const h={id:'Codex',protocol:'codex'}
 const ver='codex-cli 0.172.0'

 const checkParity=(capDoc,model,expectImgOk,expectImgReason,expectFileOk,expectFileReason,label)=>{
  const caseDir=mkdtempSync(path.join(tmp,'case-'))
  process.env.AGENTHUB_HOME=caseDir
  fs.writeFileSync(path.join(caseDir,'capabilities.json'),JSON.stringify(capDoc),'utf8')
  const listFeat=harnessFeatures(h,{currentToolVersion:ver})
  const serverDirect=harnessFeatures(h,{currentToolVersion:ver,model})
  const uiEval=frontendEval(listFeat,model)

  assert.equal(serverDirect.images==='verified',expectImgOk,`${label}: serverDirect.images`)
  assert.equal(serverDirect.files==='verified',expectFileOk,`${label}: serverDirect.files`)
  // Compare the UI to the actual service decision, including per-capability reasons.
  for(const [key,reason] of [['images','imageReason'],['files','fileReason']]){
   assert.equal(uiEval[key],serverDirect[key]==='verified',label+' '+key)
   assert.equal(uiEval[reason],serverDirect.staleByCapability?.[key]||'',label+' '+reason)
  }
  assert.equal(uiEval.images,expectImgOk,`${label}: uiEval.images`)
  assert.equal(uiEval.files,expectFileOk,`${label}: uiEval.files`)
  if(!expectImgOk)assert.equal(uiEval.imageReason,expectImgReason,`${label}: imageReason`)
  if(!expectFileOk)assert.equal(uiEval.fileReason,expectFileReason,`${label}: fileReason`)
 }

 // 1. Mixed direction A: images actualModel='' (T1), files actualModel='model-B' (T2) -> selecting model-B MUST reject images as model_unverified!
 const dirA=mergeCapabilityProbeRecord(
  mergeCapabilityProbeRecord({},'Codex',{tool:'Codex',toolVersion:ver,probedAt:'2026-12-24T01:00:00Z',results:{images:{passed:true,requestedModel:'',actualModel:''}}}),
  'Codex',{tool:'Codex',toolVersion:ver,probedAt:'2026-12-24T01:01:00Z',results:{files:{passed:true,requestedModel:'',actualModel:'model-B'}}}
 )
 checkParity(dirA,'model-B',false,'model_unverified',true,'','mixed A (images empty, files B) select B')
 checkParity(dirA,'',true,'',true,'','mixed A default model')

 // 2. Mixed direction B (reverse): files actualModel='' (T1), images actualModel='model-B' (T2) -> selecting model-B MUST reject files as model_unverified!
 const dirB=mergeCapabilityProbeRecord(
  mergeCapabilityProbeRecord({},'Codex',{tool:'Codex',toolVersion:ver,probedAt:'2026-12-24T01:00:00Z',results:{files:{passed:true,requestedModel:'',actualModel:''}}}),
  'Codex',{tool:'Codex',toolVersion:ver,probedAt:'2026-12-24T01:01:00Z',results:{images:{passed:true,requestedModel:'',actualModel:'model-B'}}}
 )
 checkParity(dirB,'model-B',true,'',false,'model_unverified','mixed B (files empty, images B) select B')

 // 3. Explicit empty actualModel with non-empty legacy model field MUST NOT treat requested/legacy model as verified
 checkParity({
  Codex:{
   abort:'verified',
   items:{
    images:{status:'verified',toolVersion:ver,probedAt:'2026-12-24T01:00:00Z',requestedModel:'model-B',actualModel:'',model:'model-B'},
    files:{status:'verified',toolVersion:ver,probedAt:'2026-12-24T01:01:00Z',requestedModel:'',actualModel:'model-B',model:'model-B'}
   }
  }
 },'model-B',false,'model_unverified',true,'','explicit empty actualModel overrides legacy model field')

 // 4. Missing actualModel (undefined) falls back to per-item model (legacy item compatibility)
 checkParity({
  Codex:{
   abort:'verified',
   items:{
    images:{status:'verified',toolVersion:ver,probedAt:'2026-12-24T01:00:00Z',model:'model-B'},
    files:{status:'verified',toolVersion:ver,probedAt:'2026-12-24T01:01:00Z',model:'model-A'}
   }
  }
 },'model-B',true,'',false,'model_mismatch','missing actualModel uses per-item model')

 // 5. Legacy flat capabilities.json (no items) preserves full backward compatibility
 checkParity({
  Codex:{images:'verified',files:'verified',toolVersion:ver,model:'model-B',probedAt:'2026-12-24T01:00:00Z'}
 },'model-B',true,'',true,'','legacy flat record select B')
 checkParity({
  Codex:{images:'verified',files:'verified',toolVersion:ver,model:'model-B',probedAt:'2026-12-24T01:00:00Z'}
 },'model-C',false,'model_mismatch',false,'model_mismatch','legacy flat record select C')

 // 6. Direct frontend check: pure legacy flat /list payload (no details) vs partial details (missing images detail must NOT borrow top-level feat.model!)
 const legacyUiOk=frontendEval({images:'verified',files:'verified',model:'model-B'},'model-B')
 assert.equal(legacyUiOk.images,true)
 assert.equal(legacyUiOk.files,true)

 const partialDet={images:'verified',files:'verified',model:'model-B',details:{files:{status:'verified',actualModel:'model-B',model:'model-B'}}}
 const partialUi=frontendEval(partialDet,'model-B')
 assert.equal(partialUi.images,false,'missing images detail must NOT borrow top-level feat.model when details exists')
 assert.equal(partialUi.imageReason,'model_unverified')
 assert.equal(partialUi.files,true)
})

test('Spec 6: Empty Pi answer returns 400 emptyAnswer before claim, keeps pending & sends nothing to Pi; explicit cancel, valid answer & Codex questions stay intact',async t=>{
 // Part 1: Pi select -> empty answers rejected with 400, pending preserved, Pi gets 0 calls; valid answer succeeds afterwards
 const dir=makeBaseDir('test-spec6-pi-')
 const pi=await createMockPiServer({responseMode:'ok',emitDuplicate:false})
 const row={id:'pi-s6-1',key:'pi-s1',kind:'Pi',title:'空回答校验',time:Date.now(),direct:true,workspace:'ws'}
 const hub=await startTunnelHub(dir,{
  index:async()=>({fail:[],capabilities:['Pi'],rows:[row]}),
  history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}),
  runTurn:async({onInteraction,allowApprove,signal},emit,onBound)=>{
   onBound(row)
   return piTurn({cfg:{url:pi.url,headers:{Authorization:'Basic dTpw'}},cwd:dir,key:'pi-s1',model:'',effort:'',text:'hi',allowApprove,onInteraction,signal},emit,()=>{})
  }
 })
 t.after(async()=>{await hub.close();await pi.close();fs.rmSync(dir,{recursive:true,force:true})})

 const {access}=await pairClient(hub.base,dir,{control:true,approve:true})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
 const {runId}=await (await fetch(hub.base+'/send',{method:'POST',headers:hdr,body:JSON.stringify({id:'pi-s6-1',revision:'v1',text:'go',clientRequestId:randomUUID()})})).json()
 const snap=await waitFor(async()=>{
  const s=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
  return s.interactions.length===1?s:null
 })
 const inter=snap.interactions[0]

 for(const badAnswers of [undefined,{},{pi_ui:[]},{pi_ui:['']},{pi_ui:['   ']},{pi_ui:''},{other:['x']}]){
  const badRes=await fetch(hub.base+'/interactions/resolve',{
   method:'POST',headers:hdr,
   body:JSON.stringify({interactionId:inter.interactionId,taskId:runId,expectedVersion:1,action:'answer',...(badAnswers!==undefined?{answers:badAnswers}:{}),clientActionId:'empty-'+randomUUID().slice(0,6)})
  })
  assert.equal(badRes.status,400,`empty Pi answer MUST return 400: ${JSON.stringify(badAnswers)}`)
  assert.equal((await badRes.json()).error,'emptyAnswer')
 }
 assert.equal(pi.uiResponses.length,0,'empty answers MUST NOT send anything to Pi')
 const stillPending=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
 assert.equal(stillPending.interactions.length,1)
 assert.equal(stillPending.interactions[0].status,'pending')
 assert.equal(stillPending.interactions[0].version,1)

 // Valid answer still succeeds right after
 const okRes=await fetch(hub.base+'/interactions/resolve',{
  method:'POST',headers:hdr,
  body:JSON.stringify({interactionId:inter.interactionId,taskId:runId,expectedVersion:1,action:'answer',answers:{pi_ui:['Markdown']},clientActionId:'valid-s6'})
 })
 assert.equal(okRes.status,200)
 assert.deepEqual(pi.uiResponses,[{type:'extension_ui_response',id:'ui-req-1',value:'Markdown'}])
 pi.finish()

 // Part 2: Explicit cancel still sends cancelled:true to Pi
 const dir2=makeBaseDir('test-spec6-cancel-')
 const pi2=await createMockPiServer({responseMode:'ok',emitDuplicate:false})
 const row2={id:'pi-s6-2',key:'pi-s1',kind:'Pi',title:'显式取消',time:Date.now(),direct:true,workspace:'ws'}
 const hub2=await startTunnelHub(dir2,{
  index:async()=>({fail:[],capabilities:['Pi'],rows:[row2]}),
  history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}),
  runTurn:async({onInteraction,allowApprove,signal},emit,onBound)=>{
   onBound(row2)
   return piTurn({cfg:{url:pi2.url,headers:{Authorization:'Basic dTpw'}},cwd:dir2,key:'pi-s1',model:'',effort:'',text:'hi',allowApprove,onInteraction,signal},emit,()=>{})
  }
 })
 t.after(async()=>{await hub2.close();await pi2.close();fs.rmSync(dir2,{recursive:true,force:true})})
 const p2=await pairClient(hub2.base,dir2,{control:true,approve:true})
 const h2={'Content-Type':'application/json',Authorization:'Bearer '+p2.access}
 const {runId:r2}=await (await fetch(hub2.base+'/send',{method:'POST',headers:h2,body:JSON.stringify({id:'pi-s6-2',revision:'v1',text:'go',clientRequestId:randomUUID()})})).json()
 const s2=await waitFor(async()=>{
  const s=await (await fetch(hub2.base+'/tasks/snapshot',{method:'POST',headers:h2,body:'{}'})).json()
  return s.interactions.length===1?s:null
 })
 const cancelRes=await fetch(hub2.base+'/interactions/resolve',{
  method:'POST',headers:h2,
  body:JSON.stringify({interactionId:s2.interactions[0].interactionId,taskId:r2,expectedVersion:1,action:'cancel',clientActionId:'cancel-s6'})
 })
 assert.equal(cancelRes.status,200)
 assert.deepEqual(pi2.uiResponses,[{type:'extension_ui_response',id:'ui-req-1',cancelled:true}])
 pi2.finish()

 // Part 3: Codex user_input format stays intact (custom question IDs, not pi_ui)
 const dir3=makeBaseDir('test-spec6-codex-')
 let codexResult=null
 const row3={id:'cx-s6',key:'cx-1',kind:'Codex',title:'Codex提问',time:Date.now(),direct:true,workspace:'ws'}
 const hub3=await startTunnelHub(dir3,{
  index:async()=>({fail:[],capabilities:['Codex'],rows:[row3]}),
  history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}),
  runTurn:async({onInteraction,allowApprove},emit,onBound)=>{
   onBound(row3)
   const handler=buildCodexServerRequestHandler({allowApprove,onInteraction,emit,cwd:dir3})
   codexResult=await handler('item/tool/requestUserInput',{questions:[{id:'q_lang',header:'语言',question:'选语言',options:[{label:'TS'}]}]})
  }
 })
 t.after(async()=>{await hub3.close();fs.rmSync(dir3,{recursive:true,force:true})})
 const p3=await pairClient(hub3.base,dir3,{control:true,approve:true})
 const h3={'Content-Type':'application/json',Authorization:'Bearer '+p3.access}
 const {runId:r3}=await (await fetch(hub3.base+'/send',{method:'POST',headers:h3,body:JSON.stringify({id:'cx-s6',revision:'v1',text:'go',clientRequestId:randomUUID()})})).json()
 const s3=await waitFor(async()=>{
  const s=await (await fetch(hub3.base+'/tasks/snapshot',{method:'POST',headers:h3,body:'{}'})).json()
  return s.interactions.length===1?s:null
 })
 const cxAns=await fetch(hub3.base+'/interactions/resolve',{
  method:'POST',headers:h3,
  body:JSON.stringify({interactionId:s3.interactions[0].interactionId,taskId:r3,expectedVersion:1,action:'answer',answers:{q_lang:['TS']},clientActionId:'cx-ans-1'})
 })
 assert.equal(cxAns.status,200)
 await waitFor(()=>codexResult!==null)
 assert.deepEqual(codexResult,{result:{answers:{q_lang:{answers:['TS']}}}})
})
