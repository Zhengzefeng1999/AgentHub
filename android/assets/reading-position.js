// In-process reading-position store & async locate guard (v0.20.0).
// Pure metadata only: NEVER stores message text, previews, paths, credentials, DOM refs, or callbacks.
;(function(root){
 'use strict'
 const RENDERER_VERSION=1
 const THRESHOLDS=Object.freeze({
  establishDistPx:180,
  clearDistPx:40,
  settleMs:250,
  refLineRatio:0.25
 })
 const SCOPE_FIELDS=['host','pairId','kind','threadId']
 const VALID_BLOCK_KINDS=new Set(['','p','h','li','quote','code','table'])
 const FORBIDDEN_KEYS=new Set(['text','snippet','content','body','cwd','file','path','access','token','dom','el','node','callback'])

 const validStr=x=>typeof x==='string'&&x.trim().length>0&&x.length<=1024
 const optStr=x=>typeof x==='string'&&x.trim().length>0&&x.length<=1024?x.trim():''

 function scopeKey(s){
  if(!s||typeof s!=='object')return ''
  const vals=[]
  for(const k of SCOPE_FIELDS){
   if(!validStr(s[k]))return ''
   vals.push(s[k].trim())
  }
  return JSON.stringify(vals)
 }

 function isValidRef(mode,ref){
  if(typeof ref!=='string')return false
  if(mode==='stable')return /^ra1_s_[a-f0-9]{36}$/.test(ref)
  if(mode==='window')return /^ra1_w_[a-f0-9]{36}$/.test(ref)
  return false
 }

 function scopeMatchesProjectRoot(stored,probe){
  if(!stored||!probe)return true
  const sp=optStr(stored.projectId),pp=optStr(probe.projectId)
  if(sp&&pp&&sp!==pp)return false
  const sr=optStr(stored.rootId),pr=optStr(probe.rootId)
  if(sr&&pr&&sr!==pr)return false
  return true
 }

 function createReadingPositionStore({maxEntries=20,now=()=>Date.now(),debugInvariants=false}={}){
  const cap=Math.max(1,Math.min(100,Number(maxEntries)||20))
  const entries=new Map() // scopeKey -> entry (Map insertion order = LRU: oldest first, newest last)
  const clearedGenByScope=new Map()
  let disabled=false
  let globalClearGen=0
  let writeSeq=0
  let locateSeq=0
  let activeLocate=null

  function checkInv(label){
   if(debugInvariants)assertInvariants(label)
  }

  function bumpScopeClear(sk){
   if(!sk)return
   const next=(clearedGenByScope.get(sk)||0)+1
   clearedGenByScope.delete(sk)
   clearedGenByScope.set(sk,next)
   while(clearedGenByScope.size>200){
    const first=clearedGenByScope.keys().next().value
    if(first)clearedGenByScope.delete(first)
    else break
   }
  }

  function beginSample(scope){
   const sk=scopeKey(scope)
   if(!sk||disabled)return {ok:false,scopeKey:'',scopeGen:0,globalClearGen}
   return {ok:true,scopeKey:sk,scopeGen:clearedGenByScope.get(sk)||0,globalClearGen}
  }

  function save(input,token=null){
   if(disabled)return {saved:false,reason:'disabled'}
   const sk=scopeKey(input)
   if(!sk)return {saved:false,reason:'invalid_scope'}
   const mode=input?.mode==='stable'?'stable':(input?.mode==='window'?'window':'')
   const ref=typeof input?.ref==='string'?input.ref.trim():''
   if(!isValidRef(mode,ref))return {saved:false,reason:'invalid_ref'}
   if(token){
    if(!token.ok||token.scopeKey!==sk)return {saved:false,reason:'stale_token'}
    if(token.globalClearGen!==globalClearGen)return {saved:false,reason:'cleared'}
    if((clearedGenByScope.get(sk)||0)>token.scopeGen)return {saved:false,reason:'cleared'}
   }
   const rawBlk=Number(input.blockIndex)
   const blockIndex=Number.isInteger(rawBlk)&&rawBlk>=0?rawBlk:-1
   const rawChar=Number(input.charOffset)
   const charOffset=Number.isInteger(rawChar)&&rawChar>=0?rawChar:0
   const rawLine=Number(input.lineIndex)
   const lineIndex=Number.isInteger(rawLine)&&rawLine>=0?rawLine:-1
   const blockKind=VALID_BLOCK_KINDS.has(input.blockKind)?input.blockKind:''
   const rendererVersion=Number.isInteger(input.rendererVersion)&&input.rendererVersion>0?input.rendererVersion:RENDERER_VERSION
   const rec={
    host:input.host.trim(),
    pairId:input.pairId.trim(),
    kind:input.kind.trim(),
    threadId:input.threadId.trim(),
    projectId:optStr(input.projectId),
    rootId:optStr(input.rootId),
    mode,
    ref,
    blockIndex,
    charOffset,
    lineIndex,
    blockKind,
    rendererVersion,
    savedAt:Number(now())||0,
    generation:++writeSeq
   }
   entries.delete(sk)
   entries.set(sk,rec)
   while(entries.size>cap){
    const oldest=entries.keys().next().value
    if(oldest)entries.delete(oldest)
    else break
   }
   checkInv('save')
   return {saved:true,entry:{...rec}}
  }

  function get(scope){
   if(disabled)return null
   const sk=scopeKey(scope)
   if(!sk)return null
   const rec=entries.get(sk)
   if(!rec)return null
   if(!scopeMatchesProjectRoot(rec,scope)){
    entries.delete(sk)
    bumpScopeClear(sk)
    checkInv('get:project_mismatch')
    return null
   }
   return {...rec}
  }

  function has(scope){
   return !!get(scope)
  }

  function list(){
   return [...entries.values()].reverse().map(x=>({...x}))
  }

  function clearScope(scope){
   const sk=scopeKey(scope)
   if(!sk)return false
   const had=entries.delete(sk)
   bumpScopeClear(sk)
   if(activeLocate&&activeLocate.scopeKey===sk)cancelLocate('cleared')
   checkInv('clearScope')
   return had
  }

  function clearThread(host,threadId){
   const h=optStr(host),tid=optStr(threadId)
   if(!h||!tid)return 0
   let removed=0
   for(const [sk,rec] of [...entries.entries()]){
    if(rec.host===h&&rec.threadId===tid){
     entries.delete(sk)
     bumpScopeClear(sk)
     removed++
     if(activeLocate&&activeLocate.scopeKey===sk)cancelLocate('cleared')
    }
   }
   checkInv('clearThread')
   return removed
  }

  function clearHost(host,keepPairId=''){
   const h=optStr(host),keep=optStr(keepPairId)
   if(!h)return 0
   let removed=0
   for(const [sk,rec] of [...entries.entries()]){
    if(rec.host===h&&(!keep||rec.pairId!==keep)){
     entries.delete(sk)
     bumpScopeClear(sk)
     removed++
     if(activeLocate&&activeLocate.scopeKey===sk)cancelLocate('host_cleared')
    }
   }
   checkInv('clearHost')
   return removed
  }

  function clearAll(){
   const had=entries.size>0
   entries.clear()
   globalClearGen++
   cancelLocate('clear_all')
   checkInv('clearAll')
   return had
  }

  function setDisabled(flag){
   const next=!!flag
   if(next){
    disabled=true
    clearAll()
   }else{
    disabled=false
   }
   checkInv('setDisabled')
  }

  function isDisabled(){return disabled}

  function prune(devices,{visits=null,disabled:isOff=false,isArchived=null}={}){
   if(isOff||disabled){
    if(isOff)disabled=true
    const n=entries.size
    if(n>0)clearAll()
    else globalClearGen++
    return n
   }
   const devList=Array.isArray(devices)?devices:[]
   const visitKeys=Array.isArray(visits)?new Set(visits.map(scopeKey).filter(Boolean)):null
   let removed=0
   for(const [sk,rec] of [...entries.entries()]){
    const d=devList.find(x=>x&&x.host===rec.host)
    const pairBad=!d||(d.pairId&&d.pairId!==rec.pairId)
    const revoked=!!(d&&d.authError==='unauthorized')
    const archived=typeof isArchived==='function'?!!isArchived(rec):false
    const evictedFromVisits=!!(visitKeys&&!visitKeys.has(sk))
    if(pairBad||revoked||archived||evictedFromVisits){
     entries.delete(sk)
     bumpScopeClear(sk)
     removed++
     if(activeLocate&&activeLocate.scopeKey===sk)cancelLocate('pruned')
    }
   }
   checkInv('prune')
   return removed
  }

  function beginLocate({viewId=0,navTicketValid=null,scope,entry,netEpoch=0,interactSeq=0}={}){
   const sk=scopeKey(scope)
   if(!sk||!entry||!isValidRef(entry.mode,entry.ref)||disabled){
    return {ok:false,reason:'invalid'}
   }
   if(activeLocate)activeLocate.cancelled=true
   const ticket={
    ok:true,
    locateId:++locateSeq,
    viewId:Number(viewId)||0,
    navTicketValid:typeof navTicketValid==='function'?navTicketValid:null,
    scopeKey:sk,
    scope:{
     host:scope.host.trim(),
     pairId:scope.pairId.trim(),
     kind:scope.kind.trim(),
     threadId:scope.threadId.trim(),
     projectId:optStr(scope.projectId||entry.projectId),
     rootId:optStr(scope.rootId||entry.rootId)
    },
    entry:{...entry},
    netEpoch:Number(netEpoch)||0,
    interactSeq:Number(interactSeq)||0,
    cancelled:false,
    cancelReason:''
   }
   activeLocate=ticket
   return ticket
  }

  function cancelLocate(reason='cancelled'){
   if(activeLocate){
    activeLocate.cancelled=true
    activeLocate.cancelReason=String(reason||'cancelled')
    activeLocate=null
    return true
   }
   return false
  }

  function validateLocate(ticket,{currentViewId=0,selectedScope=null,device=null,netEpoch=0,interactSeq=0}={}){
   if(!ticket||!ticket.ok||ticket.cancelled)return {ok:false,reason:ticket?.cancelReason||'cancelled'}
   if(!activeLocate||activeLocate.locateId!==ticket.locateId)return {ok:false,reason:'superseded'}
   if(disabled)return {ok:false,reason:'disabled'}
   if(ticket.navTicketValid&&!ticket.navTicketValid())return {ok:false,reason:'nav_superseded'}
   if((Number(currentViewId)||0)!==ticket.viewId)return {ok:false,reason:'view_changed'}
   if(scopeKey(selectedScope)!==ticket.scopeKey)return {ok:false,reason:'scope_changed'}
   if(!scopeMatchesProjectRoot(ticket.scope,selectedScope))return {ok:false,reason:'project_changed'}
   if(!device||device.host!==ticket.scope.host||!device.pairId||device.pairId!==ticket.scope.pairId){
    return {ok:false,reason:'pair_changed'}
   }
   if(device.authError)return {ok:false,reason:device.authError}
   if((Number(netEpoch)||0)!==ticket.netEpoch)return {ok:false,reason:'network_changed'}
   if((Number(interactSeq)||0)!==ticket.interactSeq)return {ok:false,reason:'user_interacted'}
   return {ok:true,reason:'ok'}
  }

  function finishLocate(ticket){
   if(ticket&&activeLocate&&activeLocate.locateId===ticket.locateId){
    activeLocate=null
    return true
   }
   return false
  }

  function assertInvariants(label=''){
   const tag=label?`[${label}] `:''
   if(entries.size>cap)throw Error(`${tag}entries.size (${entries.size}) exceeds maxEntries (${cap})`)
   if(disabled&&entries.size>0)throw Error(`${tag}disabled store must remain empty, found ${entries.size}`)
   let prevGen=0
   for(const [sk,rec] of entries.entries()){
    if(scopeKey(rec)!==sk)throw Error(`${tag}map key mismatch for ${sk}`)
    if(!isValidRef(rec.mode,rec.ref))throw Error(`${tag}invalid ref/mode in ${sk}`)
    if(!Number.isInteger(rec.blockIndex)||rec.blockIndex<-1)throw Error(`${tag}invalid blockIndex in ${sk}`)
    if(!Number.isInteger(rec.charOffset)||rec.charOffset<0)throw Error(`${tag}invalid charOffset in ${sk}`)
    if(!Number.isInteger(rec.lineIndex)||rec.lineIndex<-1)throw Error(`${tag}invalid lineIndex in ${sk}`)
    if(!VALID_BLOCK_KINDS.has(rec.blockKind))throw Error(`${tag}invalid blockKind in ${sk}`)
    if(!Number.isInteger(rec.generation)||rec.generation<=prevGen)throw Error(`${tag}LRU generation order violated in ${sk}`)
    prevGen=rec.generation
    for(const k of Object.keys(rec)){
     if(FORBIDDEN_KEYS.has(k))throw Error(`${tag}forbidden field '${k}' stored in reading position`)
    }
   }
  }

  return {
   beginSample,save,get,has,list,
   clearScope,clearThread,clearHost,clearAll,
   setDisabled,isDisabled,prune,
   beginLocate,validateLocate,cancelLocate,finishLocate,
   size:()=>entries.size,
   activeLocateId:()=>activeLocate?activeLocate.locateId:0,
   assertInvariants
  }
 }

 const api={RENDERER_VERSION,THRESHOLDS,scopeKey,isValidRef,createReadingPositionStore}
 if(typeof module!=='undefined'&&module.exports)module.exports=api
 else root.AgentHubReading=api
})(globalThis)
