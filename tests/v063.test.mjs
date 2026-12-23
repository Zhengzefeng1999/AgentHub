import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {mkdtempSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {makeCore,save,token} from '../desktop/hub.mjs'
import {digest,stageWorkspaceFiles,cleanupWorkspaceCopies} from '../desktop/history.mjs'
import {harnessFeatures} from '../desktop/harnesses.mjs'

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

test('F3 Server: /uploads/status returns authoritative sha256 in both uploading and ready states',async t=>{
 const dir=makeBaseDir('test-f3-sha-')
 const adapter={index:async()=>({fail:[],capabilities:['Codex'],rows:[]}),history:async()=>({revision:'v1',messages:[]}),runTurn:async()=>{}}
 const hub=await startTunnelHub(dir,adapter)
 t.after(async()=>{await hub.close();fs.rmSync(dir,{recursive:true,force:true})})

 const {access}=await pairClient(hub.base,dir,{control:true,upload:true})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
 const data=Buffer.from('ABC')
 const sha=createHash('sha256').update(data).digest('hex')

 const init=await (await fetch(hub.base+'/uploads/init',{
  method:'POST',headers:hdr,body:JSON.stringify({filename:'a.txt',mimeType:'text/plain',size:data.length,sha256:sha})
 })).json()
 assert.ok(init.uploadId)

 const stUploading=await (await fetch(hub.base+'/uploads/status',{
  method:'POST',headers:hdr,body:JSON.stringify({uploadId:init.uploadId})
 })).json()
 assert.equal(stUploading.state,'uploading')
 assert.equal(stUploading.sha256,sha,'uploading status MUST include sha256')

 const ch=await fetch(hub.base+'/uploads/chunk',{
  method:'POST',
  headers:{Authorization:'Bearer '+access,'Content-Type':'application/octet-stream','X-Upload-Id':init.uploadId,'X-Upload-Offset':'0'},
  body:data
 })
 assert.equal(ch.status,200)

 const fin=await (await fetch(hub.base+'/uploads/finish',{
  method:'POST',headers:hdr,body:JSON.stringify({uploadId:init.uploadId})
 })).json()
 assert.equal(fin.sha256,sha)

 const stReady=await (await fetch(hub.base+'/uploads/status',{
  method:'POST',headers:hdr,body:JSON.stringify({uploadId:init.uploadId})
 })).json()
 assert.equal(stReady.state,'ready')
 assert.equal(stReady.sha256,sha,'ready status MUST include sha256 to reject equal-size content replacements')
})

test('F5: Manifest write failure rolls back staged workspace file immediately; manifest never silently truncates >200 active entries',async t=>{
 const dir=makeBaseDir('test-f5-')
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const wsDir=path.join(dir,'ws')
 fs.mkdirSync(wsDir,{recursive:true})
 const src=path.join(dir,'sample.txt')
 fs.writeFileSync(src,'hello-f5','utf8')
 const sha=createHash('sha256').update('hello-f5').digest('hex')

 // Block manifest temp file by placing a directory at workspace-attachments.json.tmp -> writeFileSync MUST throw EISDIR/EPERM!
 const blocker=path.join(dir,'workspace-attachments.json.tmp')
 fs.mkdirSync(blocker)
 assert.throws(()=>{
  stageWorkspaceFiles(wsDir,[{uploadId:'f5001122',filename:'sample.txt',filePath:src,sha256:sha,isImage:false}],dir)
 })
 const attDir=path.join(wsDir,'.agenthub-attachments')
 assert.equal(fs.existsSync(attDir),false,'manifest write failure MUST roll back copied file and empty dir')
 fs.rmdirSync(blocker)

 // Verify >200 unresolved manifest entries are NOT truncated to 200
 const manifestPath=path.join(dir,'workspace-attachments.json')
 const existing205=Array.from({length:205},(_,i)=>({path:path.join(wsDir,`fake-${i}.txt`),sha256:'a'.repeat(64),createdAt:Date.now()}))
 fs.writeFileSync(manifestPath,JSON.stringify(existing205),'utf8')
 const {created}=stageWorkspaceFiles(wsDir,[{uploadId:'f5998877',filename:'sample.txt',filePath:src,sha256:sha,isImage:false}],dir)
 const after=JSON.parse(fs.readFileSync(manifestPath,'utf8'))
 assert.equal(after.length,206,'manifest MUST NOT silently truncate unresolved entries at 200')
 cleanupWorkspaceCopies(created,dir)
})

test('A5 & R4: Capability records invalidate when toolVersion changes; TaskSyncService sets OS-level setTimeoutAfter',()=>{
 const prevHome=process.env.AGENTHUB_HOME
 const tmp=mkdtempSync(path.join(prevHome,'test-a5-ver-'))
 try{
  process.env.AGENTHUB_HOME=tmp
  fs.writeFileSync(path.join(tmp,'capabilities.json'),JSON.stringify({
   Codex:{images:'verified',files:'verified',probedAt:'2026-12-23T12:00:00Z',toolVersion:'codex-cli 0.1.0',model:'gpt-5',source:'local-probe-script'}
  }),'utf8')
  const same=harnessFeatures({id:'Codex',protocol:'codex'},{currentToolVersion:'codex-cli 0.1.0'})
  assert.equal(same.images,'verified')
  assert.equal(same.files,'verified')
  assert.equal(same.staleReason,undefined)

  const changed=harnessFeatures({id:'Codex',protocol:'codex'},{currentToolVersion:'codex-cli 0.2.0'})
  assert.equal(changed.images,'unverified','version change must downgrade verified images to unverified')
  assert.equal(changed.files,'unverified','version change must downgrade verified files to unverified')
  assert.equal(changed.staleReason,'tool_version_changed')
 }finally{
  process.env.AGENTHUB_HOME=prevHome
  fs.rmSync(tmp,{recursive:true,force:true})
 }

 const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
 const syncJava=fs.readFileSync(path.join(root,'android/src/TaskSyncService.java'),'utf8')
 assert.ok(syncJava.includes('setTimeoutAfter(remainMs)'),'TaskSyncService must configure OS-level notification expiration')
})
