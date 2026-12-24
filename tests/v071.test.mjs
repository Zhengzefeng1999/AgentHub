import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {mkdtempSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {makeHub,save,token} from '../desktop/hub.mjs'
import {digest} from '../desktop/history.mjs'
import {createArtifactStore} from '../desktop/artifacts.mjs'

const ROOT=path.resolve(import.meta.dirname,'..')
const CLI=path.join(ROOT,'desktop','artifact-cli.mjs')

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

function runCli(args,home){
 const out=execFileSync(process.execPath,[CLI,...args],{
  env:{...process.env,AGENTHUB_HOME:home},
  encoding:'utf8',
  stdio:['ignore','pipe','pipe']
 })
 return JSON.parse(out.trim())
}

function runCliFail(args,home){
 try{
  execFileSync(process.execPath,[CLI,...args],{
   env:{...process.env,AGENTHUB_HOME:home},
   encoding:'utf8',
   stdio:['ignore','pipe','pipe']
  })
  assert.fail('expected artifact-cli to fail for args: '+args.join(' '))
 }catch(e){
  const raw=(e.stderr||e.stdout||'').toString().trim().split(/\r?\n/).filter(l=>l.trim().startsWith('{')).pop()||'{}'
  return JSON.parse(raw)
 }
}

test('v0.7.1 F03: strict task binding via artifact-cli, project scope rejects empty project, rebind repairs legacy record, ordinary task works when collab=false',async t=>{
 const dir=makeBaseDir('test-v071-f03-')
 const adapter={
  index:async()=>({fail:[],capabilities:['Codex'],rows:[
   {id:'th-a',key:'ka',kind:'Codex',title:'主会话 A',time:Date.now(),direct:true,workspace:'AgentHub',projectId:'p1'},
   {id:'th-b',key:'kb',kind:'Codex',title:'会话 B',time:Date.now(),direct:true,workspace:'AgentHub',projectId:'p1'}
  ]}),
  history:async()=>({revision:'rev-1',busy:false,direct:true,workspace:'AgentHub',messages:[]}),
  options:async()=>({models:[{id:'m1',name:'M1',levels:['high'],defaultLevel:'high',default:true}],projects:[{id:'p1',name:'AgentHub'}]}),
  runTurn:async(args,emit,onBound)=>{
   onBound(args.row)
   emit('delta','ok')
  }
 }
 const hub=await startTunnelHub(dir,adapter)
 t.after(async()=>{try{await hub.close()}catch{};fs.rmSync(dir,{recursive:true,force:true})})

 // Pair with collab=false, artifacts=true, allowedProjects=['AgentHub']
 const paired=await pairClient(hub.base,dir,{control:true,collab:false,artifacts:true,allowedProjects:['AgentHub']})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+paired.access}

 // Create two real tasks in tasks.sqlite via /list + /send
 await fetch(hub.base+'/list',{method:'POST',headers:hdr,body:'{}'})
 const s1=await (await fetch(hub.base+'/send',{method:'POST',headers:hdr,body:JSON.stringify({id:'th-a',revision:'rev-1',text:'任务A',clientRequestId:'req_v071_f03_task_a_001'})})).json()
 const s2=await (await fetch(hub.base+'/send',{method:'POST',headers:hdr,body:JSON.stringify({id:'th-b',revision:'rev-1',text:'任务B',clientRequestId:'req_v071_f03_task_b_002'})})).json()
 assert.ok(s1.runId&&s2.runId,`expected runIds, got s1=${JSON.stringify(s1)} s2=${JSON.stringify(s2)}`)

 // 1. CLI `tasks` lists real paired tasks & scope
 const cliTasks=runCli(['tasks'],dir)
 assert.equal(cliTasks.ok,true)
 assert.equal(cliTasks.pairId,paired.pairId)
 assert.equal(cliTasks.artifactsAllowed,true)
 assert.deepEqual(cliTasks.allowedProjects,['AgentHub'])
 assert.ok(cliTasks.tasks.some(x=>x.taskId===s1.runId&&x.workspace==='AgentHub'))

 const sampleFile=path.join(dir,'report.md')
 fs.writeFileSync(sampleFile,'# F03 验收交付物\n\n通过任务绑定返回。\n')

 // 2. CLI `--strict` MUST reject unbound publish & unknown taskId
 const failUnbound=runCliFail(['publish','--file',sampleFile,'--strict'],dir)
 assert.equal(failUnbound.error,'bindingRequired')
 const failUnknown=runCliFail(['publish','--file',sampleFile,'--taskId','tsk_not_exist','--strict'],dir)
 assert.equal(failUnknown.error,'unknownTask')

 // 3. CLI `--strict --taskId <s1.runId>` binds task & inherits project='AgentHub'
 const pub=runCli(['publish','--file',sampleFile,'--taskId',s1.runId,'--strict'],dir)
 assert.equal(pub.ok,true)
 assert.equal(pub.artifact.taskId,s1.runId)
 assert.equal(pub.artifact.project,'AgentHub')

 // 4. Task A sees its artifact even though collab=false!
 const listA=await (await fetch(hub.base+'/artifacts/list',{method:'POST',headers:hdr,body:JSON.stringify({taskId:s1.runId})})).json()
 assert.equal(listA.items.length,1)
 assert.equal(listA.items[0].artifactId,pub.artifact.artifactId)

 // 5. Task B MUST NOT see Task A's artifact, and direct /artifacts/preview & /artifacts/verify with wrong taskId return 403!
 const listB=await (await fetch(hub.base+'/artifacts/list',{method:'POST',headers:hdr,body:JSON.stringify({taskId:s2.runId})})).json()
 assert.equal(listB.items.length,0)
 const prevWrongScope=await fetch(hub.base+'/artifacts/preview',{method:'POST',headers:hdr,body:JSON.stringify({artifactId:pub.artifact.artifactId,taskId:s2.runId})})
 assert.equal(prevWrongScope.status,403)
 const verWrongScope=await fetch(hub.base+'/artifacts/verify',{method:'POST',headers:hdr,body:JSON.stringify({artifactId:pub.artifact.artifactId,taskId:s2.runId})})
 assert.equal(verWrongScope.status,403)

 // 6. Unattributed legacy artifact (project='') MUST be rejected when allowedProjects=['AgentHub']
 const aStore=createArtifactStore(dir)
 const legacy=aStore.publishArtifact({pairId:paired.pairId,sourcePath:sampleFile,taskId:'',collabId:'',project:'',displayName:'legacy-empty-proj.md'})
 aStore.close()
 const listAll=await (await fetch(hub.base+'/artifacts/list',{method:'POST',headers:hdr,body:JSON.stringify({})})).json()
 assert.ok(!listAll.items.some(x=>x.artifactId===legacy.artifactId),'empty project must be filtered out when allowedProjects is configured')
 const prevLegacy=await fetch(hub.base+'/artifacts/preview',{method:'POST',headers:hdr,body:JSON.stringify({artifactId:legacy.artifactId})})
 assert.equal(prevLegacy.status,403)
 const verifyLegacy=await fetch(hub.base+'/artifacts/verify',{method:'POST',headers:hdr,body:JSON.stringify({artifactId:legacy.artifactId})})
 assert.equal(verifyLegacy.status,403)

 // 7. CLI `rebind` binds legacy artifact to Task B + project='AgentHub', making it visible to Task B only
 const rebound=runCli(['rebind','--artifactId',legacy.artifactId,'--taskId',s2.runId],dir)
 assert.equal(rebound.ok,true)
 assert.equal(rebound.artifact.taskId,s2.runId)
 assert.equal(rebound.artifact.project,'AgentHub')
 const listBAfter=await (await fetch(hub.base+'/artifacts/list',{method:'POST',headers:hdr,body:JSON.stringify({taskId:s2.runId})})).json()
 assert.equal(listBAfter.items.length,1)
 assert.equal(listBAfter.items[0].artifactId,legacy.artifactId)
})

test('v0.7.1 F04: /artifacts/verify live authorization, revoke-pair blob cleanup & external paired.json deletion cleanup',async t=>{
 const dir=makeBaseDir('test-v071-f04-')
 const adapter={
  index:async()=>({fail:[],capabilities:['Codex'],rows:[
   {id:'th-1',key:'k1',kind:'Codex',title:'主会话',time:Date.now(),direct:true,workspace:'AgentHub',projectId:'p1'}
  ]}),
  history:async()=>({revision:'rev-1',busy:false,direct:true,workspace:'AgentHub',messages:[]}),
  options:async()=>({models:[],projects:[{id:'p1',name:'AgentHub'}]}),
  runTurn:async(args,emit,onBound)=>{onBound(args.row);emit('delta','ok')}
 }
 const hub=await startTunnelHub(dir,adapter)
 t.after(async()=>{try{await hub.close()}catch{};fs.rmSync(dir,{recursive:true,force:true})})

 const paired=await pairClient(hub.base,dir,{control:true,collab:false,artifacts:true,allowedProjects:['AgentHub']})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+paired.access}
 await fetch(hub.base+'/list',{method:'POST',headers:hdr,body:'{}'})
 const s1=await (await fetch(hub.base+'/send',{method:'POST',headers:hdr,body:JSON.stringify({id:'th-1',revision:'rev-1',text:'生成产物',clientRequestId:'req_v071_f04_task_001'})})).json()
 assert.ok(s1.runId,`expected runId, got ${JSON.stringify(s1)}`)

 const sampleFile=path.join(dir,'deliverable.txt')
 fs.writeFileSync(sampleFile,'sensitive report body v1\n')
 const pub=runCli(['publish','--file',sampleFile,'--taskId',s1.runId,'--strict'],dir)
 const art=pub.artifact

 // 1. Live /artifacts/verify succeeds with matching version & sha256
 const okRes=await fetch(hub.base+'/artifacts/verify',{method:'POST',headers:hdr,body:JSON.stringify({
  artifactId:art.artifactId,expectedVersion:art.version,expectedSha256:art.sha256,taskId:s1.runId
 })})
 assert.equal(okRes.status,200)
 const okBody=await okRes.json()
 assert.equal(okBody.ok,true)

 // 2. Version / SHA-256 mismatch returns 409
 const badVer=await fetch(hub.base+'/artifacts/verify',{method:'POST',headers:hdr,body:JSON.stringify({
  artifactId:art.artifactId,expectedVersion:999,expectedSha256:art.sha256,taskId:s1.runId
 })})
 assert.equal(badVer.status,409)
 const badSha=await fetch(hub.base+'/artifacts/verify',{method:'POST',headers:hdr,body:JSON.stringify({
  artifactId:art.artifactId,expectedVersion:art.version,expectedSha256:'0'.repeat(64),taskId:s1.runId
 })})
 assert.equal(badSha.status,409)

 // 3. Turning off artifacts permission immediately fails /artifacts/verify with 403
 const pairedPath=path.join(dir,'paired.json')
 const pObj=JSON.parse(fs.readFileSync(pairedPath,'utf8'))
 pObj.artifacts=false
 save(pairedPath,pObj)
 const disabledRes=await fetch(hub.base+'/artifacts/verify',{method:'POST',headers:hdr,body:JSON.stringify({
  artifactId:art.artifactId,expectedVersion:art.version,expectedSha256:art.sha256,taskId:s1.runId
 })})
 assert.equal(disabledRes.status,403)
 assert.equal((await disabledRes.json()).error,'artifactsDisabled')

 // Re-enable artifacts, verify works again, then revoke artifact via CLI -> verify returns 403
 pObj.artifacts=true
 save(pairedPath,pObj)
 assert.equal((await fetch(hub.base+'/artifacts/verify',{method:'POST',headers:hdr,body:JSON.stringify({artifactId:art.artifactId,expectedVersion:art.version,expectedSha256:art.sha256})})).status,200)
 runCli(['revoke','--artifactId',art.artifactId],dir)
 const revRes=await fetch(hub.base+'/artifacts/verify',{method:'POST',headers:hdr,body:JSON.stringify({artifactId:art.artifactId,expectedVersion:art.version,expectedSha256:art.sha256})})
 assert.equal(revRes.status,403)

 // 4. Publish a second artifact, verify blob exists on disk, then simulate desktop panel revoke (`revoke-pair` + delete paired.json)
 const pub2=runCli(['publish','--file',sampleFile,'--taskId',s1.runId,'--strict'],dir)
 const blobsDir=path.join(dir,'artifacts')
 const listBlobs=()=>fs.existsSync(blobsDir)?fs.readdirSync(blobsDir).filter(f=>!f.startsWith('.')):[]
 assert.ok(listBlobs().length>=1,'immutable blob should exist before revoke-pair')

 const revPair=runCli(['revoke-pair','--pairId',paired.pairId],dir)
 assert.equal(revPair.ok,true)
 assert.ok(revPair.revokedArtifacts>=1)
 assert.equal(listBlobs().length,0,'revoke-pair must remove immutable blobs on disk')

 // 5. External paired.json deletion while hub is running also triggers server-side revocation cleanup & 401
 const pub3=runCli(['publish','--file',sampleFile,'--taskId',s1.runId,'--strict'],dir)
 assert.ok(listBlobs().length>=1)
 fs.unlinkSync(pairedPath)
 const afterUnlink=await fetch(hub.base+'/artifacts/verify',{method:'POST',headers:hdr,body:JSON.stringify({artifactId:pub3.artifact.artifactId})})
 assert.equal(afterUnlink.status,401)
 assert.equal(listBlobs().length,0,'hub authorize must run pair cleanup when paired.json is removed externally')
})

test('v0.7.1 Java & Python source contracts: F04 live cache/SAF verification, F03 control.py task binding & F02 TaskSyncService verifyComplete',()=>{
 const dlJava=fs.readFileSync(path.join(ROOT,'android','src','ArtifactDownloader.java'),'utf8')
 assert.ok(dlJava.includes('verifyRemoteAccess('),'ArtifactDownloader must define live verifyRemoteAccess')
 assert.ok(dlJava.includes('"artifacts/verify"'),'ArtifactDownloader must call artifacts/verify')
 assert.ok(dlJava.includes('clearArtifactCache('),'ArtifactDownloader must clear cache when revoked')
 assert.ok(dlJava.includes('verifyAndSaveToUri('),'ArtifactDownloader must verify live auth right before SAF export')
 // Ensure cache-hit reuse path verifies remote access before returning cached file
 const cacheIdx=dlJava.indexOf('File finalFile = cachedArtifactFile(')
 const verifyIdx=dlJava.indexOf('JSONObject auth = verifyRemoteAccess(',cacheIdx)
 const reusedIdx=dlJava.indexOf('.put("reused", true)',verifyIdx)
 assert.ok(cacheIdx>0&&verifyIdx>cacheIdx&&reusedIdx>verifyIdx,'cache hit must pass verifyRemoteAccess before returning reused cached file')

 const mainJava=fs.readFileSync(path.join(ROOT,'android','src','Main.java'),'utf8')
 assert.ok(mainJava.includes('ArtifactDownloader.verifyAndSaveToUri('),'Main.java SAF save must call verifyAndSaveToUri')
 assert.ok(mainJava.includes('DocumentsContract.deleteDocument('),'Main.java must delete empty SAF file if live auth fails')

 const svcJava=fs.readFileSync(path.join(ROOT,'android','src','TaskSyncService.java'),'utf8')
 assert.ok(svcJava.includes('boolean verifyComplete = !hasMoreVerify;'),'TaskSyncService must track verifyComplete separately')
 assert.ok(svcJava.includes('pendingComplete = (nextCur == null || nextCur.isEmpty() || "null".equals(nextCur));'),'TaskSyncService must not mark pendingComplete=true when loop guard stops early')
 assert.ok(svcJava.includes('verifyComplete = !verFailed && (nextCur == null || nextCur.isEmpty() || "null".equals(nextCur));'),'TaskSyncService must keep verifyComplete false on error or loop guard')
 assert.ok(svcJava.includes('.put("verifyComplete", verifyComplete)'),'TaskSyncService must emit verifyComplete in snapshot meta')

 const ctrlPy=fs.readFileSync(path.join(ROOT,'desktop','control.py'),'utf8')
 assert.ok(ctrlPy.includes("'revoke-pair'")||ctrlPy.includes('"revoke-pair"'),'control.py revoke() must invoke artifact-cli.mjs revoke-pair')
 assert.ok(ctrlPy.includes("'--strict'")||ctrlPy.includes('"--strict"'),'control.py artifact publish must enforce --strict binding')
 assert.ok(ctrlPy.includes("'rebind'")||ctrlPy.includes('"rebind"'),'control.py must support rebinding legacy unbound artifacts')
})
