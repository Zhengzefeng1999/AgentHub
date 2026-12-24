import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {mkdtempSync} from 'node:fs'
import {createRequire} from 'node:module'
import {normalizeCollabGraph,createOrchestrationBridge} from '../desktop/orchestration.mjs'

const require=createRequire(import.meta.url)
const collabLib=require('../android/assets/collab-state.js')
const taskSyncLib=require('../android/assets/task-sync-state.js')
const ROOT=path.resolve(import.meta.dirname,'..')
const SHA_A='a'.repeat(64)
const SHA_B='b'.repeat(64)

test('v0.7.2 F08: strict acceptance requires fileStatus=verified + valid matching outputHash; rejected stays distinct from unassessed',()=>{
 const {items}=normalizeCollabGraph([
  // 1. Claims accepted but file not verified -> MUST downgrade to unassessed + unverified_acceptance
  {id:'c-unver',originDevice:'笔记本',executionStatus:'returned',fileStatus:'not_collected',acceptanceStatus:'accepted',outputHash:SHA_A,updatedAt:1000},
  // 2. Claims accepted with file verified but missing outputHash -> MUST downgrade to unassessed + unverified_acceptance
  {id:'c-nohash',originDevice:'笔记本',executionStatus:'returned',fileStatus:'verified',acceptanceStatus:'accepted',outputHash:'',updatedAt:900},
  // 3. Claims accepted with file verified & outputHash, but stale assessmentOutputHash -> MUST downgrade + stale_acceptance
  {id:'c-stale',originDevice:'笔记本',executionStatus:'returned',fileStatus:'verified',acceptanceStatus:'accepted',outputHash:SHA_A,assessmentOutputHash:SHA_B,updatedAt:800},
  // 4. Legitimately verified + matching hash -> accepted!
  {id:'c-ok',originDevice:'笔记本',executionStatus:'returned',fileStatus:'verified',acceptanceStatus:'accepted',outputHash:SHA_A,assessmentOutputHash:SHA_A,updatedAt:700,
   artifacts:[
    {displayName:'a.md',sha256:SHA_A,size:10,fileStatus:'verified',acceptanceStatus:'accepted',assessmentOutputHash:SHA_A},
    {displayName:'b.md',sha256:SHA_A,size:10,fileStatus:'not_collected',acceptanceStatus:'accepted'}
   ]
  },
  // 5. Explicitly rejected stays rejected (even without verified file)
  {id:'c-rej',originDevice:'笔记本',executionStatus:'returned',fileStatus:'verify_failed',acceptanceStatus:'rejected',updatedAt:600}
 ])

 const byId=Object.fromEntries(items.map(x=>[x.collabId,x]))
 assert.equal(byId['c-unver'].acceptanceStatus,'unassessed')
 assert.ok(byId['c-unver'].anomalies.includes('unverified_acceptance'))

 assert.equal(byId['c-nohash'].acceptanceStatus,'unassessed')
 assert.ok(byId['c-nohash'].anomalies.includes('unverified_acceptance'))

 assert.equal(byId['c-stale'].acceptanceStatus,'unassessed')
 assert.ok(byId['c-stale'].anomalies.includes('stale_acceptance'))

 assert.equal(byId['c-ok'].acceptanceStatus,'accepted')
 assert.equal(byId['c-ok'].anomalies.length,0)
 assert.equal(byId['c-ok'].artifacts[0].acceptanceStatus,'accepted')
 assert.equal(byId['c-ok'].artifacts[1].acceptanceStatus,'unassessed')

 assert.equal(byId['c-rej'].acceptanceStatus,'rejected')
})

test('v0.7.2 F07: composite (originDevice, collabId) keying prevents cross-origin collisions & preserves recursive depth-3 tree',()=>{
 const {items}=normalizeCollabGraph([
  // Origin A: root -> child -> grandchild
  {id:'root-1',originDevice:'笔记本',executorDevice:'笔记本',title:'笔记本根任务',startedAt:100,updatedAt:500},
  {id:'child-1',parentId:'root-1',originDevice:'笔记本',executorDevice:'GPU-box',title:'笔记本子任务',startedAt:200,updatedAt:450},
  {id:'grand-1',parentId:'child-1',originDevice:'笔记本',executorDevice:'办公机',title:'笔记本孙任务',startedAt:300,updatedAt:400},
  // Origin B: SAME collabId 'root-1' and 'child-1' on a different originDevice!
  {id:'root-1',originDevice:'办公机',executorDevice:'办公机',title:'办公机根任务',startedAt:110,updatedAt:600},
  {id:'child-1',parentId:'root-1',originDevice:'办公机',executorDevice:'GPU-box',title:'办公机子任务',startedAt:210,updatedAt:550}
 ],{pairId:'pair-1'})

 assert.equal(items.length,5,'all 5 composite-keyed items must remain distinct without colliding')
 const lapItems=items.filter(x=>x.originDevice==='笔记本')
 const offItems=items.filter(x=>x.originDevice==='办公机')
 assert.equal(lapItems.length,3)
 assert.equal(offItems.length,2)
 assert.notEqual(
  lapItems.find(x=>x.collabId==='root-1').ref,
  offItems.find(x=>x.collabId==='root-1').ref,
  'refs for same collabId on different origins must be distinct'
 )

 // Frontend dedupeMultiDeviceCollab must build 2 separate trees and preserve depth-3 grandchildren!
 const dLap={host:'cf:lap',name:'笔记本'}
 const dOff={host:'cf:off',name:'办公机'}
 const res=collabLib.dedupeMultiDeviceCollab([
  {d:dLap,items:lapItems},
  {d:dOff,items:offItems}
 ])
 assert.equal(res.totalUnique,5)
 assert.equal(res.roots.length,2)
 const lapRoot=res.roots.find(r=>r.item.originDevice==='笔记本')
 const offRoot=res.roots.find(r=>r.item.originDevice==='办公机')
 assert.equal(lapRoot.children.length,1)
 assert.equal(lapRoot.children[0].item.title,'笔记本子任务')
 assert.equal(lapRoot.children[0].children.length,1,'depth-3 grandchild must be attached to child')
 assert.equal(lapRoot.children[0].children[0].item.title,'笔记本孙任务')
 assert.equal(lapRoot.descendantCount,2)
 assert.equal(offRoot.children.length,1)
 assert.equal(offRoot.children[0].item.title,'办公机子任务')
 assert.equal(offRoot.descendantCount,1)
})

test('v0.7.2 F05: resolveOriginTarget routes return-to-thread strictly to verified origin host and blocks wrong executor jumps',()=>{
 const lap={host:'cf:lap',name:'笔记本',online:true,control:true,rows:[{id:'th-lap-1',kind:'Codex'}]}
 const gpu={host:'cf:gpu',name:'GPU-box',online:true,control:true,rows:[]}
 const offOffline={host:'cf:off',name:'办公机',online:false,control:true,rows:[]}
 const lapRo={host:'cf:lap-ro',name:'只读本',online:true,control:false,rows:[{id:'th-ro-1',kind:'Pi'}]}
 const dup1={host:'cf:dup1',name:'重名电脑',online:true,control:true,rows:[]}
 const dup2={host:'cf:dup2',name:'重名电脑',online:true,control:true,rows:[]}
 const all=[lap,gpu,offOffline,lapRo,dup1,dup2]

 // 1. Executor-reported item whose origin laptop recognizes the thread -> target MUST be laptop (NOT gpu)!
 const r1=collabLib.resolveOriginTarget(
  {originDevice:'笔记本',executorDevice:'GPU-box',threadId:'th-lap-1',threadKind:'Codex'},
  gpu,all,{isOriginHost:false}
 )
 assert.equal(r1.status,'ready')
 assert.equal(r1.target.host,'cf:lap')
 assert.equal(r1.readOnly,false)

 // 2. Executor-reported item whose origin laptop does NOT have that thread -> executor_only_unverified!
 const r2=collabLib.resolveOriginTarget(
  {originDevice:'笔记本',executorDevice:'GPU-box',threadId:'th-unknown-99',threadKind:'Codex'},
  gpu,all,{isOriginHost:false}
 )
 assert.equal(r2.status,'executor_only_unverified')
 assert.equal(r2.target.host,'cf:lap')

 // 3. Origin offline -> offline!
 const r3=collabLib.resolveOriginTarget(
  {originDevice:'办公机',executorDevice:'GPU-box',threadId:'th-off-1',threadKind:'Codex'},
  gpu,all,{isOriginHost:false}
 )
 assert.equal(r3.status,'offline')

 // 4. Duplicate device display names -> ambiguous!
 const r4=collabLib.resolveOriginTarget(
  {originDevice:'重名电脑',executorDevice:'GPU-box',threadId:'th-d1',threadKind:'Codex'},
  gpu,all,{isOriginHost:false}
 )
 assert.equal(r4.status,'ambiguous')
 assert.equal(r4.matches.length,2)

 // 5. Unpaired origin -> unknown_origin!
 const r5=collabLib.resolveOriginTarget(
  {originDevice:'陌生主机',executorDevice:'GPU-box',threadId:'th-x',threadKind:'Codex'},
  gpu,all,{isOriginHost:false}
 )
 assert.equal(r5.status,'unknown_origin')

 // 6. Read-only origin -> ready with readOnly=true
 const r6=collabLib.resolveOriginTarget(
  {originDevice:'只读本',executorDevice:'只读本',threadId:'th-ro-1',threadKind:'Pi'},
  lapRo,all,{isOriginHost:true}
 )
 assert.equal(r6.status,'ready')
 assert.equal(r6.readOnly,true)
})

test('v0.7.2 F10: orchestration listForPair paginates 125 items cleanly and detailForPair resolves item #121 directly',async t=>{
 const dir=mkdtempSync(path.join(process.env.AGENTHUB_HOME,'test-v072-f10-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))

 const rawItems=[]
 for(let i=1;i<=125;i++){
  rawItems.push({
   id:`col-${String(i).padStart(3,'0')}`,
   originDevice:'笔记本',
   executorDevice:i%2===0?'GPU-box':'笔记本',
   title:`协作任务 #${i}`,
   parentId:i===122?'col-121':'',
   executionStatus:'returned',
   fileStatus:'verified',
   outputHash:SHA_A,
   updatedAt:100000-i
  })
 }

 const bridge=createOrchestrationBridge({
  dir,
  deviceName:'笔记本',
  exporter:async()=>({state:'ok',source:'synthetic-125',complete:true,items:rawItems})
 })

 const p1=await bridge.listForPair({pairId:'pair-1',limit:50,offset:0})
 assert.equal(p1.items.length,50)
 assert.equal(p1.total,125)
 assert.equal(p1.hasMore,true)
 assert.equal(p1.nextOffset,50)

 const p2=await bridge.listForPair({pairId:'pair-1',limit:50,offset:50})
 assert.equal(p2.items.length,50)
 assert.equal(p2.hasMore,true)
 assert.equal(p2.nextOffset,100)

 const p3=await bridge.listForPair({pairId:'pair-1',limit:50,offset:100})
 assert.equal(p3.items.length,25)
 assert.equal(p3.hasMore,false)
 assert.equal(p3.nextOffset,null)

 // Direct lookup for item #121 (beyond the first 100!) MUST succeed and return its child #122!
 const det121=await bridge.detailForPair({pairId:'pair-1',collabId:'col-121',originDevice:'笔记本'})
 assert.ok(det121,'detailForPair must find item #121 beyond first 100 items')
 assert.equal(det121.item.title,'协作任务 #121')
 assert.equal(det121.children.length,1)
 assert.equal(det121.children[0].collabId,'col-122')

 const det122=await bridge.detailForPair({pairId:'pair-1',ref:det121.children[0].ref})
 assert.ok(det122&&det122.parent)
 assert.equal(det122.parent.collabId,'col-121')
})

test('v0.7.2 F11 + S01 + S02: TaskSyncService collab watch contract, JS/Java pagination parity & groupTasksForView helper',()=>{
 // F11 native contracts
 const svcJava=fs.readFileSync(path.join(ROOT,'android','src','TaskSyncService.java'),'utf8')
 assert.ok(svcJava.includes('watchedCollabRefsByHost'),'TaskSyncService must store watched collab refs per host')
 assert.ok(svcJava.includes('pollWatchedCollabs('),'TaskSyncService must poll explicitly watched collab refs')
 assert.ok(svcJava.includes('totalActiveCollab == 0'),'checkAutoStop must not stop while watched collabs remain active')
 assert.ok(svcJava.includes('deviceName + " 协作任务结果已校验"'),'collab lock-screen alerts must use redacted public copy')

 const mainJava=fs.readFileSync(path.join(ROOT,'android','src','Main.java'),'utf8')
 assert.ok(mainJava.includes('op.equals("setCollabWatch")'),'Main.java must expose setCollabWatch bridge')
 assert.ok(mainJava.includes('op.equals("syncWatchedCollabs")'),'Main.java must expose syncWatchedCollabs bridge')
 assert.ok(mainJava.includes('TaskSyncService.clearWatchedCollabForHost(id);'),'Main.java forget must clear watched collabs')

 // S01: Shared pagination parity check between JS task-sync-state.js and Java TaskSyncService.java
 assert.ok(svcJava.includes('pendingComplete = (nextCur == null || nextCur.isEmpty() || "null".equals(nextCur));'))
 assert.ok(svcJava.includes('verifyComplete = !verFailed && (nextCur == null || nextCur.isEmpty() || "null".equals(nextCur));'))
 const hubJs=fs.readFileSync(path.join(ROOT,'android','assets','hub.js'),'utf8')
 assert.ok(hubJs.includes('pendingComplete:!resPend.truncated'),'JS pagination parity: pendingComplete false on loop guard truncation')
 assert.ok(hubJs.includes('verifyComplete:!resVer.truncated'),'JS pagination parity: verifyComplete false on loop guard truncation')

 // S02: Pure groupTasksForView unit test
 const now=Date.now()
 const grouped=taskSyncLib.groupTasksForView({
  now,
  taskMachineFilter:'',
  devices:[
   {
    host:'cf:lap',name:'笔记本',collab:true,
    taskSync:{
     error:'',partialWarning:'',
     interactions:[
      {interactionId:'i1',status:'pending',expiresAt:now+10000},
      {interactionId:'i-exp',status:'pending',expiresAt:now-1000},
      {interactionId:'i-ver',status:'verify',expiresAt:now-1000}
     ],
     tasks:[
      {taskId:'t-run',status:'running'},
      {taskId:'t-ver',status:'verify'},
      {taskId:'t-done',status:'succeeded'}
     ],
     externalBusy:[{threadId:'ext-1'}],
     collab:{state:'ok',items:[{collabId:'c1'}]}
    }
   }
  ],
  localVerifyOps:[{host:'cf:lap',clientRequestId:'req-1',at:now}]
 })
 assert.equal(grouped.pendingList.length,1,'expired pending must be filtered out')
 assert.equal(grouped.verifyInterList.length,1)
 assert.equal(grouped.runningList.length,1)
 assert.equal(grouped.verifyList.length,1)
 assert.equal(grouped.doneList.length,1)
 assert.equal(grouped.externalList.length,1)
 assert.equal(grouped.localPendingVerify.length,1)
})
