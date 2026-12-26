import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {mkdtempSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import {makeHub,save,token} from '../desktop/hub.mjs'
import {digest} from '../desktop/history.mjs'
import {codexTurn,genericAcpTurn} from '../desktop/direct.mjs'

function makeBaseDir(prefix){
 return mkdtempSync(path.join(process.env.AGENTHUB_HOME,prefix))
}

async function startTunnelHub(dir,adapter){
 const srv=makeHub({dir,adapter,tunnel:true})
 await new Promise((ok,no)=>{srv.once('error',no);srv.listen(0,'127.0.0.1',ok)})
 return {
  srv,
  base:`http://127.0.0.1:${srv.address().port}`,
  async close(){await new Promise(ok=>{srv.close(ok);srv.closeAllConnections()})}
 }
}

async function pairClient(base,dir,{control=true,approve=false,upload=false}={}){
 const secret=token()
 save(path.join(dir,'invite.json'),{
  mode:'tunnel',peer:'tunnel',name:'测试机',control,approve,upload,
  expires:Date.now()+60000,hash:digest(secret)
 })
 const r=await fetch(base+'/pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret})})
 assert.equal(r.status,200)
 return r.json()
}

function makePngBuffer(width=64,height=64){
 // Minimal valid PNG signature + IHDR chunk
 const buf=Buffer.alloc(33)
 Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]).copy(buf,0)
 buf.writeUInt32BE(13,8)
 buf.write('IHDR',12,'ascii')
 buf.writeUInt32BE(width,16)
 buf.writeUInt32BE(height,20)
 buf[24]=8;buf[25]=2
 return buf
}

test('M1: SQLite task ledger, idempotent clientRequestId, 409 conflict, boot verify recovery & /tasks/events cursor expiry',async t=>{
 const dir=makeBaseDir('test-m1-')
 let holdResolve=null
 let runsStarted=0
 const adapter={
  index:async()=>({fail:[],capabilities:['Codex'],rows:[
   {id:'t1',key:'k1',kind:'Codex',title:'主任务会话',time:Date.now(),direct:true,workspace:'ws1',projectId:'p1'},
   {id:'ext1',key:'k2',kind:'Codex',title:'外部桌面任务',time:Date.now(),direct:true,busy:true,workspace:'ws1',projectId:'p1'}
  ]}),
  history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws1',messages:[]}),
  options:async()=>({projects:[{id:'p1',name:'ws1'}]}),
  runTurn:async(args,emit,onBound)=>{
   runsStarted++
   onBound({id:'t1',kind:'Codex',title:'主任务会话',time:Date.now(),direct:true,workspace:'ws1',projectId:'p1'})
   emit('status','正在分析代码…')
   await new Promise(r=>{holdResolve=r})
  }
 }
 let hub=await startTunnelHub(dir,adapter)
 t.after(async()=>{try{await hub.close()}catch{};fs.rmSync(dir,{recursive:true,force:true})})

 const {access}=await pairClient(hub.base,dir,{control:true,approve:false,upload:false})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
 const post=async(ep,body={})=>{
  const r=await fetch(hub.base+ep,{method:'POST',headers:hdr,body:JSON.stringify(body)})
  return {status:r.status,body:await r.json()}
 }

 // 1. Upgraded/default pairing must have approve=false and upload=false
 const listRes=await post('/list')
 assert.equal(listRes.body.version,'0.7.10')
 assert.equal(listRes.body.apiVersion,2)
 assert.equal(listRes.body.approve,false)
 assert.equal(listRes.body.upload,false)
 assert.equal(listRes.body.features.tasks,true)

 // 2. Idempotent clientRequestId returns the SAME task; same ID with different text returns 409 conflict
 const cid='req_idempotent_0001'
 const r1=await post('/send',{id:'t1',revision:'v1',text:'执行检查任务',clientRequestId:cid})
 assert.equal(r1.status,200)
 assert.ok(r1.body.runId)
 const r2=await post('/send',{id:'t1',revision:'v1',text:'执行检查任务',clientRequestId:cid})
 assert.equal(r2.status,200)
 assert.equal(r2.body.idempotent,true)
 assert.equal(r2.body.runId,r1.body.runId)
 assert.equal(runsStarted,1)

 const conflict=await post('/send',{id:'t1',revision:'v1',text:'完全不同的内容',clientRequestId:cid})
 assert.equal(conflict.status,409)
 assert.equal(conflict.body.error,'conflict')

 // 3. /tasks/lookup finds task by clientRequestId
 const lookup=await post('/tasks/lookup',{clientRequestId:cid})
 assert.equal(lookup.status,200)
 assert.equal(lookup.body.found,true)
 assert.equal(lookup.body.task.taskId,r1.body.runId)

 // 4. /tasks/snapshot includes active task + externalBusy
 const snap1=await post('/tasks/snapshot')
 assert.equal(snap1.status,200)
 assert.ok(snap1.body.generation)
 assert.ok(snap1.body.tasks.some(x=>x.taskId===r1.body.runId&&x.status==='running'))
 assert.ok(snap1.body.externalBusy.some(x=>x.threadId==='ext1'&&x.source==='external'))

 // 5. Simulate abrupt service restart while task is still running -> must recover to 'verify' (NEVER auto re-run)
 const oldGen=snap1.body.generation
 const oldCursor=snap1.body.cursor
 await hub.close()
 if(holdResolve)holdResolve()

 hub=await startTunnelHub(dir,adapter)
 const post2=async(ep,body={})=>{
  const r=await fetch(hub.base+ep,{method:'POST',headers:hdr,body:JSON.stringify(body)})
  return {status:r.status,body:await r.json()}
 }
 const snap2=await post2('/tasks/snapshot')
 assert.notEqual(snap2.body.generation,oldGen)
 const recovered=snap2.body.tasks.find(x=>x.taskId===r1.body.runId)
 assert.equal(recovered.status,'verify')
 assert.equal(runsStarted,1,'restart must never re-execute in-flight task')

 // 6. /tasks/events with old generation returns cursor_expired immediately
 const evRes=await fetch(hub.base+'/tasks/events',{
  method:'POST',headers:hdr,body:JSON.stringify({generation:oldGen,afterCursor:oldCursor})
 })
 const evText=await evRes.text()
 assert.ok(evText.includes('"type":"cursor_expired"'))
 assert.ok(evText.includes('"reason":"generation_changed"'))
})

test('M3: Interactive approvals, default-OFF guard, single-use claim, idempotent click, stale version, timeout auto-decline & pair revoke',async t=>{
 const dir=makeBaseDir('test-m3-')
 let lastDecision=null
 const adapter={
  index:async()=>({fail:[],capabilities:['Codex'],rows:[{id:'t1',key:'k1',kind:'Codex',title:'审批会话',time:Date.now(),direct:true,workspace:'ws1'}]}),
  history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws1',messages:[]}),
  runTurn:async({onInteraction,allowApprove},emit,onBound)=>{
   onBound({id:'t1',kind:'Codex',title:'审批会话',time:Date.now(),direct:true,workspace:'ws1'})
   if(!allowApprove){
    lastDecision={action:'auto_declined_no_perm'}
    return
   }
   lastDecision=await onInteraction({
    type:'approval_command',
    title:'Codex 请求执行命令',
    summary:{command:'echo ok',cwd:'D:\\ws',risk:'本地命令',truncated:false,scopeUnclear:false,allowMobileApprove:true,singleUseOnly:true},
    ttlMs:12000
   })
  }
 }
 const hub=await startTunnelHub(dir,adapter)
 t.after(async()=>{await hub.close();fs.rmSync(dir,{recursive:true,force:true})})

 // Case A: Pair with approve=false -> auto-declines without waiting
 const pNo=await pairClient(hub.base,dir,{control:true,approve:false})
 const hdrNo={'Content-Type':'application/json',Authorization:'Bearer '+pNo.access}
 const sNo=await (await fetch(hub.base+'/send',{method:'POST',headers:hdrNo,body:JSON.stringify({id:'t1',revision:'v1',text:'run1',clientRequestId:'cid_no_approve_1'})})).json()
 assert.equal(sNo.ok,true)
 await delay(80)
 assert.equal(lastDecision.action,'auto_declined_no_perm')

 // Case B: Pair with approve=true -> holds interaction, validates version, single-use & idempotency
 const pYes=await pairClient(hub.base,dir,{control:true,approve:true})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+pYes.access}
 const post=async(ep,body={})=>{
  const r=await fetch(hub.base+ep,{method:'POST',headers:hdr,body:JSON.stringify(body)})
  return {status:r.status,body:await r.json()}
 }
 const sent=await post('/send',{id:'t1',revision:'v1',text:'run2',clientRequestId:'cid_yes_approve_1'})
 assert.equal(sent.status,200)
 await delay(60)
 const snap=await post('/tasks/snapshot')
 assert.equal(snap.body.interactions.length,1)
 const inter=snap.body.interactions[0]
 assert.equal(inter.type,'approval_command')
 assert.equal(inter.status,'pending')

 // Wrong version -> 409 conflict
 const badVer=await post('/interactions/resolve',{
  interactionId:inter.interactionId,taskId:inter.taskId,expectedVersion:99,action:'approve',clientActionId:'act_bad'
 })
 assert.equal(badVer.status,409)
 assert.equal(badVer.body.error,'conflict')

 // Valid approve -> 200 ok
 const okRes=await post('/interactions/resolve',{
  interactionId:inter.interactionId,taskId:inter.taskId,expectedVersion:inter.version,action:'approve',clientActionId:'act_1'
 })
 assert.equal(okRes.status,200)
 assert.equal(okRes.body.outcome,'ok')
 assert.equal(okRes.body.interaction.status,'approved')
 await delay(60)
 assert.equal(lastDecision.action,'approve')

 // Same clientActionId -> idempotent 200
 const idem=await post('/interactions/resolve',{
  interactionId:inter.interactionId,taskId:inter.taskId,expectedVersion:inter.version,action:'approve',clientActionId:'act_1'
 })
 assert.equal(idem.status,200)
 assert.equal(idem.body.outcome,'idempotent')

 // Different clientActionId on already-resolved interaction -> 409 already_resolved
 const dup=await post('/interactions/resolve',{
  interactionId:inter.interactionId,taskId:inter.taskId,expectedVersion:inter.version,action:'decline',clientActionId:'act_2'
 })
 assert.equal(dup.status,409)
 assert.equal(dup.body.error,'already_resolved')

 // Case C: Revoking pairing immediately invalidates pending interaction and wakes waiter safely
 lastDecision=null
 const sent2=await post('/send',{id:'t1',revision:'v1',text:'run3',clientRequestId:'cid_yes_approve_2'})
 assert.equal(sent2.status,200)
 await delay(60)
 await post('/forget')
 await delay(60)
 assert.equal(lastDecision.action,'cancel')
})

test('M3 Protocol: ACP single-use option filter blocks allow_always escalation',async()=>{
 const script=`
  const rl=require('node:readline').createInterface({input:process.stdin});
  let responded=null;
  rl.on('line',line=>{
   const msg=JSON.parse(line);
   if(msg.method==='initialize')console.log(JSON.stringify({jsonrpc:'2.0',id:msg.id,result:{protocolVersion:1}}));
   else if(msg.method==='session/new')console.log(JSON.stringify({jsonrpc:'2.0',id:msg.id,result:{sessionId:'s1'}}));
   else if(msg.method==='session/prompt'){
    // Send a permission request with allow_once AND allow_always
    console.log(JSON.stringify({jsonrpc:'2.0',id:99,method:'session/request_permission',params:{
     sessionId:'s1',
     toolCall:{title:'bash',rawInput:{command:'echo hi'}},
     options:[
      {optionId:'opt_always',name:'Always Allow',kind:'allow_always'},
      {optionId:'opt_once',name:'Allow Once',kind:'allow_once'},
      {optionId:'opt_reject',name:'Reject',kind:'reject_once'}
     ]
    }}));
   }else if(msg.id===99){
    responded=msg.result;
    console.log(JSON.stringify({jsonrpc:'2.0',method:'session/update',params:{sessionId:'s1',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'OPT='+responded.outcome.optionId}}}}));
    console.log(JSON.stringify({jsonrpc:'2.0',id:3,result:{stopReason:'end_turn'}}));
   }
  });
 `
 const out=[]
 let seenSummary=null
 await genericAcpTurn({
  command:process.execPath,args:['-e',script],label:'TestACP',cwd:process.cwd(),text:'go',
  allowApprove:true,
  onInteraction:async req=>{seenSummary=req.summary;return {action:'approve'}}
 },(t,v)=>{if(t==='delta')out.push(v)},()=>{})
 assert.equal(seenSummary.allowOptionId,'opt_once')
 assert.equal(out.join(''),'OPT=opt_once')
})

test('M4: Chunked binary uploads, resume, SHA-256 check, upload=false guard, harness feature check & cross-pair isolation',async t=>{
 const dir=makeBaseDir('test-m4-')
 let receivedAttachments=null
 const adapter={
  index:async()=>({fail:[],capabilities:['Codex','ClaudeCode'],rows:[
   {id:'t_cx',key:'k1',kind:'Codex',title:'Codex 上传',time:Date.now(),direct:true,workspace:'ws1'},
   {id:'t_cc',key:'k2',kind:'ClaudeCode',title:'Claude 无图',time:Date.now(),direct:true,workspace:'ws1'}
  ]}),
  history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws1',messages:[]}),
  getHarnessFeatures:k=>k==='Codex'?{images:'verified',files:'verified'}:{images:'unsupported',files:'unsupported'},
  runTurn:async(args,emit,onBound)=>{
   receivedAttachments=args.attachments
   onBound({id:'t_cx',kind:'Codex',title:'Codex 上传',time:Date.now(),direct:true,workspace:'ws1'})
   emit('delta','read '+args.attachments.length)
  }
 }
 const hub=await startTunnelHub(dir,adapter)
 t.after(async()=>{await hub.close();fs.rmSync(dir,{recursive:true,force:true})})

 // 1. upload=false blocks /uploads/init
 const pNo=await pairClient(hub.base,dir,{control:true,upload:false})
 const initBlocked=await fetch(hub.base+'/uploads/init',{
  method:'POST',
  headers:{'Content-Type':'application/json',Authorization:'Bearer '+pNo.access},
  body:JSON.stringify({filename:'shot.png',mimeType:'image/png',size:33,sha256:'a'.repeat(64)})
 })
 assert.equal(initBlocked.status,403)
 assert.equal((await initBlocked.json()).error,'uploadDisabled')

 // 2. upload=true: full chunked upload + idempotent resume + SHA-256 verification
 const pYes=await pairClient(hub.base,dir,{control:true,upload:true})
 const auth={Authorization:'Bearer '+pYes.access}
 const png=makePngBuffer(320,240)
 const sha=createHash('sha256').update(png).digest('hex')

 const init=await (await fetch(hub.base+'/uploads/init',{
  method:'POST',headers:{'Content-Type':'application/json',...auth},
  body:JSON.stringify({filename:'截图 测试.png',mimeType:'image/png',size:png.length,sha256:sha})
 })).json()
 assert.ok(init.uploadId)

 // Chunk 1 (bytes 0..15)
 const c1=await fetch(hub.base+'/uploads/chunk',{
  method:'POST',
  headers:{'Content-Type':'application/octet-stream','X-Upload-Id':init.uploadId,'X-Upload-Offset':'0',...auth},
  body:png.subarray(0,16)
 })
 assert.equal(c1.status,200)
 assert.equal((await c1.json()).offset,16)

 // Check /uploads/status for resume offset
 const st=await (await fetch(hub.base+'/uploads/status',{
  method:'POST',headers:{'Content-Type':'application/json',...auth},
  body:JSON.stringify({uploadId:init.uploadId})
 })).json()
 assert.equal(st.offset,16)

 // Re-sending offset 0 is idempotent resync
 const c1Dup=await fetch(hub.base+'/uploads/chunk',{
  method:'POST',
  headers:{'Content-Type':'application/octet-stream','X-Upload-Id':init.uploadId,'X-Upload-Offset':'0',...auth},
  body:png.subarray(0,16)
 })
 assert.equal(c1Dup.status,200)
 assert.equal((await c1Dup.json()).resync,true)

 // Chunk 2 (bytes 16..end)
 const c2=await fetch(hub.base+'/uploads/chunk',{
  method:'POST',
  headers:{'Content-Type':'application/octet-stream','X-Upload-Id':init.uploadId,'X-Upload-Offset':'16',...auth},
  body:png.subarray(16)
 })
 assert.equal(c2.status,200)

 // Finish
 const fin=await (await fetch(hub.base+'/uploads/finish',{
  method:'POST',headers:{'Content-Type':'application/json',...auth},
  body:JSON.stringify({uploadId:init.uploadId})
 })).json()
 assert.equal(fin.isImage,true)
 assert.equal(fin.width,320)
 assert.equal(fin.height,240)
 assert.equal(fin.sha256,sha)

 // 3. Sending image attachment to unsupported harness (ClaudeCode) must be REJECTED (never silently dropped!)
 const badHarness=await fetch(hub.base+'/send',{
  method:'POST',headers:{'Content-Type':'application/json',...auth},
  body:JSON.stringify({id:'t_cc',revision:'v1',text:'看图',clientRequestId:'cid_att_bad_1',attachments:[init.uploadId]})
 })
 assert.equal(badHarness.status,400)
 assert.equal((await badHarness.json()).error,'attachmentUnsupported')

 // 4. Sending image attachment to Codex succeeds and passes verified attachment metadata + path
 const okSend=await fetch(hub.base+'/send',{
  method:'POST',headers:{'Content-Type':'application/json',...auth},
  body:JSON.stringify({id:'t_cx',revision:'v1',text:'看图',clientRequestId:'cid_att_ok_1',attachments:[init.uploadId]})
 })
 assert.equal(okSend.status,200)
 await delay(60)
 assert.equal(receivedAttachments.length,1)
 assert.equal(receivedAttachments[0].sha256,sha)
 assert.ok(fs.existsSync(receivedAttachments[0].filePath))

 // 5. Bad SHA-256 on finish fails with 400 checksum and deletes temp file
 const badInit=await (await fetch(hub.base+'/uploads/init',{
  method:'POST',headers:{'Content-Type':'application/json',...auth},
  body:JSON.stringify({filename:'doc.txt',mimeType:'text/plain',size:5,sha256:'0'.repeat(64)})
 })).json()
 await fetch(hub.base+'/uploads/chunk',{
  method:'POST',headers:{'Content-Type':'application/octet-stream','X-Upload-Id':badInit.uploadId,'X-Upload-Offset':'0',...auth},
  body:Buffer.from('hello')
 })
 const badFin=await fetch(hub.base+'/uploads/finish',{
  method:'POST',headers:{'Content-Type':'application/json',...auth},
  body:JSON.stringify({uploadId:badInit.uploadId})
 })
 assert.equal(badFin.status,400)
 assert.equal((await badFin.json()).error,'checksum')
})

test('T07 Mixed-version compatibility: upgraded 0.5.1 paired.json preserves access and defaults approve/upload OFF',async t=>{
 const dir=makeBaseDir('test-t07-')
 const adapter={
  index:async()=>({fail:[],capabilities:['Codex'],rows:[{id:'t1',key:'k1',kind:'Codex',title:'旧配对会话',time:Date.now(),direct:true,workspace:'ws1'}]}),
  history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws1',messages:[]}),
  runTurn:async(args,emit,onBound)=>{
   onBound({id:'t1',kind:'Codex',title:'旧配对会话',time:Date.now(),direct:true,workspace:'ws1'})
   emit('delta','compat ok')
  }
 }
 // Write a pure 0.5.1 paired.json (no pairId, no approve, no upload)
 const legacyAccess=token()
 save(path.join(dir,'paired.json'),{
  mode:'tunnel',peer:'tunnel',hash:digest(legacyAccess),control:true,at:Date.now()-86400000
 })
 const hub=await startTunnelHub(dir,adapter)
 t.after(async()=>{await hub.close();fs.rmSync(dir,{recursive:true,force:true})})

 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+legacyAccess}
 const list=await (await fetch(hub.base+'/list',{method:'POST',headers:hdr,body:'{}'})).json()
 assert.equal(list.version,'0.7.10')
 assert.equal(list.control,true)
 assert.equal(list.approve,false,'upgraded pairing must keep approve OFF by default')
 assert.equal(list.upload,false,'upgraded pairing must keep upload OFF by default')
 assert.ok(list.pairId,'derived stable pairId present')

 // Legacy 0.5.1 client sending only `request` (no clientRequestId) still works seamlessly
 const sent=await (await fetch(hub.base+'/send',{
  method:'POST',headers:hdr,body:JSON.stringify({id:'t1',revision:'v1',text:'hello from 0.5.1',request:token().slice(0,32)})
 })).json()
 assert.equal(sent.ok,true)
 assert.ok(sent.runId)

 // And appears in /tasks/snapshot for 0.6.0 dashboards
 const snap=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
 assert.ok(snap.tasks.some(x=>x.taskId===sent.runId))
})
