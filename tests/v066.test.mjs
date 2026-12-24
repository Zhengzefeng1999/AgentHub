import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import {mkdtempSync} from 'node:fs'
import {createHash,randomUUID} from 'node:crypto'
import {makeCore,save,token} from '../desktop/hub.mjs'
import {piTurn} from '../desktop/direct.mjs'
import {digest,stageWorkspaceFiles,cleanupWorkspaceCopies,cleanupOrphanedWorkspaceCopies} from '../desktop/history.mjs'
import {harnessFeatures} from '../desktop/harnesses.mjs'
import {createProbeEventCollector,mergeCapabilityProbeRecord} from '../desktop/probe-capabilities.mjs'

function makeBaseDir(prefix){
 return mkdtempSync(path.join(process.env.AGENTHUB_HOME,prefix))
}

async function startTunnelHub(dir,adapter){
 const core=makeCore({dir,adapter})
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

async function createMockPiServer({responseMode='ok',uiMethod='select',uiTimeout=30000,emitDuplicate=true}){
 const uiResponses=[]
 let sseSend=null
 let finishSse=null
 const srv=http.createServer((req,res)=>{
  if(req.method==='POST'&&req.url==='/api/agent/pi-s1'){
   let body=''
   req.on('data',c=>body+=c)
   req.on('end',()=>{
    const msg=JSON.parse(body||'{}')
    if(msg.type==='prompt'){
     res.writeHead(200,{'Content-Type':'application/json'})
     res.end(JSON.stringify({ok:true}))
     return
    }
    if(msg.type==='extension_ui_response'){
     uiResponses.push(msg)
     if(responseMode==='503'){
      res.writeHead(503,{'Content-Type':'application/json'})
      res.end(JSON.stringify({error:'busy'}))
      return
     }
     if(responseMode==='drop'){
      // Simulate connection reset / unknown delivery outcome
      req.socket.destroy()
      return
     }
     res.writeHead(200,{'Content-Type':'application/json'})
     res.end(JSON.stringify({ok:true}))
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
     sseSend({type:'message_start',message:{role:'assistant'}})
     sseSend({type:'message_update',assistantMessageEvent:{type:'text_delta',delta:'finished'}})
     sseSend({type:'agent_end'})
     res.end()
    }
   }
   setTimeout(()=>{
    sseSend({type:'agent_start'})
    const reqEv=uiMethod==='confirm'
     ?{type:'extension_ui_request',id:'ui-req-1',method:'confirm',title:'确认执行',message:'允许运行检查命令吗？',timeout:uiTimeout}
     :{type:'extension_ui_request',id:'ui-req-1',method:'select',title:'请选择格式',message:'输出哪种格式？',options:['Markdown','HTML'],timeout:uiTimeout}
    sseSend(reqEv)
    if(emitDuplicate)sseSend({...reqEv,title:'重复广播'})
   },30)
   return
  }
  res.writeHead(404);res.end()
 })
 await new Promise(ok=>srv.listen(0,'127.0.0.1',ok))
 return {
  url:`http://127.0.0.1:${srv.address().port}`,
  uiResponses,
  sendDup:()=>{
   if(sseSend)sseSend({type:'extension_ui_request',id:'ui-req-1',method:uiMethod,title:'再次广播',message:'重复事件',options:['Markdown'],timeout:uiTimeout})
  },
  finish:()=>finishSse&&finishSse(),
  close:()=>new Promise(ok=>{srv.close(ok);srv.closeAllConnections()})
 }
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
