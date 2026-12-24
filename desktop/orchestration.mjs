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

export function makeCollabRef(pairId,collabId){
 return createHash('sha256').update(`collab:${pairId}:${collabId}`).digest('hex').slice(0,24)
}

function normalizeArtifactStub(raw){
 if(!raw||typeof raw!=='object')return null
 const displayName=safeName(raw.displayName||raw.name||'',120)
 const sha256=typeof raw.sha256==='string'&&/^[a-f0-9]{64}$/i.test(raw.sha256)?raw.sha256.toLowerCase():''
 if(!displayName||!sha256)return null
 return {
  artifactId:cleanId(raw.artifactId||'',64),
  displayName,
  mimeType:String(raw.mimeType||'').slice(0,64),
  size:Number.isSafeInteger(raw.size)&&raw.size>=0?raw.size:0,
  sha256,
  fileStatus:VALID_FILE_STATUS.has(raw.fileStatus)?raw.fileStatus:'not_collected',
  acceptanceStatus:VALID_ACCEPT_STATUS.has(raw.acceptanceStatus)?raw.acceptanceStatus:'unassessed',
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

// Strict whitelist normalization + explicit-only relationship graph validation (A02):
// - NEVER merge unrelated items by title, workspace, or close timestamp.
// - Detect duplicate IDs, missing parentId (orphan), and cycles explicitly while keeping items visible!
export function normalizeCollabGraph(rawItems,{pairId='',linksMap=new Map(),defaultOriginDevice=''}={}){
 const input=Array.isArray(rawItems)?rawItems:[]
 const byId=new Map()
 const duplicateIds=new Set()

 for(const raw of input){
  if(!raw||typeof raw!=='object')continue
  const collabId=cleanId(raw.id||raw.collabId||'')
  if(!collabId)continue
  if(byId.has(collabId)){
   duplicateIds.add(collabId)
   const prev=byId.get(collabId)
   const prevUpd=prev.updatedAt||0
   const curUpd=safeTimestamp(raw.updatedAt||raw.endedAt||raw.startedAt)
   if(curUpd<prevUpd)continue
  }

  const link=linksMap.get(collabId)||null
  const execSt=VALID_EXEC_STATUS.has(raw.executionStatus)?raw.executionStatus
   :(raw.status==='returned'?'returned'
   :raw.status==='waiting_resource'?'waiting_resource'
   :raw.status==='running'?'running'
   :raw.status==='failed'?'failed'
   :raw.status==='queued'?'queued'
   :'unknown')

  let fileSt=VALID_FILE_STATUS.has(raw.fileStatus)?raw.fileStatus
   :(raw.verified===true?'verified'
   :raw.verified===false&&execSt==='returned'?'verify_failed'
   :'not_collected')

  // Acceptance is ONLY trusted when assessment matches current outputHash and verified file!
  let acceptSt='unassessed'
  if(VALID_ACCEPT_STATUS.has(raw.acceptanceStatus)){
   acceptSt=raw.acceptanceStatus
  }else if(raw.accepted===true&&fileSt==='verified'){
   acceptSt='accepted'
  }else if(raw.accepted===false){
   acceptSt='rejected'
  }

  const parentId=cleanId(raw.parentId||'')
  const groupId=cleanId(raw.groupId||'')
  const originDevice=safeName(raw.originDevice||raw.self||defaultOriginDevice||'本机',40)
  const executorDevice=safeName(raw.executorDevice||raw.device||originDevice,40)
  const project=safeName(raw.project||raw.workspace||link?.project||link?.workspace||'',80)
  const threadId=cleanId(raw.threadId||link?.threadId||'',120)
  const hubTaskId=cleanId(raw.hubTaskId||link?.hubTaskId||'',80)
  const outputHash=typeof raw.outputHash==='string'&&/^[a-f0-9]{64}$/i.test(raw.outputHash)?raw.outputHash.toLowerCase():''

  const item={
   collabId,
   ref:pairId?makeCollabRef(pairId,collabId):collabId,
   title:safeName(raw.title||raw.step||`${raw.kind||'协作任务'} · ${collabId.slice(0,10)}`,120),
   kind:safeName(raw.kind||link?.kind||'collab',32),
   workflow:safeName(raw.workflow||'',32),
   originDevice,
   executorDevice,
   originHarness:safeName(raw.originHarness||raw.origin||'',32),
   executorHarness:safeName(raw.executorHarness||raw.harness||'',32),
   parentId,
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
   acceptanceStatus:acceptSt,
   outputHash,
   summary:safeName(raw.summary||'',280),
   startedAt:safeTimestamp(raw.startedAt||raw.started),
   updatedAt:safeTimestamp(raw.updatedAt||raw.endedAt||raw.ended||raw.startedAt||raw.started),
   endedAt:safeTimestamp(raw.endedAt||raw.ended),
   artifacts:Array.isArray(raw.artifacts)?raw.artifacts.map(normalizeArtifactStub).filter(Boolean).slice(0,20):[],
   timeline:normalizeTimeline(raw.timeline),
   externalOnly:true,
   anomalies:[]
  }
  byId.set(collabId,item)
 }

 // Validate explicit parent relationships: detect duplicates, missing parents, and cycles!
 for(const item of byId.values()){
  if(duplicateIds.has(item.collabId))item.anomalies.push('duplicate_id')
  if(item.parentId){
   if(item.parentId===item.collabId){
    item.anomalies.push('cycle_detected')
    item.resolvedParentId=''
   }else if(!byId.has(item.parentId)){
    item.anomalies.push('missing_parent')
    item.resolvedParentId=''
   }else{
    // Walk ancestors to detect cycles
    const seen=new Set([item.collabId])
    let cur=item.parentId
    let cyclic=false
    while(cur){
     if(seen.has(cur)){cyclic=true;break}
     seen.add(cur)
     const p=byId.get(cur)
     cur=p?.parentId||''
    }
    if(cyclic){
     item.anomalies.push('cycle_detected')
     item.resolvedParentId=''
    }else{
     item.resolvedParentId=item.parentId
    }
   }
  }else{
   item.resolvedParentId=''
  }
 }

 const items=[...byId.values()].sort((a,b)=>(b.updatedAt-a.updatedAt)||a.collabId.localeCompare(b.collabId))
 return {items,duplicateCount:duplicateIds.size}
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

 function registerLink({pairId,collabId,threadId='',hubTaskId='',kind='',workspace='',project=''}){
  const cid=cleanId(collabId)
  if(!cid||!pairId)return null
  const all=loadLinks()
  all[cid]={
   pairId:String(pairId),
   collabId:cid,
   threadId:cleanId(threadId,120),
   hubTaskId:cleanId(hubTaskId,80),
   kind:safeName(kind,32),
   workspace:safeName(workspace,80),
   project:safeName(project||workspace,80),
   updatedAt:Date.now()
  }
  saveLinks(all)
  cache=null
  return all[cid]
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

 async function listForPair({pairId,allowedProjects=null,force=false,limit=50,offset=0}={}){
  const raw=await fetchRaw(force)
  const allLinks=loadLinks()
  const pairLinks=new Map()
  for(const [cid,lk] of Object.entries(allLinks)){
   if(lk&&lk.pairId===pairId)pairLinks.set(cid,lk)
  }
  const normalized=normalizeCollabGraph(raw.items,{
   pairId,
   linksMap:pairLinks,
   defaultOriginDevice:deviceName
  })
  let filtered=normalized.items
  if(Array.isArray(allowedProjects)&&allowedProjects.length){
   const allowSet=new Set(allowedProjects.map(p=>String(p||'').trim().toLowerCase()).filter(Boolean))
   filtered=filtered.filter(it=>!it.project||allowSet.has(it.project.toLowerCase()))
  }
  const safeOff=Number.isInteger(offset)&&offset>=0?offset:0
  const safeLim=Number.isInteger(limit)&&limit>0?Math.min(limit,100):50
  const page=filtered.slice(safeOff,safeOff+safeLim)
  return {
   state:raw.state==='ok'&&filtered.length===0?'empty':raw.state,
   source:raw.source,
   note:raw.note||'',
   complete:raw.complete!==false&&(safeOff+page.length>=filtered.length),
   cursor:cursorSeq,
   total:filtered.length,
   offset:safeOff,
   hasMore:safeOff+page.length<filtered.length,
   fetchedAt:raw.fetchedAt||Date.now(),
   items:page
  }
 }

 async function detailForPair({pairId,ref='',collabId='',allowedProjects=null,force=false}={}){
  const res=await listForPair({pairId,allowedProjects,force,limit:100,offset:0})
  const hit=res.items.find(it=>(ref&&it.ref===ref)||(collabId&&it.collabId===collabId))
  if(!hit)return null
  const children=res.items.filter(it=>it.resolvedParentId===hit.collabId)
  const groupPeers=hit.groupId?res.items.filter(it=>it.groupId===hit.groupId&&it.collabId!==hit.collabId):[]
  return {
   item:hit,
   children,
   groupPeers,
   fetchedAt:res.fetchedAt,
   state:res.state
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
  registerLink,
  removeLinksForPair,
  diagnose,
  invalidateCache(){cache=null;cacheAt=0}
 }
}
