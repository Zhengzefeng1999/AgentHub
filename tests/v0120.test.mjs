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
 // Real PDF renderer requires the font resource, page geometry and xref.
 const objs=['<< /Type /Catalog /Pages 2 0 R >>','', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
 const kids=[]
 for(const text of pageTexts){
  const num=objs.length+1
  kids.push(num+' 0 R')
  objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 300] /Resources << /Font << /F1 3 0 R >> >> /Contents '+(num+1)+' 0 R >>')
  const stream='BT /F1 12 Tf 20 160 Td ('+text+') Tj ET'
  objs.push('<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream')
 }
 objs[1]='<< /Type /Pages /Kids ['+kids.join(' ')+'] /Count '+kids.length+' >>'
 let body='%PDF-1.4\n',xref='xref\n0 '+(objs.length+1)+'\n0000000000 65535 f \n'
 for(const [i,obj] of objs.entries()){
  xref+=String(body.length).padStart(10,'0')+' 00000 n \n'
  body+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'
 }
 return Buffer.from(body+xref+'trailer\n<< /Size '+(objs.length+1)+' /Root 1 0 R >>\nstartxref\n'+body.length+'\n%%EOF\n','latin1')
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
  assert.equal(Buffer.from(p1.body.imageBase64,'base64').subarray(0,3).toString('hex'),'ffd8ff')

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

test('C5 + X4: honest follow-up queue, steer turn-binding, cancel-vs-execute race, capability toggle off, server restart & zero new-turn pollution', async () => {
 const {createRequire}=await import('node:module')
 const require=createRequire(import.meta.url)
 const NQ=require(path.join(process.cwd(),'android/assets/queue-state.js'))

 // 1. Standalone queue-state.js invariants
 const nqm=NQ.createNativeQueueManager({debugInvariants:true})
 const r1=nqm.recordEnqueued({queueItemId:'qi-1',host:'lap',pairId:'p1',kind:'Ver',threadId:'th-1',clientRequestId:'cid-1',text:'下一轮追问',status:'queued'})
 assert.equal(r1.ok,true)
 assert.equal(r1.item.canCancel,true)
 // Idempotent replay for same clientRequestId
 const r1Dup=nqm.recordEnqueued({queueItemId:'qi-2-dup',host:'lap',pairId:'p1',kind:'Ver',threadId:'th-1',clientRequestId:'cid-1',text:'下一轮追问',status:'queued'})
 assert.equal(r1Dup.idempotent,true)
 assert.equal(r1Dup.item.queueItemId,'qi-1')
 // Uncertain cancel -> verify (disables duplicate cancel, keeps checkStatus!)
 const rVer=nqm.applyCancelOutcome('qi-1',{outcome:'unconfirmed',reason:'timeout'})
 assert.equal(rVer.item.status,'verify')
 assert.equal(rVer.item.canCancel,false,'verify state must disable duplicate cancel!')
 assert.equal(rVer.item.canCheckStatus,true,'verify state must remain queryable!')
 // Reconcile to terminal executed -> irreversible (subsequent cancelled MUST be ignored!)
 const rExec=nqm.reconcileStatus('qi-1',{status:'executed'})
 assert.equal(rExec.item.status,'executed')
 const rRegress=nqm.reconcileStatus('qi-1',{status:'cancelled'})
 assert.equal(rRegress.ignored,true)
 assert.equal(nqm.get('qi-1').status,'executed','terminal executed must be irreversible!')

 // 2. Built-in harnesses MUST honestly declare queue:'unsupported' and steer:'unsupported'
 const {harnessFeatures,BUILTINS}=await import('../desktop/harnesses.mjs')
 for(const b of BUILTINS){
  const f=harnessFeatures(b)
  assert.equal(f.queue,'unsupported',`${b.id} must honestly keep queue unsupported`)
  assert.equal(f.steer,'unsupported',`${b.id} must honestly keep steer unsupported`)
 }

 // 3. Server protocol + X4 (enqueue -> cancel-vs-exec race -> server restart -> new turn starts -> reconnect only queries original item)
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ah-c5-x4-'))
 const access=sha('c5_access')
 const hash=sha(access)
 save(path.join(dir,'paired.json'),{
  pairId:hash.slice(0,16),mode:'tunnel',peer:'tunnel',hash,control:true,approve:true,upload:true,at:Date.now()
 })
 let queueCapEnabled=true
 let liveTurn={instanceId:'inst-1',turnId:'turn-1'}
 let enqueueExecCount=0,steerExecCount=0,abortExecCount=0
 let cancelMode='uncertain' // first cancel times out/uncertain during race
 let backendItemStatus='executed' // target actually executed qi-x4 once during the race!
 const queriedIds=[]

 const makeAdapter=()=>({
  isKnownKind:k=>['Codex','VerQ'].includes(k),
  index:async()=>({
   rows:[
    {id:'th-unver',kind:'Codex',key:'k0',title:'普通会话',time:Date.now(),cwd:os.tmpdir(),direct:true,busy:true},
    {id:'th-ver',kind:'VerQ',key:'k1',title:'支持原生队列会话',time:Date.now(),cwd:os.tmpdir(),direct:true,busy:true}
   ],
   fail:[],capabilities:['Codex','VerQ'],
   harnesses:[
    {id:'Codex',name:'Codex',protocol:'codex',features:{queue:'unsupported',steer:'unsupported'}},
    {id:'VerQ',name:'VerQ',protocol:'acp',features:{queue:queueCapEnabled?'verified':'unsupported',steer:'verified'}}
   ]
  }),
  history:async(row)=>({
   messages:attachMessageAnchors(row.id,[{role:'assistant',text:'running'}]),
   partial:false,busy:true,revision:'rev-1',
   activeTurn:row.id==='th-ver'?{...liveTurn}:null
  }),
  enqueueFollowUp:async({clientRequestId})=>{
   enqueueExecCount++
   return {ok:true,queueItemId:'qi-x4-'+enqueueExecCount,instanceId:liveTurn.instanceId,turnId:liveTurn.turnId,status:'queued'}
  },
  queryQueueItem:async({queueItemId})=>{
   queriedIds.push(queueItemId)
   return {status:backendItemStatus,reason:'target_confirmed'}
  },
  cancelQueueItem:async()=>{
   if(cancelMode==='uncertain')throw Error('network_race')
   if(cancelMode==='executed')return {outcome:'already_executed'}
   return {outcome:'cancelled'}
  },
  steerTurn:async({expectedInstanceId,expectedTurnId})=>{
   if(expectedInstanceId!==liveTurn.instanceId||expectedTurnId!==liveTurn.turnId)throw Error('turn_changed')
   steerExecCount++
   return {ok:true}
  },
  abortSession:async()=>{abortExecCount++;return true}
 })

 // Boot Server #1
 let core1=makeCore({dir,adapter:makeAdapter()})
 let srv1=core1.createServer({tunnel:true})
 await new Promise(ok=>srv1.listen(0,'127.0.0.1',ok))
 let port1=srv1.address().port
 try{
  // Unverified harness -> fail-closed 409 unsupported (0 upstream calls)
  assert.equal((await httpPostJson(port1,'/queue/enqueue',{id:'th-unver',text:'hi',clientRequestId:'cid_unver_1'},access)).status,409)
  assert.equal((await httpPostJson(port1,'/steer',{id:'th-unver',text:'hi',expectedInstanceId:'inst-1',expectedTurnId:'turn-1',clientRequestId:'cid_steer_0'},access)).status,409)
  assert.equal(enqueueExecCount,0)
  assert.equal(steerExecCount,0)

  // Verified harness: enqueue + idempotent replay + conflict rejection
  const enq1=await httpPostJson(port1,'/queue/enqueue',{id:'th-ver',text:'下一轮请跑回归',clientRequestId:'cid_x4_main'},access)
  assert.equal(enq1.status,200)
  assert.equal(enq1.body.item.queueItemId,'qi-x4-1')
  const enqReplay=await httpPostJson(port1,'/queue/enqueue',{id:'th-ver',text:'下一轮请跑回归',clientRequestId:'cid_x4_main'},access)
  assert.equal(enqReplay.body.idempotent,true)
  assert.equal(enqueueExecCount,1,'idempotent replay must execute at most once!')
  const enqConflict=await httpPostJson(port1,'/queue/enqueue',{id:'th-ver',text:'被篡改内容',clientRequestId:'cid_x4_main'},access)
  assert.equal(enqConflict.status,409)

  // Steer exact turn match succeeds; stale turn rejects 409 turn_changed WITHOUT aborting or enqueueing!
  const stOk=await httpPostJson(port1,'/steer',{id:'th-ver',text:'顺便检查日志',expectedInstanceId:'inst-1',expectedTurnId:'turn-1',clientRequestId:'cid_steer_1'},access)
  assert.equal(stOk.status,200)
  assert.equal(steerExecCount,1)
  const stStale=await httpPostJson(port1,'/steer',{id:'th-ver',text:'过时补充',expectedInstanceId:'inst-1',expectedTurnId:'turn-old',clientRequestId:'cid_steer_2'},access)
  assert.equal(stStale.status,409)
  assert.equal(stStale.body.error,'turn_changed')
  assert.equal(enqueueExecCount,1,'rejected steer must NEVER convert to next-turn queue!')
  assert.equal(abortExecCount,0,'rejected steer must NEVER abort old turn!')

  // Cancel-vs-execute race returns uncertain -> persisted as 'verify' in SQLite!
  const cxlRace=await httpPostJson(port1,'/queue/cancel',{queueItemId:'qi-x4-1'},access)
  assert.equal(cxlRace.body.outcome,'verify')
  assert.equal(cxlRace.body.item.status,'verify')
 }finally{
  srv1.close();srv1.closeAllConnections?.();core1.close()
 }

 // X4: Server RESTARTS while capability toggle turns OFF and Turn 2 ('turn-2') starts!
 queueCapEnabled=false
 liveTurn={instanceId:'inst-1',turnId:'turn-2'}
 const core2=makeCore({dir,adapter:makeAdapter()})
 const srv2=core2.createServer({tunnel:true})
 await new Promise(ok=>srv2.listen(0,'127.0.0.1',ok))
 const port2=srv2.address().port
 try{
  // Capability toggle off blocks NEW enqueues, yet existing qi-x4-1 remains queryable & settles to target truth ('executed')!
  assert.equal((await httpPostJson(port2,'/queue/enqueue',{id:'th-ver',text:'新入队',clientRequestId:'cid_after_off'},access)).status,409)
  const stAfterRestart=await httpPostJson(port2,'/queue/status',{queueItemId:'qi-x4-1'},access)
  assert.equal(stAfterRestart.status,200)
  assert.equal(stAfterRestart.body.found,true)
  assert.equal(stAfterRestart.body.item.status,'executed')
  assert.deepEqual(queriedIds,['qi-x4-1'],'reconnect must ONLY query original queueItemId!')
  assert.equal(enqueueExecCount,1,'original intent executed at most once across restart!')
  // Trying to steer Turn 1 after Turn 2 started -> 409 turn_changed, never touches Turn 2!
  const stOldTurn=await httpPostJson(port2,'/steer',{id:'th-ver',text:'别碰新轮次',expectedInstanceId:'inst-1',expectedTurnId:'turn-1',clientRequestId:'cid_steer_x4'},access)
  assert.equal(stOldTurn.status,409)
  assert.equal(steerExecCount,1,'Turn 2 must NOT be affected by Turn 1 steer!')
 }finally{
  srv2.close();srv2.closeAllConnections?.();core2.close()
  fs.rmSync(dir,{recursive:true,force:true})
 }
})

test('X3: search old message -> Git diff -> file updates -> revoke project permission -> blocks all reads & writes cleanly', async () => {
 const {execFileSync}=await import('node:child_process')
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'ah-x3-'))
 const repo=path.join(tmp,'proj')
 fs.mkdirSync(repo,{recursive:true})
 const g=(args)=>execFileSync('git',args,{cwd:repo,encoding:'utf8',windowsHide:true})
 g(['init']);g(['config','user.name','T']);g(['config','user.email','t@e.com'])
 fs.writeFileSync(path.join(repo,'calc.js'),'export const v = 1;\n','utf8')
 g(['add','.']);g(['commit','-m','init'])
 fs.writeFileSync(path.join(repo,'calc.js'),'export const v = 2;\n','utf8')

 const rootProj=rootIdFor(fs.realpathSync(repo))
 const msgs=Array.from({length:120},(_,i)=>({role:i%2===0?'user':'assistant',text:i===0?'X3_ANCIENT_ANCHOR_MSG':`msg ${i}`}))
 const adapter={
  index:async()=>({rows:[{id:'th-x3',kind:'Codex',key:'kx3',title:'X3会话',time:Date.now(),cwd:repo,workspace:'proj',projectId:'p-x3',rootId:rootProj,direct:true}],fail:[],capabilities:['Codex'],harnesses:[{id:'Codex',name:'Codex',protocol:'codex',features:{}}]}),
  history:async(row)=>({messages:attachMessageAnchors(row.id,msgs).slice(-100),partial:true,busy:false,revision:'rev-x3'}),
  historyFull:async(row)=>({messages:attachMessageAnchors(row.id,msgs),totalMessages:msgs.length,partial:false,busy:false,revision:'rev-x3'}),
  listAllWorkspaceDirs:async()=>[{dir:repo,projectIds:['p-x3']}]
 }
 const hub=await startTempHub({adapter,allowedProjects:[rootProj]})
 try{
  // 1. Search ancient message #1 & load context
  const s1=await hub.post('/search/messages',{query:'X3_ANCIENT_ANCHOR_MSG'})
  assert.equal(s1.body.hits.length,1)
  const hitId=s1.body.hits[0].messageId
  const ctx=await hub.post('/history/context',{id:'th-x3',messageId:hitId})
  assert.equal(ctx.body.found,true)

  // 2. Read Git diff v1 -> file updates on disk -> stat version changes!
  const d1=await hub.post('/files/git/diff',{rootId:rootProj,path:'calc.js',scope:'all'})
  assert.equal(d1.status,200)
  const v1=d1.body.fileVersion
  await new Promise(r=>setTimeout(r,20))
  fs.writeFileSync(path.join(repo,'calc.js'),'export const v = 999;\n','utf8')
  const st2=await hub.post('/files/stat',{rootId:rootProj,path:'calc.js'})
  assert.notEqual(st2.body.fileVersion,v1,'file version must change after disk update')

  // 3. Revoke project permission in paired.json (allowedProjects -> different root!)
  const pairedFile=path.join(hub.dir,'paired.json')
  const pCfg=JSON.parse(fs.readFileSync(pairedFile,'utf8'))
  pCfg.allowedProjects=['other_unrelated_root_id']
  save(pairedFile,pCfg)

  // Every read route (search, context, git diff, file stat) MUST now deny access to proj!
  const sRev=await hub.post('/search/messages',{query:'X3_ANCIENT_ANCHOR_MSG'})
  assert.equal(sRev.body.hits.length,0,'revoked project must yield 0 search hits')
  const ctxRev=await hub.post('/history/context',{id:'th-x3',messageId:hitId})
  assert.equal(ctxRev.status,403)
  assert.equal((await hub.post('/files/git/diff',{rootId:rootProj,path:'calc.js',scope:'all'})).status,404)
  assert.equal((await hub.post('/files/stat',{rootId:rootProj,path:'calc.js'})).status,404)
 }finally{
  await hub.close()
  fs.rmSync(tmp,{recursive:true,force:true})
 }
})

test('G5 Regressions (H1-H4, M3-M5, L1, L3-L4): pending_ promotion, SQLite status/cancel race, allowedProjects on C4/C5, concurrent reqHash conflict, M4 newerActivity partial, M5 bad XML entity, L1 unborn git', async () => {
 const {createRequire}=await import('node:module')
 const {execFileSync}=await import('node:child_process')
 const require=createRequire(import.meta.url)
 const NQ=require(path.join(process.cwd(),'android/assets/queue-state.js'))
 const {parseDocxXmlBlocks}=await import('../desktop/file-preview.mjs')
 const {getGitSummary,getGitFileDiff}=await import('../desktop/workspace-git.mjs')

 // H1: pending_<cid> placeholder MUST promote atomically to real queueItemId + real status even if pairId arrived later!
 const nqm=NQ.createNativeQueueManager({debugInvariants:true})
 nqm.recordEnqueued({queueItemId:'pending_cid_h1',host:'lap',pairId:'',kind:'VerQ',threadId:'th-1',clientRequestId:'cid_h1',text:'hello',status:'verify'})
 const prom=nqm.recordEnqueued({queueItemId:'qi_real_h1',host:'lap',pairId:'pair_lap',kind:'VerQ',threadId:'th-1',clientRequestId:'cid_h1',text:'hello',status:'queued'})
 assert.equal(prom.promoted,true)
 assert.equal(nqm.get('pending_cid_h1'),null,'old pending_ placeholder must be removed!')
 assert.equal(nqm.get('qi_real_h1').status,'queued')
 assert.equal(nqm.get('qi_real_h1').canCancel,true)
 assert.equal(nqm.listForThread('lap','pair_lap','th-1').length,1,'must NOT leave duplicate orphan card')

 // M5: Out-of-range numeric XML entities in corrupt DOCX must NEVER throw RangeError!
 const badEnt='<w:document><w:body><w:p><w:r><w:t>Safe &#99999999; &#x110000; End</w:t></w:r></w:p></w:body></w:document>'
 const parsedBad=parseDocxXmlBlocks(badEnt)
 assert.equal(parsedBad.xxeBlocked,false)
 assert.ok(parsedBad.blocks[0].text.includes('Safe')&&parsedBad.blocks[0].text.includes('End'))

 // L1: Unborn Git repo (staged file, no commits yet) shows real +N stats and diff hunks on scope='all'!
 const unbornDir=fs.mkdtempSync(path.join(os.tmpdir(),'ah-unborn-'))
 try{
  const g=args=>execFileSync('git',args,{cwd:unbornDir,encoding:'utf8',windowsHide:true})
  g(['init']);g(['config','user.name','T']);g(['config','user.email','t@e.com'])
  fs.writeFileSync(path.join(unbornDir,'first.js'),'const x = 1;\nconst y = 2;\n','utf8')
  g(['add','first.js'])
  const sumU=await getGitSummary(unbornDir)
  assert.equal(sumU.isRepo,true)
  assert.equal(sumU.baselineShort,'unborn')
  assert.equal(sumU.files[0].additions,2,'unborn repo staged file must report +2 additions!')
  const diffU=await getGitFileDiff(unbornDir,{relPath:'first.js',scope:'all'})
  assert.ok(diffU.hunks.length>=1&&diffU.hunks[0].raw.includes('+const x = 1;'),'unborn repo scope=all must show staged hunks!')
 }finally{fs.rmSync(unbornDir,{recursive:true,force:true})}

 // H2 + H4 + M3 + M4 + L3 on live Hub
 const dirA=fs.mkdtempSync(path.join(os.tmpdir(),'ah-g5-a-'))
 const dirB=fs.mkdtempSync(path.join(os.tmpdir(),'ah-g5-b-'))
 const rootA=rootIdFor(fs.realpathSync(dirA))
 const rootB=rootIdFor(fs.realpathSync(dirB))
 let releaseQuery=null,releaseEnqueue=null,releaseSteer=null
 let row2Time=1_700_000_050_000
 const rows=[
  {id:'th-a',kind:'VerQ',key:'ka',title:'A',time:1_700_000_100_000,cwd:dirA,workspace:'wsA',projectId:'pA',rootId:rootA,direct:true,busy:true},
  {id:'th-a2',kind:'VerQ',key:'ka2',title:'A2',time:row2Time,cwd:dirA,workspace:'wsA',projectId:'pA',rootId:rootA,direct:true,busy:false},
  {id:'th-b',kind:'VerQ',key:'kb',title:'B',time:1_700_000_080_000,cwd:dirB,workspace:'wsB',projectId:'pB',rootId:rootB,direct:true,busy:true}
 ]
 const adapter={
  index:async()=>({rows:rows.map(r=>({...r})),fail:[],capabilities:['VerQ'],harnesses:[{id:'VerQ',name:'VerQ',protocol:'acp',features:{queue:'verified',steer:'verified',nativeCompact:'verified'}}]}),
  history:async(row)=>({messages:attachMessageAnchors(row.id,[{role:'assistant',text:'M4_NEEDLE'}]),partial:false,busy:row.busy,revision:'r1',activeTurn:{instanceId:'i1',turnId:'t1'}}),
  historyFull:async(row)=>({
   messages:attachMessageAnchors(row.id,[{role:'assistant',text:'M4_NEEDLE'}]),
   totalMessages:1200,
   windowOffset:200,
   partial:true,busy:row.busy,revision:'r1'
  }),
  enqueueFollowUp:async()=>{await new Promise(r=>{releaseEnqueue=r});return {ok:true,queueItemId:'qi-race-1',instanceId:'i1',turnId:'t1',status:'queued'}},
  queryQueueItem:async()=>{await new Promise(r=>{releaseQuery=r});return {status:'queued',reason:'stale_poll'}},
  cancelQueueItem:async()=>({outcome:'cancelled'}),
  steerTurn:async()=>{await new Promise(r=>{releaseSteer=r});return {ok:true}},
  compactSession:async()=>({ok:true,summary:'ok'})
 }
 const hub=await startTempHub({adapter,allowedProjects:[rootA]})
 try{
  // H4: allowedProjects MUST reject th-b (rootB) on /compact, /queue/enqueue, /steer, and /queue/status!
  assert.equal((await hub.post('/compact',{id:'th-b',confirmed:true})).status,403)
  assert.equal((await hub.post('/queue/enqueue',{id:'th-b',text:'hi',clientRequestId:'cid_unauth_b'})).status,403)
  assert.equal((await hub.post('/steer',{id:'th-b',text:'hi',expectedInstanceId:'i1',expectedTurnId:'t1',clientRequestId:'cid_st_b'})).status,403)
  assert.equal((await hub.post('/queue/status',{id:'th-b'})).status,403)

  // M3: Concurrent conflicting clientRequestId on /queue/enqueue and /steer MUST return 409 conflict!
  const pEnq1=hub.post('/queue/enqueue',{id:'th-a',text:'Payload A',clientRequestId:'cid_m3_enq'})
  await new Promise(r=>setTimeout(r,30))
  const pEnqConflict=await hub.post('/queue/enqueue',{id:'th-a',text:'Payload B MUTATED',clientRequestId:'cid_m3_enq'})
  assert.equal(pEnqConflict.status,409)
  assert.equal(pEnqConflict.body.error,'conflict')
  releaseEnqueue()
  const enqOk=await pEnq1
  assert.equal(enqOk.status,200)

  const pSteer1=hub.post('/steer',{id:'th-a',text:'Steer A',expectedInstanceId:'i1',expectedTurnId:'t1',clientRequestId:'cid_m3_st'})
  await new Promise(r=>setTimeout(r,30))
  const pSteerConflict=await hub.post('/steer',{id:'th-a',text:'Steer B MUTATED',expectedInstanceId:'i1',expectedTurnId:'t1',clientRequestId:'cid_m3_st'})
  assert.equal(pSteerConflict.status,409)
  releaseSteer()
  assert.equal((await pSteer1).status,200)

  // H2: Concurrent /queue/status returning stale 'queued' MUST NOT overwrite terminal 'cancelled' committed by /queue/cancel!
  const pStatus=hub.post('/queue/status',{queueItemId:'qi-race-1'})
  await new Promise(r=>setTimeout(r,30))
  const cxl=await hub.post('/queue/cancel',{queueItemId:'qi-race-1'})
  assert.equal(cxl.body.item.status,'cancelled')
  releaseQuery()
  const stRes=await pStatus
  assert.equal(stRes.body.item.status,'cancelled','stale /queue/status MUST NEVER regress SQLite terminal cancelled!')

  // M4 + L3: Mid-paging newer activity MUST mark coverage='partial' & truncatedBy='newer_activity'; windowOffset preserved!
  const sp1=await hub.post('/search/messages',{query:'M4_NEEDLE',limit:1})
  assert.equal(sp1.body.hits[0].messageIndex,200,'L3: messageIndex must reflect windowOffset (200)!')
  rows[1].time=1_700_000_200_000 // bump th-a2 above cursor time!
  const sp2=await hub.post('/search/messages',{query:'M4_NEEDLE',limit:1,cursor:sp1.body.nextCursor})
  assert.equal(sp2.body.newerActivity,true)
  assert.equal(sp2.body.coverage,'partial','M4: skipped newer session must mark coverage=partial!')
  assert.equal(sp2.body.truncatedBy,'newer_activity')

  // L4: TaskSyncService cancels tray alerts when host is removed
  const tsSrc=fs.readFileSync(path.join(process.cwd(),'android/src/TaskSyncService.java'),'utf8')
  assert.ok(tsSrc.includes('cancelAlertsForHost'),'L4: TaskSyncService must cancel posted notifications for unpaired host')
 }finally{
  await hub.close()
  fs.rmSync(dirA,{recursive:true,force:true})
  fs.rmSync(dirB,{recursive:true,force:true})
 }
})

test('v0.12.1: Pi 404 model_not_found classifies as model & MessageQueue preserves/enriches failed errorDetail on accepted runs',async()=>{
 const {createRequire}=await import('node:module')
 const req=createRequire(import.meta.url)
 const {createMessageQueue}=req(path.join(process.cwd(),'android/assets/message-queue.js'))
 const mq=createMessageQueue({debugInvariants:true})

 // 1. Accepted run fails via SSE stream -> preserves error & errorDetail (NEVER wiped to empty!)
 const enq=mq.enqueue({host:'off',pairId:'p_off',op:'send',kind:'Pi',threadId:'th-pi-1',text:'再查下看？',clientRequestId:'3421e91e-bd05-488d-b868-bd5bd83e718e'})
 assert.equal(enq.ok,true)
 mq.reconcileReceipt({host:'off',pairId:'p_off',clientRequestId:enq.submission.clientRequestId,taskId:'run-404',status:'accepted',taskStatus:'running',taskUpdatedAt:1000,statusSource:'server'})
 const rFailStream=mq.reconcileReceipt({
  host:'off',pairId:'p_off',clientRequestId:enq.submission.clientRequestId,taskId:'run-404',
  status:'accepted',taskStatus:'failed',taskUpdatedAt:0,statusSource:'stream',
  error:'piUnavailable',errorDetail:''
 })
 assert.equal(rFailStream.submission.taskStatus,'failed')
 assert.equal(rFailStream.submission.error,'piUnavailable')

 // 2. Authoritative server receipt arrives with richer errorCode/errorDetail -> enriches failed submission cleanly!
 const rFailServer=mq.reconcileReceipt({
  host:'off',pairId:'p_off',clientRequestId:enq.submission.clientRequestId,taskId:'run-404',
  status:'accepted',taskStatus:'failed',taskUpdatedAt:2000,statusSource:'server',
  error:'model',errorDetail:'[not-enough-retry] provider returned error: 404: {"code":"model_not_found"}'
 })
 assert.equal(rFailServer.changeType,'status_changed')
 assert.equal(rFailServer.submission.error,'model')
 assert.ok(rFailServer.submission.errorDetail.includes('model_not_found'))

 // 3. Identical repeated snapshot still short-circuits as unchanged (zero storm!)
 const rDup=mq.reconcileReceipt({
  host:'off',pairId:'p_off',clientRequestId:enq.submission.clientRequestId,taskId:'run-404',
  status:'accepted',taskStatus:'failed',taskUpdatedAt:2000,statusSource:'server',
  error:'model',errorDetail:'[not-enough-retry] provider returned error: 404: {"code":"model_not_found"}'
 })
 assert.equal(rDup.changeType,'unchanged')

 // 4. Succeeded accepted submission still clears transient errors cleanly
 const enq2=mq.enqueue({host:'off',pairId:'p_off',op:'send',kind:'Pi',threadId:'th-pi-2',text:'hello',clientRequestId:'cid-ok-1'})
 mq.reconcileReceipt({host:'off',pairId:'p_off',clientRequestId:'cid-ok-1',taskId:'run-ok',status:'accepted',taskStatus:'succeeded',taskUpdatedAt:3000,statusSource:'server',error:'ignored',errorDetail:'ignored'})
 assert.equal(mq.get(enq2.submission.submissionId).error,'')
 assert.equal(mq.get(enq2.submission.submissionId).errorDetail,'')

 // 5. Pi SSE 404 model_not_found & 503 billing error classification in desktop/direct.mjs
 const {piTurn}=await import('../desktop/direct.mjs')
 const mockPi=async(errText)=>{
  let sseRes=null
  const srv=http.createServer((req2,res2)=>{
   if(req2.url.endsWith('/events')){
    res2.writeHead(200,{'Content-Type':'text/event-stream'})
    res2.write('event: connected\ndata: {}\n\n')
    sseRes=res2
    return
   }
   req2.resume()
   req2.on('end',()=>{
    res2.writeHead(200,{'Content-Type':'application/json'})
    res2.end(JSON.stringify({ok:true}))
    setTimeout(()=>{
     if(sseRes){
      sseRes.write(`data: ${JSON.stringify({type:'agent_start'})}\n\n`)
      sseRes.write(`data: ${JSON.stringify({type:'message_end',message:{role:'assistant',stopReason:'error',errorMessage:errText}})}\n\n`)
      sseRes.write(`data: ${JSON.stringify({type:'agent_settled'})}\n\n`)
      sseRes.end()
     }
    },15)
   })
  })
  await new Promise(r=>srv.listen(0,'127.0.0.1',r))
  try{
   const url=`http://127.0.0.1:${srv.address().port}`
   await assert.rejects(
    ()=>piTurn({cfg:{url,headers:{Authorization:'Bearer x','Content-Type':'application/json'}},cwd:process.cwd(),key:'sess-1',text:'hi'},()=>{},()=>{}),
    err=>{
     assert.ok(String(err.detail||'').includes(errText.slice(0,20)))
     return true
    }
   )
   let caught=null
   try{
    await piTurn({cfg:{url,headers:{Authorization:'Bearer x','Content-Type':'application/json'}},cwd:process.cwd(),key:'sess-1',text:'hi'},()=>{},()=>{})
   }catch(e){caught=e}
   return caught
  }finally{
   srv.close()
  }
 }
 const err404=await mockPi('[not-enough-retry] provider returned error: 404: {"code":"model_not_found"}')
 assert.equal(err404.message,'model','Pi 404 model_not_found must classify as model!')
 const err503=await mockPi('[not-enough-retry] provider returned error: 503: {"code":"workspace_billing_scope_unavailable"}')
 assert.equal(err503.message,'quota','Pi 503 billing error must classify as quota!')
})
