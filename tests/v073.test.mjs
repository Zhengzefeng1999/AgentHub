import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {mkdtempSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
import {makeHub,save,token} from '../desktop/hub.mjs'
import {digest} from '../desktop/history.mjs'
import {normalizeCollabGraph,createOrchestrationBridge} from '../desktop/orchestration.mjs'
import {createArtifactStore} from '../desktop/artifacts.mjs'

const require=createRequire(import.meta.url)
const collabLib=require('../android/assets/collab-state.js')
const taskSyncLib=require('../android/assets/task-sync-state.js')
const ROOT=path.resolve(import.meta.dirname,'..')
const CLI=path.join(ROOT,'desktop','artifact-cli.mjs')
const SHA_A='a'.repeat(64)

function makeBaseDir(prefix){
 return mkdtempSync(path.join(process.env.AGENTHUB_HOME,prefix))
}

async function startTunnelHub(dir,adapter,collabExporter=null){
 const srv=makeHub({dir,adapter,tunnel:true,collabExporter})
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
  collab:!!opts.collab,
  artifacts:!!opts.artifacts,
  allowedProjects:Array.isArray(opts.allowedProjects)?opts.allowedProjects:[],
  expires:Date.now()+60000,hash:digest(secret)
 })
 const r=await fetch(base+'/pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret})})
 assert.equal(r.status,200)
 return r.json()
}

test('v0.7.3 F07: same-ID tasks on origins A & B NEVER share artifacts, removed A ref returns 404 (not B), explicit parentOriginDevice never attaches to B',async t=>{
 const dir=makeBaseDir('test-v073-f07-')
 let liveItems=[
  {id:'col-shared',originDevice:'甲机',executorDevice:'甲机',title:'甲任务',executionStatus:'returned',fileStatus:'verified',outputHash:SHA_A,updatedAt:2000},
  {id:'col-shared',originDevice:'乙机',executorDevice:'乙机',title:'乙任务',executionStatus:'returned',fileStatus:'verified',outputHash:SHA_A,updatedAt:1900},
  // Child explicitly specifies parentOriginDevice='甲机', while only 乙机 has 'parent-x' -> MUST stay missing_parent!
  {id:'parent-x',originDevice:'乙机',executorDevice:'乙机',title:'乙父项',executionStatus:'returned',updatedAt:1800},
  {id:'child-x',parentId:'parent-x',parentOriginDevice:'甲机',originDevice:'甲机',executorDevice:'甲机',title:'甲孤儿子项',executionStatus:'running',updatedAt:1700}
 ]
 const adapter={
  index:async()=>({fail:[],capabilities:['Codex'],rows:[]}),
  history:async()=>({revision:'v1',busy:false,direct:true,messages:[]}),
  options:async()=>({models:[],projects:[]}),
  runTurn:async()=>{}
 }
 const hub=await startTunnelHub(dir,adapter,async()=>({state:'ok',source:'test',complete:true,items:liveItems}))
 t.after(async()=>{try{await hub.close()}catch{};fs.rmSync(dir,{recursive:true,force:true})})

 const paired=await pairClient(hub.base,dir,{control:true,collab:true,artifacts:true})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+paired.access}

 // Publish 1 artifact ONLY for (甲机, col-shared)
 const sample=path.join(dir,'alpha-report.md')
 fs.writeFileSync(sample,'# Alpha report only\n')
 const aStore=createArtifactStore(dir)
 const artA=aStore.publishArtifact({pairId:paired.pairId,sourcePath:sample,collabId:'col-shared',originDevice:'甲机',project:'AgentHub'})
 aStore.close()

 // 1. /collab/list: 甲 has authorizedArtifactCount=1, 乙 MUST have 0!
 const listRes=await (await fetch(hub.base+'/collab/list',{method:'POST',headers:hdr,body:JSON.stringify({force:true})})).json()
 const itemA=listRes.items.find(x=>x.originDevice==='甲机'&&x.collabId==='col-shared')
 const itemB=listRes.items.find(x=>x.originDevice==='乙机'&&x.collabId==='col-shared')
 const childX=listRes.items.find(x=>x.collabId==='child-x')
 assert.ok(itemA&&itemB)
 assert.equal(itemA.authorizedArtifactCount,1,'origin A must see its 1 artifact')
 assert.equal(itemB.authorizedArtifactCount,0,'origin B MUST NOT inherit origin A artifact count')
 assert.equal(childX.resolvedParentId,'','child with parentOriginDevice=甲机 MUST NOT attach to 乙机 parent')
 assert.ok(childX.anomalies.includes('missing_parent'))

 // 2. /collab/detail: 甲 gets 1 artifact, 乙 gets 0 artifacts!
 const detA=await (await fetch(hub.base+'/collab/detail',{method:'POST',headers:hdr,body:JSON.stringify({ref:itemA.ref,collabId:itemA.collabId,originDevice:'甲机'})})).json()
 const detB=await (await fetch(hub.base+'/collab/detail',{method:'POST',headers:hdr,body:JSON.stringify({ref:itemB.ref,collabId:itemB.collabId,originDevice:'乙机'})})).json()
 assert.equal(detA.artifacts.length,1)
 assert.equal(detA.artifacts[0].artifactId,artA.artifactId)
 assert.equal(detB.artifacts.length,0,'origin B detail MUST NOT leak origin A artifact')

 // 3. Remove 甲 from exporter -> querying with 甲's ref or originDevice='甲机' MUST return 404 (NEVER returning 乙!)
 liveItems=liveItems.filter(x=>x.originDevice!=='甲机')
 const afterDelByRef=await fetch(hub.base+'/collab/detail',{method:'POST',headers:hdr,body:JSON.stringify({ref:itemA.ref,collabId:'col-shared',originDevice:'甲机',force:true})})
 assert.equal(afterDelByRef.status,404,'removed origin A ref must return 404, not fall back to origin B')
 const afterDelByKey=await fetch(hub.base+'/collab/detail',{method:'POST',headers:hdr,body:JSON.stringify({collabId:'col-shared',originDevice:'甲机',force:true})})
 assert.equal(afterDelByKey.status,404,'removed origin A composite key must return 404, not fall back to origin B')
})

test('v0.7.3 F08: missing assessmentOutputHash downgrades to unassessed in BOTH orchestration & artifact publish; rejected stays rejected',t=>{
 const dir=makeBaseDir('test-v073-f08-')
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))

 // 1. Orchestration: verified + valid outputHash + accepted=true WITHOUT assessmentOutputHash MUST downgrade!
 const {items}=normalizeCollabGraph([
  {id:'no-assess-hash',originDevice:'笔记本',executionStatus:'returned',fileStatus:'verified',outputHash:SHA_A,acceptanceStatus:'accepted',updatedAt:1000},
  {id:'with-assess-hash',originDevice:'笔记本',executionStatus:'returned',fileStatus:'verified',outputHash:SHA_A,assessmentOutputHash:SHA_A,acceptanceStatus:'accepted',updatedAt:900},
  {id:'explicit-reject',originDevice:'笔记本',executionStatus:'returned',fileStatus:'verified',outputHash:SHA_A,acceptanceStatus:'rejected',updatedAt:800}
 ])
 const byId=Object.fromEntries(items.map(x=>[x.collabId,x]))
 assert.equal(byId['no-assess-hash'].acceptanceStatus,'unassessed','missing assessmentOutputHash must NOT return accepted')
 assert.ok(byId['no-assess-hash'].anomalies.includes('missing_assessment_hash'))
 assert.equal(byId['with-assess-hash'].acceptanceStatus,'accepted')
 assert.equal(byId['explicit-reject'].acceptanceStatus,'rejected')

 // 2. Artifact store: publishArtifact with acceptanceStatus='accepted' WITHOUT matching assessmentOutputHash downgrades to unassessed!
 const fp=path.join(dir,'rep.md')
 fs.writeFileSync(fp,'# Verified report\n')
 const realSha=createHash('sha256').update(fs.readFileSync(fp)).digest('hex')
 const store=createArtifactStore(dir)
 const aNoHash=store.publishArtifact({pairId:'p1',sourcePath:fp,taskId:'t1',acceptanceStatus:'accepted'})
 const aWithHash=store.publishArtifact({pairId:'p1',sourcePath:fp,taskId:'t1',acceptanceStatus:'accepted',assessmentOutputHash:realSha})
 const aRej=store.publishArtifact({pairId:'p1',sourcePath:fp,taskId:'t1',acceptanceStatus:'rejected'})
 store.close()
 assert.equal(aNoHash.acceptanceStatus,'unassessed','artifact accepted without matching assessmentOutputHash must downgrade')
 assert.equal(aWithHash.acceptanceStatus,'accepted','artifact accepted with matching assessmentOutputHash succeeds')
 assert.equal(aRej.acceptanceStatus,'rejected','explicit rejected artifact stays rejected')
})

test('v0.7.3 F05: explicit stale originHost NEVER auto-matches another device sharing the same display name',()=>{
 const newOffice={host:'cf:new-office',name:'办公机',online:true,control:true,rows:[{id:'th-1',kind:'Codex'}]}
 const gpu={host:'cf:gpu',name:'GPU-box',online:true,control:true,rows:[]}

 const res=collabLib.resolveOriginTarget(
  {originHost:'cf:old-deleted-office',originDevice:'办公机',executorDevice:'GPU-box',threadId:'th-1',threadKind:'Codex'},
  gpu,[newOffice,gpu],{isOriginHost:false}
 )
 assert.equal(res.status,'origin_host_missing','stale explicit originHost must require manual confirmation, never auto-match by display name')
 assert.equal(res.target,null)

 // Legacy record without originHost still matches unique alias cleanly
 const legacy=collabLib.resolveOriginTarget(
  {originDevice:'办公机',executorDevice:'GPU-box',threadId:'th-1',threadKind:'Codex'},
  gpu,[newOffice,gpu],{isOriginHost:false}
 )
 assert.equal(legacy.status,'ready')
 assert.equal(legacy.target.host,'cf:new-office')
})

test('v0.7.3 F09: artifact-cli link-collab registers verifiable origin/thread/project link & unattributed project hiding explains count',async t=>{
 const dir=makeBaseDir('test-v073-f09-')
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 save(path.join(dir,'paired.json'),{pairId:'pair-f09',hash:'x'.repeat(64),collab:true,artifacts:true,allowedProjects:['AgentHub']})

 const out=JSON.parse(execFileSync(process.execPath,[
  CLI,'link-collab','--collabId','ao-new-1','--originDevice','laptop','--originHost','cf:lap',
  '--threadId','th-codex-99','--kind','Codex','--project','AgentHub'
 ],{env:{...process.env,AGENTHUB_HOME:dir},encoding:'utf8'}).trim())
 assert.equal(out.ok,true)

 const bridge=createOrchestrationBridge({
  dir,deviceName:'laptop',
  exporter:async()=>({
   state:'ok',source:'agentctl-tasks',complete:true,
   items:[
    {id:'ao-new-1',originDevice:'laptop',executorDevice:'office',executionStatus:'returned',fileStatus:'verified',outputHash:SHA_A,updatedAt:2000},
    {id:'ao-old-unlinked',originDevice:'laptop',executorDevice:'gpu-box',executionStatus:'returned',fileStatus:'verified',outputHash:SHA_A,updatedAt:1000}
   ]
  })
 })
 const list=await bridge.listForPair({pairId:'pair-f09',allowedProjects:['AgentHub'],force:true})
 assert.equal(list.items.length,1,'linked item with AgentHub project passes project scope')
 assert.equal(list.items[0].threadId,'th-codex-99')
 assert.equal(list.items[0].originHost,'cf:lap')
 assert.equal(list.hiddenUnattributed,1,'old unattributed item must be counted in hiddenUnattributed')
 assert.ok(list.note.includes('1 条未标注项目'),'note must transparently explain hidden unattributed records')
})

test('v0.7.3 Real-Device Tool Parsing, F11 Resilient Watch & S01 Shared Pagination Parity',()=>{
 // 1. History parser contracts for Pi (toolName/input/toolCallId/durationMs) & Codex (custom_tool_call/function_call)
 const histSrc=fs.readFileSync(path.join(ROOT,'desktop','history.mjs'),'utf8')
 assert.ok(histSrc.includes('c.toolName||c.name||res?.name'),'piRead must read c.toolName before falling back')
 assert.ok(histSrc.includes('c.input??c.arguments??c.args'),'piRead must read c.input for Pi tool details')
 assert.ok(histSrc.includes('c.toolCallId||c.id'),'piRead must match toolResult by c.toolCallId')
 assert.ok(histSrc.includes('res.durationMs>0?res.durationMs'),'piRead must prefer toolResult.durationMs')
 assert.ok(histSrc.includes("p.type==='custom_tool_call'"),'codexRead must parse custom_tool_call records')

 // 2. F11 resilient watch & deep-link contracts in TaskSyncService.java & Main.java
 const svcJava=fs.readFileSync(path.join(ROOT,'android','src','TaskSyncService.java'),'utf8')
 assert.ok(svcJava.includes('collabActiveByRef'),'TaskSyncService must retain per-ref active state across transient poll errors')
 assert.ok(svcJava.includes('"returned".equals(execSt) && "not_collected".equals(fileSt)'),'returned+not_collected must stay active until collected/verified')
 assert.ok(svcJava.includes('code == 404 || code >= 500 || res.has("error")'),'404/5xx must retain last known state without auto-unwatching')
 assert.ok(svcJava.includes('open.putExtra("dl_collabRef", collabRef);'),'collab notifications must carry exact dl_collabRef')

 const mainJava=fs.readFileSync(path.join(ROOT,'android','src','Main.java'),'utf8')
 assert.ok(mainJava.includes('web.setFocusableInTouchMode(true);'),'Main.java must enable touch focus on WebView for reliable IME input')
 assert.ok(mainJava.includes('intent.getStringExtra("dl_collabRef")'),'Main.java must forward dl_collabRef to WebView openDeepLink')

 // 3. S01: JS & Java pagination parity (both use 30-page verify guard & preserve next cursors) + shared page-21/truncation/gen-change fixture
 assert.ok(svcJava.includes('guard < 30 && !stopped && !destroyed'),'Java verify pagination guard must match JS 30-page guard')
 assert.ok(svcJava.includes('.put("verifyNextCursor",'),'Java must preserve remaining verifyNextCursor in forwarded meta')

 // Simulate 25 pages of 50 items (1250 items -> crosses page 21 cleanly) + mid-flight terminal delta + generation change
 const now=Date.now()
 const page1=Array.from({length:50},(_,i)=>({interactionId:`v-${i+1}`,status:'verify',version:1,createdAt:now-i}))
 const extraPages=Array.from({length:24},(_,p)=>({
  items:Array.from({length:50},(_,i)=>{
   const idx=(p+1)*50+i+1
   return {interactionId:`v-${idx}`,status:'verify',version:1,createdAt:now-idx}
  })
 }))
 const merged25=taskSyncLib.reconcileSnapshotInteractions({
  initialPending:[{interactionId:'p-1',status:'pending',version:1,createdAt:now,expiresAt:now+60000}],
  initialVerify:page1,
  extraPages,
  bufferedEvents:[
   {generation:'g1',cursor:101,payload:{interaction:{interactionId:'p-1',status:'answered',version:2}}},
   {generation:'g2',cursor:5,payload:{interaction:{interactionId:'p-other-gen',status:'pending',version:1,expiresAt:now+60000}}}
  ],
  snapshotGeneration:'g1',
  snapshotCursor:100,
  now
 })
 assert.equal(merged25.pendingCount,0,'answered delta at cursor 101 must suppress p-1')
 assert.equal(merged25.verifyCount,1250,'all 25 pages (crossing page 21!) must reconcile with zero loss')
 assert.ok(!merged25.interactions.some(x=>x.interactionId==='p-other-gen'),'events from different generation must be ignored')
})
