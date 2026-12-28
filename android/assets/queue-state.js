(function(root,factory){
 if(typeof module==='object'&&module.exports){module.exports=factory()}
 else{root.AgentHubNativeQueue=factory()}
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict'

 const TERMINAL=new Set(['executed','cancelled'])
 const VALID_STATUSES=new Set(['queued','executing','executed','cancelled','verify'])

 function createNativeQueueManager(opts={}){
  const nowFn=typeof opts.now==='function'?opts.now:()=>Date.now()
  const debugInvariants=!!opts.debugInvariants
  const items=new Map() // queueItemId -> item
  const byClientReq=new Map() // `${host}|${pairId}|${clientRequestId}` -> queueItemId

  function reqKey(host,pairId,cid){
   return `${String(host||'')}|${String(pairId||'')}|${String(cid||'')}`
  }

  function cloneItem(it){
   if(!it)return null
   return {...it}
  }

  function checkInvariants(){
   const violations=[]
   for(const [qid,it] of items){
    if(!it||it.queueItemId!==qid)violations.push(`key_mismatch:${qid}`)
    if(!VALID_STATUSES.has(it.status))violations.push(`invalid_status:${qid}:${it.status}`)
    if(!it.host||!it.threadId||!it.clientRequestId)violations.push(`missing_identity:${qid}`)
    if(it.clientRequestId){
     const k=reqKey(it.host,it.pairId,it.clientRequestId)
     if(byClientReq.get(k)!==qid)violations.push(`req_index_drift:${qid}`)
    }
    if(it.status==='verify'&&(it.canCancel||it.canDuplicate)){
     violations.push(`verify_allows_duplicate_action:${qid}`)
    }
    if(TERMINAL.has(it.status)&&it.canCancel){
     violations.push(`terminal_allows_cancel:${qid}`)
    }
   }
   for(const [rk,qid] of byClientReq){
    if(!items.has(qid))violations.push(`orphan_req_index:${rk}->${qid}`)
   }
   return {ok:violations.length===0,violations}
  }

  function assertInvariants(ctx=''){
   if(!debugInvariants)return
   const r=checkInvariants()
   if(!r.ok)throw Error(`NativeQueue invariant violation (${ctx}): ${r.violations.join('; ')}`)
  }

  function decorate(it){
   const st=it.status
   return {
    ...it,
    terminal:TERMINAL.has(st),
    canCancel:st==='queued',
    canCheckStatus:st==='queued'||st==='executing'||st==='verify',
    canDuplicate:false
   }
  }

  function recordEnqueued({
   queueItemId,host,pairId='',kind='',threadId,clientRequestId,
   text='',instanceId='',turnId='',status='queued',reason=''
  }){
   const qid=String(queueItemId||'').trim()
   const cid=String(clientRequestId||'').trim()
   if(!qid||!host||!threadId||!cid)return {ok:false,reason:'invalid'}
   const normSt=VALID_STATUSES.has(status)?status:'queued'
   const rk=reqKey(host,pairId,cid)
   // H1: Also find existing item under empty-pairId key if pairId arrived later on reconnect!
   let existingId=byClientReq.get(rk)
   let oldKey=rk
   if(!existingId&&pairId){
    const emptyKey=reqKey(host,'',cid)
    if(byClientReq.has(emptyKey)){existingId=byClientReq.get(emptyKey);oldKey=emptyKey}
   }
   if(existingId&&items.has(existingId)){
    const prev=items.get(existingId)
    // H1: Promote pending_<cid> placeholder to authoritative server queueItemId & status atomically!
    if(existingId.startsWith('pending_')&&!qid.startsWith('pending_')){
     items.delete(existingId)
     byClientReq.delete(oldKey)
     const promoted=decorate({
      ...prev,
      queueItemId:qid,
      pairId:String(pairId||prev.pairId||''),
      kind:String(kind||prev.kind||''),
      instanceId:String(instanceId||prev.instanceId||''),
      turnId:String(turnId||prev.turnId||''),
      status:TERMINAL.has(prev.status)?prev.status:normSt,
      reason:String(reason||prev.reason||'').slice(0,120),
      updatedAt:nowFn()
     })
     items.set(qid,promoted)
     byClientReq.set(reqKey(promoted.host,promoted.pairId,promoted.clientRequestId),qid)
     assertInvariants('recordEnqueued:promote')
     return {ok:true,idempotent:false,promoted:true,item:cloneItem(promoted)}
    }
    // Same real queueItemId (or hydration refresh): reconcile status non-destructively!
    if(existingId===qid&&!TERMINAL.has(prev.status)){
     const refreshed=decorate({
      ...prev,
      pairId:String(pairId||prev.pairId||''),
      instanceId:String(instanceId||prev.instanceId||''),
      turnId:String(turnId||prev.turnId||''),
      status:normSt,
      reason:String(reason||prev.reason||'').slice(0,120),
      updatedAt:nowFn()
     })
     if(oldKey!==reqKey(refreshed.host,refreshed.pairId,refreshed.clientRequestId)){
      byClientReq.delete(oldKey)
      byClientReq.set(reqKey(refreshed.host,refreshed.pairId,refreshed.clientRequestId),qid)
     }
     items.set(qid,refreshed)
     assertInvariants('recordEnqueued:refresh')
     return {ok:true,idempotent:true,item:cloneItem(refreshed)}
    }
    return {ok:true,idempotent:true,item:cloneItem(prev)}
   }
   const now=nowFn()
   const item=decorate({
    queueItemId:qid,
    host:String(host),
    pairId:String(pairId||''),
    kind:String(kind||''),
    threadId:String(threadId),
    clientRequestId:cid,
    text:String(text||'').slice(0,8000),
    instanceId:String(instanceId||''),
    turnId:String(turnId||''),
    status:normSt,
    reason:String(reason||'').slice(0,120),
    createdAt:now,
    updatedAt:now
   })
   items.set(qid,item)
   byClientReq.set(rk,qid)
   assertInvariants('recordEnqueued')
   return {ok:true,idempotent:false,item:cloneItem(item)}
  }

  function reconcileStatus(queueItemId,{status,reason='',instanceId,turnId}={}){
   const qid=String(queueItemId||'').trim()
   const cur=items.get(qid)
   if(!cur)return {ok:false,reason:'missing',item:null}
   const nextRaw=String(status||'').trim()
   if(!VALID_STATUSES.has(nextRaw))return {ok:false,reason:'invalid',item:cloneItem(cur)}
   // Terminal states (executed / cancelled) are strictly irreversible!
   if(TERMINAL.has(cur.status)){
    if(cur.status!==nextRaw){
     return {ok:true,ignored:true,conflict:true,item:cloneItem(cur)}
    }
    return {ok:true,ignored:true,conflict:false,item:cloneItem(cur)}
   }
   const updated=decorate({
    ...cur,
    status:nextRaw,
    reason:String(reason||cur.reason||'').slice(0,120),
    instanceId:instanceId!==undefined?String(instanceId||''):cur.instanceId,
    turnId:turnId!==undefined?String(turnId||''):cur.turnId,
    updatedAt:nowFn()
   })
   items.set(qid,updated)
   assertInvariants('reconcileStatus')
   return {ok:true,ignored:false,conflict:false,item:cloneItem(updated)}
  }

  // Cancel-vs-execute race resolution: settles strictly by target-verified truth; unknown stays 'verify' with actions disabled!
  function applyCancelOutcome(queueItemId,{outcome,reason=''}={}){
   const o=String(outcome||'').trim()
   if(o==='cancelled')return reconcileStatus(queueItemId,{status:'cancelled',reason:reason||'cancelled'})
   if(o==='executed'||o==='already_executed')return reconcileStatus(queueItemId,{status:'executed',reason:reason||'already_executed'})
   return reconcileStatus(queueItemId,{status:'verify',reason:reason||'cancel_unconfirmed'})
  }

  function get(queueItemId){
   return cloneItem(items.get(String(queueItemId||'')))
  }

  function getByClientRequestId(host,pairId,clientRequestId){
   const qid=byClientReq.get(reqKey(host,pairId,clientRequestId))
   return qid?cloneItem(items.get(qid)):null
  }

  // Always returns existing items for this thread even if capability switch was turned off!
  function listForThread(host,pairId,threadId){
   const out=[]
   for(const it of items.values()){
    if(it.host===host&&(!pairId||!it.pairId||it.pairId===pairId)&&it.threadId===threadId){
     out.push(cloneItem(it))
    }
   }
   out.sort((a,b)=>a.createdAt-b.createdAt)
   return out
  }

  function listAll(){
   return [...items.values()].map(cloneItem)
  }

  function clearHost(host,newPairId=''){
   for(const [qid,it] of [...items]){
    if(it.host===host&&(!newPairId||it.pairId!==newPairId)){
     items.delete(qid)
     byClientReq.delete(reqKey(it.host,it.pairId,it.clientRequestId))
    }
   }
   assertInvariants('clearHost')
  }

  function dismissTerminal(queueItemId){
   const qid=String(queueItemId||'')
   const it=items.get(qid)
   if(!it||!TERMINAL.has(it.status))return false
   items.delete(qid)
   byClientReq.delete(reqKey(it.host,it.pairId,it.clientRequestId))
   assertInvariants('dismissTerminal')
   return true
  }

  return {
   recordEnqueued,
   reconcileStatus,
   applyCancelOutcome,
   get,
   getByClientRequestId,
   listForThread,
   listAll,
   clearHost,
   dismissTerminal,
   checkInvariants,
   assertInvariants
  }
 }

 return {
  TERMINAL_STATUSES:[...TERMINAL],
  VALID_STATUSES:[...VALID_STATUSES],
  createNativeQueueManager
 }
})
