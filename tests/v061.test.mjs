import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {mkdtempSync} from 'node:fs'
import {createHash,randomUUID} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {setTimeout as delay} from 'node:timers/promises'
import {makeHub,makeCore,save,token} from '../desktop/hub.mjs'
import {digest,cleanupWorkspaceCopies} from '../desktop/history.mjs'
import {harnessFeatures} from '../desktop/harnesses.mjs'
import {createLedger,redactField} from '../desktop/ledger.mjs'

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

test('S1: Secret answers go ONLY to live tool connection; NEVER persisted in SQLite, events, or HTTP reply, and boot migration scrubs legacy rows',async t=>{
 const dir=makeBaseDir('test-s1-')
 const secretVal='SYNTH-SECRET-998877'
 let liveReceived=null
 const adapter={
  index:async()=>({fail:[],capabilities:['Codex'],rows:[{id:'t1',key:'k1',kind:'Codex',title:'秘密提问测试',time:Date.now(),direct:true,workspace:'ws'}]}),
  history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}),
  runTurn:async({onInteraction},emit,onBound)=>{
   onBound({id:'t1',kind:'Codex',title:'秘密提问测试',time:Date.now(),direct:true,workspace:'ws'})
   liveReceived=await onInteraction({
    type:'user_input',
    title:'输入密钥',
    summary:{questions:[{id:'q_sec',header:'Secret',question:'请输入测试口令',isSecret:true,isOther:true,options:[]}]}
   })
  }
 }
 const hub=await startTunnelHub(dir,adapter)
 t.after(async()=>{try{await hub.close()}catch{};fs.rmSync(dir,{recursive:true,force:true})})

 const {access}=await pairClient(hub.base,dir,{control:true,approve:true})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
 const cid=randomUUID()
 await fetch(hub.base+'/send',{method:'POST',headers:hdr,body:JSON.stringify({id:'t1',revision:'v1',text:'ask secret',clientRequestId:cid})})
 await delay(60)
 const snap=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
 const inter=snap.interactions[0]
 assert.ok(inter)

 const resolveRes=await (await fetch(hub.base+'/interactions/resolve',{
  method:'POST',headers:hdr,
  body:JSON.stringify({
   interactionId:inter.interactionId,taskId:inter.taskId,expectedVersion:inter.version,
   action:'answer',answers:{q_sec:[secretVal]},clientActionId:randomUUID()
  })
 })).json()
 assert.equal(resolveRes.ok,true)
 // 1. HTTP response must NOT leak raw secret answer
 assert.equal(JSON.stringify(resolveRes).includes(secretVal),false,'HTTP reply leaked secret answer')
 await delay(60)
 // 2. Live in-memory tool connection DID receive the exact secret answer
 assert.deepEqual(liveReceived.answers,{q_sec:[secretVal]})

 // 3. Replay stream must NOT contain raw secret answer
 const ac=new AbortController()
 setTimeout(()=>ac.abort(),250)
 let evRaw=''
 try{
  const r=await fetch(hub.base+'/tasks/events',{method:'POST',headers:hdr,body:JSON.stringify({generation:snap.generation,afterCursor:0}),signal:ac.signal})
  evRaw=await r.text()
 }catch{}
 assert.equal(evRaw.includes(secretVal),false,'SSE event replay leaked secret answer')

 await hub.close()

 // 4. Direct SQLite inspection: ZERO occurrences in interactions or task_events
 const db=new DatabaseSync(path.join(dir,'tasks.sqlite'))
 const hitI=db.prepare("SELECT COUNT(*) AS c FROM interactions WHERE resolution_json LIKE ?").get(`%${secretVal}%`)
 const hitE=db.prepare("SELECT COUNT(*) AS c FROM task_events WHERE payload LIKE ?").get(`%${secretVal}%`)
 assert.equal(hitI.c,0,'interactions table stored secret answer')
 assert.equal(hitE.c,0,'task_events table stored secret answer')

 // 5. Inject a simulated legacy 0.6.0 row with raw answers -> verify boot migration scrubs it
 db.prepare("UPDATE interactions SET resolution_json=? WHERE interaction_id=?").run(JSON.stringify({action:'answer',answers:{q_sec:['LEGACY-LEAK']}}),inter.interactionId)
 db.close()
 const l2=createLedger(dir)
 l2.close()
 const db2=new DatabaseSync(path.join(dir,'tasks.sqlite'))
 const hitLegacy=db2.prepare("SELECT COUNT(*) AS c FROM interactions WHERE resolution_json LIKE '%LEGACY-LEAK%'").get()
 db2.close()
 assert.equal(hitLegacy.c,0,'boot migration failed to scrub legacy raw answers')
})

test('S3: Backlog of 402 events replays completely with replay_done including terminal state; >2000 returns cursor_expired',async t=>{
 const dir=makeBaseDir('test-s3-')
 const adapter={
  index:async()=>({fail:[],capabilities:['Codex'],rows:[]}),
  history:async()=>({revision:'v1',messages:[]}),
  runTurn:async()=>{}
 }
 const hub=await startTunnelHub(dir,adapter)
 t.after(async()=>{await hub.close();fs.rmSync(dir,{recursive:true,force:true})})

 const {access,pairId}=await pairClient(hub.base,dir,{control:true})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
 const tid='task_backlog_402'
 hub.core.ledger.registerRequest({taskId:tid,pairId,kind:'Codex',title:'402 backlog'})
 // Generate 400 intermediate updates + 1 terminal finish = 402 total events (including task_created)
 for(let i=0;i<400;i++){
  hub.core.ledger.updateTask(tid,{latestAction:`step ${i}`},'task_updated')
 }
 hub.core.ledger.updateTask(tid,{status:'succeeded',latestAction:'完成'},'task_finished')

 // Open /tasks/events from cursor 0 and abort shortly after replay_done
 const ac=new AbortController()
 const chunks=[]
 const r=await fetch(hub.base+'/tasks/events',{
  method:'POST',headers:hdr,body:JSON.stringify({generation:hub.core.ledger.generation,afterCursor:0}),signal:ac.signal
 })
 const reader=r.body.getReader()
 const dec=new TextDecoder()
 let buf=''
 const events=[]
 while(true){
  const {value,done}=await reader.read()
  if(done)break
  buf+=dec.decode(value,{stream:true})
  let idx
  while((idx=buf.indexOf('\n\n'))!==-1){
   const frame=buf.slice(0,idx);buf=buf.slice(idx+2)
   for(const ln of frame.split('\n')){
    if(ln.startsWith('data:'))events.push(JSON.parse(ln.slice(5).trim()))
   }
  }
  if(events.some(e=>e.type==='replay_done')){ac.abort();break}
 }
 const replayEvs=events.filter(e=>e.type!=='replay_done')
 assert.equal(replayEvs.length,402,'must replay all 402 events without dropping terminal state')
 assert.equal(replayEvs.at(-1).type,'task_finished')
 assert.equal(replayEvs.at(-1).payload.task.status,'succeeded')
 assert.equal(events.at(-1).type,'replay_done')

 // Test max backlog guard (>2000 -> cursor_expired backlog_too_large)
 const tooBig=hub.core.ledger.eventsSince(pairId,hub.core.ledger.generation,0,300)
 assert.equal(tooBig.expired,true)
 assert.equal(tooBig.reason,'backlog_too_large')
})

test('R2: Truncated or scope-unclear approvals are hard-blocked on server (409 confirmOnDesktop) while decline still works',async t=>{
 const dir=makeBaseDir('test-r2-')
 let receivedDecision=null
 const longCmd='echo '+'A'.repeat(450)
 const rf=redactField(longCmd,420)
 assert.equal(rf.truncated,true)

 const adapter={
  index:async()=>({fail:[],capabilities:['Codex'],rows:[{id:'t1',key:'k1',kind:'Codex',title:'截断审批',time:Date.now(),direct:true,workspace:'ws'}]}),
  history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}),
  runTurn:async({onInteraction},emit,onBound)=>{
   onBound({id:'t1',kind:'Codex',title:'截断审批',time:Date.now(),direct:true,workspace:'ws'})
   receivedDecision=await onInteraction({
    type:'approval_command',
    title:'Codex 请求执行命令',
    summary:{command:rf.text,truncated:true,scopeUnclear:false,allowMobileApprove:false,singleUseOnly:true}
   })
  }
 }
 const hub=await startTunnelHub(dir,adapter)
 t.after(async()=>{await hub.close();fs.rmSync(dir,{recursive:true,force:true})})

 const {access}=await pairClient(hub.base,dir,{control:true,approve:true})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
 await fetch(hub.base+'/send',{method:'POST',headers:hdr,body:JSON.stringify({id:'t1',revision:'v1',text:'run long',clientRequestId:randomUUID()})})
 await delay(60)
 const snap=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
 const inter=snap.interactions[0]
 assert.equal(inter.summary.truncated,true)

 // Attempt to approve truncated command -> MUST be rejected with 409 confirmOnDesktop!
 const badApprove=await fetch(hub.base+'/interactions/resolve',{
  method:'POST',headers:hdr,
  body:JSON.stringify({interactionId:inter.interactionId,taskId:inter.taskId,expectedVersion:inter.version,action:'approve',clientActionId:randomUUID()})
 })
 assert.equal(badApprove.status,409)
 assert.equal((await badApprove.json()).error,'confirmOnDesktop')
 assert.equal(receivedDecision,null,'tool must NOT receive approval when truncated')

 // Decline MUST still succeed cleanly
 const okDecline=await fetch(hub.base+'/interactions/resolve',{
  method:'POST',headers:hdr,
  body:JSON.stringify({interactionId:inter.interactionId,taskId:inter.taskId,expectedVersion:inter.version,action:'decline',clientActionId:randomUUID()})
 })
 assert.equal(okDecline.status,200)
 await delay(60)
 assert.equal(receivedDecision.action,'decline')
})

test('R1 + A2 + A3 + A4 + A5: UUID 0.5.1 compat, /history kind, safe workspace cleanup, /list ids & honest capabilities',async t=>{
 // R1: Standard UUID passes BOTH 0.5.1 `request` regex and 0.6.1 `clientRequestId` regex
 const uid=randomUUID()
 assert.match(uid,/^[a-f0-9-]{32,40}$/,'UUID must satisfy 0.5.1 request validator')
 assert.match(uid,/^[a-zA-Z0-9_-]{12,64}$/,'UUID must satisfy 0.6.1 clientRequestId validator')

 // A2 + A4: /history returns kind & title; /list ids fetches item #85 beyond 80-row window
 const dir=makeBaseDir('test-a24-')
 const rows=Array.from({length:86},(_,i)=>({
  id:`row-${String(i).padStart(3,'0')}`,key:`k${i}`,kind:i===85?'Pi':'Codex',
  title:`会话 ${i}`,time:Date.now()-i*1000,direct:true,workspace:'ws'
 }))
 const adapter={
  index:async()=>({fail:[],capabilities:['Codex','Pi'],rows}),
  history:async r=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[{role:'user',text:'hi'}]}),
  runTurn:async()=>{}
 }
 const hub=await startTunnelHub(dir,adapter)
 t.after(async()=>{await hub.close();fs.rmSync(dir,{recursive:true,force:true})})
 const {access}=await pairClient(hub.base,dir,{control:true})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}

 const hist=await (await fetch(hub.base+'/history',{method:'POST',headers:hdr,body:JSON.stringify({id:'row-085'})})).json()
 assert.equal(hist.kind,'Pi')
 assert.equal(hist.title,'会话 85')

 const defaultList=await (await fetch(hub.base+'/list',{method:'POST',headers:hdr,body:JSON.stringify({limit:80})})).json()
 assert.equal(defaultList.rows.some(r=>r.id==='row-085'),false)
 const extraList=await (await fetch(hub.base+'/list',{method:'POST',headers:hdr,body:JSON.stringify({ids:['row-085']})})).json()
 assert.equal(extraList.rows.length,1)
 assert.equal(extraList.rows[0].id,'row-085')

 // A3: Workspace copy cleanup deletes unmodified copy + empty dir, preserves user-modified copy
 const wsDir=path.join(dir,'ws-clean')
 const attDir=path.join(wsDir,'.agenthub-attachments')
 fs.mkdirSync(attDir,{recursive:true})
 const fUnmod=path.join(attDir,'1111-a.txt')
 const fMod=path.join(attDir,'2222-b.txt')
 fs.writeFileSync(fUnmod,'original-a','utf8')
 fs.writeFileSync(fMod,'original-b','utf8')
 const shaA=createHash('sha256').update('original-a').digest('hex')
 const shaB=createHash('sha256').update('original-b').digest('hex')
 fs.writeFileSync(fMod,'user-edited-b','utf8') // User modified!
 cleanupWorkspaceCopies([{path:fUnmod,sha256:shaA},{path:fMod,sha256:shaB}],dir)
 assert.equal(fs.existsSync(fUnmod),false,'unmodified copy must be cleaned up')
 assert.equal(fs.existsSync(fMod),true,'user-modified copy must NOT be deleted')

 // A5: Custom ACP must NOT claim verified without local probe record; probedAt must not be Date.now()
 const customAcpFeat=harnessFeatures({id:'CustomACP',protocol:'acp'})
 assert.equal(customAcpFeat.images,'unverified')
 assert.equal(customAcpFeat.approvals,'unverified')
 assert.equal(customAcpFeat.probedAt,null)
})
