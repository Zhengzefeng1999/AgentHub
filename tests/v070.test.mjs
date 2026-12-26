import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {mkdtempSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {makeCore,save,token} from '../desktop/hub.mjs'
import {digest} from '../desktop/history.mjs'
import {normalizeCollabGraph} from '../desktop/orchestration.mjs'

const require=createRequire(import.meta.url)
const collabState=require('../android/assets/collab-state.js')

function makeBaseDir(prefix){
 return mkdtempSync(path.join(process.env.AGENTHUB_HOME,prefix))
}

async function startTunnelHub(dir,adapter,extra={}){
 const core=makeCore({dir,adapter,...extra})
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

async function pairClient(base,dir,{control=true,approve=false,upload=false,collab=false,artifacts=false,allowedProjects=[]}={}){
 const secret=token()
 save(path.join(dir,'invite.json'),{
  mode:'tunnel',peer:'tunnel',name:'测试机',control,approve,upload,collab,artifacts,allowedProjects,
  expires:Date.now()+60000,hash:digest(secret)
 })
 const r=await fetch(base+'/pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret})})
 assert.equal(r.status,200)
 return r.json()
}

test('A02: Collab graph rejects false title merges, detects missing_parent/cycle/duplicate, and deduplicates multi-device reporting',()=>{
 const now=Date.now()
 const raw=[
  // Two unrelated tasks sharing the EXACT same title & workspace — MUST NOT merge!
  {id:'job-same-1',title:'代码审查',project:'AgentHub',originDevice:'笔记本',executorDevice:'笔记本',status:'running',startedAt:now-5000,updatedAt:now-1000},
  {id:'job-same-2',title:'代码审查',project:'AgentHub',originDevice:'笔记本',executorDevice:'办公机',status:'returned',verified:true,accepted:null,startedAt:now-4900,updatedAt:now-900},
  // Missing parent (orphan)
  {id:'job-orphan',parentId:'non-existent-parent',title:'孤儿子任务',originDevice:'笔记本',executorDevice:'GPU-box',status:'waiting_resource',reason:'显存占用中',updatedAt:now-800},
  // Cycle A <-> B
  {id:'job-cyc-a',parentId:'job-cyc-b',title:'循环 A',originDevice:'笔记本',executorDevice:'笔记本',status:'running',updatedAt:now-700},
  {id:'job-cyc-b',parentId:'job-cyc-a',title:'循环 B',originDevice:'笔记本',executorDevice:'笔记本',status:'running',updatedAt:now-600},
  // Duplicate ID (newer should win & anomaly flagged)
  {id:'job-dup',title:'重复旧版',originDevice:'笔记本',executorDevice:'笔记本',status:'running',updatedAt:now-5000},
  {id:'job-dup',title:'重复新版',originDevice:'笔记本',executorDevice:'笔记本',status:'returned',verified:true,accepted:true,outputHash:'a'.repeat(64),assessmentOutputHash:'a'.repeat(64),updatedAt:now-100}
 ]
 const {items,duplicateCount}=normalizeCollabGraph(raw,{pairId:'p1'})
 assert.equal(duplicateCount,1)
 assert.equal(items.length,6,'two same-title tasks stay separate; 1 duplicate deduplicated')
 const byId=new Map(items.map(x=>[x.collabId,x]))
 assert.equal(byId.get('job-same-1').resolvedParentId,'')
 assert.equal(byId.get('job-same-2').resolvedParentId,'')
 assert.equal(byId.get('job-same-2').fileStatus,'verified')
 assert.equal(byId.get('job-same-2').acceptanceStatus,'unassessed','verified file MUST stay separate from acceptance')
 assert.ok(byId.get('job-orphan').anomalies.includes('missing_parent'))
 assert.equal(byId.get('job-orphan').resolvedParentId,'')
 assert.ok(byId.get('job-cyc-a').anomalies.includes('cycle_detected'))
 assert.ok(byId.get('job-cyc-b').anomalies.includes('cycle_detected'))
 assert.ok(byId.get('job-dup').anomalies.includes('duplicate_id'))
 assert.equal(byId.get('job-dup').title,'重复新版')
 assert.equal(byId.get('job-dup').acceptanceStatus,'accepted')

 // Multi-device deduplication: same (originDevice, collabId) reported by BOTH laptop and office MUST count once!
 const dedup=collabState.dedupeMultiDeviceCollab([
  {d:{host:'cf:office',name:'办公机'},items:[{...byId.get('job-same-2'),updatedAt:now-900}]},
  {d:{host:'cf:laptop',name:'笔记本'},items:[{...byId.get('job-same-2'),updatedAt:now-950}]}
 ])
 assert.equal(dedup.totalUnique,1,'same collab task reported on 2 devices MUST NOT double-count')
 assert.equal(dedup.roots[0].d.host,'cf:laptop','originating device copy should be preferred')
})

test('A05 & A10: Default-OFF collab/artifacts permissions, safety redaction, 256KiB preview truncation, 512KiB chunk resume, equal-length tamper block, cross-task isolation, and revoke cleanup',async t=>{
 const dir=makeBaseDir('test-v070-art-')
 const syntheticCollab=async()=>({
  state:'ok',source:'synthetic-test',complete:true,
  items:[
   {id:'col-root',title:'0.7.0 审查协作',originDevice:'笔记本',executorDevice:'笔记本',originHarness:'Codex',executorHarness:'Codex',status:'returned',verified:true,accepted:null,project:'AgentHub',threadId:'th-codex-1',startedAt:Date.now()-20000,updatedAt:Date.now()-1000},
   {id:'col-step-gpu',parentId:'col-root',step:'独立复核',title:'GPU-box 复核',originDevice:'笔记本',executorDevice:'GPU-box',executorHarness:'Pi',status:'waiting_resource',reason:'显存被占用，排队等待',project:'AgentHub',startedAt:Date.now()-15000,updatedAt:Date.now()-500}
  ]
 })
 const adapter={
  index:async()=>({fail:['Pi'],capabilities:['Codex','Pi'],harnesses:[
   {id:'Codex',name:'Codex',protocol:'codex',supportsModels:true,features:{images:'verified',files:'verified'}},
   {id:'Pi',name:'Pi',protocol:'pi',supportsModels:true,features:{images:'unverified',files:'unsupported'}}
  ],rows:[{id:'th-codex-1',kind:'Codex',title:'原会话',time:Date.now(),direct:true,workspace:'AgentHub'}]}),
  options:async(kind,part)=>part==='models'?(kind==='Codex'?{models:[]}:{models:[]}):{projects:[]},
  history:async()=>({revision:'v1',messages:[]}),
  runTurn:async()=>{}
 }
 const hub=await startTunnelHub(dir,adapter,{collabExporter:syntheticCollab})
 t.after(async()=>{await hub.close();fs.rmSync(dir,{recursive:true,force:true})})

 // 1. Pair with upload=true ONLY -> collab & artifacts MUST default OFF and NOT inherit upload!
 const {access:aOff}=await pairClient(hub.base,dir,{control:true,upload:true,collab:false,artifacts:false})
 const hOff={'Content-Type':'application/json',Authorization:'Bearer '+aOff}
 const rColOff=await fetch(hub.base+'/collab/list',{method:'POST',headers:hOff,body:'{}'})
 assert.equal(rColOff.status,403)
 assert.equal((await rColOff.json()).error,'collabDisabled')
 const rArtOff=await fetch(hub.base+'/artifacts/list',{method:'POST',headers:hOff,body:'{}'})
 assert.equal(rArtOff.status,403)
 assert.equal((await rArtOff.json()).error,'artifactsDisabled')

 // Diagnostics still works for paired client and distinguishes empty model list vs unavailable harness!
 const diagRes=await (await fetch(hub.base+'/diagnostics',{method:'POST',headers:hOff,body:'{}'})).json()
 assert.equal(diagRes.version,'0.7.10')
 const codexDiag=diagRes.harnesses.find(h=>h.id==='Codex')
 const piDiag=diagRes.harnesses.find(h=>h.id==='Pi')
 assert.equal(codexDiag.modelStatus,'empty','must distinguish empty model list from fetch error')
 assert.equal(piDiag.available,false)
 assert.equal(piDiag.modelStatus,'error')

 // 2. Re-pair with collab=true, artifacts=true, scoped to project ['AgentHub']
 const {access,pairId}=await pairClient(hub.base,dir,{control:true,collab:true,artifacts:true,allowedProjects:['AgentHub']})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}

 // Prepare synthetic files on disk
 const work=path.join(dir,'src-files')
 fs.mkdirSync(work,{recursive:true})

 // Blocked file type (.html)
 const htmlFile=path.join(work,'bad.html')
 fs.writeFileSync(htmlFile,'<html><script>alert(1)</script></html>','utf8')
 assert.throws(()=>hub.core.artifacts.publishArtifact({pairId,sourcePath:htmlFile,taskId:'tk-1',project:'AgentHub'}),/unsupportedArtifactType/)

 // Blocked sensitive markdown (secret token / user path)
 const secretMd=path.join(work,'leak.md')
 fs.writeFileSync(secretMd,'API key sk-1234567890abcdefghijklmnop leaked','utf8')
 assert.throws(()=>hub.core.artifacts.publishArtifact({pairId,sourcePath:secretMd,taskId:'tk-1',project:'AgentHub'}),/redactionRequired/)

 // Large clean markdown (>256 KiB) -> preview truncates cleanly at 256 KiB
 const bigMdPath=path.join(work,'report.md')
 const bigMdText='# 审查报告\n\n'+'合规测试内容行。\n'.repeat(18000)
 fs.writeFileSync(bigMdPath,bigMdText,'utf8')
 const mdArt=hub.core.artifacts.publishArtifact({
  pairId,sourcePath:bigMdPath,collabId:'col-root',taskId:'tk-A',project:'AgentHub',
  source:'orchestration',acceptanceStatus:'unassessed'
 })
 assert.equal(mdArt.fileVerification,'verified')
 assert.equal(mdArt.acceptanceStatus,'unassessed')

 const pv=await (await fetch(hub.base+'/artifacts/preview',{
  method:'POST',headers:hdr,body:JSON.stringify({artifactId:mdArt.artifactId,collabId:'col-root'})
 })).json()
 assert.equal(pv.truncated,true,'markdown >256 KiB MUST truncate preview')
 assert.equal(pv.previewBytes,256*1024)
 assert.equal(pv.acceptanceStatus,'unassessed')

 // Cross-task access MUST be denied (403 forbidden)!
 const crossTask=await fetch(hub.base+'/artifacts/preview',{
  method:'POST',headers:hdr,body:JSON.stringify({artifactId:mdArt.artifactId,taskId:'tk-OTHER'})
 })
 assert.equal(crossTask.status,403)

 // Out-of-scope project artifact MUST NOT appear in list or be downloadable
 const otherProjFile=path.join(work,'other.txt')
 fs.writeFileSync(otherProjFile,'other project note','utf8')
 const otherArt=hub.core.artifacts.publishArtifact({pairId,sourcePath:otherProjFile,taskId:'tk-A',project:'SecretProject'})
 const listRes=await (await fetch(hub.base+'/artifacts/list',{method:'POST',headers:hdr,body:'{}'})).json()
 assert.equal(listRes.items.some(a=>a.artifactId===otherArt.artifactId),false,'out-of-scope project must be hidden')
 const outScopeChunk=await fetch(hub.base+'/artifacts/chunk',{method:'POST',headers:hdr,body:JSON.stringify({artifactId:otherArt.artifactId,offset:0})})
 assert.equal(outScopeChunk.status,403)

 // Multi-chunk (>512 KiB) PDF download + full SHA-256 verification
 const bigPdfPath=path.join(work,'spec.pdf')
 const pdfPayload=Buffer.concat([Buffer.from('%PDF-1.7\n'),Buffer.alloc(620*1024,0x41)])
 fs.writeFileSync(bigPdfPath,pdfPayload)
 const pdfSha=createHash('sha256').update(pdfPayload).digest('hex')
 const pdfArt=hub.core.artifacts.publishArtifact({pairId,sourcePath:bigPdfPath,collabId:'col-root',project:'AgentHub'})
 assert.equal(pdfArt.saveOnly,true)
 assert.equal(pdfArt.previewable,false)

 const c1=await fetch(hub.base+'/artifacts/chunk',{
  method:'POST',headers:hdr,
  body:JSON.stringify({artifactId:pdfArt.artifactId,offset:0,length:512*1024,expectedVersion:pdfArt.version,expectedSha256:pdfSha})
 })
 assert.equal(c1.status,200)
 assert.equal(c1.headers.get('x-artifact-eof'),'0')
 const b1=Buffer.from(await c1.arrayBuffer())
 assert.equal(b1.length,512*1024)

 const c2=await fetch(hub.base+'/artifacts/chunk',{
  method:'POST',headers:hdr,
  body:JSON.stringify({artifactId:pdfArt.artifactId,offset:b1.length,length:512*1024,expectedVersion:pdfArt.version,expectedSha256:pdfSha})
 })
 assert.equal(c2.status,200)
 assert.equal(c2.headers.get('x-artifact-eof'),'1')
 const b2=Buffer.from(await c2.arrayBuffer())
 const full=Buffer.concat([b1,b2])
 assert.equal(createHash('sha256').update(full).digest('hex'),pdfSha,'reassembled chunks MUST match exact SHA-256')

 // Equal-length content replacement (version bump) -> resuming with old sha256/version MUST fail with 409 artifactChanged!
 const pdfPayloadV2=Buffer.concat([Buffer.from('%PDF-1.7\n'),Buffer.alloc(620*1024,0x42)])
 fs.writeFileSync(bigPdfPath,pdfPayloadV2)
 const pdfArtV2=hub.core.artifacts.publishArtifact({pairId,sourcePath:bigPdfPath,collabId:'col-root',project:'AgentHub',replaceArtifactId:pdfArt.artifactId})
 assert.equal(pdfArtV2.version,2)
 const staleResume=await fetch(hub.base+'/artifacts/chunk',{
  method:'POST',headers:hdr,
  body:JSON.stringify({artifactId:pdfArt.artifactId,offset:b1.length,expectedVersion:1,expectedSha256:pdfSha})
 })
 assert.equal(staleResume.status,409,'equal-length replacement MUST block stale resume with 409 artifactChanged')
 assert.equal((await staleResume.json()).error,'artifactChanged')

 // Collab detail returns children + authorized artifacts
 const colDetail=await (await fetch(hub.base+'/collab/detail',{method:'POST',headers:hdr,body:JSON.stringify({collabId:'col-root'})})).json()
 assert.equal(colDetail.item.collabId,'col-root')
 assert.equal(colDetail.children.length,1)
 assert.equal(colDetail.children[0].executionStatus,'waiting_resource')
 assert.equal(colDetail.artifacts.length,2)

 // Revoking artifact immediately blocks read and deletes immutable copy
 assert.equal(hub.core.artifacts.revokeArtifact(mdArt.artifactId),true)
 const afterRevoke=await fetch(hub.base+'/artifacts/preview',{method:'POST',headers:hdr,body:JSON.stringify({artifactId:mdArt.artifactId})})
 assert.equal(afterRevoke.status,403)
 assert.equal((await afterRevoke.json()).error,'artifactRevoked')

 // Revoking pairing (/forget) immediately revokes remaining pair artifacts & invalidates token
 const fg=await fetch(hub.base+'/forget',{method:'POST',headers:hdr,body:'{}'})
 assert.equal(fg.status,200)
 const afterForget=await fetch(hub.base+'/artifacts/list',{method:'POST',headers:hdr,body:'{}'})
 assert.equal(afterForget.status,401)
})

test('A05/A10 Android Contract: Main.java serves all 5 WebView assets and clears host artifact cache on forget; ArtifactDownloader verifies full SHA-256',()=>{
 const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
 const mainJava=fs.readFileSync(path.join(root,'android/src/Main.java'),'utf8')
 for(const asset of ['index.html','hub.js','style.css','task-sync-state.js','collab-state.js']){
  assert.ok(mainJava.includes(`"${asset}"`),`Main.java asset whitelist MUST include ${asset}`)
 }
 assert.ok(mainJava.includes('ArtifactDownloader.clearForHost(this, id)'),'forget MUST clear local artifact cache')
 assert.ok(mainJava.includes('ACTION_CREATE_DOCUMENT'),'Main.java MUST use SAF ACTION_CREATE_DOCUMENT for user save-as')
 const dlJava=fs.readFileSync(path.join(root,'android/src/ArtifactDownloader.java'),'utf8')
 assert.ok(dlJava.includes('sha256File(partFile)'),'ArtifactDownloader MUST verify full-file SHA-256 before caching')
 assert.ok(dlJava.includes('artifactChanged'),'ArtifactDownloader MUST abort and clean part file on artifactChanged')
})
