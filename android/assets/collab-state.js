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
  cycle_detected:'检测到循环依赖，已断开并独立展示',
  duplicate_id:'存在重复任务编号，已去重保留最新记录'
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

 // Deduplicate collaboration items reported across multiple devices so the same
 // (originDevice, collabId) is NEVER double-counted! Prefer the originating device's copy.
 function dedupeMultiDeviceCollab(deviceEntries){
  const byKey=new Map()
  for(const entry of (Array.isArray(deviceEntries)?deviceEntries:[])){
   if(!entry||!entry.d||!Array.isArray(entry.items))continue
   const d=entry.d
   for(const item of entry.items){
    if(!item||!item.collabId)continue
    const key=`${String(item.originDevice||d.name||'').toLowerCase()}|${item.collabId}`
    const isOriginHost=String(item.originDevice||'').toLowerCase()===String(d.name||'').toLowerCase()
    const prev=byKey.get(key)
    if(!prev){
     byKey.set(key,{d,item,isOriginHost,hosts:[d.host]})
    }else{
     if(!prev.hosts.includes(d.host))prev.hosts.push(d.host)
     const preferNew=(isOriginHost&&!prev.isOriginHost)
      ||((isOriginHost===prev.isOriginHost)&&(Number(item.updatedAt)||0)>(Number(prev.item.updatedAt)||0))
     if(preferNew){
      byKey.set(key,{d,item,isOriginHost,hosts:prev.hosts})
     }
    }
   }
  }

  const all=[...byKey.values()]
  const childrenByParent=new Map()
  const presentIds=new Set(all.map(e=>e.item.collabId))
  for(const e of all){
   const pid=e.item.resolvedParentId||''
   if(pid&&presentIds.has(pid)){
    if(!childrenByParent.has(pid))childrenByParent.set(pid,[])
    childrenByParent.get(pid).push(e)
   }
  }

  const roots=[]
  for(const e of all){
   const pid=e.item.resolvedParentId||''
   if(!pid||!presentIds.has(pid)){
    roots.push({
     ...e,
     children:(childrenByParent.get(e.item.collabId)||[]).sort((a,b)=>(a.item.startedAt||0)-(b.item.startedAt||0))
    })
   }
  }
  roots.sort((a,b)=>((b.item.updatedAt||0)-(a.item.updatedAt||0))||a.item.collabId.localeCompare(b.item.collabId))
  return {roots,totalUnique:all.length}
 }

 return {
  EXEC_META,
  FILE_META,
  ACCEPT_META,
  ANOMALY_TEXT,
  statusBadges,
  anomalyMessages,
  dedupeMultiDeviceCollab
 }
})
