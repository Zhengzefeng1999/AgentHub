(function(root,factory){
 const api=factory()
 if(typeof module==='object'&&module&&module.exports)module.exports=api
 root.AgentHubDiag=api
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict'

 const ALLOWED_TRANSPORTS=new Set(['easytier','tunnel','tailscale','unknown'])

 function normalizeTransport(raw){
  const s=String(raw||'').trim().toLowerCase()
  if(s==='easytier'||s==='p2p')return 'easytier'
  if(s==='tunnel'||s==='cloudflare')return 'tunnel'
  if(s==='tailscale')return 'tailscale'
  return 'unknown'
 }

 function transportLabel(raw){
  const t=normalizeTransport(raw)
  if(t==='easytier')return 'EasyTier'
  if(t==='tunnel')return 'Cloudflare'
  if(t==='tailscale')return 'Tailscale'
  return '未知通道'
 }

 function latencyBucket(ms){
  if(!Number.isFinite(ms)||ms<0)return 'unknown'
  if(ms<100)return '<100ms'
  if(ms<300)return '100-300ms'
  if(ms<1000)return '300-1000ms'
  if(ms<=3000)return '1-3s'
  return '>3s'
 }

 function classifyDiagError(errCode,{httpStatus=0,transport='unknown',etPhase='',etReason=''}={}){
  const code=String(errCode||'').trim()
  const t=normalizeTransport(transport)
  const st=Number(httpStatus)||0

  if(code==='noNetwork'){
   return {
    category:'no_network',
    title:'手机网络不可用',
    detail:'手机网络不可用。联网后将重新检查。',
    advice:'请检查 Wi-Fi 或移动网络开关，原有草稿已保留。',
    stopAutoRetry:false,
    isLegacyUnsupported:false
   }
  }
  if(code==='unauthorized'||st===401){
   return {
    category:'unauthorized',
    title:'配对权限已失效',
    detail:'电脑端拒绝了当前配对凭据（401），已停止自动重试，未清除本机凭据。',
    advice:'请在电脑控制台确认是否已撤销配对，或重新扫码配对。',
    stopAutoRetry:true,
    isLegacyUnsupported:false
   }
  }
  if(code==='forbidden'||st===403){
   return {
    category:'forbidden',
    title:'访问被拒绝',
    detail:'当前配对权限不足或被拦截（403），已停止自动重试。',
    advice:'请检查电脑端配对权限与项目访问范围。',
    stopAutoRetry:true,
    isLegacyUnsupported:false
   }
  }
  if(code==='tls'){
   return {
    category:'tls',title:'安全连接中断',
    detail:'TLS 握手或数据传输中断，尚未确认电脑状态。',
    advice:'请检查手机网络，再点「仅重连此电脑」。原配对已保留。',
    stopAutoRetry:false,isLegacyUnsupported:false
   }
  }
  if(code==='certificate'){
   const tunnel=t==='tunnel'
   return {
    category:'certificate',
    title:'证书校验失败',
    detail:(tunnel?'Cloudflare 入口证书未通过手机系统校验。':'无法验证服务证书的有效期或配对指纹。')+'已停止自动重试。',
    advice:tunnel?'请核对手机时间和当前网络，切换网络后重新验证。无需删除配对。':'请核对手机时间和电脑端证书，再点「重新验证证书」。',
    stopAutoRetry:true,
    isLegacyUnsupported:false
   }
  }
  if(code==='unsupported'||st===404){
   return {
    category:'unsupported_old',
    title:'旧版电脑端',
    detail:'此电脑服务端未提供轻量健康检查接口，将按兼容模式继续核对。',
    advice:'可照常使用基础功能，升级电脑端后支持快速分层诊断。',
    stopAutoRetry:false,
    isLegacyUnsupported:true
   }
  }
  if(code==='gatewayError'||(t==='tunnel'&&(st===502||st===503||st===504||(st>=520&&st<=530)))){
   return {
    category:'gateway_error',
    title:`公网入口返回 ${st||'网关错误'}`,
    detail:'已到达公网入口，未确认电脑端服务。',
    advice:'请检查电脑侧 Cloudflare 隧道与 AgentHub 服务，无需更换域名或重新配对。',
    stopAutoRetry:false,
    isLegacyUnsupported:false
   }
  }
  if(code==='etNoNode'||etReason==='etNoNode'){
   return {
    category:'et_no_node',
    title:'EasyTier 发现节点未连通',
    detail:'手机暂未能连上 EasyTier 发现节点，无法确认电脑状态。',
    advice:'请检查手机网络后点「重新检测」。',
    stopAutoRetry:false,
    isLegacyUnsupported:false
   }
  }
  if(code==='etNoComputer'||etReason==='etNoComputer'){
   return {
    category:'et_no_computer',
    title:'节点已连通，未找到电脑',
    detail:'节点已连通，尚未找到这台电脑。',
    advice:'请检查电脑网络以及 AgentHub 是否在运行。',
    stopAutoRetry:false,
    isLegacyUnsupported:false
   }
  }
  if(code==='etUnavailable'||etReason==='etUnavailable'){
   return {
    category:'et_unavailable',
    title:'EasyTier 不可用',
    detail:'当前环境暂不支持内置 EasyTier 通道。',
    advice:'可检查通道设置或改用已授权的 Cloudflare / Tailscale 通道。',
    stopAutoRetry:false,
    isLegacyUnsupported:false
   }
  }
  if(code==='etConnecting'||etPhase==='connecting'||etPhase==='reconnecting'){
   return {
    category:'et_connecting',
    title:'EasyTier 正在建链',
    detail:'正在建立 EasyTier 点对点通道，冷启动可能需要数秒。',
    advice:'请稍候或点「重新检测」刷新建链进度。',
    stopAutoRetry:false,
    isLegacyUnsupported:false
   }
  }
  if(code==='listTimeout'){
   return {
    category:'list_timeout',
    title:'电脑可达，会话列表未就绪',
    detail:'AgentHub 服务已响应，但读取会话列表超时或失败。',
    advice:'可刷新会话列表或展开下方单客户端检测定位卡顿工具。',
    stopAutoRetry:false,
    isLegacyUnsupported:false
   }
  }
  if(code==='dns'){
   return {
    category:'dns',
    title:'域名解析失败',
    detail:'无法解析入口域名，此项未能确认。',
    advice:'请检查手机 DNS 与网络连接后重试。',
    stopAutoRetry:false,
    isLegacyUnsupported:false
   }
  }
  if(code==='timeout'){
   return {
    category:'timeout',
    title:'检测超时，尚未确认',
    detail:'此项未能确认（本次探测超过限时预算）。',
    advice:'请检查网络波动后点「重新检测」或「仅重连此电脑」。',
    stopAutoRetry:false,
    isLegacyUnsupported:false
   }
  }
  return {
   category:code||'unconfirmed',
   title:'此项未能确认',
   detail:'未能收到电脑端响应，无法判断远端是否关机或未登录。',
   advice:'请先确认手机网络正常，再点「重新检测」或「仅重连此电脑」。',
   stopAutoRetry:false,
   isLegacyUnsupported:false
  }
 }

 function createLayer(status='unknown',note='尚未检测',observedMono=0,observedWall=0){
  return {status,note,observedMono,observedWall}
 }

 function createEmptyRecord(host,pairId='',transport='unknown'){
  return {
   host:String(host||''),
   pairId:String(pairId||''),
   transport:normalizeTransport(transport),
   version:'',
   lastSuccessAt:0,
   lastSuccessMono:0,
   lastCheckedAt:0,
   lastCheckedMono:0,
   lastErrorCategory:'',
   latencyMs:null,
   httpStatus:0,
   probeSeq:0,
   network:createLayer('unknown','尚未检测'),
   route:createLayer('unknown','尚未检测'),
   service:createLayer('unknown','尚未检测'),
   auth:createLayer('unknown','尚未检测'),
   list:createLayer('unknown','尚未检测'),
   harness:createLayer('unknown','尚未检测'),
   deepHarnesses:[]
  }
 }

 function createDiagStore({nowWall=()=>Date.now(),nowMono=()=>typeof performance!=='undefined'&&performance.now?performance.now():Date.now()}={}){
  const byHost=new Map()

  function ensure(host,pairId='',transport='unknown'){
   const h=String(host||'').trim()
   if(!h)return null
   let rec=byHost.get(h)
   const pid=String(pairId||'').trim()
   if(rec&&pid&&rec.pairId&&rec.pairId!==pid){
    rec=createEmptyRecord(h,pid,transport)
    byHost.set(h,rec)
   }
   if(!rec){
    rec=createEmptyRecord(h,pid,transport)
    byHost.set(h,rec)
   }else{
    if(pid&&!rec.pairId)rec.pairId=pid
    const nt=normalizeTransport(transport)
    if(nt!=='unknown')rec.transport=nt
   }
   return rec
  }

  function get(host,pairId=''){
   const h=String(host||'').trim()
   const rec=byHost.get(h)
   if(!rec)return null
   if(pairId&&rec.pairId&&rec.pairId!==String(pairId).trim())return null
   return rec
  }

  function beginProbe(host,pairId='',transport='unknown'){
   const rec=ensure(host,pairId,transport)
   if(!rec)return 0
   rec.probeSeq+=1
   return rec.probeSeq
  }

  function isProbeCurrent(host,pairId,seq){
   const rec=get(host,pairId)
   return !!(rec&&rec.probeSeq===seq)
  }

  function recordLayers(host,pairId='',patch={},probeSeq=0){
   const rec=ensure(host,pairId,patch.transport||'unknown')
   if(!rec)return null
   if(probeSeq&&rec.probeSeq!==probeSeq)return null
   const mono=Number(nowMono())||0
   const wall=Number(nowWall())||0
   rec.lastCheckedAt=wall
   rec.lastCheckedMono=mono
   if(patch.transport){
    const nt=normalizeTransport(patch.transport)
    if(nt!=='unknown')rec.transport=nt
   }
   if(typeof patch.version==='string'&&patch.version)rec.version=patch.version
   if(typeof patch.latencyMs==='number'&&Number.isFinite(patch.latencyMs))rec.latencyMs=Math.max(0,Math.round(patch.latencyMs))
   if(typeof patch.httpStatus==='number')rec.httpStatus=patch.httpStatus
   // Sticky auth-failure invariant (computed BEFORE mutating lastErrorCategory!):
   // Neither probe success nor subsequent network/timeout/gateway errors may clear an existing auth/cert failure on the same pair!
   const authLockedFailed=rec.auth.status==='failed'&&(rec.lastErrorCategory==='unauthorized'||rec.lastErrorCategory==='forbidden'||rec.lastErrorCategory==='certificate')
   const keepAuthLocked=authLockedFailed&&patch.allowAuthReset!==true

   if(typeof patch.errorCategory==='string'&&!keepAuthLocked){
    rec.lastErrorCategory=patch.errorCategory
   }

   for(const k of ['network','route','service','auth','list','harness']){
    if(patch[k]&&typeof patch[k]==='object'){
     if(k==='auth'&&keepAuthLocked&&patch[k].status!=='failed'){
      continue
     }
     rec[k]=createLayer(patch[k].status||'unknown',String(patch[k].note||'尚未检测'),mono,wall)
    }
   }
   if(Array.isArray(patch.deepHarnesses)){
    rec.deepHarnesses=patch.deepHarnesses.map(h=>({...h}))
   }
   if(patch.markSuccess&&!keepAuthLocked){
    rec.lastSuccessAt=wall
    rec.lastSuccessMono=mono
    rec.lastErrorCategory=''
   }
   return rec
  }

  function invalidateHost(host,keepPairId=''){
   const h=String(host||'').trim()
   if(!h)return
   const rec=byHost.get(h)
   if(!rec)return
   if(keepPairId&&rec.pairId===String(keepPairId).trim())return
   byHost.delete(h)
  }

  function pruneToActiveHosts(activeHostsByHost){
   if(!activeHostsByHost)return
   for(const [h,rec] of [...byHost.entries()]){
    const dev=activeHostsByHost instanceof Map?activeHostsByHost.get(h):activeHostsByHost[h]
    if(!dev){
     byHost.delete(h)
     continue
    }
    const dp=String(dev.pairId||'').trim()
    if(dp&&rec.pairId&&rec.pairId!==dp){
     byHost.delete(h)
    }
   }
  }

  // Persist ONLY minimal non-sensitive metadata (NO messages, NO projects, NO raw errors, NO domains/IPs/paths!)
  function exportPersisted(){
   const out={}
   for(const [h,rec] of byHost.entries()){
    if(!rec.lastSuccessAt&&!rec.lastErrorCategory&&!rec.version)continue
    out[h]={
     pairId:rec.pairId||'',
     lastSuccessAt:Number(rec.lastSuccessAt)||0,
     transport:ALLOWED_TRANSPORTS.has(rec.transport)?rec.transport:'unknown',
     version:String(rec.version||'').slice(0,24),
     errorCategory:String(rec.lastErrorCategory||'').slice(0,32)
    }
   }
   return out
  }

  // Restored samples carry observedMono=0 so post-restart UI never treats persisted history as fresh live evidence!
  function importPersisted(raw,activeHostsByHost){
   if(!raw||typeof raw!=='object')return 0
   let count=0
   for(const [h,item] of Object.entries(raw)){
    if(!item||typeof item!=='object')continue
    const dev=activeHostsByHost instanceof Map?activeHostsByHost.get(h):(activeHostsByHost?activeHostsByHost[h]:null)
    if(activeHostsByHost&&!dev)continue
    const devPair=String(dev?.pairId||'').trim()
    const itemPair=String(item.pairId||'').trim()
    if(devPair&&itemPair&&devPair!==itemPair)continue
    const rec=ensure(h,devPair||itemPair,item.transport||dev?.mode||'unknown')
    if(!rec)continue
    rec.lastSuccessAt=Number(item.lastSuccessAt)||0
    rec.lastSuccessMono=0
    rec.version=String(item.version||'').slice(0,24)
    rec.lastErrorCategory=String(item.errorCategory||'').slice(0,32)
    count++
   }
   return count
  }

  // Strictly anonymized summary — NEVER includes device name, host id, domain, IP, path, account, or message text!
  function buildAnonymizedSummary(host,{pairId='',appVersion='',advice=''}={}){
   const rec=get(host,pairId)
   const transport=rec?rec.transport:'unknown'
   const cleanStatus=layer=>layer?layer.status:'unknown'
   const harnesses=(rec?.deepHarnesses||[]).map(h=>({
    id:String(h.id||'').slice(0,24),
    available:!!h.available,
    modelStatus:String(h.modelStatus||'unchecked').slice(0,24),
    modelCount:Number(h.modelCount)||0
   }))
   return {
    schema:'agenthub-diag-v2',
    appVersion:String(appVersion||'').slice(0,24),
    serverVersion:rec?.version||'unknown',
    transport,
    latencyBucket:latencyBucket(rec?.latencyMs),
    httpStatus:Number(rec?.httpStatus)||0,
    errorCategory:rec?.lastErrorCategory||'',
    layers:{
     network:cleanStatus(rec?.network),
     route:cleanStatus(rec?.route),
     service:cleanStatus(rec?.service),
     auth:cleanStatus(rec?.auth),
     list:cleanStatus(rec?.list),
     harness:cleanStatus(rec?.harness)
    },
    harnesses,
    advice:String(advice||'').slice(0,160)
   }
  }

  return {
   ensure,
   get,
   beginProbe,
   isProbeCurrent,
   recordLayers,
   invalidateHost,
   pruneToActiveHosts,
   exportPersisted,
   importPersisted,
   buildAnonymizedSummary
  }
 }

 return {
  normalizeTransport,
  transportLabel,
  latencyBucket,
  classifyDiagError,
  createDiagStore
 }
})
