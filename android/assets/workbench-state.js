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
 const api={key,restore,visit,prune,editable,sameDraft,pending,matches,metrics,navigation,createNetVerifyTracker}
 if(typeof module!=='undefined'&&module.exports)module.exports=api
 else root.AgentHubWorkbench=api
})(globalThis)
