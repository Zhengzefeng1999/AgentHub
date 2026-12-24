import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {mkdtempSync} from 'node:fs'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {makeCore,save,token} from '../desktop/hub.mjs'
import {digest} from '../desktop/history.mjs'

const require=createRequire(import.meta.url)
const taskSyncState=require('../android/assets/task-sync-state.js')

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

test('A01-1: 50 old verify interactions + 1 new pending prompt — BOTH legacy and new clients see the new pending prompt first',async t=>{
 const dir=makeBaseDir('test-a01-50v1p-')
 const adapter={index:async()=>({fail:[],capabilities:['Codex'],rows:[]}),history:async()=>({revision:'v1',messages:[]}),runTurn:async()=>{}}
 const hub=await startTunnelHub(dir,adapter)
 t.after(async()=>{await hub.close();fs.rmSync(dir,{recursive:true,force:true})})

 const {access}=await pairClient(hub.base,dir)
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
 const pairId=JSON.parse(fs.readFileSync(path.join(dir,'paired.json'),'utf8')).pairId

 const taskId='tk-a01-1'
 hub.core.ledger.registerRequest({taskId,pairId,clientRequestId:'cid-a01-1',requestHash:'h1',kind:'Pi',title:'A01'})
 for(let i=0;i<50;i++){
  const inter=hub.core.ledger.createInteraction({
   pairId,taskId,threadId:'th-1',kind:'Pi',type:'user_input',
   title:`旧核实-${i}`,summary:{questions:[{id:'pi_ui',question:`旧问题 ${i}`}]},ttlMs:60000
  })
  hub.core.ledger.claimInteraction({interactionId:inter.interactionId,pairId,taskId,expectedVersion:1,clientActionId:`act-v-${i}`,resolution:{action:'answer',answeredCount:1}})
  hub.core.ledger.finalizeInteraction({interactionId:inter.interactionId,pairId,nextStatus:'verify',resolution:{action:'answer',delivery:'failed',reason:'http_503'}})
 }

 const fresh=hub.core.ledger.createInteraction({
  pairId,taskId,threadId:'th-1',kind:'Pi',type:'user_input',
  title:'最新待回答提问',summary:{questions:[{id:'pi_ui',question:'请立即选择'}]},ttlMs:45000
 })

 // Legacy client sends empty {} and reads flat `interactions`
 const legacySnap=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
 assert.equal(legacySnap.interactions[0].interactionId,fresh.interactionId,'new pending MUST be at index 0 for legacy clients')
 assert.equal(legacySnap.interactions[0].status,'pending')
 assert.equal(legacySnap.pendingInteractions.length,1)
 assert.equal(legacySnap.verifyInteractions.length,50)
 assert.equal(legacySnap.interactionMeta.pendingTotal,1)
 assert.equal(legacySnap.interactionMeta.verifyTotal,50)
 assert.equal(legacySnap.interactionMeta.complete,true)
})

test('A01-2 & A01-3: 101 active pending interactions paginate cleanly without duplicates, replay delta events from original watermark, never resurrect answered/expired items, and block expired submit',async t=>{
 const dir=makeBaseDir('test-a01-101p-')
 const adapter={index:async()=>({fail:[],capabilities:['Pi'],rows:[]}),history:async()=>({revision:'v1',messages:[]}),runTurn:async()=>{}}
 const hub=await startTunnelHub(dir,adapter)
 t.after(async()=>{await hub.close();fs.rmSync(dir,{recursive:true,force:true})})

 const {access}=await pairClient(hub.base,dir)
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
 const pairId=JSON.parse(fs.readFileSync(path.join(dir,'paired.json'),'utf8')).pairId

 const taskId='tk-a01-101'
 hub.core.ledger.registerRequest({taskId,pairId,clientRequestId:'cid-a01-101',requestHash:'h2',kind:'Pi',title:'101待办'})
 const baseNow=Date.now()
 const createdIds=[]
 for(let i=0;i<101;i++){
  const inter=hub.core.ledger.createInteraction({
   pairId,taskId,threadId:'th-101',kind:'Pi',type:'user_input',
   title:`提问-${i}`,summary:{questions:[{id:'pi_ui',question:`Q${i}`}]},
   expiresAt:baseNow+30000+i*1000
  })
  createdIds.push(inter.interactionId)
 }
 // Also add 1 short-lived interaction that will expire during paging
 const expiringInter=hub.core.ledger.createInteraction({
  pairId,taskId,threadId:'th-101',kind:'Pi',type:'user_input',
  title:'将过期提问',summary:{questions:[{id:'pi_ui',question:'马上过期'}]},
  ttlMs:600
 })

 // Page 1: pendingLimit=50
 const snap1=await (await fetch(hub.base+'/tasks/snapshot',{
  method:'POST',headers:hdr,body:JSON.stringify({limit:50,pendingLimit:50,verifyLimit:50})
 })).json()
 assert.equal(snap1.pendingInteractions.length,50)
 assert.equal(snap1.interactionMeta.pendingTotal,102)
 assert.equal(snap1.interactionMeta.pendingHasMore,true)
 assert.ok(snap1.interactionMeta.pendingNextCursor)
 assert.equal(snap1.pendingInteractions[0].interactionId,expiringInter.interactionId,'soonest-expiring MUST come first')

 // Simulate another device answering item #60 AND creating item #102 AND expiringInter timing out BEFORE page 2 finishes!
 const answeredId=createdIds[60]
 hub.core.ledger.resolveInteraction({
  interactionId:answeredId,pairId,taskId,expectedVersion:1,nextStatus:'answered',
  clientActionId:'other-device-ans',resolution:{action:'answer',answeredCount:1}
 })
 const lateCreated=hub.core.ledger.createInteraction({
  pairId,taskId,threadId:'th-101',kind:'Pi',type:'user_input',
  title:'翻页期间新增提问',summary:{questions:[{id:'pi_ui',question:'New during paging'}]},
  expiresAt:baseNow+250000
 })
 await new Promise(r=>setTimeout(r,700))

 // Fetch remaining pending pages pinned to snap1.generation & snap1.cursor
 const extraPages=[]
 let nextCur=snap1.interactionMeta.pendingNextCursor
 while(nextCur){
  const pg=await (await fetch(hub.base+'/tasks/snapshot',{
   method:'POST',headers:hdr,
   body:JSON.stringify({
    snapshotGeneration:snap1.generation,
    snapshotCursor:snap1.cursor,
    interactionBucket:'pending',
    interactionCursor:nextCur,
    pageLimit:50
   })
  })).json()
  assert.equal(pg.snapshotExpired,false)
  extraPages.push(pg)
  nextCur=pg.hasMore?pg.nextCursor:null
 }
 assert.ok(extraPages.length>=2,'expected at least 2 extra pages for >100 items')

 // Replay delta events from original snapshot watermark snap1.cursor
 const delta=hub.core.ledger.eventsSince(pairId,snap1.generation,snap1.cursor)
 assert.equal(delta.expired,false)

 // Inject a synthetic stale page entry for answeredId (v1 pending) to prove monotonic merge NEVER resurrects resolved items!
 const stalePage={items:[{interactionId:answeredId,status:'pending',version:1,createdAt:baseNow,expiresAt:baseNow+99999}]}
 const reconciled=taskSyncState.reconcileSnapshotInteractions({
  initialPending:snap1.pendingInteractions,
  initialVerify:snap1.verifyInteractions,
  extraPages:[...extraPages,stalePage],
  bufferedEvents:delta.events,
  snapshotGeneration:snap1.generation,
  snapshotCursor:snap1.cursor,
  now:Date.now()
 })

 const ids=reconciled.interactions.map(x=>x.interactionId)
 assert.equal(new Set(ids).size,ids.length,'zero duplicate interaction IDs after pagination + replay')
 assert.equal(ids.includes(answeredId),false,'answered interaction MUST NEVER be resurrected by stale page')
 assert.equal(ids.includes(expiringInter.interactionId),false,'expired interaction MUST NOT remain active')
 assert.equal(ids.includes(lateCreated.interactionId),true,'new interaction created during paging MUST appear after watermark replay')
 // 101 original - 1 answered + 1 lateCreated = 101 active pending items!
 assert.equal(reconciled.pendingCount,101,'every active interaction (101) MUST be reachable exactly once')

 // Verify expired interaction CANNOT be submitted to /interactions/resolve
 const expSubmit=await fetch(hub.base+'/interactions/resolve',{
  method:'POST',headers:hdr,
  body:JSON.stringify({interactionId:expiringInter.interactionId,taskId,expectedVersion:1,action:'answer',answers:{pi_ui:['late']}})
 })
 assert.equal(expSubmit.status,409,'expired interaction MUST be rejected on submit')
})

test('A01-4: Service restart during pagination returns snapshotExpired=true with generation_changed',async t=>{
 const dir=makeBaseDir('test-a01-restart-')
 const adapter={index:async()=>({fail:[],capabilities:['Pi'],rows:[]}),history:async()=>({revision:'v1',messages:[]}),runTurn:async()=>{}}
 const hub1=await startTunnelHub(dir,adapter)
 const {access}=await pairClient(hub1.base,dir)
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
 const pairId=JSON.parse(fs.readFileSync(path.join(dir,'paired.json'),'utf8')).pairId
 const taskId='tk-a01-rst'
 hub1.core.ledger.registerRequest({taskId,pairId,clientRequestId:'cid-rst',requestHash:'h3',kind:'Pi',title:'重启'})
 for(let i=0;i<55;i++){
  hub1.core.ledger.createInteraction({pairId,taskId,kind:'Pi',type:'user_input',title:`Q${i}`,summary:{},ttlMs:60000})
 }
 const snap1=await (await fetch(hub1.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:JSON.stringify({pendingLimit:50})})).json()
 assert.equal(snap1.interactionMeta.pendingHasMore,true)
 const oldGen=snap1.generation
 const oldCur=snap1.cursor
 const nextCur=snap1.interactionMeta.pendingNextCursor
 await hub1.close()

 // Restart server -> new generation!
 const hub2=await startTunnelHub(dir,adapter)
 t.after(async()=>{await hub2.close();fs.rmSync(dir,{recursive:true,force:true})})
 const pg2=await (await fetch(hub2.base+'/tasks/snapshot',{
  method:'POST',headers:hdr,
  body:JSON.stringify({snapshotGeneration:oldGen,snapshotCursor:oldCur,interactionBucket:'pending',interactionCursor:nextCur,pageLimit:50})
 })).json()
 assert.equal(pg2.snapshotExpired,true)
 assert.equal(pg2.reason,'generation_changed')
 assert.notEqual(pg2.generation,oldGen)
})

test('A01-5: Mixed-version fallback (legacy server without interactionMeta) and TaskSyncService pagination contract',()=>{
 const now=Date.now()
 const fallback=taskSyncState.reconcileSnapshotInteractions({
  legacyInteractions:[
   {interactionId:'i-old-1',status:'pending',version:1,createdAt:now-2000,expiresAt:now+30000},
   {interactionId:'i-old-exp',status:'pending',version:1,createdAt:now-2000,expiresAt:now-1000}
  ],
  now
 })
 assert.equal(fallback.pendingCount,1)
 assert.equal(fallback.interactions[0].interactionId,'i-old-1')

 const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
 const syncJava=fs.readFileSync(path.join(root,'android/src/TaskSyncService.java'),'utf8')
 assert.ok(syncJava.includes('interactionBucket'),'TaskSyncService must paginate interaction buckets')
 assert.ok(syncJava.includes('if (w.online && !w.pendingComplete)'),'TaskSyncService must NOT auto-stop while pending pages are incomplete')
 assert.ok(syncJava.includes('if (pendingComplete)'),'TaskSyncService must NOT cancel notifications before pending pages are complete')
 assert.ok(syncJava.includes('terminalInteractionVersions'),'TaskSyncService must track terminal versions to avoid resurrecting resolved items')
})
