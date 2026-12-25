// AgentHub 0.7.6 CodexRuntimeAdapter — Turn-scoped control adapter for Codex App Server.
// Connects ONLY to an explicitly available/authorized Codex App Server control endpoint
// (verified live control socket via `codex app-server proxy --sock`, configured ws/stdio endpoint,
// or injected test transport). NEVER simulates UI clicks, NEVER steals focus, NEVER kills process
// trees, NEVER modifies rollout files, and NEVER guesses active turns by title or recency.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import {spawn} from 'node:child_process'
import {randomBytes} from 'node:crypto'

function loadSettingsFlag(dataDir){
 if(process.env.AGENTHUB_CODEX_EXTERNAL_ABORT==='0'||process.env.AGENTHUB_CODEX_EXTERNAL_ABORT==='false')return false
 if(!dataDir)return true
 try{
  const raw=JSON.parse(fs.readFileSync(path.join(dataDir,'settings.json'),'utf8').replace(/^\uFEFF/,''))
  if(raw&&raw.codexExternalAbort===false)return false
 }catch{}
 return true
}

function loadConfiguredSocket(dataDir){
 if(process.env.AGENTHUB_CODEX_CONTROL_SOCK)return process.env.AGENTHUB_CODEX_CONTROL_SOCK.trim()
 if(dataDir){
  try{
   const raw=JSON.parse(fs.readFileSync(path.join(dataDir,'settings.json'),'utf8').replace(/^\uFEFF/,''))
   if(typeof raw?.codexControlSock==='string'&&raw.codexControlSock.trim())return raw.codexControlSock.trim()
  }catch{}
 }
 return path.join(os.homedir(),'.codex','app-server-control','app-server-control.sock')
}

function probeUnixSocketReachable(sockPath,timeoutMs=800){
 return new Promise(resolve=>{
  if(!sockPath||!fs.existsSync(sockPath)){resolve(false);return}
  let done=false
  const finish=ok=>{if(done)return;done=true;try{s.destroy()}catch{};resolve(ok)}
  const s=net.createConnection({path:sockPath})
  const t=setTimeout(()=>finish(false),timeoutMs)
  s.once('connect',()=>{clearTimeout(t);finish(true)})
  s.once('error',()=>{clearTimeout(t);finish(false)})
 })
}

// Create a JSON-RPC 2.0 session over `codex app-server proxy --sock <sockPath>`
function createProxyTransport({sockPath,command='codex',clientInfo={name:'agenthub',title:'AgentHub',version:'0.7.7'}}){
 return new Promise((resolve,reject)=>{
  const child=spawn(command,['app-server','proxy','--sock',sockPath],{
   stdio:['pipe','pipe','pipe'],
   windowsHide:true
  })
  const instanceId='codex_proxy_'+randomBytes(6).toString('hex')
  let nextId=0,buf='',closed=false
  const pending=new Map()
  const listeners=new Set()

  const closeAll=(err)=>{
   if(closed)return
   closed=true
   for(const {rej,t} of pending.values()){clearTimeout(t);rej(err||Error('disconnected'))}
   pending.clear()
   for(const fn of listeners){try{fn({method:'__closed'})}catch{}}
   try{child.kill()}catch{}
  }

  child.on('error',e=>{closeAll(e);reject(e)})
  child.on('close',()=>closeAll(Error('closed')))
  child.stdout.on('data',chunk=>{
   buf+=chunk.toString('utf8')
   let nl
   while((nl=buf.indexOf('\n'))!==-1){
    const ln=buf.slice(0,nl).trim()
    buf=buf.slice(nl+1)
    if(!ln)continue
    let msg;try{msg=JSON.parse(ln)}catch{continue}
    if(msg.id!==undefined&&pending.has(msg.id)){
     const {res,rej,t}=pending.get(msg.id)
     pending.delete(msg.id);clearTimeout(t)
     if(msg.error)rej(Object.assign(Error(msg.error.message||'rpcError'),{rpcError:msg.error}))
     else res(msg.result)
    }else if(msg.method){
     for(const fn of listeners){try{fn(msg)}catch{}}
    }
   }
  })

  const call=(method,params={},timeoutMs=6000)=>new Promise((res,rej)=>{
   if(closed){rej(Error('closed'));return}
   const id=++nextId
   const t=setTimeout(()=>{pending.delete(id);rej(Error('timeout'))},timeoutMs)
   pending.set(id,{res,rej,t})
   try{child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')}
   catch(e){pending.delete(id);clearTimeout(t);rej(e)}
  })
  const notify=(method,params={})=>{
   if(closed)return
   try{child.stdin.write(JSON.stringify({jsonrpc:'2.0',method,params})+'\n')}catch{}
  }

  call('initialize',{clientInfo,capabilities:{experimentalApi:false}},5000).then(()=>{
   notify('initialized',{})
   resolve({
    instanceId,
    isOpen:()=>!closed,
    call,
    onNotification:fn=>{listeners.add(fn);return ()=>listeners.delete(fn)},
    close:()=>closeAll()
   })
  }).catch(e=>{closeAll(e);reject(e)})
 })
}

export function extractActiveTurnFromThread(threadObj){
 if(!threadObj||typeof threadObj!=='object')return null
 const turns=Array.isArray(threadObj.turns)?threadObj.turns:[]
 for(let i=turns.length-1;i>=0;i--){
  const t=turns[i]
  if(!t||typeof t!=='object')continue
  const st=String(t.status||'').toLowerCase()
  const tid=String(t.id||t.turnId||'').trim()
  if(tid&&(st==='inprogress'||st==='in_progress'||st==='running'||st==='active')){
   return {turnId:tid,status:t.status}
  }
 }
 if(threadObj.activeTurn&&typeof threadObj.activeTurn==='object'){
  const tid=String(threadObj.activeTurn.id||threadObj.activeTurn.turnId||'').trim()
  if(tid)return {turnId:tid,status:threadObj.activeTurn.status||'inProgress'}
 }
 return null
}

export function findTurnStatusInThread(threadObj,turnId){
 if(!threadObj||!turnId)return ''
 const turns=Array.isArray(threadObj.turns)?threadObj.turns:[]
 for(let i=turns.length-1;i>=0;i--){
  const t=turns[i]
  if(String(t?.id||t?.turnId||'').trim()===turnId)return String(t.status||'')
 }
 return ''
}

export function createCodexRuntimeAdapter({
 dataDir='',
 transportFactory=null,
 isEnabled=null,
 socketPath='',
 command='codex',
 confirmTimeoutMs=10000
}={}){
 let activeConn=null
 let lastProbe={at:0,available:false,reason:'unprobed',instanceId:''}
 const checkEnabled=()=>typeof isEnabled==='function'?!!isEnabled():loadSettingsFlag(dataDir)

 async function ensureConnection(){
  if(!checkEnabled()){
   lastProbe={at:Date.now(),available:false,reason:'external_abort_disabled',instanceId:''}
   return null
  }
  if(activeConn&&activeConn.isOpen()){
   return activeConn
  }
  activeConn=null
  if(typeof transportFactory==='function'){
   try{
    const conn=await transportFactory()
    if(conn&&conn.isOpen()){
     activeConn=conn
     lastProbe={at:Date.now(),available:true,reason:'',instanceId:conn.instanceId||''}
     return activeConn
    }
   }catch(e){
    lastProbe={at:Date.now(),available:false,reason:e?.message||'instance_unavailable',instanceId:''}
    return null
   }
  }
  const sock=socketPath||loadConfiguredSocket(dataDir)
  const reachable=await probeUnixSocketReachable(sock,600)
  if(!reachable){
   // Verified on Windows Codex Desktop: desktop spawns private stdio:// app-server and does NOT open app-server-control.sock!
   lastProbe={at:Date.now(),available:false,reason:'desktop_private_stdio',instanceId:''}
   return null
  }
  try{
   const conn=await createProxyTransport({sockPath:sock,command})
   activeConn=conn
   lastProbe={at:Date.now(),available:true,reason:'',instanceId:conn.instanceId}
   return activeConn
  }catch{
   lastProbe={at:Date.now(),available:false,reason:'desktop_private_stdio',instanceId:''}
   return null
  }
 }

 async function getCapabilitySummary(){
  if(!checkEnabled()){
   return {enabled:false,available:false,reason:'external_abort_disabled',instanceId:''}
  }
  const conn=await ensureConnection()
  return {
   enabled:true,
   available:!!conn,
   reason:conn?'':(lastProbe.reason||'desktop_private_stdio'),
   instanceId:conn?.instanceId||''
  }
 }

 // Read-only check: verify that `nativeThreadId` is actually loaded in THIS instance AND has a live active turnId.
 async function probeActiveTurn(nativeThreadId){
  if(!checkEnabled()){
   return {controllable:false,reason:'external_abort_disabled',instanceId:'',threadId:nativeThreadId,turnId:''}
  }
  const tid=String(nativeThreadId||'').trim()
  if(!tid){
   return {controllable:false,reason:'invalid_thread',instanceId:'',threadId:'',turnId:''}
  }
  const conn=await ensureConnection()
  if(!conn){
   return {controllable:false,reason:lastProbe.reason||'desktop_private_stdio',instanceId:'',threadId:tid,turnId:''}
  }
  try{
   const loadedRes=await conn.call('thread/loaded/list',{},4000)
   const loadedIds=Array.isArray(loadedRes?.data)
    ?loadedRes.data.map(x=>typeof x==='string'?x:String(x?.id||x?.threadId||'')).filter(Boolean)
    :Array.isArray(loadedRes?.threadIds)?loadedRes.threadIds.map(String):[]
   if(!loadedIds.includes(tid)){
    return {controllable:false,reason:'thread_not_loaded_in_instance',instanceId:conn.instanceId,threadId:tid,turnId:''}
   }
   const readRes=await conn.call('thread/read',{threadId:tid,includeTurns:true},4000)
   const threadObj=readRes?.thread||readRes
   const activeTurn=extractActiveTurnFromThread(threadObj)
   if(!activeTurn){
    return {controllable:false,reason:'no_active_turn',instanceId:conn.instanceId,threadId:tid,turnId:''}
   }
   return {
    controllable:true,
    reason:'',
    instanceId:conn.instanceId,
    threadId:tid,
    turnId:activeTurn.turnId
   }
  }catch{
   return {controllable:false,reason:'instance_unavailable',instanceId:'',threadId:tid,turnId:''}
  }
 }

 // Interrupt ONLY the exact verified (instanceId, threadId, turnId) and confirm terminal turn/completed status!
 async function interruptTurn({instanceId,threadId,turnId,timeoutMs=confirmTimeoutMs}){
  if(!checkEnabled()){
   return {ok:false,outcome:'cannot_abort',reason:'external_abort_disabled',confirmed:false}
  }
  if(!instanceId||!threadId||!turnId){
   return {ok:false,outcome:'cannot_abort',reason:'invalid_ref',confirmed:false}
  }
  const conn=activeConn&&activeConn.isOpen()?activeConn:null
  if(!conn||conn.instanceId!==instanceId){
   return {ok:false,outcome:'turn_changed',reason:'instance_changed',confirmed:false,stale:true}
  }
  // Pre-verify turn is still the active turn BEFORE sending turn/interrupt!
  try{
   const pre=await conn.call('thread/read',{threadId,includeTurns:true},4000)
   const threadObj=pre?.thread||pre
   const curActive=extractActiveTurnFromThread(threadObj)
   if(!curActive){
    const prevSt=findTurnStatusInThread(threadObj,turnId).toLowerCase()
    if(prevSt==='interrupted'||prevSt==='aborted')return {ok:true,outcome:'aborted',confirmed:true}
    return {ok:true,outcome:'already_completed',confirmed:true}
   }
   if(curActive.turnId!==turnId){
    // A newer turn is already running — NEVER interrupt the newer turn!
    const prevSt=findTurnStatusInThread(threadObj,turnId).toLowerCase()
    return {
     ok:false,
     outcome:'turn_changed',
     reason:'turn_replaced',
     previousTurnStatus:prevSt||'completed',
     confirmed:true,
     stale:true
    }
   }
  }catch{
   return {ok:false,outcome:'unconfirmed',reason:'instance_unavailable',confirmed:false}
  }

  // Subscribe to turn/completed BEFORE calling turn/interrupt so we never miss a fast terminal event!
  let settled=false
  let resolveWait=null
  const terminalPromise=new Promise(res=>{resolveWait=res})
  const off=conn.onNotification(msg=>{
   if(settled)return
   if(msg.method==='__closed'){
    settled=true;resolveWait({ok:false,outcome:'unconfirmed',reason:'disconnected',confirmed:false});return
   }
   if(msg.method==='turn/completed'){
    const p=msg.params||{}
    const evThread=String(p.threadId||p.thread?.id||'').trim()
    const evTurn=String(p.turn?.id||p.turnId||'').trim()
    if((!evThread||evThread===threadId)&&evTurn===turnId){
     const st=String(p.turn?.status||p.status||'').toLowerCase()
     settled=true
     if(st==='interrupted'||st==='aborted')resolveWait({ok:true,outcome:'aborted',confirmed:true})
     else resolveWait({ok:true,outcome:'already_completed',confirmed:true,turnStatus:st||'completed'})
    }
   }
  })

  try{
   await conn.call('turn/interrupt',{threadId,turnId},5000)
  }catch(e){
   off()
   // Re-read once to see if it finished naturally right as interrupt arrived
   try{
    const after=await conn.call('thread/read',{threadId,includeTurns:true},3000)
    const st=findTurnStatusInThread(after?.thread||after,turnId).toLowerCase()
    if(st==='interrupted'||st==='aborted')return {ok:true,outcome:'aborted',confirmed:true}
    if(st==='completed')return {ok:true,outcome:'already_completed',confirmed:true}
   }catch{}
   return {ok:false,outcome:'unconfirmed',reason:e?.message||'interrupt_failed',confirmed:false}
  }

  const timer=setTimeout(()=>{
   if(!settled){settled=true;resolveWait({ok:false,outcome:'unconfirmed',reason:'confirm_timeout',confirmed:false})}
  },Math.max(100,Number(timeoutMs)||10000))
  const res=await terminalPromise
  clearTimeout(timer)
  off()
  return res
 }

 async function queryTurnOutcome({instanceId,threadId,turnId}){
  const conn=activeConn&&activeConn.isOpen()?activeConn:null
  if(!conn||conn.instanceId!==instanceId){
   return {outcome:'unconfirmed',reason:'instance_changed',confirmed:false}
  }
  try{
   const rd=await conn.call('thread/read',{threadId,includeTurns:true},4000)
   const threadObj=rd?.thread||rd
   const st=findTurnStatusInThread(threadObj,turnId).toLowerCase()
   if(st==='interrupted'||st==='aborted')return {outcome:'aborted',confirmed:true}
   if(st==='completed'||st==='failed')return {outcome:'already_completed',confirmed:true,turnStatus:st}
   if(st==='inprogress'||st==='in_progress'||st==='running')return {outcome:'requested',confirmed:false}
   return {outcome:'unconfirmed',confirmed:false}
  }catch{
   return {outcome:'unconfirmed',confirmed:false}
  }
 }

 function close(){
  if(activeConn){try{activeConn.close()}catch{};activeConn=null}
 }

 return {
  isEnabled:checkEnabled,
  getCapabilitySummary,
  probeActiveTurn,
  interruptTurn,
  queryTurnOutcome,
  close
 }
}
