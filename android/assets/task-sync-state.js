(function(root,factory){
 const api=factory()
 if(typeof module==='object'&&module&&module.exports)module.exports=api
 root.AgentHubTaskSync=api
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict'

 const TERMINAL_INTERACTION_STATUSES=new Set([
  'approved','answered','declined','cancelled','expired','invalidated','acknowledged'
 ])

 function isTerminalInteractionStatus(status){
  return TERMINAL_INTERACTION_STATUSES.has(status)
 }

 function normalizeInteraction(raw,now=Date.now()){
  if(!raw||typeof raw!=='object'||!raw.interactionId)return null
  const version=Number(raw.version)||1
  const expiresAt=Number(raw.expiresAt)||0
  let status=String(raw.status||'')
  if(status==='pending'&&expiresAt>0&&expiresAt<=now){
   status='expired'
  }
  return {...raw,version,expiresAt,status}
 }

 // Monotonic merge by interactionId + version:
 // - Higher version always wins.
 // - At equal version, terminal/verify states beat pending (never resurrect an answered/expired interaction).
 // - Lower version NEVER overwrites a known newer state.
 function mergeInteractionState(existing,incoming,now=Date.now()){
  const inc=normalizeInteraction(incoming,now)
  if(!inc)return existing||null
  const cur=existing?normalizeInteraction(existing,now):null
  if(!cur)return inc
  if(inc.version<cur.version)return cur
  if(inc.version>cur.version)return inc
  if(isTerminalInteractionStatus(cur.status))return cur
  if(isTerminalInteractionStatus(inc.status))return inc
  if(cur.status==='verify'&&inc.status==='pending')return cur
  return inc
 }

 function sortInteractions(list){
  const pending=[]
  const verify=[]
  for(const item of list){
   if(!item)continue
   if(item.status==='pending')pending.push(item)
   else if(item.status==='verify')verify.push(item)
  }
  pending.sort((a,b)=>(a.expiresAt-b.expiresAt)||(a.createdAt-b.createdAt)||String(a.interactionId).localeCompare(String(b.interactionId)))
  verify.sort((a,b)=>((b.resolvedAt||0)-(a.resolvedAt||0))||(b.createdAt-a.createdAt)||String(b.interactionId).localeCompare(String(a.interactionId)))
  return [...pending,...verify]
 }

 // Merge first-page + subsequent-page snapshot interactions with buffered delta events
 // captured at or after the initial snapshot's watermark (`snapshotCursor`) in the SAME generation.
 function reconcileSnapshotInteractions({
  initialPending=null,
  initialVerify=null,
  legacyInteractions=null,
  extraPages=[],
  bufferedEvents=[],
  existingTerminalVersions=null,
  snapshotGeneration='',
  snapshotCursor=0,
  now=Date.now()
 }={}){
  const byId=new Map()
  const terminalVersions=new Map()
  if(existingTerminalVersions instanceof Map){
   for(const [k,v] of existingTerminalVersions.entries())terminalVersions.set(k,Number(v)||0)
  }else if(existingTerminalVersions&&typeof existingTerminalVersions==='object'){
   for(const [k,v] of Object.entries(existingTerminalVersions))terminalVersions.set(k,Number(v)||0)
  }

  const ingest=raw=>{
   const norm=normalizeInteraction(raw,now)
   if(!norm)return
   const knownTermVer=terminalVersions.get(norm.interactionId)||0
   if(knownTermVer>0&&norm.version<=knownTermVer&&!isTerminalInteractionStatus(norm.status)){
    return
   }
   const merged=mergeInteractionState(byId.get(norm.interactionId),norm,now)
   byId.set(norm.interactionId,merged)
   if(isTerminalInteractionStatus(merged.status)){
    terminalVersions.set(merged.interactionId,Math.max(knownTermVer,merged.version))
   }
  }

  const hasSplit=Array.isArray(initialPending)||Array.isArray(initialVerify)
  if(hasSplit){
   for(const it of (Array.isArray(initialPending)?initialPending:[]))ingest(it)
   for(const it of (Array.isArray(initialVerify)?initialVerify:[]))ingest(it)
  }else if(Array.isArray(legacyInteractions)){
   for(const it of legacyInteractions)ingest(it)
  }

  for(const pg of (Array.isArray(extraPages)?extraPages:[])){
   const items=Array.isArray(pg?.items)?pg.items:(Array.isArray(pg)?pg:[])
   for(const it of items)ingest(it)
  }

  // Replay buffered incremental events strictly in cursor order after snapshotCursor within the same generation.
  const orderedEvents=(Array.isArray(bufferedEvents)?bufferedEvents:[])
   .filter(ev=>ev&&typeof ev==='object'&&(!snapshotGeneration||!ev.generation||ev.generation===snapshotGeneration))
   .sort((a,b)=>(Number(a.cursor)||0)-(Number(b.cursor)||0))

  let highestCursor=Number(snapshotCursor)||0
  const taskUpdates=[]
  for(const ev of orderedEvents){
   const cur=Number(ev.cursor)||0
   if(cur>0&&cur<=snapshotCursor)continue
   if(cur>highestCursor)highestCursor=cur
   const p=ev.payload||{}
   if(p.interaction)ingest(p.interaction)
   if(p.task)taskUpdates.push(p.task)
  }

  const visible=[]
  let pendingCount=0,verifyCount=0
  for(const item of byId.values()){
   const checked=normalizeInteraction(item,now)
   if(!checked||isTerminalInteractionStatus(checked.status)){
    if(checked)terminalVersions.set(checked.interactionId,Math.max(terminalVersions.get(checked.interactionId)||0,checked.version))
    continue
   }
   if(checked.status==='pending'){
    pendingCount++
    visible.push(checked)
   }else if(checked.status==='verify'){
    verifyCount++
    visible.push(checked)
   }
  }

  return {
   interactions:sortInteractions(visible),
   pendingCount,
   verifyCount,
   highestCursor,
   terminalVersions,
   taskUpdates
  }
 }

 // S02: Pure task & interaction grouping helper extracted from renderTasks() for readability & unit testability.
 function groupTasksForView({
  devices=[],
  localVerifyOps=[],
  taskMachineFilter='',
  activeStatuses=['accepted','running','waiting_approval','waiting_input','aborting'],
  now=Date.now()
 }={}){
  const activeSet=new Set(activeStatuses)
  const pendingList=[],verifyInterList=[],runningList=[],verifyList=[],doneList=[],externalList=[],errorsList=[],partialList=[],collabDeviceEntries=[],collabNotices=[]
  for(const d of devices){
   if(taskMachineFilter&&d.host!==taskMachineFilter)continue
   const ts=d.taskSync
   if(!ts)continue
   if(ts.error)errorsList.push({d,error:ts.error})
   if(ts.partialWarning)partialList.push({d,warning:ts.partialWarning})
   for(const inter of (ts.interactions||[])){
    if(inter.status==='pending'){
     if(inter.expiresAt&&inter.expiresAt<=(typeof now==='function'?now(d):now))continue
     pendingList.push({d,inter})
    }else if(inter.status==='verify'){
     verifyInterList.push({d,inter})
    }
   }
   for(const tk of (ts.tasks||[])){
    if(activeSet.has(tk.status))runningList.push({d,tk})
    else if(tk.status==='verify')verifyList.push({d,tk})
    else doneList.push({d,tk})
   }
   for(const ext of (ts.externalBusy||[]))externalList.push({d,ext})
   if(d.collab||d.serverFeatures?.collab){
    const col=ts.collab
    if(col?.items?.length)collabDeviceEntries.push({d,items:col.items})
    else if(col&&(col.state==='not_installed'||col.state==='unsupported_export'||col.state==='error'||col.error)){
     collabNotices.push({d,col})
    }
   }
  }
  const localPendingVerify=(Array.isArray(localVerifyOps)?localVerifyOps:[])
   .filter(it=>!taskMachineFilter||it.host===taskMachineFilter)
   .sort((a,b)=>(b.at||0)-(a.at||0))
   .map(item=>{
    const d=devices.find(x=>x.host===item.host)
    return d?{d,item}:null
   })
   .filter(Boolean)

  return {
   pendingList,verifyInterList,runningList,verifyList,doneList,externalList,
   errorsList,partialList,collabDeviceEntries,collabNotices,localPendingVerify
  }
 }

 // Filter after per-device grouping. An approval and its task share a key only
 // within that device. Keep the task card reachable for thread and stop controls.
 function projectBoard(groups,{scope='all',status='',query=''}={}){
  const q=query.trim().toLowerCase()
  const key=(d,id)=>JSON.stringify([d.host,id])
  const tasks=new Map(groups.runningList.map(({d,tk})=>[key(d,tk.taskId),tk]))
  const matches=(d,r)=>!q||[d.name,r?.kind,r?.title,r?.workspace,r?.preview,r?.modelConfirmed]
   .some(v=>typeof v==='string'&&v.toLowerCase().includes(q))
  const view={...groups}
  const pending=new Set()
  view.pendingList=groups.pendingList.filter(({d,inter})=>{
   const id=key(d,inter.taskId)
   if(!matches(d,inter)&&!matches(d,tasks.get(id)))return false
   if(inter.taskId)pending.add(id)
   return true
  })
  const waiting=({d,tk})=>pending.has(key(d,tk.taskId))||['waiting_input','waiting_approval'].includes(tk.status)
  const active=groups.runningList.filter(({d,tk})=>matches(d,tk)||pending.has(key(d,tk.taskId)))
  const waitingOnly=active.filter(row=>waiting(row)&&!pending.has(key(row.d,row.tk.taskId)))
  view.externalList=scope==='mine'?[]:groups.externalList.filter(({d,ext})=>matches(d,ext))
  for(const name of ['doneList','verifyList','verifyInterList','localPendingVerify']){
   view[name]=groups[name].filter(({d,tk,inter,item})=>matches(d,tk||inter||item))
  }
  const counts={
   pending:view.pendingList.length+waitingOnly.length,
   running:active.filter(row=>!waiting(row)).length+view.externalList.length,
   verify:view.verifyList.length+view.verifyInterList.length+view.localPendingVerify.length,
   done:view.doneList.length
  }
  view.runningList=active.filter(row=>!status||status===(waiting(row)?'pending':'running'))
  if(status){
   if(status!=='pending')view.pendingList=[]
   if(status!=='running')view.externalList=[]
   if(status!=='done')view.doneList=[]
   if(status!=='verify'){view.verifyList=[];view.verifyInterList=[];view.localPendingVerify=[]}
  }
  if(scope!=='collab'&&(status||q))view.collabDeviceEntries=[]
  return {view,counts}
 }

 return {
  projectBoard,
  TERMINAL_INTERACTION_STATUSES,
  isTerminalInteractionStatus,
  normalizeInteraction,
  mergeInteractionState,
  sortInteractions,
  reconcileSnapshotInteractions,
  groupTasksForView
 }
})
