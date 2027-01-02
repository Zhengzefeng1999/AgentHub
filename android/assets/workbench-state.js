// Local navigation only. Never persist row titles, paths, drafts or model data here.
;(function(root){
 'use strict'
 const valid=x=>typeof x==='string'&&x.trim().length>0&&x.length<=1024
 const fields=['host','pairId','kind','threadId']
 const key=r=>JSON.stringify(fields.map(k=>r[k]))
 function clean(r){
  if(!r||!fields.every(k=>valid(r[k])))return null
  return Object.fromEntries(fields.map(k=>[k,r[k]]))
 }
 function restore(value){
  const rows=[],seen=new Set()
  if(value?.v!==1||!Array.isArray(value.rows))return rows
  for(const raw of value.rows){
   const r=clean(raw)
   if(!r||seen.has(key(r)))continue
   rows.push(r)
   seen.add(key(r))
   if(rows.length===20)break
  }
  return rows
 }
 function visit(rows,r){
  return restore({v:1,rows:[r,...rows]})
 }
 function prune(rows,devices){
  // Cold boot may not have a confirmed pairing until the first authenticated list.
  return rows.filter(r=>devices.some(d=>d.host===r.host&&(!d.pairId||d.pairId===r.pairId)))
 }
 function editable(d){
  return !!(d&&!d.inBackup&&!d.archivedConflict&&!d.awaitingBind&&
   (d.text?.trim()||d.attachmentIds?.length||d.quotes?.length))
 }
 function sameDraft(a,b){
  return !!(a&&b&&[...fields,'scopeType','draftId','projectId','formId'].every(k=>a[k]===b[k]))
 }
 function pending(s){
  return !!s&&!s.dismissed&&(s.status==='checking'||s.status==='verify'||(s.status==='accepted'&&(s.boundStatus==='pending_bind'||s.taskStatus==='verify')))
 }
 function matches(groups,kind,id,effort){
  if(!valid(id)||!Array.isArray(groups))return []
  let provider='',model=id
  if(kind==='Pi'){
   const parts=id.split('::')
   if(parts.length!==2||!parts.every(valid))return []
   ;[provider,model]=parts
  }
  return groups.filter(g=>g&&g.kind===kind&&g.provider===provider&&g.model===model&&(!effort||g.effort===effort))
 }
 function metrics(g){
  const first=Number.isFinite(g.firstMs)?(g.firstMs/1000).toFixed(2)+' 秒':'—'
  const speed=g.measured>0&&Number.isFinite(g.avgTps)?'约 '+g.avgTps.toFixed(1)+' t/s':'—'
  return '首字 '+first+' · '+speed+' · 测速 '+(g.measured||0)+' 次'+(g.measured>0&&g.measured<3?'（样本少）':'')
 }
 // Stateful guard for navigation across async lookups. A newer intent supersedes all older ones.
 function navigation(){
  let sequence=0
  return {begin(){const ticket=++sequence;return ()=>ticket===sequence},cancel(){sequence++}}
 }
 // 0.19.1 A — Monotonic network-epoch & certificate-revalidation ownership tracker.
 function createNetVerifyTracker(){
  let epoch=0
  return {
   currentEpoch(){return epoch},
   switchNetwork(nextEpoch,devices=[]){
    const cand=Number(nextEpoch)
    epoch=(Number.isFinite(cand)&&cand>epoch)?Math.floor(cand):(epoch+1)
    for(const d of devices){
     if(!d)continue
     d.request=(d.request||0)+1
     if(d.verifyingCert){
      d.verifySeq=(d.verifySeq||0)+1
      d.verifyingCert=false
      d.verifyAbortedEpoch=epoch
     }
    }
    return epoch
   },
   beginVerify(d,devices=[]){
    if(!d||!devices.includes(d)||d.authError!=='certificate'||d.verifyingCert||!valid(d.pairId)){
     return {ok:false,reason:'not_verifiable'}
    }
    const verifySeq=d.verifySeq=(d.verifySeq||0)+1
    d.verifyingCert=true
    d.verifyAbortedEpoch=0
    return {ok:true,device:d,host:d.host,pairId:d.pairId,verifySeq,epoch}
   },
   finishVerify(vt){
    if(!vt?.device||vt.device.verifySeq!==vt.verifySeq)return false
    if(!vt.device.verifyingCert)return false
    vt.device.verifyingCert=false
    return true
   },
   beginRefresh(d,{devices=[],queryKey='',verifyTicket=null}={}){
    if(!d||!devices.includes(d))return {ok:false,reason:'removed'}
    if(d.authError==='certificate'&&(!verifyTicket||verifyTicket.device!==d)){
     return {ok:false,reason:'cert_locked'}
    }
    if(verifyTicket){
     if(verifyTicket.device!==d||d.authError!=='certificate'||!d.verifyingCert||
        d.verifySeq!==verifyTicket.verifySeq||verifyTicket.epoch!==epoch||d.pairId!==verifyTicket.pairId){
      return {ok:false,reason:'verify_superseded'}
     }
    }
    const request=d.request=(d.request||0)+1
    return {
     ok:true,
     device:d,
     host:d.host,
     startPairId:d.pairId||'',
     request,
     epoch,
     queryKey,
     isVerify:!!verifyTicket,
     verifySeq:verifyTicket?verifyTicket.verifySeq:0,
     nativeNetEpoch:null
    }
   },
   validateStep(rt,{devices=[],queryKey='',resp=null}={}){
    if(!rt?.ok||!rt.device||!devices.includes(rt.device))return {ok:false,reason:'removed'}
    if(rt.epoch!==epoch)return {ok:false,reason:'network_changed'}
    if(rt.device.request!==rt.request)return {ok:false,reason:'superseded'}
    if(queryKey!==rt.queryKey)return {ok:false,reason:'query_changed'}
    if(rt.startPairId&&(rt.isVerify||rt.device.pairId)&&rt.device.pairId!==rt.startPairId){
     return {ok:false,reason:'pair_changed'}
    }
    if(rt.isVerify&&(!rt.device.verifyingCert||rt.device.verifySeq!==rt.verifySeq||rt.device.authError!=='certificate')){
     return {ok:false,reason:'superseded'}
    }
    if(resp){
     if(resp.nativeNetSwitched)return {ok:false,reason:'network_changed'}
     if(typeof resp.nativeNetEpoch==='number'&&Number.isFinite(resp.nativeNetEpoch)){
      if(rt.nativeNetEpoch===null)rt.nativeNetEpoch=resp.nativeNetEpoch
      else if(resp.nativeNetEpoch!==rt.nativeNetEpoch)return {ok:false,reason:'network_changed'}
     }
     if((rt.isVerify||rt.device.authError)&&!resp.error){
      if(!rt.startPairId||resp.pairId!==rt.startPairId||!Array.isArray(resp.rows)){
       return {ok:false,reason:'pair_mismatch'}
      }
     }
    }
    return {ok:true,reason:'ok'}
   }
  }
 }
 // 0.19.1 B — Pure in-memory formatter & collision disambiguator for Workbench verify/pending items.
 // Never copies prompt text, attachment names, or file paths. Refuses records missing pairId.
 function formatVerifyChecks(items,{resolveDevice,resolveTitle}={}){
  if(!Array.isArray(items)||typeof resolveDevice!=='function')return []
  const pad2=n=>String(n).padStart(2,'0')
  const timeParts=ts=>{
   const n=Number(ts)||0
   if(n<=0)return {hhmm:'',hhmmss:''}
   const dt=new Date(n)
   if(Number.isNaN(dt.getTime()))return {hhmm:'',hhmmss:''}
   const hhmm=pad2(dt.getHours())+':'+pad2(dt.getMinutes())
   return {hhmm,hhmmss:hhmm+':'+pad2(dt.getSeconds())}
  }
  const eligible=[]
  for(const s of items){
   if(!s||s.dismissed||!valid(s.host)||!valid(s.pairId)||!valid(s.clientRequestId))continue
   const d=resolveDevice(s)
   if(!d||d.host!==s.host||d.pairId!==s.pairId||d.authError)continue
   const tid=typeof (s.boundThreadId||s.threadId)==='string'?(s.boundThreadId||s.threadId).trim():''
   const loadedTitle=(tid&&typeof resolveTitle==='function')?String(resolveTitle(d,tid,s.kind||'')||'').trim():''
   const baseTitle=loadedTitle||(s.op==='create'?(tid?'新建会话':'新建会话 · 尚未绑定'):'已有会话')
   const tp=timeParts(s.createdAt)
   eligible.push({
    submissionId:String(s.submissionId||''),
    clientRequestId:String(s.clientRequestId),
    host:s.host,
    pairId:s.pairId,
    kind:String(s.kind||''),
    op:s.op==='create'?'create':'send',
    threadId:tid,
    createdAt:Number(s.createdAt)||0,
    status:String(s.status||'verify'),
    boundStatus:String(s.boundStatus||''),
    taskStatus:String(s.taskStatus||''),
    error:String(s.error||''),
    checking:!!s.checking,
    deviceName:String(d.name||s.host),
    baseTitle,
    hhmm:tp.hhmm,
    hhmmss:tp.hhmmss
   })
  }
  eligible.sort((a,b)=>(b.createdAt-a.createdAt)||((a.submissionId||a.clientRequestId).localeCompare(b.submissionId||b.clientRequestId)))
  const groupCounts=new Map()
  for(const e of eligible){
   const gk=JSON.stringify([e.host,e.pairId,e.kind,e.baseTitle,e.hhmm])
   groupCounts.set(gk,(groupCounts.get(gk)||0)+1)
   e._gk=gk
  }
  const groupSeq=new Map()
  return eligible.map(e=>{
   const collided=(groupCounts.get(e._gk)||0)>1
   const ord=(groupSeq.get(e._gk)||0)+1
   groupSeq.set(e._gk,ord)
   const timeStr=collided?(e.hhmmss||e.hhmm):e.hhmm
   const meta=[e.deviceName,e.kind||'会话',timeStr].filter(Boolean).join(' · ')
   const title=collided?`${e.baseTitle} · #${ord}`:e.baseTitle
   const isConfirmedBound=!!(e.status==='accepted'&&e.threadId&&e.taskStatus!=='verify'&&e.boundStatus!=='pending_bind')
   const isChecking=e.status==='checking'||!!e.checking
   const isProcessing=!!(!isConfirmedBound&&!isChecking&&(e.error==='inFlight'||(e.status==='accepted'&&(!e.threadId||e.boundStatus==='pending_bind'))))
   let badgeText='待核对',badgeTone='warn',actionLine='核对送达 · 只查询这次提交'
   if(isConfirmedBound){
    badgeText='已确认';badgeTone='ok';actionLine='已确认送达 · 回到原会话'
   }else if(isChecking){
    badgeText='核对中…';badgeTone='busy';actionLine='核对送达 · 正在查询这次提交'
   }else if(isProcessing){
    badgeText='处理中';badgeTone='busy';actionLine='核对送达 · 电脑已接收处理中，尚未绑定会话'
   }else if(e.error&&e.error!=='uncertain'){
    actionLine='核对送达 · 暂未确认，只查询这次提交'
   }
   return {
    submissionId:e.submissionId,
    clientRequestId:e.clientRequestId,
    host:e.host,
    pairId:e.pairId,
    kind:e.kind,
    threadId:e.threadId,
    meta,
    title,
    badgeText,
    badgeTone,
    actionLine,
    isChecking,
    isConfirmedBound
   }
  })
 }
 const api={key,restore,visit,prune,editable,sameDraft,pending,matches,metrics,navigation,createNetVerifyTracker,formatVerifyChecks}
 if(typeof module!=='undefined'&&module.exports)module.exports=api
 else root.AgentHubWorkbench=api
})(globalThis)
