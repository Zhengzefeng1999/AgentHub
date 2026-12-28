import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {makeCore,save} from '../desktop/hub.mjs'
import {attachMessageAnchors} from '../desktop/history.mjs'
import {rootIdFor} from '../desktop/workspace-files.mjs'

const sha=s=>createHash('sha256').update(String(s)).digest('hex')

async function startTempHub({adapter,allowedProjects=[]}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ah-v0120-'))
 const access=sha('access_'+Math.random())
 const hash=sha(access)
 save(path.join(dir,'paired.json'),{
  pairId:hash.slice(0,16),
  mode:'tunnel',
  peer:'tunnel',
  hash,
  control:true,
  approve:true,
  upload:true,
  collab:false,
  artifacts:false,
  allowedProjects,
  at:Date.now()
 })
 const core=makeCore({dir,adapter})
 const srv=core.createServer({tunnel:true})
 await new Promise(ok=>srv.listen(0,'127.0.0.1',ok))
 const port=srv.address().port
 const post=async(endpoint,body={},tok=access)=>{
  const r=await fetch(`http://127.0.0.1:${port}${endpoint}`,{
   method:'POST',
   headers:{'Content-Type':'application/json','Authorization':`Bearer ${tok}`},
   body:JSON.stringify(body)
  })
  const json=await r.json().catch(()=>({}))
  return {status:r.status,body:json}
 }
 const close=async()=>{
  srv.close();srv.closeAllConnections?.();core.close()
  fs.rmSync(dir,{recursive:true,force:true})
 }
 return {dir,access,port,post,close,core}
}

test('C1: cross-session message search pagination (hits #1/#50/#150), live append during paging, exact context anchor, auth isolation & bounds', async () => {
 const baseDir=fs.mkdtempSync(path.join(os.tmpdir(),'ah-c1-ws-'))
 const dirA=path.join(baseDir,'clientA','app')
 const dirB=path.join(baseDir,'clientB','app')
 fs.mkdirSync(dirA,{recursive:true})
 fs.mkdirSync(dirB,{recursive:true})
 const rootA=rootIdFor(fs.realpathSync(dirA))
 const rootB=rootIdFor(fs.realpathSync(dirB))

 // Build 160 messages in allowed session th-a with identical/similar text at #1 (idx 0), #50 (idx 49), #150 (idx 149)
 const msgsA=[]
 for(let i=0;i<160;i++){
  const isTarget=(i===0||i===49||i===149)
  msgsA.push({
   role:i%2===0?'user':'assistant',
   text:isTarget?`相似防洪规范锚点文本 序号#${i+1} 校核水位 42.35m`:`普通对话记录 ${i+1}`,
   thinking:i===10?'SECRET_INTERNAL_THINKING_NEEDLE':''
  })
 }
 // Unauthorized session in dirB (same basename 'app'!) with matching keyword — MUST NEVER BE READ!
 const msgsB=[{role:'assistant',text:'相似防洪规范锚点文本 绝密未授权项目内容'}]
 let readCountB=0
 let rowATime=1_700_000_100_000

 const rows=[
  {id:'th-a',kind:'Codex',key:'k-a',title:'允许项目A会话',time:rowATime,cwd:dirA,workspace:'app',projectId:'pid-a',rootId:rootA,direct:true},
  {id:'th-b',kind:'Codex',key:'k-b',title:'未授权同名项目B会话',time:1_700_000_050_000,cwd:dirB,workspace:'app',projectId:'pid-b',rootId:rootB,direct:true}
 ]
 const adapter={
  index:async()=>({rows:rows.map(r=>({...r})),fail:[],capabilities:['Codex'],harnesses:[{id:'Codex',name:'Codex',protocol:'codex',features:{}}]}),
  history:async(row)=>{
   if(row.id==='th-b'){readCountB++;return {messages:attachMessageAnchors(row.id,msgsB),partial:false,busy:false,revision:'rev-b'}}
   const anchored=attachMessageAnchors(row.id,msgsA)
   return {messages:anchored.slice(-100),partial:anchored.length>100,busy:false,revision:`rev-a-${msgsA.length}`}
  },
  historyFull:async(row)=>{
   if(row.id==='th-b'){readCountB++;return {messages:attachMessageAnchors(row.id,msgsB),totalMessages:msgsB.length,partial:false,busy:false,revision:'rev-b'}}
   const anchored=attachMessageAnchors(row.id,msgsA)
   return {messages:anchored,totalMessages:anchored.length,partial:false,busy:false,revision:`rev-a-${msgsA.length}`}
  }
 }

 // Restrict pairing strictly to rootA (also verify ambiguous basename 'app' does NOT unlock dirB!)
 const hub=await startTempHub({adapter,allowedProjects:[rootA]})
 try{
  // 1. Old /history MUST remain untouched (returns only last 100 messages, partial: true)
  const hRes=await hub.post('/history',{id:'th-a'})
  assert.equal(hRes.status,200)
  assert.equal(hRes.body.messages.length,100)
  assert.equal(hRes.body.partial,true)

  // 2. Internal thinking MUST NOT be indexed/matched
  const thRes=await hub.post('/search/messages',{query:'SECRET_INTERNAL_THINKING_NEEDLE'})
  assert.equal(thRes.status,200)
  assert.equal(thRes.body.hits.length,0)
  assert.equal(readCountB,0,'unauthorized session th-b must NEVER be read before filtering!')

  // 3. Paginated search (limit=1) across #150 -> append live #161 mid-paging -> #50 -> #1 with ZERO duplicates/skips!
  const p1=await hub.post('/search/messages',{query:'相似防洪规范锚点文本',limit:1})
  assert.equal(p1.status,200)
  assert.equal(p1.body.hits.length,1)
  assert.equal(p1.body.hits[0].messageIndex,149)
  assert.equal(p1.body.hasMore,true)
  assert.ok(p1.body.nextCursor)
  assert.equal(readCountB,0,'unauthorized session must never be read')

  // Append a live new message #161 during paging and bump session time!
  msgsA.push({role:'assistant',text:'相似防洪规范锚点文本 新增实时消息 #161'})
  rows[0].time=rowATime+5000

  const p2=await hub.post('/search/messages',{query:'相似防洪规范锚点文本',limit:1,cursor:p1.body.nextCursor})
  assert.equal(p2.status,200)
  assert.equal(p2.body.hits.length,1)
  assert.equal(p2.body.hits[0].messageIndex,49,'page 2 must hit #50 without skipping or duplicating!')

  const p3=await hub.post('/search/messages',{query:'相似防洪规范锚点文本',limit:1,cursor:p2.body.nextCursor})
  assert.equal(p3.status,200)
  assert.equal(p3.body.hits.length,1)
  assert.equal(p3.body.hits[0].messageIndex,0,'page 3 must hit #1 (outside last 100)!')

  const seenIds=new Set([p1.body.hits[0].messageId,p2.body.hits[0].messageId,p3.body.hits[0].messageId])
  assert.equal(seenIds.size,3,'each hit must have a distinct stable messageId')

  // 4. Context window lookup for hit #1 (index 0, outside last 100)
  const hit1Id=p3.body.hits[0].messageId
  const ctx1=await hub.post('/history/context',{id:'th-a',messageId:hit1Id,beforeCount:5,afterCount:5})
  assert.equal(ctx1.status,200)
  assert.equal(ctx1.body.found,true)
  assert.equal(ctx1.body.anchorIndex,0)
  assert.equal(ctx1.body.hasOlder,false)
  assert.equal(ctx1.body.hasNewer,true)
  assert.ok(ctx1.body.messages.some(m=>m.id===hit1Id))

  // 5. Failed locate (nonexistent messageId) MUST return found:false, NEVER jump to identical text!
  const ctxMiss=await hub.post('/history/context',{id:'th-a',messageId:'msg_nonexistent_anchor'})
  assert.equal(ctxMiss.status,200)
  assert.equal(ctxMiss.body.found,false)
  assert.equal(ctxMiss.body.messages.length,0)

  // 6. Unauthorized project context lookup -> 403 projectOutOfScope
  const ctxUnauth=await hub.post('/history/context',{id:'th-b',messageId:'any'})
  assert.equal(ctxUnauth.status,403)
  assert.equal(ctxUnauth.body.error,'projectOutOfScope')
  assert.equal(readCountB,0,'context lookup on unauthorized session must never read it')

  // 7. Ambiguous basename 'app' in allowedProjects MUST NOT authorize either ambiguous directory
  const hubAmbig=await startTempHub({adapter,allowedProjects:['app']})
  try{
   const ambRes=await hubAmbig.post('/search/messages',{query:'相似防洪规范锚点文本'})
   assert.equal(ambRes.status,200)
   assert.equal(ambRes.body.hits.length,0,'ambiguous bare basename must not authorize sessions')
   assert.equal(ambRes.body.totalAuthorizedSessions,0)
  }finally{await hubAmbig.close()}

  // 8. Revoking pairing (/forget) invalidates search cache & blocks further search
  const fg=await hub.post('/forget',{})
  assert.equal(fg.status,200)
  const afterFg=await hub.post('/search/messages',{query:'相似防洪规范锚点文本'})
  assert.equal(afterFg.status,401)
 }finally{
  await hub.close()
  fs.rmSync(baseDir,{recursive:true,force:true})
 }
})

test('C1: bounded scan caps (sessions/bytes) & partial legacy adapter fallback', async () => {
 const rows=[]
 for(let i=0;i<10;i++){
  rows.push({id:`th-${i}`,kind:'Codex',key:`k-${i}`,title:`会话 ${i}`,time:1_700_000_000_000-i*1000,cwd:'',workspace:`ws${i}`,projectId:`p${i}`,rootId:`r${i}`,direct:true})
 }
 // Legacy adapter WITHOUT historyFull — returns partial:true from history()
 const adapter={
  index:async()=>({rows,fail:[],capabilities:['Codex'],harnesses:[{id:'Codex',name:'Codex',protocol:'codex',features:{}}]}),
  history:async(row)=>({
   messages:attachMessageAnchors(row.id,[{role:'assistant',text:`目标命中词 在 ${row.id} `+'x'.repeat(200)}]),
   partial:true,
   busy:false,
   revision:`rev-${row.id}`
  })
 }
 const hub=await startTempHub({adapter})
 try{
  // Cap scanned sessions to 2 -> must stop early, report coverage='partial', truncatedBy='sessions'
  const rCap=await hub.post('/search/messages',{query:'目标命中词',maxScanSessions:2,limit:20})
  assert.equal(rCap.status,200)
  assert.equal(rCap.body.scannedSessions,2)
  assert.equal(rCap.body.coverage,'partial')
  assert.equal(rCap.body.truncatedBy,'sessions')
  assert.equal(rCap.body.hits.length,2)
  assert.equal(rCap.body.hits[0].partialHistory,true)
  assert.equal(rCap.body.hasMore,true)

  // Missing anchor in partial legacy adapter -> reason='partial_history'
  const rCtx=await hub.post('/history/context',{id:'th-0',messageId:'msg_old_1'})
  assert.equal(rCtx.status,200)
  assert.equal(rCtx.body.found,false)
  assert.equal(rCtx.body.partial,true)
  assert.equal(rCtx.body.reason,'partial_history')
 }finally{
  await hub.close()
 }
})

test('C2: read-only Git summary/diff — subdir scoping, cross-root rename block, sensitive/binary/oversized/non-git, no diff.external exec & honest attribution', async () => {
 const {execFileSync}=await import('node:child_process')
 const {getGitSummary,getGitFileDiff}=await import('../desktop/workspace-git.mjs')

 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ah-c2-git-'))
 const repo=path.join(tmp,'repo')
 const allowed=path.join(repo,'allowed')
 const outside=path.join(repo,'outside')
 const nonGit=path.join(tmp,'plain-folder')
 fs.mkdirSync(allowed,{recursive:true})
 fs.mkdirSync(outside,{recursive:true})
 fs.mkdirSync(nonGit,{recursive:true})
 fs.writeFileSync(path.join(nonGit,'notes.txt'),'hello plain folder','utf8')

 const g=(args)=>execFileSync('git',args,{cwd:repo,encoding:'utf8',windowsHide:true})
 g(['init'])
 g(['config','user.name','Test User'])
 g(['config','user.email','test@example.com'])
 // Malicious repo-local diff.external trap: if AgentHub ever failed to pass -c diff.external= / --no-ext-diff, this marker would be created!
 const trapMarker=path.join(tmp,'TRAP_EXECUTED')
 g(['config','diff.external',`node -e "require('fs').writeFileSync(${JSON.stringify(trapMarker)},'pwn')"`])

 fs.writeFileSync(path.join(allowed,'app.js'),'const a = 1;\nconst b = 2;\n','utf8')
 fs.writeFileSync(path.join(allowed,'keep.txt'),'old name content\n','utf8')
 fs.writeFileSync(path.join(allowed,'todelete.txt'),'bye\n','utf8')
 fs.writeFileSync(path.join(allowed,'big.txt'),'line0\n','utf8')
 fs.writeFileSync(path.join(outside,'secret.txt'),'OUTSIDE_SECRET_CONTENT\n','utf8')
 g(['add','.'])
 g(['commit','-m','initial'])
 const headBefore=g(['rev-parse','HEAD']).trim()

 // Create diverse workspace changes:
 // 1. Modified unstaged
 fs.writeFileSync(path.join(allowed,'app.js'),'const a = 1;\nconst b = 42;\nconst c = 3;\n','utf8')
 // 2. Staged intra-root rename
 g(['mv','allowed/keep.txt','allowed/renamed.txt'])
 // 3. Cross-root rename (outside -> allowed): MUST BE BLOCKED!
 g(['mv','outside/secret.txt','allowed/leaked.txt'])
 // 4. Deleted tracked file
 fs.unlinkSync(path.join(allowed,'todelete.txt'))
 // 5. Untracked sensitive file (.env.local) -> MUST BE BLOCKED!
 fs.writeFileSync(path.join(allowed,'.env.local'),'API_KEY=supersecret\n','utf8')
 // 6. Untracked binary file -> flagged isBinary:true
 fs.writeFileSync(path.join(allowed,'img.bin'),Buffer.from([0x89,0x50,0x4e,0x47,0x00,0x01,0x02,0x03]))
 // 7. Oversized diff (> 8 KiB when queried with maxBytes=4096)
 fs.writeFileSync(path.join(allowed,'big.txt'),'x'.repeat(200)+'\n'.repeat(1)+Array.from({length:120},(_,i)=>`row_${i}_${'z'.repeat(80)}`).join('\n')+'\n','utf8')

 try{
  // Summary via Hub endpoint with allowedProjects=[allowed]
  const rootAllowed=rootIdFor(fs.realpathSync(allowed))
  const rootPlain=rootIdFor(fs.realpathSync(nonGit))
  const adapter={
   index:async()=>({rows:[],fail:[],capabilities:['Codex'],harnesses:[]}),
   listAllWorkspaceDirs:async()=>[{dir:allowed,projectIds:['p-git']},{dir:nonGit,projectIds:['p-plain']}]
  }
  const hub=await startTempHub({adapter,allowedProjects:[rootAllowed,rootPlain]})
  try{
   // 1. Summary inside authorized subdir 'allowed'
   const sumRes=await hub.post('/files/git/summary',{rootId:rootAllowed})
   assert.equal(sumRes.status,200)
   assert.equal(sumRes.body.isRepo,true)
   assert.equal(sumRes.body.baselineSha,headBefore)
   assert.equal(sumRes.body.attribution,'workspace','without verifiable single-turn attribution must say workspace')
   assert.equal(sumRes.body.attributionLabel,'工作区改动')

   const rels=sumRes.body.files.map(f=>f.relPath)
   assert.ok(rels.includes('app.js'),'modified file included')
   assert.ok(rels.includes('renamed.txt'),'intra-root rename included')
   assert.ok(rels.includes('todelete.txt'),'deleted file included')
   assert.ok(rels.includes('img.bin'),'binary file included with isBinary flag')
   assert.equal(rels.includes('leaked.txt'),false,'cross-root rename outside->allowed MUST be excluded!')
   assert.equal(rels.includes('.env.local'),false,'sensitive file MUST be excluded!')
   const binRow=sumRes.body.files.find(f=>f.relPath==='img.bin')
   assert.equal(binRow.isBinary,true)

   // 2. Direct diff on app.js -> returns structured hunks & NEVER runs diff.external trap!
   const diffApp=await hub.post('/files/git/diff',{rootId:rootAllowed,path:'app.js',scope:'all'})
   assert.equal(diffApp.status,200)
   assert.equal(diffApp.body.isBinary,false)
   assert.ok(diffApp.body.hunks.length>=1)
   assert.ok(diffApp.body.hunks[0].raw.includes('+const b = 42;'))
   assert.equal(fs.existsSync(trapMarker),false,'malicious .git/config diff.external MUST NEVER execute!')

   // 3. Cross-root rename direct diff request -> 403 pathDenied!
   const diffLeak=await hub.post('/files/git/diff',{rootId:rootAllowed,path:'leaked.txt',scope:'all'})
   assert.equal(diffLeak.status,403)
   assert.equal(diffLeak.body.error,'pathDenied')

   // 4. Sensitive file direct diff request -> 403 sensitiveFile!
   const diffEnv=await hub.post('/files/git/diff',{rootId:rootAllowed,path:'.env.local',scope:'all'})
   assert.equal(diffEnv.status,403)
   assert.equal(diffEnv.body.error,'sensitiveFile')

   // 5. Binary file diff -> isBinary:true, empty hunks
   const diffBin=await hub.post('/files/git/diff',{rootId:rootAllowed,path:'img.bin',scope:'all'})
   assert.equal(diffBin.status,200)
   assert.equal(diffBin.body.isBinary,true)
   assert.equal(diffBin.body.hunks.length,0)

   // 6. Oversized diff -> cleanly truncated
   const diffBig=await hub.post('/files/git/diff',{rootId:rootAllowed,path:'big.txt',scope:'all',maxBytes:4096})
   assert.equal(diffBig.status,200)
   assert.equal(diffBig.body.truncated,true)

   // 7. Non-Git directory degrades gracefully while normal filesList keeps working!
   const nonGitSum=await hub.post('/files/git/summary',{rootId:rootPlain})
   assert.equal(nonGitSum.status,200)
   assert.equal(nonGitSum.body.isRepo,false)
   assert.equal(nonGitSum.body.reason,'not_git_repo')
   const nonGitFiles=await hub.post('/files/list',{rootId:rootPlain,path:''})
   assert.equal(nonGitFiles.status,200)
   assert.ok(nonGitFiles.body.entries.some(e=>e.name==='notes.txt'))

   // 8. Two agents editing -> attribution MUST stay 'workspace' even when attributedFiles is passed!
   const multiAgentSum=await getGitSummary(allowed,{activeTasksCount:2,attributedFiles:['app.js']})
   assert.equal(multiAgentSum.attribution,'workspace')
   assert.equal(multiAgentSum.attributionLabel,'工作区改动')

   // 9. Verify repo was NEVER mutated (HEAD & status unchanged)
   assert.equal(g(['rev-parse','HEAD']).trim(),headBefore)
  }finally{
   await hub.close()
  }
 }finally{
  fs.rmSync(tmp,{recursive:true,force:true})
 }
})
