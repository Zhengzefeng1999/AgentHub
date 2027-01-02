import {DatabaseSync} from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {createHash,randomBytes} from 'node:crypto'
import {execFile,execFileSync} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
import {
 piContextLimit,codexModels,agyModels,opencodeModels,claudeModels,customModels,
 codexTurn,agyTurn,piTurn,piAbort,genericAcpTurn,claudeTurn,dshTurn,genericCliTurn
} from './direct.mjs'
import {
 listHarnesses,getHarness,publicHarnessMeta,harnessFeatures,
 listLocalSessions,readLocalSession,appendLocalTurn
} from './harnesses.mjs'
import {rootIdFor} from './workspace-files.mjs'

const home=os.homedir()
const codex=path.join(home,'.codex')
const agy=path.join(home,'.gemini','antigravity')
const cli=path.join(home,'.gemini','antigravity-cli')
const opencodeDb=path.join(home,'.local','share','opencode','opencode.db')
const claudeProjects=path.join(home,'.claude','projects')
const dshSessions=path.join(home,'.dsh','sessions')

export const digest=s=>createHash('sha256').update(s).digest('hex')
const rawReadingMeta=new WeakMap()
function fullProseHash(role,rawText){
 if(role!=='user'&&role!=='assistant')return ''
 const t=typeof rawText==='string'?rawText.trim():''
 return t?digest(role+'\0'+t):''
}
function markReadingMeta(msg,meta){
 if(msg&&meta&&meta.fullTextHash)rawReadingMeta.set(msg,meta)
}
const clean=x=>String(x||'').replace(/[\u0000-\u001f]+/g,' ').trim().slice(0,120)
const textOf=v=>typeof v==='string'?v:Array.isArray(v)?v.filter(x=>['text','input_text','output_text'].includes(x.type)).map(x=>x.text).join('\n'):''
const thinkingOf=v=>Array.isArray(v)?v.filter(x=>x.type==='thinking'&&typeof x.thinking==='string').map(x=>x.thinking).join('\n\n'):''

function check(ok,err='unavailable'){if(!ok)throw Error(err)}
function sq(file,sql,...args){
 const db=new DatabaseSync(file,{readOnly:true,timeout:1200})
 try{return db.prepare(sql).all(...args)}finally{db.close()}
}
function normDir(p){
 if(!p||typeof p!=='string')return ''
 const cleaned=p.replace(/^\\\\\?\\/,'').trim()
 if(!cleaned)return ''
 try{return path.resolve(cleaned)}catch{return ''}
}
function dirExists(p){
 try{return !!p&&fs.existsSync(p)&&fs.statSync(p).isDirectory()}catch{return false}
}
function dirLabel(dir){
 const base=path.basename(dir)
 return base||dir
}
function canonicalRootId(dir){
 if(!dir)return ''
 let canon=dir
 try{canon=fs.realpathSync(dir)}catch{}
 return rootIdFor(canon)
}
function entry(kind,key,title,time,extra={}){
 const cwd=normDir(extra.cwd)
 const workspace=cwd?dirLabel(cwd):''
 const projectId=cwd?projectIdOf(kind,cwd):''
 const rootId=cwd?canonicalRootId(cwd):''
 return {kind,key,id:digest(kind+'|'+key),title:clean(title)||'未命名会话',time:Number(time)||0,direct:true,...extra,cwd,workspace,projectId,rootId}
}
function safeMessage(role,text,thinking=''){
 const t=typeof text==='string'?text.trim():''
 const th=typeof thinking==='string'?thinking.trim():''
 if(!['user','assistant'].includes(role)||(!t&&!th))return
 if(role==='user'&&/^\s*(?:# AGENTS\.md instructions|<environment_context>|<turn_aborted>|<permissions instructions>|<subagent_notification>|<user_instructions>|<INSTRUCTIONS>|<skill>)/i.test(t))return
 const m={role,text:t.slice(0,32000)}
 if(th)m.thinking=th.slice(0,16000)
 return m
}

const workspaceRegistry=new Map()
function projectIdOf(kind,dir){
 const key=digest(kind+'|'+dir.toLowerCase()).slice(0,16)
 workspaceRegistry.set(key,{kind,dir})
 return key
}
function resolveProjectDir(kind,projectId){
 const hit=workspaceRegistry.get(projectId)
 if(hit&&hit.kind===kind&&dirExists(hit.dir))return hit.dir
 return ''
}
function isNoiseDir(d){
 const low=d.toLowerCase().replace(/\\/g,'/')
 return /\/windows\/system32(\/|$)|\/appdata\/local\/temp(\/|$)|\/\.agentctl\/|\/pi-p1-check(\/|$)|\/isolated(\/|$)|\/agenthubdata\//.test(low)
}
function packProjects(kind,dirs){
 const seen=new Map()
 for(const raw of dirs){
  const d=normDir(raw)
  if(!d||!dirExists(d)||isNoiseDir(d))continue
  const k=d.toLowerCase()
  if(!seen.has(k))seen.set(k,d)
 }
 const list=[...seen.values()].slice(0,40)
 const counts=new Map()
 for(const d of list){const b=dirLabel(d).toLowerCase();counts.set(b,(counts.get(b)||0)+1)}
 return list.map(d=>{
  const base=dirLabel(d)
  const parent=path.basename(path.dirname(d))
  const name=counts.get(base.toLowerCase())>1&&parent?`${parent} / ${base}`:base
  return {id:projectIdOf(kind,d),name,hint:parent&&parent!==base?parent:'',rootId:canonicalRootId(d)}
 })
}

function codexList(){
 const db=fs.readdirSync(codex).filter(n=>/^state_\d+\.sqlite$/.test(n)).sort((a,b)=>parseInt(b.slice(6))-parseInt(a.slice(6)))[0]
 check(db)
 return sq(path.join(codex,db),"select id,cwd,rollout_path,title,name,first_user_message,updated_at from threads where archived=0 and (thread_source='user' or (thread_source is null and source='vscode')) and (length(name)>0 or length(title)>0 or length(first_user_message)>0) order by updated_at desc limit 350")
 .map(x=>({...x,rollout_path:(x.rollout_path||'').replace(/^\\\\\?\\/,'')}))
 .filter(x=>x.rollout_path&&path.resolve(x.rollout_path).toLowerCase().startsWith((path.join(codex,'sessions')+path.sep).toLowerCase())&&fs.existsSync(x.rollout_path))
 .map(x=>entry('Codex',x.id,x.name||x.title||x.first_user_message,x.updated_at*1000,{file:x.rollout_path,cwd:x.cwd,direct:true}))
}

export function parseCodexLines(lines,{expectedKey='',logGen='',lineOffsets=null,partialHead=false}={}){
 let messages=[],busy=false,partial=false,pendingThinking=[],pendingTools=[],sessionInfo=null,rollbackGen=0
 const toolByCallId=new Map()
 const memLocCounts=new Map()
 const memLocPairs=[]
 const finalizeTools=(list,isTrailingBusy)=>list.map(({_ts,resolved,...rest})=>{
  if(resolved)return rest
  if(isTrailingBusy)return {...rest,ok:true,running:true,...(_ts>0?{startedAt:_ts}:{}),durationMs:0}
  return {...rest,ok:false,incomplete:true,durationMs:0}
 })
 for(let li=0;li<lines.length;li++){
  const line=lines[li]
  if(!line)continue
  let e;try{e=JSON.parse(line)}catch{partial=true;continue}
  const p=e.payload
  if(!p)continue
  const evTs=e.timestamp?Date.parse(e.timestamp):0
  if(e.type==='session_meta'&&expectedKey)check(p.id===expectedKey,'changed')
  if(e.type==='event_msg'){
   if(p.type==='token_count'&&p.info?.last_token_usage){
    sessionInfo={contextTokens:p.info.last_token_usage.total_tokens,contextWindow:p.info.model_context_window}
   }
   if(p.type==='thread_rolled_back'||p.type==='context_compacted')sessionInfo=null
   if(p.type==='task_started')busy=true
   if(['turn_aborted','task_complete','task_failed'].includes(p.type))busy=false
   if(p.type==='thread_rolled_back'){partial=true;rollbackGen++;messages=[];pendingThinking=[];pendingTools=[];toolByCallId.clear();memLocCounts.clear();memLocPairs.length=0}
  }
  if(e.type==='response_item'&&p.type==='reasoning'&&Array.isArray(p.summary)){
   const summary=p.summary.filter(x=>x.type==='summary_text'&&x.text).map(x=>x.text.trim()).filter(Boolean).join('\n')
   if(summary)pendingThinking.push(summary)
  }
  if(e.type==='response_item'&&(p.type==='function_call'||p.type==='custom_tool_call')){
   let parsedArgs=p.arguments??p.input
   if(typeof parsedArgs==='string'){try{parsedArgs=JSON.parse(parsedArgs)}catch{}}
   const t={
    name:String(p.name||'tool').slice(0,40),
    detail:summarizeToolArg(parsedArgs),
    ok:true,
    durationMs:0,
    resolved:false,
    _ts:Number.isFinite(evTs)?evTs:0
   }
   if(p.call_id)toolByCallId.set(p.call_id,t)
   pendingTools.push(t)
   continue
  }
  if(e.type==='response_item'&&(p.type==='function_call_output'||p.type==='custom_tool_call_output')){
   const hit=p.call_id?toolByCallId.get(p.call_id):null
   if(hit){
    hit.resolved=true
    if(Number.isFinite(evTs)&&hit._ts>0&&evTs>=hit._ts)hit.durationMs=Math.max(0,evTs-hit._ts)
    const outStr=typeof p.output==='string'?p.output:''
    if(p.status==='failed'||p.status==='error'||/"exit_code"\s*:\s*[1-9]|Exit code:\s*[1-9]/i.test(outStr))hit.ok=false
   }
   continue
  }
  if(e.type!=='response_item'||p.type!=='message'||!['user','assistant'].includes(p.role))continue
  if(p.role==='user'&&(pendingTools.length||pendingThinking.length)){
   const flushTools=finalizeTools(pendingTools,false)
   const flushTh=pendingThinking.join('\n\n')
   messages.push({role:'assistant',text:'',...(flushTh?{thinking:flushTh}:{}),...(flushTools.length?{tools:flushTools}:{})})
   pendingThinking=[];pendingTools=[]
  }
  const th=p.role==='assistant'&&pendingThinking.length?pendingThinking.join('\n\n'):''
  const rawText=textOf(p.content)
  const msg=safeMessage(p.role,rawText,th)
  if(msg){
   const fth=fullProseHash(p.role,rawText)
   const byteOff=Array.isArray(lineOffsets)&&Number.isInteger(lineOffsets[li])?lineOffsets[li]:null
   const ordTag=Number.isInteger(e.ordinal)?String(e.ordinal):''
   const pidTag=typeof p.id==='string'&&p.id.trim()?p.id.trim():''
   if(fth){
    if(logGen&&byteOff!==null){
     markReadingMeta(msg,{mode:'stable',locator:`cx:${logGen}:${rollbackGen}:b${byteOff}:${ordTag}:${pidTag}`,role:p.role,fullTextHash:fth})
    }else if(!partialHead&&(ordTag||pidTag)){
     const loc=`cxm:${expectedKey}:${rollbackGen}:o${ordTag}:i${pidTag}`
     memLocCounts.set(loc,(memLocCounts.get(loc)||0)+1)
     memLocPairs.push({msg,loc,role:p.role,fullTextHash:fth})
    }else{
     markReadingMeta(msg,{mode:'window',locator:'',role:p.role,fullTextHash:fth})
    }
   }
   if(p.role==='assistant'){
    if(pendingTools.length)msg.tools=finalizeTools(pendingTools,false)
    pendingThinking=[];pendingTools=[]
   }
   messages.push(msg)
  }else if(p.role==='assistant'&&pendingTools.length){
   messages.push({role:'assistant',text:'',...(th?{thinking:th}:{}),tools:finalizeTools(pendingTools,false)})
   pendingThinking=[];pendingTools=[]
  }
 }
 for(const item of memLocPairs){
  if(memLocCounts.get(item.loc)===1){
   markReadingMeta(item.msg,{mode:'stable',locator:item.loc,role:item.role,fullTextHash:item.fullTextHash})
  }
 }
 if(pendingThinking.length||pendingTools.length){
  const flushTools=finalizeTools(pendingTools,busy)
  const th=pendingThinking.join('\n\n')
  if(flushTools.length)messages.push({role:'assistant',text:'',...(th?{thinking:th}:{}),tools:flushTools})
  else{
   const msg=safeMessage('assistant','',th)
   if(msg)messages.push(msg)
  }
 }
 return {messages,busy,partial,...(sessionInfo?{sessionInfo}:{})}
}

export function readCodexRolloutFile(file,expectedKey=''){
 const fd=fs.openSync(file,'r')
 try{
  const size=fs.fstatSync(fd).size
  let logGen=''
  if(size>0){
   const headLen=Math.min(4096,size)
   const headBuf=Buffer.alloc(headLen)
   fs.readSync(fd,headBuf,0,headLen,0)
   const nl0=headBuf.indexOf(0x0a)
   const firstRaw=(nl0>=0?headBuf.subarray(0,nl0):headBuf).toString('utf8').replace(/\r$/,'')
   if(firstRaw){
    logGen=digest(firstRaw)
    if(expectedKey){
     try{
      const headObj=JSON.parse(firstRaw)
      if(headObj?.type==='session_meta'&&headObj.payload)check(headObj.payload.id===expectedKey,'changed')
     }catch{}
    }
   }
  }
  const n=Math.min(12*1024*1024,size)
  const baseOffset=size-n
  const buf=Buffer.alloc(n)
  if(n>0)fs.readSync(fd,buf,0,n,baseOffset)
  const partialHead=n<size
  const lines=[],lineOffsets=[]
  let pos=0
  if(partialHead){
   const firstNl=buf.indexOf(0x0a)
   pos=firstNl>=0?firstNl+1:buf.length
  }
  while(pos<buf.length){
   const nl=buf.indexOf(0x0a,pos)
   const end=nl>=0?nl:buf.length
   lines.push(buf.subarray(pos,end).toString('utf8').replace(/\r$/,''))
   lineOffsets.push(baseOffset+pos)
   if(nl<0)break
   pos=nl+1
  }
  const res=parseCodexLines(lines,{expectedKey,logGen,lineOffsets,partialHead})
  if(partialHead)res.partial=true
  return res
 }finally{fs.closeSync(fd)}
}

function codexRead(row){
 const file=fs.realpathSync(row.file)
 check(file.toLowerCase().startsWith(fs.realpathSync(path.join(codex,'sessions')).toLowerCase()+path.sep))
 return readCodexRolloutFile(file,row.key)
}

function fromWorkspace(raw){
 try{
  const arr=JSON.parse(raw)
  if(Array.isArray(arr)&&arr[0])return fileURLToPath(arr[0])
 }catch{}
 return ''
}

function agyRows(folder){
 const db=path.join(folder,'conversation_summaries.db')
 const killed=sq(db,'pragma table_info(conversation_summaries)').some(c=>c.name==='killed')?'killed':'0 as killed'
 return sq(db,`select conversation_id,workspace_uris,title,last_modified_time,not_fully_idle,status,${killed} from conversation_summaries where nesting_depth=0 and step_count>0 order by last_modified_time desc limit 350`)
 .filter(x=>/^[0-9a-f-]{36}$/i.test(x.conversation_id))
 .map(x=>entry('Antigravity',x.conversation_id,x.title,Date.parse(x.last_modified_time.replace(' ','T').replace(/(\.\d{3})\d+/,'$1')),{
  // Legacy CLI summaries can have no status. Only positive activity is evidence.
  busy:!Number(x.killed)&&(Number(x.not_fully_idle)===1||x.status==='CASCADE_RUN_STATUS_RUNNING'),
  desktop:folder===agy,
  direct:true,
  cwd:fromWorkspace(x.workspace_uris)
 }))
}

function agyList(){
 const rows=[]
 if(fs.existsSync(path.join(cli,'conversation_summaries.db')))rows.push(...agyRows(cli))
 if(fs.existsSync(path.join(agy,'conversation_summaries.db')))rows.push(...agyRows(agy))
 return rows
}

export function field(bytes,want){
 if(!bytes)return
 const b=Buffer.from(bytes);let i=0
 function read(){
  let x=0
  for(let n=0;n<10&&i<b.length;n++){const c=b[i++];x+=(c&127)*2**(7*n);if(c<128)return x}
  throw Error('format')
 }
 while(i<b.length){
  const t=read(),w=t&7
  if(w===0)read()
  else if(w===1)i+=8
  else if(w===5)i+=4
  else if(w===2){
   const l=read();check(l<=b.length-i,'format')
   if((t>>>3)===want)return b.subarray(i,i+l)
   i+=l
  }else throw Error('format')
 }
}

export function readAgyStepsDb(file,{desktop=true,maxMessages=120,busy=false}={}){
 const cap=Math.max(1,Math.min(2000,Number(maxMessages)||120))
 const steps=sq(file,`select idx,step_type,step_format,step_payload from steps where step_type in (14,15) order by idx desc limit ${cap+1}`)
 let messages=[],partial=steps.length>cap
 const ordered=steps.slice(0,cap).reverse()
 const idxCounts=new Map()
 for(const s of ordered){if(Number.isInteger(s.idx))idxCounts.set(s.idx,(idxCounts.get(s.idx)||0)+1)}
 for(const s of ordered){
  const user=s.step_type===14
  try{
   check(s.step_format===0,'format')
   const v=field(s.step_payload,user?19:20)
   const text=user?field(v,2):(field(v,1)||field(v,8))
   const thought=!user?(field(v,3)||field(v,10)):null
   const thStr=thought?thought.toString('utf8'):''
   const safeTh=thStr&&!/[\x00-\x08\x0e-\x1f]/.test(thStr)?thStr:''
   if(!text){if(user)partial=true;continue}
   const rawText=text.toString('utf8')
   const role=user?'user':'assistant'
   const msg=safeMessage(role,rawText,safeTh)
   if(msg){
    if(s.idx!=null)msg.id='agy_'+String(s.idx)
    const fth=fullProseHash(role,rawText)
    if(fth&&Number.isInteger(s.idx)&&s.idx>=0&&idxCounts.get(s.idx)===1){
     markReadingMeta(msg,{mode:'stable',locator:`ag:${desktop?'d':'c'}:${s.idx}:${s.step_type}`,role,fullTextHash:fth})
    }else if(fth){
     markReadingMeta(msg,{mode:'window',locator:'',role,fullTextHash:fth})
    }
    messages.push(msg)
   }
  }catch{partial=true}
 }
 return {messages,partial,busy}
}

function agyRead(row,{maxMessages=120}={}){
 const file=path.join(row.desktop?agy:cli,'conversations',row.key+'.db')
 return readAgyStepsDb(file,{desktop:!!row.desktop,maxMessages,busy:!!row.busy})
}

let piCfg
function piConfig(){
 if(piCfg)return piCfg
 const remote=JSON.parse(fs.readFileSync(path.join(home,'.pi','agent','remote-agents.json'),'utf8')).remotes
 const cfg=Object.values(remote).find(x=>/^http:\/\/(localhost|127\.0\.0\.1):[0-9]+\/?$/.test(x.url||''))
 check(cfg,'piConfig')
 const u=new URL(cfg.url)
 let secret=cfg.password
 if(secret?.startsWith('$')){
  const n=secret.slice(1);check(/^[A-Za-z_][A-Za-z_0-9]*$/.test(n),'piConfig')
  secret=process.env[n]||execFileSync('pwsh',['-NoProfile','-NonInteractive','-Command',"[Console]::Write([Environment]::GetEnvironmentVariable('"+n+"','User'))"],{encoding:'utf8',windowsHide:true,timeout:5000})
 }
 check(secret,'piConfig')
 return piCfg={url:u.origin,headers:{Authorization:'Basic '+Buffer.from('pi:'+secret).toString('base64'),'Content-Type':'application/json'}}
}

async function piFetch(suffix,data){
 const cfg=piConfig()
 const r=await fetch(cfg.url+suffix,{headers:cfg.headers,redirect:'error',signal:AbortSignal.timeout(data?20000:suffix==='/api/models'?16000:7500),...(data?{method:'POST',body:JSON.stringify(data)}:{})})
 if(!r.ok){if(r.status===401)piCfg=null;throw Error(data?.type==='prompt'?'uncertain':'piUnavailable')}
 return r.json()
}

async function piList(){
 const x=await piFetch('/api/sessions')
 return x.sessions.filter(r=>!r.transient&&r.id&&r.messageCount>0).slice(0,350)
  .map(r=>entry('Pi',r.id,r.name||r.firstMessage,typeof r.modified==='number'?r.modified:Date.parse(r.modified),{
   busy:x.runningSessionIds?.includes(r.id)||false,
   awaitingInput:x.awaitingInputSessionIds?.includes(r.id)||false,
   cwd:r.cwd||'',
   direct:true
  }))
}

function summarizeToolArg(args){
 if(!args)return ''
 if(typeof args==='string')return args.replace(/\s+/g,' ').trim().slice(0,180)
 if(Array.isArray(args))return args.map(String).join(' ').replace(/\s+/g,' ').trim().slice(0,180)
 if(typeof args==='object'){
  const pick=args.command??args.cmd??args.path??args.file_path??args.filePath??args.query??args.url??args.pattern??args.prompt??args.name
  if(Array.isArray(pick))return pick.map(String).join(' ').replace(/\s+/g,' ').trim().slice(0,180)
  if(typeof pick==='string')return pick.replace(/\s+/g,' ').trim().slice(0,180)
  try{return JSON.stringify(args).slice(0,180)}catch{return ''}
 }
 return ''
}

export function parsePiContextMessages(data,{busy=false,entryIds=null}={}){
 const resultById=new Map()
 let lastChatIdx=-1
 const hasAlignedIds=Array.isArray(entryIds)&&entryIds.length===data.length
 const idCounts=new Map()
 if(hasAlignedIds){
  for(const rawId of entryIds){
   const eid=typeof rawId==='string'?rawId.trim():''
   if(eid)idCounts.set(eid,(idCounts.get(eid)||0)+1)
  }
 }
 for(let i=0;i<data.length;i++){
  const m=data[i]
  if(m.role==='user'||m.role==='assistant')lastChatIdx=i
  if(m.role==='toolResult'&&(m.toolCallId||m.id)){
   resultById.set(m.toolCallId||m.id,{
    ok:!m.isError,
    durationMs:Number.isFinite(m.durationMs)&&m.durationMs>=0?m.durationMs:null,
    name:typeof m.toolName==='string'?m.toolName:''
   })
  }
 }
 const messages=[]
 for(let i=0;i<data.length;i++){
  const m=data[i]
  const eid=hasAlignedIds&&typeof entryIds[i]==='string'?entryIds[i].trim():''
  if(m.role==='custom'&&m.customType==='pi-boundary-v1'){
   const rawText=textOf(m.content)
   const msg=safeMessage('user',rawText)
   if(msg){
    const out={...msg,time:Number(m.timestamp)||0}
    const fth=fullProseHash('user',rawText)
    if(fth){
     if(eid&&idCounts.get(eid)===1)markReadingMeta(out,{mode:'stable',locator:'pi:'+eid,role:'user',fullTextHash:fth})
     else markReadingMeta(out,{mode:'window',locator:'',role:'user',fullTextHash:fth})
    }
    messages.push(out)
   }
   continue
  }
  if(!['user','assistant'].includes(m.role))continue
  const tools=[]
  if(m.role==='assistant'&&Array.isArray(m.content)){
   const startTs=Number(m.timestamp)||0
   const generated=Number.isFinite(m.durationMs)&&m.durationMs>=0?m.durationMs:null
   for(const c of m.content){
    if(c.type==='toolCall'||c.type==='tool_use'){
     const callId=c.toolCallId||c.id||''
     const res=callId?resultById.get(callId):null
     const name=String(c.toolName||c.name||res?.name||'tool').slice(0,40)
     const detail=summarizeToolArg(c.input??c.arguments??c.args)
     if(res){
      // The assistant timestamp includes generation, and sibling tools may run in parallel.
      const rawDur=res.durationMs>0?res.durationMs:0
      tools.push({toolId:String(callId),name,detail,ok:res.ok,durationMs:Math.max(0,rawDur)})
     }else if(busy&&i===lastChatIdx){
      const startedAt=Number(c.startedAt)>0?Number(c.startedAt):startTs+(generated||0)
      tools.push({toolId:String(callId),name,detail,ok:true,running:true,startedAt,
       timingUnknown:!(Number(c.startedAt)>0)&&(!startTs||generated===null||tools.length>0),durationMs:0})
     }else{
      tools.push({toolId:String(callId),name,detail,ok:false,incomplete:true,durationMs:0})
     }
    }
   }
  }
  const rawText=textOf(m.content)
  const msg=safeMessage(m.role,rawText,m.role==='assistant'?thinkingOf(m.content):'')
  const time=Number(m.timestamp)
  if(msg){
   if(time>0&&Number.isFinite(time))msg.time=time
   if(tools.length)msg.tools=tools
   const fth=fullProseHash(m.role,rawText)
   if(fth){
    if(eid&&idCounts.get(eid)===1)markReadingMeta(msg,{mode:'stable',locator:'pi:'+eid,role:m.role,fullTextHash:fth})
    else markReadingMeta(msg,{mode:'window',locator:'',role:m.role,fullTextHash:fth})
   }
   messages.push(msg)
  }else if(tools.length){
   messages.push({role:'assistant',text:'',tools,...(time>0&&Number.isFinite(time)?{time}:{})})
  }
 }
 return messages
}

async function piRead(row,{maxMessages=120}={}){
 let x=await piFetch('/api/sessions/'+encodeURIComponent(row.key)+'/context')
 if(maxMessages>120&&x?.context?.hasMore===true){
  try{
   const xFull=await piFetch('/api/sessions/'+encodeURIComponent(row.key)+'/context?tail='+Math.min(1000,maxMessages))
   if(Array.isArray(xFull?.context?.messages))x=xFull
  }catch{}
 }
 const data=x.context?.messages
 check(Array.isArray(data),'piUnavailable')
 const entryIds=Array.isArray(x.context?.entryIds)?x.context.entryIds:null
 const partial=!!x.context?.hasMore
 let busy=!!row.busy
 let awaitingInput=!!row.awaitingInput
 // Refresh live Pi running/awaiting state when active OR when the trailing turn might have just started running,
 // so getList()'s 4s cache never causes a running tool to look finished or vice versa!
 const resultIds=new Set(data.filter(m=>m.role==='toolResult').map(m=>m.toolCallId||m.id).filter(Boolean))
 const lastChat=[...data].reverse().find(m=>m.role==='user'||m.role==='assistant')
 const hasTrailingUnresolved=!!(lastChat?.role==='assistant'&&Array.isArray(lastChat.content)&&lastChat.content.some(c=>(c.type==='toolCall'||c.type==='tool_use')&&!resultIds.has(c.toolCallId||c.id||'')))
 if(busy||awaitingInput||lastChat?.role==='user'||hasTrailingUnresolved){
  try{
   const live=await piFetch('/api/sessions')
   if(Array.isArray(live.runningSessionIds))busy=live.runningSessionIds.includes(row.key)
   if(Array.isArray(live.awaitingInputSessionIds))awaitingInput=live.awaitingInputSessionIds.includes(row.key)
  }catch{}
 }
 const messages=parsePiContextMessages(data,{busy,entryIds})
 const last=data.findLast(m=>m.role==='assistant'&&!m.errorMessage)
 const sessionInfo={model:last?.model,contextTokens:last?.usage?.totalTokens,contextWindow:last?.contextWindow||x.context?.contextWindow||piContextLimit(last?.provider,last?.model)}
 return {messages,partial,busy,awaitingInput,sessionInfo}
}

async function piModels(){
 const x=await piFetch('/api/models')
 const list=Array.isArray(x.modelList)?x.modelList:[]
 const tMap=x.thinkingLevels||{}
 const def=x.defaultModel||{}
 const defLevel=x.defaultThinkingLevel||''
 const models=list.map(m=>{
  const mapKey=`${m.provider}:${m.id}`
  const levels=Array.isArray(tMap[mapKey])?tMap[mapKey]:[]
  const isDefault=m.provider===def.provider&&m.id===def.modelId
  return {
   id:`${m.provider}::${m.id}`,
   name:m.name||m.id,
   subtitle:m.providerName||m.provider,
   levels,
   defaultLevel:isDefault&&levels.includes(defLevel)?defLevel:'',
   default:isDefault
  }
 })
 check(models.length,'model')
 return models
}

// === OPENCODE / CLAUDE / DSH / CUSTOM READERS (v0.5.0) ===
function opencodeList(kind='OpenCode'){
 if(!fs.existsSync(opencodeDb))return []
 // OpenCode keeps the last busy timestamp even after a terminal reply.
 // Without an idle column the last start alone cannot establish activity.
 const cols=new Set(sq(opencodeDb,'pragma table_info(session_v2)').map(c=>c.name))
 const activity=cols.has('time_idle')&&cols.has('time_busy')?'time_busy,time_idle':'null as time_busy,null as time_idle'
 const suspended=cols.has('time_suspended')?'time_suspended':'null as time_suspended'
 const rows=sq(opencodeDb,`select id,directory,title,time_updated,${activity},${suspended} from session_v2 where parent_id is null and time_archived is null order by time_updated desc limit 200`)
 return rows.map(r=>entry(kind,r.id,r.title||'OpenCode 会话',Number(r.time_updated)||0,{
  busy:Number(r.time_busy)>Math.max(0,Number(r.time_idle),Number(r.time_suspended)),
  cwd:r.directory||'',
  direct:true
 }))
}

export function readOpenCodeDb(dbFile,key,{busy=false}={}){
 if(!fs.existsSync(dbFile))return {messages:[],partial:false,busy:false}
 const raw=sq(dbFile,"select type,seq,data from session_message where session_id=? and type in ('user','assistant') order by seq asc",key)
 const seqCounts=new Map()
 for(const item of raw){if(Number.isInteger(item.seq))seqCounts.set(item.seq,(seqCounts.get(item.seq)||0)+1)}
 const messages=[]
 for(const item of raw){
  let d
  try{d=JSON.parse(item.data)}catch{continue}
  if(item.type==='user'){
   const rawText=d.text||textOf(d.content)
   const m=safeMessage('user',rawText)
   if(m){
    const fth=fullProseHash('user',rawText)
    if(fth&&Number.isInteger(item.seq)&&seqCounts.get(item.seq)===1){
     markReadingMeta(m,{mode:'stable',locator:`oc:${item.seq}:user`,role:'user',fullTextHash:fth})
    }else if(fth){
     markReadingMeta(m,{mode:'window',locator:'',role:'user',fullTextHash:fth})
    }
    messages.push(m)
   }
  }else if(item.type==='assistant'){
   const parts=Array.isArray(d.content)?d.content:[]
   const texts=[],thinks=[],tools=[]
   for(const p of parts){
    if(!p||typeof p!=='object')continue
    if(p.type==='text'&&typeof p.text==='string')texts.push(p.text)
    else if((p.type==='reasoning'||p.type==='thinking')&&typeof (p.text||p.thinking)==='string')thinks.push(p.text||p.thinking)
    else if(p.type==='tool'||p.type==='tool-call'||p.type==='tool_use'){
     const st=String(p.state?.status||'').toLowerCase()
     const isRun=st==='running'||st==='pending'||(!!busy&&!p.state?.time?.end&&st!=='completed'&&st!=='error')
     const startedAt=Number(p.state?.time?.start)||0
     tools.push({
      name:String(p.toolName||p.name||p.tool||'tool').slice(0,40),
      detail:summarizeToolArg(p.args||p.input||p.state?.input),
      ok:isRun?true:(st!=='error'&&!p.isError),
      ...(isRun?{running:true,...(startedAt>0?{startedAt}:{})}:{}),
      durationMs:Number(p.state?.time?.end&&p.state?.time?.start?p.state.time.end-p.state.time.start:0)||0
     })
    }
   }
   const rawText=texts.join('\n')||d.text||''
   const msg=safeMessage('assistant',rawText,thinks.join('\n\n'))
   if(msg){
    const fth=fullProseHash('assistant',rawText)
    if(fth&&Number.isInteger(item.seq)&&seqCounts.get(item.seq)===1){
     markReadingMeta(msg,{mode:'stable',locator:`oc:${item.seq}:assistant`,role:'assistant',fullTextHash:fth})
    }else if(fth){
     markReadingMeta(msg,{mode:'window',locator:'',role:'assistant',fullTextHash:fth})
    }
    if(tools.length)msg.tools=tools
    messages.push(msg)
   }else if(tools.length){
    messages.push({role:'assistant',text:'',tools})
   }
  }
 }
 return {messages,partial:false,busy:!!busy}
}

function opencodeRead(row){
 return readOpenCodeDb(opencodeDb,row.key,{busy:!!row.busy})
}

function claudeList(kind='ClaudeCode'){
 const byKey=new Map()
 if(fs.existsSync(claudeProjects)){
  for(const slug of fs.readdirSync(claudeProjects)){
   const pdir=path.join(claudeProjects,slug)
   try{if(!fs.statSync(pdir).isDirectory())continue}catch{continue}
   for(const fn of fs.readdirSync(pdir)){
    if(!fn.endsWith('.jsonl'))continue
    const full=path.join(pdir,fn)
    try{
     const st=fs.statSync(full)
     if(st.size<10)continue
     const fd=fs.openSync(full,'r')
     let head=''
     try{
      const buf=Buffer.alloc(Math.min(16384,st.size))
      fs.readSync(fd,buf,0,buf.length,0)
      head=buf.toString('utf8')
     }finally{fs.closeSync(fd)}
     let sid=fn.replace(/\.jsonl$/,''),cwd='',title=''
     for(const ln of head.split('\n')){
      if(!ln.trim())continue
      let o;try{o=JSON.parse(ln)}catch{continue}
      if(o.sessionId&&typeof o.sessionId==='string')sid=o.sessionId
      if(o.cwd&&typeof o.cwd==='string'&&!cwd)cwd=o.cwd
      if(o.type==='user'&&!title){
       const tx=textOf(o.message?.content||o.content)
       if(tx&&!/^\s*<(?:command|local-command|system-reminder)/i.test(tx))title=tx
      }
      if(cwd&&title)break
     }
     byKey.set(sid,entry(kind,sid,title||'Claude Code 会话',st.mtimeMs,{file:full,cwd,direct:true}))
    }catch{}
   }
  }
 }
 for(const loc of listLocalSessions(kind)){
  if(!byKey.has(loc.key)){
   byKey.set(loc.key,entry(kind,loc.key,loc.title,loc.updatedAt,{cwd:loc.cwd,direct:true,localMirror:true}))
  }
 }
 return [...byKey.values()].sort((a,b)=>b.time-a.time).slice(0,200)
}

function claudeRead(row){
 if(row.file&&fs.existsSync(row.file)){
  const fd=fs.openSync(row.file,'r')
  const messages=[]
  let partial=false
  try{
   const size=fs.fstatSync(fd).size,n=Math.min(10*1024*1024,size)
   const buf=Buffer.alloc(n);fs.readSync(fd,buf,0,n,size-n)
   let lines=buf.toString('utf8').split('\n')
   if(n<size){partial=true;lines.shift()}
   const toolById=new Map()
   for(const ln of lines){
    if(!ln.trim())continue
    let o;try{o=JSON.parse(ln)}catch{continue}
    if(o.type==='user'&&o.message){
     const c=o.message.content
     if(Array.isArray(c)){
      for(const b of c){
       if(b.type==='tool_result'&&b.tool_use_id){
        const hit=toolById.get(b.tool_use_id)
        if(hit){hit.resolved=true;hit.ok=!b.is_error;if(o.timestamp&&hit._ts)hit.durationMs=Math.max(0,Date.parse(o.timestamp)-hit._ts)}
       }
      }
     }
     const tx=textOf(c)
     if(tx){
      const m=safeMessage('user',tx)
      if(m){
       const fth=fullProseHash('user',tx)
       if(fth)markReadingMeta(m,{mode:'window',locator:'',role:'user',fullTextHash:fth})
       messages.push(m)
      }
     }
    }else if(o.type==='assistant'&&o.message){
     const c=o.message.content
     const tools=[]
     const ts=o.timestamp?Date.parse(o.timestamp):0
     if(Array.isArray(c)){
      for(const b of c){
       if(b.type==='tool_use'){
        const t={name:String(b.name||'tool').slice(0,40),detail:summarizeToolArg(b.input),ok:true,durationMs:0,resolved:false,_ts:ts}
        if(b.id)toolById.set(b.id,t)
        tools.push(t)
       }
      }
     }
     const rawText=textOf(c)
     const msg=safeMessage('assistant',rawText,thinkingOf(c))
     if(msg){
      const fth=fullProseHash('assistant',rawText)
      if(fth)markReadingMeta(msg,{mode:'window',locator:'',role:'assistant',fullTextHash:fth})
      if(tools.length)msg.tools=tools
      messages.push(msg)
     }else if(tools.length){
      messages.push({role:'assistant',text:'',tools})
     }
    }
   }
   for(const m of messages)if(m.tools)for(const t of m.tools){
    if(!t.resolved){t.ok=false;t.incomplete=true}
    delete t._ts;delete t.resolved
   }
  }finally{fs.closeSync(fd)}
  if(messages.length)return {messages,partial,busy:false}
 }
 const loc=readLocalSession(row.kind,row.key)
 return {messages:loc?.messages||[],partial:false,busy:false}
}

function dshList(kind='DeepSeek'){
 const byKey=new Map()
 for(const loc of listLocalSessions(kind)){
  byKey.set(loc.key,entry(kind,loc.key,loc.title,loc.updatedAt,{cwd:loc.cwd,direct:true,localMirror:true}))
 }
 if(fs.existsSync(dshSessions)){
  for(const ws of fs.readdirSync(dshSessions)){
   const wsDir=path.join(dshSessions,ws)
   try{if(!fs.statSync(wsDir).isDirectory())continue}catch{continue}
   for(const sid of fs.readdirSync(wsDir)){
    if(byKey.has(sid))continue
    const sdir=path.join(wsDir,sid)
    try{
     const st=fs.statSync(sdir)
     byKey.set(sid,entry(kind,sid,`DSH 会话 ${sid.slice(-8)}`,st.mtimeMs,{cwd:'',direct:false}))
    }catch{}
   }
  }
 }
 return [...byKey.values()].sort((a,b)=>b.time-a.time).slice(0,200)
}

function localList(kind){
 const h=getHarness(kind)
 const resumable=loc=>h?.protocol!=='cli'||(!!h.resumeFlag&&loc.resumable===true)
 return listLocalSessions(kind).map(loc=>entry(kind,loc.key,loc.title,loc.updatedAt,{cwd:loc.cwd,direct:resumable(loc),localMirror:true}))
}

function localRead(row){
 const loc=readLocalSession(row.kind,row.key)
 if(loc)return {messages:loc.messages||[],partial:false,busy:false}
 return {messages:[],partial:row.kind==='DeepSeek',busy:false}
}

async function listWorkspaces(kind){
 const dirs=[]
 const h=getHarness(kind)
 const proto=h?.protocol||''
 if(proto==='codex'){
  try{
   const rows=codexList()
   for(const r of rows)if(r.cwd)dirs.push(r.cwd)
  }catch{}
  try{
   const gs=JSON.parse(fs.readFileSync(path.join(codex,'.codex-global-state.json'),'utf8'))
   for(const [k,v] of Object.entries(gs)){
    if((k.includes('active-workspace-roots')||k.includes('saved-workspace-roots'))&&Array.isArray(v))dirs.push(...v)
   }
  }catch{}
 }else if(proto==='antigravity'){
  try{
   const rows=agyList()
   for(const r of rows)if(r.cwd)dirs.push(r.cwd)
  }catch{}
 }else if(proto==='pi'){
  try{
   const x=await piFetch('/api/sessions')
   for(const r of (x.sessions||[]))if(r.cwd)dirs.push(r.cwd)
  }catch{}
 }else if(proto==='opencode'){
  try{
   for(const r of opencodeList(kind))if(r.cwd)dirs.push(r.cwd)
  }catch{}
 }else if(proto==='claude'){
  try{
   for(const r of claudeList(kind))if(r.cwd)dirs.push(r.cwd)
  }catch{}
 }else{
  try{
   for(const r of localList(kind))if(r.cwd)dirs.push(r.cwd)
  }catch{}
 }
 dirs.push(home)
 return packProjects(kind,dirs)
}

const modelCache=new Map()
export async function options(kind,part,force=false){
 const h=getHarness(kind)
 check(h,'invalid')
 if(part==='projects'){
  const projects=await listWorkspaces(kind)
  check(projects.length,'project')
  return {projects}
 }
 if(part==='models'){
  const cached=modelCache.get(kind)
  if(!force&&cached&&cached.until>Date.now())return {models:cached.models}
  let models
  if(h.protocol==='codex')models=await codexModels(h.command)
  else if(h.protocol==='antigravity')models=await agyModels(h.command)
  else if(h.protocol==='pi')models=await piModels()
  else models=await customModels(h)
  modelCache.set(kind,{models,until:Date.now()+45000})
  return {models}
 }
 throw Error('invalid')
}

export function capabilities(){
 return listHarnesses().map(h=>h.id)
}

export function harnesses(){
 return listHarnesses().map(publicHarnessMeta)
}

export function isKnownKind(kind){
 return !!getHarness(kind)
}

export function getHarnessFeatures(kind,opts={}){
 const h=getHarness(kind)
 return h?harnessFeatures(h,opts):null
}

let quotaCache={until:0,data:null}
export async function readQuota(){
 // A5: Read-only query against existing agentctl quota --cached (honest: source, time, pool, unknown stays unknown).
 if(quotaCache.data&&quotaCache.until>Date.now())return quotaCache.data
 const out={updatedAt:Date.now(),pools:[],source:'none',note:'仅展示电脑端已有缓存额度；未知项保持未知'}
 try{
  const script=path.join(home,'.agentctl','current','agentctl.mjs')
  if(fs.existsSync(script)){
   const {stdout}=await promisify(execFile)(process.execPath,[script,'quota','--cached'],{encoding:'utf8',windowsHide:true,timeout:4000,maxBuffer:2e6})
   const arr=JSON.parse(stdout)
   if(Array.isArray(arr)){
    out.source='agentctl quota --cached'
    for(const item of arr){
     if(!item||typeof item!=='object')continue
     const sample=item.sample&&typeof item.sample==='object'?item.sample:null
     const wins=Array.isArray(sample?.windows)?sample.windows:[]
     const firstWin=wins[0]||null
     const sampledAt=sample?.at?Date.parse(sample.at):0
     out.pools.push({
      provider:String(item.provider||'unknown').slice(0,40),
      status:String(item.state||'unknown').slice(0,32),
      sharedPool:String(item.pool||sample?.pool||'').slice(0,64),
      window:firstWin?String(firstWin.window||'').slice(0,40):'',
      remainingPct:typeof firstWin?.remainingPct==='number'?Math.round(firstWin.remainingPct*10)/10:null,
      windows:wins.slice(0,4).map(w=>({
       group:String(w.group||'').slice(0,48),
       window:String(w.window||'').slice(0,32),
       remainingPct:typeof w.remainingPct==='number'?Math.round(w.remainingPct*10)/10:null,
       reset:w.reset||null
      })),
      source:String(sample?.source||'agentctl-cached').slice(0,64),
      updatedAt:Number.isFinite(sampledAt)?sampledAt:0
     })
    }
   }
  }
 }catch{}
 quotaCache={until:Date.now()+30000,data:out}
 return out
}

export async function index(){
 const active=listHarnesses()
 const rows=[],fail=[]
 await Promise.all(active.map(async h=>{
  try{
   if(h.protocol==='codex')rows.push(...codexList())
   else if(h.protocol==='antigravity')rows.push(...agyList())
   else if(h.protocol==='pi')rows.push(...await piList())
   else if(h.protocol==='opencode')rows.push(...opencodeList(h.id))
   else if(h.protocol==='claude')rows.push(...claudeList(h.id))
   else if(h.protocol==='dsh')rows.push(...dshList(h.id))
   else rows.push(...localList(h.id))
  }catch{fail.push(h.id)}
 }))
 rows.sort((a,b)=>b.time-a.time)
 return {rows,fail,capabilities:active.map(h=>h.id),harnesses:active.map(publicHarnessMeta)}
}

let allWsCache={until:0,items:null}
export async function listAllWorkspaceDirs(force=false){
 if(!force&&allWsCache.items&&allWsCache.until>Date.now())return allWsCache.items
 const byDir=new Map()
 const add=(raw,pid='')=>{
  const d=normDir(raw)
  if(!d||!dirExists(d)||isNoiseDir(d))return
  const k=d.toLowerCase()
  let cur=byDir.get(k)
  if(!cur){cur={dir:d,projectIds:[]};byDir.set(k,cur)}
  if(pid&&!cur.projectIds.includes(pid))cur.projectIds.push(pid)
 }
 for(const [pid,val] of workspaceRegistry.entries())add(val?.dir,pid)
 const active=listHarnesses()
 await Promise.all(active.map(async h=>{
  try{
   if(h.protocol==='codex'){
    for(const r of codexList())add(r.cwd,r.projectId)
    try{
     const gs=JSON.parse(fs.readFileSync(path.join(codex,'.codex-global-state.json'),'utf8'))
     for(const [k,v] of Object.entries(gs)){
      if((k.includes('active-workspace-roots')||k.includes('saved-workspace-roots'))&&Array.isArray(v)){
       for(const d of v)add(d,projectIdOf(h.id,normDir(d)))
      }
     }
    }catch{}
   }else if(h.protocol==='antigravity'){
    for(const r of agyList())add(r.cwd,r.projectId)
   }else if(h.protocol==='pi'){
    const x=await piFetch('/api/sessions')
    for(const r of (x.sessions||[]))if(r.cwd)add(r.cwd,projectIdOf(h.id,normDir(r.cwd)))
   }else if(h.protocol==='opencode'){
    for(const r of opencodeList(h.id))add(r.cwd,r.projectId)
   }else if(h.protocol==='claude'){
    for(const r of claudeList(h.id))add(r.cwd,r.projectId)
   }else{
    for(const r of localList(h.id))add(r.cwd,r.projectId)
   }
  }catch{}
 }))
 // B1: NEVER expose os.homedir() or user profile root as a browsable/writable file root!
 const result=[...byDir.values()]
 allWsCache={until:Date.now()+6000,items:result}
 return result
}

export function attachMessageAnchors(rowId,messages){
 const occ=new Map()
 return (messages||[]).map(m=>{
  if(!m||typeof m!=='object')return m
  if(m.id)return m
  const sig=`${m.role||''}|${String(m.text||'').slice(0,512)}`
  const n=occ.get(sig)||0
  occ.set(sig,n+1)
  return {...m,id:'msg_'+digest(`${rowId}|${n}|${sig}`).slice(0,16)}
 })
}

export function buildReadingV1(rowId,rawMessages,sliceOffset=0,sliceLength=null,isPartial=false){
 const list=Array.isArray(rawMessages)?rawMessages:[]
 const start=Math.max(0,Number.isInteger(sliceOffset)?sliceOffset:0)
 const len=Math.max(0,Number.isInteger(sliceLength)?sliceLength:(list.length-start))
 const end=Math.min(list.length,start+len)
 const canUseWindow=!isPartial&&start===0&&end===list.length
 let winDigest=''
 const getWinDigest=()=>{
  if(winDigest)return winDigest
  winDigest=digest(JSON.stringify(list.map((m,i)=>{
   const meta=m&&typeof m==='object'?rawReadingMeta.get(m):null
   const fth=meta?.fullTextHash||fullProseHash(m?.role||'',m?.text||'')
   return [i,m?.role||'',fth,Array.isArray(m?.tools)?m.tools.length:0]
  })))
  return winDigest
 }
 const rawAnchors=[]
 for(let i=start;i<end;i++){
  const orig=list[i]
  if(!orig||typeof orig!=='object')continue
  if(orig.role!=='user'&&orig.role!=='assistant')continue
  if(!String(orig.text||'').trim())continue
  const meta=rawReadingMeta.get(orig)
  const fth=meta?.fullTextHash||fullProseHash(orig.role,orig.text)
  if(!fth)continue
  const localIdx=i-start
  if(meta?.mode==='stable'&&meta.locator){
   rawAnchors.push({
    index:localIdx,
    mode:'stable',
    ref:'ra1_s_'+digest(JSON.stringify(['v1',rowId,meta.locator,orig.role,fth])).slice(0,36)
   })
  }else if(canUseWindow){
   rawAnchors.push({
    index:localIdx,
    mode:'window',
    ref:'ra1_w_'+digest(JSON.stringify(['v1w',rowId,getWinDigest(),localIdx,orig.role,fth])).slice(0,36)
   })
  }
 }
 const counts=new Map()
 for(const a of rawAnchors)counts.set(a.ref,(counts.get(a.ref)||0)+1)
 return {anchors:rawAnchors.filter(a=>counts.get(a.ref)===1)}
}

async function readRawHistory(row,{maxMessages=120}={}){
 const h=getHarness(row.kind)
 const proto=h?.protocol||row.kind.toLowerCase()
 if(proto==='pi')return await piRead(row,{maxMessages})
 if(proto==='codex')return codexRead(row)
 if(proto==='antigravity')return agyRead(row,{maxMessages})
 if(proto==='opencode')return opencodeRead(row)
 if(proto==='claude')return claudeRead(row)
 return localRead(row)
}

export async function historyFull(row,{maxMessages=1000}={}){
 const cap=Math.max(100,Math.min(2000,Number(maxMessages)||1000))
 const data=await readRawHistory(row,{maxMessages:cap})
 const rawMessages=Array.isArray(data.messages)?data.messages:[]
 const anchored=attachMessageAnchors(row.id,rawMessages)
 let partial=!!data.partial
 let slice=anchored
 let windowOffset=0
 if(anchored.length>cap){
  windowOffset=anchored.length-cap
  slice=anchored.slice(-cap)
  partial=true
 }
 const last100=anchored.slice(-100)
 const revision=digest(JSON.stringify([row.id,last100,!!data.busy,!!data.awaitingInput]))
 const readingV1=buildReadingV1(row.id,rawMessages,windowOffset,slice.length,partial)
 return {
  messages:slice,
  totalMessages:anchored.length,
  windowOffset,
  busy:!!data.busy,
  awaitingInput:!!data.awaitingInput,
  partial,
  direct:row.direct!==false,
  desktop:!!row.desktop,
  workspace:row.workspace||'',
  projectId:row.projectId||'',
  rootId:row.rootId||(row.cwd?canonicalRootId(row.cwd):''),
  revision,
  readingV1
 }
}

export async function history(row){
 const data=await readRawHistory(row,{maxMessages:120})
 const rawMessages=Array.isArray(data.messages)?data.messages:[]
 const anchored=attachMessageAnchors(row.id,rawMessages)
 const sliceOffset=Math.max(0,anchored.length-100)
 const last=anchored.slice(-100)
 const finalPartial=!!data.partial||(anchored.length>last.length)
 const rawInfo=(data.sessionInfo&&typeof data.sessionInfo==='object')?data.sessionInfo:null
 const sessionInfo={
  model:typeof rawInfo?.model==='string'&&rawInfo.model.trim()?rawInfo.model.trim():null,
  effort:typeof rawInfo?.effort==='string'&&rawInfo.effort.trim()?rawInfo.effort.trim():null,
  elapsedMs:typeof rawInfo?.elapsedMs==='number'&&Number.isFinite(rawInfo.elapsedMs)&&rawInfo.elapsedMs>=0?rawInfo.elapsedMs:null,
  contextTokens:typeof rawInfo?.contextTokens==='number'&&Number.isFinite(rawInfo.contextTokens)&&rawInfo.contextTokens>=0?rawInfo.contextTokens:null,
  contextWindow:typeof rawInfo?.contextWindow==='number'&&Number.isFinite(rawInfo.contextWindow)&&rawInfo.contextWindow>0?rawInfo.contextWindow:null,
  costUsd:typeof rawInfo?.costUsd==='number'&&Number.isFinite(rawInfo.costUsd)&&rawInfo.costUsd>=0?rawInfo.costUsd:null
 }
 const revision=digest(JSON.stringify([row.id,last,data.busy,!!data.awaitingInput]))
 const readingV1=buildReadingV1(row.id,rawMessages,sliceOffset,last.length,finalPartial)
 return {
  messages:last,
  busy:data.busy,
  awaitingInput:!!data.awaitingInput,
  partial:finalPartial,
  direct:row.direct!==false,
  desktop:!!row.desktop,
  workspace:row.workspace||'',
  projectId:row.projectId||'',
  rootId:row.rootId||(row.cwd?canonicalRootId(row.cwd):''),
  sessionInfo,
  revision,
  readingV1
 }
}

export function getPiConfig(){
 return piConfig()
}

export async function abortSession(row){
 if(row?.kind==='Pi'&&row.key){
  return piAbort({cfg:piConfig(),key:row.key})
 }
 return false
}

function wsManifestPath(dataDir){
 const base=dataDir||process.env.AGENTHUB_HOME
 return base?path.join(base,'workspace-attachments.json'):''
}
function isValidWsManifestEntry(item){
 if(!item||typeof item!=='object'||Array.isArray(item))return false
 if(typeof item.path!=='string'||!item.path.trim())return false
 if(typeof item.sha256!=='string'||!/^[a-f0-9]{64}$/i.test(item.sha256))return false
 if(item.createdAt!==undefined&&(typeof item.createdAt!=='number'||!Number.isFinite(item.createdAt)||item.createdAt<0))return false
 return true
}
function readWsManifestState(dataDir){
 const p=wsManifestPath(dataDir)
 if(!p||!fs.existsSync(p))return {list:[],corrupted:false}
 try{
  const parsed=JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''))
  if(!Array.isArray(parsed))return {list:[],corrupted:true,reason:'not_array'}
  // Issue E: Validate EVERY entry structure and required fields; reject [null], missing fields, or mixed corrupted entries!
  if(!parsed.every(isValidWsManifestEntry))return {list:[],corrupted:true,reason:'invalid_entry'}
  return {list:parsed,corrupted:false}
 }catch{
  return {list:[],corrupted:true,reason:'invalid_json'}
 }
}
function readWsManifest(dataDir,{strict=false}={}){
 const st=readWsManifestState(dataDir)
 if(st.corrupted&&strict){
  throw Object.assign(Error('manifestCorrupted'),{code:'MANIFEST_CORRUPTED',status:500})
 }
 return st.list
}
function writeWsManifest(dataDir,list,{strict=false}={}){
 const p=wsManifestPath(dataDir)
 if(!p)return
 try{
  const tmp=p+'.tmp'
  fs.writeFileSync(tmp,JSON.stringify(list),'utf8')
  fs.renameSync(tmp,p)
 }catch(e){
  if(strict)throw e
 }
}
function sha256OfFile(filePath){
 const h=createHash('sha256')
 h.update(fs.readFileSync(filePath))
 return h.digest('hex')
}

export function cleanupWorkspaceCopies(entries,dataDir=''){
 // A3: Remove only AgentHub-created workspace copies whose SHA-256 is unchanged (never delete user-modified files!).
 // Only drop a manifest entry if the file is gone, was confirmed deleted, or was modified by the user (keep failed deletes for retry!).
 const removePaths=new Set()
 const retryEntries=[]
 for(const item of entries||[]){
  if(!item?.path)continue
  try{
   if(!fs.existsSync(item.path)){
    removePaths.add(item.path)
    continue
   }
   const curSha=sha256OfFile(item.path)
   if(item.sha256&&curSha===item.sha256){
    fs.unlinkSync(item.path)
    removePaths.add(item.path)
    const parent=path.dirname(item.path)
    if(path.basename(parent)==='.agenthub-attachments'){
     try{if(fs.readdirSync(parent).length===0)fs.rmdirSync(parent)}catch{}
    }
   }else{
    // User modified the copy (or hash mismatch) — never delete, stop tracking it.
    removePaths.add(item.path)
   }
  }catch{
   // Deletion or read failed (e.g., EBUSY/EPERM) — keep in manifest for later retry!
   retryEntries.push(item)
  }
 }
 if(removePaths.size||retryEntries.length){
  // Item 5: NEVER overwrite a corrupted manifest file — preserve the original file intact for manual/recovery inspection!
  const st=readWsManifestState(dataDir)
  if(st.corrupted)return {removed:removePaths.size,retained:retryEntries.length,corrupted:true}
  const kept=st.list.filter(x=>!removePaths.has(x.path))
  const keptSet=new Set(kept.map(x=>x.path))
  for(const r of retryEntries){
   if(!keptSet.has(r.path)){kept.push(r);keptSet.add(r.path)}
  }
  // F5: Never silently drop unresolved cleanup entries via fixed cap!
  writeWsManifest(dataDir,kept)
 }
 return {removed:removePaths.size,retained:retryEntries.length,corrupted:false}
}

export function cleanupOrphanedWorkspaceCopies(dataDir=''){
 const st=readWsManifestState(dataDir)
 if(st.corrupted)return {removed:0,retained:0,corrupted:true}
 if(st.list.length)return cleanupWorkspaceCopies(st.list,dataDir)
 return {removed:0,retained:0,corrupted:false}
}

export function stageWorkspaceFiles(cwd,attachments,dataDir=''){
 const staged=[]
 const created=[]
 // Item 5: Validate manifest BEFORE copying any file — if existing manifest is corrupted, preserve it and abort!
 const hasDocs=(attachments||[]).some(att=>!att.isImage)
 if(hasDocs)readWsManifest(dataDir,{strict:true})
 try{
  for(const att of attachments||[]){
   if(att.isImage){staged.push(att);continue}
   const destDir=path.join(cwd,'.agenthub-attachments')
   fs.mkdirSync(destDir,{recursive:true})
   const safeBase=path.basename(att.filename||'file.txt').replace(/[\\/\x00-\x1f\x7f:*?"<>|]/g,'_')
   const prefix=String(att.uploadId||randomBytes(4).toString('hex')).slice(0,8)
   let relName=`.agenthub-attachments/${prefix}-${safeBase}`
   let dest=path.join(cwd,relName)
   // Never overwrite an existing file in the workspace
   if(fs.existsSync(dest)){
    relName=`.agenthub-attachments/${prefix}-${randomBytes(3).toString('hex')}-${safeBase}`
    dest=path.join(cwd,relName)
   }
   fs.copyFileSync(att.filePath,dest)
   const sha=att.sha256||sha256OfFile(dest)
   const entry={path:dest,sha256:sha,createdAt:Date.now()}
   created.push(entry)
   // A3 + F5 + Item 5: Read & persist manifest strictly after EACH copy; any corruption or write error rolls back ALL copies!
   const cur=readWsManifest(dataDir,{strict:true})
   writeWsManifest(dataDir,[...cur,entry],{strict:true})
   staged.push({...att,workspacePath:dest,workspaceRelPath:relName})
  }
 }catch(err){
  // A3 + F5: Roll back any copies already created in this batch before rethrowing
  if(created.length)cleanupWorkspaceCopies(created,dataDir)
  throw err
 }
 return {staged,created}
}

export async function runTurn({kind,row,project,revision,model,effort,text,attachments=[],allowApprove=false,onInteraction=null,signal},emit,onBound){
 const h=getHarness(kind)
 check(h,'invalid')
 let cwd=''
 let key=''
 if(row){
  key=row.key
  check(row.direct!==false,'unsupported')
  check(row.cwd&&dirExists(row.cwd),'project')
  cwd=row.cwd
 }else{
  cwd=resolveProjectDir(kind,project)
  if(!cwd){
   await listWorkspaces(kind)
   cwd=resolveProjectDir(kind,project)
  }
  check(cwd,'project')
 }
 const isDesktop=h.protocol==='antigravity'?(row?!!row.desktop:true):false
 let boundKey=key
 let resumable=true
 const bind=(realKey,native=true)=>{
  resumable=h.protocol!=='cli'||(native&&!!h.resumeFlag)
  boundKey=realKey
  const boundRow=entry(kind,realKey,row?.title||clean(text),Date.now(),{cwd,desktop:isDesktop,direct:resumable})
  onBound(boundRow)
 }

 // Capture turn transcript for harnesses that use AgentHub's local session mirror
 const mirrorNeeded=['dsh','dsh-json','cli','acp','claude','claude-stream'].includes(h.protocol)
 let accText='',accThink=''
 const accTools=[]
 const wrappedEmit=(type,value)=>{
  if(mirrorNeeded){
   if(type==='delta')accText+=String(value||'')
   else if(type==='thinking')accThink+=String(value||'')
   else if(type==='tool_start'&&value)accTools.push({toolId:value.toolId,name:value.name,detail:value.detail,ok:true,durationMs:0})
   else if(type==='tool_end'&&value){
    const hit=accTools.find(t=>t.toolId&&t.toolId===value.toolId)
    if(hit){hit.ok=value.ok!==false;hit.durationMs=Number(value.durationMs)||0}
   }
  }
  emit(type,value)
 }

 const dataDir=process.env.AGENTHUB_HOME||''
 const supportsStagedDocs=['codex','pi','antigravity','opencode','acp','claude','claude-stream'].includes(h.protocol)
 const {staged:preparedAttachments,created:stagedWorkspaceCopies}=supportsStagedDocs&&attachments.length
  ?stageWorkspaceFiles(cwd,attachments,dataDir)
  :{staged:attachments,created:[]}

 try{
  if(h.protocol==='codex'){
   await codexTurn({cwd,key,model,effort,text,attachments:preparedAttachments,allowApprove,onInteraction,signal,command:h.command},wrappedEmit,bind)
  }else if(h.protocol==='antigravity'){
   const checkSession=async()=>{
    if(!row)return
    const fresh=agyList().find(r=>r.id===row.id&&r.desktop===row.desktop)
    check(fresh&&fresh.cwd===cwd,'changed')
    check(!fresh.busy,'busy')
    check(revision&&revision===(await history(fresh)).revision,'changed')
   }
   await agyTurn({checkSession,cwd,key,model,effort,text,attachments:preparedAttachments,allowApprove,onInteraction,desktop:isDesktop,signal,command:h.command},wrappedEmit,bind)
  }else if(h.protocol==='pi'){
   await piTurn({cfg:piConfig(),cwd,key,model,effort,text,attachments:preparedAttachments,allowApprove,onInteraction,signal},wrappedEmit,bind)
  }else if(h.protocol==='opencode'||h.protocol==='acp'){
   await genericAcpTurn({command:h.command,args:h.args?.length?h.args:['acp'],useProxy:!!h.useProxy,label:h.name,cwd,key,model,effort,text,attachments:preparedAttachments,allowApprove,onInteraction,signal},wrappedEmit,bind)
  }else if(h.protocol==='claude'||h.protocol==='claude-stream'){
   await claudeTurn({command:h.command,args:h.args||[],useProxy:!!h.useProxy,cwd,key,model,effort,text,attachments:preparedAttachments,signal},wrappedEmit,bind)
  }else if(h.protocol==='dsh'||h.protocol==='dsh-json'){
   check(!model&&!effort,'model')
   await dshTurn({command:h.command,args:h.args?.length?h.args:['--profile','headless'],useProxy:!!h.useProxy,cwd,key,text,signal},wrappedEmit,bind)
  }else if(h.protocol==='cli'){
   await genericCliTurn({harness:h,cwd,key,model,effort,text,signal},wrappedEmit,bind)
  }else{
   throw Error('invalid')
  }
 }finally{
  if(stagedWorkspaceCopies.length)cleanupWorkspaceCopies(stagedWorkspaceCopies,dataDir)
  if(mirrorNeeded&&boundKey&&(accText||accThink||accTools.length)){
   try{
    appendLocalTurn(kind,{
     key:boundKey,resumable,
     title:row?.title||clean(text),
     cwd,
     userText:text,
     assistantText:accText,
     thinking:accThink,
     tools:accTools
    })
   }catch{}
  }
 }
}
