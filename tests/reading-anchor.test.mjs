import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {
 digest,
 attachMessageAnchors,
 parseCodexLines,
 readCodexRolloutFile,
 readAgyStepsDb,
 parsePiContextMessages,
 readOpenCodeDb,
 buildReadingV1
} from '../desktop/history.mjs'
import {makeCore,save,token} from '../desktop/hub.mjs'

function mkTmp(prefix){
 return fs.mkdtempSync(path.join(os.tmpdir(),prefix))
}

function pbVarint(n){
 const out=[]
 let v=n>>>0
 while(v>=0x80){out.push((v&0x7f)|0x80);v>>>=7}
 out.push(v)
 return Buffer.from(out)
}
function pbBytes(fieldNum,buf){
 const b=Buffer.isBuffer(buf)?buf:Buffer.from(String(buf),'utf8')
 return Buffer.concat([pbVarint((fieldNum<<3)|2),pbVarint(b.length),b])
}
function makeAgyPayload(isUser,text){
 const inner=isUser?pbBytes(2,text):pbBytes(1,text)
 return pbBytes(isUser?19:20,inner)
}

function codexLine(obj){
 return JSON.stringify(obj)
}
function codexMsgLine(role,text,extra={}){
 return codexLine({
  timestamp:extra.timestamp||'2027-01-01T00:00:00.000Z',
  ...(Number.isInteger(extra.ordinal)?{ordinal:extra.ordinal}:{}),
  type:'response_item',
  payload:{
   type:'message',
   ...(extra.id?{id:extra.id}:{}),
   role,
   content:[{type:role==='user'?'input_text':'output_text',text}]
  }
 })
}

async function listenLoopback(srv){
 for(let i=0;i<12;i++){
  try{
   await new Promise((res,rej)=>{
    srv.once('error',rej)
    srv.listen(22000+Math.floor(Math.random()*20000),'127.0.0.1',()=>{srv.off('error',rej);res()})
   })
   return
  }catch(e){if(e.code!=='EADDRINUSE'||i===11)throw e}
 }
}

test('T0 R2 baseline proof vs readingV1 non-collision (512-char & >32k-char prefixes)',()=>{
 // Legacy attachMessageAnchors still reproduces R2 (so legacy revision/search/quote stay 100% unchanged)
 const mk=tail=>({role:'assistant',text:'x'.repeat(512)+tail})
 const full=attachMessageAnchors('t0',[mk('a'),mk('b')])
 const tail=attachMessageAnchors('t0',[mk('b')])
 assert.equal(full[0].id,tail[0].id,'legacy R2 anchor behavior preserved')

 // readingV1 hashes full untruncated text beyond 32,000 chars and uses native stable locator
 const dir=mkTmp('ah-r2-')
 try{
  const file=path.join(dir,'rollout.jsonl')
  const longPrefix='A'.repeat(33000)
  const lines=[
   codexLine({type:'session_meta',payload:{id:'sess-r2'}}),
   codexMsgLine('assistant',longPrefix+'_FIRST',{ordinal:1,id:'m1'}),
   codexMsgLine('assistant',longPrefix+'_SECOND',{ordinal:2,id:'m2'})
  ]
  fs.writeFileSync(file,lines.join('\n')+'\n','utf8')
  const parsed=readCodexRolloutFile(file,'sess-r2')
  // Both messages were truncated to 32,000 identical chars by safeMessage:
  assert.equal(parsed.messages[0].text,parsed.messages[1].text)
  assert.equal(parsed.messages[0].text.length,32000)
  const rv=buildReadingV1('row-r2',parsed.messages,0,parsed.messages.length,false)
  assert.equal(rv.anchors.length,2)
  assert.equal(rv.anchors[0].mode,'stable')
  assert.equal(rv.anchors[1].mode,'stable')
  assert.notEqual(rv.anchors[0].ref,rv.anchors[1].ref)
  // Window slice keeping only the 2nd message preserves exact ref of 2nd message and NEVER reuses 1st ref!
  const sliced=buildReadingV1('row-r2',parsed.messages,1,1,true)
  assert.equal(sliced.anchors.length,1)
  assert.equal(sliced.anchors[0].index,0)
  assert.equal(sliced.anchors[0].ref,rv.anchors[1].ref)
  assert.notEqual(sliced.anchors[0].ref,rv.anchors[0].ref)
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})

test('T0/T1 Codex 9-case identity matrix (append, window shift, duplicate text, >32k edit, rollback, rotation, branch, restart)',()=>{
 const dir=mkTmp('ah-cx-')
 try{
  const file=path.join(dir,'rollout.jsonl')
  const meta=codexLine({type:'session_meta',payload:{id:'cx-1'}})
  const initialLines=[
   meta,
   codexMsgLine('user','重复内容',{ordinal:1}),
   codexMsgLine('assistant','重复内容',{ordinal:2}),
   codexMsgLine('assistant','重复内容',{ordinal:3}),
   codexLine({type:'response_item',payload:{type:'function_call',name:'bash',call_id:'c1',arguments:'{"cmd":"ls"}'}}),
   codexLine({type:'response_item',payload:{type:'function_call_output',call_id:'c1',output:'ok'}}),
   codexMsgLine('user','触发工具冲刷',{ordinal:4})
  ]
  fs.writeFileSync(file,initialLines.join('\n')+'\n','utf8')

  // 1. Exact reread + 4. Duplicate text distinct refs + tool-only message has NO anchor
  const r1=readCodexRolloutFile(file,'cx-1')
  const rv1=buildReadingV1('row-cx-1',r1.messages,0,r1.messages.length,false)
  // Messages: 0=user, 1=asst, 2=asst (same text), 3=empty-text tool flush, 4=user
  assert.equal(r1.messages.length,5)
  assert.equal(r1.messages[3].text,'')
  assert.equal(rv1.anchors.some(a=>a.index===3),false,'tool-only message must never get reading anchor')
  const ref1=rv1.anchors.find(a=>a.index===1).ref
  const ref2=rv1.anchors.find(a=>a.index===2).ref
  assert.notEqual(ref1,ref2,'identical text at different offsets must have distinct refs')

  // 2. Append 120 messages + 3. Window shift (last 100 drops index 1, full keeps index 1 with SAME ref!)
  const extra=[]
  for(let i=5;i<=125;i++)extra.push(codexMsgLine(i%2?'user':'assistant',`追加消息 ${i}`,{ordinal:i}))
  fs.appendFileSync(file,extra.join('\n')+'\n','utf8')
  const r2=readCodexRolloutFile(file,'cx-1')
  const rvLast100=buildReadingV1('row-cx-1',r2.messages,r2.messages.length-100,100,true)
  const rvFull=buildReadingV1('row-cx-1',r2.messages,0,r2.messages.length,false)
  assert.equal(rvLast100.anchors.some(a=>a.ref===ref1),false,'index 1 slid out of last-100 window')
  assert.equal(rvFull.anchors.find(a=>a.ref===ref1)?.index,1,'index 1 still uniquely found in full window with identical ref')
  assert.equal(rvFull.anchors.find(a=>a.ref===ref2)?.index,2)

  // 9. Restart determinism & 8. Branch (different rowId) isolation
  const rvOtherRow=buildReadingV1('row-cx-branch',r2.messages,0,r2.messages.length,false)
  assert.equal(rvOtherRow.anchors.some(a=>a.ref===ref1),false,'different session/branch rowId must never share ref')

  // 6. In-place edit (same length & byte offset, changed char) invalidates ref
  const rawBuf=fs.readFileSync(file,'utf8')
  const edited=rawBuf.replace('"重复内容"','"重复内改"')
  fs.writeFileSync(file,edited,'utf8')
  const rEdit=readCodexRolloutFile(file,'cx-1')
  const rvEdit=buildReadingV1('row-cx-1',rEdit.messages,0,rEdit.messages.length,false)
  const origUserRef=rv1.anchors.find(a=>a.index===0).ref
  assert.equal(rvEdit.anchors.some(a=>a.ref===origUserRef),false,'edited message at same byte offset must invalidate old ref')

  // 7a. thread_rolled_back invalidates pre-rollback refs
  fs.appendFileSync(file,codexLine({type:'event_msg',payload:{type:'thread_rolled_back'}})+'\n'+codexMsgLine('assistant','重复内容',{ordinal:200})+'\n','utf8')
  const rRb=readCodexRolloutFile(file,'cx-1')
  const rvRb=buildReadingV1('row-cx-1',rRb.messages,0,rRb.messages.length,rRb.partial)
  assert.equal(rvRb.anchors.some(a=>a.ref===ref1),false,'rollback must drop pre-rollback ref')

  // 7b. Log rotation (different header timestamp/meta) invalidates old refs even with identical messages
  const rotatedLines=[
   codexLine({type:'session_meta',timestamp:'2027-02-02T00:00:00.000Z',payload:{id:'cx-1'}}),
   ...initialLines.slice(1)
  ]
  fs.writeFileSync(file,rotatedLines.join('\n')+'\n','utf8')
  const rRot=readCodexRolloutFile(file,'cx-1')
  const rvRot=buildReadingV1('row-cx-1',rRot.messages,0,rRot.messages.length,false)
  assert.equal(rvRot.anchors.some(a=>a.ref===ref1),false,'rotated rollout log header must invalidate old refs')
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})

test('T0/T1 Pi 9-case identity matrix (entryIds, toolResult merge, branch switch, >32k diff, window fallback)',()=>{
 const longPref='P'.repeat(33000)
 const data=[
  {role:'user',content:[{type:'text',text:'同一问题'}],timestamp:1000},
  {role:'assistant',content:[{type:'toolCall',toolCallId:'tc_1',toolName:'bash',input:{cmd:'echo 1'}}],timestamp:1001},
  {role:'toolResult',toolCallId:'tc_1',toolName:'bash',isError:false,durationMs:12},
  {role:'assistant',content:[{type:'text',text:longPref+'_A'}],timestamp:1002},
  {role:'assistant',content:[{type:'text',text:longPref+'_B'}],timestamp:1003},
  {role:'user',content:[{type:'text',text:'同一问题'}],timestamp:1004}
 ]
 const entryIds=['e1','e2','e3','e4','e5','e6']
 const msgs=parsePiContextMessages(data,{busy:false,entryIds})
 const rv=buildReadingV1('row-pi-1',msgs,0,msgs.length,false)
 // msgs: 0=user(e1), 1=tool-only assistant(e2, text=''), 2=asst(e4), 3=asst(e5), 4=user(e6)
 assert.equal(msgs.length,5)
 assert.equal(rv.anchors.some(a=>a.index===1),false,'tool-only Pi turn must not get reading anchor')
 const refE1=rv.anchors.find(a=>a.index===0).ref
 const refE4=rv.anchors.find(a=>a.index===2).ref
 const refE5=rv.anchors.find(a=>a.index===3).ref
 const refE6=rv.anchors.find(a=>a.index===4).ref
 assert.notEqual(refE1,refE6,'same user text with different entryIds must have distinct refs')
 assert.notEqual(refE4,refE5,'>32k shared prefix must produce distinct refs')
 assert.ok(refE4.startsWith('ra1_s_'))

 // Append + slice window keeps exact stable ref
 const data2=[...data,{role:'assistant',content:[{type:'text',text:'最新回复'}],timestamp:2000}]
 const msgs2=parsePiContextMessages(data2,{busy:false,entryIds:[...entryIds,'e7']})
 const rvSlice=buildReadingV1('row-pi-1',msgs2,2,msgs2.length-2,true)
 assert.equal(rvSlice.anchors.find(a=>a.ref===refE4)?.index,0,'window slice maps e4 to local index 0 with same stable ref')

 // Branch switch: e4 replaced by sibling branch entry e4_branch with SAME text -> old refE4 not matched!
 const msgsBr=parsePiContextMessages(data,{busy:false,entryIds:['e1','e2','e3','e4_branch','e5','e6']})
 const rvBr=buildReadingV1('row-pi-1',msgsBr,0,msgsBr.length,false)
 assert.equal(rvBr.anchors.some(a=>a.ref===refE4),false,'branch switch with new entryId must invalidate old ref')

 // Content rewrite at same entryId -> invalidated
 const dataEdit=data.map((m,i)=>i===3?{...m,content:[{type:'text',text:longPref+'_EDITED'}]}:m)
 const msgsEdit=parsePiContextMessages(dataEdit,{busy:false,entryIds})
 const rvEdit=buildReadingV1('row-pi-1',msgsEdit,0,msgsEdit.length,false)
 assert.equal(rvEdit.anchors.some(a=>a.ref===refE4),false,'rewritten text at same entryId must invalidate old ref')

 // Duplicate entryId fails closed (falls back to window only if non-partial, drops under partial)
 const msgsDup=parsePiContextMessages(data,{busy:false,entryIds:['e1','e2','e3','dup','dup','e6']})
 const rvDupPartial=buildReadingV1('row-pi-1',msgsDup,0,msgsDup.length,true)
 assert.equal(rvDupPartial.anchors.some(a=>a.index===2||a.index===3),false,'duplicated entryId under partial window must emit no anchor')

 // Missing entryIds: non-partial gets strict window mode; any append/edit invalidates ALL window refs; partial emits 0 anchors
 const msgsNoId=parsePiContextMessages(data,{busy:false,entryIds:null})
 const rvWin=buildReadingV1('row-pi-1',msgsNoId,0,msgsNoId.length,false)
 assert.ok(rvWin.anchors.length>0&&rvWin.anchors.every(a=>a.mode==='window'))
 const msgsNoId2=parsePiContextMessages(data2,{busy:false,entryIds:null})
 const rvWin2=buildReadingV1('row-pi-1',msgsNoId2,0,msgsNoId2.length,false)
 assert.equal(rvWin2.anchors.some(a=>a.ref===rvWin.anchors[0].ref),false,'window mode must invalidate when session appends')
 const rvNoIdPartial=buildReadingV1('row-pi-1',msgsNoId,0,msgsNoId.length,true)
 assert.equal(rvNoIdPartial.anchors.length,0,'missing entryIds under partial history must emit 0 anchors')
})

test('T0/T1 Antigravity & OpenCode SQLite stable identity + rewrite detection',()=>{
 const dir=mkTmp('ah-sql-')
 try{
  // Antigravity steps DB
  const agyPath=path.join(dir,'conv.db')
  const db=new DatabaseSync(agyPath)
  db.exec('CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, step_format INTEGER, step_payload BLOB)')
  const ins=db.prepare('INSERT INTO steps VALUES (?,?,0,?)')
  const longP='G'.repeat(33000)
  for(let i=0;i<130;i++){
   const isUser=i%2===0
   const txt=i===5?longP+'_ONE':i===7?longP+'_TWO':(i===10||i===12?'重复段落':`消息 ${i}`)
   ins.run(i*2,isUser?14:15,makeAgyPayload(isUser,txt))
  }
  db.close()

  const view100=readAgyStepsDb(agyPath,{desktop:true,maxMessages:120})
  const viewFull=readAgyStepsDb(agyPath,{desktop:true,maxMessages:1000})
  const rvFull=buildReadingV1('row-ag-1',viewFull.messages,0,viewFull.messages.length,viewFull.partial)
  const rvLast100=buildReadingV1('row-ag-1',view100.messages,Math.max(0,view100.messages.length-100),Math.min(100,view100.messages.length),true)
  assert.equal(rvFull.anchors[5].mode,'stable')
  assert.notEqual(rvFull.anchors[5].ref,rvFull.anchors[7].ref,'>32k prefix differs in Antigravity')
  assert.notEqual(rvFull.anchors[10].ref,rvFull.anchors[12].ref,'duplicate text at different idx differs')
  // Message 50 is inside both last-100 and full-1000 -> identical ref!
  const ref50Full=rvFull.anchors.find(a=>a.index===50).ref
  const ref50Last=rvLast100.anchors.find(a=>a.ref===ref50Full)
  assert.ok(ref50Last,'step idx stable across cap=120 and cap=1000')
  // Desktop vs CLI isolated
  const viewCli=readAgyStepsDb(agyPath,{desktop:false,maxMessages:1000})
  const rvCli=buildReadingV1('row-ag-1',viewCli.messages,0,viewCli.messages.length,viewCli.partial)
  assert.equal(rvCli.anchors.some(a=>a.ref===ref50Full),false,'desktop vs cli scope must be isolated')
  // Step payload rewrite invalidates ref
  const db2=new DatabaseSync(agyPath)
  db2.prepare('UPDATE steps SET step_payload=? WHERE idx=?').run(makeAgyPayload(true,'消息 50 已被改写'),100)
  db2.close()
  const viewRewritten=readAgyStepsDb(agyPath,{desktop:true,maxMessages:1000})
  const rvRewritten=buildReadingV1('row-ag-1',viewRewritten.messages,0,viewRewritten.messages.length,viewRewritten.partial)
  assert.equal(rvRewritten.anchors.some(a=>a.ref===ref50Full),false,'rewritten step payload must invalidate old ref')

  // OpenCode session_message DB
  const ocPath=path.join(dir,'opencode.db')
  const odb=new DatabaseSync(ocPath)
  odb.exec('CREATE TABLE session_message (session_id TEXT, type TEXT, seq INTEGER, data TEXT)')
  const oins=odb.prepare('INSERT INTO session_message VALUES (?,?,?,?)')
  oins.run('oc-s1','user',1,JSON.stringify({text:'same'}))
  oins.run('oc-s1','assistant',2,JSON.stringify({content:[{type:'text',text:'same'}]}))
  oins.run('oc-s1','assistant',3,JSON.stringify({content:[{type:'text',text:'same'}]}))
  odb.close()
  const ocRead=readOpenCodeDb(ocPath,'oc-s1')
  const rvOc=buildReadingV1('row-oc-1',ocRead.messages,0,ocRead.messages.length,false)
  assert.equal(rvOc.anchors.length,3)
  assert.ok(rvOc.anchors.every(a=>a.mode==='stable'))
  assert.equal(new Set(rvOc.anchors.map(a=>a.ref)).size,3)
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})

test('T1 Hub /history, /history/context readingRef mutual-exclusion, localAnchorIndex, zero revision drift & auth checks',async t=>{
 const dir=mkTmp('ah-hub-rv-')
 let srv=null,core=null
 t.after(async()=>{
  try{if(srv)await new Promise(ok=>{srv.close(ok);srv.closeAllConnections()})}catch{}
  try{if(core)core.close()}catch{}
  try{fs.rmSync(dir,{recursive:true,force:true})}catch{}
 })
 const allMsgs=Array.from({length:140},(_,i)=>({
  role:i%2===0?'user':'assistant',
  text:`第 ${i} 条正文消息`
 }))
 // Simulate Codex lines so buildReadingV1 produces real stable refs
 const lines=[codexLine({type:'session_meta',payload:{id:'k1'}})]
 allMsgs.forEach((m,i)=>lines.push(codexMsgLine(m.role,m.text,{ordinal:i+1})))
 const parsed=parseCodexLines(lines,{expectedKey:'k1'})
 const rowAllowed={id:'th-ok',key:'k1',kind:'Codex',title:'允许会话',time:1700000000000,busy:false,direct:true,cwd:dir,workspace:'W1',projectId:'proj-ok',rootId:'root-ok'}
 const rowDenied={id:'th-no',key:'k2',kind:'Codex',title:'越权会话',time:1700000000001,busy:false,direct:true,cwd:path.join(dir,'other'),workspace:'W2',projectId:'proj-no',rootId:'root-no'}

 let revokeMidContext=false
 const adapter={
  index:async()=>({fail:[],capabilities:['Codex'],harnesses:[{id:'Codex',name:'Codex',protocol:'codex'}],rows:[rowAllowed,rowDenied]}),
  history:async row=>{
   const anchored=attachMessageAnchors(row.id,parsed.messages)
   const sliceOff=Math.max(0,anchored.length-100)
   const last=anchored.slice(-100)
   const rev=digest(JSON.stringify([row.id,last,false,false]))
   return {
    messages:last,busy:false,awaitingInput:false,partial:true,direct:true,
    workspace:row.workspace,projectId:row.projectId,rootId:row.rootId,
    revision:rev,
    readingV1:buildReadingV1(row.id,parsed.messages,sliceOff,last.length,true)
   }
  },
  historyFull:async(row,{maxMessages=1000}={})=>{
   if(revokeMidContext){
    fs.unlinkSync(path.join(dir,'paired.json'))
    revokeMidContext=false
   }
   const anchored=attachMessageAnchors(row.id,parsed.messages)
   const last100=anchored.slice(-100)
   return {
    messages:anchored,totalMessages:anchored.length,windowOffset:0,busy:false,awaitingInput:false,partial:false,direct:true,
    workspace:row.workspace,projectId:row.projectId,rootId:row.rootId,
    revision:digest(JSON.stringify([row.id,last100,false,false])),
    readingV1:buildReadingV1(row.id,parsed.messages,0,anchored.length,false)
   }
  },
  options:async()=>({projects:[],models:[]}),
  runTurn:async()=>{}
 }
 core=makeCore({dir,adapter})
 srv=core.createServer({tunnel:true})
 await listenLoopback(srv)
 const base=`http://127.0.0.1:${srv.address().port}`
 const sec=token()
 save(path.join(dir,'invite.json'),{
  mode:'tunnel',peer:'tunnel',name:'TestPhone',control:true,
  allowedProjects:['proj-ok'],expires:Date.now()+600000,hash:digest(sec)
 })
 const pairRes=await(await fetch(base+'/pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret:sec})})).json()
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+pairRes.access}
 const post=async(ep,body)=>{
  const r=await fetch(base+ep,{method:'POST',headers:hdr,body:JSON.stringify(body)})
  return {status:r.status,body:await r.json()}
 }

 // Feature flags advertised on /health, /version, /list
 assert.equal((await post('/health',{})).body.features.readingPositionV1,true)
 assert.equal((await post('/version',{})).body.features.readingPositionV1,true)
 assert.equal((await post('/list',{})).body.features.readingPositionV1,true)

 // /history revision matches legacy formula byte-for-byte & messages have zero extra keys
 const h=await post('/history',{id:'th-ok'})
 assert.equal(h.status,200)
 assert.ok(Array.isArray(h.body.readingV1?.anchors)&&h.body.readingV1.anchors.length===100)
 assert.deepEqual(Object.keys(h.body.messages[0]).sort(),['id','role','text'])
 const expectedLegacyRev=digest(JSON.stringify(['th-ok',h.body.messages,false,false]))
 assert.equal(h.body.revision,expectedLegacyRev,'readingV1 must NOT drift legacy revision')

 // Obtain stable ref for message #15 (outside last 100!)
 const fullAnchors=buildReadingV1('th-ok',parsed.messages,0,parsed.messages.length,false).anchors
 const ref15=fullAnchors.find(a=>a.index===15).ref
 assert.equal(h.body.readingV1.anchors.some(a=>a.ref===ref15),false)

 // Mutual exclusion & validation checks
 assert.equal((await post('/history/context',{id:'th-ok',messageId:'m1',readingRef:ref15})).status,400)
 assert.equal((await post('/history/context',{id:'th-ok'})).status,400)
 assert.equal((await post('/history/context',{id:'th-ok',readingRef:'bad-ref'})).status,400)

 // window-only ref refused cleanly
 const winRef='ra1_w_'+'a'.repeat(36)
 const wRes=await post('/history/context',{id:'th-ok',readingRef:winRef})
 assert.equal(wRes.status,200)
 assert.equal(wRes.body.found,false)
 assert.equal(wRes.body.reason,'window_only')

 // Cross-window stable readingRef lookup hits exact message #15 with localAnchorIndex === anchorIndex - windowStart
 const ctx=await post('/history/context',{id:'th-ok',readingRef:ref15,beforeCount:5,afterCount:5})
 assert.equal(ctx.status,200)
 assert.equal(ctx.body.found,true)
 assert.equal(ctx.body.anchorIndex,15)
 assert.equal(ctx.body.windowStart,10)
 assert.equal(ctx.body.localAnchorIndex,5)
 assert.equal(ctx.body.anchorIndex-ctx.body.windowStart,ctx.body.localAnchorIndex)
 assert.equal(ctx.body.messages[ctx.body.localAnchorIndex].text,'第 15 条正文消息')
 assert.equal(ctx.body.readingV1.anchors.find(a=>a.ref===ref15)?.index,5)

 // Out-of-scope project returns 403 with zero content leak
 const denied=await post('/history/context',{id:'th-no',readingRef:ref15})
 assert.equal(denied.status,403)
 assert.equal(denied.body.error,'projectOutOfScope')

 // Mid-request pair revocation returns 401 before returning messages
 revokeMidContext=true
 const revoked=await post('/history/context',{id:'th-ok',readingRef:ref15})
 assert.equal(revoked.status,401)
 assert.equal(revoked.body.error,'unauthorized')
})
