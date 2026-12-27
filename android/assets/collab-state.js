(function(root,factory){
 const api=factory()
 if(typeof module==='object'&&module&&module.exports)module.exports=api
 root.AgentHubCollab=api
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict'

 const EXEC_META={
  queued:{label:'排队中',cls:'roTag'},
  running:{label:'执行中',cls:'liveTag'},
  waiting_resource:{label:'等待资源',cls:'warnTag'},
  returned:{label:'结果已返回',cls:'liveTag'},
  failed:{label:'执行失败',cls:'dangerTag'},
  unknown:{label:'状态未知',cls:'warnTag'}
 }

 const FILE_META={
  not_collected:{label:'等待发起机取回',cls:'roTag'},
  verifying:{label:'文件校验中',cls:'warnTag'},
  verified:{label:'文件校验通过',cls:'liveTag'},
  verify_failed:{label:'文件校验失败',cls:'dangerTag'}
 }

 const ACCEPT_META={
  accepted:{label:'已验收',cls:'liveTag'},
  rejected:{label:'验收未通过',cls:'dangerTag'},
  unassessed:{label:'待验收',cls:'roTag'}
 }

 const ANOMALY_TEXT={
  missing_parent:'缺少父任务，已作为独立记录展示',
  ambiguous_parent:'父任务在多台发起设备上存在重名编号，已作为独立记录展示',
  ambiguous_origin_link:'多台设备存在相同协作编号且旧关联缺少来源标识，已禁用自动跳转，请手动选择原设备会话核对',
  newer_executor_update:'执行端上报了更新的进度，主记录保留发起端权威状态，新结果待发起机核实',
  cycle_detected:'检测到循环依赖，已断开并独立展示',
  duplicate_id:'存在重复任务编号，已去重保留最新记录',
  unverified_acceptance:'文件未校验或缺少输出摘要，已降级为待验收',
  missing_assessment_hash:'缺少与当前输出摘要对应的验收记录，已降级为待验收',
  stale_acceptance:'验收记录对应的输出摘要与当前结果不一致，已降级为待验收'
 }

 const ACTIVE_COLLAB_EXEC=new Set(['queued','running','waiting_resource'])

 function makeCollabKey(originDevice,collabId){
  return `${String(originDevice||'').trim().toLowerCase()}|${String(collabId||'').trim()}`
 }

 function isCollabActive(item){
  if(!item)return false
  if(ACTIVE_COLLAB_EXEC.has(item.executionStatus)||item.fileStatus==='verifying')return true
  if(item.executionStatus==='returned'&&(!item.fileStatus||item.fileStatus==='not_collected'))return true
  return false
 }

 function statusBadges(item){
  const exec=EXEC_META[item?.executionStatus]||EXEC_META.unknown
  const file=FILE_META[item?.fileStatus]||FILE_META.not_collected
  const accept=ACCEPT_META[item?.acceptanceStatus]||ACCEPT_META.unassessed
  return {exec,file,accept}
 }

 function anomalyMessages(anomalies){
  if(!Array.isArray(anomalies)||!anomalies.length)return []
  return anomalies.map(a=>ANOMALY_TEXT[a]||String(a))
 }

 // F07: Deduplicate collaboration items by composite key (originDevice, collabId) AND build
 // recursive parent -> children -> grandchildren trees keyed by composite key (never colliding across origins)!
 function dedupeMultiDeviceCollab(deviceEntries){
  const byKey=new Map()
  const newerExecByKey=new Map()
  for(const entry of (Array.isArray(deviceEntries)?deviceEntries:[])){
   if(!entry||!entry.d||!Array.isArray(entry.items))continue
   const d=entry.d
   for(const item of entry.items){
    if(!item||!item.collabId)continue
    const origin=item.originDevice||d.name||''
    const key=item.nodeKey||makeCollabKey(origin,item.collabId)
    const isOriginHost=String(origin).trim().toLowerCase()===String(d.name||'').trim().toLowerCase()
     ||(item.originHost&&String(item.originHost).toLowerCase()===String(d.host||'').toLowerCase())
    if(!isOriginHost){
     const curExec=newerExecByKey.get(key)
     if(!curExec||(Number(item.updatedAt)||0)>(Number(curExec.updatedAt)||0)){
      newerExecByKey.set(key,{
       host:d.host,
       deviceName:d.name||item.executorDevice||'',
       online:!!d.online,
       executionStatus:item.executionStatus||'',
       fileStatus:item.fileStatus||'',
       updatedAt:Number(item.updatedAt)||0
      })
     }
    }
    const prev=byKey.get(key)
    if(!prev){
     byKey.set(key,{d,item:{...item,nodeKey:key},isOriginHost,hosts:[d.host]})
    }else{
     if(!prev.hosts.includes(d.host))prev.hosts.push(d.host)
     const preferNew=(isOriginHost&&!prev.isOriginHost)
      ||((isOriginHost===prev.isOriginHost)&&(Number(item.updatedAt)||0)>(Number(prev.item.updatedAt)||0))
     if(preferNew){
      byKey.set(key,{d,item:{...item,nodeKey:key},isOriginHost,hosts:prev.hosts})
     }
    }
   }
  }

  for(const [key,node] of byKey.entries()){
   const execRep=newerExecByKey.get(key)
   if(node.isOriginHost&&execRep&&execRep.updatedAt>(Number(node.item.updatedAt)||0)&&execRep.executionStatus&&execRep.executionStatus!==node.item.executionStatus){
    node.newerExecutorReport=execRep
    const existingAnom=Array.isArray(node.item.anomalies)?node.item.anomalies.slice():[]
    if(!existingAnom.includes('newer_executor_update'))existingAnom.push('newer_executor_update')
    node.item={...node.item,anomalies:existingAnom}
   }
  }

  const all=[...byKey.values()]
  const presentKeys=new Set(all.map(e=>e.item.nodeKey))
  const childrenByParentKey=new Map()

  for(const e of all){
   const origin=e.item.originDevice||e.d?.name||''
   const pKey=e.item.resolvedParentKey||(e.item.resolvedParentId?makeCollabKey(origin,e.item.resolvedParentId):'')
   if(pKey&&pKey!==e.item.nodeKey&&presentKeys.has(pKey)){
    if(!childrenByParentKey.has(pKey))childrenByParentKey.set(pKey,[])
    childrenByParentKey.get(pKey).push(e)
   }
  }

  function buildTree(node,ancestors){
   const nextAnc=new Set(ancestors)
   nextAnc.add(node.item.nodeKey)
   const rawKids=(childrenByParentKey.get(node.item.nodeKey)||[])
    .filter(k=>!nextAnc.has(k.item.nodeKey))
    .sort((a,b)=>(a.item.startedAt||0)-(b.item.startedAt||0)||a.item.nodeKey.localeCompare(b.item.nodeKey))
   const children=rawKids.map(k=>buildTree(k,nextAnc))
   let descendantCount=children.length
   for(const ch of children)descendantCount+=(ch.descendantCount||0)
   return {...node,children,descendantCount}
  }

  const roots=[]
  for(const e of all){
   const origin=e.item.originDevice||e.d?.name||''
   const pKey=e.item.resolvedParentKey||(e.item.resolvedParentId?makeCollabKey(origin,e.item.resolvedParentId):'')
   if(!pKey||pKey===e.item.nodeKey||!presentKeys.has(pKey)){
    roots.push(buildTree(e,new Set()))
   }
  }
  roots.sort((a,b)=>((b.item.updatedAt||0)-(a.item.updatedAt||0))||a.item.nodeKey.localeCompare(b.item.nodeKey))
  return {roots,totalUnique:all.length}
 }

 // F05: Resolve the true ORIGIN device for "回原会话" instead of blindly jumping to the reporting executor!
 // Returns {status: 'ready'|'offline'|'ambiguous'|'unknown_origin'|'executor_only_unverified'|'missing_thread', target, matches, readOnly, reason}
 function resolveOriginTarget(item,reportingDevice,allDevices,{isOriginHost=null}={}){
  const list=Array.isArray(allDevices)?allDevices:[]
  const originHost=String(item?.originHost||'').trim().toLowerCase()
  const originName=String(item?.originDevice||'').trim().toLowerCase()
  let target=null
  let matches=[]

  if(Array.isArray(item?.anomalies)&&item.anomalies.includes('ambiguous_origin_link')){
   const nameMatches=originName?list.filter(dev=>{
    const dn=String(dev.name||'').trim().toLowerCase()
    const dh=String(dev.host||'').trim().toLowerCase()
    const dip=String(dev.ip||'').trim().toLowerCase()
    return dn===originName||dh===originName||dip===originName
   }):[]
   return {
    status:nameMatches.length>1?'ambiguous':'missing_thread',
    target:nameMatches.length===1?nameMatches[0]:null,
    matches:nameMatches,
    readOnly:nameMatches.length===1?!nameMatches[0].control:false,
    reason:'多台设备存在相同协作编号且旧关联缺少来源标识，已禁用自动跳转，请手动选择原设备会话核对'
   }
  }

  if(originHost){
   target=list.find(dev=>String(dev.host||'').toLowerCase()===originHost)||null
   if(target){
    if(originName){
     const targetMatchesName=[target.name,target.host,target.ip].some(v=>String(v||'').trim().toLowerCase()===originName)
     if(!targetMatchesName){
      const byName=list.filter(dev=>[dev.name,dev.host,dev.ip].some(v=>String(v||'').trim().toLowerCase()===originName))
      if(byName.length){
       const cands=[target,...byName.filter(x=>x!==target)]
       return {
        status:'ambiguous',
        target:null,
        matches:cands,
        readOnly:false,
        reason:`记录的发起设备名（${item.originDevice}）与关联主机不一致，已禁用推断跳转，请手动选择原设备核对`
       }
      }
     }
    }
    matches=[target]
   }else{
    // F05: Explicit originHost was supplied but is no longer paired — NEVER silently match a different device by display name!
    return {
     status:'origin_host_missing',
     target:null,
     matches:[],
     readOnly:false,
     reason:`原发起设备标识已失效或未配对（${item?.originDevice||'原设备'}），请手动选择设备核对`
    }
   }
  }
  if(!target&&originName){
   matches=list.filter(dev=>{
    const dn=String(dev.name||'').trim().toLowerCase()
    const dh=String(dev.host||'').trim().toLowerCase()
    const dip=String(dev.ip||'').trim().toLowerCase()
    return dn===originName||dh===originName||dip===originName
   })
   if(matches.length===1)target=matches[0]
   else if(matches.length>1){
    return {
     status:'ambiguous',
     target:null,
     matches,
     readOnly:false,
     reason:`多台已配对设备同名（${item.originDevice}），请手动选择原设备会话核对`
    }
   }
  }
  if(!target&&!originName&&reportingDevice){
   target=reportingDevice
   matches=[reportingDevice]
  }
  if(!target){
   return {
    status:'unknown_origin',
    target:null,
    matches:[],
    readOnly:false,
    reason:`发起设备「${item?.originDevice||'未知'}」未在当前手机配对，无法直接打开原会话`
   }
  }
  if(!target.online){
   return {
    status:'offline',
    target,
    matches:[target],
    readOnly:!target.control,
    reason:`发起设备「${target.name}」当前离线，暂无法拉取原会话`
   }
  }
  if(!item?.threadId){
   return {
    status:'missing_thread',
    target,
    matches:[target],
    readOnly:!target.control,
    reason:`未找到发起设备「${target.name}」上的可靠原会话关联，请手动选择核对`
   }
  }
  // If ONLY a different executor device reported this item (not the origin host), ensure the origin device
  // actually recognizes that threadId in its session list before blindly firing /history!
  const reportedByOrigin=isOriginHost!==null
   ?!!isOriginHost
   :(reportingDevice&&target.host===reportingDevice.host)
  if(!reportedByOrigin){
   const targetRows=Array.isArray(target.rows)?target.rows:[]
   const hasMatch=targetRows.some(r=>r.id===item.threadId&&(!item.threadKind||r.kind===item.threadKind))
   if(!hasMatch){
    return {
     status:'executor_only_unverified',
     target,
     matches:[target],
     readOnly:!target.control,
     reason:`此记录仅由执行端「${reportingDevice?.name||item.executorDevice||'远端'}」上报，尚未在发起设备「${target.name}」确认原会话，请前往「${target.name}」手动选择核对`
    }
   }
  }
  return {
   status:'ready',
   target,
   matches:[target],
   readOnly:!target.control,
   reason:''
  }
 }

 return {
  EXEC_META,
  FILE_META,
  ACCEPT_META,
  ANOMALY_TEXT,
  makeCollabKey,
  isCollabActive,
  statusBadges,
  anomalyMessages,
  dedupeMultiDeviceCollab,
  resolveOriginTarget
 }
})
