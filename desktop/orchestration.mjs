import fs from 'node:fs'
import path from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {createHash} from 'node:crypto'
import {redactText} from './ledger.mjs'

const execFileAsync=promisify(execFile)
const VALID_EXEC_STATUS=new Set(['queued','running','waiting_resource','returned','failed','unknown'])
const VALID_FILE_STATUS=new Set(['not_collected','verifying','verified','verify_failed'])
const VALID_ACCEPT_STATUS=new Set(['accepted','rejected','unassessed'])
const CACHE_TTL_MS=3000
const CMD_TIMEOUT_MS=5000

function cleanId(raw,max=80){
 const s=String(raw||'').trim()
 if(!s||s.length>max||!/^[A-Za-z0-9._:-]+$/.test(s))return ''
 return s
}

function safeName(raw,max=64){
 return redactText(String(raw||'').replace(/[\r\n\t]+/g,' ').trim(),max)
}

function safeTimestamp(v){
 if(typeof v==='number'&&Number.isFinite(v)&&v>0)return Math.floor(v)
 if(typeof v==='string'&&v.trim()){
  const parsed=Date.parse(v)
  if(Number.isFinite(parsed)&&parsed>0)return parsed
 }
 return 0
}

function validSha256(v){
 return typeof v==='string'&&/^[a-f0-9]{64}$/i.test(v.trim())?v.trim().toLowerCase():''
}

export function makeCollabKey(originDevice,collabId){
 return `${String(originDevice||'').trim().toLowerCase()}|${String(collabId||'').trim()}`
}

export function makeCollabRef(pairId,collabId,originDevice=''){
 const key=originDevice?`${String(originDevice).trim().toLowerCase()}|${collabId}`:collabId
 return createHash('sha256').update(`collab:${pairId}:${key}`).digest('hex').slice(0,24)
}

// F08: Strict acceptance derivation — NEVER trust 'accepted' unless fileStatus==='verified',
// outputHash is a valid 64-hex SHA-256, AND assessmentOutputHash is explicitly present and matches outputHash!
function deriveAcceptance(raw,fileSt,outputHash){
 const assessmentHash=validSha256(raw.assessmentOutputHash||raw.evaluatedOutputHash||raw.assessedOutputHash||'')
 const rawAcceptStr=typeof raw.acceptanceStatus==='string'?raw.acceptanceStatus.trim():''
 const explicitlyRejected=rawAcceptStr==='rejected'||raw.accepted===false
 if(explicitlyRejected){
  return {acceptanceStatus:'rejected',anomalies:[]}
 }
 const claimsAccepted=rawAcceptStr==='accepted'||raw.accepted===true
 if(claimsAccepted){
  if(fileSt!=='verified'||!outputHash){
   return {acceptanceStatus:'unassessed',anomalies:['unverified_acceptance']}
  }
  if(!assessmentHash){
   return {acceptanceStatus:'unassessed',anomalies:['missing_assessment_hash']}
  }
  if(assessmentHash!==outputHash){
   return {acceptanceStatus:'unassessed',anomalies:['stale_acceptance']}
  }
  return {acceptanceStatus:'accepted',anomalies:[]}
 }
 return {acceptanceStatus:'unassessed',anomalies:[]}
}

function normalizeArtifactStub(raw){
 if(!raw||typeof raw!=='object')return null
 const displayName=safeName(raw.displayName||raw.name||'',120)
 const sha256=validSha256(raw.sha256)
 if(!displayName||!sha256)return null
 const fileStatus=VALID_FILE_STATUS.has(raw.fileStatus)?raw.fileStatus:'not_collected'
 const {acceptanceStatus}=deriveAcceptance(raw,fileStatus,sha256)
 return {
  artifactId:cleanId(raw.artifactId||'',64),
  displayName,
  mimeType:String(raw.mimeType||'').slice(0,64),
  size:Number.isSafeInteger(raw.size)&&raw.size>=0?raw.size:0,
  sha256,
  fileStatus,
  acceptanceStatus,
  readyForPhone:!!raw.readyForPhone
 }
}

function normalizeTimeline(raw){
 if(!Array.isArray(raw))return []
 return raw.slice(0,40).map(ev=>{
  if(!ev||typeof ev!=='object')return null
  return {
   at:safeTimestamp(ev.at),
   phase:safeName(ev.phase||'',40),
   note:safeName(ev.note||ev.reason||'',140)
  }
 }).filter(Boolean)
}

// Strict whitelist normalization + explicit-only composite-key relationship graph validation (A02 + F07 + F08):
// - Composite key (originDevice, collabId) prevents collisions across different originating devices.
// - NEVER merge unrelated items by title, workspace, or close timestamp.
// - Enforce strict fileStatus==='verified' + matching outputHash before trusting 'accepted'.
// - Detect duplicate composite keys, missing parentId (orphan), ambiguous cross-origin parent, and cycles!
export function normalizeCollabGraph(rawItems,{pairId='',linksMap=new Map(),defaultOriginDevice=''}={}){
 const input=Array.isArray(rawItems)?rawItems:[]
 const byKey=new Map()
 const keysByCollabId=new Map()
 const duplicateKeys=new Set()
 const rawOriginsByCollabId=new Map()

 for(const raw of input){
  if(!raw||typeof raw!=='object')continue
  const collabId=cleanId(raw.id||raw.collabId||'')
  if(!collabId)continue
  const originDevice=safeName(raw.originDevice||raw.self||defaultOriginDevice||'本机',40)
  if(!rawOriginsByCollabId.has(collabId))rawOriginsByCollabId.set(collabId,new Set())
  rawOriginsByCollabId.get(collabId).add(String(originDevice||'').trim().toLowerCase())
 }

 for(const raw of input){
  if(!raw||typeof raw!=='object')continue
  const collabId=cleanId(raw.id||raw.collabId||'')
  if(!collabId)continue

  const originDevice=safeName(raw.originDevice||raw.self||defaultOriginDevice||'本机',40)
  const executorDevice=safeName(raw.executorDevice||raw.device||originDevice,40)
  const nodeKey=makeCollabKey(originDevice,collabId)

  if(byKey.has(nodeKey)){
   duplicateKeys.add(nodeKey)
   const prev=byKey.get(nodeKey)
   const prevUpd=prev.updatedAt||0
   const curUpd=safeTimestamp(raw.updatedAt||raw.endedAt||raw.startedAt)
   if(curUpd<prevUpd)continue
  }

  // W5 (0.7.11): Legacy unscoped collabId link ONLY auto-binds threadId/originHost when collabId has a unique origin across the full graph!
  // When multiple origins share collabId, retain project hint + surface ambiguous_origin_link anomaly while blocking inferred jump.
  const exactLink=linksMap.get(nodeKey)||null
  const rawLegacyLink=!exactLink?(linksMap.get(collabId)||null):null
  const legacyOriginMatches=!!(rawLegacyLink&&(!rawLegacyLink.originDevice||rawLegacyLink.originDevice.trim().toLowerCase()===originDevice.trim().toLowerCase()))
  const uniqueRawOrigin=(rawOriginsByCollabId.get(collabId)?.size||0)<=1
  const link=exactLink||(legacyOriginMatches&&uniqueRawOrigin?rawLegacyLink:null)
  const ambiguousLegacyLink=(!exactLink&&legacyOriginMatches&&!uniqueRawOrigin)?rawLegacyLink:null
  const execSt=VALID_EXEC_STATUS.has(raw.executionStatus)?raw.executionStatus
   :(raw.status==='returned'?'returned'
   :raw.status==='waiting_resource'?'waiting_resource'
   :raw.status==='running'?'running'
   :raw.status==='failed'?'failed'
   :raw.status==='queued'?'queued'
   :'unknown')

  const fileSt=VALID_FILE_STATUS.has(raw.fileStatus)?raw.fileStatus
   :(raw.verified===true?'verified'
   :raw.verified===false&&execSt==='returned'?'verify_failed'
   :'not_collected')

  const outputHash=validSha256(raw.outputHash||raw.sha256||'')
  const acceptRes=deriveAcceptance(raw,fileSt,outputHash)

  const parentId=cleanId(raw.parentId||'')
  const parentOriginDevice=safeName(raw.parentOriginDevice||'',40)
  const groupId=cleanId(raw.groupId||'')
  const project=safeName(raw.project||raw.workspace||link?.project||link?.workspace||ambiguousLegacyLink?.project||ambiguousLegacyLink?.workspace||'',80)
  const threadId=cleanId(raw.threadId||link?.threadId||'',120)
  const hubTaskId=cleanId(raw.hubTaskId||link?.hubTaskId||'',80)
  const originHost=safeName(raw.originHost||link?.originHost||'',80)

  const item={
   collabId,
   nodeKey,
   ref:pairId?makeCollabRef(pairId,collabId,originDevice):nodeKey,
   legacyRef:pairId?makeCollabRef(pairId,collabId,''):collabId,
   title:safeName(raw.title||raw.step||`${raw.kind||'协作任务'} · ${collabId.slice(0,10)}`,120),
   kind:safeName(raw.kind||link?.kind||ambiguousLegacyLink?.kind||'collab',32),
   workflow:safeName(raw.workflow||'',32),
   originDevice,
   originHost,
   executorDevice,
   originHarness:safeName(raw.originHarness||raw.origin||'',32),
   executorHarness:safeName(raw.executorHarness||raw.harness||'',32),
   parentId,
   parentOriginDevice,
   groupId,
   step:safeName(raw.step||'',48),
   attempt:Number.isInteger(raw.attempt)&&raw.attempt>0?raw.attempt:1,
   project,
   threadId,
   threadKind:safeName(raw.threadKind||link?.kind||'',32),
   hubTaskId,
   executionStatus:execSt,
   waitReason:safeName(raw.waitReason||raw.reason||'',160),
   fileStatus:fileSt,
   acceptanceStatus:acceptRes.acceptanceStatus,
   outputHash,
   summary:safeName(raw.summary||'',280),
   startedAt:safeTimestamp(raw.startedAt||raw.started),
   updatedAt:safeTimestamp(raw.updatedAt||raw.endedAt||raw.ended||raw.startedAt||raw.started),
   endedAt:safeTimestamp(raw.endedAt||raw.ended),
   artifacts:Array.isArray(raw.artifacts)?raw.artifacts.map(normalizeArtifactStub).filter(Boolean).slice(0,20):[],
   timeline:normalizeTimeline(raw.timeline),
   externalOnly:true,
   anomalies:[...acceptRes.anomalies,...(ambiguousLegacyLink?['ambiguous_origin_link']:[])]
  }
  byKey.set(nodeKey,item)
  if(!keysByCollabId.has(collabId))keysByCollabId.set(collabId,new Set())
  keysByCollabId.get(collabId).add(nodeKey)
 }

 const resolveParentKey=item=>{
  if(!item.parentId)return {key:'',anomaly:''}
  // F07: Strictly scope parent lookup to explicit parentOriginDevice (if set) or same originDevice —
  // NEVER silently attach to a different origin device's same-ID task!
  const preferredOrigin=item.parentOriginDevice||item.originDevice
  const scopedKey=makeCollabKey(preferredOrigin,item.parentId)
  if(byKey.has(scopedKey))return {key:scopedKey,anomaly:''}
  return {key:'',anomaly:'missing_parent'}
 }

 // Validate explicit parent relationships on composite keys: detect duplicates, missing/ambiguous parents, and cycles!
 const rawParentKeyByNode=new Map()
 for(const item of byKey.values()){
  if(duplicateKeys.has(item.nodeKey))item.anomalies.push('duplicate_id')
  const {key,anomaly}=resolveParentKey(item)
  if(anomaly)item.anomalies.push(anomaly)
  rawParentKeyByNode.set(item.nodeKey,key)
 }

 for(const item of byKey.values()){
  const pKey=rawParentKeyByNode.get(item.nodeKey)||''
  if(!pKey){
   item.resolvedParentId=''
   item.resolvedParentKey=''
   continue
  }
  if(pKey===item.nodeKey){
   item.anomalies.push('cycle_detected')
   item.resolvedParentId=''
   item.resolvedParentKey=''
   continue
  }
  const seen=new Set([item.nodeKey])
  let cur=pKey
  let cyclic=false
  while(cur){
   if(seen.has(cur)){cyclic=true;break}
   seen.add(cur)
   cur=rawParentKeyByNode.get(cur)||''
  }
  if(cyclic){
   item.anomalies.push('cycle_detected')
   item.resolvedParentId=''
   item.resolvedParentKey=''
  }else{
   const parentItem=byKey.get(pKey)
   item.resolvedParentKey=pKey
   item.resolvedParentId=parentItem?parentItem.collabId:''
  }
 }

 const items=[...byKey.values()].sort((a,b)=>(b.updatedAt-a.updatedAt)||a.nodeKey.localeCompare(b.nodeKey))
 return {items,duplicateCount:duplicateKeys.size}
}

async function runFixedAgentctlExport(customCmd=null){
 if(typeof customCmd==='function'){
  return await customCmd()
 }
 const envCmd=process.env.AGENTHUB_COLLAB_CMD
 const cmd=envCmd?envCmd:'agentctl'
 const args=['tasks','--summary','--json']
 try{
  const {stdout}=await execFileAsync(cmd,args,{
   windowsHide:true,
   timeout:CMD_TIMEOUT_MS,
   maxBuffer:2*1024*1024,
   shell:process.platform==='win32'&&cmd==='agentctl'
  })
  const parsed=JSON.parse(String(stdout||'').trim()||'{}')
  if(Array.isArray(parsed)){
   return {state:parsed.length?'ok':'empty',items:parsed,source:'agentctl-tasks',complete:true}
  }
  const items=Array.isArray(parsed.tasks)?parsed.tasks:(Array.isArray(parsed.items)?parsed.items:[])
  return {
   state:items.length?'ok':'empty',
   items,
   source:'agentctl-tasks',
   complete:parsed.complete!==false,
   note:typeof parsed.note==='string'?safeName(parsed.note,160):''
  }
 }catch(e){
  const msg=String(e?.stderr||e?.message||'')
  if(e?.code==='ENOENT'||/not recognized|cannot find/i.test(msg)){
   return {state:'not_installed',items:[],source:'agentctl-missing',complete:true,note:'本机未安装 agentctl，此设备尚未接入协作任务'}
  }
  if(/Unknown option|unknown_command|ERR_PARSE_ARGS|unsupported/i.test(msg)){
   return {state:'unsupported_export',items:[],source:'agentctl-unsupported',complete:true,note:'此设备尚未接入协作任务（当前 agentctl 暂未提供 tasks --summary --json 只读导出）'}
  }
  if(e?.killed||/timed out|ETIMEDOUT/i.test(msg)){
   return {state:'error',items:[],source:'agentctl-timeout',complete:false,note:'读取本机协作任务摘要超时，不影响聊天与审批'}
  }
  return {state:'error',items:[],source:'agentctl-error',complete:false,note:'暂时无法读取本机协作任务摘要，请稍后重试'}
 }
}

export function createOrchestrationBridge({dir,exporter=null,deviceName=''}={}){
 const linksPath=path.join(dir,'collab-links.json')
 let cache=null
 let cacheAt=0
 let inflight=null
 let cursorSeq=0

 function loadLinks(){
  try{
   const raw=JSON.parse(fs.readFileSync(linksPath,'utf8').replace(/^\uFEFF/,''))
   return raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{}
  }catch{
   return {}
  }
 }

 function saveLinks(obj){
  const tmp=linksPath+'.tmp'
  fs.writeFileSync(tmp,JSON.stringify(obj,null,2),'utf8')
  fs.renameSync(tmp,linksPath)
 }

 function registerLink({pairId,collabId,originDevice='',originHost='',threadId='',hubTaskId='',kind='',workspace='',project=''}){
  const cid=cleanId(collabId)
  if(!cid||!pairId)return null
  const all=loadLinks()
  const key=originDevice?makeCollabKey(originDevice,cid):cid
  all[key]={
   pairId:String(pairId),
   collabId:cid,
   originDevice:safeName(originDevice,40),
   originHost:safeName(originHost,80),
   threadId:cleanId(threadId,120),
   hubTaskId:cleanId(hubTaskId,80),
   kind:safeName(kind,32),
   workspace:safeName(workspace,80),
   project:safeName(project||workspace,80),
   updatedAt:Date.now()
  }
  saveLinks(all)
  cache=null
  return all[key]
 }

 function removeLinksForPair(pairId){
  if(!pairId)return 0
  const all=loadLinks()
  let removed=0
  for(const [k,v] of Object.entries(all)){
   if(v?.pairId===pairId){delete all[k];removed++}
  }
  if(removed){saveLinks(all);cache=null}
  return removed
 }

 async function fetchRaw(force=false){
  const now=Date.now()
  if(!force&&cache&&(now-cacheAt)<CACHE_TTL_MS)return cache
  if(!inflight){
   inflight=(async()=>{
    const res=await runFixedAgentctlExport(exporter)
    cache={...res,fetchedAt:Date.now()}
    cacheAt=cache.fetchedAt
    cursorSeq++
    return cache
   })().finally(()=>{inflight=null})
  }
  return await inflight
 }

 // F10: Compute full normalized & project-filtered graph once so detailForPair NEVER misses item #101+!
 async function getFilteredGraph({pairId,allowedProjects=null,force=false}={}){
  const raw=await fetchRaw(force)
  const allLinks=loadLinks()
  const pairLinks=new Map()
  for(const [k,lk] of Object.entries(allLinks)){
   if(lk&&lk.pairId===pairId)pairLinks.set(k,lk)
  }
  const normalized=normalizeCollabGraph(raw.items,{
   pairId,
   linksMap:pairLinks,
   defaultOriginDevice:deviceName
  })
  let filtered=normalized.items
  let hiddenUnattributed=0
  if(Array.isArray(allowedProjects)&&allowedProjects.length){
   const allowSet=new Set(allowedProjects.map(p=>String(p||'').trim().toLowerCase()).filter(Boolean))
   const next=[]
   for(const it of filtered){
    if(!it.project){hiddenUnattributed++;continue}
    if(allowSet.has(it.project.toLowerCase()))next.push(it)
   }
   filtered=next
  }
  // W5 (0.7.11): Compute origin uniqueness across the FULL complete authorized graph (never per-page or incomplete export!)
  const graphComplete=raw.complete!==false
  const originsPerCollab=new Map()
  for(const it of filtered){
   if(!originsPerCollab.has(it.collabId))originsPerCollab.set(it.collabId,new Set())
   originsPerCollab.get(it.collabId).add(String(it.originDevice||'').trim().toLowerCase())
  }
  for(const it of filtered){
   it.uniqueOriginInGraph=graphComplete&&(originsPerCollab.get(it.collabId)?.size||0)===1
  }
  return {raw,filtered,hiddenUnattributed,originsPerCollab,graphComplete}
 }

 async function isCollabOriginUnique({pairId,collabId,allowedProjects=null,force=false}={}){
  const cid=cleanId(collabId)
  if(!cid)return false
  const {originsPerCollab,graphComplete}=await getFilteredGraph({pairId,allowedProjects,force})
  return graphComplete&&(originsPerCollab.get(cid)?.size||0)===1
 }

 async function listForPair({pairId,allowedProjects=null,force=false,limit=50,offset=0}={}){
  const {raw,filtered,hiddenUnattributed}=await getFilteredGraph({pairId,allowedProjects,force})
  const safeOff=Number.isInteger(offset)&&offset>=0?offset:0
  const safeLim=Number.isInteger(limit)&&limit>0?Math.min(limit,100):50
  const page=filtered.slice(safeOff,safeOff+safeLim)
  const hasMore=safeOff+page.length<filtered.length
  let note=raw.note||''
  if(hiddenUnattributed>0){
   const hint=`有 ${hiddenUnattributed} 条未标注项目的协作记录因项目白名单限制已隐藏`
   note=note?`${note}；${hint}`:hint
  }
  return {
   state:raw.state==='ok'&&filtered.length===0?'empty':raw.state,
   source:raw.source,
   note,
   hiddenUnattributed,
   complete:raw.complete!==false&&!hasMore,
   cursor:cursorSeq,
   total:filtered.length,
   offset:safeOff,
   limit:safeLim,
   hasMore,
   nextOffset:hasMore?safeOff+page.length:null,
   fetchedAt:raw.fetchedAt||Date.now(),
   items:page
  }
 }

 // F07 + F10: Strict composite-key full-graph lookup — NEVER fall back to another origin's same-ID task when ref or originDevice fails!
 async function detailForPair({pairId,ref='',collabId='',originDevice='',allowedProjects=null,force=false}={}){
  const {raw,filtered}=await getFilteredGraph({pairId,allowedProjects,force})
  const wantKey=originDevice&&collabId?makeCollabKey(originDevice,collabId):''
  let hit=null
  if(ref){
   hit=filtered.find(it=>it.ref===ref)||null
   if(!hit){
    const legacyHits=filtered.filter(it=>it.legacyRef===ref)
    if(legacyHits.length===1)hit=legacyHits[0]
   }
   // If explicit ref was supplied and did not match, NEVER fall back to bare collabId from another origin!
   if(!hit)return null
  }else if(wantKey){
   hit=filtered.find(it=>it.nodeKey===wantKey)||null
   if(!hit)return null
  }else if(collabId){
   const bareHits=filtered.filter(it=>it.collabId===collabId)
   if(bareHits.length===1)hit=bareHits[0]
  }
  if(!hit)return null

  const childCountByKey=new Map()
  for(const it of filtered){
   if(it.resolvedParentKey){
    childCountByKey.set(it.resolvedParentKey,(childCountByKey.get(it.resolvedParentKey)||0)+1)
   }
  }
  const children=filtered
   .filter(it=>it.resolvedParentKey===hit.nodeKey)
   .sort((a,b)=>(a.startedAt-b.startedAt)||a.nodeKey.localeCompare(b.nodeKey))
   .map(ch=>({...ch,childCount:childCountByKey.get(ch.nodeKey)||0}))
  const parent=hit.resolvedParentKey?(filtered.find(it=>it.nodeKey===hit.resolvedParentKey)||null):null
  const groupPeers=hit.groupId
   ?filtered.filter(it=>it.groupId===hit.groupId&&it.nodeKey!==hit.nodeKey&&it.originDevice.toLowerCase()===hit.originDevice.toLowerCase())
   :[]
  return {
   item:{...hit,childCount:children.length},
   parent:parent?{collabId:parent.collabId,nodeKey:parent.nodeKey,ref:parent.ref,title:parent.title,originDevice:parent.originDevice}:null,
   children,
   groupPeers,
   fetchedAt:raw.fetchedAt||Date.now(),
   state:raw.state
  }
 }

 async function diagnose(){
  const raw=await fetchRaw(true)
  return {
   state:raw.state,
   source:raw.source,
   note:raw.note||'',
   count:Array.isArray(raw.items)?raw.items.length:0,
   checkedAt:raw.fetchedAt||Date.now()
  }
 }

 return {
  listForPair,
  detailForPair,
  isCollabOriginUnique,
  registerLink,
  removeLinksForPair,
  diagnose,
  invalidateCache(){cache=null;cacheAt=0}
 }
}
