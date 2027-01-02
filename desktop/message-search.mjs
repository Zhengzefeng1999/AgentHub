import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {attachMessageAnchors} from './history.mjs'
import {rootIdFor} from './workspace-files.mjs'

export const DEFAULT_SEARCH_LIMIT=20
export const MAX_SEARCH_LIMIT=40
export const DEFAULT_MAX_SCAN_SESSIONS=60
export const DEFAULT_MAX_DURATION_MS=3000
export const DEFAULT_MAX_RESPONSE_BYTES=131072
export const MAX_SNIPPET_CHARS=220
const MAX_CACHE_SESSIONS_PER_SCOPE=60
const MAX_CACHE_BYTES_PER_SCOPE=2*1024*1024

function sha(s){
 return createHash('sha256').update(String(s||'')).digest('hex')
}

function problem(status,message){
 return Object.assign(Error(message),{status})
}

function normPathLower(p){
 if(!p||typeof p!=='string')return ''
 try{return path.resolve(p).toLowerCase()}catch{return p.trim().toLowerCase()}
}

function realPathLower(p){
 if(!p||typeof p!=='string')return ''
 try{return fs.realpathSync(p).toLowerCase()}catch{return normPathLower(p)}
}

export function buildWorkspaceBaseCounts(rows){
 const byKey=new Map()
 for(const r of rows||[]){
  if(!r)continue
  const ws=String(r.workspace||'').trim().toLowerCase()
  if(!ws)continue
  const ident=String(r.rootId||realPathLower(r.cwd)||r.projectId||r.id).toLowerCase()
  if(!byKey.has(ws))byKey.set(ws,new Set())
  byKey.get(ws).add(ident)
 }
 const counts=new Map()
 for(const [ws,set] of byKey)counts.set(ws,set.size)
 return counts
}

export function isRowAuthorizedForProjects(row,allowedProjects,baseCounts){
 if(!Array.isArray(allowedProjects)||!allowedProjects.length)return true
 if(!row)return false
 const allowLower=new Set(allowedProjects.map(x=>String(x||'').trim().toLowerCase()).filter(Boolean))
 if(!allowLower.size)return true
 const pid=String(row.projectId||'').trim().toLowerCase()
 if(pid&&allowLower.has(pid))return true
 const rid=String(row.rootId||(row.cwd?rootIdFor(row.cwd):'')).trim().toLowerCase()
 if(rid&&allowLower.has(rid))return true
 const cwdNorm=normPathLower(row.cwd)
 if(cwdNorm&&allowLower.has(cwdNorm))return true
 const cwdReal=realPathLower(row.cwd)
 if(cwdReal&&allowLower.has(cwdReal))return true
 // Only match bare workspace name when unambiguous across ALL known sessions!
 const ws=String(row.workspace||'').trim().toLowerCase()
 if(ws&&baseCounts&&baseCounts.get(ws)===1&&allowLower.has(ws))return true
 return false
}

export function extractSnippet(text,queryLower,maxChars=MAX_SNIPPET_CHARS){
 const raw=String(text||'').replace(/\r\n?/g,'\n')
 const flat=raw.replace(/[ \t\n]+/g,' ').trim()
 if(!flat)return {snippet:'',matchStart:-1,matchEnd:-1}
 const low=flat.toLowerCase()
 const idx=low.indexOf(queryLower)
 if(idx<0)return {snippet:flat.slice(0,maxChars),matchStart:-1,matchEnd:-1}
 if(flat.length<=maxChars){
  return {snippet:flat,matchStart:idx,matchEnd:idx+queryLower.length}
 }
 const lead=Math.min(64,Math.floor((maxChars-queryLower.length)/3))
 let start=Math.max(0,idx-lead)
 let end=Math.min(flat.length,start+maxChars)
 if(end-start<maxChars&&start>0){
  start=Math.max(0,end-maxChars)
 }
 const prefix=start>0?'…':''
 const suffix=end<flat.length?'…':''
 const body=flat.slice(start,end)
 const snippet=prefix+body+suffix
 const matchStart=prefix.length+(idx-start)
 const matchEnd=Math.min(snippet.length-suffix.length,matchStart+queryLower.length)
 return {snippet,matchStart,matchEnd}
}

function encodeCursor(obj){
 return Buffer.from(JSON.stringify(obj),'utf8').toString('base64url')
}

function decodeCursor(raw){
 if(!raw||typeof raw!=='string'||raw.length>512)return null
 try{
  const obj=JSON.parse(Buffer.from(raw,'base64url').toString('utf8'))
  if(!obj||typeof obj!=='object'||obj.v!==1)return null
  return obj
 }catch{return null}
}

function rowFileSignature(row){
 if(!row?.file)return `t:${Number(row?.time)||0}`
 try{
  const st=fs.statSync(row.file)
  return `f:${Math.round(st.mtimeMs)}:${st.size}:${Number(row.time)||0}`
 }catch{
  return 'missing'
 }
}

export function createMessageSearch({adapter,getList,clock=null}){
 const nowMs=()=>typeof clock==='function'?Number(clock()):Date.now()
 // Isolated per-(pairId, allowedProjects) cache: scopeKey -> { pairId, bytes, entries: Map<threadId, entry> }
 const scopes=new Map()

 function invalidatePair(pairId){
  if(!pairId)return
  for(const [k,v] of scopes){
   if(v.pairId===pairId)scopes.delete(k)
  }
 }

 function scopeKeyOf(pairId,allowedProjects){
  const norm=(Array.isArray(allowedProjects)?allowedProjects:[]).map(x=>String(x||'').trim().toLowerCase()).filter(Boolean).sort()
  return `${pairId}|${sha(norm.join('\0')).slice(0,16)}`
 }

 function getScopeStore(pairId,allowedProjects){
  const key=scopeKeyOf(pairId,allowedProjects)
  let store=scopes.get(key)
  if(!store){
   store={pairId,bytes:0,entries:new Map()}
   scopes.set(key,store)
   // Evict oldest scope if too many scopes exist
   while(scopes.size>12){
    const first=scopes.keys().next().value
    if(first&&first!==key)scopes.delete(first)
    else break
   }
  }
  return store
 }

 async function loadAuthorizedSessionMessages(scopeStore,row,{full=true}={}){
  const sig=rowFileSignature(row)
  if(sig==='missing'){
   const old=scopeStore.entries.get(row.id)
   if(old){scopeStore.bytes=Math.max(0,scopeStore.bytes-old.bytes);scopeStore.entries.delete(row.id)}
   return {deleted:true,messages:[],partial:false,totalMessages:0,revision:'',canLoadContext:false}
  }
  const cached=scopeStore.entries.get(row.id)
  if(cached&&cached.sig===sig&&(!full||cached.full)){
   // LRU touch
   scopeStore.entries.delete(row.id)
   scopeStore.entries.set(row.id,cached)
   return cached
  }
  let view
  let usedFull=false
  if(full&&typeof adapter.historyFull==='function'){
   view=await adapter.historyFull(row,{maxMessages:1000})
   usedFull=true
  }else if(typeof adapter.history==='function'){
   view=await adapter.history(row)
  }else{
   return {error:'unavailable',messages:[],partial:true,totalMessages:0,revision:'',canLoadContext:false}
  }
  const anchored=attachMessageAnchors(row.id,Array.isArray(view?.messages)?view.messages:[])
  const windowOffset=Number.isInteger(view?.windowOffset)&&view.windowOffset>0?view.windowOffset:0
  // Strip internal reasoning (`thinking`), raw tool output, and attachments — index ONLY visible user/assistant text!
  const stripped=[]
  let bytes=0
  for(let i=0;i<anchored.length;i++){
   const m=anchored[i]
   if(!m||typeof m!=='object')continue
   if(m.role!=='user'&&m.role!=='assistant')continue
   const text=typeof m.text==='string'?m.text.slice(0,16000):''
   if(!text.trim())continue
   const item={
    id:String(m.id||''),
    role:m.role,
    text,
    time:Number(m.time||m.timestamp||0)||0,
    index:windowOffset+i
   }
   bytes+=item.text.length+64
   stripped.push(item)
  }
  const entry={
   sig,
   full:usedFull,
   partial:!!view?.partial,
   windowOffset,
   totalMessages:Number(view?.totalMessages)||(windowOffset+anchored.length),
   revision:String(view?.revision||''),
   canLoadContext:usedFull||!view?.partial,
   messages:stripped,
   rawAnchoredCount:anchored.length,
   bytes
  }
  const prev=scopeStore.entries.get(row.id)
  if(prev)scopeStore.bytes=Math.max(0,scopeStore.bytes-prev.bytes)
  scopeStore.entries.set(row.id,entry)
  scopeStore.bytes+=bytes
  while(scopeStore.entries.size>MAX_CACHE_SESSIONS_PER_SCOPE||scopeStore.bytes>MAX_CACHE_BYTES_PER_SCOPE){
   const firstKey=scopeStore.entries.keys().next().value
   if(!firstKey||firstKey===row.id)break
   const evicted=scopeStore.entries.get(firstKey)
   scopeStore.entries.delete(firstKey)
   scopeStore.bytes=Math.max(0,scopeStore.bytes-(evicted?.bytes||0))
  }
  return entry
 }

 async function searchMessages({
  pairId,
  allowedProjects=[],
  query='',
  kind='',
  cursor='',
  limit=DEFAULT_SEARCH_LIMIT,
  maxScanSessions=DEFAULT_MAX_SCAN_SESSIONS,
  maxDurationMs=DEFAULT_MAX_DURATION_MS,
  maxResponseBytes=DEFAULT_MAX_RESPONSE_BYTES
 }){
  const t0=nowMs()
  const qRaw=typeof query==='string'?query.trim():''
  if(!qRaw||qRaw.length>160||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(qRaw)){
   throw problem(400,'invalid')
  }
  const qLower=qRaw.toLowerCase()
  const qHash=sha(qLower).slice(0,16)
  const reqKind=typeof kind==='string'?kind.trim():''
  const pageLimit=Math.max(1,Math.min(MAX_SEARCH_LIMIT,Number(limit)||DEFAULT_SEARCH_LIMIT))
  const scanCap=Math.max(1,Math.min(100,Number(maxScanSessions)||DEFAULT_MAX_SCAN_SESSIONS))
  const timeCap=Math.max(50,Math.min(8000,Number(maxDurationMs)||DEFAULT_MAX_DURATION_MS))
  const bytesCap=Math.max(2048,Math.min(262144,Number(maxResponseBytes)||DEFAULT_MAX_RESPONSE_BYTES))

  const scopeStore=getScopeStore(pairId,allowedProjects)
  const scopeSig=scopeKeyOf(pairId,allowedProjects)

  let curObj=null
  if(cursor){
   curObj=decodeCursor(cursor)
   if(!curObj||curObj.qHash!==qHash||curObj.scopeSig!==scopeSig||curObj.kind!==reqKind){
    throw problem(400,'invalid')
   }
  }

  const listRes=await getList(!!curObj)
  const allRows=Array.isArray(listRes?.rows)?listRes.rows:[]
  const baseCounts=buildWorkspaceBaseCounts(allRows)

  // Drop cached sessions that were deleted or replaced out of the current authorized list
  const authorizedRows=allRows
   .filter(r=>isRowAuthorizedForProjects(r,allowedProjects,baseCounts)&&(!reqKind||r.kind===reqKind))
   .sort((a,b)=>(Number(b.time)||0)-(Number(a.time)||0)||(a.id<b.id?-1:a.id>b.id?1:0))

  const snapshotMaxTime=curObj
   ?(Number.isFinite(Number(curObj.snapshotMaxTime))?Number(curObj.snapshotMaxTime):(Number(curObj.afterSessionTime)||0))
   :(authorizedRows.length?(Number(authorizedRows[0].time)||0):0)

  const authIdSet=new Set(authorizedRows.map(r=>r.id))
  for(const cachedId of [...scopeStore.entries.keys()]){
   if(!authIdSet.has(cachedId)){
    const ev=scopeStore.entries.get(cachedId)
    scopeStore.entries.delete(cachedId)
    scopeStore.bytes=Math.max(0,scopeStore.bytes-(ev?.bytes||0))
   }
  }

  // Build scan queue respecting cursor stability even if a new message is appended during paging!
  const scanQueue=[]
  let newerActivity=false
  if(curObj){
   if(curObj.beforeMsgIdx>0&&curObj.afterThreadId){
    const resumeRow=authorizedRows.find(r=>r.id===curObj.afterThreadId)
    if(resumeRow){
     scanQueue.push({row:resumeRow,maxMsgIdxExclusive:curObj.beforeMsgIdx,cursorAnchorTime:curObj.afterSessionTime})
     if((Number(resumeRow.time)||0)>curObj.afterSessionTime)newerActivity=true
    }
   }
   for(const r of authorizedRows){
    if(r.id===curObj.afterThreadId)continue
    const rt=Number(r.time)||0
    if(rt>snapshotMaxTime){newerActivity=true;continue}
    if(rt>curObj.afterSessionTime)continue
    if(rt<curObj.afterSessionTime||(rt===curObj.afterSessionTime&&r.id>curObj.afterThreadId)){
     scanQueue.push({row:r,maxMsgIdxExclusive:Infinity,cursorAnchorTime:rt})
    }
   }
  }else{
   for(const r of authorizedRows){
    scanQueue.push({row:r,maxMsgIdxExclusive:Infinity,cursorAnchorTime:Number(r.time)||0})
   }
  }

  const hits=[]
  let approxBytes=256
  let scannedSessions=0
  let readErrors=0
  let anySourcePartial=false
  let truncatedBy=''
  let nextCursorObj=null

  outer:
  for(let si=0;si<scanQueue.length;si++){
   if(scannedSessions>=scanCap){
    truncatedBy='sessions'
    const prev=si>0?scanQueue[si-1]:null
    if(prev){
     nextCursorObj={v:1,qHash,scopeSig,kind:reqKind,snapshotMaxTime,afterSessionTime:prev.cursorAnchorTime,afterThreadId:prev.row.id,beforeMsgIdx:0}
    }
    break
   }
   if(scannedSessions>0&&(nowMs()-t0)>=timeCap){
    truncatedBy='time'
    const prev=scanQueue[si-1]
    if(prev){
     nextCursorObj={v:1,qHash,scopeSig,kind:reqKind,snapshotMaxTime,afterSessionTime:prev.cursorAnchorTime,afterThreadId:prev.row.id,beforeMsgIdx:0}
    }
    break
   }
   const item=scanQueue[si]
   const row=item.row
   scannedSessions++
   let loaded
   try{
    loaded=await loadAuthorizedSessionMessages(scopeStore,row,{full:true})
   }catch{
    readErrors++
    continue
   }
   if(loaded.deleted||loaded.error){
    if(loaded.error)readErrors++
    continue
   }
   if(loaded.partial)anySourcePartial=true
   const msgs=loaded.messages||[]
   for(let mi=msgs.length-1;mi>=0;mi--){
    const m=msgs[mi]
    if(m.index>=item.maxMsgIdxExclusive)continue
    if(!m.text.toLowerCase().includes(qLower))continue
    const {snippet,matchStart,matchEnd}=extractSnippet(m.text,qLower)
    const hit={
     threadId:row.id,
     kind:row.kind,
     title:row.title||'未命名会话',
     workspace:row.workspace||'',
     projectId:row.projectId||'',
     rootId:row.rootId||(row.cwd?rootIdFor(row.cwd):''),
     messageId:m.id,
     role:m.role,
     time:m.time||Number(row.time)||0,
     messageIndex:m.index,
     totalMessages:loaded.totalMessages||msgs.length,
     snippet,
     matchStart,
     matchEnd,
     partialHistory:!!loaded.partial,
     canLoadContext:!!loaded.canLoadContext,
     revision:loaded.revision||''
    }
    const hitBytes=Buffer.byteLength(JSON.stringify(hit))+4
    if(hits.length>0&&approxBytes+hitBytes>bytesCap){
     truncatedBy='bytes'
     nextCursorObj={v:1,qHash,scopeSig,kind:reqKind,snapshotMaxTime,afterSessionTime:item.cursorAnchorTime,afterThreadId:row.id,beforeMsgIdx:m.index+1}
     break outer
    }
    hits.push(hit)
    approxBytes+=hitBytes
    if(hits.length>=pageLimit){
     const hasMoreInThisSession=mi>0
     const hasMoreSessions=si+1<scanQueue.length
     if(hasMoreInThisSession||hasMoreSessions){
      nextCursorObj={
       v:1,qHash,scopeSig,kind:reqKind,snapshotMaxTime,
       afterSessionTime:item.cursorAnchorTime,
       afterThreadId:row.id,
       beforeMsgIdx:hasMoreInThisSession?m.index:0
      }
     }
     break outer
    }
   }
  }

  const hasMore=!!nextCursorObj
  // M4: If sessions received new activity mid-paging and were skipped for cursor stability, mark coverage='partial' honestly!
  const coverage=(anySourcePartial||newerActivity||readErrors>0||truncatedBy==='time'||truncatedBy==='sessions'||truncatedBy==='bytes'||(Array.isArray(listRes?.fail)&&listRes.fail.length>0))?'partial':'complete'
  let coverageNote=''
  if(truncatedBy==='time')coverageNote='已达单次搜索耗时上限，可翻页继续'
  else if(truncatedBy==='sessions')coverageNote=`本次已扫描 ${scannedSessions} 条会话，可翻页继续`
  else if(truncatedBy==='bytes')coverageNote='单页结果体积已达上限，请翻页查看其余命中'
  else if(newerActivity)coverageNote='翻页期间有会话新增记录，已跳过较新变动以保持分页稳定，可重新搜索覆盖最新消息'
  else if(readErrors>0)coverageNote=`有 ${readErrors} 条会话读取失败，已返回其余命中`
  else if(anySourcePartial)coverageNote='部分会话仅含可读取的历史片段'
  else if(Array.isArray(listRes?.fail)&&listRes.fail.length>0)coverageNote=`部分工具暂不可用（${listRes.fail.join('、')}）`

  return {
   ok:true,
   query:qRaw,
   hits,
   hasMore,
   nextCursor:nextCursorObj?encodeCursor(nextCursorObj):null,
   scannedSessions,
   totalAuthorizedSessions:authorizedRows.length,
   readErrors,
   newerActivity,
   coverage,
   truncatedBy:truncatedBy||(newerActivity?'newer_activity':anySourcePartial?'source_partial':''),
   coverageNote,
   durationMs:Math.max(0,nowMs()-t0),
   serverTime:nowMs()
  }
 }

 async function loadMessageContext({
  pairId,
  allowedProjects=[],
  threadId='',
  messageId='',
  readingRef='',
  beforeCount=20,
  afterCount=20
 }){
  const tid=typeof threadId==='string'?threadId.trim():''
  const mid=typeof messageId==='string'?messageId.trim():''
  const rref=typeof readingRef==='string'?readingRef.trim():''
  if(!tid||(!!mid===!!rref)||mid.length>200||rref.length>200)throw problem(400,'invalid')
  if(rref&&!/^ra1_[sw]_[a-f0-9]{36}$/.test(rref))throw problem(400,'invalid')
  const before=Math.max(0,Math.min(50,Number.isInteger(beforeCount)?beforeCount:20))
  const after=Math.max(0,Math.min(50,Number.isInteger(afterCount)?afterCount:20))

  const listRes=await getList(false)
  const allRows=Array.isArray(listRes?.rows)?listRes.rows:[]
  const row=allRows.find(r=>r.id===tid)
  if(!row)throw problem(404,'missing')
  const baseCounts=buildWorkspaceBaseCounts(allRows)
  if(!isRowAuthorizedForProjects(row,allowedProjects,baseCounts)){
   throw problem(403,'projectOutOfScope')
  }

  if(rref&&rref.startsWith('ra1_w_')){
   return {
    ok:true,
    found:false,
    threadId:row.id,
    readingRef:rref,
    partial:false,
    totalMessages:0,
    reason:'window_only',
    revision:'',
    messages:[]
   }
  }

  let view
  let usedFull=false
  if(typeof adapter.historyFull==='function'){
   view=await adapter.historyFull(row,{maxMessages:1000})
   usedFull=true
  }else if(typeof adapter.history==='function'){
   view=await adapter.history(row)
  }else{
   throw problem(503,'unavailable')
  }
  const anchored=attachMessageAnchors(row.id,Array.isArray(view?.messages)?view.messages:[])
  const windowOffset=Number.isInteger(view?.windowOffset)&&view.windowOffset>0?view.windowOffset:0
  const totalMessages=Number(view?.totalMessages)||(windowOffset+anchored.length)

  if(rref){
   const rawAnchors=Array.isArray(view?.readingV1?.anchors)?view.readingV1.anchors:[]
   const hits=rawAnchors.filter(a=>a&&a.mode==='stable'&&a.ref===rref&&Number.isInteger(a.index)&&a.index>=0&&a.index<anchored.length)
   if(hits.length!==1){
    const reason=hits.length>1?'ambiguous_anchor':((view?.partial||!usedFull)?'partial_history':'anchor_not_found')
    return {
     ok:true,
     found:false,
     threadId:row.id,
     readingRef:rref,
     partial:!!view?.partial||!usedFull,
     totalMessages,
     reason,
     revision:String(view?.revision||''),
     messages:[]
    }
   }
   const localIdx=hits[0].index
   const start=Math.max(0,localIdx-before)
   const end=Math.min(anchored.length,localIdx+after+1)
   const windowAnchors=rawAnchors
    .filter(a=>a&&Number.isInteger(a.index)&&a.index>=start&&a.index<end)
    .map(a=>({index:a.index-start,mode:a.mode,ref:a.ref}))
   return {
    ok:true,
    found:true,
    threadId:row.id,
    kind:row.kind,
    title:row.title||'',
    workspace:row.workspace||'',
    projectId:row.projectId||'',
    rootId:row.rootId||(row.cwd?rootIdFor(row.cwd):''),
    messageId:anchored[localIdx]?.id||'',
    readingRef:rref,
    anchorIndex:windowOffset+localIdx,
    localAnchorIndex:localIdx-start,
    windowStart:windowOffset+start,
    windowEnd:windowOffset+end,
    totalMessages,
    hasOlder:(windowOffset+start)>0,
    hasNewer:end<anchored.length,
    partial:!!view?.partial,
    revision:String(view?.revision||''),
    messages:anchored.slice(start,end),
    readingV1:{anchors:windowAnchors}
   }
  }

  // Strictly locate by EXACT messageId — NEVER fall back to matching identical text of another message!
  const localIdx=anchored.findIndex(m=>m&&m.id===mid)
  if(localIdx<0){
   return {
    ok:true,
    found:false,
    threadId:row.id,
    messageId:mid,
    partial:!!view?.partial||!usedFull,
    totalMessages,
    reason:(view?.partial||!usedFull)?'partial_history':'anchor_not_found',
    revision:String(view?.revision||''),
    messages:[]
   }
  }
  const start=Math.max(0,localIdx-before)
  const end=Math.min(anchored.length,localIdx+after+1)
  return {
   ok:true,
   found:true,
   threadId:row.id,
   kind:row.kind,
   title:row.title||'',
   workspace:row.workspace||'',
   projectId:row.projectId||'',
   rootId:row.rootId||(row.cwd?rootIdFor(row.cwd):''),
   messageId:mid,
   anchorIndex:windowOffset+localIdx,
   windowStart:windowOffset+start,
   windowEnd:windowOffset+end,
   totalMessages,
   hasOlder:(windowOffset+start)>0,
   hasNewer:end<anchored.length,
   partial:!!view?.partial,
   revision:String(view?.revision||''),
   messages:anchored.slice(start,end)
  }
 }

 return {
  searchMessages,
  loadMessageContext,
  invalidatePair,
  _debugScopeCount:()=>scopes.size
 }
}
