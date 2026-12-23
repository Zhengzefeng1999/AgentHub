import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {mkdtempSync} from 'node:fs'
import {createHash,randomUUID} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {DatabaseSync} from 'node:sqlite'
import {setTimeout as delay} from 'node:timers/promises'
import {makeCore,save,token} from '../desktop/hub.mjs'
import {digest,stageWorkspaceFiles,cleanupWorkspaceCopies,cleanupOrphanedWorkspaceCopies} from '../desktop/history.mjs'
import {buildCodexServerRequestHandler,buildAcpPermissionHandler,summarizeAcpInput} from '../desktop/direct.mjs'
import {harnessFeatures} from '../desktop/harnesses.mjs'
import {ACTIVE_TASK_STATUSES,createLedger} from '../desktop/ledger.mjs'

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

test('Repro 1 (R2): Adapter-level long path, generic file reason, ACP long location & legacy summary missing allowMobileApprove are all blocked',async t=>{
 const dir=makeBaseDir('test-r2-v062-')
 const decisions=[]
 let currentScenario=null
 const adapter={
  index:async()=>({fail:[],capabilities:['Codex','OpenCode'],rows:[
   {id:'t1',key:'k1',kind:'Codex',title:'R2测试',time:Date.now(),direct:true,workspace:'ws'}
  ]}),
  history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}),
  runTurn:async({onInteraction,allowApprove},emit,onBound)=>{
   onBound({id:'t1',kind:'Codex',title:'R2测试',time:Date.now(),direct:true,workspace:'ws'})
   if(currentScenario==='long_path'){
    const handler=buildCodexServerRequestHandler({allowApprove,onInteraction,emit,cwd:'D:\\ws'})
    const longPath='src/'+'deep_nested_segment_'.repeat(9)+'target.ts'
    assert.ok(longPath.length>180)
    decisions.push(await handler('item/fileChange/requestApproval',{files:[longPath],reason:'update file'}))
   }else if(currentScenario==='generic_reason'){
    const handler=buildCodexServerRequestHandler({allowApprove,onInteraction,emit,cwd:'D:\\ws'})
    decisions.push(await handler('item/fileChange/requestApproval',{files:[],reason:'refactor project files'}))
   }else if(currentScenario==='short_path'){
    const handler=buildCodexServerRequestHandler({allowApprove,onInteraction,emit,cwd:'D:\\ws'})
    decisions.push(await handler('item/fileChange/requestApproval',{files:['src/app.ts'],reason:'fix typo'}))
   }else if(currentScenario==='acp_long_loc'){
    const handler=buildAcpPermissionHandler({allowApprove,onInteraction,emit,label:'OpenCode',cwd:'D:\\ws'})
    const longLoc='packages/'+'very_long_directory_name_'.repeat(8)+'index.js'
    decisions.push(await handler('session/request_permission',{
     toolCall:{title:'edit',locations:[{path:longLoc}]},
     options:[{optionId:'once',name:'Allow once',kind:'allow_once'},{optionId:'rej',name:'Reject',kind:'reject_once'}]
    }))
   }else if(currentScenario==='legacy_no_flag'){
    decisions.push(await onInteraction({
     type:'approval_command',
     title:'旧摘要',
     summary:{command:'echo legacy'}
    }))
   }
  }
 }
 const hub=await startTunnelHub(dir,adapter)
 t.after(async()=>{await hub.close();fs.rmSync(dir,{recursive:true,force:true})})

 const {access}=await pairClient(hub.base,dir,{control:true,approve:true})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
 const post=async(ep,body={})=>{
  const r=await fetch(hub.base+ep,{method:'POST',headers:hdr,body:JSON.stringify(body)})
  return {status:r.status,body:await r.json()}
 }

 // 1) 185+ char single file path -> truncated=true, allowMobileApprove=false -> 409 confirmOnDesktop; decline still works
 currentScenario='long_path'
 await post('/send',{id:'t1',revision:'v1',text:'case 1',clientRequestId:randomUUID()})
 await delay(60)
 let inter=(await post('/tasks/snapshot')).body.interactions[0]
 assert.equal(inter.summary.truncated,true,'single long path MUST set truncated=true')
 assert.equal(inter.summary.allowMobileApprove,false)
 let bad=await post('/interactions/resolve',{interactionId:inter.interactionId,taskId:inter.taskId,expectedVersion:inter.version,action:'approve',clientActionId:randomUUID()})
 assert.equal(bad.status,409)
 assert.equal(bad.body.error,'confirmOnDesktop')
 let dec=await post('/interactions/resolve',{interactionId:inter.interactionId,taskId:inter.taskId,expectedVersion:inter.version,action:'decline',clientActionId:randomUUID()})
 assert.equal(dec.status,200)
 await delay(60)
 assert.equal(decisions.at(-1).result.decision,'decline')

 // 2) Generic reason with 0 files -> scopeUnclear=true, allowMobileApprove=false -> 409 confirmOnDesktop
 currentScenario='generic_reason'
 await post('/send',{id:'t1',revision:'v1',text:'case 2',clientRequestId:randomUUID()})
 await delay(60)
 inter=(await post('/tasks/snapshot')).body.interactions[0]
 assert.equal(inter.summary.scopeUnclear,true,'0 files + generic reason MUST set scopeUnclear=true')
 assert.equal(inter.summary.allowMobileApprove,false)
 bad=await post('/interactions/resolve',{interactionId:inter.interactionId,taskId:inter.taskId,expectedVersion:inter.version,action:'approve',clientActionId:randomUUID()})
 assert.equal(bad.status,409)
 assert.equal(bad.body.error,'confirmOnDesktop')
 await post('/interactions/resolve',{interactionId:inter.interactionId,taskId:inter.taskId,expectedVersion:inter.version,action:'decline',clientActionId:randomUUID()})
 await delay(60)
 assert.equal(decisions.at(-1).result.decision,'decline')

 // 3) Complete short path -> allowMobileApprove=true -> approve succeeds and tool receives accept
 currentScenario='short_path'
 await post('/send',{id:'t1',revision:'v1',text:'case 3',clientRequestId:randomUUID()})
 await delay(60)
 inter=(await post('/tasks/snapshot')).body.interactions[0]
 assert.equal(inter.summary.truncated,false)
 assert.equal(inter.summary.scopeUnclear,false)
 assert.equal(inter.summary.allowMobileApprove,true)
 let ok=await post('/interactions/resolve',{interactionId:inter.interactionId,taskId:inter.taskId,expectedVersion:inter.version,action:'approve',clientActionId:randomUUID()})
 assert.equal(ok.status,200)
 await delay(60)
 assert.equal(decisions.at(-1).result.decision,'accept')

 // 4) ACP long location -> truncated=true -> 409 confirmOnDesktop
 currentScenario='acp_long_loc'
 await post('/send',{id:'t1',revision:'v1',text:'case 4',clientRequestId:randomUUID()})
 await delay(60)
 inter=(await post('/tasks/snapshot')).body.interactions[0]
 assert.equal(inter.summary.truncated,true)
 assert.equal(inter.summary.allowMobileApprove,false)
 bad=await post('/interactions/resolve',{interactionId:inter.interactionId,taskId:inter.taskId,expectedVersion:inter.version,action:'approve',clientActionId:randomUUID()})
 assert.equal(bad.status,409)
 await post('/interactions/resolve',{interactionId:inter.interactionId,taskId:inter.taskId,expectedVersion:inter.version,action:'decline',clientActionId:randomUUID()})
 await delay(60)
 assert.equal(decisions.at(-1).result.outcome.optionId,'rej')

 // 5) Legacy summary missing allowMobileApprove -> conservatively blocked (409 confirmOnDesktop)
 currentScenario='legacy_no_flag'
 await post('/send',{id:'t1',revision:'v1',text:'case 5',clientRequestId:randomUUID()})
 await delay(60)
 inter=(await post('/tasks/snapshot')).body.interactions[0]
 bad=await post('/interactions/resolve',{interactionId:inter.interactionId,taskId:inter.taskId,expectedVersion:inter.version,action:'approve',clientActionId:randomUUID()})
 assert.equal(bad.status,409)
 assert.equal(bad.body.error,'confirmOnDesktop')
 await post('/interactions/resolve',{interactionId:inter.interactionId,taskId:inter.taskId,expectedVersion:inter.version,action:'decline',clientActionId:randomUUID()})
 await delay(60)
})

test('Repro 3 (R3): /tasks/lookup reports inFlight=true while /send is still reading slow history',async t=>{
 const dir=makeBaseDir('test-r3-inflight-')
 let releaseHistory=null
 let runsStarted=0
 const adapter={
  index:async()=>({fail:[],capabilities:['Codex'],rows:[
   {id:'t1',key:'k1',kind:'Codex',title:'慢索引会话',time:Date.now(),direct:true,workspace:'ws'}
  ]}),
  history:async()=>{
   await new Promise(r=>{releaseHistory=r})
   return {revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}
  },
  runTurn:async(args,emit,onBound)=>{
   runsStarted++
   onBound({id:'t1',kind:'Codex',title:'慢索引会话',time:Date.now(),direct:true,workspace:'ws'})
  }
 }
 const hub=await startTunnelHub(dir,adapter)
 t.after(async()=>{await hub.close();fs.rmSync(dir,{recursive:true,force:true})})

 const {access}=await pairClient(hub.base,dir,{control:true})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
 const cid=randomUUID()
 const sendPromise=fetch(hub.base+'/send',{
  method:'POST',headers:hdr,body:JSON.stringify({id:'t1',revision:'v1',text:'slow send',clientRequestId:cid})
 })
 await delay(50)
 // Lookup while history() is still blocked -> MUST return found:true, inFlight:true!
 const lk1=await (await fetch(hub.base+'/tasks/lookup',{
  method:'POST',headers:hdr,body:JSON.stringify({clientRequestId:cid})
 })).json()
 assert.equal(lk1.found,true,'lookup during slow history must NOT return found=false')
 assert.equal(lk1.inFlight,true)
 assert.equal(lk1.pending.status,'accepted')

 // Release slow history and confirm send finishes cleanly once
 releaseHistory()
 const sendRes=await sendPromise
 assert.equal(sendRes.status,200)
 await delay(60)
 assert.equal(runsStarted,1)

 const lk2=await (await fetch(hub.base+'/tasks/lookup',{
  method:'POST',headers:hdr,body:JSON.stringify({clientRequestId:cid})
 })).json()
 assert.equal(lk2.found,true)
 assert.equal(lk2.inFlight,false)
 assert.ok(lk2.task)
})

test('Repro 4 (A3): Mid-batch workspace copy failure rolls back earlier copies, protects existing files & retains failed deletions',async t=>{
 const dir=makeBaseDir('test-a3-v062-')
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const wsDir=path.join(dir,'ws')
 fs.mkdirSync(wsDir,{recursive:true})
 const src1=path.join(dir,'src1.txt')
 fs.writeFileSync(src1,'doc-one-content','utf8')
 const sha1=createHash('sha256').update('doc-one-content').digest('hex')

 // Case 1: Second source file missing -> ENOENT must roll back first copied file & leave 0 manifest entries
 assert.throws(()=>{
  stageWorkspaceFiles(wsDir,[
   {uploadId:'aaaa1111bbbb',filename:'doc1.txt',filePath:src1,sha256:sha1,isImage:false},
   {uploadId:'cccc2222dddd',filename:'missing.txt',filePath:path.join(dir,'does-not-exist.txt'),sha256:'0'.repeat(64),isImage:false}
  ],dir)
 })
 const attDir=path.join(wsDir,'.agenthub-attachments')
 assert.equal(fs.existsSync(attDir),false,'rollback must remove earlier copy and empty .agenthub-attachments dir')
 const manifestPath=path.join(dir,'workspace-attachments.json')
 const manifest=fs.existsSync(manifestPath)?JSON.parse(fs.readFileSync(manifestPath,'utf8')):[]
 assert.equal(manifest.length,0,'manifest must be empty after rollback')

 // Case 2: Existing file with same name in .agenthub-attachments must NOT be overwritten
 fs.mkdirSync(attDir,{recursive:true})
 const preExisting=path.join(attDir,'aaaa1111-doc1.txt')
 fs.writeFileSync(preExisting,'USER-ORIGINAL-DATA','utf8')
 const {staged,created}=stageWorkspaceFiles(wsDir,[
  {uploadId:'aaaa1111bbbb',filename:'doc1.txt',filePath:src1,sha256:sha1,isImage:false}
 ],dir)
 assert.equal(fs.readFileSync(preExisting,'utf8'),'USER-ORIGINAL-DATA','existing file must never be overwritten')
 assert.notEqual(staged[0].workspacePath,preExisting)
 cleanupWorkspaceCopies(created,dir)
 assert.equal(fs.existsSync(staged[0].workspacePath),false)
 assert.equal(fs.readFileSync(preExisting,'utf8'),'USER-ORIGINAL-DATA')

 // Case 3: Orphan cleanup removes persisted copies cleanly
 const st2=stageWorkspaceFiles(wsDir,[
  {uploadId:'eeee3333ffff',filename:'doc2.txt',filePath:src1,sha256:sha1,isImage:false}
 ],dir)
 assert.equal(fs.existsSync(st2.created[0].path),true)
 cleanupOrphanedWorkspaceCopies(dir)
 assert.equal(fs.existsSync(st2.created[0].path),false)
})

test('N1: ACP approval parameters with nested password/secret/token NEVER enter snapshot, SSE replay, or SQLite; boot migration scrubs legacy rows',async t=>{
 const dir=makeBaseDir('test-n1-v062-')
 const pw='SYNTH-PASS-884422'
 const tok='SYNTH-BEARER-991100'
 const adapter={
  index:async()=>({fail:[],capabilities:['OpenCode'],rows:[
   {id:'t1',key:'k1',kind:'OpenCode',title:'ACP敏感参数测试',time:Date.now(),direct:true,workspace:'ws'}
  ]}),
  history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}),
  runTurn:async({onInteraction,allowApprove},emit,onBound)=>{
   onBound({id:'t1',kind:'OpenCode',title:'ACP敏感参数测试',time:Date.now(),direct:true,workspace:'ws'})
   const handler=buildAcpPermissionHandler({allowApprove,onInteraction,emit,label:'OpenCode',cwd:'D:\\ws'})
   await handler('session/request_permission',{
    toolCall:{
     title:'http_request',
     rawInput:{
      command:'curl https://api.example.test/v1',
      auth:{password:pw,nested:{apiKey:tok}},
      headers:{Authorization:`Bearer ${tok}`},
      unknownOpaque:'opaque-value'
     }
    },
    options:[{optionId:'once',name:'Allow once',kind:'allow_once'},{optionId:'rej',name:'Reject',kind:'reject_once'}]
   })
  }
 }
 const hub=await startTunnelHub(dir,adapter)
 t.after(async()=>{try{await hub.close()}catch{};fs.rmSync(dir,{recursive:true,force:true})})

 const {access}=await pairClient(hub.base,dir,{control:true,approve:true})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
 await fetch(hub.base+'/send',{method:'POST',headers:hdr,body:JSON.stringify({id:'t1',revision:'v1',text:'run acp',clientRequestId:randomUUID()})})
 await delay(60)

 const snap=await (await fetch(hub.base+'/tasks/snapshot',{method:'POST',headers:hdr,body:'{}'})).json()
 const snapStr=JSON.stringify(snap)
 assert.equal(snapStr.includes(pw),false,'snapshot leaked ACP password')
 assert.equal(snapStr.includes(tok),false,'snapshot leaked ACP token')
 const inter=snap.interactions[0]
 assert.equal(inter.summary.allowMobileApprove,false,'omitted sensitive/unknown ACP params must require desktop confirmation')

 // Decline and check SSE replay
 await fetch(hub.base+'/interactions/resolve',{
  method:'POST',headers:hdr,
  body:JSON.stringify({interactionId:inter.interactionId,taskId:inter.taskId,expectedVersion:inter.version,action:'decline',clientActionId:randomUUID()})
 })
 await delay(60)
 const ac=new AbortController()
 setTimeout(()=>ac.abort(),250)
 let evRaw=''
 try{
  const r=await fetch(hub.base+'/tasks/events',{method:'POST',headers:hdr,body:JSON.stringify({generation:snap.generation,afterCursor:0}),signal:ac.signal})
  evRaw=await r.text()
 }catch{}
 assert.equal(evRaw.includes(pw),false,'SSE replay leaked ACP password')
 assert.equal(evRaw.includes(tok),false,'SSE replay leaked ACP token')

 await hub.close()

 // Inspect SQLite directly
 const db=new DatabaseSync(path.join(dir,'tasks.sqlite'))
 assert.equal(db.prepare('SELECT COUNT(*) AS c FROM interactions WHERE summary_json LIKE ?').get(`%${pw}%`).c,0)
 assert.equal(db.prepare('SELECT COUNT(*) AS c FROM task_events WHERE payload LIKE ?').get(`%${pw}%`).c,0)
 assert.equal(db.prepare('SELECT COUNT(*) AS c FROM interactions WHERE summary_json LIKE ?').get(`%${tok}%`).c,0)
 assert.equal(db.prepare('SELECT COUNT(*) AS c FROM task_events WHERE payload LIKE ?').get(`%${tok}%`).c,0)

 // Verify boot migration scrubs legacy rows containing JSON password strings
 db.prepare('UPDATE interactions SET summary_json=? WHERE interaction_id=?')
  .run(JSON.stringify({reason:'{"password":"LEGACY-PW-333"}',allowMobileApprove:false}),inter.interactionId)
 db.close()
 const l2=createLedger(dir)
 l2.close()
 const db2=new DatabaseSync(path.join(dir,'tasks.sqlite'))
 assert.equal(db2.prepare("SELECT COUNT(*) AS c FROM interactions WHERE summary_json LIKE '%LEGACY-PW-333%'").get().c,0)
 db2.close()

 // Direct summarizeAcpInput check on URL with embedded credentials
 const urlRes=summarizeAcpInput({url:'https://user:TOPSECRET@example.com/api?token=XYZ999&q=ok'})
 assert.equal(urlRes.text.includes('TOPSECRET'),false)
 assert.equal(urlRes.text.includes('XYZ999'),false)
 assert.equal(urlRes.omittedSensitive,true)
})

test('Spec 5 (A5) & Standards 3: Per-device unprobed capabilities default to unverified; active status contract matches across all 3 runtimes',()=>{
 const prevHome=process.env.AGENTHUB_HOME
 const tmp=mkdtempSync(path.join(prevHome,'test-cap-'))
 try{
  process.env.AGENTHUB_HOME=tmp
  // Without capabilities.json, NO built-in harness may fabricate hardcoded verified timestamps!
  for(const h of [
   {id:'Codex',protocol:'codex'},
   {id:'Pi',protocol:'pi'},
   {id:'Antigravity',protocol:'antigravity'},
   {id:'OpenCode',protocol:'opencode'},
   {id:'CustomACP',protocol:'acp'}
  ]){
   const f=harnessFeatures(h)
   assert.equal(f.probedAt,null,`${h.id} must not hardcode probedAt without local capabilities.json`)
   assert.notEqual(f.images,'verified',`${h.id} images must not claim verified without local probe`)
   assert.notEqual(f.approvals,'verified',`${h.id} approvals must not claim verified without local probe`)
  }
  // With per-device capabilities.json, recorded verified fields + toolVersion + model are honored
  fs.writeFileSync(path.join(tmp,'capabilities.json'),JSON.stringify({
   Codex:{images:'verified',files:'unverified',probedAt:'2026-12-23T10:00:00Z',toolVersion:'codex-0.1',model:'gpt-5',source:'local-e2e'}
  }),'utf8')
  const probed=harnessFeatures({id:'Codex',protocol:'codex'},{currentToolVersion:'codex-0.1'})
  assert.equal(probed.images,'verified')
  assert.equal(probed.files,'unverified')
  assert.equal(probed.toolVersion,'codex-0.1')
  assert.equal(probed.model,'gpt-5')
 }finally{
  process.env.AGENTHUB_HOME=prevHome
  fs.rmSync(tmp,{recursive:true,force:true})
 }

 // Standards 3: Verify active task statuses match exactly across ledger.mjs, hub.js, and TaskSyncService.java
 const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
 const hubJs=fs.readFileSync(path.join(root,'android/assets/hub.js'),'utf8')
 const syncJava=fs.readFileSync(path.join(root,'android/src/TaskSyncService.java'),'utf8')
 for(const st of ACTIVE_TASK_STATUSES){
  assert.ok(hubJs.includes(`'${st}'`),`hub.js missing active status ${st}`)
  assert.ok(syncJava.includes(`"${st}"`),`TaskSyncService.java missing active status ${st}`)
 }
})
