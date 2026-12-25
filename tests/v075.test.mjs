import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {mkdtempSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {makeHub,save,token} from '../desktop/hub.mjs'
import {digest} from '../desktop/history.mjs'

const require=createRequire(import.meta.url)
const Drafts=require('../android/assets/draft-state.js')
const Uploads=require('../android/assets/upload-state.js')
const Queue=require('../android/assets/message-queue.js')
const ROOT=path.resolve(import.meta.dirname,'..')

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
  expires:Date.now()+60000,hash:digest(secret)
 })
 const r=await fetch(base+'/pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret})})
 assert.equal(r.status,200)
 return r.json()
}

test('v0.7.5 P1 (75-01 & 75-02): DraftManager first-time project migration, conflict backup & host/pair isolation',()=>{
 let t=1000
 const dm=Drafts.createDraftManager({now:()=>++t})

 // 75-01: Type text + selection + attach BEFORE picking first project -> migrate same draftId in place!
 const d0=dm.openNewForm({host:'cf:lap',pairId:'p1',kind:'Codex'})
 dm.edit(d0.draftId,{text:'先写一段中文说明',selStart:2,selEnd:6})
 dm.addAttachment(d0.draftId,'att_1')
 const mig=dm.assignFirstProject(d0.draftId,'projA')
 assert.equal(mig.outcome,'migrated')
 assert.equal(mig.draft.draftId,d0.draftId,'must preserve exact draftId on first project assignment')
 assert.equal(mig.draft.text,'先写一段中文说明')
 assert.equal(mig.draft.selStart,2)
 assert.equal(mig.draft.selEnd,6)
 assert.deepEqual(mig.draft.attachmentIds,['att_1'])

 // Switch projA -> projB -> projA preserves projA without leaking to projB
 const swB=dm.switchProject(mig.draft.draftId,'projB')
 assert.equal(swB.outcome,'switched')
 assert.equal(swB.draft.text,'')
 assert.deepEqual(swB.draft.attachmentIds,[])
 const backA=dm.switchProject(swB.draft.draftId,'projA')
 assert.equal(backA.draft.text,'先写一段中文说明')
 assert.deepEqual(backA.draft.attachmentIds,['att_1'])

 // 75-02: Open a fresh unbound form, type new text, pick projA (already has non-empty draft) -> conflict keeps BOTH!
 const dNew=dm.openNewForm({host:'cf:lap',pairId:'p1',kind:'Codex'})
 dm.edit(dNew.draftId,{text:'临时新草稿'})
 dm.addAttachment(dNew.draftId,'att_2')
 const conf=dm.assignFirstProject(dNew.draftId,'projA')
 assert.equal(conf.outcome,'conflict')
 assert.equal(conf.currentDraft.text,'临时新草稿')
 assert.equal(conf.existingDraft.text,'先写一段中文说明')

 // Cancel leaves both untouched
 const can=dm.resolveProjectConflict(dNew.draftId,'projA','cancel')
 assert.equal(can.outcome,'cancelled')
 assert.equal(dm.get(dNew.draftId).scopeType,'new_unbound')
 assert.equal(dm.getByScope({host:'cf:lap',pairId:'p1',kind:'Codex',scopeType:'new_project',projectId:'projA'}).text,'先写一段中文说明')

 // Choose 'use_current' -> old projA draft moves to backups and can be restored!
 const resCur=dm.resolveProjectConflict(dNew.draftId,'projA','use_current')
 assert.equal(resCur.outcome,'resolved')
 assert.equal(resCur.draft.text,'临时新草稿')
 const bks=dm.listBackups({host:'cf:lap',pairId:'p1',kind:'Codex',projectId:'projA'})
 assert.equal(bks.length,1)
 assert.equal(bks[0].text,'先写一段中文说明')

 // Restore backup swaps seamlessly without losing either draft
 const restored=dm.restoreBackup(bks[0].draftId,resCur.draft.draftId)
 assert.equal(restored.text,'先写一段中文说明')
 const bksAfter=dm.listBackups({host:'cf:lap',pairId:'p1',kind:'Codex',projectId:'projA'})
 assert.equal(bksAfter.length,1)
 assert.equal(bksAfter[0].text,'临时新草稿')

 // Re-pair (different pairId) MUST NOT reuse old drafts
 const snap=dm.exportSnapshot()
 const dm2=Drafts.createDraftManager()
 const imported=dm2.importSnapshot(snap,new Map([['cf:lap',{host:'cf:lap',pairId:'p2-repaired'}]]))
 assert.equal(imported,0,'re-paired host with different pairId must not import old drafts')
})

test('v0.7.5 P3 (75-06 & 75-07): UploadManager page independence, verifying stage, no resurrection, stall & expiry',()=>{
 let clock=10000
 const um=Uploads.createUploadManager({now:()=>clock})
 const a=um.createAttachment({host:'cf:lap',pairId:'p1',ownerId:'dft_1',localId:'loc_1',name:'shot.png',size:2048,isImage:true})

 // Concurrent upload blocked
 const b1=um.beginAttempt(a.attId)
 assert.equal(b1.started,true)
 assert.equal(b1.attempt,1)
 const bDup=um.beginAttempt(a.attId)
 assert.equal(bDup.started,false)
 assert.equal(bDup.reason,'already_running')

 // 100% bytes sent enters 'verifying' (not yet 'ready'!)
 const p100=um.applyProgress({attId:a.attId,host:'cf:lap',pairId:'p1',attempt:1,uploadId:'u1',pct:100,offset:2048})
 assert.equal(p100.status,'verifying')

 // Advance 31s with no response -> stall detector catches it!
 clock+=31000
 assert.equal(um.findStalled(30000).length,1)

 // Late finish arrives while user is on Tasks page -> updates record cleanly to 'ready'!
 const fin=um.applyResult({attId:a.attId,attempt:1,host:'cf:lap',pairId:'p1',ok:true,uploadId:'u1',sha256:'a'.repeat(64),expiresAt:clock+1800000})
 assert.equal(fin.applied,true)
 assert.equal(um.get(a.attId).status,'ready')

 // Past 30-min TTL -> sweepExpired marks 'expired'
 clock+=1800001
 const exp=um.sweepExpired()
 assert.equal(exp.length,1)
 assert.equal(um.get(a.attId).status,'expired')

 // Removal invalidates in-flight attempt -> late success callback NEVER resurrects removed attachment!
 const a2=um.createAttachment({host:'cf:lap',pairId:'p1',ownerId:'dft_1',localId:'loc_2',name:'del.png',size:1024,isImage:true})
 const s2=um.beginAttempt(a2.attId)
 const rem=um.remove(a2.attId)
 assert.equal(rem.removed,true)
 const late=um.applyResult({attId:a2.attId,attempt:s2.attempt,host:'cf:lap',pairId:'p1',ok:true,uploadId:'u2',sha256:'b'.repeat(64)})
 assert.equal(late.applied,false)
 assert.equal(um.get(a2.attId).status,'removed')

 // Attachment bound to submission A is protected from draft deletion
 const a3=um.createAttachment({host:'cf:lap',pairId:'p1',ownerId:'dft_1',localId:'loc_3',name:'keep.png',size:1024,isImage:true})
 um.bindToSubmission([a3.attId],'sub_A')
 const remProtected=um.remove(a3.attId)
 assert.equal(remProtected.removed,false)
 assert.equal(remProtected.protectedBySubmission,true)
})

test('v0.7.5 P2 (75-03, 75-04 & 75-05): MessageQueue freezes A separately from B, exact retry keeps clientRequestId, modified retry requires new ID',()=>{
 let clock=1000
 const mq=Queue.createMessageQueue({now:()=>++clock})
 const enq=mq.enqueue({
  host:'cf:lap',pairId:'p1',op:'send',kind:'Codex',threadId:'th-1',revision:'rev-1',
  model:'m1',effort:'high',text:'消息A',attachments:[{attId:'a1',uploadId:'u1',name:'s.png',sha256:'c'.repeat(64),size:100,isImage:true}]
 })
 assert.equal(enq.ok,true)
 const cidA=enq.submission.clientRequestId

 // Concurrent double-click in same scope blocked
 assert.equal(mq.enqueue({host:'cf:lap',pairId:'p1',op:'send',kind:'Codex',threadId:'th-1',text:'双击'}).ok,false)

 // Reject A -> exact retry preserves exact clientRequestId & payload
 mq.applyOutcome({host:'cf:lap',pairId:'p1',clientRequestId:cidA,status:'rejected',error:'busy'})
 const badMut=mq.prepareExactRetry(enq.submission.submissionId,{text:'改过的内容'})
 assert.equal(badMut.ok,false)
 assert.equal(badMut.reason,'content_modified_requires_new_request')

 const exact=mq.prepareExactRetry(enq.submission.submissionId)
 assert.equal(exact.ok,true)
 assert.equal(exact.payload.clientRequestId,cidA)
 assert.equal(exact.payload.text,'消息A')
 assert.deepEqual(exact.payload.attachmentDigests,['c'.repeat(64)])

 // Modified copy gets brand-new clientRequestId while preserving A
 mq.applyOutcome({host:'cf:lap',pairId:'p1',clientRequestId:cidA,status:'verify',error:'uncertain'})
 const copy=mq.createModifiedCopy(enq.submission.submissionId,{text:'消息A修改版'})
 assert.equal(copy.ok,true)
 assert.notEqual(copy.submission.clientRequestId,cidA)
 assert.ok(mq.findByRequest('cf:lap',cidA,'p1'))
})

test('v0.7.5 Server P2 Idempotency (75-04): retry after temp upload expiry recovers SAME task with harness count=1 and rejects mutated content with 409',async t=>{
 const dir=makeBaseDir('test-v075-p2-')
 let harnessRuns=0
 const adapter={
  index:async()=>({fail:[],capabilities:['Codex'],rows:[{id:'th-1',kind:'Codex',title:'测试',time:1000,busy:false,direct:true,workspace:'W',projectId:'p1'}]}),
  history:async()=>({revision:'rev-1',busy:false,direct:true,messages:[{role:'user',text:'hi'}]}),
  options:async()=>({models:[],projects:[{id:'p1',name:'W'}]}),
  getHarnessFeatures:()=>({images:'verified',files:'verified'}),
  runTurn:async(_args,emit,onBound)=>{
   harnessRuns++
   onBound({id:'th-1',kind:'Codex',title:'测试',time:Date.now(),direct:true,workspace:'W',projectId:'p1'})
   emit('delta','ok')
  }
 }
 const hub=await startTunnelHub(dir,adapter)
 t.after(async()=>{try{await hub.close()}catch{};fs.rmSync(dir,{recursive:true,force:true})})

 const paired=await pairClient(hub.base,dir,{control:true,upload:true})
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+paired.access}

 // 1. Upload a valid tiny PNG
 const png=Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c4944415408d763f8ffff3f0005fe02fea7d66b6d0000000049454e44ae426082','hex')
 const pngSha=createHash('sha256').update(png).digest('hex')
 const initRes=await (await fetch(hub.base+'/uploads/init',{method:'POST',headers:hdr,body:JSON.stringify({filename:'shot.png',mimeType:'image/png',size:png.length,sha256:pngSha})})).json()
 assert.ok(initRes.uploadId)
 const chRes=await fetch(hub.base+'/uploads/chunk',{
  method:'POST',
  headers:{Authorization:'Bearer '+paired.access,'Content-Type':'application/octet-stream','X-Upload-Id':initRes.uploadId,'X-Upload-Offset':'0'},
  body:png
 })
 assert.equal(chRes.status,200)
 const finRes=await (await fetch(hub.base+'/uploads/finish',{method:'POST',headers:hdr,body:JSON.stringify({uploadId:initRes.uploadId})})).json()
 assert.equal(finRes.sha256,pngSha)

 // 2. First send A with clientRequestId + attachment -> executes harness ONCE
 const cid='11111111-2222-4333-8444-555555555555'
 const firstRes=await (await fetch(hub.base+'/send',{
  method:'POST',headers:hdr,
  body:JSON.stringify({kind:'Codex',id:'th-1',revision:'rev-1',text:'带截图的任务A',clientRequestId:cid,attachments:[initRes.uploadId],attachmentDigests:[pngSha]})
 })).json()
 assert.equal(firstRes.ok,true)
 await new Promise(r=>setTimeout(r,100))
 assert.equal(harnessRuns,1,'harness must run exactly once on initial send')

 // 3. Simulate temp upload expiry / cleanup (remove uploads dir files on disk)
 const upDir=path.join(dir,'uploads')
 if(fs.existsSync(upDir)){
  for(const fn of fs.readdirSync(upDir))fs.rmSync(path.join(upDir,fn),{recursive:true,force:true})
 }

 // 4. Retry A with EXACT SAME clientRequestId + attachmentDigests after upload files are gone ->
 //    MUST recover existing task idempotently WITHOUT failing attachmentNotReady and WITHOUT running harness a 2nd time!
 const retryRes=await (await fetch(hub.base+'/send',{
  method:'POST',headers:hdr,
  body:JSON.stringify({kind:'Codex',id:'th-1',revision:'rev-1',text:'带截图的任务A',clientRequestId:cid,attachments:[initRes.uploadId],attachmentDigests:[pngSha]})
 })).json()
 assert.equal(retryRes.ok,true,'retry after upload expiry must recover existing task')
 assert.equal(retryRes.idempotent,true)
 assert.equal(retryRes.runId,firstRes.runId)
 assert.equal(harnessRuns,1,'harness invocation count MUST remain strictly 1')

 // 5. Same clientRequestId with DIFFERENT text MUST still be rejected with 409 conflict!
 const mutRes=await fetch(hub.base+'/send',{
  method:'POST',headers:hdr,
  body:JSON.stringify({kind:'Codex',id:'th-1',revision:'rev-1',text:'篡改后的文本',clientRequestId:cid,attachments:[initRes.uploadId],attachmentDigests:[pngSha]})
 })
 assert.equal(mutRes.status,409,'same clientRequestId with different text must be rejected with 409')
 assert.equal(harnessRuns,1)
})

test('v0.7.5 Android native asset allowlist, encrypted draft keystore isolation & UploadService contract',()=>{
 const mainJava=fs.readFileSync(path.join(ROOT,'android','src','Main.java'),'utf8')
 for(const asset of ['draft-state.js','upload-state.js','message-queue.js']){
  assert.ok(mainJava.includes(`"${asset}"`),`Main.java must serve ${asset} in WebView asset allowlist`)
 }
 assert.ok(mainJava.includes('alreadyUploading'),'Main.java must block duplicate concurrent uploads on same attId')
 assert.ok(mainJava.includes('"verifying"'),'Main.java must emit verifying phase before /uploads/finish')
 assert.ok(mainJava.includes('UploadService.onUploadStarted(this)'),'Main.java must engage UploadService during active uploads')
 assert.ok(mainJava.includes('Vault.clearEncryptedDrafts(this)'),'Main.java must clear encrypted drafts when opt-in disabled')

 const vaultJava=fs.readFileSync(path.join(ROOT,'android','src','Vault.java'),'utf8')
 assert.ok(vaultJava.includes('"AgentHubDraftsV1"'),'Vault.java must use an independent Keystore key alias for opt-in drafts')

 const upSvc=fs.readFileSync(path.join(ROOT,'android','src','UploadService.java'),'utf8')
 assert.ok(upSvc.includes('ACTION_CANCEL_ALL')&&upSvc.includes('stopSelf()'),'UploadService must support cancel and auto-stop on completion')
})
