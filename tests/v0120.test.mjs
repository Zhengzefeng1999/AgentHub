import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import {createHash} from 'node:crypto'
import {makeCore,save} from '../desktop/hub.mjs'
import {attachMessageAnchors} from '../desktop/history.mjs'
import {rootIdFor} from '../desktop/workspace-files.mjs'

const sha=s=>createHash('sha256').update(String(s)).digest('hex')

function httpPostJson(port,endpoint,body,tok){
 return new Promise((resolve,reject)=>{
  const raw=Buffer.from(JSON.stringify(body||{}),'utf8')
  const req=http.request({
   hostname:'127.0.0.1',port,path:endpoint,method:'POST',
   headers:{'Content-Type':'application/json','Authorization':`Bearer ${tok}`,'Content-Length':raw.length}
  },res=>{
   const chunks=[]
   res.on('data',c=>chunks.push(c))
   res.on('end',()=>{
    let json={}
    try{json=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{}
    resolve({status:res.statusCode||0,body:json})
   })
  })
  req.on('error',reject)
  req.write(raw)
  req.end()
 })
}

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
 const post=(endpoint,body={},tok=access)=>httpPostJson(port,endpoint,body,tok)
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

function buildMinimalZip(entries){
 // Minimal valid STORE (method=0) ZIP archive builder for synthetic DOCX tests
 const localParts=[]
 const centralParts=[]
 let offset=0
 for(const {name,data} of entries){
  const nameBuf=Buffer.from(name,'utf8')
  const dataBuf=Buffer.isBuffer(data)?data:Buffer.from(String(data),'utf8')
  const lh=Buffer.alloc(30)
  lh.writeUInt32LE(0x04034b50,0)
  lh.writeUInt16LE(20,4)
  lh.writeUInt16LE(0,6)
  lh.writeUInt16LE(0,8)
  lh.writeUInt32LE(dataBuf.length,18)
  lh.writeUInt32LE(dataBuf.length,22)
  lh.writeUInt16LE(nameBuf.length,26)
  localParts.push(lh,nameBuf,dataBuf)

  const ch=Buffer.alloc(46)
  ch.writeUInt32LE(0x02014b50,0)
  ch.writeUInt16LE(20,4)
  ch.writeUInt16LE(20,6)
  ch.writeUInt16LE(0,8)
  ch.writeUInt16LE(0,10)
  ch.writeUInt32LE(dataBuf.length,20)
  ch.writeUInt32LE(dataBuf.length,24)
  ch.writeUInt16LE(nameBuf.length,28)
  ch.writeUInt32LE(offset,42)
  centralParts.push(ch,nameBuf)

  offset+=lh.length+nameBuf.length+dataBuf.length
 }
 const cdBuf=Buffer.concat(centralParts)
 const eocd=Buffer.alloc(22)
 eocd.writeUInt32LE(0x06054b50,0)
 eocd.writeUInt16LE(entries.length,8)
 eocd.writeUInt16LE(entries.length,10)
 eocd.writeUInt32LE(cdBuf.length,12)
 eocd.writeUInt32LE(offset,16)
 return Buffer.concat([...localParts,cdBuf,eocd])
}

function buildMinimalPdf(pageTexts){
 // Builds a valid multi-page %PDF-1.4 document with uncompressed content streams
 const objs=[]
 objs.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj')
 const kids=[]
 const startObj=3
 for(let i=0;i<pageTexts.length;i++){
  const pNum=startObj+i*2
  const cNum=pNum+1
  kids.push(`${pNum} 0 R`)
  objs.push(`${pNum} 0 obj\n<< /Type /Page /Parent 2 0 R /Contents ${cNum} 0 R >>\nendobj`)
  const stream=`BT /F1 12 Tf (${pageTexts[i]}) Tj ET`
  objs.push(`${cNum} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj`)
 }
 objs.splice(1,0,`2 0 obj\n<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pageTexts.length} >>\nendobj`)
 return Buffer.from(`%PDF-1.4\n${objs.join('\n')}\n%%EOF\n`,'latin1')
}

function buildMinimalWav(dataBytes=2048){
 const buf=Buffer.alloc(44+dataBytes)
 buf.write('RIFF',0,'ascii')
 buf.writeUInt32LE(36+dataBytes,4)
 buf.write('WAVE',8,'ascii')
 buf.write('fmt ',12,'ascii')
 buf.writeUInt32LE(16,16)
 buf.writeUInt16LE(1,20) // PCM
 buf.writeUInt16LE(1,22) // mono
 buf.writeUInt32LE(8000,24)
 buf.writeUInt32LE(8000,28)
 buf.writeUInt16LE(1,32)
 buf.writeUInt16LE(8,34)
 buf.write('data',36,'ascii')
 buf.writeUInt32LE(dataBytes,40)
 buf.fill(0x80,44)
 return buf
}

test('C3: extended file preview (PDF paging, DOCX XML extraction, Audio chunking), corrupt/encrypted/XXE/oversized guards & independent feature switches', async () => {
 const {MAX_TEXT_BYTES,MAX_IMAGE_BYTES}=await import('../desktop/workspace-files.mjs')
 const {previewPdfPage}=await import('../desktop/file-preview.mjs')
 // Existing limits must NEVER be blindly relaxed!
 assert.equal(MAX_TEXT_BYTES,512*1024)
 assert.equal(MAX_IMAGE_BYTES,5*1024*1024)

 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ah-c3-pv-'))
 const ws=path.join(tmp,'docs')
 fs.mkdirSync(ws,{recursive:true})

 // Synthetic valid files
 fs.writeFileSync(path.join(ws,'report.pdf'),buildMinimalPdf(['Page One Summary','Page Two Flood Level 42.35m']))
 fs.writeFileSync(path.join(ws,'corrupt.pdf'),Buffer.from('NOT_A_PDF_DATA'))
 fs.writeFileSync(path.join(ws,'locked.pdf'),Buffer.from('%PDF-1.4\n1 0 obj\n<< /Encrypt 9 0 R >>\nendobj\n%%EOF\n','latin1'))

 const goodXml='<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Design Spec</w:t></w:r></w:p><w:p><w:r><w:t>Flood level &amp; check</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>ColA</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>ColB</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>'
 fs.writeFileSync(path.join(ws,'spec.docx'),buildMinimalZip([{name:'word/document.xml',data:goodXml}]))
 fs.writeFileSync(path.join(ws,'bad.docx'),Buffer.from('broken zip bytes'))
 fs.writeFileSync(path.join(ws,'enc.docx'),Buffer.from([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1,0x00,0x00]))
 const xxeXml='<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><w:document><w:body><w:p><w:r><w:t>&xxe;</w:t></w:r></w:p></w:body></w:document>'
 fs.writeFileSync(path.join(ws,'xxe.docx'),buildMinimalZip([{name:'word/document.xml',data:xxeXml}]))

 fs.writeFileSync(path.join(ws,'clip.wav'),buildMinimalWav(3000))
 fs.writeFileSync(path.join(ws,'spoof.wav'),Buffer.from('this is not audio'))
 fs.writeFileSync(path.join(ws,'.env'),'SECRET=1\n')

 const rootId=rootIdFor(fs.realpathSync(ws))
 const adapter={
  index:async()=>({rows:[],fail:[],capabilities:['Codex'],harnesses:[]}),
  listAllWorkspaceDirs:async()=>[{dir:ws,projectIds:['p-docs']}]
 }

 const hub=await startTempHub({adapter,allowedProjects:[rootId]})
 try{
  // 1. PDF paging (page 1 & page 2), corrupt, encrypted, oversized
  const p1=await hub.post('/files/preview',{rootId,path:'report.pdf',format:'pdf',page:1})
  assert.equal(p1.status,200)
  assert.equal(p1.body.ok,true)
  assert.equal(p1.body.totalPages,2)
  assert.equal(p1.body.page,1)
  assert.ok(p1.body.text.includes('Page One Summary'))

  const p2=await hub.post('/files/preview',{rootId,path:'report.pdf',format:'pdf',page:2})
  assert.equal(p2.status,200)
  assert.equal(p2.body.page,2)
  assert.ok(p2.body.text.includes('Page Two Flood Level'))

  const pBad=await hub.post('/files/preview',{rootId,path:'corrupt.pdf',format:'pdf',page:1})
  assert.equal(pBad.body.ok,false)
  assert.equal(pBad.body.error,'corruptFile')

  const pEnc=await hub.post('/files/preview',{rootId,path:'locked.pdf',format:'pdf',page:1})
  assert.equal(pEnc.body.ok,false)
  assert.equal(pEnc.body.error,'encryptedFile')

  const pOversize=previewPdfPage(ws,'report.pdf',{page:1,maxFileBytes:20})
  assert.equal(pOversize.ok,false)
  assert.equal(pOversize.error,'fileTooLarge')

  // 2. DOCX extraction, corrupt, encrypted, XXE blocked
  const dOk=await hub.post('/files/preview',{rootId,path:'spec.docx',format:'docx'})
  assert.equal(dOk.status,200)
  assert.equal(dOk.body.ok,true)
  assert.equal(dOk.body.blocks[0].type,'heading')
  assert.equal(dOk.body.blocks[0].text,'Design Spec')
  assert.equal(dOk.body.blocks[1].text,'Flood level & check')
  assert.equal(dOk.body.blocks[2].type,'table')

  assert.equal((await hub.post('/files/preview',{rootId,path:'bad.docx',format:'docx'})).body.error,'corruptFile')
  assert.equal((await hub.post('/files/preview',{rootId,path:'enc.docx',format:'docx'})).body.error,'encryptedFile')
  assert.equal((await hub.post('/files/preview',{rootId,path:'xxe.docx',format:'docx'})).body.error,'corruptFile')

  // 3. Audio chunked reading + spoofed magic rejection
  const a1=await hub.post('/files/preview',{rootId,path:'clip.wav',format:'audio',offset:0,chunkBytes:1024})
  assert.equal(a1.status,200)
  assert.equal(a1.body.ok,true)
  assert.equal(a1.body.eof,false)
  assert.equal(a1.body.nextOffset,1024)
  const a2=await hub.post('/files/preview',{rootId,path:'clip.wav',format:'audio',offset:1024,chunkBytes:4096})
  assert.equal(a2.body.eof,true)
  assert.equal(a2.body.nextOffset,a2.body.totalSize)
  assert.equal((await hub.post('/files/preview',{rootId,path:'spoof.wav',format:'audio'})).body.error,'corruptFile')

  // 4. /files/stat returns version & blocks sensitive file
  const stOk=await hub.post('/files/stat',{rootId,path:'report.pdf'})
  assert.equal(stOk.status,200)
  assert.ok(stOk.body.fileVersion)
  const stDeny=await hub.post('/files/stat',{rootId,path:'.env'})
  assert.equal(stDeny.status,403)
  assert.equal(stDeny.body.error,'sensitiveFile')
 }finally{
  await hub.close()
 }

 // 5. Independent format feature switches: disable pdfPreview & docxPreview, keep audioPreview ON
 const dir2=fs.mkdtempSync(path.join(os.tmpdir(),'ah-c3-sw-'))
 const acc2=sha('acc2')
 save(path.join(dir2,'paired.json'),{pairId:sha(acc2).slice(0,16),mode:'tunnel',peer:'tunnel',hash:sha(acc2),control:true,allowedProjects:[rootId],at:Date.now()})
 const core2=makeCore({dir:dir2,adapter,previewFeatures:{pdfPreview:false,docxPreview:false,audioPreview:true}})
 const srv2=core2.createServer({tunnel:true})
 await new Promise(ok=>srv2.listen(0,'127.0.0.1',ok))
 const port2=srv2.address().port
 const post2=(ep,b)=>httpPostJson(port2,ep,b,acc2)
 try{
  const ver=await post2('/version',{})
  assert.equal(ver.body.features.pdfPreview,false)
  assert.equal(ver.body.features.docxPreview,false)
  assert.equal(ver.body.features.audioPreview,true)
  assert.equal((await post2('/files/preview',{rootId,path:'report.pdf',format:'pdf',page:1})).status,403)
  assert.equal((await post2('/files/preview',{rootId,path:'spec.docx',format:'docx'})).status,403)
  assert.equal((await post2('/files/preview',{rootId,path:'clip.wav',format:'audio',offset:0})).status,200)
 }finally{
  srv2.close();srv2.closeAllConnections?.();core2.close()
  fs.rmSync(dir2,{recursive:true,force:true})
  fs.rmSync(tmp,{recursive:true,force:true})
 }
})

test('C4: honest sessionInfo (null not 0), fail-closed /compact with mutual exclusion & notification security contract', async () => {
 let compactCalls=0
 let releaseCompact=null
 const rows=[
  {id:'th-unver',kind:'Codex',key:'k1',title:'未验证压缩会话',time:Date.now(),cwd:os.tmpdir(),workspace:'ws',direct:true},
  {id:'th-ver',kind:'CustomVer',key:'k2',title:'已验证压缩会话',time:Date.now()-100,cwd:os.tmpdir(),workspace:'ws',direct:true}
 ]
 const adapter={
  isKnownKind:k=>['Codex','CustomVer'].includes(k),
  index:async()=>({
   rows,fail:[],capabilities:['Codex','CustomVer'],
   harnesses:[
    {id:'Codex',name:'Codex',protocol:'codex',features:{nativeCompact:'unsupported'}},
    {id:'CustomVer',name:'CustomVer',protocol:'acp',features:{nativeCompact:'verified'}}
   ]
  }),
  history:async(row)=>({
   messages:attachMessageAnchors(row.id,[{role:'assistant',text:'ok'}]),
   partial:false,busy:false,revision:`rev-${row.id}`,
   // Intentionally omit costUsd & contextTokens on th-unver -> must stay null, NEVER 0!
   sessionInfo:row.id==='th-ver'?{model:'model-x',effort:'high',contextTokens:12000,contextWindow:128000,costUsd:null}:{model:null,effort:null,contextTokens:null,contextWindow:null,costUsd:null}
  }),
  compactSession:async({row})=>{
   compactCalls++
   await new Promise(res=>{releaseCompact=res})
   return {ok:true,beforeTokens:12000,afterTokens:3500,summary:'已压缩 70%'}
  },
  runTurn:async()=>{throw Error('should_not_run')}
 }

 const hub=await startTempHub({adapter})
 try{
  // 1. Unknown metrics MUST be null (NEVER 0!)
  const hUnver=await hub.post('/history',{id:'th-unver'})
  assert.equal(hUnver.status,200)
  assert.equal(hUnver.body.sessionInfo.model,null)
  assert.equal(hUnver.body.sessionInfo.costUsd,null,'unknown cost must be null, never 0')
  assert.equal(hUnver.body.sessionInfo.contextTokens,null,'unknown context must be null, never 0')

  const hVer=await hub.post('/history',{id:'th-ver'})
  assert.equal(hVer.body.sessionInfo.model,'model-x')
  assert.equal(hVer.body.sessionInfo.contextTokens,12000)
  assert.equal(hVer.body.sessionInfo.costUsd,null)

  // 2. Missing 2-step confirmed=true -> 400 invalid
  assert.equal((await hub.post('/compact',{id:'th-ver'})).status,400)
  // 3. Unverified harness -> fail-closed 409 unsupported (0 executions)
  assert.equal((await hub.post('/compact',{id:'th-unver',confirmed:true})).status,409)
  assert.equal(compactCalls,0)

  // 4. Verified harness: in-flight mutual exclusion blocks BOTH concurrent /send AND duplicate /compact!
  const pCompact=hub.post('/compact',{id:'th-ver',confirmed:true})
  await new Promise(r=>setTimeout(r,40))
  const concurrentSend=await hub.post('/send',{id:'th-ver',text:'hello',clientRequestId:'11111111-1111-4111-8111-111111111111'})
  assert.equal(concurrentSend.status,409)
  assert.equal(concurrentSend.body.error,'busy')
  const dupCompact=await hub.post('/compact',{id:'th-ver',confirmed:true})
  assert.equal(dupCompact.status,409)
  assert.equal(dupCompact.body.error,'busy')
  releaseCompact()
  const cRes=await pCompact
  assert.equal(cRes.status,200)
  assert.equal(cRes.body.ok,true)
  assert.equal(cRes.body.afterTokens,3500)
  assert.equal(compactCalls,1)
 }finally{
  await hub.close()
 }

 // 5. Static contract check on Android notification hygiene (dedup FIFO, pairFp binding, lockscreen VISIBILITY_PRIVATE)
 const tsJava=fs.readFileSync(path.join(process.cwd(),'android/src/TaskSyncService.java'),'utf8')
 assert.ok(tsJava.includes('removeEldestEntry'), 'TaskSyncService must use bounded FIFO dedup map (not seenAlerts.clear())')
 assert.equal(tsJava.includes('seenAlerts.clear()'),false,'TaskSyncService must not wipe dedup history via clear()')
 assert.ok(tsJava.includes('putExtra("dl_pair_fp", pairFp)'),'TaskSyncService must stamp pairing fingerprint on notification intents')
 assert.ok(tsJava.includes('VISIBILITY_PRIVATE'),'TaskSyncService must keep lockscreen notifications VISIBILITY_PRIVATE')
 const mainJava=fs.readFileSync(path.join(process.cwd(),'android/src/Main.java'),'utf8')
 assert.ok(mainJava.includes('staleNotification'),'Main.java must reject stale/revoked notifications via pair fingerprint check')
})
