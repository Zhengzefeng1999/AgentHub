// AgentHub 0.7.7 PiRuntimeAdapter — Execution-side turn-scoped control adapter for Pi.
// Strictly requires the Pi execution endpoint to expose a stable, non-reused turnId, instanceId,
// and an atomic conditional abort operation (expectedTurnId + instanceId checked in the same
// execution-side critical section that holds the active turn).
// On upstream Pi builds (e.g. @agegr/pi-web 0.22.2 + pi-coding-agent 1.10.0) that only provide
// session-wide `{ type: 'abort' }` without turn scoping, this adapter REFUSES blind external
// session abort and reports `pi_turn_abort_unsupported` instead of risking cross-turn mis-aborts.
import fs from 'node:fs'
import path from 'node:path'

function loadSettingsFlag(dataDir){
 if(process.env.AGENTHUB_PI_EXTERNAL_ABORT==='0'||process.env.AGENTHUB_PI_EXTERNAL_ABORT==='false')return false
 if(!dataDir)return true
 try{
  const raw=JSON.parse(fs.readFileSync(path.join(dataDir,'settings.json'),'utf8').replace(/^\uFEFF/,''))
  if(raw&&raw.piExternalAbort===false)return false
 }catch{}
 return true
}

export function extractPiTurnState(reply){
 if(!reply||typeof reply!=='object')return {supportsTurnAbort:false,instanceId:'',turnId:'',active:false}
 const state=(reply.data&&typeof reply.data==='object'?reply.data:null)
  ||(reply.state&&typeof reply.state==='object'?reply.state:null)
  ||reply
 const supportsTurnAbort=!!(
  state.supportsTurnAbort===true
  ||state.turnScopedAbort===true
  ||state.capabilities?.turnScopedAbort===true
  ||reply.supportsTurnAbort===true
  ||reply.capabilities?.turnScopedAbort===true
 )
 const instanceId=String(state.instanceId||state.instanceGeneration||reply.instanceId||'').trim()
 const turnId=String(state.activeTurnId||state.turnId||state.runId||'').trim()
 const st=String(state.status||state.turnStatus||'').toLowerCase()
 const active=!!(
  state.isStreaming===true
  ||state.active===true
  ||st==='running'
  ||st==='inprogress'
  ||st==='in_progress'
  ||st==='active'
 )
 return {supportsTurnAbort,instanceId,turnId,active}
}

export function createPiRuntimeAdapter({
 dataDir='',
 piConfigProvider=null,
 transport=null,
 isEnabled=null,
 timeoutMs=4000
}={}){
 let capCache={at:0,summary:null}
 const checkEnabled=()=>typeof isEnabled==='function'?!!isEnabled():loadSettingsFlag(dataDir)

 async function postPi(sessionId,body,reqTimeout=timeoutMs){
  if(typeof piConfigProvider!=='function')throw Error('pi_config_unavailable')
  const cfg=piConfigProvider()
  if(!cfg||!cfg.url||!cfg.headers)throw Error('pi_config_unavailable')
  const r=await fetch(cfg.url+'/api/agent/'+encodeURIComponent(sessionId),{
   method:'POST',
   headers:cfg.headers,
   body:JSON.stringify(body),
   redirect:'error',
   signal:AbortSignal.timeout(reqTimeout)
  })
  const data=await r.json().catch(()=>({}))
  if(!r.ok)throw Object.assign(Error(data?.error||'http_'+r.status),{status:r.status,data})
  return data
 }

 async function getCapabilitySummary(){
  if(!checkEnabled()){
   return {enabled:false,available:false,reason:'pi_external_abort_disabled',instanceId:''}
  }
  if(transport&&typeof transport.getCapability==='function'){
   try{
    const c=await transport.getCapability()
    return {
     enabled:true,
     available:!!(c&&c.supportsTurnAbort&&c.instanceId),
     reason:(c&&c.supportsTurnAbort&&c.instanceId)?'':(c?.reason||'pi_turn_abort_unsupported'),
     instanceId:String(c?.instanceId||'')
    }
   }catch{
    return {enabled:true,available:false,reason:'pi_unavailable',instanceId:''}
   }
  }
  if(capCache.summary&&Date.now()-capCache.at<5000)return capCache.summary
  let summary={enabled:true,available:false,reason:'pi_turn_abort_unsupported',instanceId:''}
  if(typeof piConfigProvider==='function'){
   try{
    const cfg=piConfigProvider()
    if(cfg&&cfg.url&&cfg.headers){
     const r=await fetch(cfg.url+'/api/capabilities',{
      method:'GET',
      headers:cfg.headers,
      redirect:'error',
      signal:AbortSignal.timeout(800)
     })
     if(r.ok){
      const d=await r.json().catch(()=>({}))
      if((d?.supportsTurnAbort===true||d?.turnScopedAbort===true)&&d?.instanceId){
       summary={enabled:true,available:true,reason:'',instanceId:String(d.instanceId)}
      }
     }
    }
   }catch{}
  }
  capCache={at:Date.now(),summary}
  return summary
 }

 async function probeActiveTurn(sessionId){
  if(!checkEnabled()){
   return {controllable:false,reason:'pi_external_abort_disabled',instanceId:'',sessionId:String(sessionId||''),turnId:''}
  }
  const sid=String(sessionId||'').trim()
  if(!sid){
   return {controllable:false,reason:'invalid_session',instanceId:'',sessionId:'',turnId:''}
  }
  try{
   const reply=transport&&typeof transport.getState==='function'
    ?await transport.getState(sid)
    :await postPi(sid,{type:'get_state'},Math.min(timeoutMs,2500))
   const parsed=extractPiTurnState(reply)
   if(!parsed.supportsTurnAbort){
    return {controllable:false,reason:'pi_turn_abort_unsupported',instanceId:parsed.instanceId,sessionId:sid,turnId:''}
   }
   if(!parsed.active){
    return {controllable:false,reason:'no_active_turn',instanceId:parsed.instanceId,sessionId:sid,turnId:''}
   }
   if(!parsed.instanceId||!parsed.turnId){
    return {controllable:false,reason:'pi_turn_abort_unsupported',instanceId:parsed.instanceId,sessionId:sid,turnId:''}
   }
   return {
    controllable:true,
    reason:'',
    instanceId:parsed.instanceId,
    sessionId:sid,
    turnId:parsed.turnId
   }
  }catch{
   return {controllable:false,reason:'pi_unavailable',instanceId:'',sessionId:sid,turnId:''}
  }
 }

 // Atomic conditional execution-side abort: Pi compares (instanceId, expectedTurnId) in the same
 // critical section that holds the active turn object — NEVER falls back to blind session abort!
 async function interruptTurn({instanceId,sessionId,turnId}){
  if(!checkEnabled()){
   return {ok:false,outcome:'cannot_abort',reason:'pi_external_abort_disabled',confirmed:true}
  }
  const inst=String(instanceId||'').trim()
  const sid=String(sessionId||'').trim()
  const tid=String(turnId||'').trim()
  if(!inst||!sid||!tid){
   return {ok:false,outcome:'cannot_abort',reason:'invalid_ref',confirmed:true}
  }
  try{
   const res=transport&&typeof transport.abortTurn==='function'
    ?await transport.abortTurn({instanceId:inst,sessionId:sid,expectedTurnId:tid})
    :await postPi(sid,{type:'abort_turn',expectedTurnId:tid,instanceId:inst},timeoutMs)
   if(!res||typeof res!=='object'||res.turnScoped!==true){
    return {ok:false,outcome:'cannot_abort',reason:'pi_turn_abort_unsupported',confirmed:false}
   }
   const out=String(res.outcome||'').toLowerCase()
   if(out==='turn_changed'||res.reason==='instance_changed'||res.reason==='turn_replaced'){
    return {
     ok:false,
     outcome:'turn_changed',
     reason:String(res.reason||'turn_replaced'),
     confirmed:true,
     stale:true
    }
   }
   if(out==='already_completed'||out==='completed'){
    return {ok:true,outcome:'already_completed',confirmed:true,reason:''}
   }
   if(out==='aborted'||out==='interrupted'){
    return {ok:true,outcome:'aborted',confirmed:res.confirmed!==false,reason:''}
   }
   if(out==='requested'){
    return {ok:true,outcome:'requested',confirmed:false,reason:''}
   }
   return {ok:false,outcome:'unconfirmed',reason:String(res.reason||'pi_abort_unconfirmed'),confirmed:false}
  }catch(e){
   return {ok:false,outcome:'unconfirmed',reason:e?.status===404||e?.status===400?'pi_turn_abort_unsupported':'pi_unavailable',confirmed:false}
  }
 }

 async function queryTurnOutcome({instanceId,sessionId,turnId}){
  const inst=String(instanceId||'').trim()
  const sid=String(sessionId||'').trim()
  const tid=String(turnId||'').trim()
  if(!inst||!sid||!tid)return {outcome:'unconfirmed',confirmed:false}
  try{
   const res=transport&&typeof transport.getTurnStatus==='function'
    ?await transport.getTurnStatus({instanceId:inst,sessionId:sid,turnId:tid})
    :await postPi(sid,{type:'get_turn_status',turnId:tid,instanceId:inst},Math.min(timeoutMs,3000))
   if(!res||typeof res!=='object')return {outcome:'unconfirmed',confirmed:false}
   if(res.reason==='instance_changed')return {outcome:'unconfirmed',reason:'instance_changed',confirmed:false}
   const st=String(res.outcome||res.status||'').toLowerCase()
   if(st==='aborted'||st==='interrupted')return {outcome:'aborted',confirmed:true}
   if(st==='already_completed'||st==='completed'||st==='failed')return {outcome:'already_completed',confirmed:true}
   if(st==='running'||st==='inprogress'||st==='in_progress'||st==='requested')return {outcome:'requested',confirmed:false}
   return {outcome:'unconfirmed',confirmed:false}
  }catch{
   return {outcome:'unconfirmed',confirmed:false}
  }
 }

 function close(){
  capCache={at:0,summary:null}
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
