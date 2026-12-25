import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {mkdtempSync} from 'node:fs'
import {createHash,randomUUID} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {makeCore,save,token} from '../desktop/hub.mjs'
import {digest,stageWorkspaceFiles,cleanupOrphanedWorkspaceCopies} from '../desktop/history.mjs'
import {harnessFeatures} from '../desktop/harnesses.mjs'
import {mergeCapabilityProbeRecord} from '../desktop/probe-capabilities.mjs'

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

test('Item 3 (A5): Probing ONLY files on tool v2 MUST NOT revive old v1 images; unknown version or mismatched model downgrades to unverified',async t=>{
 const prevHome=process.env.AGENTHUB_HOME
 const tmp=mkdtempSync(path.join(prevHome,'test-item3-'))
 t.after(()=>{process.env.AGENTHUB_HOME=prevHome;fs.rmSync(tmp,{recursive:true,force:true})})
 process.env.AGENTHUB_HOME=tmp
 const capPath=path.join(tmp,'capabilities.json')

 // Stage 1: v1 had ONLY images verified (using legacy flat record to also test safe migration!)
 let caps={
  Codex:{images:'verified',files:'unverified',probedAt:'2026-12-20T00:00:00Z',toolVersion:'codex-cli 0.1.0',model:'gpt-5',source:'old-probe'}
 }
 fs.writeFileSync(capPath,JSON.stringify(caps),'utf8')
 let f=harnessFeatures({id:'Codex',protocol:'codex'},{currentToolVersion:'codex-cli 0.1.0',model:'gpt-5'})
 assert.equal(f.images,'verified')
 assert.equal(f.files,'unverified')

 // Stage 2: Tool upgrades to v2 -> BOTH must be unverified
 f=harnessFeatures({id:'Codex',protocol:'codex'},{currentToolVersion:'codex-cli 0.2.0',model:'gpt-5'})
 assert.equal(f.images,'unverified')
 assert.equal(f.files,'unverified')

 // Stage 3: Probe ONLY files on v2 with model gpt-5.1 -> files becomes verified, old v1 images MUST STAY unverified!
 caps=mergeCapabilityProbeRecord(caps,'Codex',{
  tool:'Codex',toolVersion:'codex-cli 0.2.0',model:'gpt-5.1',probedAt:'2026-12-23T13:00:00Z',
  results:{files:{passed:true,confirmedModel:'gpt-5.1'}}
 })
 fs.writeFileSync(capPath,JSON.stringify(caps),'utf8')

 const v2RightModel=harnessFeatures({id:'Codex',protocol:'codex'},{currentToolVersion:'codex-cli 0.2.0',model:'gpt-5.1'})
 assert.equal(v2RightModel.files,'verified','newly probed v2 files should be verified for matching model')
 assert.equal(v2RightModel.images,'unverified','untested v1 images MUST NOT be revived by v2 files probe!')

 // Stage 4: Unknown current tool version -> MUST downgrade verified to unverified
 const unknownVer=harnessFeatures({id:'Codex',protocol:'codex'},{currentToolVersion:'',model:'gpt-5.1'})
 assert.equal(unknownVer.files,'unverified','unknown toolVersion must downgrade verified to unverified')
 assert.equal(unknownVer.staleByCapability.files,'tool_version_unknown')

 // Stage 5: Different selected model -> MUST downgrade to unverified AND server /send blocks attachment!
 const wrongModel=harnessFeatures({id:'Codex',protocol:'codex'},{currentToolVersion:'codex-cli 0.2.0',model:'gpt-4o-mini'})
 assert.equal(wrongModel.files,'unverified','mismatched model must downgrade to unverified')
 assert.equal(wrongModel.staleByCapability.files,'model_mismatch')

 // Verify /send passes selected model into getHarnessFeatures
 const hubDir=mkdtempSync(path.join(prevHome,'test-item3-hub-'))
 const adapter={
  index:async()=>({fail:[],capabilities:['Codex'],rows:[{id:'t1',key:'k1',kind:'Codex',title:'M',time:Date.now(),direct:true,workspace:'ws'}]}),
  history:async()=>({revision:'v1',busy:false,direct:true,workspace:'ws',messages:[]}),
  getHarnessFeatures:(kind,opts)=>harnessFeatures({id:kind,protocol:'codex'},{currentToolVersion:'codex-cli 0.2.0',model:opts?.model||''}),
  runTurn:async()=>{}
 }
 const hub=await startTunnelHub(hubDir,adapter)
 t.after(async()=>{await hub.close();fs.rmSync(hubDir,{recursive:true,force:true})})
 const {access}=await pairClient(hub.base,hubDir,{control:true,upload:true})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
 const data=Buffer.from('doc-body')
 const sha=createHash('sha256').update(data).digest('hex')
 const init=await (await fetch(hub.base+'/uploads/init',{method:'POST',headers:hdr,body:JSON.stringify({filename:'a.txt',mimeType:'text/plain',size:data.length,sha256:sha})})).json()
 await fetch(hub.base+'/uploads/chunk',{method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/octet-stream','X-Upload-Id':init.uploadId,'X-Upload-Offset':'0'},body:data})
 await fetch(hub.base+'/uploads/finish',{method:'POST',headers:hdr,body:JSON.stringify({uploadId:init.uploadId})})

 const blocked=await fetch(hub.base+'/send',{
  method:'POST',headers:hdr,
  body:JSON.stringify({id:'t1',revision:'v1',text:'with doc',model:'gpt-4o-mini',attachments:[init.uploadId],clientRequestId:randomUUID()})
 })
 assert.equal(blocked.status,400,'server must reject attachment when selected model is unverified')
 assert.equal((await blocked.json()).error,'attachmentUnsupported')
})

test('Item 5 (A3): Corrupted workspace-attachments.json is preserved intact and aborts new copies without overwriting',t=>{
 const dir=makeBaseDir('test-item5-')
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const wsDir=path.join(dir,'ws')
 fs.mkdirSync(wsDir,{recursive:true})
 const src=path.join(dir,'doc.txt')
 fs.writeFileSync(src,'hello-item5','utf8')
 const sha=createHash('sha256').update('hello-item5').digest('hex')

 const manifestPath=path.join(dir,'workspace-attachments.json')
 const brokenRaw='[{"path":"D:\\\\ws\\\\old.txt","sha256":"abc' // Truncated corrupted JSON
 fs.writeFileSync(manifestPath,brokenRaw,'utf8')

 // Attempting to stage a new document MUST throw manifestCorrupted, create 0 new files, and leave corrupted manifest intact!
 assert.throws(()=>{
  stageWorkspaceFiles(wsDir,[{uploadId:'bad001122',filename:'doc.txt',filePath:src,sha256:sha,isImage:false}],dir)
 },/manifestCorrupted/)
 assert.equal(fs.existsSync(path.join(wsDir,'.agenthub-attachments')),false,'must not copy new file when manifest is corrupted')
 assert.equal(fs.readFileSync(manifestPath,'utf8'),brokenRaw,'corrupted manifest original bytes MUST be preserved untouched')

 // Orphan cleanup also reports corrupted without wiping the file
 const cleanRes=cleanupOrphanedWorkspaceCopies(dir)
 assert.equal(cleanRes.corrupted,true)
 assert.equal(fs.readFileSync(manifestPath,'utf8'),brokenRaw)
})

test('F3 Contract: Main.java returns explicit fileChanged when server sha256 or size differs from current local file',()=>{
 const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
 const mainJava=fs.readFileSync(path.join(root,'android/src/Main.java'),'utf8')
 assert.ok(mainJava.includes('"fileChanged"') && (mainJava.includes('new JSONObject().put("error", "fileChanged")') || mainJava.includes('finishUploadError(')))
 assert.ok(mainJava.includes('boolean shaKnown = !serverSha.isEmpty();'))
})
