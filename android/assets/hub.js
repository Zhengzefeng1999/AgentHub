'use strict'
const by=id=>document.getElementById(id)
const icons={
 refresh:'M20 10a8 8 0 1 0-1 6M20 4v6h-6',
 add:'M5 12h14M12 5v14',
 scan:'M3 9V4h6M15 4h6v5M3 15v5h6M15 20h6v-5M4 12h16',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
 inbox:'M4 4h16v13h-9l-5 4v-4H4ZM8 9h8m-8 4h5',
 folder:'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z',
 up:'M12 19V5M5 12l7-7 7 7',
 upload:'M12 16V4m0 0-4 4m4-4 4 4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2',
 eye:'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Zm10-2.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z',
 copy:'M9 9h10v10H9ZM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
 info:'M12 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20Zm0-10v4m0-8h.01',
 tasks:'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
 pc:'M3 4h18v13H3ZM8 21h8m-4-4v4',
 menu:'M4 6h16M4 12h16M4 18h16',
 close:'M6 6l12 12M18 6L6 18',
 back:'M15 5l-7 7 7 7',
 send:'M5 11l7-7 7 7m-7-7v16',
 stop:'M7 7h10v10H7Z',
 clip:'M21.4 11.1l-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 1 1 5.7 5.7l-9.2 9.2a2 2 0 1 1-2.8-2.8l8.5-8.5',
 chevron:'M6 9l6 6 6-6',
 spark:'M12 3l2.2 6.2L20 12l-5.8 2.8L12 21l-2.2-6.2L4 12l5.8-2.8Z',
 check:'M5 13l4 4L19 7',
 Codex:'M9 5L3 12l6 7M15 5l6 7-6 7M14 9l-4 6',
 Antigravity:'M2 18C9 17 8 5 12 5s3 12 10 13M8 16h8',
 Pi:'M4 8q1-3 5-2h11M10 6L7 19m9-13v10q0 4 4 2'
}
function el(tag,cls,text){
 const e=document.createElement(tag)
 if(cls)e.className=cls
 if(text!=null)e.textContent=text
 return e
}
function icon(name){
 const ns='http://www.w3.org/2000/svg',s=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path')
 s.setAttribute('viewBox','0 0 24 24');p.setAttribute('d',icons[name]||icons.pc)
 for(const [k,v] of Object.entries({fill:'none',stroke:'currentColor','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round'}))p.setAttribute(k,v)
 s.append(p);return s
}
document.querySelectorAll('[data-icon]').forEach(n=>n.prepend(icon(n.dataset.icon)))

const errors={
 upgrade:'请先更新电脑端服务到 0.6.0',
 model:'所选模型或思考强度不可用，请重新选择',
 project:'工作区不可用，请刷新后重选',
 offline:'无法连接电脑，请检查电脑端服务与网络',
 noNetwork:'手机网络不可用。联网后将重新检查。',
 timeout:'连接或读取超时，网络波动请稍后重试',
 dns:'域名解析失败，请检查手机网络连接',
 gatewayError:'已到达公网入口，未确认电脑端服务',
 forbidden:'访问被拒绝，请检查电脑端配对权限与项目范围',
 etNoNode:'无法连接 EasyTier 发现节点，请检查手机网络或稍后重试',
 etNoComputer:'已连上节点，但未找到电脑，请确认电脑端 AgentHub 服务在线',
 etUnavailable:'本机暂不支持内置 EasyTier 通道，请使用 Cloudflare 或 Tailscale 模式',
 checksum:'文件校验未通过，请重试',
 fileChanged:'本地文件内容已变更，请点击「重试」重新上传新文件',
 manifestCorrupted:'电脑端附件清单异常，已保留原文件并中止本次文档复制，请先检查电脑数据目录',
 rateLimited:'配对失败次数过多，请 5 分钟后再试',
 unauthorized:'配对已撤销，请重新连接电脑',
 invalidPair:'配对码无效或已过期，请在电脑端重新生成',
 busy:'该会话正在生成中，请等待本轮结束',
 changed:'会话有新变化，已自动刷新',
 unsupported:'该工具无法接续此记录，请另建会话',
 quota:'该客户端当前已触发额度限制，请稍后重试或切换其他客户端',
 invalid:'消息格式不支持或超出长度限制',
 duplicate:'请勿重复发送相同消息',
 conflict:'同编号请求内容冲突，请重新发送',
 expired:'该审批或附件已过期',
 already_resolved:'该请求已被处理',
 approvalDisabled:'电脑端未开启手机审批，请在电脑面板勾选「允许本配对处理审批」',
 confirmOnDesktop:'审批详情已截断或范围不完整，请回到电脑端核对确认（手机仅可拒绝）',
 interactionDeliveryFailed:'工具拒收了本次回复，未确认生效；已转入任务页「待核实」，请回原会话核对（禁止自动重发）',
 interactionDeliveryUncertain:'回复送达结果未知（超时或连接中断）；已转入任务页「待核实」，禁止自动重发，请先回原会话核对',
 interactionResolving:'该操作正在等待工具确认回写，请稍候，勿重复提交',
 emptyAnswer:'请先选择或输入有效回答，若要放弃请点击「跳过 / 取消」',
 collabDisabled:'电脑端未开启协作任务查看权限，请在电脑面板勾选「允许手机查看本机协作任务摘要」',
 artifactsDisabled:'电脑端未开启交付物读取权限，请在电脑面板勾选「允许手机读取和下载授权交付物」',
 unsupportedArtifactType:'暂不支持该文件类型（首版支持 MD、TXT、PNG、JPEG 与 PDF）',
 redactionRequired:'文本包含敏感信息，已在电脑端阻止发布，请脱敏后重试',
 artifactRevoked:'该交付物已被电脑端撤回，无法继续读取',
 artifactChanged:'交付物内容或版本已变化，请刷新后再重新下载',
 projectOutOfScope:'该交付物不在电脑端允许的项目范围内',
 bindingRequired:'请先在电脑面板为该交付物绑定一个真实任务',
 unknownTask:'目标任务不存在或不属于当前配对',
 watchStartFailed:'无法开启后台关注服务，请检查系统通知与后台运行权限',
 uploadDisabled:'电脑端未开启文件上传，请在电脑面板勾选「允许手机上传图片与文件」',
 attachmentUnsupported:'当前工具不支持所选附件类型，请移除附件或切换工具',
 attachmentNotReady:'附件仍在上传中，请稍候',
 unsupportedFile:'不支持的文件格式（支持常见图片、Markdown/JSON/CSV/HTML/代码、PDF 与 Office 文档）',
 sensitiveFile:'出于安全保护，已屏蔽敏感配置文件或私钥',
 pathDenied:'路径超出当前工作区授权范围',
 notDirectory:'目标路径不是文件夹',
 notFile:'目标路径不是可预览文件',
 fileTooLarge:'文件超出大小限制（单文件 10 MB / 单次合计 25 MB）',
 tooManyFiles:'单条消息最多附加 5 个文件',
 invalidFile:'文件内容校验失败，无法上传',
 imageTooLarge:'图片分辨率过大，请压缩后再试',
 diskFull:'电脑临时目录空间不足，无法上传',
 quotaExceeded:'电脑临时附件配额已满，请稍后再试',
 uncertain:'任务结果待核实，请先核对历史或任务看板，避免重复发送',
 piUnavailable:'Pi Web 服务暂不可用',
 certificate:'证书校验失败，请在电脑页核对连接后重新验证',
 tls:'安全连接中断，请检查网络后重试',
 readonly:'电脑端仅授予只读查看权限',
 missing:'该记录已不存在，请刷新列表',
 failed:'生成未完成，请查看电脑端客户端状态',
 aborted:'当前任务已中止',
 protocol:'本机接口调用失败，请检查客户端登录状态',
 unavailable:'暂时无法读取该客户端数据'
}

const effortNames={
 off:'关闭',none:'无',minimal:'极简',low:'低',medium:'中',high:'高',xhigh:'超高',max:'最大',ultra:'极限'
}
const defaultHarnesses={
 Codex:{id:'Codex',name:'Codex',short:'CX',color:'#1D4ED8',bg:'#EFF6FF',desc:'App Server 直连',supportsModels:true,supportsEffort:true,features:{approvals:'unverified',userInput:'unverified',images:'unverified',files:'unverified',abort:'verified'}},
 Antigravity:{id:'Antigravity',name:'Antigravity',short:'AG',color:'#6D28D9',bg:'#F5F3FF',desc:'ACP 原生直连',supportsModels:true,supportsEffort:true,features:{approvals:'unverified',userInput:'unsupported',images:'unverified',files:'unsupported',abort:'verified'}},
 Pi:{id:'Pi',name:'Pi',short:'Pi',color:'#047857',bg:'#ECFDF5',desc:'Pi Web 实时流',supportsModels:true,supportsEffort:true,features:{approvals:'unverified',userInput:'unverified',images:'unverified',files:'unsupported',abort:'verified'}},
 ClaudeCode:{id:'ClaudeCode',name:'Claude Code',short:'CC',color:'#C2410C',bg:'#FFF7ED',desc:'Stream-JSON 直连',supportsModels:true,supportsEffort:true,features:{approvals:'unsupported',userInput:'unsupported',images:'unsupported',files:'unsupported',abort:'verified'}},
 OpenCode:{id:'OpenCode',name:'OpenCode',short:'OC',color:'#0F766E',bg:'#F0FDFA',desc:'ACP 原生直连',supportsModels:true,supportsEffort:false,features:{approvals:'unverified',userInput:'unsupported',images:'unverified',files:'unsupported',abort:'verified'}},
 DeepSeek:{id:'DeepSeek',name:'DeepSeek',short:'DS',color:'#2563EB',bg:'#EFF6FF',desc:'DSH Headless 流',supportsModels:false,supportsEffort:false,features:{approvals:'unsupported',userInput:'unsupported',images:'unsupported',files:'unsupported',abort:'verified'}}
}
function deviceHarnesses(d){
 if(d?.harnesses?.length)return d.harnesses
 const caps=Array.isArray(d?.capabilities)?d.capabilities:(!Array.isArray(d?.harnesses)&&d?.online?['Codex','Antigravity','Pi']:[])
 return caps.map(id=>defaultHarnesses[id]||{id,name:id,short:id.slice(0,2).toUpperCase(),color:'#1D4ED8',bg:'#EFF6FF',desc:'自定义直连',supportsModels:true,supportsEffort:false})
}
function allKnownHarnesses(){
 const map=new Map()
 for(const d of devices){
  if(machineFilter&&d.host!==machineFilter)continue
  for(const h of deviceHarnesses(d))if(!map.has(h.id))map.set(h.id,h)
  for(const r of d.rows||[])if(r.kind&&!map.has(r.kind))map.set(r.kind,harnessMeta(r.kind,d))
 }
 return [...map.values()]
}
function harnessMeta(id,d){
 if(d){
  const hit=deviceHarnesses(d).find(h=>h.id===id)
  if(hit)return hit
 }
 for(const dev of devices){
  const hit=deviceHarnesses(dev).find(h=>h.id===id)
  if(hit)return hit
 }
 return defaultHarnesses[id]||{id:id||'CLI',name:id||'CLI',short:String(id||'CL').slice(0,2).toUpperCase(),color:'#334155',bg:'#F1F5F9',desc:'自定义直连',supportsModels:false,supportsEffort:false}
}

function genUuid(){
 if(typeof crypto!=='undefined'&&crypto.getRandomValues){
  const b=new Uint8Array(16);crypto.getRandomValues(b)
  b[6]=(b[6]&0x0f)|0x40;b[8]=(b[8]&0x3f)|0x80
  const h=[...b].map(x=>x.toString(16).padStart(2,'0')).join('')
  return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`
 }
 return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{
  const r=Math.random()*16|0
  return (c==='x'?r:(r&0x3|0x8)).toString(16)
 })
}
function genReqId(){return genUuid()}
function fmtSize(bytes){
 if(!bytes||bytes<1024)return (bytes||0)+' B'
 if(bytes<1024*1024)return (bytes/1024).toFixed(0)+' KB'
 return (bytes/(1024*1024)).toFixed(1)+' MB'
}

let seq=0,viewSeq=0,pending=new Map(),toastTimer,confirmFn=null,active=true,view='connect'
let devices=[],selected=null,filter='',machineFilter='',taskMachineFilter='',taskScopeFilter='all',viewFilter='all',inboxGroupMode='project',limit=60,prev='inbox',lastHomeTab='inbox',pairing=false,drawerOpen=false
let activeStream=null,retryTimer
let taskStreams=new Map() // streamId -> host
let sheetClose=null,activeSheetToken=0,activeInteractionSheet=null,collapsedInteraction=null
let collapsedProjectGroups=new Set()
let netPillTimer=null,netPillDelayTimer=null,netPillState='idle'
let appMeta={versionName:'0.20.0',versionCode:57,canInstall:true,hasCachedApk:false,notifGranted:true,watching:false}
let watchState={watching:false,notifGranted:true,stopReason:''}
let otaState={checking:false,downloading:false,pct:0,needPermission:false,available:null}
let prefs={theme:'auto',sessions:{},watchedCollabs:{},persistDraftsEncrypted:false,inboxGroupMode:'project',compactRail:true,showInlineStats:false,slimV19:true,diagSummary:{}}
let lastNetworkAvailable=true
const diagMod=window.AgentHubDiag||null
const diagStore=diagMod?diagMod.createDiagStore():null
const activeHealthProbes=new Map() // host -> { seq, pairId, promise }
let diagSummarySaveTimer=null
function normTransport(dOrRaw){
 const raw=typeof dOrRaw==='string'?dOrRaw:(dOrRaw?.transport||dOrRaw?.mode||dOrRaw?.conn?.route||'unknown')
 return diagMod?diagMod.normalizeTransport(raw):(raw==='easytier'||raw==='tunnel'||raw==='tailscale'?raw:'unknown')
}
function transportName(dOrRaw){
 const t=normTransport(dOrRaw)
 return diagMod?diagMod.transportLabel(t):(t==='easytier'?'EasyTier':t==='tunnel'?'Cloudflare':t==='tailscale'?'Tailscale':'未知通道')
}
function scheduleSaveDiagSummary(){
 if(!diagStore)return
 clearTimeout(diagSummarySaveTimer)
 diagSummarySaveTimer=setTimeout(()=>{
  diagSummarySaveTimer=null
  prefs.diagSummary=diagStore.exportPersisted()
  savePrefs()
 },300)
}
let compactSearchExpanded=false
let collabRefreshTimer=null
let doneVisibleCount=25,boardStatus=''
let boardExpanded=false,returnBoard=null,restoreBoardTop=null
let imeComposing=false
let fileReqSeq=0,fileViewSeq=0
const fileState={
 host:'',roots:[],rootId:'',rootName:'',path:'',parentPath:'',hasParent:false,
 entries:[],showHidden:false,filter:'',loading:false,error:'',
 uploadAllowed:false,controlAllowed:false,preferredRootId:'',preferredWorkspace:'',loadedHost:''
}
const fileViewerState={
 open:false,host:'',pairId:'',hostName:'',rootId:'',rootName:'',relPath:'',name:'',ext:'',kind:'',
 content:'',dataUrl:'',size:0,truncated:false,tooLarge:false,mode:'preview',loading:false,error:''
}

// === 0.7.5 / 0.7.7 STATE MANAGERS (DraftManager, UploadManager, MessageQueue) ===
const draftMgr=window.AgentHubDrafts.createDraftManager()
const uploadMgr=window.AgentHubUploads.createUploadManager()
const msgQueue=window.AgentHubQueue.createMessageQueue()
const nativeQueueMgr=window.AgentHubNativeQueue.createNativeQueueManager()
// Pending Pi intents belong to the draft, not to the current WebView chat object.
const piPending=new Map()
function pendingPiDraft(s){
 if(s?.r?.kind!=='Pi')return false
 for(const v of piPending.values()){
  if(v.host===s.d.host&&v.pairId===(s.d.pairId||'')&&v.threadId===s.r.id&&
    (v.sending||v.text===String(currentDraft(s)?.text||'').trim()))return true
 }
 return false
}
function restorePiIntents(enc,hosts){
 for(const v of Array.isArray(enc.piPending)?enc.piPending:[]){
  if(!v?.cid||!hosts.has(v.host)||v.pairId!==(hosts.get(v.host).pairId||'')||piPending.has(v.cid))continue
  piPending.set(v.cid,{...v,sending:false})
  nativeQueueMgr.recordEnqueued({...v,kind:'Pi',queueItemId:'pending_'+v.cid,clientRequestId:v.cid,status:'verify'})
 }
}
function finishPiIntent(cid,accepted){
 const v=piPending.get(cid)
 if(!v)return
 piPending.delete(cid)
 const d=draftMgr.get(v.draftId)
 if(accepted&&d&&d.editVersion===v.version&&String(d.text||'').trim()===v.text){
  const chat=selected?.draftId===v.draftId?selected:null
  clearFollowUpDraft(chat||{},v.draftId,v.text)
 }
 schedulePersistEncryptedDrafts()
 if(selected?.draftId===v.draftId)paintState(selected)
}
let encDraftSaveTimer=null
let encWriteVersion=0
let encSaveState='idle' // 'idle' | 'saving' | 'saved' | 'failed'
let encLoadCorrupt=false
let encPersistChain=Promise.resolve({ok:true})

function buildEncryptedDraftPayload(ver){
 // D4 (0.7.9): Build payload from LIVE state right before writing so concurrent edits are NEVER overwritten by stale closures!
 const pendingSubs=msgQueue.listAll()
 const keepDraftIds=new Set()
 const keepFormIds=new Set()
 for(const sub of pendingSubs){
  if(sub.followUpDraftId)keepDraftIds.add(sub.followUpDraftId)
  if(sub.formId)keepFormIds.add(sub.formId)
 }
 return {
  schemaVersion:2,
  version:ver,
  writeVersion:ver,
  drafts:draftMgr.exportSnapshot({keepDraftIds,keepFormIds}),
  piPending:[...piPending.values()],
  queue:msgQueue.exportVerifySnapshot()
 }
}

async function runEncryptedWriteOnce(){
 if(!prefs.persistDraftsEncrypted)return {ok:true,skipped:true}
 if(encLoadCorrupt)return {ok:false,error:'decrypt_failed'}
 for(let attempt=0;attempt<2;attempt++){
  const ver=++encWriteVersion
  const payload=buildEncryptedDraftPayload(ver)
  try{
   const res=await call('saveEncryptedDrafts',payload)
   if(res&&Number(res.writeGen)>encWriteVersion)encWriteVersion=Number(res.writeGen)
   if(res&&res.ok===false&&res.error==='stale_write'&&attempt===0){
    // D4 (0.7.9): Re-read latest live drafts & retry ONCE with calibrated writeGen!
    continue
   }
   // 710-D4b: STRICTLY require explicit res.ok === true — NEVER accept empty/missing ok responses!
   if(!res||res.ok!==true||res.error){
    encSaveState='failed'
    renderEncDraftToggle()
    return {ok:false,error:res?.error||'save_failed'}
   }
   encSaveState='saved'
   renderEncDraftToggle()
   return {ok:true,version:ver}
  }catch(e){
   encSaveState='failed'
   renderEncDraftToggle()
   return {ok:false,error:String(e?.message||'save_failed')}
  }
 }
 encSaveState='failed'
 renderEncDraftToggle()
 return {ok:false,error:'stale_write'}
}

function persistEncryptedDraftsNow(){
 if(!prefs.persistDraftsEncrypted)return Promise.resolve({ok:true,skipped:true})
 if(encLoadCorrupt)return Promise.resolve({ok:false,error:'decrypt_failed'})
 clearTimeout(encDraftSaveTimer);encDraftSaveTimer=null
 const run=()=>runEncryptedWriteOnce()
 encPersistChain=encPersistChain.then(run,run)
 return encPersistChain
}

function schedulePersistEncryptedDrafts(){
 if(!prefs.persistDraftsEncrypted)return
 clearTimeout(encDraftSaveTimer)
 encDraftSaveTimer=setTimeout(()=>{
  encDraftSaveTimer=null
  persistEncryptedDraftsNow().catch(()=>{})
 },250)
}
draftMgr.subscribe(()=>schedulePersistEncryptedDrafts())
msgQueue.subscribe(()=>{
 schedulePersistEncryptedDrafts()
 if(view==='chat'&&selected){
  if(selected.new)renderNewFormSubmissions(selected)
  else if(!selected.streaming)renderMessages(selected)
  paintState(selected)
 }
})
uploadMgr.subscribe(({record})=>{
 if(!record)return
 if(view==='chat'&&selected){
  const cur=currentDraft(selected)
  if(cur&&cur.attachmentIds.includes(record.attId)){
   renderAttachments(selected)
   paintState(selected)
  }
 }
})

function call(op,args={}){
 return new Promise(resolve=>{
  const id=++seq
  pending.set(id,resolve)
  Hub.invoke(id,op,JSON.stringify(args))
 })
}
window.reply=(id,v)=>{
 if(pending.has(id)){
  const cb=pending.get(id);pending.delete(id)
  try{cb(JSON.parse(v))}catch{cb({error:'offline'})}
 }
}
window.notice=text=>{
 clearTimeout(toastTimer)
 const t=by('toast')
 t.hidden=false;t.textContent=text
 toastTimer=setTimeout(()=>t.hidden=true,3200)
}
window.updateProgress=pct=>{otaState.pct=Number(pct)||0;renderOta()}
function ask(title,detail,action,fn){
 by('question').textContent=title;by('detail').textContent=detail;by('confirm').textContent=action
 by('veil').hidden=false;confirmFn=fn
}
by('confirm').onclick=()=>{const f=confirmFn;confirmFn=null;by('veil').hidden=true;if(f)f()}
by('cancel').onclick=()=>{confirmFn=null;by('veil').hidden=true}

// === THEME & LOCAL PREFS (P1 + 710-D4a/D4b) ===
// 0.17 — the device list is authoritative. The local index carries no content.
const work=window.AgentHubWorkbench
const workNav=work.navigation()
const netVerify=work.createNetVerifyTracker()
const readingMod=window.AgentHubReading||null
const readingStore=readingMod?readingMod.createReadingPositionStore({maxEntries:20}):null
const inflightCheckKeys=new Set()
let visits=[],workSheet=null,workTimer=0,checkPickerScope=null
const workDevice=t=>devices.find(d=>d.host===t.host&&t.pairId&&t.pairId===d.pairId&&!d.authError)
const workOnline=d=>!!d?.online&&!d.authError&&!d.connUncertain
const workRow=(d,t)=>d.rows.find(r=>r.id===t.threadId&&r.kind===t.kind)
const workArchived=t=>{
 const m=getSessionMeta(t.host,t.threadId)
 return m.archived||m.hidden
}
function currentReadingScope(s){
 if(!s||s.new||!s.d||!s.r?.id)return null
 return {
  host:s.d.host,
  pairId:s.openPair||s.d.pairId||'',
  kind:s.r.kind||'',
  threadId:s.r.id,
  projectId:s.r.projectId||s.history?.projectId||'',
  rootId:s.r.rootId||s.history?.rootId||''
 }
}
function deviceSupportsReading(d){
 return !!(d&&d.apiVersion>=2&&d.serverFeatures?.readingPositionV1===true)
}
function getEligibleReadingBookmark(d,t){
 if(!readingStore||!d||!t||prefs.workbench?.disabled||d.authError)return null
 if(!t.pairId||d.pairId!==t.pairId||workArchived(t))return null
 if(!deviceSupportsReading(d))return null
 return readingStore.get(t)
}
function withProgrammaticScroll(s,fn){
 if(s)s.programmaticScrollDepth=(s.programmaticScrollDepth||0)+1
 try{return fn()}
 finally{
  if(s)setTimeout(()=>{if(s.programmaticScrollDepth>0)s.programmaticScrollDepth--},0)
 }
}
function sampleCharOffsetAtY(blockEl,refY){
 if(!blockEl||!document.createTreeWalker||!document.createRange)return 0
 const tw=document.createTreeWalker(blockEl,NodeFilter.SHOW_TEXT)
 const segs=[]
 let total=0,n
 while((n=tw.nextNode())){
  const len=n.nodeValue?n.nodeValue.length:0
  if(len>0){segs.push({node:n,start:total,len});total+=len}
 }
 if(!total)return 0
 const range=document.createRange()
 const rectAt=pos=>{
  const p=Math.max(0,Math.min(total-1,pos))
  let lo=0,hi=segs.length-1
  while(lo<hi){
   const mid=(lo+hi+1)>>1
   if(segs[mid].start<=p)lo=mid;else hi=mid-1
  }
  const seg=segs[lo],off=p-seg.start
  try{
   range.setStart(seg.node,off)
   range.setEnd(seg.node,Math.min(seg.len,off+1))
   const r=range.getBoundingClientRect()
   return (r&&(r.height>0||r.width>0))?r:null
  }catch{return null}
 }
 let lo=0,hi=total-1,best=0
 while(lo<=hi){
  const mid=(lo+hi)>>1
  const r=rectAt(mid)
  if(!r){lo=mid+1;continue}
  if(r.bottom<refY){best=mid;lo=mid+1}
  else{best=mid;hi=mid-1}
 }
 return best
}
function measureBlockTargetY(blockEl,entry){
 if(!blockEl)return 0
 const fallbackTop=blockEl.getBoundingClientRect().top
 if(entry.blockKind==='table'&&Number.isInteger(entry.lineIndex)&&entry.lineIndex>=0){
  const tr=blockEl.querySelector(`tr[data-table-row="${entry.lineIndex}"]`)
  if(tr){
   const r=tr.getBoundingClientRect()
   if(r&&(r.height>0||r.width>0))return r.top
  }
  return fallbackTop
 }
 if(entry.blockKind==='code'&&Number.isInteger(entry.lineIndex)&&entry.lineIndex>=0){
  const pre=blockEl.querySelector('pre.codePre')
  if(pre){
   const lineCount=(pre.textContent||'').split('\n').length
   if(entry.lineIndex<lineCount){
    const cs=getComputedStyle(pre)
    const lh=parseFloat(cs.lineHeight)||(parseFloat(cs.fontSize)*1.5)||19.5
    return pre.getBoundingClientRect().top+entry.lineIndex*lh
   }
  }
  return fallbackTop
 }
 if(Number.isInteger(entry.charOffset)&&entry.charOffset>0&&document.createTreeWalker&&document.createRange){
  const tw=document.createTreeWalker(blockEl,NodeFilter.SHOW_TEXT)
  let acc=0,n
  while((n=tw.nextNode())){
   const len=n.nodeValue?n.nodeValue.length:0
   if(entry.charOffset<acc+len){
    const off=entry.charOffset-acc
    try{
     const range=document.createRange()
     range.setStart(n,off)
     range.setEnd(n,Math.min(len,off+1))
     const r=range.getBoundingClientRect()
     if(r&&(r.height>0||r.width>0))return r.top
    }catch{}
    break
   }
   acc+=len
  }
 }
 return fallbackTop
}
function sampleCurrentReadingPosition(s){
 if(!readingStore||!readingMod||!s||s.new||s!==selected||view!=='chat')return
 clearTimeout(s.readSampleTimer);s.readSampleTimer=null
 s.hasUnsampledUserScroll=false
 s.userScrollIntent=false
 if(prefs.workbench?.disabled||!workOnline(s.d)||!devices.includes(s.d))return
 if(!s.openPair||s.openPair!==s.d.pairId||s.kindUnconfirmed||!s.r?.id||!s.r?.kind)return
 if(!deviceSupportsReading(s.d))return
 const scope=currentReadingScope(s)
 if(!scope||workArchived(scope))return
 const box=by('messages')
 if(!box||box.clientHeight<=0)return
 const th=readingMod.THRESHOLDS
 const dist=box.scrollHeight-box.scrollTop-box.clientHeight
 if(!s.contextWindow){
  if(dist<=th.clearDistPx){
   readingStore.clearScope(scope)
   if(s.readingJump?.active){s.readingJump=null;renderContextJumpBanner(s)}
   scheduleWorkUpdate()
   return
  }
  if(dist<=th.establishDistPx)return
 }
 const tok=readingStore.beginSample(scope)
 if(!tok.ok)return
 const boxRect=box.getBoundingClientRect()
 const refY=boxRect.top+box.clientHeight*th.refLineRatio
 const wraps=[...box.querySelectorAll('.msgWrap[data-read-ref]')]
 let chosen=null,bestDist=Infinity
 for(const w of wraps){
  const r=w.getBoundingClientRect()
  if(r.bottom<=boxRect.top+4||r.top>=boxRect.bottom-4)continue
  if(r.top<=refY&&r.bottom>=refY){chosen=w;bestDist=0;break}
  const d=Math.min(Math.abs(r.top-refY),Math.abs(r.bottom-refY))
  if(d<bestDist){bestDist=d;chosen=w}
 }
 if(!chosen)return
 const ref=chosen.dataset.readRef||'',mode=chosen.dataset.readMode||''
 if(!readingMod.isValidRef(mode,ref))return
 let blockIndex=-1,blockKind='',charOffset=0,lineIndex=-1
 const md=chosen.querySelector('.md')
 if(md){
  const blocks=[...md.querySelectorAll('[data-read-block]')]
  let blk=null,bDist=Infinity
  for(const b of blocks){
   const br=b.getBoundingClientRect()
   if(br.bottom<=boxRect.top+2||br.top>=boxRect.bottom-2)continue
   if(br.top<=refY&&br.bottom>=refY){blk=b;bDist=0;break}
   const d=Math.min(Math.abs(br.top-refY),Math.abs(br.bottom-refY))
   if(d<bDist){bDist=d;blk=b}
  }
  if(blk){
   blockIndex=Number(blk.dataset.readBlock)
   blockKind=blk.dataset.blockKind||''
   if(blockKind==='code'){
    const pre=blk.querySelector('pre.codePre')
    if(pre){
     const pr=pre.getBoundingClientRect()
     const cs=getComputedStyle(pre)
     const lh=parseFloat(cs.lineHeight)||(parseFloat(cs.fontSize)*1.5)||19.5
     const maxLn=Math.max(0,(pre.textContent||'').split('\n').length-1)
     lineIndex=Math.max(0,Math.min(maxLn,Math.floor((refY-pr.top)/lh)))
    }
   }else if(blockKind==='table'){
    const trs=[...blk.querySelectorAll('tr[data-table-row]')]
    let bestTr=null,tDist=Infinity
    for(const tr of trs){
     const rr=tr.getBoundingClientRect()
     if(rr.top<=refY&&rr.bottom>=refY){bestTr=tr;tDist=0;break}
     const d=Math.min(Math.abs(rr.top-refY),Math.abs(rr.bottom-refY))
     if(d<tDist){tDist=d;bestTr=tr}
    }
    if(bestTr)lineIndex=Number(bestTr.dataset.tableRow)
   }else if(blk.getBoundingClientRect().height>72){
    charOffset=sampleCharOffsetAtY(blk,refY)
   }
  }
 }
 const res=readingStore.save({
  ...scope,mode,ref,blockIndex,blockKind,charOffset,lineIndex,
  rendererVersion:readingMod.RENDERER_VERSION
 },tok)
 if(res.saved)scheduleWorkUpdate()
}
function flushReadingPositionBeforeLeave(s){
 if(!s)return
 clearTimeout(s.readSampleTimer);s.readSampleTimer=null
 if(s.readingCompTimer){clearTimeout(s.readingCompTimer);s.readingCompTimer=null}
 if(!s.new&&s===selected&&view==='chat'&&s.userScrollIntent&&s.hasUnsampledUserScroll){
  sampleCurrentReadingPosition(s)
 }
}
function saveVisits(){
 prefs.workbench={v:1,hideStats:!!prefs.workbench?.hideStats,disabled:!!prefs.workbench?.disabled,rows:prefs.workbench?.disabled?[]:visits}
 return savePrefs().then(r=>{if(r?.ok===false||r?.error)notice('最近访问设置尚未保存')})
}
function pruneVisits(){
 const next=work.prune(visits,devices)
 if(next.length!==visits.length){visits=next;saveVisits()}
 readingStore?.prune(devices,{visits,disabled:!!prefs.workbench?.disabled,isArchived:workArchived})
}
function noteVisit(s){
 if(s.visitRecorded||s!==selected||view!=='chat'||!workOnline(s.d)||!devices.includes(s.d)||
    !s.openPair||s.openPair!==s.d.pairId||s.kindUnconfirmed||!s.r.id||!s.r.kind)return
 s.visitRecorded=true
 const t={host:s.d.host,pairId:s.openPair,kind:s.r.kind,threadId:s.r.id}
 if(workArchived(t))return
 visits=work.visit(visits,t)
 readingStore?.prune(devices,{visits,disabled:!!prefs.workbench?.disabled,isArchived:workArchived})
 if(!prefs.workbench?.disabled)saveVisits()
 updateWorkStrip()
}
function previousVisit(){
 if(view!=='chat'||!selected)return null
 return visits.find(t=>{
  if(t.host===selected.d.host&&t.threadId===selected.r.id&&t.kind===selected.r.kind)return false
  const d=workDevice(t)
  return workOnline(d)&&!workArchived(t)&&workRow(d,t)
 })
}
function workDrafts(){
 return draftMgr.listAll().filter(x=>work.editable(x)&&workDevice(x)&&draftMgr.getByScope(x)?.draftId===x.draftId)
  .map(({host,pairId,kind,threadId,scopeType,projectId,formId,draftId,updatedAt,attachmentIds,quotes})=>
   ({host,pairId,kind,threadId,scopeType,projectId,formId,draftId,updatedAt,attachments:attachmentIds?.length||0,hasQuotes:!!quotes?.length}))
  .sort((a,b)=>b.updatedAt-a.updatedAt||a.draftId.localeCompare(b.draftId))
}
function updateWorkStrip(){
 checkPickerScope?.()
 const open=by('workOpen'),prev=by('workPrevious')
 if(!open||!prev)return
 const hasPrev=!!previousVisit()
 const hasRecent=!prefs.workbench?.disabled&&visits.some(t=>workDevice(t)&&!workArchived(t))
 const hasNativeChecks=[...localVerifyOps.values()].some(op=>op?.pairId&&workDevice(op))
 const hasChecks=bootReady&&(msgQueue.listAll().some(s=>work.pending(s)&&workDevice(s))||hasNativeChecks)
 prev.hidden=!hasPrev
 const count=bootReady&&!encLoadCorrupt?workDrafts().length:0
 by('workCount').textContent=count?'草稿 '+count:(hasChecks?'待核对':(encLoadCorrupt?'草稿异常':''))
 // 0.19.0: Only occupy vertical space when there is an active draft, recent visit, previous session, pending delivery check, or corrupt-storage alert!
 open.hidden=(count===0&&!hasPrev&&!hasRecent&&!hasChecks&&!encLoadCorrupt)
 if(workSheet)workSheet()
}
function scheduleWorkUpdate(){
 clearTimeout(workTimer)
 workTimer=setTimeout(updateWorkStrip,120)
}
function draftStillHere(t){
 const cur=draftMgr.get(t.draftId)
 return work.sameDraft(t,cur)&&work.editable(cur)&&draftMgr.getByScope(cur)?.draftId===cur.draftId
}
async function resumeExistingDraft(d,t,valid){
 if(!d.control||!availableKinds(d).some(h=>h.id===t.kind)){
  notice('此电脑或客户端暂不可新建，草稿已保留');return
 }
 const res=await call('options',{host:d.host,kind:t.kind,part:'projects'})
 if(!valid())return
 if(res.error||!Array.isArray(res.projects)||!d.control||!availableKinds(d).some(h=>h.id===t.kind)||
    !draftStillHere(t)||!t.formId||(res.pairId&&res.pairId!==t.pairId)){
  notice('工作区或草稿状态已变化，请重新查看');return
 }
 const project=t.scopeType==='new_project'?res.projects.find(p=>p.id===t.projectId):null
 if(!project&&t.scopeType!=='new_unbound'){notice('原工作区暂不可用，草稿已保留');return}
 saveWorkEditor()
 if(!draftStillHere(t))return
 const s={new:true,d,r:{kind:t.kind,direct:true},draftId:t.draftId,formId:t.formId,
  loading:false,projects:res.projects,project,modelObj:null,effort:'',defaultLevels:[]}
 // Do not invoke openNewForm: it may allocate a new record or select a remembered project.
 prepareChat(s)
 syncComposerFromDraft(s,{restoreSelection:true})
 renderDeviceCards(s);renderKindCards(s);updateProjectCard(s);renderDraftBackupBar(s);paintState(s)
}
async function resolveWorkbenchTarget(t,opts={}){
 const current=workNav.begin(),token=activeSheetToken,d=workDevice(t),viewAtClick=selected
 const valid=()=>current()&&token===activeSheetToken&&viewAtClick===selected&&workDevice(t)===d&&workOnline(d)
 if(!d){notice('配对已变化，请重新查看');return}
 if(!workOnline(d)){openDeviceDiagnosticsSheet(d);return}
 if(t.draftId){
  if(!draftStillHere(t)){notice('草稿已变化，请重新查看');return}
  if(t.scopeType!=='thread')return resumeExistingDraft(d,t,valid)
 }
 if(!t.draftId&&workArchived(t))return
 let r=workRow(d,t)
 if(!r){
  // A filtered or paginated inbox is not proof of deletion. Do one scoped read only.
  const result=await call('list',{host:t.host,kind:t.kind,ids:[t.threadId],limit:1})
  if(!valid())return
  if(result.error==='unauthorized'||result.error==='certificate'){markDeviceAuthError(d,result.error);return}
  if(!result.error&&result.pairId===t.pairId)
   r=result.rows?.find(x=>x.id===t.threadId&&x.kind===t.kind)
 }
 if(!valid()||(t.draftId?!draftStillHere(t):workArchived(t)))return
 if(!r||(t.projectId&&r.projectId!==t.projectId)||(t.rootId&&r.rootId!==t.rootId)){
  openSheet({title:'暂未找到原会话',renderItems(box){
   box.textContent=''
   const b=el('button','sheetOption','查看此电脑的会话')
   b.onclick=()=>{
    if(workDevice(t)!==d)return
    show('inbox');machineFilter=d.host;by('search').value='';filter='';viewFilter='all';reset()
   }
   box.append(b)
  }})
  return
 }
 const resumeEntry=opts.resumeReading&&!t.draftId
  ?getEligibleReadingBookmark(d,{...t,projectId:r.projectId||t.projectId||'',rootId:r.rootId||t.rootId||''})
  :null
 openChat(d,r,resumeEntry?{resumeReading:resumeEntry}:{})
 if(t.draftId)syncComposerFromDraft(selected,{restoreSelection:true})
}
function saveWorkEditor(){
 if(!selected)return
 const d=currentDraft(selected),ta=by('message')
 if(d&&ta&&d.text===ta.value&&d.selStart===ta.selectionStart&&d.selEnd===ta.selectionEnd)return
 saveChatDraft(selected)
}
function openWorkbench(tab='recent'){
 saveWorkEditor()
 let expanded=false,project=null,draw
 const trackedVerifyIds=new Set()
 const resolvedNativeChecks=new Map()
 const manage=()=>openSheet({title:'管理最近访问',renderItems(box){
  box.textContent=''
  const toggle=el('button','sheetOption',prefs.workbench?.disabled?'开启本机最近记录':'关闭记录并清除已保存的访问')
  toggle.onclick=()=>{
   visits=[]
   prefs.workbench={...prefs.workbench,v:1,disabled:!prefs.workbench?.disabled,rows:[]}
   readingStore?.setDisabled(!!prefs.workbench.disabled)
   saveVisits();updateWorkStrip();openWorkbench()
  }
  const clear=el('button','sheetOption','清空最近访问，保留草稿和收藏')
  clear.onclick=()=>{visits=[];readingStore?.clearAll();saveVisits();updateWorkStrip();openWorkbench()}
  const stats=el('button','sheetOption',prefs.workbench?.hideStats?'显示模型表现入口':'隐藏模型表现入口')
  stats.onclick=()=>{
   prefs.workbench={...prefs.workbench,hideStats:!prefs.workbench?.hideStats}
   for(const d of devices)pickerStats.delete(d)
   saveVisits();openWorkbench()
  }
  box.append(toggle,clear,el('p','statsHint','关闭后只在本次运行中保留访问顺序。不会删除电脑端会话。'),stats)
 }})
 openSheet({title:'继续工作',actionText:'管理',onAction:manage,onClose:()=>{workSheet=null;workNav.cancel()},renderItems(box){
  box.textContent=''
  const tabs=el('div','workTabs'),list=el('div','workList')
  box.append(tabs,list)
  function item(title,meta,line,fn,{badgeText='',badgeTone='',disabled=false,container=list}={}){
   const b=el('button','workItem')
   b.type='button'
   b.disabled=!!disabled
   if(badgeText){
    const head=el('div','workItemHead')
    head.append(el('small','',meta),el('span','workItemBadge'+(badgeTone?' '+badgeTone:''),badgeText))
    b.append(head,el('strong','',title),el('small','',line))
   }else{
    b.append(el('small','',meta),el('strong','',title),el('small','',line))
   }
   b.onclick=fn
   container.append(b)
   return b
  }
  function thread(t,d,r,extra=''){
   const online=workOnline(d),label=online?(r?displayTitle(d,r):'点按查找原会话'):'连接恢复后可继续'
   const bm=getEligibleReadingBookmark(d,{...t,projectId:r?.projectId||t.projectId||'',rootId:r?.rootId||t.rootId||''})
   const sub=online?[r?.workspace,bm?'上次读到正文':'',extra,!d.control||r?.direct===false?'只读':''].filter(Boolean).join(' · '):'离线 · 查看诊断'
   if(!bm){
    item(label||'原会话',d.name+' · '+t.kind,sub,()=>resolveWorkbenchTarget(t))
    return
   }
   const rowWrap=el('div','workItemRow hasResume')
   item(label||'原会话',d.name+' · '+t.kind,sub,()=>resolveWorkbenchTarget(t),{container:rowWrap})
   const resumeBtn=el('button','workResumeBtn','继续阅读')
   resumeBtn.type='button'
   resumeBtn.setAttribute('aria-label','继续阅读 '+(label||'原会话'))
   resumeBtn.onclick=()=>resolveWorkbenchTarget(t,{resumeReading:true})
   rowWrap.append(resumeBtn)
   list.append(rowWrap)
  }
  draw=()=>{
   const drafts=workDrafts()
   const allSubs=msgQueue.listAll()
   const seenReqKeys=new Set()
   const rawChecks=[]
   for(const s of allSubs){
    if(!workDevice(s))continue
    const isPending=work.pending(s)
    if(isPending&&s.submissionId)trackedVerifyIds.add(s.submissionId)
    const keepResolved=s.submissionId&&trackedVerifyIds.has(s.submissionId)&&s.status==='accepted'&&!!(s.boundThreadId||s.threadId)
    if(isPending||keepResolved){
     const rk=s.host+'|'+s.clientRequestId
     seenReqKeys.add(rk)
     rawChecks.push({...s,checking:inflightCheckKeys.has(rk)})
    }
   }
   // Include native pending_ops ONLY when they carry authoritative pairId matching workDevice (never guess by computer name!)
   for(const [rk,opItem] of localVerifyOps.entries()){
    if(seenReqKeys.has(rk)||!opItem?.pairId)continue
    if(!workDevice(opItem))continue
    seenReqKeys.add(rk)
    rawChecks.push({
     submissionId:'',
     clientRequestId:opItem.clientRequestId,
     host:opItem.host,
     pairId:opItem.pairId,
     kind:opItem.kind||'',
     op:opItem.op||'send',
     threadId:opItem.threadId||'',
     boundThreadId:opItem.threadId||'',
     createdAt:opItem.at||0,
     status:'verify',
     boundStatus:opItem.op==='create'?'unbound':'bound',
     taskStatus:'',
     error:opItem.error||'uncertain',
     checking:inflightCheckKeys.has(rk)
    })
   }
   for(const [rk,resItem] of resolvedNativeChecks.entries()){
    if(seenReqKeys.has(rk)||!resItem?.pairId)continue
    if(!workDevice(resItem))continue
    seenReqKeys.add(rk)
    rawChecks.push({...resItem,checking:false})
   }
   const checks=work.formatVerifyChecks(rawChecks,{
    resolveDevice:workDevice,
    resolveTitle:(d,tid,kind)=>{
     const r=workRow(d,{threadId:tid,kind})||(d.rows||[]).find(x=>x.id===tid&&(!kind||x.kind===kind))
     return r?displayTitle(d,r):''
    }
   })
   const activeCheckCount=checks.filter(c=>!c.isConfirmedBound).length
   const ready=bootReady&&!encLoadCorrupt
   tabs.textContent='';list.textContent=''
   for(const [id,name] of [['recent','最近访问'],['drafts','草稿'+(ready?' '+drafts.length:'')+(activeCheckCount?' · 待核对':'')],['projects','最近项目']]){
    const b=el('button','',name)
    b.setAttribute('aria-pressed',String(id===tab))
    b.onclick=()=>{workNav.cancel();tab=id;project=null;expanded=false;draw();box.scrollTop=0}
    tabs.append(b)
   }
   if(tab==='drafts'){
    const msg=!bootReady?'正在恢复草稿…':encLoadCorrupt?'读取失败，已保留加密文件':!prefs.persistDraftsEncrypted?'草稿仅本次运行保留':encSaveState==='failed'?'尚未保存，请重试加密保存':encSaveState==='saving'?'正在加密保存…':'已开启本机加密保存'
    list.append(el('p','statsHint',msg))
    for(const c of checks){
     const d=workDevice(c)
     item(c.title,c.meta,c.actionLine,()=>{
      const liveDev=workDevice(c)
      if(!liveDev||!workOnline(liveDev))return notice('请核对当前连接与提交状态')
      if(c.isConfirmedBound&&c.threadId){
       return resolveWorkbenchTarget({host:c.host,pairId:c.pairId,kind:c.kind,threadId:c.threadId})
      }
      if(!c.submissionId){
       return checkNativePendingOpNow(c,{resolvedNativeChecks})
      }
      const cur=msgQueue.get(c.submissionId)
      if(!cur||cur.clientRequestId!==c.clientRequestId||workDevice(cur)!==liveDev)return notice('请核对当前连接与提交状态')
      if(cur.status==='accepted'&&(cur.boundThreadId||cur.threadId)&&cur.taskStatus!=='verify'&&cur.boundStatus!=='pending_bind'){
       return resolveWorkbenchTarget({host:cur.host,pairId:cur.pairId,kind:cur.kind,threadId:cur.boundThreadId||cur.threadId})
      }
      if(!work.pending(cur))return notice('该提交状态已更新')
      if(cur.status==='checking'||inflightCheckKeys.has(c.host+'|'+c.clientRequestId))return
      checkSubmissionNow(c.submissionId,{fromWorkbench:true})
      if(workSheet)workSheet()
     },{badgeText:c.badgeText,badgeTone:c.badgeTone,disabled:c.isChecking})
    }
    drafts.forEach((t,i)=>{
     const d=workDevice(t),r=workOnline(d)&&workRow(d,t)
     const title=t.scopeType==='thread'?(r&&displayTitle(d,r)||'原会话草稿'):t.scopeType==='new_project'?'新建 · 已选工作区':'新建 · 待选工作区'
     const line=workOnline(d)?['#'+(i+1),new Date(t.updatedAt).toLocaleString(),t.attachments?t.attachments+' 个附件':'',t.hasQuotes?'有引用':''].filter(Boolean).join(' · '):'离线 · 查看诊断'
     item(title,d.name+' · '+t.kind,line,()=>resolveWorkbenchTarget(t))
    })
    if(ready&&!checks.length&&!drafts.length)list.append(el('p','statsHint','暂无草稿'))
    return
   }
   const recent=visits.filter(t=>workDevice(t)&&!workArchived(t))
   if(tab==='recent'){
    for(const t of recent.slice(0,expanded?20:6)){
     const d=workDevice(t)
     thread(t,d,workRow(d,t),drafts.some(x=>work.key(x)===work.key(t))?'有草稿':'')
    }
    if(!expanded&&recent.length>6){
     const more=el('button','sheetOption','显示全部最近访问')
     more.onclick=()=>{expanded=true;draw()}
     list.append(more)
    }
   }else if(project){
    const d=workDevice(project)
    if(workOnline(d))for(const r of d.rows){
     const t={...project,threadId:r.id}
     if(r.kind===t.kind&&r.projectId===t.projectId&&(!t.rootId||r.rootId===t.rootId)&&!workArchived(t))thread(t,d,r)
    }
   }else{
    const seen=new Set()
    for(const t of recent){
     const d=workDevice(t),r=workOnline(d)&&workRow(d,t)
     if(!r?.projectId)continue
     const k=JSON.stringify([t.host,t.pairId,t.kind,r.projectId])
     if(seen.has(k))continue
     seen.add(k)
     item(r.workspace||'原项目',d.name+' · '+t.kind,'查看已加载的项目会话',()=>{
      workNav.cancel();project={...t,projectId:r.projectId,rootId:r.rootId};draw()
     })
     if(seen.size===6)break
    }
   }
   if(!list.childElementCount)list.append(el('p','statsHint',tab==='recent'?'成功打开会话后会显示在这里':'当前列表暂无可用的项目会话'))
  }
  workSheet=draw
  draw()
 }})
}
by('workOpen').onclick=()=>openWorkbench()
by('workPrevious').onclick=()=>{const t=previousVisit();if(t)resolveWorkbenchTarget(t)}
draftMgr.subscribe(scheduleWorkUpdate)
msgQueue.subscribe(scheduleWorkUpdate)

function savePrefs(){
 const run=()=>call('setPrefs',{...prefs}).then(r=>{
  if(r&&Number(r.writeGen)>encWriteVersion)encWriteVersion=Number(r.writeGen)
  return r
 }).catch(()=>({ok:false,error:'prefs_commit_failed'}))
 encPersistChain=encPersistChain.then(run,run)
 return encPersistChain
}
function effectiveTheme(){
 if(prefs.theme==='dark')return 'dark'
 if(prefs.theme==='light')return 'light'
 return window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'
}
function applyTheme(){
 const eff=effectiveTheme()
 document.documentElement.dataset.theme=eff
 document.querySelectorAll('#themeSeg button').forEach(b=>b.classList.toggle('on',b.dataset.themeOpt===(prefs.theme||'auto')))
 call('setTheme',{mode:eff}).catch(()=>{})
 renderEncDraftToggle()
}
function renderEncDraftToggle(){
 if(workSheet)scheduleWorkUpdate()
 const btn=by('encDraftToggle')
 if(!btn)return
 const on=!!prefs.persistDraftsEncrypted
 btn.classList.toggle('on',on&&encSaveState!=='failed')
 btn.setAttribute('aria-pressed',on?'true':'false')
 btn.textContent=!on?'已关闭':encSaveState==='saving'?'保存中…':encSaveState==='failed'?'保存失败·重试':'已开启'
}
let encToggleSeq=0
if(by('encDraftToggle')){
 by('encDraftToggle').onclick=()=>{
  const mySeq=++encToggleSeq
  if(prefs.persistDraftsEncrypted&&encSaveState==='failed'){
   encSaveState='saving';renderEncDraftToggle()
   const task=async()=>{
    if(mySeq!==encToggleSeq||!prefs.persistDraftsEncrypted)return
    // S1 (0.7.11): Separate read-failure recovery from preference/write retry!
    // When encLoadCorrupt is active, NEVER clear protection or overwrite disk before re-reading & merging!
    if(encLoadCorrupt){
     const hadLocalDrafts=!!(draftMgr.hasAnyNonEmpty&&draftMgr.hasAnyNonEmpty())
     const hadLocalSubs=msgQueue.listAll().some(x=>!x.dismissed)
     const enc=await call('loadEncryptedDrafts',{}).catch(()=>null)
     if(enc&&Number(enc.writeGen)>encWriteVersion)encWriteVersion=Number(enc.writeGen)
     if(mySeq!==encToggleSeq||!prefs.persistDraftsEncrypted)return
     if(!enc||enc.ok===false||enc.corrupt||enc.error){
      encLoadCorrupt=true
      encSaveState='failed';renderEncDraftToggle()
      notice('本机加密草稿仍无法读取，已保护原文件未覆盖，请检查本机存储后再试')
      return
     }
     const activeMap=new Map(devices.map(d=>[d.host,d]))
     if(enc.drafts){
      if(draftMgr.mergeSnapshotOnReload)draftMgr.mergeSnapshotOnReload(enc.drafts,activeMap)
      else draftMgr.importSnapshot(enc.drafts,activeMap)
     }
     if(enc.queue)msgQueue.importVerifySnapshot(enc.queue,activeMap)
     restorePiIntents(enc,activeMap)
     encLoadCorrupt=false
     if(selected){
      syncComposerFromDraft(selected,{restoreSelection:false})
      if(selected.new)renderNewFormSubmissions(selected)
      paintState(selected)
     }
     if(!hadLocalDrafts&&!hadLocalSubs){
      encSaveState='saved';renderEncDraftToggle()
      notice('已重新读取并恢复本机加密草稿')
      return
     }
     const mergedWrite=await runEncryptedWriteOnce()
     if(mySeq!==encToggleSeq)return
     notice(mergedWrite.ok?'已合并恢复并保存本机加密草稿':'已读取旧草稿，但合并写回失败，内容仍在本次会话')
     return
    }
    const prefRes=await call('setPrefs',{...prefs}).catch(()=>({ok:false,error:'prefs_commit_failed'}))
    if(prefRes&&Number(prefRes.writeGen)>encWriteVersion)encWriteVersion=Number(prefRes.writeGen)
    if(mySeq!==encToggleSeq||!prefs.persistDraftsEncrypted)return
    if(!prefRes||prefRes.ok!==true){
     encSaveState='failed';renderEncDraftToggle()
     notice('设置写入失败，内容仍在本次会话，可稍后重试')
     return
    }
    const retried=await runEncryptedWriteOnce()
    if(mySeq!==encToggleSeq)return
    notice(retried.ok?'已保存本机加密草稿':'保存失败，内容仍在本次会话，可稍后重试')
   }
   encPersistChain=encPersistChain.then(task,task)
   return
  }
  const nextOn=!prefs.persistDraftsEncrypted
  prefs.persistDraftsEncrypted=nextOn
  clearTimeout(encDraftSaveTimer);encDraftSaveTimer=null
  if(nextOn){
   encSaveState='saving'
   renderEncDraftToggle()
   // 710-D4a + 710-D4b: Serialize toggle & initial save in ONE ordered chain; require explicit ok:true on BOTH!
   const task=async()=>{
    if(mySeq!==encToggleSeq||!prefs.persistDraftsEncrypted)return
    const prefRes=await call('setPrefs',{...prefs}).catch(()=>({ok:false,error:'prefs_commit_failed'}))
    if(prefRes&&Number(prefRes.writeGen)>encWriteVersion)encWriteVersion=Number(prefRes.writeGen)
    if(mySeq!==encToggleSeq||!prefs.persistDraftsEncrypted)return
    if(!prefRes||prefRes.ok!==true){
     encSaveState='failed';renderEncDraftToggle()
     notice('偏好设置写入失败，内容仍在本次会话，请重试')
     return
    }
    const saved=await runEncryptedWriteOnce()
    if(mySeq!==encToggleSeq||!prefs.persistDraftsEncrypted)return
    if(saved.ok===true){
     encSaveState='saved';renderEncDraftToggle()
     notice('已开启本机加密草稿保存（已保存）')
    }else{
     encSaveState='failed';renderEncDraftToggle()
     notice('保存失败，内容仍在本次会话（请检查本机存储后重试）')
    }
   }
   encPersistChain=encPersistChain.then(task,task)
  }else{
   encSaveState='saving'
   renderEncDraftToggle()
   // 710-D4a + S1 (0.7.11): Verify BOTH setPrefs ok===true AND actual snapshot clear before reporting OFF/cleared!
   const task=async()=>{
    if(mySeq!==encToggleSeq||prefs.persistDraftsEncrypted)return
    const prefRes=await call('setPrefs',{...prefs}).catch(()=>({ok:false,error:'prefs_commit_failed'}))
    if(prefRes&&Number(prefRes.writeGen)>encWriteVersion)encWriteVersion=Number(prefRes.writeGen)
    if(mySeq!==encToggleSeq||prefs.persistDraftsEncrypted)return
    if(prefRes&&prefRes.clearFailed){
     // Native SharedPreferences already committed false; retry clearing encrypted draft file without desyncing prefs!
     const clrTry=await call('clearEncryptedDrafts',{writeGen:encWriteVersion}).catch(()=>null)
     if(clrTry&&Number(clrTry.writeGen)>encWriteVersion)encWriteVersion=Number(clrTry.writeGen)
     if(mySeq!==encToggleSeq||prefs.persistDraftsEncrypted)return
     if(clrTry&&clrTry.ok===true&&clrTry.skipped!==true){
      encLoadCorrupt=false
      encSaveState='idle'
      renderEncDraftToggle()
      notice('已关闭并清除本机加密草稿文件')
      return
     }
     prefs.persistDraftsEncrypted=false
     encSaveState='failed';renderEncDraftToggle()
     notice('关闭失败：清理旧加密快照未完成，请重试')
     return
    }
    if(!prefRes||prefRes.ok!==true){
     prefs.persistDraftsEncrypted=true
     encSaveState='failed';renderEncDraftToggle()
     notice('设置提交失败，尚未关闭本机加密草稿，请重试')
     return
    }
    // Legacy native/test bridge compat: ONLY call clearEncryptedDrafts if setPrefs did not already clear AND toggle is STILL OFF!
    if(prefRes.cleared!==true){
     const clrRes=await call('clearEncryptedDrafts',{writeGen:encWriteVersion}).catch(()=>null)
     if(clrRes&&Number(clrRes.writeGen)>encWriteVersion)encWriteVersion=Number(clrRes.writeGen)
     if(mySeq!==encToggleSeq||prefs.persistDraftsEncrypted)return
     if(!clrRes||clrRes.ok===false||clrRes.skipped===true){
      const synced=await call('getPrefs',{}).catch(()=>null)
      if(synced&&typeof synced.persistDraftsEncrypted==='boolean')prefs.persistDraftsEncrypted=synced.persistDraftsEncrypted
      encSaveState=prefs.persistDraftsEncrypted?'failed':'idle'
      renderEncDraftToggle()
      notice('旧加密快照清理未完成，请重新核对开关状态后再试')
      return
     }
    }
    encLoadCorrupt=false
    encSaveState='idle'
    renderEncDraftToggle()
    notice('已关闭并清除本机加密草稿文件')
   }
   encPersistChain=encPersistChain.then(task,task)
  }
 }
}
document.querySelectorAll('#themeSeg button').forEach(b=>{
 b.onclick=()=>{prefs.theme=b.dataset.themeOpt;applyTheme();savePrefs()}
})
if(window.matchMedia){
 try{window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{if(prefs.theme==='auto')applyTheme()})}catch{}
}

function sessionMetaKey(host,id){return host+'|'+id}
function getSessionMeta(host,id){return prefs.sessions?.[sessionMetaKey(host,id)]||{}}
function setSessionMeta(host,id,patch){
 prefs.sessions=prefs.sessions||{}
 const k=sessionMetaKey(host,id)
 const next={...(prefs.sessions[k]||{}),...patch}
 if(!next.pinned&&!next.favorite&&!next.alias&&!next.archived&&!next.hidden)delete prefs.sessions[k]
 else prefs.sessions[k]=next
 if(next.archived||next.hidden)readingStore?.clearThread(host,id)
 savePrefs();render()
}
function displayTitle(d,r){
 const m=getSessionMeta(d.host,r.id)
 return m.alias||r.title
}

// === IN-APP OTA UPDATE ===
function detectUpdate(){
 let best=null
 for(const d of devices){
  if(!d.online||!d.update||typeof d.update.code!=='number')continue
  if(d.update.code>appMeta.versionCode){
   if(!best||d.update.code>best.code)best={...d.update,host:d.host,deviceName:d.name}
  }
 }
 otaState.available=best
 renderOta()
}
function renderOta(){
 by('appVersionTag').textContent='v'+appMeta.versionName
 const banner=by('updateBanner'),card=by('otaCard'),title=by('otaTitle'),sub=by('otaSub'),btn=by('otaBtn')
 const pw=by('otaProgressWrap'),bar=by('otaBar'),pct=by('otaPct')
 const avail=otaState.available
 const sDot=by('settingsDot')
 if(sDot)sDot.hidden=!avail&&!otaState.downloading
 if(otaState.downloading){
  banner.hidden=false
  by('updateBannerTitle').textContent=`正在下载 v${avail?.version||''}… ${otaState.pct}%`
  by('updateBannerSub').textContent='下载完成后将自动校验 SHA-256 并调起系统安装'
  by('updateBannerBtn').textContent=`${otaState.pct}%`
  by('updateBannerBtn').disabled=true
  const drawer=by('devicesSettingsDrawer'),sbtn=by('devicesSettingsBtn')
  if(drawer&&drawer.hidden&&isDevicesVisible()){drawer.hidden=false;if(sbtn)sbtn.setAttribute('aria-expanded','true')}
 }else if(avail){
  banner.hidden=false
  by('updateBannerTitle').textContent=`发现新版本 v${avail.version}`
  by('updateBannerSub').textContent=`来自「${avail.deviceName}」· ${(avail.size/1024).toFixed(0)} KB · 校验安装包后交给系统安装`
  by('updateBannerBtn').textContent=otaState.needPermission?'继续安装':'一键更新'
  by('updateBannerBtn').disabled=false
 }else{
  banner.hidden=true
  by('updateBannerBtn').disabled=false
 }

 card.className='otaCard'+(avail?' hasUpdate':'')
 pw.hidden=!otaState.downloading
 if(otaState.downloading){
  bar.style.width=otaState.pct+'%';pct.textContent=otaState.pct+'%'
  title.textContent=`正在下载 v${avail?.version||''}…`
  sub.textContent='下载完成后将自动校验 SHA-256 并调起系统安装'
  btn.textContent='下载中';btn.disabled=true;return
 }
 btn.disabled=otaState.checking
 if(otaState.needPermission){
  title.textContent=`安装包 v${avail?.version||''} 已就绪`
  sub.textContent='已开启「允许安装未知应用」权限后，点击右侧立即安装'
  btn.textContent='立即安装'
 }else if(avail){
  title.textContent=`发现新版本 v${avail.version}（当前 v${appMeta.versionName}）`
  sub.textContent=`来自「${avail.deviceName}」· 大小 ${(avail.size/1024).toFixed(0)} KB · 免扫码直装`
  btn.textContent='下载并更新'
 }else{
  title.textContent=!devices.some(d=>d.online&&d.update)?'无法检查更新':`当前已是最新 v${appMeta.versionName}`
  sub.textContent=otaState.checking?'正在向已连接电脑查询最新版本…':'电脑端有新版本时会自动提示，点击可手动复查'
  btn.textContent=otaState.checking?'检查中…':'检查更新'
 }
}
async function triggerOta(){
 if(otaState.downloading||otaState.checking)return
 if(otaState.needPermission){
  const r=await call('installCached',{})
  if(r.ok){otaState.needPermission=false;renderOta()}
  else notice('请重新下载安装包')
  return
 }
 if(!otaState.available){
  otaState.checking=true;renderOta();await refresh();otaState.checking=false;detectUpdate()
  if(!otaState.available)notice(!devices.some(d=>d.online&&d.update)?'无法检查更新，请检查电脑连接':`当前 v${appMeta.versionName} 已是最新`)
  return
 }
 const target=otaState.available
 otaState.downloading=true;otaState.pct=0;renderOta()
 const r=await call('downloadUpdate',{host:target.host,sha256:target.sha256||''})
 otaState.downloading=false
 if(r.ok&&r.needPermission){otaState.needPermission=true;notice('请在系统设置中允许 AgentHub 安装应用，返回后点「立即安装」')}
 else if(r.ok){otaState.needPermission=false;notice('已校验通过，正在调起系统安装')}
 else notice(errors[r.error]||'下载更新失败，请重试')
 renderOta()
}
by('otaBtn').onclick=by('updateBannerBtn').onclick=triggerOta

// === BOTTOM SHEET ===
function openSheet({title,actionText,onAction,searchable,renderItems,onClose}){
 const prevClose=sheetClose
 if(prevClose){
  sheetClose=null
  try{prevClose(true)}catch{}
 }
 const token=++activeSheetToken
 by('sheetTitle').textContent=title
 const act=by('sheetAction')
 if(actionText){act.hidden=false;act.textContent=actionText;act.onclick=onAction}
 else{act.hidden=true;act.onclick=null}
 const sw=by('sheetSearchWrap'),si=by('sheetSearch')
 sw.hidden=!searchable;si.value=''
 const draw=()=>renderItems(by('sheetBody'),si.value.trim().toLowerCase(),token)
 si.oninput=draw
 draw()
 by('sheetVeil').hidden=false
 let closed=false
 sheetClose=(replacing=false)=>{
  if(closed)return
  closed=true
  sheetClose=null
  if(!replacing)by('sheetVeil').hidden=true
  if(typeof onClose==='function')try{onClose()}catch{}
 }
 return token
}
function closeSheet(){
 activeSheetToken++
 const fn=sheetClose
 sheetClose=null
 if(fn){try{fn(false)}catch{}}
 by('sheetVeil').hidden=true
}
by('sheetVeil').onclick=e=>{if(e.target===by('sheetVeil'))closeSheet()}

// === SAFE DOM MARKDOWN RENDERER ===
function renderInline(parent,text){
 const rx=/(`[^`\n]+`|\*\*[^*\n]+?\*\*|~~[^~\n]+?~~|\*[^*\n]+?\*)/g
 let last=0,m
 while((m=rx.exec(text))!==null){
  if(m.index>last)parent.append(document.createTextNode(text.slice(last,m.index)))
  const tok=m[0]
  if(tok.startsWith('`'))parent.append(el('code','inlineCode',tok.slice(1,-1)))
  else if(tok.startsWith('**'))parent.append(el('strong','',tok.slice(2,-2)))
  else if(tok.startsWith('~~'))parent.append(el('del','',tok.slice(2,-2)))
  else if(tok.startsWith('*'))parent.append(el('em','',tok.slice(1,-1)))
  last=m.index+tok.length
 }
 if(last<text.length)parent.append(document.createTextNode(text.slice(last)))
}
function refreshTableScrollHints(root=document){
 root.querySelectorAll('.tableWrap').forEach(wrap=>{
  if(wrap.clientWidth>0&&wrap.scrollWidth>wrap.clientWidth+6)wrap.dataset.scrollable='1'
  else delete wrap.dataset.scrollable
 })
}
window.addEventListener('resize',()=>refreshTableScrollHints())
function renderMarkdown(container,raw,withCursor=false,opts={}){
 container.textContent=''
 const src=String(raw||'').replace(/\r\n?/g,'\n')
 if(!src){if(withCursor){const p=el('p');p.append(el('span','cursor'));container.append(p)};return}
 const markBlocks=!!(opts&&opts.annotateBlocks&&!withCursor)
 let blockSeq=0
 const tagBlock=(node,kind)=>{if(markBlocks&&node){node.dataset.readBlock=String(blockSeq++);node.dataset.blockKind=kind}}
 const lines=src.split('\n')
 let i=0
 while(i<lines.length){
  const line=lines[i]
  const fence=line.match(/^```([a-zA-Z0-9_+#.-]*)\s*$/)
  if(fence){
   const lang=fence[1]||'code',buf=[];i++
   while(i<lines.length&&!/^```\s*$/.test(lines[i])){buf.push(lines[i]);i++}
   if(i<lines.length)i++
   const codeText=buf.join('\n')
   const box=el('div','codeBlock'),head=el('div','codeHead')
   const copyBtn=el('button','copyCodeBtn','复制');copyBtn.type='button'
   copyBtn.onclick=async()=>{await call('copy',{text:codeText});notice('已复制代码')}
   head.append(el('span','codeLang',lang),copyBtn)
   box.append(head,el('pre','codePre',codeText));tagBlock(box,'code');container.append(box);continue
  }
  if(!line.trim()){i++;continue}
  const hm=line.match(/^(#{1,3})\s+(.+)$/)
  if(hm){const h=el('h'+hm[1].length);renderInline(h,hm[2]);tagBlock(h,'h');container.append(h);i++;continue}
  if(/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line)){container.append(el('hr'));i++;continue}
  if(/^>\s?/.test(line)){
   const q=el('blockquote'),ql=[]
   while(i<lines.length&&/^>\s?/.test(lines[i])){ql.push(lines[i].replace(/^>\s?/,''));i++}
   renderInline(q,ql.join('\n'));tagBlock(q,'quote');container.append(q);continue
  }
  if(line.includes('|')&&i+1<lines.length&&/^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i+1])){
   const splitRow=r=>r.trim().replace(/^\|/,'').replace(/\|$/,'').split('|').map(c=>c.trim())
   const headers=splitRow(line);i+=2
   const wrap=el('div','tableWrap'),tbl=el('table'),thead=el('thead'),tr=el('tr')
   for(const h of headers){const th=el('th');renderInline(th,h);tr.append(th)}
   thead.append(tr);tbl.append(thead)
   const tbody=el('tbody')
   let tRowIdx=0
   while(i<lines.length&&lines[i].includes('|')&&lines[i].trim()){
    const row=el('tr')
    if(markBlocks)row.dataset.tableRow=String(tRowIdx++)
    for(const c of splitRow(lines[i])){const td=el('td');renderInline(td,c);row.append(td)}
    tbody.append(row);i++
   }
   tbl.append(tbody);wrap.append(tbl)
   wrap.append(el('div','tableScrollHint','← 左右滑动查看完整表格 →'))
   tagBlock(wrap,'table')
   container.append(wrap)
   requestAnimationFrame(()=>refreshTableScrollHints(wrap.parentElement||document))
   continue
  }
  if(/^\s*[-*+]\s+/.test(line)){
   const ul=el('ul')
   while(i<lines.length&&/^\s*[-*+]\s+/.test(lines[i])){const li=el('li');renderInline(li,lines[i].replace(/^\s*[-*+]\s+/,''));tagBlock(li,'li');ul.append(li);i++}
   container.append(ul);continue
  }
  if(/^\s*\d+\.\s+/.test(line)){
   const ol=el('ol')
   while(i<lines.length&&/^\s*\d+\.\s+/.test(lines[i])){const li=el('li');renderInline(li,lines[i].replace(/^\s*\d+\.\s+/,''));tagBlock(li,'li');ol.append(li);i++}
   container.append(ol);continue
  }
  const pLines=[]
  while(i<lines.length&&lines[i].trim()&&!/^(```|#{1,3}\s|>\s?|[-*+]\s|\d+\.\s|(-{3,}|\*{3,})\s*$)/.test(lines[i])){pLines.push(lines[i]);i++}
  const p=el('p')
  pLines.forEach((pl,idx)=>{if(idx>0)p.append(document.createElement('br'));renderInline(p,pl)})
  tagBlock(p,'p')
  container.append(p)
 }
 if(withCursor){
  const lastEl=container.lastElementChild
  if(lastEl&&['P','LI','H1','H2','H3','BLOCKQUOTE'].includes(lastEl.tagName))lastEl.append(el('span','cursor'))
  else container.append(el('span','cursor'))
 }
}

// === NAVIGATION & VIEWS ===
function stopLiveStream(){
 by('outputRate').hidden=true
 by('progressLink').hidden=true
 clearTimeout(retryTimer)
 if(!activeStream)return
 try{Hub.invoke(0,'stopStream',JSON.stringify({streamId:activeStream.streamId}))}catch{}
 activeStream=null
}
function stopTaskStreamFor(d){
 if(!d?.taskSync)return
 clearTimeout(d.taskSync.retryTimer);d.taskSync.retryTimer=null
 if(d.taskSync.streamId){
  const sid=d.taskSync.streamId
  d.taskSync.streamId=0
  taskStreams.delete(sid)
  try{Hub.invoke(0,'stopStream',JSON.stringify({streamId:sid}))}catch{}
 }
}
function stopAllTaskStreams(){for(const d of devices)stopTaskStreamFor(d)}

// 0.7.5 P1/P2/P3: Unified draft, upload & submission helpers backed by DraftManager / UploadManager / MessageQueue
function currentDraft(s){
 return s?.draftId?draftMgr.get(s.draftId):null
}
function currentAttachments(s){
 const d=currentDraft(s)
 return d?uploadMgr.listForIds(d.attachmentIds):[]
}
function currentQuotes(s){
 const d=currentDraft(s)
 return Array.isArray(d?.quotes)?d.quotes:[]
}
function currentTargetSpec(s){
 if(!s)return {}
 return {
  host:s.d?.host||'',
  pairId:s.d?.pairId||'',
  kind:s.r?.kind||'',
  projectId:s.new?(s.project?.id||''):(s.r?.projectId||s.history?.projectId||''),
  threadId:s.new?'':(s.r?.id||''),
  rootId:resolveActiveChatRootId(s)
 }
}
function composeActiveMessage(s){
 const ta=by('message')
 const userText=ta?ta.value:''
 const quotes=currentQuotes(s)
 const Q=window.AgentHubQuotes
 if(Q)return Q.composeFinalText({userText,quotes})
 const finalText=String(userText||'').trim()
 return {ok:finalText.length>0&&finalText.length<=8000,empty:!finalText.length,finalText,length:finalText.length,maxLength:8000,overflow:Math.max(0,finalText.length-8000),remaining:8000-finalText.length}
}
const liveThreadRevisions=new Map() // `${host}|${threadId}` -> revision
const liveFileVersions=new Map()    // `${host}|${rootId}|${relPath}` -> `${size}:${mtimeMs}`
function collectLiveSourceVersions(s,quotes){
 const out=new Map()
 if(!Array.isArray(quotes)||!quotes.length)return out
 for(const q of quotes){
  if(!q||!q.quoteId)continue
  if(q.type==='message_excerpt'&&q.sourceHost&&q.sourceThreadId){
   if(s&&!s.new&&s.d?.host===q.sourceHost&&s.r?.id===q.sourceThreadId&&s.history?.revision){
    out.set(q.quoteId,String(s.history.revision))
    continue
   }
   const cached=liveThreadRevisions.get(`${q.sourceHost}|${q.sourceThreadId}`)
   if(cached)out.set(q.quoteId,cached)
  }else if(q.type==='file_excerpt'&&q.sourceHost&&q.rootId&&q.relPath){
   const cached=liveFileVersions.get(`${q.sourceHost}|${q.rootId}|${q.relPath}`)
   if(cached)out.set(q.quoteId,cached)
  }
 }
 return out
}
function validateSubmissionQuotes(sub){
 const Q=window.AgentHubQuotes
 if(!Q||!Array.isArray(sub?.quotes)||!sub.quotes.length)return {ok:true,reason:'',message:''}
 const devMap=new Map(devices.map(x=>[x.host,x]))
 const tgt={host:sub.host,pairId:sub.pairId||'',kind:sub.kind||'',projectId:sub.projectId||'',threadId:sub.threadId||'',rootId:sub.rootId||''}
 return Q.validateQuotesForSend({quotes:sub.quotes,target:tgt,activeDevices:devMap})
}
function openSourceChangedConfirmSheet(s,quote,liveVer){
 const Q=window.AgentHubQuotes
 if(!Q||!s||!quote)return
 const preview=Q.formatQuoteBlock(quote)
 openSheet({
  title:'引用来源已有更新',
  renderItems(box){
   box.textContent=''
   box.append(el('div','interWarn',`来源「${quote.relPath||quote.sourceTitle||'原记录'}」已更新，与摘录时的版本不一致。你可以核对下方原快照后继续使用，或移除后重新选择。`))
   box.append(el('pre','handoffPreviewBox',preview))
   const acts=el('div','interActions')
   const rmBtn=el('button','declineBtn','移除引用')
   const keepBtn=el('button','allowOnceBtn','核对并保留原快照')
   rmBtn.type=keepBtn.type='button'
   rmBtn.onclick=()=>{
    draftMgr.removeQuote(s.draftId,quote.quoteId)
    closeSheet();renderQuotes(s);paintState(s)
   }
   keepBtn.onclick=()=>{
    const updated=Q.createQuoteRecord({...quote,sourceVersion:String(liveVer||'')})
    draftMgr.addQuote(s.draftId,updated)
    closeSheet();renderQuotes(s);paintState(s)
    notice('已核对并保留原引用快照')
   }
   acts.append(rmBtn,keepBtn)
   box.append(acts)
  }
 })
}
function renderQuotes(s){
 const tray=by('quoteTray')
 if(!tray)return
 const quotes=currentQuotes(s)
 if(!s||!quotes.length){tray.hidden=true;tray.textContent='';return}
 tray.hidden=false;tray.textContent=''
 const tgt=currentTargetSpec(s)
 const Q=window.AgentHubQuotes
 const devMap=new Map(devices.map(d=>[d.host,d]))
 const srcVers=collectLiveSourceVersions(s,quotes)
 for(const q of quotes){
  const v=Q?Q.validateQuotesForSend({quotes:[q],target:tgt,activeDevices:devMap,sourceVersions:srcVers}):{ok:true}
  const isCross=!!(q.sourceHost&&tgt.host&&q.sourceHost!==tgt.host)
  const chip=el('div','quoteChip'+(!v.ok?' warn':(isCross?' cross':'')))
  const tagText=q.type==='file_path'?'@文件':(q.type==='file_excerpt'?'@选段':(isCross?'#跨机':'#引用'))
  const lbl=q.type==='file_path'?q.relPath:(q.type==='file_excerpt'?`${q.sourceName||q.sourceHost} · ${q.relPath}`:`${q.sourceName||q.sourceHost} · ${q.sourceTitle||q.excerpt.slice(0,22)}`)
  const preview=el('button','quoteChipText',lbl)
  preview.type='button';preview.setAttribute('aria-label','预览完整发送内容')
  preview.onclick=()=>{
   if(selected!==s||view!=='chat')return
   const composed=composeActiveMessage(s)
   openSheet({title:'完整发送内容',renderItems(box){
    box.replaceChildren(el('div','interNote',s.d.name+' · '+s.r.kind+' · '+composed.length+' / 8000'),
     el('pre','handoffPreviewBox fullQuotePreview',composed.finalText))
   }})
  }
  chip.append(el('span','quoteChipTag',tagText),preview)
  if(!v.ok&&v.reason==='cross_host_unconfirmed'){
   const cBtn=el('button','quoteChipBtn','确认')
   cBtn.type='button';cBtn.title='确认跨电脑交接目标'
   cBtn.onclick=()=>openCrossHostConfirmSheet(s,q)
   chip.append(cBtn)
  }else if(!v.ok&&v.reason==='source_changed'){
   const dBtn=el('button','quoteChipBtn','核对')
   dBtn.type='button';dBtn.title='来源已有更新，核对原快照'
   dBtn.onclick=()=>openSourceChangedConfirmSheet(s,q,srcVers.get(q.quoteId)||'')
   chip.append(dBtn)
  }
  const rm=el('button','quoteChipBtn','×')
  rm.type='button';rm.setAttribute('aria-label','移除引用')
  rm.onclick=()=>{
   if(!s?.draftId)return
   draftMgr.removeQuote(s.draftId,q.quoteId)
   renderQuotes(s);paintState(s)
  }
  chip.append(rm)
  tray.append(chip)
 }
}
function openCrossHostConfirmSheet(s,quote){
 const Q=window.AgentHubQuotes
 if(!Q||!s||!quote)return
 const tgt=currentTargetSpec(s)
 const tgtKey=Q.targetKeyOf(tgt)
 const preview=Q.formatQuoteBlock(quote)
 openSheet({
  title:'确认跨电脑引用交接',
  renderItems(box){
   box.textContent=''
   box.append(el('div','handoffRoute',`${quote.sourceName||quote.sourceHost} (${quote.sourceKind||'文件'}) → ${s.d.name} · ${harnessMeta(s.r.kind,s.d).name}${s.project?.name?' · '+s.project.name:''}`))
   box.append(el('div','interNote','仅发送下方已确认文字。同名项目不代表文件相同，来源路径不会自动映射到目标电脑；切换目标、项目或重新配对后需重新确认。'))
   box.append(el('pre','handoffPreviewBox',preview))
   const acts=el('div','interActions')
   const cancelBtn=el('button','declineBtn','取消')
   const okBtn=el('button','allowOnceBtn','确认绑定到当前目标')
   cancelBtn.type=okBtn.type='button'
   cancelBtn.onclick=()=>closeSheet()
   okBtn.onclick=()=>{
    const updated=Q.createQuoteRecord({...quote,crossHostConfirmed:true,confirmedTargetKey:tgtKey})
    draftMgr.addQuote(s.draftId,updated)
    closeSheet()
    renderQuotes(s);paintState(s)
    notice('已确认跨电脑引用目标')
   }
   acts.append(cancelBtn,okBtn)
   box.append(acts)
  }
 })
}
// W1 + W2 (0.7.11): Ensure visible view ALWAYS binds to an active writable draft with synchronized formId!
function ensureActiveWritableDraft(s){
 if(!s||!s.draftId)return null
 const cur=draftMgr.get(s.draftId)
 if(cur&&!cur.inBackup){
  if(s.new&&cur.formId&&s.formId!==cur.formId)s.formId=cur.formId
  return cur
 }
 // Repair stale/backup pointer immediately so visible composer input is NEVER lost!
 const repaired=s.new
  ?(s.project?.id
   ?draftMgr.openProject({host:s.d.host,pairId:s.d.pairId||'',kind:s.r.kind,projectId:s.project.id})
   :draftMgr.openNewForm({host:s.d.host,pairId:s.d.pairId||'',kind:s.r.kind}))
  :draftMgr.openThread({host:s.d.host,pairId:s.d.pairId||'',kind:s.r.kind,threadId:s.r.id||''})
 if(repaired){
  s.draftId=repaired.draftId
  if(s.new&&repaired.formId)s.formId=repaired.formId
 }
 return repaired
}
function bindViewToDraft(s,draft,{restoreSelection=true}={}){
 if(!s||!draft)return
 s.draftId=draft.draftId
 if(s.new&&draft.formId)s.formId=draft.formId
 syncComposerFromDraft(s,{restoreSelection})
}
function saveChatDraft(s){
 if(!s||!s.draftId)return
 ensureActiveWritableDraft(s)
 const ta=by('message')
 draftMgr.edit(s.draftId,{
  text:ta?ta.value:'',
  selStart:ta&&typeof ta.selectionStart==='number'?ta.selectionStart:0,
  selEnd:ta&&typeof ta.selectionEnd==='number'?ta.selectionEnd:0
 })
}
function resumePendingCreateForm(s,sub){
 if(!s||!sub)return
 saveChatDraft(s)
 // D3 (0.7.9): Explicitly rebind this submission to the user's active viewId so BOTH pre-runId
 // (awaiting first /create HTTP response) AND post-runId resumptions transition & subscribe cleanly!
 msgQueue.rebindView(sub.submissionId,s.viewId)
 s.formId=sub.formId||s.formId
 s.pendingReqId=sub.clientRequestId
 if(sub.followUpDraftId&&draftMgr.get(sub.followUpDraftId)){
  s.draftId=sub.followUpDraftId
 }
 if(sub.projectId){
  const p=s.projects?.find(x=>x.id===sub.projectId)
  if(p){s.project=p;updateProjectCard(s)}
 }
 syncComposerFromDraft(s,{restoreSelection:true})
 renderNewFormSubmissions(s)
 renderDraftBackupBar(s)
 if(sub.taskId&&(!activeStream||activeStream.runId!==sub.taskId)){
  s.live={userText:sub.text,thinking:'',text:'',tools:[],status:'已回到正在创建的原会话…',thinkOpen:true}
  attachStream(s,sub.taskId)
 }
 paintState(s)
 notice('已切回原创建表单，会话绑定后将自动带入追问')
}

function openFollowUpDraftSheet(s,sub){
 const bDraft=sub?.followUpDraftId?draftMgr.get(sub.followUpDraftId):null
 if(!bDraft){notice('未找到关联追问草稿');return}
 const bAtts=uploadMgr.listForIds(bDraft.attachmentIds||[])
 const bQuotes=Array.isArray(bDraft.quotes)?bDraft.quotes:[]
 openSheet({
  title:`关联追问草稿（${sub.clientRequestId.slice(0,8)}）`,
  renderItems(box){
   box.textContent=''
   box.append(el('pre','interCode',bDraft.text||(bQuotes.length?`（含 ${bQuotes.length} 条引用，无额外文字）`:'（无文字）')))
   if(bQuotes.length)box.append(el('div','interNote',`引用 ${bQuotes.length} 条：`+bQuotes.map(q=>q.relPath||q.sourceTitle||'摘录').join('、')))
   if(bAtts.length)box.append(el('div','interNote','附件：'+bAtts.map(a=>a.name).join('、')))
   const acts=el('div','taskBtns')
   acts.style.marginTop='10px'
   const restoreBtn=el('button','approveBtn','恢复到当前输入框');restoreBtn.type='button'
   restoreBtn.onclick=()=>{
    if(!selected)return
    // 710-D3a + W1 (0.7.11): Whole-record reversible swap + atomic formId rebind so restored B is IMMEDIATELY sendable!
    saveChatDraft(selected)
    const cur=currentDraft(selected)
    if(cur&&cur.draftId!==bDraft.draftId){
     const sw=draftMgr.swapDraftWithBackup(cur.draftId,bDraft.draftId)
     if(sw.outcome==='swapped'&&sw.activeDraft){
      bindViewToDraft(selected,sw.activeDraft,{restoreSelection:true})
     }else if(sw.outcome==='mismatch'){
      notice('追问草稿归属与当前目标不一致，已保留两份草稿未覆盖')
      closeSheet();return
     }
    }else{
     const cleared=draftMgr.clearAwaitingBind(bDraft.draftId)
     bindViewToDraft(selected,cleared||bDraft,{restoreSelection:true})
    }
    if(selected.new)renderNewFormSubmissions(selected)
    renderDraftBackupBar(selected);paintState(selected);closeSheet()
    notice('已切至追问草稿，原输入内容已完整保留在「查看原草稿」中')
   }
   const cpBtn=el('button','ghostSmall','复制追问');cpBtn.type='button'
   cpBtn.onclick=async()=>{await call('copy',{text:bDraft.text||''});notice('已复制追问文字')}
   acts.append(restoreBtn,cpBtn)
   box.append(acts)
  }
 })
}

function openRecoverableSubmissionsSheet(s,list){
 openSheet({
  title:`可找回的未确认原文（${harnessMeta(s.r.kind,s.d).name}）`,
  renderItems(box){
   box.textContent=''
   for(const sub of list){
    const projName=s.projects?.find(x=>x.id===sub.projectId)?.name||sub.projectId||'原工作区'
    const card=el('div','taskCard')
    card.append(
     el('div','taskTitle',(sub.text||'').trim().slice(0,80)||'（无文字）'),
     el('div','taskActionLine',`目标：${projName} · 请求号 ${sub.clientRequestId.slice(0,8)} · ${sub.status==='verify'?'待核实':'未发送'}`)
    )
    const btns=el('div','taskBtns')
    const chkBtn=el('button','approveBtn','核对回执');chkBtn.type='button'
    chkBtn.onclick=()=>{closeSheet();checkSubmissionNow(sub.submissionId)}
    const retryBtn=el('button','','重试原请求');retryBtn.type='button'
    retryBtn.onclick=()=>{closeSheet();retrySubmissionExact(sub.submissionId)}
    const cpBtn=el('button','ghostSmall','复制原文');cpBtn.type='button'
    cpBtn.onclick=async()=>{await call('copy',{text:sub.text});notice('已复制原文')}
    btns.append(chkBtn,retryBtn,cpBtn)
    card.append(btns)
    box.append(card)
   }
  }
 })
}

function renderDraftBackupBar(s){
 const bar=by('draftBackupBar')
 if(!bar)return
 if(!s){bar.hidden=true;return}
 // Case 1: New session form with selected project
 if(s.new&&s.project?.id){
  // D3 (0.7.8): If another form in this project has an in-flight/pending-bind create, offer explicit resume!
  const pendingOther=msgQueue.listPendingCreates({host:s.d.host,pairId:s.d.pairId||'',kind:s.r.kind,projectId:s.project.id})
   .filter(p=>p.formId&&p.formId!==s.formId)
  if(pendingOther.length){
   bar.hidden=false
   by('draftBackupText').textContent='该项目有正在创建中的原会话（当前为独立新表单）'
   by('draftBackupBtn').textContent='继续等待原会话'
   by('draftBackupBtn').onclick=()=>resumePendingCreateForm(s,pendingOther[0])
   return
  }
  const bks=draftMgr.listBackups({host:s.d.host,pairId:s.d.pairId||'',kind:s.r.kind,projectId:s.project.id})
  if(bks.length){
   bar.hidden=false
   by('draftBackupText').textContent=`本项目另有 ${bks.length} 份保留的原草稿`
   by('draftBackupBtn').textContent='查看原草稿'
   by('draftBackupBtn').onclick=()=>openDraftBackupsSheet(s,bks)
   return
  }
  // D2 (0.7.8): Even when a remembered project auto-selected, keep unbound drafts discoverable!
  const unbound=draftMgr.listUnboundDrafts({host:s.d.host,pairId:s.d.pairId||'',kind:s.r.kind})
  if(unbound.length){
   bar.hidden=false
   by('draftBackupText').textContent=`另有 ${unbound.length} 份未选工作区的草稿`
   by('draftBackupBtn').textContent='切换 / 新建'
   by('draftBackupBtn').onclick=()=>openUnboundDraftsSheet(s,unbound)
   return
  }
  // D4 (0.7.8): Surface unattached recoverable verify/rejected submissions for this (host, pairId, kind)
  const shownIds=new Set(msgQueue.listForScope({...currentSubScope(s),includeRestoredForProject:true}).map(x=>x.submissionId))
  const unattached=msgQueue.listRecoverableCreates({host:s.d.host,pairId:s.d.pairId||'',kind:s.r.kind}).filter(x=>!shownIds.has(x.submissionId))
  if(unattached.length){
   bar.hidden=false
   by('draftBackupText').textContent=`另有 ${unattached.length} 条待核实/未发送原文可找回`
   by('draftBackupBtn').textContent='查看找回'
   by('draftBackupBtn').onclick=()=>openRecoverableSubmissionsSheet(s,unattached)
   return
  }
  bar.hidden=true;return
 }
 // Case 2 (S2 + D2): New session form without selected project -> unbound draft recovery / switcher
 if(s.new&&!s.project?.id){
  const unbound=draftMgr.listUnboundDrafts({host:s.d.host,pairId:s.d.pairId||'',kind:s.r.kind})
  const cur=currentDraft(s)
  const others=unbound.filter(x=>x.draftId!==s.draftId)
  if(others.length){
   bar.hidden=false
   by('draftBackupText').textContent=`另有 ${others.length} 份未选工作区的草稿`
   by('draftBackupBtn').textContent='切换 / 新建'
   by('draftBackupBtn').onclick=()=>openUnboundDraftsSheet(s,unbound)
   return
  }
  if(cur&&draftMgr.isNonEmptyDraft(cur)){
   bar.hidden=false
   by('draftBackupText').textContent='已保留未选工作区草稿（选目录后自动带入）'
   by('draftBackupBtn').textContent='另开空白'
   by('draftBackupBtn').onclick=()=>openNewForm(s.d,s.r.kind,'',{forceNew:true})
   return
  }
  const unattached=msgQueue.listRecoverableCreates({host:s.d.host,pairId:s.d.pairId||'',kind:s.r.kind})
  if(unattached.length){
   bar.hidden=false
   by('draftBackupText').textContent=`有 ${unattached.length} 条待核实/未发送原文可找回`
   by('draftBackupBtn').textContent='查看找回'
   by('draftBackupBtn').onclick=()=>openRecoverableSubmissionsSheet(s,unattached)
   return
  }
  bar.hidden=true;return
 }
 // Case 3 (R1): Bound thread with migration conflict backups
 if(!s.new&&s.r?.id){
  const bks=draftMgr.listBackups({host:s.d.host,pairId:s.d.pairId||'',kind:s.r.kind,threadId:s.r.id})
  if(!bks.length){bar.hidden=true;return}
  bar.hidden=false
  by('draftBackupText').textContent=`本会话另有 ${bks.length} 份保留的原草稿`
  by('draftBackupBtn').textContent='查看原草稿'
  by('draftBackupBtn').onclick=()=>openDraftBackupsSheet(s,bks)
  return
 }
 bar.hidden=true
}
function openUnboundDraftsSheet(s,list){
 openSheet({
  title:`未选工作区的草稿（${harnessMeta(s.r.kind,s.d).name}）`,
  renderItems(box){
   box.textContent=''
   for(const d of list){
    const row=el('div','taskCard')
    const qCount=(d.quotes||[]).length
    const preview=(d.text||'').trim().slice(0,80)||(qCount?`（引用 ${qCount} 条）`:'（无文字）')
    const attCount=(d.attachmentIds||[]).length
    const isCur=d.draftId===s.draftId
    row.append(
     el('div','taskTitle',(isCur?'[当前] ':'')+preview),
     el('div','taskActionLine',`附件 ${attCount} 个${qCount?` · 引用 ${qCount} 条`:''} · 更新于 ${when(d.updatedAt||Date.now())}`)
    )
    if(!isCur){
     const btns=el('div','taskBtns')
     const useBtn=el('button','approveBtn','切换这份草稿');useBtn.type='button'
     useBtn.onclick=()=>{
      saveChatDraft(s)
      // D2 (0.7.8): Switching to an unbound draft MUST reset s.project=null, update project card & redraw submission cards!
      s.project=null
      s.draftId=d.draftId
      s.formId=d.formId
      updateProjectCard(s)
      syncComposerFromDraft(s,{restoreSelection:true})
      renderNewFormSubmissions(s)
      paintState(s);closeSheet()
      notice('已切换到未选工作区的草稿，请重新选择目标工作区')
     }
     btns.append(useBtn);row.append(btns)
    }
    box.append(row)
   }
   const newBtn=el('button','ghostBtn','另开空白表单');newBtn.type='button';newBtn.style.marginTop='10px'
   newBtn.onclick=()=>{closeSheet();openNewForm(s.d,s.r.kind,'',{forceNew:true})}
   box.append(newBtn)
  }
 })
}
function openDraftBackupsSheet(s,bks){
 openSheet({
  title:`已保留的原草稿（${s.project?.name||''}）`,
  renderItems(box){
   box.textContent=''
   for(const b of bks){
    const row=el('div','taskCard')
    const qCount=(b.quotes||[]).length
    const preview=(b.text||'').trim().slice(0,80)||(qCount?`（引用 ${qCount} 条）`:'（无文字）')
    const attCount=(b.attachmentIds||[]).length
    row.append(
     el('div','taskTitle',preview),
     el('div','taskActionLine',`附件 ${attCount} 个${qCount?` · 引用 ${qCount} 条`:''} · 更新于 ${when(b.updatedAt||Date.now())}`)
    )
    const btns=el('div','taskBtns')
    const useBtn=el('button','approveBtn','恢复这份草稿');useBtn.type='button'
    useBtn.onclick=()=>{
     saveChatDraft(s)
     const next=draftMgr.restoreBackup(b.draftId,s.draftId)
     if(next){
      s.draftId=next.draftId
      if(next.formId)s.formId=next.formId
      syncComposerFromDraft(s,{restoreSelection:true})
      if(s.new)renderNewFormSubmissions(s)
      paintState(s)
     }
     closeSheet()
     notice('已切换为原草稿，刚才编辑的内容已自动留作备份')
    }
    const delBtn=el('button','ghostSmall','删除备份');delBtn.type='button'
    delBtn.onclick=()=>{
     draftMgr.deleteBackup(b.draftId)
     renderDraftBackupBar(s)
     closeSheet()
    }
    btns.append(useBtn,delBtn);row.append(btns);box.append(row)
   }
  }
 })
}
function syncComposerFromDraft(s,{restoreSelection=false}={}){
 const d=currentDraft(s)
 const ta=by('message')
 if(ta){
  const nextVal=d?d.text:''
  if(ta.value!==nextVal){
   // Replacing composer with a different target draft must end any stale IME flag from the prior view/draft
   imeComposing=false
   ta.value=nextVal
   autoGrow(true)
  }else{
   autoGrow()
  }
  if(restoreSelection&&d&&!(imeComposing&&document.activeElement===ta)){
   try{ta.setSelectionRange(d.selStart||0,d.selEnd||0)}catch{}
  }
 }
 renderQuotes(s)
 renderAttachments(s)
 renderDraftBackupBar(s)
}
function openProjectConflictSheet(s,projectObj,conflict){
 const curQuotes=(conflict.currentDraft?.quotes||[]).length
 const curPreview=(conflict.currentDraft?.text||'').trim().slice(0,60)||(curQuotes?`（引用 ${curQuotes} 条）`:'（无文字）')
 const curAtts=(conflict.currentDraft?.attachmentIds||[]).length
 const exQuotes=(conflict.existingDraft?.quotes||[]).length
 const exPreview=(conflict.existingDraft?.text||'').trim().slice(0,60)||(exQuotes?`（引用 ${exQuotes} 条）`:'（无文字）')
 const exAtts=(conflict.existingDraft?.attachmentIds||[]).length
 openSheet({
  title:`「${projectObj.name}」已有未发送草稿`,
  renderItems(box){
   box.textContent=''
   box.append(
    el('div','interNote','两份内容均已保留，请选择本次要继续编辑的内容（另一份可随时从输入框上方「查看原草稿」恢复）：'),
    el('div','taskCard',
     el('div','taskTitle','当前正在写的内容'),
     el('div','taskActionLine',`${curPreview} · 附件 ${curAtts} 个${curQuotes?` · 引用 ${curQuotes} 条`:''}`)
    ),
    el('div','taskCard',
     el('div','taskTitle',`「${projectObj.name}」原有草稿`),
     el('div','taskActionLine',`${exPreview} · 附件 ${exAtts} 个${exQuotes?` · 引用 ${exQuotes} 条`:''}`)
    )
   )
   const acts=el('div','taskBtns')
   acts.style.marginTop='10px'
   const bCur=el('button','approveBtn','使用当前内容');bCur.type='button'
   const bEx=el('button','','打开原草稿');bEx.type='button'
   const bCan=el('button','ghostSmall','取消');bCan.type='button'
   bCur.onclick=()=>{
    const r=draftMgr.resolveProjectConflict(s.draftId,projectObj.id,'use_current')
    s.project=projectObj
    s.draftId=r.draft.draftId
    s.formId=r.draft.formId||s.formId
    workspaceChoices.set(workspaceKey(s),projectObj.id)
    updateProjectCard(s)
    syncComposerFromDraft(s,{restoreSelection:true})
    renderNewFormSubmissions(s)
    paintState(s);closeSheet()
    notice('已使用当前内容，原草稿已保留在备份中')
   }
   bEx.onclick=()=>{
    const r=draftMgr.resolveProjectConflict(s.draftId,projectObj.id,'use_existing')
    s.project=projectObj
    s.draftId=r.draft.draftId
    s.formId=r.draft.formId||s.formId
    workspaceChoices.set(workspaceKey(s),projectObj.id)
    updateProjectCard(s)
    syncComposerFromDraft(s,{restoreSelection:true})
    renderNewFormSubmissions(s)
    paintState(s);closeSheet()
    notice('已打开原草稿，刚才输入的内容已保留在备份中')
   }
   bCan.onclick=()=>{
    draftMgr.resolveProjectConflict(s.draftId,projectObj.id,'cancel')
    closeSheet()
   }
   acts.append(bCur,bEx,bCan)
   box.append(acts)
  }
 })
}
function applyProjectSelection(s,projectObj,{fromAuto=false}={}){
 if(!s||!s.new||!projectObj)return
 if(s.draftId){
  const ta=by('message')
  // v0.7.12: Even while Android IME is composing during async project load, flush current non-empty
  // textarea text into the draft BEFORE switchProject so auto-selection NEVER mistakes it for empty and wipes it!
  if(ta&&(!imeComposing||ta.value)){
   draftMgr.edit(s.draftId,{text:ta.value,selStart:ta.selectionStart||0,selEnd:ta.selectionEnd||0})
  }
 }
 const res=draftMgr.switchProject(s.draftId,projectObj.id)
 if(res.outcome==='conflict'){
  openProjectConflictSheet(s,projectObj,res)
  return false
 }
 s.project=projectObj
 if(res.draft){
  s.draftId=res.draft.draftId
  if(res.draft.formId)s.formId=res.draft.formId
 }
 workspaceChoices.set(workspaceKey(s),projectObj.id)
 updateProjectCard(s)
 if(res.outcome==='migrated'){
  // First-time project selection migrated the SAME draftId in place: preserve text, selection, quotes & attachments untouched!
  renderQuotes(s)
  renderAttachments(s)
  renderDraftBackupBar(s)
 }else if(res.outcome==='switched'||res.outcome==='switched_existing'){
  syncComposerFromDraft(s,{restoreSelection:!fromAuto})
 }else{
  // D2: Even on 'same' outcome (e.g. remembered project), refresh quotes & backup bar so unbound drafts stay visible!
  renderQuotes(s)
  renderDraftBackupBar(s)
 }
 // D1 (0.7.8): Always redraw submission cards for the newly active project/form scope!
 renderNewFormSubmissions(s)
 paintState(s)
 return true
}
function clearHostDrafts(host,keepPairId=''){
 if(!host)return
 draftMgr.clearHost(host,keepPairId)
 msgQueue.clearHost(host,keepPairId)
 nativeQueueMgr.clearHost(host,keepPairId)
 readingStore?.clearHost(host,keepPairId)
 for(const [cid,v] of piPending)if(v.host===host&&(!keepPairId||v.pairId!==keepPairId))piPending.delete(cid)
 const cancelled=uploadMgr.clearHost(host,keepPairId)
 for(const c of cancelled){
  if(c.uploadId)call('cancelUpload',{host:c.host,uploadId:c.uploadId}).catch(()=>{})
  if(c.localId)call('clearPicked',{localId:c.localId}).catch(()=>{})
 }
 schedulePersistEncryptedDrafts()
}

const HOME_TABS=['inbox','files','tasks','devices']
function isSplitLayout(){
 return window.innerWidth>=960&&window.innerHeight>=500
}
function isInboxVisible(){
 return view==='inbox'||((isSplitLayout()||drawerOpen)&&view!=='connect'&&lastHomeTab==='inbox')
}
function isFilesVisible(){
 return view==='files'||((isSplitLayout()||drawerOpen)&&view!=='connect'&&lastHomeTab==='files')
}
function isTasksVisible(){
 return view==='tasks'||((isSplitLayout()||drawerOpen)&&view!=='connect'&&lastHomeTab==='tasks')
}
function isDevicesVisible(){
 return view==='devices'||((isSplitLayout()||drawerOpen)&&view!=='connect'&&lastHomeTab==='devices')
}
function openDrawer(tab='inbox'){
 if(isSplitLayout()||view!=='chat')return
 flushReadingPositionBeforeLeave(selected)
 saveWorkEditor()
 drawerOpen=true
 lastHomeTab=tab||'inbox'
 document.body.classList.add('drawerOpen')
 const bd=by('sidebarBackdrop')
 if(bd)bd.hidden=false
 by('home').hidden=false
 for(const s of HOME_TABS){
  by(s).hidden=lastHomeTab!==s
  by(s+'Btn').className=lastHomeTab===s?'on':''
 }
 if(lastHomeTab==='inbox')render()
 if(lastHomeTab==='files')ensureFilesLoaded()
 if(lastHomeTab==='tasks'){renderTasks();scheduleCollabRefresh()}
 if(lastHomeTab==='devices'){renderDevices();renderOta();renderEncDraftToggle()}
}
function closeDrawer(){
 if(!drawerOpen)return
 if(lastHomeTab==='tasks')stopCollabRefresh()
 drawerOpen=false
 document.body.classList.remove('drawerOpen')
 const bd=by('sidebarBackdrop')
 if(bd)bd.hidden=true
 syncSplitLayout()
}
function connPhaseLabel(d){
 const c=d?.conn
 const phase=c?.phase||''
 const isEt=d?.mode==='easytier'||d?.transport==='easytier'||c?.route==='easytier'
 if(d?.error==='tls')return errors.tls
 if(d?.error==='unauthorized'||d?.error==='certificate')return '需核对配对或权限'
 if(isEt){
  if(phase==='node')return `${d.name}：找网络节点…`
  if(phase==='computer')return `${d.name}：找电脑…`
  if(phase==='service')return `${d.name}：验证服务…`
  if(phase==='reconnecting')return `${d.name}：切网重连中…`
  if(c?.reason==='etNoNode')return `${d.name}：未连上网络节点`
  if(c?.reason==='etNoComputer')return `${d.name}：已连节点，未找到电脑`
 }
 const hasCheckingSub=msgQueue.listAll().some(x=>x.host===d?.host&&(x.status==='checking'||x.status==='verify'))
 if(hasCheckingSub)return `${d.name}：正在核对上次发送…`
 return `${d?.name||'电脑'}：正在重连…`
}
function applyDeviceConnSnapshot(d,snap,{source='auto'}={}){
 if(!d||!snap||typeof snap!=='object')return false
 const prev=d.conn||{route:d.mode||'tailscale',attempt:0,nativeAttempt:0,phase:'idle',observedAt:0,jsObservedAt:0,reason:''}
 const nextAtt=Number(snap.attempt)||0
 const nextObs=Number(snap.observedAt)||0
 const nextPhase=String(snap.phase||'idle')
 const src=source==='auto'?(nextAtt>0?'native':'js'):source
 if(src==='native'){
  // H1: Never let placeholder attempt=0 idle snapshots (non-EasyTier or unhandshaked hosts) regress active/failed/reconnecting state!
  if(nextAtt<=0&&nextPhase==='idle'&&(prev.phase!=='idle'||(prev.nativeAttempt||0)>0||d.connUncertain))return false
  // A2: Monotonic nativeAttempt guard — stale native callback NEVER regresses newer native attempt, and JS refreshes NEVER inflate nativeAttempt!
  const prevNat=Number(prev.nativeAttempt)||0
  if(prevNat>0&&nextAtt>0&&nextAtt<prevNat)return false
  if(prevNat>0&&prevNat===nextAtt&&prev.observedAt>0&&nextObs>0&&nextObs<prev.observedAt)return false
  const mergedNat=nextAtt>0?Math.max(prevNat,nextAtt):prevNat
  d.conn={
   route:snap.route||prev.route||d.mode||'tailscale',
   attempt:mergedNat,
   nativeAttempt:mergedNat,
   phase:nextPhase,
   observedAt:nextObs||Date.now(),
   jsObservedAt:prev.jsObservedAt||0,
   reason:String(snap.reason||'')
  }
  return true
 }
 // JS-originated update (refresh / onNetworkChanged / authError): preserves nativeAttempt untouched!
 if(prev.jsObservedAt>0&&nextObs>0&&nextObs<prev.jsObservedAt)return false
 const ts=nextObs||Date.now()
 d.conn={
  route:snap.route||prev.route||d.mode||'tailscale',
  attempt:prev.nativeAttempt||0,
  nativeAttempt:prev.nativeAttempt||0,
  phase:nextPhase,
  observedAt:Math.max(prev.observedAt||0,ts),
  jsObservedAt:Math.max(prev.jsObservedAt||0,ts),
  reason:String(snap.reason||'')
 }
 return true
}
function blockWriteIfConnUnsafe(d){
 if(!d){notice('目标电脑不存在');return true}
 if(d.authError){notice('需核对配对或权限，请前往「电脑」页检查或重新配对');return true}
 if(d.connUncertain){notice(`${connPhaseLabel(d)}，连接恢复后再操作`);return true}
 if(!d.online){notice('目标电脑离线，请稍后再试');return true}
 return false
}
function markDeviceAuthError(d,reason='unauthorized'){
 if(!d)return
 const err=reason==='certificate'?'certificate':'unauthorized'
 d.connUncertain=false
 pickerStats.delete(d)
 d.quota=null;d.quotaFetchedAt=0
 // Invalidate reads that started before this failure.
 d.request=(d.request||0)+1
 d.authError=err
 d.online=false
 if(err==='unauthorized')readingStore?.clearHost(d.host)
 else readingStore?.cancelLocate('certificate')
 updateWorkStrip()
 d.error=err
 d.query='';d.remaining=0;d.extraRemaining=0
 d.control=false;d.controlKnown=true;d.approve=false;d.upload=false;d.collab=false;d.artifacts=false
 d.healthReachable=false
 if(diagStore){
  diagStore.recordLayers(d.host,d.pairId||'',{
   transport:normTransport(d),
   errorCategory:err,
   auth:{status:'failed',note:err==='certificate'?'证书校验失败，已停止自动重试':'配对权限已失效，已停止自动重试'},
   service:{status:'failed',note:err==='certificate'?'证书校验未通过':'鉴权被拒绝'}
  })
  scheduleSaveDiagSummary()
 }
 applyDeviceConnSnapshot(d,{route:d.mode||'tailscale',phase:'failed',observedAt:Date.now(),reason:err},{source:'js'})
 stopTaskStreamFor(d)
 if(d.taskSync){
  clearTimeout(d.taskSync.retryTimer)
  d.taskSync.error=err
  d.taskSync.externalBusy=[]
  d.taskSync.externalObs=null
 }
 // A2 + M2: Disable & clear cached workspace file & Git views for revoked host
 if(fileState.host===d.host){
  fileReqSeq++
  fileState.roots=[];fileState.rootId='';fileState.rootName='';fileState.entries=[];fileState.path='';fileState.hasParent=false;fileState.error=err
  clearGitState(err)
  if(isFilesVisible())renderFileList()
 }
 if(fileViewerState.open&&fileViewerState.host===d.host){
  fileViewSeq++
  closeFileViewer()
  notice(err==='certificate'?'证书校验失败，已关闭文件预览':'该电脑配对已失效，已关闭文件预览')
 }
 if(!devices.some(x=>x.connUncertain&&!x.authError))showNetPill('hide')
 // M3 (0.11.0): Immediately refresh active chat quotes & send-gate if a quoted source PC just lost authorization!
 if(view==='chat'&&selected){renderQuotes(selected);paintState(selected)}
}
function showNetPill(mode,text=''){
 const pill=by('netPill'),sp=by('netPillSpinner'),tx=by('netPillText')
 if(!pill||!tx)return
 clearTimeout(netPillTimer);netPillTimer=null
 if(mode==='hide'){
  clearTimeout(netPillDelayTimer);netPillDelayTimer=null
  netPillState='idle'
  pill.hidden=true
  pill.classList.remove('ok')
  return
 }
 if(mode==='reconnecting'){
  clearTimeout(netPillDelayTimer);netPillDelayTimer=null
  netPillState='reconnecting'
  pill.classList.remove('ok')
  if(sp)sp.hidden=false
  tx.textContent=text||'正在重连…'
  pill.hidden=false
  return
 }
 if(mode==='ok'){
  clearTimeout(netPillDelayTimer);netPillDelayTimer=null
  if(netPillState!=='reconnecting')return
  netPillState='ok'
  pill.classList.add('ok')
  if(sp)sp.hidden=true
  tx.textContent=text||'已恢复连接'
  pill.hidden=false
  netPillTimer=setTimeout(()=>showNetPill('hide'),1500)
 }
}
function scheduleNetPillReconnecting(text='',delayMs=1500){
 if(netPillState==='reconnecting'){
  const tx=by('netPillText')
  if(tx&&text)tx.textContent=text
  return
 }
 clearTimeout(netPillDelayTimer)
 if(delayMs<=0){showNetPill('reconnecting',text);return}
 netPillDelayTimer=setTimeout(()=>{
  netPillDelayTimer=null
  const anyUncertain=devices.some(d=>d.connUncertain&&!d.authError)
  if(anyUncertain)showNetPill('reconnecting',text||'正在重连…')
 },delayMs)
}
function syncSplitLayout(){
 // Capture both scroll containers before display:none makes scrollTop read zero.
 if(!isTasksVisible()){
  if(returnBoard)restoreBoard()
  else if(!by('tasks').hidden&&!by('home').hidden)restoreBoardTop??=boardPosition()
 }
 const split=isSplitLayout()
 document.body.classList.toggle('splitView',split)
 const empty=by('splitEmpty')
 const bd=by('sidebarBackdrop')
 const fv=by('fileViewer')
 const fvOpen=!!fileViewerState.open
 if(split&&drawerOpen){
  drawerOpen=false
  document.body.classList.remove('drawerOpen')
 }
 // Keep the live region in normal flow even when switching panes mid-reconnect.
 const pane=view==='connect'?'connect':view==='chat'&&!drawerOpen&&!(split&&fvOpen)?'chat':'home'
 const pill=by('netPill')
 if(pill.parentElement!==by(pane))by(pane).querySelector('header').after(pill,by('collapsedInterBar'))
 if(bd)bd.hidden=!drawerOpen
 if(fv)fv.hidden=!fvOpen
 if(!split){
  if(empty)empty.hidden=true
  if(drawerOpen&&view==='chat'){
   by('home').hidden=false
   by('chat').hidden=false
   by('connect').hidden=true
   const activeTab=lastHomeTab||'inbox'
   for(const s of HOME_TABS){
    by(s).hidden=activeTab!==s
    by(s+'Btn').className=activeTab===s?'on':''
   }
   return
  }
  by('home').hidden=!HOME_TABS.includes(view)
  for(const s of ['chat','connect',...HOME_TABS])by(s).hidden=view!==s
  return
 }
 const inConnect=view==='connect'
 const inChat=view==='chat'
 by('connect').hidden=!inConnect
 by('home').hidden=inConnect
 by('chat').hidden=!inChat||fvOpen
 if(empty)empty.hidden=inConnect||inChat||fvOpen
 const activeTab=HOME_TABS.includes(view)?view:(lastHomeTab||'inbox')
 for(const s of HOME_TABS){
  by(s).hidden=activeTab!==s
  by(s+'Btn').className=activeTab===s?'on':''
 }
}
function syncRailModeUI(){
 const compact=!!prefs.compactRail
 const bar=by('compactBar'),sr=by('searchRow'),dr=by('deviceRail'),tr=by('toolRail'),af=by('activeFiltersBar')
 const btn=by('railModeBtn'),tog=by('compactRailToggle')
 if(bar)bar.hidden=!compact
 by('compactSearchBtn').setAttribute('aria-expanded',String(compactSearchExpanded))
 by('compactSearchBtn').setAttribute('aria-label',compactSearchExpanded?'收起搜索':'展开搜索')
 if(sr)sr.hidden=compact&&!compactSearchExpanded&&!msgSearchState.active
 if(dr)dr.hidden=compact||!devices.length
 if(tr)tr.hidden=compact
 if(btn){btn.classList.toggle('on',compact);btn.setAttribute('aria-pressed',String(compact))}
 if(tog){tog.textContent=compact?'简洁':'展开';tog.classList.toggle('on',compact);tog.setAttribute('aria-pressed',String(compact))}
 const ist=by('inlineStatsToggle')
 if(ist){
  const on=!!prefs.showInlineStats
  ist.textContent=on?'已开启':'已关闭'
  ist.classList.toggle('on',on)
  ist.setAttribute('aria-pressed',String(on))
 }
 if(compact){
  const devBtn=by('compactDeviceBtn'),fltBtn=by('compactFilterBtn')
  const onlineCount=devices.filter(d=>d.online).length
  const curDev=machineFilter?devices.find(d=>d.host===machineFilter):null
  if(devBtn){
   devBtn.textContent=curDev?curDev.name:`全部电脑 ${onlineCount}/${devices.length}`
   devBtn.classList.toggle('on',!!curDev)
  }
  const hasFilter=!!(filter||viewFilter!=='all'||by('search').value.trim())
  if(fltBtn){
   fltBtn.textContent=filter?harnessMeta(filter).name:(viewFilter==='favorite'?'收藏':viewFilter==='archived'?'归档':'筛选')
   fltBtn.classList.toggle('on',hasFilter)
  }
  if(af){
   af.textContent=''
   const chips=[]
   if(curDev)chips.push({label:`电脑: ${curDev.name}`,clear:()=>{machineFilter='';reset()}})
   if(filter)chips.push({label:`工具: ${harnessMeta(filter).name}`,clear:()=>{filter='';reset()}})
   if(viewFilter!=='all')chips.push({label:viewFilter==='favorite'?'仅看收藏':'已归档',clear:()=>{viewFilter='all';by('viewFilterBtn').textContent='全部';by('viewFilterBtn').classList.remove('on');reset()}})
   const q=by('search').value.trim()
   if(q)chips.push({label:`搜索: ${q.slice(0,12)}`,clear:()=>{by('search').value='';compactSearchExpanded=false;reset()}})
   af.hidden=!chips.length
   for(const ch of chips){
    const b=el('button','activeFilterPill',`${ch.label} ×`)
    b.type='button'
    b.onclick=ch.clear
    af.append(b)
   }
  }
 }else if(af){
  af.hidden=true
 }
}
function toggleCompactRail(){
 prefs.compactRail=!prefs.compactRail
 compactSearchExpanded=false
 savePrefs()
 syncRailModeUI()
}
if(by('railModeBtn'))by('railModeBtn').onclick=toggleCompactRail
if(by('compactExpandBtn'))by('compactExpandBtn').onclick=toggleCompactRail
if(by('compactRailToggle'))by('compactRailToggle').onclick=toggleCompactRail
if(by('inlineStatsToggle'))by('inlineStatsToggle').onclick=()=>{
 prefs.showInlineStats=!prefs.showInlineStats
 savePrefs()
 syncRailModeUI()
 if(selected)paintOutputRate(selected)
}
if(by('devicesSettingsBtn'))by('devicesSettingsBtn').onclick=()=>{
 const dr=by('devicesSettingsDrawer'),btn=by('devicesSettingsBtn')
 if(!dr||!btn)return
 const nextOpen=dr.hidden
 dr.hidden=!nextOpen
 btn.setAttribute('aria-expanded',String(nextOpen))
 if(nextOpen){
  renderOta()
  renderEncDraftToggle()
  syncRailModeUI()
  dr.scrollIntoView({behavior:'smooth',block:'nearest'})
 }
}
if(by('filesBackBtn'))by('filesBackBtn').onclick=()=>switchSidebarTab('inbox')
if(by('compactSearchBtn'))by('compactSearchBtn').onclick=()=>{
 compactSearchExpanded=!compactSearchExpanded
 syncRailModeUI()
 if(compactSearchExpanded){const inp=by('search');if(inp)inp.focus()}
}
if(by('compactDeviceBtn'))by('compactDeviceBtn').onclick=()=>openSheet({
 title:'选择电脑',
 renderItems(box){
  box.textContent=''
  const add=(host,name,sub)=>{
   const on=machineFilter===host
   const b=el('button','sheetOption'+(on?' on':'')),cp=el('div','sheetOptCopy')
   cp.append(el('span','sheetOptName',name),el('span','sheetOptSub',sub))
   const ck=el('div','sheetCheck');if(on)ck.append(icon('check'))
   b.append(cp,ck)
   b.onclick=()=>{machineFilter=host;closeSheet();reset()}
   box.append(b)
  }
  add('','全部电脑',`${devices.filter(d=>d.online).length}/${devices.length} 台在线`)
  for(const d of devices){
   add(d.host,d.name,d.online?`在线 · ${d.rows.length} 条`:(errors[d.error]||'离线'))
  }
 }
})
if(by('compactFilterBtn'))by('compactFilterBtn').onclick=()=>openSheet({
 title:'筛选会话与工具',
 renderItems(box){
  box.textContent=''
  const add=(label,sub,on,fn)=>{
   const b=el('button','sheetOption'+(on?' on':'')),cp=el('div','sheetOptCopy')
   cp.append(el('span','sheetOptName',label),el('span','sheetOptSub',sub))
   const ck=el('div','sheetCheck');if(on)ck.append(icon('check'))
   b.append(cp,ck)
   b.onclick=()=>{closeSheet();fn()}
   box.append(b)
  }
  add('全部工具','显示全部客户端会话',filter==='',()=>{filter='';reset()})
  for(const h of allKnownHarnesses()){
   add(h.name,h.desc||'筛选该客户端',filter===h.id,()=>{filter=h.id;reset()})
  }
  add('最近工作台与草稿','查看未发送草稿与最近会话记录',false,()=>openWorkbench())
  add(inboxGroupMode==='project'?'切换为按时间排序':'切换为按项目分组','当前：'+(inboxGroupMode==='project'?'项目分组':'时间排序'),false,()=>{by('groupModeBtn')?.click()})
  add('会话范围筛选（全部 / 收藏 / 归档）','当前：'+(viewFilter==='all'?'全部':viewFilter==='favorite'?'收藏':'归档'),viewFilter!=='all',()=>{by('viewFilterBtn')?.click()})
 }
})
function syncGroupModeBtn(){
 const btn=by('groupModeBtn')
 if(!btn)return
 const isProj=inboxGroupMode==='project'
 btn.textContent=isProj?'项目':'时间'
 btn.classList.toggle('on',isProj)
 btn.setAttribute('aria-pressed',String(isProj))
}
if(by('groupModeBtn')){
 by('groupModeBtn').onclick=()=>{
  inboxGroupMode=inboxGroupMode==='project'?'time':'project'
  prefs.inboxGroupMode=inboxGroupMode
  syncGroupModeBtn()
  savePrefs()
  render()
 }
}
function updateScrollBottomBtn(){
 const btn=by('scrollBottomBtn'),box=by('messages'),badgeEl=by('scrollUnreadBadge')
 if(!btn||!box)return
 const dist=box.scrollHeight-box.scrollTop-box.clientHeight
 const inCtx=!!(view==='chat'&&selected&&!selected.new&&selected.contextWindow)
 if(view==='chat'&&selected&&!selected.new&&!inCtx&&dist<=40){
  selected.unreadNewCount=0
 }
 const unread=Number(selected?.unreadNewCount)||0
 const showBtn=!!(view==='chat'&&selected&&!selected.new&&(dist>180||unread>0||inCtx))
 btn.hidden=!showBtn
 btn.classList.toggle('hasUnread',unread>0||inCtx)
 if(badgeEl){
  if(unread>0){
   badgeEl.hidden=false
   badgeEl.textContent=`${unread} 条新消息`
  }else if(inCtx){
   badgeEl.hidden=false
   badgeEl.textContent='回到最新'
  }else{
   badgeEl.hidden=true
   badgeEl.textContent=''
  }
 }
}
function renderContextJumpBanner(s){
 const bar=by('contextJumpBanner'),tEl=by('contextJumpTitle'),subEl=by('contextJumpSub'),retBtn=by('contextJumpReturnBtn')
 if(!bar||!tEl||!subEl||!retBtn)return
 if(!s||s!==selected||s.new||(!s.contextWindow&&!s.locateFallback&&!s.readingJump?.active&&!s.readingFallback)){
  bar.hidden=true;return
 }
 if(s.readingJump?.active){
  tEl.textContent=s.readingJump.degradedToMessage?'已回到上次阅读的消息':'上次读到这里'
  subEl.textContent=s.readingJump.partialWindow?'仅显示附近消息 · 向上浏览期间不会自动拉回底部':'向上浏览期间不会自动拉回底部'
  retBtn.textContent='回到最新'
  bar.hidden=false
 }else if(s.readingFallback){
  tEl.textContent='原位置已不可用'
  subEl.textContent='消息可能已压缩、改写或超出可读历史范围，当前显示最新消息'
  retBtn.textContent='回到最新'
  bar.hidden=false
 }else if(s.contextWindow){
  const cw=s.contextWindow
  const pos=(Number(cw.anchorIndex)||0)+1
  const tot=Number(cw.totalMessages)||cw.messages?.length||pos
  tEl.textContent=`正在查看历史上下文（第 ${pos} / ${tot} 条）`
  subEl.textContent=(s.unreadNewCount>0?`有 ${s.unreadNewCount} 条新消息 · `:'')+(cw.partial?'部分历史记录，定位已固定':'向上浏览期间不会自动拉回底部')
  retBtn.textContent='回到最新'
  bar.hidden=false
 }else if(s.locateFallback){
  const fb=s.locateFallback
  const reasonTxt=fb.reason==='partial_history'?'来源仅返回部分历史，无法定位原位置':'原消息位置已变更或无法定位'
  tEl.textContent=`暂无法定位原位置（${reasonTxt}）`
  subEl.textContent=fb.snippet?`搜索命中片段：${fb.snippet}`:'已保留原会话记录，未跳转到其他相似消息'
  retBtn.textContent='关闭提示'
  bar.hidden=false
 }
}
function returnToLatestView(s){
 if(!s||s!==selected)return
 const hadCtx=!!s.contextWindow
 const hadReading=!!(s.readingJump?.active||s.readingResumePending||s.readingFallback)
 s.userInteractSeq=(s.userInteractSeq||0)+1
 clearTimeout(s.readSampleTimer);s.readSampleTimer=null
 s.userScrollIntent=false
 s.userScrollIntentUntil=0
 s.hasUnsampledUserScroll=false
 readingStore?.cancelLocate('return_latest')
 if(s.readingCompTimer){clearTimeout(s.readingCompTimer);s.readingCompTimer=null}
 s.readingResumeRequest=null
 s.readingResumePending=false
 s.readingLocateTicket=null
 s.readingJump=null
 s.readingFallback=null
 s.contextWindow=null
 s.locateFallback=null
 s.unreadNewCount=0
 const scope=currentReadingScope(s)
 if(scope&&(hadReading||readingStore?.has(scope))){
  readingStore?.clearScope(scope)
  scheduleWorkUpdate()
 }
 renderContextJumpBanner(s)
 if(hadCtx){
  renderMessages(s,{forceStick:true})
 }else{
  const box=by('messages')
  if(box)withProgrammaticScroll(s,()=>box.scrollTo({top:box.scrollHeight,behavior:'smooth'}))
  updateScrollBottomBtn()
 }
}
if(by('messages')){
 const msgEl=by('messages')
 const markUserScrollIntent=e=>{
  if(view!=='chat'||!selected||selected.new)return
  if((e?.type==='pointerdown'||e?.type==='touchstart')&&e.target?.closest?.('button,a,summary,input,textarea'))return
  selected.userInteractSeq=(selected.userInteractSeq||0)+1
  selected.userScrollIntent=true
  selected.userScrollIntentUntil=Date.now()+900
  if(selected.readingCompTimer){clearTimeout(selected.readingCompTimer);selected.readingCompTimer=null}
  readingStore?.cancelLocate('user_scroll')
 }
 const clearUnscrolledTapIntent=()=>{
  if(view!=='chat'||!selected||selected.new)return
  if(!selected.hasUnsampledUserScroll&&!selected.readSampleTimer){
   selected.userScrollIntent=false
   selected.userScrollIntentUntil=0
  }
 }
 msgEl.addEventListener('touchstart',markUserScrollIntent,{passive:true})
 msgEl.addEventListener('touchmove',markUserScrollIntent,{passive:true})
 msgEl.addEventListener('touchend',clearUnscrolledTapIntent,{passive:true})
 msgEl.addEventListener('touchcancel',clearUnscrolledTapIntent,{passive:true})
 msgEl.addEventListener('wheel',markUserScrollIntent,{passive:true})
 msgEl.addEventListener('pointerdown',markUserScrollIntent,{passive:true})
 msgEl.addEventListener('pointerup',clearUnscrolledTapIntent,{passive:true})
 msgEl.addEventListener('pointercancel',clearUnscrolledTapIntent,{passive:true})
 document.addEventListener('keydown',e=>{
  if(view!=='chat'||!selected||selected.new)return
  const activeTag=document.activeElement?.tagName
  if(activeTag==='TEXTAREA'||activeTag==='INPUT')return
  if(['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(e.key)){
   markUserScrollIntent()
  }
 })
 msgEl.addEventListener('scroll',()=>{
  updateScrollBottomBtn()
  const s=selected
  if(!s||s.new||view!=='chat')return
  if((s.programmaticScrollDepth||0)>0)return
  if(!s.userScrollIntent)return
  if(s.userScrollIntentUntil&&Date.now()>s.userScrollIntentUntil){
   s.userScrollIntent=false
   s.userScrollIntentUntil=0
   return
  }
  s.userScrollIntentUntil=Date.now()+900
  s.hasUnsampledUserScroll=true
  clearTimeout(s.readSampleTimer)
  const delay=readingMod?readingMod.THRESHOLDS.settleMs:250
  s.readSampleTimer=setTimeout(()=>sampleCurrentReadingPosition(s),delay)
 },{passive:true})
}
if(by('scrollBottomBtn')){
 by('scrollBottomBtn').onclick=()=>{
  if(selected)returnToLatestView(selected)
 }
}
if(by('contextJumpReturnBtn')){
 by('contextJumpReturnBtn').onclick=()=>{
  if(!selected)return
  if(selected.contextWindow||selected.readingJump?.active||selected.readingFallback)returnToLatestView(selected)
  else{selected.locateFallback=null;renderContextJumpBanner(selected)}
 }
}
let nativeKbSignal=false
window.keyboardChanged=open=>{
 nativeKbSignal=true
 document.documentElement.dataset.keyboardOpen=open?'1':'0'
 if(view==='chat')autoGrow(true)
}
if(window.visualViewport){
 const syncKb=()=>{
  if(nativeKbSignal)return
  const kbOpen=(window.innerHeight-window.visualViewport.height)>140
  document.documentElement.dataset.keyboardOpen=kbOpen?'1':'0'
 }
 window.visualViewport.addEventListener('resize',syncKb)
}

function show(v,opts={}){
 closeSheet()
 if(drawerOpen){
  drawerOpen=false
  document.body.classList.remove('drawerOpen')
  const bd=by('sidebarBackdrop')
  if(bd)bd.hidden=true
 }
 if(fileViewerState.open&&!opts.keepFileViewer){
  fileViewerState.open=false
 }
 if(view==='chat'&&v!=='chat'&&selected){
  flushReadingPositionBeforeLeave(selected)
  readingStore?.cancelLocate('view_leave')
  if(!opts.discardDraft)saveChatDraft(selected)
 }
 if(HOME_TABS.includes(v))lastHomeTab=v
 if(v==='connect'&&HOME_TABS.includes(view))prev=view
 if(v!=='chat'){
  invalidatePendingAbort(selected)
  stopLiveStream()
  call('setActiveChat',{host:'',threadId:''}).catch(()=>{})
 }
 if(!fileViewerState.open)stopFileVersionPoll()
 if(v==='connect'){
  hideCollapsedInteractionBar()
  showNetPill('hide')
 }
 view=v
 syncSplitLayout()
 if(!isSplitLayout()){
  for(const s of HOME_TABS)by(s+'Btn').className=v===s?'on':''
 }
 if(v!=='chat'){closeComposerSuggest();imeComposing=false;selected=null;by('messages').textContent='';by('message').value='';autoGrow();updateScrollBottomBtn()}
 if(v==='connect'){by('pairError').textContent='';by('manual').hidden=true;by('paircode').value=''}
 if(isFilesVisible())ensureFilesLoaded()
 if(isTasksVisible()){renderTasks();scheduleCollabRefresh()}else{stopCollabRefresh()}
 if(isDevicesVisible()){renderDevices();renderOta();renderEncDraftToggle()}
 if(isInboxVisible())render()
}

window.back=()=>{
 if(suggestState.open){closeComposerSuggest();return true}
 if(!by('veil').hidden){by('cancel').click();return true}
 if(sheetClose){closeSheet();return true}
 if(returnBoard&&view==='chat'&&isTasksVisible()){
  restoreBoard()
  switchSidebarTab('inbox')
  return true
 }
 if(drawerOpen){closeDrawer();return true}
 if(fileViewerState.open){closeFileViewer();return true}
 if(view==='inbox')return false
 if(view==='files'||view==='tasks'||view==='devices'){show('inbox');return true}
 if(view==='connect'){show(prev||'inbox');return true}
 if(view==='chat'){
  const hadDraft=!!(selected&&(by('message').value.trim()||currentAttachments(selected).length||currentQuotes(selected).length))
  show('inbox')
  if(hadDraft)notice('已暂存本会话草稿，返回该会话自动恢复')
  return true
 }
 show('inbox')
 return true
}
if(by('connect')?.querySelector('.back'))by('connect').querySelector('.back').onclick=()=>window.back()
if(by('menuBtn'))by('menuBtn').onclick=()=>{
 if(isSplitLayout())return
 if(drawerOpen)closeDrawer()
 else openDrawer('inbox')
}
if(by('sidebarBackdrop'))by('sidebarBackdrop').onclick=()=>closeDrawer()
if(by('drawerClose'))by('drawerClose').onclick=()=>closeDrawer()
if(by('chatPlusBtn'))by('chatPlusBtn').onclick=()=>startNewChat(selected?{host:selected.d?.host}:{})
if(by('chatFilesBtn'))by('chatFilesBtn').onclick=()=>openCurrentWorkspaceFiles()
function openChatMoreSheet(){
 const s=selected
 if(!s)return
 openSheet({
  title:'会话操作',
  renderItems(box){
   box.textContent=''
   const add=(name,sub,fn,disabled=false)=>{
    const b=el('button','sheetOption'),cp=el('div','sheetOptCopy')
    b.type='button';b.disabled=!!disabled
    cp.append(el('span','sheetOptName',name),el('span','sheetOptSub',sub))
    b.append(cp)
    b.onclick=()=>{closeSheet();fn()}
    box.append(b)
   }
   add('刷新对话','同步最新消息与工具状态',()=>by('refreshChat')?.click(),!!s.picking)
   if(!s.new){
    const bm=workOnline(s.d)?getEligibleReadingBookmark(s.d,currentReadingScope(s)):null
    if(bm){
     add('继续阅读','回到上次阅读的正文段落',()=>triggerReadingResumeInChat(s,bm))
    }
    add('会话信息与上下文','查看上下文用量、模型运行统计与上下文压缩',()=>openSessionInspectorSheet(s))
   }
   add('浏览工作区文件','按需查看此工作区文件与 Git 改动',()=>openCurrentWorkspaceFiles())
  }
 })
}
if(by('chatMoreBtn'))by('chatMoreBtn').onclick=()=>openChatMoreSheet()
if(by('splitNewBtn'))by('splitNewBtn').onclick=()=>startNewChat()
function switchSidebarTab(tab){
 if(drawerOpen&&view==='chat'&&(tab==='inbox'||tab==='files')){
  lastHomeTab=tab
  syncSplitLayout()
  if(tab==='inbox')render()
  if(tab==='files')ensureFilesLoaded()
  stopCollabRefresh()
  return
 }
 if(isSplitLayout()&&view==='chat'){
  lastHomeTab=tab
  syncSplitLayout()
  if(tab==='inbox')render()
  if(tab==='files')ensureFilesLoaded()
  if(tab==='tasks'){renderTasks();scheduleCollabRefresh();syncAllDeviceTasks(false)}else{stopCollabRefresh()}
  if(tab==='devices'){renderDevices();renderOta();renderEncDraftToggle()}
  return
 }
 show(tab)
 if(tab==='files')ensureFilesLoaded()
 if(tab==='tasks')syncAllDeviceTasks(false)
}
if(by('chatTasksPill'))by('chatTasksPill').onclick=()=>switchSidebarTab('tasks')
// Global attention is a temporary board view. Never persist its filters.
function boardPosition(){
 return {list:by('taskList').scrollTop,pane:by('tasks').scrollTop}
}
function restoreBoard(){
 if(!returnBoard)return
 const old=returnBoard
 returnBoard=null
 taskMachineFilter=devices.some(d=>d.host===old.host&&d.pairId===old.pair)?old.host:''
 taskScopeFilter=old.scope
 boardStatus=old.status
 by('boardQuery').value=old.query
 boardExpanded=old.expanded
 doneVisibleCount=old.count
 restoreBoardTop=old.top
}
function openAttention(){
 if(by('sidebarLiveStrip').classList.contains('urgent')&&!returnBoard){
  returnBoard={scope:taskScopeFilter,host:taskMachineFilter,pair:devices.find(d=>d.host===taskMachineFilter)?.pairId,
   status:boardStatus,query:by('boardQuery').value,expanded:boardExpanded,count:doneVisibleCount,
   top:restoreBoardTop??boardPosition()}
  taskScopeFilter='all'
  taskMachineFilter=''
  boardStatus='pending'
  by('boardQuery').value=''
  boardExpanded=false
  doneVisibleCount=25
  restoreBoardTop={list:0,pane:0}
 }
 if(drawerOpen&&view==='chat'){
  openDrawer('tasks')
  syncAllDeviceTasks(false)
 }else switchSidebarTab('tasks')
}
by('sidebarLiveStrip').onclick=openAttention
by('addDevice').onclick=()=>show('connect')
by('devicesBtn').onclick=by('summary').onclick=()=>switchSidebarTab('devices')
by('tasksBtn').onclick=()=>{restoreBoard();switchSidebarTab('tasks')}
if(by('filesBtn'))by('filesBtn').onclick=()=>switchSidebarTab('files')
by('inboxBtn').onclick=()=>switchSidebarTab('inbox')
by('paste').onclick=()=>{by('manual').hidden=!by('manual').hidden;if(!by('manual').hidden)by('paircode').focus()}
by('scan').onclick=()=>Hub.invoke(0,'scan','{}')
by('pair').onclick=()=>window.pairWith(by('paircode').value)

window.pairWith=async value=>{
 if(pairing)return
 pairing=true;by('pairError').textContent='正在验证电脑并建立加密绑定…'
 const r=await call('pair',{value});pairing=false
 if(r.error){by('pairError').textContent=errors[r.error]||'配对失败';return}
 by('paircode').value='';setDevices(r.devices);notice('电脑已连接')
}

function makeTaskSync(){
 return {
  generation:'',cursor:0,lastSnapshotCursor:0,snapSeq:0,collabSeq:0,tasks:[],interactions:[],externalBusy:[],
  externalObs:null,externalReceivedMono:0,externalSeenAt:0,externalObsSeq:0,externalExpanded:false,
  lastSyncAt:0,error:'',partialWarning:'',streamId:0,retryTimer:null,backoffMs:2000,supported:true,
  interactionMeta:null,paging:null,inflightSnaps:new Map(),liveEvents:[],terminalInters:new Map(),
  collab:{state:'idle',note:'',items:[],total:0,offset:0,hasMore:false,loadingMore:false,fetchedAt:0,error:'',artifactsAllowed:false}
 }
}

function setDevices(list,{skipShow=false}={}){
 hideCollapsedInteractionBar()
 showNetPill('hide')
 stopAllTaskStreams()
 resetMessageSearchState({keepMode:false})
 fileReqSeq++;fileViewSeq++
 stopFileVersionPoll()
 revokeFileViewerAudioUrl()
 fileViewerState.open=false
 fileState.host='';fileState.loadedHost='';fileState.roots=[];fileState.rootId='';fileState.rootName='';fileState.entries=[];fileState.path='';fileState.hasParent=false;fileState.error=''
 clearGitState('')
 const prevHosts=new Set(devices.map(x=>x.host))
 devices=list.map(d=>({...d,rows:[],loading:true,healthReachable:false,modelCache:{},capabilities:[],harnesses:[],quota:null,taskSync:makeTaskSync()}))
 pruneVisits()
 const activeMap=new Map(devices.map(d=>[d.host,d]))
 for(const oldHost of prevHosts){
  if(!activeMap.has(oldHost)){
   activeHealthProbes.delete(oldHost)
   call('cancelHealth',{host:oldHost}).catch(()=>{})
   if(diagStore)diagStore.invalidateHost(oldHost)
  }
 }
 if(diagStore){
  diagStore.pruneToActiveHosts(activeMap)
  if(prefs.diagSummary){
   diagStore.importPersisted(prefs.diagSummary,activeMap)
   const pruned=diagStore.exportPersisted()
   if(JSON.stringify(pruned)!==JSON.stringify(prefs.diagSummary)){
    prefs.diagSummary=pruned
    scheduleSaveDiagSummary()
   }
  }
  for(const d of devices)diagStore.ensure(d.host,d.pairId||'',normTransport(d))
 }
 machineFilter='';taskMachineFilter=''
 filter='';by('search').value=''
 by('connect').querySelector('.back').hidden=false
 if(!skipShow)show(devices.length?'inbox':'connect')
 render()
 if(devices.length)orderedReconnectRecovery({reason:'boot'}).catch(()=>{})
}

// === C1: CROSS-SESSION MESSAGE SEARCH (INDEPENDENT FROM /list & /history) ===
const msgSearchState={
 active:false,
 gen:0,
 query:'',
 selectedHosts:new Set(),
 byHost:new Map(),
 debounceTimer:null
}

function clearMsgSearchTimers(){
 clearTimeout(msgSearchState.debounceTimer);msgSearchState.debounceTimer=null
 for(const st of msgSearchState.byHost.values()){
  if(st?.timer){clearTimeout(st.timer);st.timer=null}
 }
}

function resetMessageSearchState({keepMode=true}={}){
 msgSearchState.gen++
 clearMsgSearchTimers()
 msgSearchState.byHost.clear()
 msgSearchState.query=''
 if(!keepMode){
  msgSearchState.active=false
  msgSearchState.selectedHosts.clear()
 }
 syncMsgSearchUI()
}

function ensureDefaultMsgSearchHosts(){
 const validSet=new Set(devices.map(d=>d.host))
 for(const h of [...msgSearchState.selectedHosts]){
  if(!validSet.has(h))msgSearchState.selectedHosts.delete(h)
 }
 if(!msgSearchState.selectedHosts.size&&devices.length){
  const preferred=(machineFilter&&validSet.has(machineFilter))
   ?machineFilter
   :(devices.find(d=>d.online&&!d.authError)?.host||devices[0].host)
  if(preferred)msgSearchState.selectedHosts.add(preferred)
 }
}

function syncMsgSearchUI(){
 const active=!!msgSearchState.active
 const modeBtn=by('msgSearchModeBtn')
 const scopeBar=by('msgSearchScopeBar')
 const threadsEl=by('threads')
 const resultsEl=by('msgSearchResults')
 const searchInp=by('search')
 if(modeBtn){
  modeBtn.classList.toggle('on',active)
  modeBtn.textContent=active?'退出消息搜索':'搜消息'
  modeBtn.setAttribute('aria-pressed',String(active))
 }
 if(searchInp){
  searchInp.placeholder=active?'搜索消息正文（默认当前电脑）…':'搜索会话、项目或电脑…'
 }
 if(scopeBar)scopeBar.hidden=!active
 if(threadsEl)threadsEl.hidden=active
 if(resultsEl)resultsEl.hidden=!active
 if(active){
  ensureDefaultMsgSearchHosts()
  renderMessageSearchScopeBar()
  renderMessageSearchResults()
 }
}

function renderMessageSearchScopeBar(){
 const bar=by('msgSearchScopeBar')
 if(!bar||!msgSearchState.active)return
 bar.textContent=''
 bar.append(el('span','msgSearchScopeLabel','范围：'))
 for(const d of devices){
  const on=msgSearchState.selectedHosts.has(d.host)
  const chip=el('button','msgScopeChip'+(on?' on':'')+(!d.online?' offline':''),d.name+(!d.online?'（离线）':''))
  chip.type='button'
  chip.setAttribute('aria-pressed',String(on))
  chip.onclick=()=>{
   if(msgSearchState.selectedHosts.has(d.host)){
    if(msgSearchState.selectedHosts.size<=1){notice('至少保留一台电脑作为搜索范围');return}
    msgSearchState.selectedHosts.delete(d.host)
    const oldSt=msgSearchState.byHost.get(d.host)
    if(oldSt?.timer)clearTimeout(oldSt.timer)
    msgSearchState.byHost.delete(d.host)
   }else{
    msgSearchState.selectedHosts.add(d.host)
    if(msgSearchState.query){
     runHostMessageSearch(d.host,{append:false})
    }
   }
   renderMessageSearchScopeBar()
   renderMessageSearchResults()
  }
  bar.append(chip)
 }
}

function cancelHostMessageSearch(host){
 const st=msgSearchState.byHost.get(host)
 if(!st)return
 if(st.timer){clearTimeout(st.timer);st.timer=null}
 st.cancelled=true
 st.reqSeq=(st.reqSeq||0)+1
 st.status=st.hits?.length?'done':'cancelled'
 st.loadingMore=false
 st.coverageNote='已取消该电脑的本次搜索'
 renderMessageSearchResults()
}

function runMessageSearchAll(){
 if(!msgSearchState.active)return
 const q=by('search').value.trim()
 msgSearchState.gen++
 clearMsgSearchTimers()
 msgSearchState.byHost.clear()
 msgSearchState.query=q
 ensureDefaultMsgSearchHosts()
 renderMessageSearchScopeBar()
 if(!q){
  renderMessageSearchResults()
  return
 }
 for(const host of msgSearchState.selectedHosts){
  runHostMessageSearch(host,{append:false})
 }
}

function compareSemver(a,b){
 const pa=String(a||'0.0.0').split('.').map(x=>parseInt(x,10)||0)
 const pb=String(b||'0.0.0').split('.').map(x=>parseInt(x,10)||0)
 for(let i=0;i<3;i++){
  const d=(pa[i]||0)-(pb[i]||0)
  if(d!==0)return d<0?-1:1
 }
 return 0
}

async function runHostMessageSearch(host,{append=false}={}){
 const myGen=msgSearchState.gen
 const q=msgSearchState.query
 if(!msgSearchState.active||!q)return
 const d=devices.find(x=>x.host===host)
 if(!d)return
 let st=msgSearchState.byHost.get(host)
 if(!st||!append){
  if(st?.timer)clearTimeout(st.timer)
  st={
   status:'loading',hits:[],seenKeys:new Set(),nextCursor:null,hasMore:false,
   coverage:'',coverageNote:'',truncatedBy:'',error:'',loadingMore:false,
   reqSeq:(st?.reqSeq||0)+1,timer:null,cancelled:false,scannedSessions:0,totalAuthorizedSessions:0
  }
  msgSearchState.byHost.set(host,st)
 }else{
  if(!st.nextCursor||st.loadingMore)return
  if(st.timer)clearTimeout(st.timer)
  st.loadingMore=true
  st.cancelled=false
  st.reqSeq=(st.reqSeq||0)+1
 }
 const myReqSeq=st.reqSeq
 if(d.authError){
  st.status='error';st.error=d.authError;st.loadingMore=false
  renderMessageSearchResults();return
 }
 if(!d.online){
  st.status='offline';st.loadingMore=false
  renderMessageSearchResults();return
 }
 if(d.features&&d.features.messageSearch===false){
  st.status='unsupported';st.loadingMore=false
  renderMessageSearchResults();return
 }
 if(!d.features?.messageSearch&&d.version&&compareSemver(d.version,'0.12.0')<0){
  st.status='unsupported';st.loadingMore=false
  renderMessageSearchResults();return
 }
 renderMessageSearchResults()

 const timeoutMs=Number(window.__msgSearchTimeoutMs)>0?Number(window.__msgSearchTimeoutMs):6500
 let timedOut=false
 const timer=setTimeout(()=>{
  if(myGen!==msgSearchState.gen||st.reqSeq!==myReqSeq)return
  timedOut=true
  st.timer=null
  st.loadingMore=false
  st.status=st.hits.length?'done':'timeout'
  st.error='timeout'
  st.coverageNote='该电脑搜索超时（不影响其他电脑），可点击重试'
  renderMessageSearchResults()
 },timeoutMs)
 st.timer=timer

 const payload={host,query:q,limit:20}
 if(filter)payload.kind=filter
 if(append&&st.nextCursor)payload.cursor=st.nextCursor
 const res=await call('searchMessages',payload).catch(()=>({error:'offline'}))
 if(st.timer===timer){clearTimeout(timer);st.timer=null}
 // Strict stale-keyword / cancel / timeout guard: late results NEVER pollute new query or cancelled host!
 if(timedOut||myGen!==msgSearchState.gen||!msgSearchState.active||st.reqSeq!==myReqSeq||st.cancelled)return
 st.loadingMore=false
 if(!res||res.error){
  if(res?.error==='missing'){
   st.status='unsupported'
   st.error='unsupported'
  }else if(res?.error==='unauthorized'||res?.error==='certificate'){
   markDeviceAuthError(d,res.error)
   st.status='error'
   st.error=res.error
  }else{
   st.status=st.hits.length?'done':'error'
   st.error=res?.error||'offline'
  }
  renderMessageSearchResults()
  return
 }
 for(const hit of (res.hits||[])){
  const k=`${hit.threadId}|${hit.messageId}`
  if(st.seenKeys.has(k))continue
  st.seenKeys.add(k)
  st.hits.push(hit)
 }
 st.status='done'
 st.error=''
 st.nextCursor=res.nextCursor||null
 st.hasMore=!!res.hasMore
 st.coverage=(res.newerActivity?'partial':(res.coverage||'complete'))
 st.truncatedBy=res.truncatedBy||(res.newerActivity?'newer_activity':'')
 st.coverageNote=res.coverageNote||(res.newerActivity?'翻页期间有会话新增记录，可重新搜索覆盖最新消息':'')
 st.scannedSessions=Number(res.scannedSessions)||0
 st.totalAuthorizedSessions=Number(res.totalAuthorizedSessions)||0
 renderMessageSearchResults()
}

function appendHighlightedSnippet(container,snippet,matchStart,matchEnd){
 const text=String(snippet||'')
 if(Number.isInteger(matchStart)&&Number.isInteger(matchEnd)&&matchStart>=0&&matchEnd>matchStart&&matchEnd<=text.length){
  if(matchStart>0)container.append(document.createTextNode(text.slice(0,matchStart)))
  container.append(el('mark','msgSearchMark',text.slice(matchStart,matchEnd)))
  if(matchEnd<text.length)container.append(document.createTextNode(text.slice(matchEnd)))
 }else{
  container.textContent=text
 }
}

function renderMessageSearchResults(){
 const box=by('msgSearchResults')
 if(!box||!msgSearchState.active)return
 box.textContent=''
 if(!msgSearchState.query){
  box.append(el('div','msgSearchEmpty','输入关键词搜索历史消息正文。\n默认搜索当前电脑，可在上方勾选其他电脑并发检索。'))
  return
 }
 const hosts=[...msgSearchState.selectedHosts]
 if(!hosts.length){
  box.append(el('div','msgSearchEmpty','请先在上方选择要搜索的电脑。'))
  return
 }
 for(const host of hosts){
  const d=devices.find(x=>x.host===host)
  const st=msgSearchState.byHost.get(host)
  if(!d)continue
  const blk=el('div','msgSearchHostBlock')
  blk.dataset.searchHost=host
  const head=el('div','msgSearchHostHead')
  const meta=el('div','msgSearchHostMeta')
  meta.append(el('strong','',d.name))
  let badgeTxt=''
  if(!st||st.status==='loading')badgeTxt='搜索中…'
  else if(st.status==='offline')badgeTxt='电脑离线'
  else if(st.status==='unsupported')badgeTxt='旧版电脑端（暂不支持全文搜索）'
  else if(st.status==='timeout')badgeTxt='搜索超时'
  else if(st.status==='cancelled')badgeTxt='已取消'
  else if(st.status==='error')badgeTxt=errors[st.error]||'读取失败'
  else badgeTxt=`${st.hits.length} 条命中`+(st.coverage==='partial'?' · 部分范围':'')
  meta.append(el('span','',badgeTxt))
  head.append(meta)
  if(st&&(st.status==='loading'||st.loadingMore)){
   const cancelBtn=el('button','ghostSmall','取消');cancelBtn.type='button'
   cancelBtn.onclick=()=>cancelHostMessageSearch(host)
   head.append(cancelBtn)
  }else if(st&&(st.status==='timeout'||st.status==='error'||st.status==='cancelled')){
   const retryBtn=el('button','ghostSmall','重试');retryBtn.type='button'
   retryBtn.onclick=()=>runHostMessageSearch(host,{append:false})
   head.append(retryBtn)
  }
  blk.append(head)

  if(!st||st.status==='loading'){
   blk.append(el('div','msgSearchStatus','正在检索已授权会话中的消息…'))
  }else if(st.status==='offline'){
   blk.append(el('div','msgSearchStatus warn','当前电脑离线，未拉取历史记录（手机不常驻全部历史）。'))
  }else if(st.status==='unsupported'){
   blk.append(el('div','msgSearchStatus warn','此电脑端版本低于 0.12.0，仅支持本地标题筛选，不支持服务端消息正文搜索。'))
  }else if(st.status==='timeout'){
   blk.append(el('div','msgSearchStatus warn',st.coverageNote||'该电脑搜索超时，不影响其他电脑结果。'))
  }else if(st.status==='cancelled'){
   blk.append(el('div','msgSearchStatus','已取消该电脑的本次搜索。'))
  }else if(st.status==='error'){
   const msg=st.error==='certificate'?errors.certificate:st.error==='unauthorized'?'配对权限已失效，请重新核对配对状态。':`读取失败（${errors[st.error]||st.error||'未知错误'}）`
   blk.append(el('div','msgSearchStatus warn',msg))
  }else{
   if(st.coverageNote){
    blk.append(el('div','msgSearchStatus warn',st.coverageNote))
   }
   if(!st.hits.length){
    const zeroText=st.coverage==='partial'
     ?'当前扫描范围内未找到匹配消息（仅覆盖部分历史）。'
     :`在 ${st.scannedSessions} 条已授权会话中未找到匹配消息。`
    blk.append(el('div','msgSearchStatus',zeroText))
   }else{
    for(const hit of st.hits){
     const card=el('div','msgSearchHitCard')
     card.dataset.hitThreadId=hit.threadId
     card.dataset.hitMsgId=hit.messageId
     const top=el('div','msgSearchHitTop')
     top.append(
      badge(hit.kind,d),
      el('span','msgSearchHitTitle',hit.title||'未命名会话'),
      el('span','',hit.role==='user'?'我':'AI'),
      el('time','',hit.time?when(hit.time):'')
     )
     const snip=el('div','msgSearchSnippet')
     appendHighlightedSnippet(snip,hit.snippet,hit.matchStart,hit.matchEnd)
     const acts=el('div','msgSearchHitActs')
     if(hit.partialHistory)acts.append(el('span','tag roTag','部分历史'))
     const jumpBtn=el('button','msgActBtn','定位');jumpBtn.type='button'
     const openHit=()=>{
      const existingRow=(d.rows||[]).find(r=>r.id===hit.threadId)||{
       id:hit.threadId,kind:hit.kind,title:hit.title,workspace:hit.workspace,
       projectId:hit.projectId,rootId:hit.rootId,time:hit.time,direct:true
      }
      openChat(d,existingRow,{locateMessageId:hit.messageId,locateSnippet:hit.snippet,locateTime:hit.time})
     }
     jumpBtn.onclick=openHit
     const quoteBtn=el('button','msgActBtn','引用');quoteBtn.type='button'
     quoteBtn.onclick=()=>{
      if(d.authError){notice('来源电脑授权已失效，无法引用');return}
      const rowStub=(d.rows||[]).find(r=>r.id===hit.threadId)||{
       id:hit.threadId,kind:hit.kind,title:hit.title,workspace:hit.workspace,
       projectId:hit.projectId,rootId:hit.rootId
      }
      const qRec=buildMessageQuote(d,rowStub,{id:hit.messageId,role:hit.role,text:hit.snippet},{revision:hit.revision,partial:hit.partialHistory},{targetSession:selected})
      if(!qRec)return
      if(selected&&view==='chat'&&!by('composerWrap')?.hidden&&!by('message').disabled){
       ensureActiveWritableDraft(selected)
       draftMgr.addQuote(selected.draftId,qRec)
       renderQuotes(selected);paintState(selected)
       if(drawerOpen){drawerOpen=false;document.body.classList.remove('drawerOpen');if(by('sidebarBackdrop'))by('sidebarBackdrop').hidden=true}
       by('message')?.focus()
       notice('已加入搜索命中引用')
      }else{
       openHandoffNewSheet(d,rowStub,{id:hit.messageId,role:hit.role,text:hit.snippet},{revision:hit.revision,partial:hit.partialHistory})
      }
     }
     acts.append(jumpBtn,quoteBtn)
     card.append(top,snip,acts)
     blk.append(card)
    }
    if(st.hasMore){
     const moreBtn=el('button','msgSearchMoreBtn',st.loadingMore?'加载更多中…':'加载更多命中')
     moreBtn.type='button'
     moreBtn.disabled=!!st.loadingMore
     moreBtn.onclick=()=>runHostMessageSearch(host,{append:true})
     blk.append(moreBtn)
    }
   }
  }
  box.append(blk)
 }
}

if(by('msgSearchModeBtn')){
 by('msgSearchModeBtn').onclick=()=>{
  msgSearchState.active=!msgSearchState.active
  if(msgSearchState.active){
   syncMsgSearchUI()
   by('search')?.focus()
   if(by('search')?.value.trim())runMessageSearchAll()
  }else{
   resetMessageSearchState({keepMode:false})
   render()
  }
 }
}

let queryTimer
function reset(){
 if(msgSearchState.active){
  clearTimeout(msgSearchState.debounceTimer)
  msgSearchState.gen++
  clearMsgSearchTimers()
  const q=by('search').value.trim()
  if(!q){
   msgSearchState.query=''
   msgSearchState.byHost.clear()
   renderMessageSearchResults()
   return
  }
  msgSearchState.debounceTimer=setTimeout(runMessageSearchAll,220)
  return
 }
 limit=60;by('threads').scrollTop=0;render()
 clearTimeout(queryTimer)
 queryTimer=setTimeout(refresh,220)
}
by('search').oninput=reset

by('viewFilterBtn').onclick=()=>openSheet({
 title:'会话列表筛选',
 renderItems(box){
  box.textContent=''
  const opts=[
   {id:'all',name:'全部会话',sub:'默认隐藏已归档与移出列表的会话'},
   {id:'favorite',name:'仅看收藏',sub:'只显示星标收藏的会话'},
   {id:'archived',name:'已归档 / 已隐藏',sub:'可随时还原回默认列表'}
  ]
  for(const o of opts){
   const on=viewFilter===o.id
   const b=el('button','sheetOption'+(on?' on':''))
   const cp=el('div','sheetOptCopy')
   cp.append(el('span','sheetOptName',o.name),el('span','sheetOptSub',o.sub))
   const ck=el('div','sheetCheck');if(on)ck.append(icon('check'))
   b.append(cp,ck)
   b.onclick=()=>{
    viewFilter=o.id
    by('viewFilterBtn').textContent=o.id==='all'?'全部':o.id==='favorite'?'收藏':'归档'
    by('viewFilterBtn').classList.toggle('on',o.id!=='all')
    closeSheet();render();refresh()
   }
   box.append(b)
  }
  const wb=el('button','sheetOption'),wcp=el('div','sheetOptCopy')
  wcp.append(el('span','sheetOptName','最近工作台与草稿'),el('span','sheetOptSub','查看草稿、最近会话与工作台记录设置'))
  wb.append(wcp)
  wb.onclick=()=>{closeSheet();openWorkbench()}
  box.append(wb)
 }
})

function badge(k,d){
 const meta=harnessMeta(k,d)
 const isBuiltin=k==='Codex'||k==='Antigravity'||k==='Pi'
 const a=el('div','badge '+(icons[k]?k:'customBadge'))
 if(!isBuiltin){
  a.style.color=meta.color
  a.style.backgroundColor=meta.bg
 }
 if(icons[k])a.append(icon(k))
 else a.append(el('span','badgeGlyph',meta.short||meta.name.slice(0,2).toUpperCase()))
 return a
}
function when(t){
 if(!t)return ''
 const delta=(Date.now()-t)/60000,d=new Date(t)
 if(delta<1)return '刚刚'
 if(delta<60)return Math.floor(delta)+' 分钟前'
 if(d.toDateString()===new Date().toDateString())return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')
 return (d.getFullYear()!==new Date().getFullYear()?d.getFullYear()+'/':'')+(d.getMonth()+1)+'/'+d.getDate()
}
function fmtDur(ms){
 const s=Math.max(0,ms)/1000
 if(s<60)return s<10?s.toFixed(1)+'s':Math.round(s)+'s'
 const m=Math.floor(s/60),rem=Math.floor(s%60)
 return `${String(m).padStart(2,'0')}:${String(rem).padStart(2,'0')}`
}

// === M1 + M2: MULTI-DEVICE TASK LEDGER SYNC & WATCH ===
const ACTIVE_TASK_STATUSES=['accepted','running','waiting_approval','waiting_input','aborting']
const TERMINAL_TASK_STATUSES=new Set(['succeeded','failed','aborted','acknowledged'])
const PENDING_RECHECK_DEADLINE_MS=90000
const hostReconcileTimers=new Map() // host -> timerId
const reconcilingHosts=new Set()
const queuedHosts=new Set()
const pendingLookupCounts=new Map()
const localVerifyOps=new Map() // `${host}|${cid}` -> {host,clientRequestId,op,kind,threadId,at,reason,deviceName}

function isActiveTaskStatus(st){
 return ACTIVE_TASK_STATUSES.includes(st)
}

// N2: Monotonic task merge — never allow an older statusVersion or stale active lookup to regress a terminal task!
function mergeTaskRecord(ts,incoming){
 if(!incoming||!incoming.taskId)return false
 const idx=ts.tasks.findIndex(t=>t.taskId===incoming.taskId)
 if(idx<0){
  ts.tasks.unshift(incoming)
  return true
 }
 const cur=ts.tasks[idx]
 const curVer=Number(cur.statusVersion)||0
 const incVer=Number(incoming.statusVersion)||0
 if(TERMINAL_TASK_STATUSES.has(cur.status)&&isActiveTaskStatus(incoming.status)){
  return false
 }
 if(curVer>0&&incVer>0&&incVer<curVer){
  return false
 }
 if(TERMINAL_TASK_STATUSES.has(cur.status)&&curVer>0&&incVer===curVer&&incoming.status!==cur.status){
  return false
 }
 ts.tasks[idx]=incoming
 return true
}

// Interaction expiry timestamps are in the issuing device's clock domain.
function taskNow(d){
 const clock=d?.taskSync?.boardClock
 return clock?clock.server+performance.now()-clock.at:Date.now()
}

function updateTasksBadge(){
 checkPickerScope?.()
 const lib=window.AgentHubTaskSync
 const {pending:urgent,running}=lib.projectBoard(lib.groupTasksForView({devices,now:taskNow})).counts
 const total=urgent+running
 const b=by('tasksBadge')
 if(b){
  b.hidden=!total
  b.textContent=total>99?'99+':String(total)
 }
 const pill=by('chatTasksPill'),dot=by('chatTasksDot'),cnt=by('chatTasksCount')
 if(pill&&dot&&cnt){
  pill.hidden=!total
  pill.classList.toggle('urgent',urgent>0)
  dot.className='stDot '+(urgent>0?'awaiting':'running')
  cnt.textContent=total>99?'99+':String(total)
 }
 const strip=by('sidebarLiveStrip'),sDot=by('sidebarLiveDot'),sText=by('sidebarLiveText')
 if(strip&&sDot&&sText){
  strip.hidden=!total
  strip.classList.toggle('urgent',urgent>0)
  sDot.className='stDot '+(urgent>0?'awaiting':'running')
  const count=urgent||running
  sText.textContent=(urgent?'待确认 ':'运行中 ')+(count>99?'99+':count)
  strip.setAttribute('aria-label','查看任务，'+urgent+' 项待确认，'+running+' 项运行中')
 }
 if(prefs.compactRail)syncRailModeUI()
 updateChatPendingBanner()
}

function applyTaskEventToDevice(d,ev){
 const ts=d.taskSync
 if(!ts||!ev)return false
 if(ev.type==='task_metrics'){
  if(!d.online||d.authError||ts.error||!d.pairId||ev.pairId!==d.pairId||
     !ts.generation||ev.generation!==ts.generation||!Array.isArray(ev.samples))return false
  const received=performance.now()
  const samples=new Map()
  for(const s of ev.samples){
   if(typeof s?.taskId!=='string'||!Number.isSafeInteger(s.elapsedMs)||s.elapsedMs<0)continue
   samples.set(s.taskId,{elapsed:s.elapsedMs,rate:Number.isFinite(s.tps)&&s.tps>0?s.tps:0})
  }
  ts.measurement={received,samples,pairId:d.pairId,generation:ts.generation}
  if(isTasksVisible())tickBoard()
  return true
 }
 const syncLib=window.AgentHubTaskSync
 if(ev.type==='snapshot'&&ev.snapshot){
  const s=ev.snapshot
  // S4 + F01: Reject out-of-order older snapshots or mismatched pairing, and ALWAYS replay live events
  // received at or above snapshot.cursor in the same generation so concurrent refreshes NEVER drop newer prompts!
  if(s.pairId&&d.pairId&&s.pairId!==d.pairId)return false
  const snapGen=s.generation||''
  const snapCur=typeof s.cursor==='number'?s.cursor:0
  const genChanged=!!(snapGen&&ts.generation&&snapGen!==ts.generation)
  if(!genChanged&&snapGen&&ts.generation&&snapGen===ts.generation&&ts.lastSnapshotCursor>0&&snapCur<ts.lastSnapshotCursor&&!ev.allowSameCursor){
   return false
  }
  const prevActiveTasks=Array.isArray(ts.tasks)?ts.tasks.filter(t=>t&&t.taskId&&['accepted','running','waiting_approval','waiting_input','aborting'].includes(t.status)):[]
  const combinedBuffered=[
   ...(genChanged?[]:(Array.isArray(ts.liveEvents)?ts.liveEvents:[])),
   ...(Array.isArray(ev.bufferedEvents)?ev.bufferedEvents:[])
  ]
  if(syncLib){
   // A retry of the same incomplete snapshot only contains page one.
   // Retain already-loaded approvals until pagination commits the authoritative set.
   const sameSnapshot=ev.partial&&s.interactionMeta?.pendingHasMore&&
    s.pairId&&s.pairId===d.pairId&&s.pairId===ts.snapshotPair&&
    snapGen&&snapGen===ts.generation&&snapCur===ts.lastSnapshotCursor&&snapCur===ts.cursor
   const merged=syncLib.reconcileSnapshotInteractions({
    extraPages:sameSnapshot?[ts.interactions.filter(i=>i.status==='pending')]:[],
    initialPending:Array.isArray(s.pendingInteractions)?s.pendingInteractions:null,
    initialVerify:Array.isArray(s.verifyInteractions)?s.verifyInteractions:null,
    legacyInteractions:Array.isArray(s.interactions)?s.interactions:[],
    bufferedEvents:combinedBuffered,
    existingTerminalVersions:genChanged?null:ts.terminalInters,
    snapshotGeneration:snapGen,
    snapshotCursor:snapCur,
    now:Number.isSafeInteger(s.serverTime)?s.serverTime:taskNow(d)
   })
   if(!genChanged&&snapGen&&ts.generation&&snapGen===ts.generation&&ts.cursor>merged.highestCursor&&!ev.allowSameCursor){
    return false
   }
   if(genChanged){
    ts.terminalInters=new Map()
    ts.liveEvents=[]
    ts.paging=null
    ts.lastSnapshotCursor=0
   }
   ts.generation=snapGen
   ts.lastSnapshotCursor=Math.max(genChanged?0:(ts.lastSnapshotCursor||0),snapCur)
   ts.cursor=Math.max(genChanged?0:ts.cursor,merged.highestCursor)
   ts.tasks=Array.isArray(s.tasks)?s.tasks.slice():[]
   ts.interactionMeta=s.interactionMeta||null
   ts.interactions=merged.interactions
   ts.terminalInters=merged.terminalVersions
   for(const tk of merged.taskUpdates)mergeTaskRecord(ts,tk)
   if(!ev.partial&&Array.isArray(ts.liveEvents)){
    ts.liveEvents=ts.liveEvents.filter(e=>(Number(e?.cursor)||0)>snapCur)
   }
  }else{
   if(!genChanged&&snapGen&&ts.generation&&snapGen===ts.generation&&snapCur<ts.cursor&&!ev.allowSameCursor){
    return false
   }
   if(genChanged){
    ts.terminalInters=new Map()
    ts.liveEvents=[]
    ts.paging=null
    ts.lastSnapshotCursor=0
   }
   ts.generation=snapGen
   ts.lastSnapshotCursor=Math.max(genChanged?0:(ts.lastSnapshotCursor||0),snapCur)
   ts.cursor=snapCur
   ts.tasks=Array.isArray(s.tasks)?s.tasks.slice():[]
   ts.interactionMeta=s.interactionMeta||null
   ts.interactions=Array.isArray(s.interactions)?s.interactions:[]
  }
  // W3 (0.7.11): In BOTH syncLib and fallback paths, preserve active tasks omitted by truncated snapshots & backfill via tasksLookup!
  if(s.taskMeta&&s.taskMeta.activeComplete===false&&prevActiveTasks.length){
   const seenIds=new Set(ts.tasks.map(t=>t?.taskId).filter(Boolean))
   for(const oldTk of prevActiveTasks){
    if(!seenIds.has(oldTk.taskId)){
     ts.tasks.push(oldTk)
     call('tasksLookup',{host:d.host,taskId:oldTk.taskId}).then(lk=>{
      if(lk?.found&&lk.task)applyTaskEventToDevice(d,{type:'task_updated',pairId:d.pairId,generation:snapGen,payload:{task:lk.task}})
     }).catch(()=>{})
    }
   }
  }
  ts.snapshotPair=s.pairId||''
  if(!ev.partial)ts.partialWarning=''
  const activeThreads=new Set(ts.tasks.filter(t=>isActiveTaskStatus(t.status)&&t.threadId).map(t=>t.threadId))
  const nowMono=performance.now()
  ts.externalObsSeq=(ts.externalObsSeq||0)+1
  if(s.externalObservation&&typeof s.externalObservation==='object'){
   ts.externalObs={...s.externalObservation}
   ts.externalReceivedMono=nowMono
   ts.externalSeenAt=nowMono
   if(s.externalObservation.state!=='unavailable'){
    ts.externalBusy=(Array.isArray(s.externalBusy)?s.externalBusy:[]).filter(ext=>ext&&ext.threadId&&!activeThreads.has(ext.threadId))
   }
  }else{
   ts.externalObs=null
   ts.externalBusy=(Array.isArray(s.externalBusy)?s.externalBusy:[]).filter(ext=>ext&&ext.threadId&&!activeThreads.has(ext.threadId))
   ts.externalReceivedMono=nowMono
   ts.externalSeenAt=nowMono
  }
  ts.lastSyncAt=Date.now();ts.error='';ts.supported=true
  if(genChanged)ts.measurement=null
  ts.boardClock=Number.isSafeInteger(s.serverTime)?{server:s.serverTime,at:performance.now()}:null
  if(s.features&&typeof s.features==='object'){
   d.serverFeatures={...(d.serverFeatures||{}),...s.features}
  }
  if(s.permissions){
   if('control' in s.permissions){d.control=!!s.permissions.control;d.controlKnown=true}
   else if(d.control===undefined)d.control=false
   if('approve' in s.permissions)d.approve=!!s.permissions.approve
   if('upload' in s.permissions)d.upload=!!s.permissions.upload
   if('collab' in s.permissions)d.collab=!!s.permissions.collab
   if('artifacts' in s.permissions)d.artifacts=!!s.permissions.artifacts
  }
  // R1 (0.7.7): Feed snapshot tasks into the unified receipt handler so pending_bind / checking submissions reconcile automatically!
  if(typeof msgQueue!=='undefined'&&typeof applyUnifiedReceipt==='function'){
   for(const tk of ts.tasks||[]){
    if(tk&&(tk.clientRequestId||tk.taskId)){
     const hasSub=(tk.clientRequestId&&msgQueue.findByRequest(d.host,tk.clientRequestId,d.pairId||''))
      ||(tk.taskId&&msgQueue.findByTask(d.host,tk.taskId,d.pairId||''))
     if(hasSub){
      applyUnifiedReceipt({d,clientRequestId:tk.clientRequestId||'',taskId:tk.taskId||'',task:tk,source:'task_snapshot',fromDelayed:true})
     }
    }
   }
  }
  syncOpenInteractionSheetForDevice(d)
  updateTasksBadge()
  if(isTasksVisible())renderTasks()
  if(selected&&!selected.new&&!selected.live&&selected.d?.host===d.host&&(ts.tasks||[]).some(tk=>tk&&tk.threadId===selected.r?.id&&tk.status==='failed')){
   renderMessages(selected)
  }
  return true
 }
 if(ev.type==='replay_done')return true
 if(ev.type==='sync_error'){
  ts.measurement=null
  ts.error=ev.error||'offline'
  if(isTasksVisible())renderTasks()
  return true
 }
 if(ev.type==='cursor_expired'){
  ts.generation=''
  ts.lastSnapshotCursor=0
  ts.liveEvents=[]
  ts.paging=null
  syncDeviceTasks(d,true)
  return true
 }
 if(ev.pairId&&d.pairId&&ev.pairId!==d.pairId)return false
 if(ev.generation&&ts.generation&&ev.generation!==ts.generation)return false
 if(ev.generation&&!ts.generation)ts.generation=ev.generation
 // F01: Persist recent live incremental events for this generation AND buffer into active snapshot/paging calls!
 if(!Array.isArray(ts.liveEvents))ts.liveEvents=[]
 if(typeof ev.cursor==='number'&&ev.cursor>0){
  ts.liveEvents.push(ev)
  if(ts.liveEvents.length>500)ts.liveEvents.splice(0,ts.liveEvents.length-500)
 }
 if(ts.inflightSnaps&&ts.inflightSnaps.size){
  for(const rec of ts.inflightSnaps.values())rec.buffered.push(ev)
 }
 if(ts.paging&&ts.paging.generation===ts.generation){
  ts.paging.buffered.push(ev)
 }
 if(typeof ev.cursor==='number'){
  if(ev.cursor<=ts.cursor)return false
  ts.cursor=ev.cursor
 }
 ts.lastSyncAt=Date.now();ts.error=''
 const p=ev.payload||{}
 if(p.task){
  const merged=mergeTaskRecord(ts,p.task)
  if(merged&&p.task.threadId&&!isActiveTaskStatus(p.task.status)){
   ts.externalBusy=(ts.externalBusy||[]).filter(e=>e.threadId!==p.task.threadId)
  }
  // R1 (0.7.7): Reconcile matching submission & migrate follow-up draft B on delayed thread binding!
  const tk=p.task
  if(tk&&(tk.clientRequestId||tk.taskId)){
   const hasSub=(tk.clientRequestId&&msgQueue.findByRequest(d.host,tk.clientRequestId,d.pairId||''))
    ||(tk.taskId&&msgQueue.findByTask(d.host,tk.taskId,d.pairId||''))
   if(hasSub){
    applyUnifiedReceipt({d,clientRequestId:tk.clientRequestId||'',taskId:tk.taskId||'',task:tk,source:'task_event',fromDelayed:true})
   }else if(selected&&!selected.new&&!selected.live&&selected.d?.host===d.host&&tk.threadId===selected.r?.id&&tk.status==='failed'){
    renderMessages(selected)
   }
  }
 }
 if(p.interaction){
  const now=taskNow(d)
  const rawInter=p.interaction
  const knownTermVer=ts.terminalInters?.get(rawInter.interactionId)||0
  const idx=ts.interactions.findIndex(i=>i.interactionId===rawInter.interactionId)
  const existing=idx>=0?ts.interactions[idx]:null
  const merged=syncLib?syncLib.mergeInteractionState(existing,rawInter,now):rawInter
  if(merged&&knownTermVer>0&&(Number(merged.version)||1)<=knownTermVer&&!(syncLib&&syncLib.isTerminalInteractionStatus(merged.status))){
   // Never resurrect an already-answered or expired interaction from an older event/page!
  }else if(merged&&(merged.status==='pending'||merged.status==='verify')){
   if(idx>=0)ts.interactions[idx]=merged
   else ts.interactions.unshift(merged)
   if(syncLib)ts.interactions=syncLib.sortInteractions(ts.interactions)
   if(active&&!ev.replay&&!existing){
    if(merged.status==='pending')notice(`${d.name}：${merged.type==='user_input'?'有新提问等待回答':'有一项操作等待审批'}`)
    else notice(`${d.name}：回复未确认送达工具，已转入「待核实」`)
   }
  }else if(merged){
   if(ts.terminalInters)ts.terminalInters.set(merged.interactionId,Math.max(knownTermVer,Number(merged.version)||1))
   if(idx>=0)ts.interactions.splice(idx,1)
  }
  syncOpenInteractionSheetForDevice(d,merged||rawInter)
 }
 updateTasksBadge()
 if(isTasksVisible())renderTasks()
 return true
}

// N3: Shared per-device retry scheduler for both snapshot failures and SSE disconnects
function scheduleTaskSyncRetry(d){
 const ts=d?.taskSync
 if(!ts||!active||watchState.watching||!ts.supported)return
 if(['unauthorized','certificate','missing'].includes(ts.error))return
 clearTimeout(ts.retryTimer)
 const base=Math.max(2000,ts.backoffMs||2000)
 const wait=base+Math.floor(Math.random()*800)
 ts.backoffMs=Math.min(30000,base*2)
 ts.retryTimer=setTimeout(()=>syncDeviceTasks(d,true),wait)
}

function attachTaskStream(d){
 const ts=d.taskSync
 if(!ts||!ts.supported||!ts.generation||!active||watchState.watching)return
 if(ts.streamId)return
 const streamId=++seq
 ts.streamId=streamId
 taskStreams.set(streamId,d.host)
 Hub.invoke(streamId,'taskStream',JSON.stringify({host:d.host,generation:ts.generation,afterCursor:ts.cursor,liveMetrics:true}))
}

async function syncDeviceTasks(d,openStream=true,attempt=0){
 const ts=d.taskSync
 if(!ts)return
 const reqSeq=++ts.snapSeq
 // F01: Start capturing incremental events BEFORE issuing the first-page request!
 const inflightRec={buffered:[]}
 if(!ts.inflightSnaps)ts.inflightSnaps=new Map()
 ts.inflightSnaps.set(reqSeq,inflightRec)
 let r
 try{
  r=await call('tasksSnapshot',{host:d.host,limit:50,pendingLimit:50,verifyLimit:50})
 }finally{
  ts.inflightSnaps.delete(reqSeq)
 }
 if(ts.snapSeq!==reqSeq||d.authError||!devices.includes(d)||d.taskSync!==ts)return
 if(r.error){
  if(r.error==='missing'){ts.supported=false;ts.error='';clearTimeout(ts.retryTimer);return}
  ts.error=r.error
  if(['unauthorized','certificate'].includes(r.error)){
   markDeviceAuthError(d,r.error)
  }else if(['offline','timeout','tls','etNoNode','etNoComputer'].includes(r.error)){
   d.online=false
   d.error=r.error
   d.connUncertain=true
   if(isTasksVisible()||(view==='chat'&&selected?.d?.host===d.host)){
    scheduleNetPillReconnecting(connPhaseLabel(d),1500)
   }
   if(openStream||!ts.streamId)scheduleTaskSyncRetry(d)
  }else if(openStream||!ts.streamId){
   scheduleTaskSyncRetry(d)
  }
  if(view==='chat'&&selected?.d?.host===d.host)paintState(selected)
  if(isTasksVisible())renderTasks()
  return
 }
 const wasOffline=!d.online||!!d.error||!!d.connUncertain
 d.online=true
 d.error=''
 d.connUncertain=false
 d.authError=''
 if(wasOffline){
  showNetPill('ok',`${d.name} 已恢复连接`)
  if(d.apiVersion>=2&&active){
   reconcilePendingOps(d.host)
   reconcilePendingUploads(d.host)
  }
 }
 if(d.control===undefined)d.control=false
 clearTimeout(ts.retryTimer)
 ts.supported=true;ts.error='';ts.backoffMs=2000

 const meta=r.interactionMeta||null
 const needsPaging=!!(meta&&!meta.complete)
 // F01: Check whether page-1 snapshot was accepted! If rejected (e.g. older cursor than live stream), ABORT pagination!
 const accepted=applyTaskEventToDevice(d,{
  type:'snapshot',snapshot:r,partial:needsPaging,bufferedEvents:inflightRec.buffered
 })
 // W4 (0.7.11): When authenticated tasksSnapshot recovers an offline/errored device while staying on Tasks tab,
 // immediately refresh device capabilities/sessions AND sync collaboration list without requiring tab switch or manual refresh!
 if(wasOffline){
  if(typeof refresh==='function'&&!d._reconnectingMeta){
   d._reconnectingMeta=true
   Promise.resolve().then(()=>refresh({targetHost:d.host})).catch(()=>{}).finally(()=>{d._reconnectingMeta=false})
  }
  if(typeof syncDeviceCollab==='function'&&(d.collab||d.serverFeatures?.collab)&&d.collab!==false){
   syncDeviceCollab(d,false)
  }
  if(isTasksVisible()&&typeof scheduleCollabRefresh==='function'){
   scheduleCollabRefresh()
  }
 }
 if(!accepted){
  ts.paging=null
  if(active&&!watchState.watching&&!ts.streamId)attachTaskStream(d)
  return
 }
 if(!needsPaging){
  ts.paging=null
  ts.partialWarning=''
  if(active&&!watchState.watching&&!ts.streamId)attachTaskStream(d)
  return
 }

 // F01 + F02: Pin multi-page fetch to same generation + snapshotCursor, keep all buffered deltas since request start,
 // and COMMIT pending pages immediately once pending completes so verify-page failures NEVER drop active prompts!
 const snapGen=r.generation||''
 const snapCur=typeof r.cursor==='number'?r.cursor:0
 const snapPair=r.pairId||d.pairId||''
 ts.paging={generation:snapGen,snapshotCursor:snapCur,buffered:inflightRec.buffered.slice(),reqSeq}
 if(active&&!watchState.watching&&!ts.streamId)attachTaskStream(d)

 const fetchBucket=async(bucket,firstCursor)=>{
  const pages=[]
  let cursorToken=firstCursor
  let guard=0
  while(cursorToken&&guard<30){
   guard++
   const pg=await call('tasksSnapshot',{
    host:d.host,
    snapshotGeneration:snapGen,
    snapshotCursor:snapCur,
    interactionBucket:bucket,
    interactionCursor:cursorToken,
    pageLimit:50
   })
   if(ts.snapSeq!==reqSeq)return {aborted:true,pages}
   if(pg.error)return {error:pg.error,pages}
   if(pg.snapshotExpired)return {expired:true,reason:pg.reason||'expired',pages}
   pages.push(pg)
   cursorToken=pg.hasMore?pg.nextCursor:null
  }
  return {ok:true,pages,truncated:!!cursorToken,remainingCursor:cursorToken||null}
 }

 const syncLib=window.AgentHubTaskSync
 const commitPages=(pendingPages,verifyPages,metaPatch)=>{
  // F01: Secondary check on pairId, generation, reqSeq, and cursor monotonicity BEFORE merging!
  if(ts.snapSeq!==reqSeq)return false
  if(snapPair&&d.pairId&&snapPair!==d.pairId)return false
  if(snapGen&&ts.generation&&snapGen!==ts.generation)return false
  const buffered=[...(Array.isArray(ts.liveEvents)?ts.liveEvents:[]),...(ts.paging?.buffered||[])]
  if(syncLib){
   const merged=syncLib.reconcileSnapshotInteractions({
    initialPending:r.pendingInteractions,
    initialVerify:r.verifyInteractions,
    legacyInteractions:r.interactions,
    extraPages:[...pendingPages,...verifyPages],
    bufferedEvents:buffered,
    existingTerminalVersions:ts.terminalInters,
    snapshotGeneration:snapGen,
    snapshotCursor:snapCur,
    now:taskNow(d)
   })
   // If live cursor advanced BEYOND anything captured in buffered deltas, do NOT overwrite with stale merge — refetch!
   if(ts.cursor>merged.highestCursor){
    return 'stale'
   }
   ts.interactions=merged.interactions
   ts.terminalInters=merged.terminalVersions
   if(merged.highestCursor>ts.cursor)ts.cursor=merged.highestCursor
   for(const tk of merged.taskUpdates)mergeTaskRecord(ts,tk)
   if(metaPatch?.complete&&Array.isArray(ts.liveEvents)){
    ts.liveEvents=ts.liveEvents.filter(e=>(Number(e?.cursor)||0)>snapCur)
   }
  }
  ts.interactionMeta={...meta,...metaPatch}
  syncOpenInteractionSheetForDevice(d)
  updateTasksBadge()
  if(isTasksVisible())renderTasks()
  if(selected&&!selected.new&&!selected.live&&selected.d?.host===d.host&&(ts.tasks||[]).some(tk=>tk&&tk.threadId===selected.r?.id&&tk.status==='failed')){
   renderMessages(selected)
  }
  return true
 }

 // Step 1: Fetch and IMMEDIATELY commit all active pending pages!
 let resPend={ok:true,pages:[],truncated:false,remainingCursor:null}
 if(meta.pendingHasMore&&meta.pendingNextCursor){
  resPend=await fetchBucket('pending',meta.pendingNextCursor)
 }
 if(resPend.aborted)return
 if(resPend.expired){
  ts.paging=null
  if(attempt<2)return syncDeviceTasks(d,openStream,attempt+1)
  ts.partialWarning='快照水位已过期，请点刷新重新同步'
  if(isTasksVisible())renderTasks()
  return
 }
 if(resPend.error){
  ts.paging=null
  ts.partialWarning='部分待办分页拉取中断，已保留当前已显示的待办并自动重试'
  scheduleTaskSyncRetry(d)
  if(isTasksVisible())renderTasks()
  return
 }

 const pendCommit=commitPages(resPend.pages,[],{
  pendingHasMore:!!resPend.truncated,
  pendingNextCursor:resPend.remainingCursor,
  pendingComplete:!resPend.truncated,
  verifyComplete:!meta.verifyHasMore,
  complete:!resPend.truncated&&!meta.verifyHasMore
 })
 if(pendCommit===false)return
 if(pendCommit==='stale'){
  ts.paging=null
  if(attempt<2)return syncDeviceTasks(d,openStream,attempt+1)
  return
 }

 // Step 2: Fetch verify history pages independently — failures NEVER drop already-committed pending prompts!
 let resVer={ok:true,pages:[],truncated:false,remainingCursor:null}
 if(meta.verifyHasMore&&meta.verifyNextCursor){
  resVer=await fetchBucket('verify',meta.verifyNextCursor)
 }
 if(resVer.aborted)return
 if(resVer.expired){
  ts.paging=null
  if(attempt<2)return syncDeviceTasks(d,openStream,attempt+1)
  ts.partialWarning='快照水位已过期，请点刷新重新同步'
  if(isTasksVisible())renderTasks()
  return
 }
 if(resVer.error){
  ts.paging=null
  ts.interactionMeta={
   ...(ts.interactionMeta||meta),
   pendingHasMore:!!resPend.truncated,
   pendingComplete:!resPend.truncated,
   verifyHasMore:true,
   verifyComplete:false,
   complete:false
  }
  ts.partialWarning='部分历史待核实记录未拉齐（全部有效待办已显示），正在自动重试'
  scheduleTaskSyncRetry(d)
  if(isTasksVisible())renderTasks()
  return
 }

 const finalCommit=commitPages(resPend.pages,resVer.pages,{
  pendingHasMore:!!resPend.truncated,
  pendingNextCursor:resPend.remainingCursor,
  pendingComplete:!resPend.truncated,
  verifyHasMore:!!resVer.truncated,
  verifyNextCursor:resVer.remainingCursor,
  verifyComplete:!resVer.truncated,
  complete:!resPend.truncated&&!resVer.truncated
 })
 ts.paging=null
 if(finalCommit==='stale'){
  if(attempt<2)return syncDeviceTasks(d,openStream,attempt+1)
  return
 }
 if(resPend.truncated||resVer.truncated){
  ts.partialWarning='待办或核实记录超过单次分页上限，仍保留后续分页游标'
 }else{
  ts.partialWarning=''
 }
 if(isTasksVisible())renderTasks()
 if(active&&!watchState.watching&&!ts.streamId)attachTaskStream(d)
}

// F11: Explicit per-collab watch toggle persisted in prefs and synchronized with native TaskSyncService!
function collabWatchKey(host,ref){return `${host}|${ref}`}
function isCollabWatched(host,ref){
 if(!host||!ref)return false
 return !!(prefs.watchedCollabs&&prefs.watchedCollabs[collabWatchKey(host,ref)])
}
function syncWatchedCollabsToNative(){
 const items=[]
 for(const v of Object.values(prefs.watchedCollabs||{})){
  if(v&&v.host&&v.ref)items.push({host:v.host,ref:v.ref,collabId:v.collabId||''})
 }
 call('syncWatchedCollabs',{items}).catch(()=>{})
}
async function toggleCollabWatch(d,item){
 const ref=item?.ref||item?.collabId||''
 if(!d?.host||!ref)return false
 if(!prefs.watchedCollabs)prefs.watchedCollabs={}
 const key=collabWatchKey(d.host,ref)
 const next=!prefs.watchedCollabs[key]
 if(next){
  prefs.watchedCollabs[key]={host:d.host,ref,collabId:item.collabId||'',title:item.title||'',at:Date.now()}
 }else{
  delete prefs.watchedCollabs[key]
 }
 savePrefs()
 if(isTasksVisible())renderTasks()
 await call('setCollabWatch',{host:d.host,ref,collabId:item.collabId||'',watched:next})
 if(next){
  notice(watchState.watching?'已加入后台关注，此协作任务完成前不会提前停止提醒':'已标记关注此协作任务（开启上方「关注至任务结束」可锁屏提醒）')
 }else{
  notice('已取消关注此协作任务')
 }
 if(isTasksVisible())renderTasks()
 return next
}

function stopCollabRefresh(){
 clearTimeout(collabRefreshTimer)
 collabRefreshTimer=null
}

// F10: Adaptive periodic refresh while user stays on Tasks tab (8s when active collab running -> meets 10s A03 target, 30s idle).
function scheduleCollabRefresh(){
 stopCollabRefresh()
 if(!active||!isTasksVisible())return
 const collabLib=window.AgentHubCollab
 let hasActiveCollab=false
 for(const d of devices){
  if(!d.online||(!d.collab&&!d.serverFeatures?.collab))continue
  for(const it of (d.taskSync?.collab?.items||[])){
   if(collabLib?collabLib.isCollabActive(it):['queued','running','waiting_resource'].includes(it.executionStatus)){
    hasActiveCollab=true;break
   }
  }
  if(hasActiveCollab)break
 }
 const delayMs=hasActiveCollab?8000:30000
 collabRefreshTimer=setTimeout(async()=>{
  collabRefreshTimer=null
  if(!active||!isTasksVisible())return
  const targets=devices.filter(d=>d.online&&(d.collab||d.serverFeatures?.collab)&&d.collab!==false)
  await Promise.all(targets.map(d=>syncDeviceCollab(d,false)))
  scheduleCollabRefresh()
 },delayMs)
}

async function syncDeviceCollab(d,force=false,{append=false}={}){
 const ts=d?.taskSync
 if(!ts)return
 if(!d.online){return}
 if(d.serverFeatures&&d.serverFeatures.collab===false){
  ts.collab={state:'legacy_server',note:'此电脑服务版本低于 0.7.0，暂不支持协作任务视图',items:[],total:0,offset:0,hasMore:false,loadingMore:false,fetchedAt:Date.now(),error:'',artifactsAllowed:false}
  if(isTasksVisible())renderTasks()
  return
 }
 if(d.collab===false){
  ts.collab={state:'permission_off',note:'电脑端未开启「允许手机查看本机协作任务摘要」',items:[],total:0,offset:0,hasMore:false,loadingMore:false,fetchedAt:Date.now(),error:'',artifactsAllowed:false}
  if(isTasksVisible())renderTasks()
  return
 }
 const prevCol=ts.collab||{items:[]}
 const prevItems=Array.isArray(prevCol.items)?prevCol.items:[]
 if(append&&prevCol.loadingMore)return
 // F10: Per-device monotonic collabSeq discards late out-of-order responses so status NEVER regresses!
 const reqSeq=++ts.collabSeq
 if(append){
  ts.collab={...prevCol,loadingMore:true}
  if(isTasksVisible())renderTasks()
  const r=await call('collabList',{host:d.host,force,limit:50,offset:prevItems.length})
  if(ts.collabSeq!==reqSeq)return
  if(r.error){
   ts.collab={...prevCol,loadingMore:false,state:prevItems.length?'ok':'error',error:r.error,note:errors[r.error]||'加载更多协作任务失败，已保留当前列表'}
   if(isTasksVisible())renderTasks()
   return
  }
  const incoming=Array.isArray(r.items)?r.items:[]
  const seen=new Map()
  for(const it of prevItems)seen.set(it.nodeKey||it.collabId,it)
  for(const it of incoming)seen.set(it.nodeKey||it.collabId,it)
  const mergedItems=[...seen.values()]
  const total=typeof r.total==='number'?r.total:mergedItems.length
  const hasMore=typeof r.hasMore==='boolean'?r.hasMore:(mergedItems.length<total)
  ts.collab={
   state:r.state||'empty',
   note:r.note||'',
   items:mergedItems,
   total,
   offset:mergedItems.length,
   hasMore,
   loadingMore:false,
   fetchedAt:r.fetchedAt||Date.now(),
   error:'',
   artifactsAllowed:!!r.artifactsAllowed
  }
  if(isTasksVisible()){renderTasks();scheduleCollabRefresh()}
  return
 }

 // F10: Full-range refresh preserves ALL already-loaded pages (>100 items do NOT shrink back to 100!)
 const targetCount=Math.max(50,prevItems.length)
 const collected=new Map()
 let curOffset=0
 let lastResp=null
 let guard=0
 while(collected.size<targetCount&&guard<10){
  guard++
  const pageLim=Math.min(100,Math.max(50,targetCount-collected.size))
  const r=await call('collabList',{host:d.host,force:force&&curOffset===0,limit:pageLim,offset:curOffset})
  if(ts.collabSeq!==reqSeq)return
  if(r.error){
   if(r.error==='missing'){
    ts.collab={state:'legacy_server',note:'此电脑服务版本低于 0.7.0，暂不支持协作任务视图',items:[],total:0,offset:0,hasMore:false,loadingMore:false,fetchedAt:Date.now(),error:'',artifactsAllowed:false}
   }else if(r.error==='collabDisabled'){
    d.collab=false
    ts.collab={state:'permission_off',note:errors.collabDisabled,items:[],total:0,offset:0,hasMore:false,loadingMore:false,fetchedAt:Date.now(),error:'',artifactsAllowed:false}
   }else{
    ts.collab={...prevCol,loadingMore:false,state:prevItems.length?'ok':'error',error:r.error,note:errors[r.error]||'读取协作任务摘要失败，保留上次结果'}
   }
   if(isTasksVisible())renderTasks()
   return
  }
  lastResp=r
  const batch=Array.isArray(r.items)?r.items:[]
  for(const it of batch)collected.set(it.nodeKey||it.collabId,it)
  curOffset+=batch.length
  const more=typeof r.hasMore==='boolean'?r.hasMore:(typeof r.total==='number'&&curOffset<r.total)
  if(!more||!batch.length)break
 }
 if(ts.collabSeq!==reqSeq||!lastResp)return
 const mergedItems=[...collected.values()]
 const total=typeof lastResp.total==='number'?lastResp.total:mergedItems.length
 const hasMore=mergedItems.length<total
 ts.collab={
  state:lastResp.state||'empty',
  note:lastResp.note||'',
  items:mergedItems,
  total,
  offset:mergedItems.length,
  hasMore,
  loadingMore:false,
  fetchedAt:lastResp.fetchedAt||Date.now(),
  error:'',
  artifactsAllowed:!!lastResp.artifactsAllowed
 }
 if(isTasksVisible()){renderTasks();scheduleCollabRefresh()}
}

function syncAllDeviceTasks(openStream=true){
 for(const d of devices){
  syncDeviceTasks(d,openStream)
  if(d.online&&(d.collab||d.serverFeatures?.collab))syncDeviceCollab(d,false)
 }
}

function schedulePendingReconcile(delayMs=4000,targetHost=''){
 if(!active)return
 const key=targetHost||'__all__'
 clearTimeout(hostReconcileTimers.get(key))
 hostReconcileTimers.set(key,setTimeout(()=>{
  hostReconcileTimers.delete(key)
  reconcilePendingOps(targetHost)
 },Math.max(200,delayMs)))
}

// 710-R1: Authoritative terminal run cache (covers BOTH local submissions AND re-entered runs without a local submission!)
const terminalRunIds=new Map() // `${host}|${runId}` -> { status, clientRequestId, at }
function markRunTerminal(host,runId,status,clientRequestId=''){
 if(!host||!runId)return
 terminalRunIds.set(`${host}|${runId}`,{status:status||'succeeded',clientRequestId:String(clientRequestId||''),at:Date.now()})
 if(terminalRunIds.size>400){
  const first=terminalRunIds.keys().next().value
  if(first)terminalRunIds.delete(first)
 }
}
function getTerminalRun(host,runId,clientRequestId=''){
 if(!host||!runId)return null
 const entry=terminalRunIds.get(`${host}|${runId}`)||null
 if(!entry)return null
 const cid=String(clientRequestId||'')
 if(entry.clientRequestId&&cid&&entry.clientRequestId!==cid)return null
 return entry
}

// S1 + 710-D3b: Strict view matcher — NEVER matches empty formId === '', Background receipts never own the view. A confirmed retry may target its already-open bound chat.
function matchesSubmissionView(sub,s=selected,confirmedRetry=false){
 if(!sub||!s||view!=='chat')return false
 if(sub.deliveryMode==='background'&&!(confirmedRetry&&!s.new&&sub.op==='create'&&sub.boundThreadId))return false
 if(s.d.host!==sub.host)return false
 if(s.d.pairId&&sub.pairId&&s.d.pairId!==sub.pairId)return false
 if(sub.kind&&s.r.kind&&s.r.kind!==sub.kind)return false
 if(sub.op==='create'){
  if(s.new){
   if(!s.formId||!sub.formId||s.formId!==sub.formId)return false
   if(sub.viewId&&s.viewId&&sub.viewId!==s.viewId)return false
   return true
  }
  return !!(sub.boundThreadId&&s.r.id&&s.r.id===sub.boundThreadId)
 }
 return !!(!s.new&&s.r.id&&sub.threadId&&s.r.id===sub.threadId)
}

// N1 + N2 + R1 + R2 + D3 (0.7.8): Single unified receipt & binding processor shared by ALL 6 channels!
// - Returns fresh updated submission, originViewActive, targetRunId, changeType
// - NEVER triggers recursive syncDeviceTasks / poll / refresh loops on unchanged or stale snapshots (N2)
// - Ensures fast (<=600ms) and delayed (>600ms) create both transition to ONE live stream subscription cleanly (N1)
// - Never lets an older finished task interrupt a newer running turn in the same thread (N2)
function applyUnifiedReceipt({
 d,clientRequestId='',taskId='',task=null,row=null,
 status='',error='',errorDetail='',source='',fromDelayed=false
}={}){
 if(!d)return {handled:false,activeRun:false,conflict:false,changeType:'stale',originViewActive:false,targetRunId:'',boundRow:null,submission:null}
 const pairId=d.pairId||''
 const cid=String(clientRequestId||task?.clientRequestId||'').trim()
 const tid=String(taskId||task?.taskId||'').trim()
 const boundThreadId=String(row?.id||task?.threadId||'').trim()
 const boundRow=row||(boundThreadId?{
  id:boundThreadId,
  kind:task?.kind||'',
  title:task?.title||'原会话',
  workspace:task?.workspace||'',
  projectId:task?.projectId||'',
  time:task?.updatedAt||Date.now(),
  direct:true
 }:null)
 const nextStatus=status||(task?'accepted':'')
 const rec=msgQueue.reconcileReceipt({
  host:d.host,
  pairId,
  clientRequestId:cid,
  taskId:tid,
  status:nextStatus,
  taskStatus:task?.status||'',
  taskUpdatedAt:task?.updatedAt||0,
  statusSource:task?'server':'',
  boundThreadId,
  boundRow,
  error:error||task?.errorCode||'',
  errorDetail:errorDetail||task?.errorDetail||''
 })
 if(rec.conflict){
  notice('检测到同一请求返回冲突会话编号，已暂停迁移并保留两份草稿')
  return {handled:false,activeRun:false,conflict:true,changeType:'conflict',originViewActive:false,targetRunId:'',boundRow:null,submission:rec.submission}
 }

 const sub=rec.submission
 const effectiveCid=cid||sub?.clientRequestId||''
 const effectiveTid=tid||sub?.taskId||''
 if(rec.changeType!=='stale'&&task?.status&&effectiveTid&&['succeeded','failed','aborted','verify','acknowledged'].includes(task.status)){
  markRunTerminal(d.host,effectiveTid,task.status,effectiveCid)
 }
 const effectiveBoundId=boundThreadId||sub?.boundThreadId||''
 const effectiveRow=boundRow||sub?.boundRow||(effectiveBoundId?{
  id:effectiveBoundId,
  kind:task?.kind||sub?.kind||'',
  title:task?.title||'原会话',
  workspace:task?.workspace||'',
  projectId:task?.projectId||sub?.projectId||'',
  time:task?.updatedAt||Date.now(),
  direct:true
 }:null)

 // N1 + N2 + 710-R1: Merge state FIRST, then derive terminal/active status EXCLUSIVELY from merged submission AND authoritative terminalRunIds!
 const knownTermRun=getTerminalRun(d.host,effectiveTid,effectiveCid)
 const mergedTaskStatus=knownTermRun?.status||rec.effectiveTaskStatus||sub?.taskStatus||(task?.status||'')
 const mergedIsTerminal=!!(knownTermRun||rec.isTerminal||(mergedTaskStatus&&(TERMINAL_TASK_STATUSES.has(mergedTaskStatus)||mergedTaskStatus==='done'||mergedTaskStatus==='error'||mergedTaskStatus==='verify')))
 const isStale=!!((rec.found&&rec.changeType==='stale')||(knownTermRun&&(!task?.status||isActiveTaskStatus(task.status))))
 const activeRun=(mergedIsTerminal||isStale)
  ?false
  :(task?isActiveTaskStatus(task.status):!!(sub?.status==='accepted'&&effectiveTid))

 // N2 (0.7.9): Short-circuit unchanged or stale receipts with ZERO network/UI side effects (unless binding/migration still needed,
 // or a genuinely ACTIVE task is missing its live stream on the active view!).
 const isFromTaskSync=(source==='task_snapshot'||source==='task_event')
 if(isStale&&!rec.boundNow&&!rec.needsMigration){
  return {handled:false,activeRun:false,conflict:false,changeType:'stale',originViewActive:false,targetRunId:effectiveTid,boundRow:effectiveRow,submission:sub}
 }
 if(rec.found&&rec.changeType==='unchanged'&&!rec.needsMigration&&isFromTaskSync){
  const curSel=selected
  const stillNeedsStream=!!(activeRun&&!mergedIsTerminal&&effectiveTid&&sub&&matchesSubmissionView(sub,curSel)&&(!activeStream||activeStream.runId!==effectiveTid))
  if(!stillNeedsStream){
   return {handled:false,activeRun,conflict:false,changeType:'unchanged',originViewActive:false,targetRunId:effectiveTid,boundRow:effectiveRow,submission:sub}
  }
 }

 // Check originViewActive BEFORE mutating selected (using FRESH updated `sub`!)
 // 0.19.1 B: When user initiated lookup from open Workbench sheet, do not auto-jump behind the sheet — let user tap '回到原会话'!
 const s=selected
 const originViewActive=(source==='workbench_recheck'&&workSheet)
  ?false
  :(sub
   ?matchesSubmissionView(sub,s)
   :!!(s&&view==='chat'&&s.d.host===d.host&&(!s.d.pairId||!pairId||s.d.pairId===pairId)&&((effectiveCid&&s.pendingReqId===effectiveCid)||(effectiveTid&&s.runId===effectiveTid))))

 // R1 + D3 + W1 (0.7.11): Atomic follow-up draft B migration strictly by sub.followUpDraftId.
 // When !originViewActive (e.g. background retry or user currently editing that draft on a new-session form),
 // NEVER hijack or re-scope the foreground view's active draft into 'thread'!
 if(sub&&sub.op==='create'&&effectiveBoundId&&!sub.followUpMigrated){
  let fid=sub.followUpDraftId||''
  if(!originViewActive&&s&&s.new&&fid&&s.draftId===fid&&draftMgr.forkForBackgroundRetry){
   saveChatDraft(s)
   const fk=draftMgr.forkForBackgroundRetry(fid,{submissionId:sub.submissionId,clientRequestId:sub.clientRequestId})
   if(fk.forked){
    if(fk.foregroundDraft){
     s.draftId=fk.foregroundDraft.draftId
     if(fk.foregroundDraft.formId)s.formId=fk.foregroundDraft.formId
    }
    fid=fk.backgroundDraft?fk.backgroundDraft.draftId:''
    if(msgQueue.setFollowUpDraftId)msgQueue.setFollowUpDraftId(sub.submissionId,fid)
   }
  }
  let mig=null
  if(fid){
   mig=draftMgr.migrateDraftByIdToThread(fid,{
    host:d.host,pairId,kind:sub.kind||task?.kind||'',threadId:effectiveBoundId
   })
  }else if(originViewActive){
   const dRes=draftMgr.migrateFormDraftToThread({
    host:d.host,pairId,kind:sub.kind||task?.kind||'',
    formId:sub.formId,projectId:sub.projectId,threadId:effectiveBoundId
   })
   mig={outcome:dRes?'migrated':'mismatch',draft:dRes}
  }else{
   mig={outcome:'empty_dropped',draft:null}
  }
  if(mig&&['migrated','conflict','already_migrated','empty_dropped'].includes(mig.outcome)){
   msgQueue.markFollowUpMigrated(sub.submissionId)
   if(mig.conflict&&mig.backup){
    notice('目标会话已有草稿，追问与原草稿均已保留，可点「查看原草稿」切换')
   }
  }
 }

 // Clear verify card & native pending op ONCE when state changes to accepted/bound (or for native pendingOps not in msgQueue)
 const isNoOpDuplicate=!!(rec.found&&(rec.changeType==='unchanged'||rec.changeType==='stale'))
 if(effectiveCid&&(nextStatus==='accepted'||task)&&!isNoOpDuplicate){
  const key=d.host+'|'+effectiveCid
  pendingLookupCounts.delete(key)
  localVerifyOps.delete(key)
  if(effectiveBoundId||!sub||sub.op!=='create'||(task&&!isActiveTaskStatus(task.status))){
   call('clearPendingOp',{host:d.host,clientRequestId:effectiveCid}).catch(()=>{})
  }
  persistEncryptedDraftsNow().catch(()=>{})
 }

 if(!originViewActive){
  if(isTasksVisible())renderTasks()
  return {handled:false,activeRun,conflict:false,changeType:rec.changeType,originViewActive:false,targetRunId:effectiveTid,boundRow:effectiveRow,submission:sub}
 }

 // N2 (0.7.9): If stale message only filled a missing thread binding on an ALREADY TERMINAL task,
 // transition to the bound thread if still on newForm, and NEVER open a stream or overwrite terminal state!
 if(isStale){
  if(s.new&&effectiveRow&&effectiveRow.id){
   s.new=false
   s.r={...s.r,...effectiveRow,kind:effectiveRow.kind||s.r.kind}
   s.kindUnconfirmed=!s.r.kind
   const threadDraft=draftMgr.openThread({host:s.d.host,pairId:s.d.pairId||'',kind:s.r.kind,threadId:s.r.id})
   s.draftId=threadDraft.draftId
   by('newForm').hidden=true;by('messages').hidden=false
   by('title').textContent=displayTitle(s.d,s.r)
   by('from').textContent=[s.d.name,s.r.kind?harnessMeta(s.r.kind,s.d).name:'确认工具中…',s.r.workspace,s.parameters].filter(Boolean).join(' · ')
   call('setActiveChat',{host:s.d.host,threadId:s.r.id||'',kind:s.r.kind||''}).catch(()=>{})
   renderDraftBackupBar(s)
   syncComposerFromDraft(s,{restoreSelection:false})
   poll(true)
  }
  paintState(s)
  return {handled:!!rec.boundNow,activeRun:false,conflict:false,changeType:'stale',originViewActive:true,targetRunId:effectiveTid,boundRow:effectiveRow,submission:sub}
 }

 // N2 + 710-R1: Protect BOTH a newer active streaming run AND a newer in-flight submitting Turn B (before Turn B has received its runId!)
 const newerRunActiveOnView=!!(
  !s.new&&(
   (s.submitting&&(!effectiveCid||s.pendingReqId!==effectiveCid))
   ||(s.runId&&effectiveTid&&s.runId!==effectiveTid&&(s.streaming||activeStream?.runId===s.runId))
  )
 )
 if(newerRunActiveOnView){
  return {handled:false,activeRun,conflict:false,changeType:'stale',originViewActive:false,targetRunId:effectiveTid,boundRow:effectiveRow,submission:sub}
 }

 const curD=currentDraft(s)
 const draftEdited=!!(s.uncertainReq?.draftEdited||(curD&&curD.editVersion>0)||by('message').value.trim())
 const wasNew=!!s.new

 const transitionNewFormToBoundThread=()=>{
  if(!wasNew||!effectiveRow||!effectiveRow.id)return
  s.new=false
  s.r={...s.r,...effectiveRow,kind:effectiveRow.kind||s.r.kind}
  s.kindUnconfirmed=!s.r.kind
  const threadDraft=draftMgr.openThread({host:s.d.host,pairId:s.d.pairId||'',kind:s.r.kind,threadId:s.r.id})
  s.draftId=threadDraft.draftId
  by('newForm').hidden=true;by('messages').hidden=false
  by('title').textContent=displayTitle(s.d,s.r)
  by('from').textContent=[s.d.name,s.r.kind?harnessMeta(s.r.kind,s.d).name:'确认工具中…',s.r.workspace,s.parameters].filter(Boolean).join(' · ')
  call('setActiveChat',{host:s.d.host,threadId:s.r.id||'',kind:s.r.kind||''}).catch(()=>{})
  // 710-D3a: ALWAYS synchronize composer & attachments from the target thread's draft so old project C text NEVER stays in #message!
  syncComposerFromDraft(s,{restoreSelection:false})
 }

 // Helper: N1 single subscription entry — attaches ONLY when activeRun && no matching activeStream exists!
 const ensureSubscribedIfActive=()=>{
  if(!activeRun||!effectiveTid)return
  if(!activeStream||activeStream.runId!==effectiveTid||activeStream.host!==d.host){
   if(!s.live)s.live={userText:sub?.text||'',thinking:'',text:'',tools:[],status:'已连接实时流…',thinkOpen:true}
   renderMessages(s)
   attachStream(s,effectiveTid)
  }
 }

 // 1. Immediate HTTP response or SSE bound/gap while staying on origin view:
 if(source==='stream_bound'||source==='stream_gap'||source==='http_response'){
  s.submitting=false
  s.pendingReqId=''
  s.uncertainReq=null
  transitionNewFormToBoundThread()
  if(activeRun&&!mergedIsTerminal){
   ensureSubscribedIfActive()
  }else if(mergedIsTerminal||(task&&!activeRun)){
   // Already terminal in HTTP response or merged state: NEVER leave in fake streaming state!
   stopLiveStream()
   s.streaming=false;s.runId=null;s.live=null;s.liveDom=null
   poll(true)
  }
  renderMessages(s)
  paintState(s)
  return {handled:true,activeRun,conflict:false,changeType:rec.changeType,originViewActive:true,targetRunId:effectiveTid,boundRow:effectiveRow,submission:sub}
 }

 if(fromDelayed&&draftEdited&&wasNew&&effectiveRow&&effectiveRow.id&&!s.streaming&&!s.submitting&&!isFromTaskSync){
  s.pendingReqId=''
  s.uncertainReq=null
  s.recoveredTarget={d,row:effectiveRow}
  s.receipt='已找回上次新建的原会话（当前草稿已保留，可点上方提示回到原会话）'
  notice(`${d.name}：已找回上次新建的原会话，点击顶部提示可返回原会话`)
  updateSyncWarn(s)
  paintState(s)
  return {handled:true,activeRun,conflict:false,changeType:rec.changeType,originViewActive:true,targetRunId:effectiveTid,boundRow:effectiveRow,preservedDraft:true,submission:sub}
 }

 s.submitting=false
 s.pendingReqId=''
 s.uncertainReq=null
 s.recoveredTarget=null
 if(activeRun){
  transitionNewFormToBoundThread()
  ensureSubscribedIfActive()
  if(!isFromTaskSync){
   refresh({targetHost:s.d.host});syncDeviceTasks(s.d,false)
   notice('网络恢复，已找回原任务（未重复提交）')
  }
  paintState(s)
  return {handled:true,activeRun:true,conflict:false,changeType:rec.changeType,originViewActive:true,targetRunId:effectiveTid,boundRow:effectiveRow,submission:sub}
 }

 // Terminal or verify task on matching origin view (ONLY runs on genuine status_changed/newly_bound!)
 stopLiveStream()
 s.streaming=false;s.runId=null;s.live=null;s.liveDom=null
 if(wasNew&&effectiveRow&&effectiveRow.id){
  transitionNewFormToBoundThread()
  const failErrCode=sub?.error||task?.errorCode||''
  const failErrDetail=sub?.errorDetail||task?.errorDetail||''
  const failHint=formatRunFailureSummary(failErrCode,failErrDetail)
  s.receipt=task?.status==='verify'?'任务结果待核实，已绑定并刷新原会话':task?.status==='acknowledged'?'上次提交的交互回写未确认（已核对），已绑定并刷新原会话':task?.status==='failed'?`执行失败：${failHint}`:'上次提交已完成，已绑定并刷新原会话'
  if(!isFromTaskSync||task?.status==='failed')notice(s.receipt)
  renderMessages(s)
  poll(true);refresh({targetHost:s.d.host})
  if(!isFromTaskSync)syncDeviceTasks(s.d,false)
  paintState(s)
  return {handled:true,activeRun:false,conflict:false,changeType:rec.changeType,originViewActive:true,targetRunId:effectiveTid,boundRow:effectiveRow,submission:sub}
 }
 if(!wasNew){
  const failErrCode=sub?.error||task?.errorCode||''
  const failErrDetail=sub?.errorDetail||task?.errorDetail||''
  const failHint=formatRunFailureSummary(failErrCode,failErrDetail)
  s.receipt=task?.status==='verify'?'任务结果待核实，已刷新原会话':task?.status==='acknowledged'?'上次提交的交互回写未确认（已核对），已刷新原会话':task?.status==='failed'?`执行失败：${failHint}`:'上次提交已完成，已刷新原会话'
  if(!isFromTaskSync||task?.status==='failed')notice(s.receipt)
  renderMessages(s)
  poll(true);refresh({targetHost:s.d.host})
  if(!isFromTaskSync)syncDeviceTasks(s.d,false)
  paintState(s)
  return {handled:true,activeRun:false,conflict:false,changeType:rec.changeType,originViewActive:true,targetRunId:effectiveTid,boundRow:effectiveRow,submission:sub}
 }
 if(sub?.text&&!draftEdited&&!by('message').value.trim()){
  by('message').value=sub.text;autoGrow()
  if(s.draftId)draftMgr.edit(s.draftId,{text:sub.text})
 }
 s.receipt='上次新建已结束但未拿到会话编号，请在任务页核对后再决定是否重试'
 if(!isFromTaskSync){notice(s.receipt);syncDeviceTasks(s.d,false)}
 refresh({targetHost:s.d.host})
 paintState(s)
 return {handled:true,activeRun:false,conflict:false,changeType:rec.changeType,originViewActive:true,targetRunId:effectiveTid,boundRow:null,submission:sub}
}

function recoverSessionFromLookup(d,cid,lk,{fromDelayed=false,source='lookup'}={}){
 if(!lk?.found||!lk.task)return {handled:false,activeRun:false}
 return applyUnifiedReceipt({
  d,
  clientRequestId:cid,
  taskId:lk.task.taskId||'',
  task:lk.task,
  row:lk.row||null,
  status:'accepted',
  source,
  fromDelayed
 })
}

// R3 + F1 + F2 + Item 2 + Item 4:
// - Parallelize reconciliation by device (each host has its own lock & timer so a slow PC NEVER delays a fast PC!).
// - Recompute Date.now() after each lookup.
// - Apply the SAME 90s deadline uniformly to not_found, lookup error/timeout, persistent inFlight, and offline devices:
//   once past deadline, ALWAYS surface a visible local verify card with specific reason & preserved clientRequestId!
async function reconcileHostItems(host,items){
 if(reconcilingHosts.has(host)){queuedHosts.add(host);return}
 reconcilingHosts.add(host)
 try{
  const d=devices.find(x=>x.host===host)
  let nextDelayMs=0
  const promoteVerify=(key,item,reason)=>{
   const first=!localVerifyOps.has(key)
   localVerifyOps.set(key,{...item,deviceName:d?.name||host,reason})
   msgQueue.applyOutcome({host,pairId:d?.pairId||'',clientRequestId:item.clientRequestId,status:'verify',error:'uncertain',errorDetail:reason})
   return first
  }
  const trackNext=(ms)=>{
   if(ms>0)nextDelayMs=nextDelayMs?Math.min(nextDelayMs,ms):ms
  }

  for(const item of items){
   const key=item.host+'|'+item.clientRequestId
   if(!d)continue
   if(item.pairId&&d.pairId&&item.pairId!==d.pairId){
    localVerifyOps.delete(key)
    call('clearPendingOp',{host:d.host,clientRequestId:item.clientRequestId}).catch(()=>{})
    continue
   }
   if(!d.online){
    const age=Date.now()-(item.at||Date.now())
    if(age>=PENDING_RECHECK_DEADLINE_MS){
     if(promoteVerify(key,item,'超过 90 秒设备仍离线，暂无法核对回执（上线后将自动复查，请勿盲目重发）')){
      notice(`${d.name}：设备离线超 90 秒，待核实请求已显示在任务页`)
     }
    }else{
     // Issue C: Schedule a local deadline wake-up independently of network recovery so offline requests cross 90s visibly!
     trackNext(PENDING_RECHECK_DEADLINE_MS-age+150)
    }
    continue
   }
   if(d.apiVersion<2)continue
   const lk=await call('tasksLookup',{host:d.host,clientRequestId:item.clientRequestId})
   const nowAfter=Date.now()
   const age=nowAfter-(item.at||nowAfter)

   if(lk.error){
    const tries=(pendingLookupCounts.get(key)||0)+1
    pendingLookupCounts.set(key,tries)
    if(age<PENDING_RECHECK_DEADLINE_MS){
     if(tries===1)notice(`${d.name}：查询回执超时或网络异常，90 秒内将继续自动复查`)
     trackNext(Math.min(PENDING_RECHECK_DEADLINE_MS-age+200,Math.min(10000,3500+tries*1500)))
    }else{
     pendingLookupCounts.delete(key)
     if(promoteVerify(key,item,`超过 90 秒查询回执失败（${errors[lk.error]||lk.error}），已保留原请求编号，请先核对原会话`)){
      notice(`${d.name}：回执查询超时超 90 秒，已转入任务页「待核实」供你核对`)
     }
    }
    continue
   }

   if(lk.found&&lk.inFlight){
    const tries=(pendingLookupCounts.get(key)||0)+1
    pendingLookupCounts.set(key,tries)
    if(age<PENDING_RECHECK_DEADLINE_MS){
     if(tries===1)notice(`${d.name}：上次提交仍在电脑端处理建档中，请稍候核对`)
     trackNext(Math.min(8000,3000+tries*1000))
    }else{
     if(promoteVerify(key,item,'超过 90 秒电脑端仍报告正在建档，请核对电脑状态（系统仍将低频复查）')){
      notice(`${d.name}：建档等待超 90 秒，已在任务页显示待核实入口`)
     }
     trackNext(15000)
    }
    continue
   }

   if(lk.found&&lk.task){
    pendingLookupCounts.delete(key)
    localVerifyOps.delete(key)
    applyTaskEventToDevice(d,{type:'task_updated',pairId:d.pairId,generation:lk.generation||'',payload:{task:lk.task}})
    const rec=recoverSessionFromLookup(d,item.clientRequestId,lk,{fromDelayed:true,source:'reconcile'})
    if(!rec.handled){
     const activeRun=isActiveTaskStatus(lk.task.status)
     notice(activeRun?`${d.name}：已核对上次提交正在运行，请在任务页查看`:`${d.name}：上次提交已进入「${lk.task.status==='verify'?'待核实':lk.task.status==='acknowledged'?'已核对（未确认送达）':'已结束'}」，请打开原会话核对`)
    }
    continue
   }

   // Normal response with found:false
   const tries=(pendingLookupCounts.get(key)||0)+1
   pendingLookupCounts.set(key,tries)
   if(age<PENDING_RECHECK_DEADLINE_MS){
    const remainingMs=PENDING_RECHECK_DEADLINE_MS-age
    trackNext(Math.min(remainingMs+200,Math.min(10000,3000+tries*1500)))
    if(tries===1)notice(`${d.name}：尚未查到上次提交回执，90 秒内将持续自动复查，请暂勿重复发送`)
   }else{
    pendingLookupCounts.delete(key)
    if(promoteVerify(key,item,'超过 90 秒仍未查到电脑回执（服务正常响应但无记录），已保留原请求编号，请先核对原会话后再决定是否重发')){
     notice(`${d.name}：超过 90 秒未查到回执，已转入任务页「待核实」供你核对`)
    }
   }
  }
  if(isTasksVisible())renderTasks()
  if(nextDelayMs>0)schedulePendingReconcile(Math.max(200,nextDelayMs),host)
 }finally{
  reconcilingHosts.delete(host)
  if(queuedHosts.delete(host)){
   setTimeout(()=>reconcilePendingOps(host),0)
  }
 }
}

async function reconcilePendingOps(targetHost=''){
 const res=await call('getPendingOps',{})
 const items=Array.isArray(res?.items)?res.items:[]
 const seenKeys=new Set(items.map(it=>it.host+'|'+it.clientRequestId))
 for(const k of [...localVerifyOps.keys()]){
  if(targetHost&&!k.startsWith(targetHost+'|'))continue
  if(!seenKeys.has(k))localVerifyOps.delete(k)
 }
 if(!items.length){
  if(isTasksVisible())renderTasks()
  return
 }
 const byHost=new Map()
 for(const it of items){
  if(targetHost&&it.host!==targetHost)continue
  if(!byHost.has(it.host))byHost.set(it.host,[])
  byHost.get(it.host).push(it)
 }
 if(!byHost.size)return
 await Promise.all([...byHost.entries()].map(([host,list])=>reconcileHostItems(host,list)))
 if(isTasksVisible())renderTasks()
}

window.onNativeTaskEvent=raw=>{
 let msg;try{msg=JSON.parse(raw)}catch{return}
 const d=devices.find(x=>x.host===msg.host)
 if(!d||!msg.event)return
 if(msg.event.type==='sync_error'&&msg.event.error==='certificate'){
  if(!d.pairId||msg.event.pairId!==d.pairId||d.authError)return
  markDeviceAuthError(d,'certificate')
  paintRefresh()
  return
 }
 if(msg.event.type==='collab_updated'){
  syncDeviceCollab(d,true)
  return
 }
 applyTaskEventToDevice(d,msg.event)
}
window.onWatchChanged=raw=>{
 try{
  const st=JSON.parse(raw)
  watchState.watching=!!st.watching
  watchState.stopReason=st.stopReason||''
  if(watchState.watching)stopAllTaskStreams()
  if(st.stopReason==='system_timeout')notice('系统后台时长限制已达，已自动停止关注（电脑任务不受影响）')
  else if(st.stopReason==='all_done')notice('关注的全部任务已结束，已自动停止后台同步')
  else if(st.stopReason==='watch_limit')notice('已达到单次 2 小时关注上限，已自动停止提醒（电脑任务不受影响）')
  else if(st.stopReason==='start_failed')notice(errors.watchStartFailed)
  renderWatchControls()
  if(active&&!watchState.watching)syncAllDeviceTasks(true)
 }catch{}
}

function renderWatchControls(){
 const pill=by('watchToggle'),lbl=by('watchLabel')
 pill.classList.toggle('on',!!watchState.watching)
 lbl.textContent=watchState.watching?'正在关注 · 点此停止':'关注至任务结束'
 const nb=by('notifBanner')
 if(!watchState.notifGranted){
  nb.hidden=false
  by('notifBannerTitle').textContent='通知权限未开启'
  by('notifBannerSub').textContent='锁屏与后台提醒受限，开启后可接收审批与完成通知'
  by('notifBannerBtn').textContent='去开启'
 }else if(watchState.stopReason==='system_timeout'||watchState.stopReason==='watch_limit'){
  nb.hidden=false
  by('notifBannerTitle').textContent='限时关注已自动停止'
  by('notifBannerSub').textContent='电脑端任务不受影响，如需继续锁屏提醒请重新开启关注'
  by('notifBannerBtn').textContent='重新开启'
 }else if(watchState.stopReason==='start_failed'){
  nb.hidden=false
  by('notifBannerTitle').textContent='后台关注启动受限'
  by('notifBannerSub').textContent='系统阻止了前台同步服务，当前继续使用页面内实时更新'
  by('notifBannerBtn').textContent='重试开启'
 }else if(watchState.watching&&watchState.batteryUnrestricted===false){
  nb.hidden=false
  by('notifBannerTitle').textContent='建议将省电策略设为「无限制」'
  by('notifBannerSub').textContent='系统当前开启了省电/智能限制，锁屏约 20 秒后可能断开后台通知连接'
  by('notifBannerBtn').textContent='去设置'
 }else{
  nb.hidden=true
 }
}
by('watchToggle').onclick=async()=>{
 if(watchState.watching){
  const r=await call('stopWatch',{})
  watchState={...watchState,...r,watching:false}
  notice('已停止关注提醒（电脑端运行中的任务不会被中止）')
  renderWatchControls()
  syncAllDeviceTasks(true)
  return
 }
 if(!watchState.notifGranted){
  const p=await call('requestNotifPermission',{})
  watchState.notifGranted=!!p.granted
  if(!watchState.notifGranted){renderWatchControls();return}
 }
 // A1: Wait for confirmed native start BEFORE stopping page streams; on failure keep page streams alive!
 const r=await call('startWatch',{})
 if(!r||r.error||r.ok===false||!r.watching){
  watchState={...watchState,watching:false,stopReason:'start_failed'}
  notice(errors[r?.error]||errors.watchStartFailed)
  renderWatchControls()
  syncAllDeviceTasks(true)
  return
 }
 stopAllTaskStreams()
 watchState={...watchState,...r,watching:true,stopReason:''}
 notice('已开启限时关注 · 任务全结束后自动停止，锁屏隐藏隐私详情')
 renderWatchControls()
}
by('notifBannerBtn').onclick=async()=>{
 if(!watchState.notifGranted){
  const p=await call('requestNotifPermission',{})
  watchState.notifGranted=!!p.granted
  if(!watchState.notifGranted)await call('openNotifSettings',{})
  renderWatchControls()
 }else if(watchState.watching&&watchState.batteryUnrestricted===false){
  await call('openBatterySettings',{})
 }else{
  by('watchToggle').click()
 }
}

// Deep-link from system notification or A5 Android launcher shortcut -> resolve REAL kind via rows / task ledger / /tasks/lookup
// F11: Also support direct collabRef / collabId deep-link straight into the matching collaboration detail sheet!
function openResolvedNotificationOutcomeSheet(d,dl,inter){
 const stLabel={
  approved:'已允许',declined:'已拒绝',answered:'已回答',expired:'已过期',
  cancelled:'已取消',invalidated:'已失效（连接中断或配对变更）',verify:'投递结果待核对',acknowledged:'已确认查看'
 }[inter?.status||'expired']||'已过期或已处理'
 openSheet({
  title:'历史通知状态（只读）',
  renderItems(box){
   box.textContent=''
   box.append(
    el('div','interWarn',`该通知对应的操作已结束，当前状态：${stLabel}。为防止误操作，过期或已结束审批不再展示可执行按钮。`),
    el('div','interMeta',`${d?.name||'电脑'} · 交互编号：${dl.interactionId||'未知'}`)
   )
   const okBtn=el('button','ghostBtn','知道了')
   okBtn.type='button'
   okBtn.onclick=()=>closeSheet()
   box.append(okBtn)
  }
 })
}

let bootReady=false,pendingDeepLinkRaw=null
window.openDeepLink=async raw=>{
 if(!bootReady){pendingDeepLinkRaw=raw;return}
 let dl;try{dl=JSON.parse(raw)}catch{return}
 if(view==='chat'&&selected)saveChatDraft(selected)
 if(dl.staleNotification){
  show('devices')
  notice('配对已变更或已撤销，旧通知已失效')
  return
 }
 if(dl.staleShortcut){
  show('devices')
  notice('该桌面快捷方式已失效，请重新选择电脑')
  return
 }
 if(dl.tab==='tasks'&&!dl.collabRef&&!dl.collabId){show('tasks');syncAllDeviceTasks(false);return}
 if(dl.tab==='devices'){show('devices');return}
 if(!dl.host)return
 // Wait for cold EasyTier / TLS handshake (up to ~10s) while resolving immediately as soon as d.loading finishes
 const maxAttempts=16
 const waitDev=async(attempt=0)=>{
  const d=devices.find(x=>x.host===dl.host)
  if(!d){
   show('devices');notice('目标电脑已移除或已解除配对，请重新选择');return true
  }
  if(d.authError){
   show('devices');notice('当前电脑配对已失效，请重新核对配对后再查看');return true
  }
  if(dl.action==='new'){
   if(d.loading&&attempt<maxAttempts)return false
   if(!d.online||d.authError||!d.control){
    show('devices')
    notice(d.authError?'需核对配对或权限':(!d.online?'目标电脑当前离线，请重新选择':'该电脑当前为只读权限，无法新建会话'))
    return true
   }
   startNewChat({host:d.host})
   return true
  }
  if(dl.collabRef||dl.collabId){
   show('tasks')
   syncDeviceCollab(d,true)
   openCollabDetailSheet(d,{
    ref:dl.collabRef||'',
    collabId:dl.collabId||'',
    originDevice:dl.collabOrigin||'',
    title:'协作任务详情'
   })
   return true
  }
  if(dl.interactionId){
   if(d.loading&&attempt<maxAttempts)return false
   if(!d.online||d.authError){
    show('devices');notice(d.authError?'配对已失效，旧通知无法执行':'目标电脑离线，无法核对审批状态');return true
   }
   await syncDeviceTasks(d,true)
   if(d.authError){show('devices');notice('配对已失效，旧通知无法执行');return true}
   const inter=(d.taskSync?.interactions||[]).find(i=>i.interactionId===dl.interactionId)
   if(inter&&inter.status==='pending'&&Number(inter.expiresAt||0)>taskNow(d)){
    openInteractionSheet(d,inter)
   }else{
    // C4: Expired or already-resolved approval notifications MUST show read-only outcome ONLY (zero action buttons)!
    openResolvedNotificationOutcomeSheet(d,dl,inter||null)
   }
   return true
  }
  if(dl.threadId){
   if((dl.action==='resume'||dl.taskId)&&d.loading&&attempt<maxAttempts)return false
   if(dl.taskId&&d.online&&d.apiVersion>=2){
    const lk=await call('tasksLookup',{host:d.host,taskId:dl.taskId}).catch(()=>({error:'offline'}))
    if(lk?.error==='unauthorized'||lk?.error==='certificate'){
     markDeviceAuthError(d,lk.error)
     show('devices');notice('配对已失效，旧通知已拒绝跳转');return true
    }
   }
   const hit=d.rows.find(r=>r.id===dl.threadId)
   if(hit){openChat(d,hit);return true}
   if(dl.action==='resume'){
    if(!d.online||d.authError){show('devices');notice('原会话所在电脑暂不可用，请重新选择');return true}
    const probe=await call('history',{host:d.host,id:dl.threadId}).catch(()=>({error:'offline'}))
    if(probe?.error){
     show('devices')
     notice(probe.error==='missing'?'原会话已不存在，请重新选择':(errors[probe.error]||'无法打开原会话'))
     return true
    }
    openChat(d,{id:dl.threadId,kind:probe.kind||dl.kind||'',title:probe.title||'原会话',workspace:probe.workspace||'',rootId:probe.rootId||'',time:Date.now(),direct:probe.direct!==false})
    return true
   }
   // Look up authoritative kind & title from taskSync or /tasks/lookup before falling back!
   let kind=dl.kind||''
   let title=''
   let workspace=''
   const cachedTk=(d.taskSync?.tasks||[]).find(t=>(dl.taskId&&t.taskId===dl.taskId)||t.threadId===dl.threadId)
   if(cachedTk){kind=kind||cachedTk.kind||'';title=cachedTk.title||'';workspace=cachedTk.workspace||''}
   if(!kind&&dl.taskId&&d.online&&d.apiVersion>=2){
    const lk=await call('tasksLookup',{host:d.host,taskId:dl.taskId})
    if(lk?.found&&lk.task){kind=lk.task.kind||'';title=lk.task.title||'';workspace=lk.task.workspace||''}
   }
   openChat(d,{id:dl.threadId,kind,title:title||'加载原会话…',workspace,time:Date.now(),direct:true,_kindUnconfirmed:!kind})
   return true
  }
  show('tasks')
  return true
 }
 const scheduleRetry=(attempt)=>{
  const delay=attempt<=2?350:650
  setTimeout(()=>{waitDev(attempt).then(ok=>{if(!ok&&attempt<maxAttempts)scheduleRetry(attempt+1)})},delay)
 }
 if(!await waitDev(0))scheduleRetry(1)
}

document.querySelectorAll('#taskScopeBar button').forEach(b=>{
 b.onclick=()=>{
  taskScopeFilter=b.dataset.taskScope||'all'
  by('taskList').scrollTop=0
  document.querySelectorAll('#taskScopeBar button').forEach(x=>x.classList.toggle('on',x===b))
  if(taskScopeFilter==='collab'||taskScopeFilter==='all'){
   for(const d of devices)if(d.online&&(d.collab||d.serverFeatures?.collab))syncDeviceCollab(d,false)
  }
  renderTasks()
 }
})

// Desktop-only runs do not produce ledger events. Refresh their small projection
// on the board and recheck existing badges elsewhere without polling idle hosts.
function setExternalTasks(ts,next,obs=undefined,receivedMono=0){
 const obsChanged=obs!==undefined&&JSON.stringify(obs)!==JSON.stringify(ts.externalObs)
 const listChanged=JSON.stringify(next)!==JSON.stringify(ts.externalBusy)
 const wasStale=ts.externalBusy.length>0&&ts.externalSeenAt!==0&&((performance.now()-ts.externalSeenAt)>=30000)
 if(obs!==undefined)ts.externalObs=obs
 if(receivedMono>0){ts.externalReceivedMono=receivedMono;ts.externalSeenAt=receivedMono}
 if(!listChanged&&!obsChanged&&!wasStale)return
 ts.externalBusy=next
 updateTasksBadge()
 if(isTasksVisible())renderTasks()
}
async function refreshExternalTasks(targetHost='',{force=false,externalLimit=0}={}){
 if(!active&&!force)return
 const board=isTasksVisible()&&taskScopeFilter==='all'
 const targets=targetHost?devices.filter(x=>x.host===targetHost):devices
 await Promise.all(targets.map(async d=>{
  const ts=d.taskSync
  if(!ts)return
  const visible=force||(board&&(!taskMachineFilter||taskMachineFilter===d.host))
  if(!visible&&!ts.externalBusy.length&&!(ts.externalObs&&ts.externalObs.state!=='complete'))return
  // External observations have no durable run. Never expire ledger tasks or approvals.
  if(d.authError){
   if(ts.externalBusy.length||ts.externalObs)setExternalTasks(ts,[],null,0)
   return
  }
  if(!d.online){
   // Keep cached external items out of live count (evaluateExternalObservation moves them to unverified without touching ledger!)
   updateTasksBadge()
   if(isTasksVisible())renderTasks()
   return
  }
  if(ts.externalBusy.length&&ts.externalSeenAt!==0&&((Number(ts.externalObs?.ageMs)||0)+Math.max(0,performance.now()-ts.externalSeenAt))>=30000){
   updateTasksBadge()
   if(isTasksVisible())renderTasks()
  }
  if(!d.serverFeatures?.externalTaskRefresh||!ts.generation||!d.pairId)return
  if(ts.externalLoading&&!force)return
  const {generation,snapSeq}=ts
  const pair=d.pairId
  const reqSeq=(ts.externalObsSeq=(ts.externalObsSeq||0)+1)
  ts.externalLoading=true
  try{
   const lim=externalLimit||(ts.externalExpanded?100:20)
   const r=await call('tasksSnapshot',{host:d.host,externalOnly:true,forceExternal:!!force,externalLimit:lim}).catch(()=>({error:'offline'}))
   if(!devices.includes(d)||ts!==d.taskSync||d.pairId!==pair||d.authError||ts.snapSeq!==snapSeq||ts.generation!==generation||ts.externalObsSeq!==reqSeq)return
   if(!r||r.error){
    if(r?.error==='unauthorized'||r?.error==='certificate'){
     markDeviceAuthError(d,r.error)
     return
    }
    // Capture failure honestly as unavailable WITHOUT wiping durable ledger tasks or claiming 0 running!
    setExternalTasks(ts,ts.externalBusy,{state:'unavailable',ageMs:0,returned:0,hasMore:false,observedCount:0,failedHarnesses:[]},performance.now())
    return
   }
   if(r.generation!==generation||r.pairId!==d.pairId||!Array.isArray(r.externalBusy))return
   const busy=new Set(ts.tasks.filter(t=>isActiveTaskStatus(t.status)).map(t=>t.threadId))
   const next=r.externalBusy.filter(e=>e&&e.threadId&&!busy.has(e.threadId))
   const obs=r.externalObservation&&typeof r.externalObservation==='object'?{...r.externalObservation}:null
   setExternalTasks(ts,next,obs,performance.now())
  }finally{ts.externalLoading=false}
 }))
}
setInterval(()=>refreshExternalTasks(),10000)

function resetBoardPage(){
 doneVisibleCount=25
 by('taskList').scrollTop=0
 renderTasks()
}
by('boardQuery').oninput=resetBoardPage
by('boardClear').onclick=()=>{
 boardStatus=''
 by('boardQuery').value=''
 resetBoardPage()
}
for(const b of document.querySelectorAll('[data-board]')){
 b.onclick=()=>{
  boardStatus=boardStatus===b.dataset.board?'':b.dataset.board
  resetBoardPage()
 }
}

// Only update mounted timer nodes. No list rebuild, network request or
// persistence on a sample. Hold elapsed time when disconnected.
function updateBoardClock(node){
 const {d,tk,rate}=node.board
 const ts=d.taskSync||{},m=ts.measurement
 const tick=performance.now()
 const online=d.online&&!d.authError&&!d.connUncertain&&!ts.error
 if(!online)ts.measurement=null
 const sample=online&&m&&m.pairId===d.pairId&&m.generation===ts.generation?m.samples.get(tk.taskId):null
 const age=sample?tick-m.received:Infinity
 const serverNow=ts.boardClock?ts.boardClock.server+tick-ts.boardClock.at:Date.now()
 const elapsed=sample?sample.elapsed+age:(tk.startedAt?serverNow-tk.startedAt:null)
 const label=!online?'同步中断':elapsed==null?'':fmtDur(elapsed)
 const speed=online&&sample&&age>=0&&age<3500&&sample.rate&&tk.status==='running'?'≈ '+sample.rate.toFixed(1)+' t/s':''
 if(node.textContent!==label)node.textContent=label
 if(rate.textContent!==speed)rate.textContent=speed
 rate.hidden=!speed
}
function tickBoard(){
 for(const node of document.querySelectorAll('#taskList .boardClock'))updateBoardClock(node)
}

function updateBoardFilters(){
 const toggle=by('boardToggle')
 toggle.setAttribute('aria-expanded',String(boardExpanded))
 by('taskDeviceRail').hidden=by('taskScopeBar').hidden=!boardExpanded
 by('boardFind').hidden=!boardExpanded
 const machine=devices.find(d=>d.host===taskMachineFilter)
 const conditions=[machine?.name,taskScopeFilter==='mine'?'我发起的':taskScopeFilter==='collab'?'协作':'',
  taskScopeFilter!=='collab'&&by('boardQuery').value.trim()].filter(Boolean)
 toggle.textContent=boardExpanded?'收起筛选':conditions.length?'筛选 · '+conditions.join(' · '):'筛选与搜索'
 by('boardReset').hidden=!(conditions.length||boardStatus)
 for(const b of by('taskScopeBar').querySelectorAll('button'))b.classList.toggle('on',b.dataset.taskScope===taskScopeFilter)
}
by('boardToggle').onclick=()=>{boardExpanded=!boardExpanded;updateBoardFilters()}
by('boardReset').onclick=()=>{
 taskMachineFilter=''
 taskScopeFilter='all'
 by('boardClear').click()
}
function renderTasks(){
 const position=restoreBoardTop??boardPosition()
 updateBoardFilters()
 renderWatchControls()
 const rail=by('taskDeviceRail')
 const prevLeft=rail.scrollLeft
 rail.textContent=''
 const allBtn=el('button','devPill'+(taskMachineFilter===''?' on':''),'全部电脑')
 allBtn.type='button';allBtn.onclick=()=>{taskMachineFilter='';resetBoardPage()}
 rail.append(allBtn)
 for(const d of devices){
  const ts=d.taskSync||makeTaskSync()
  const hasErr=!!(ts.error||d.error)
  const hasPend=(ts.interactions||[]).some(i=>i.status==='pending'&&i.expiresAt>taskNow(d))
  const b=el('button','devPill'+(taskMachineFilter===d.host?' on':''))
  b.type='button'
  b.append(el('span','dot '+(d.online&&!ts.error?'live':''),d.name))
  if(hasPend)b.append(el('span','warnDot'))
  if(ts.lastSyncAt&&!hasErr)b.append(el('span','pillCount',when(ts.lastSyncAt)))
  else if(hasErr)b.append(el('span','pillCount','异常'))
  b.onclick=()=>{taskMachineFilter=d.host;resetBoardPage()}
  rail.append(b)
 }

 rail.scrollLeft=prevLeft
 const box=by('taskList');box.textContent=''
 const syncLib=window.AgentHubTaskSync
 let grouped=syncLib?.groupTasksForView
  ?syncLib.groupTasksForView({devices,localVerifyOps:[...localVerifyOps.values()],taskMachineFilter,activeStatuses:ACTIVE_TASK_STATUSES,now:taskNow})
  :null
 const query=by('boardQuery').value.trim()
 const filtering=taskScopeFilter!=='collab'&&!!(boardStatus||query)
 by('taskOverview').hidden=taskScopeFilter==='collab'||!grouped
 by('boardClear').hidden=!filtering
 let boardCounts=null,boardBreakdown=null
 if(grouped&&taskScopeFilter!=='collab'){
  const {view,counts,breakdown}=syncLib.projectBoard(grouped,{scope:taskScopeFilter,status:boardStatus,query})
  grouped=view
  boardCounts=counts
  boardBreakdown=breakdown||{runningLedger:counts.running,runningExternal:0,unverifiedExternal:0}
  for(const b of document.querySelectorAll('[data-board]')){
   const key=b.dataset.board
   b.querySelector('b').textContent=String(counts[key])
   b.classList.toggle('attention',key==='pending'&&counts.pending>0)
   b.setAttribute('aria-pressed',String(boardStatus===key))
  }
 }
 const pendingList=grouped?grouped.pendingList:[]
 const verifyInterList=grouped?grouped.verifyInterList:[]
 // A waiting run can outlive its approval. Keep it on the normal board.
 const attentionOnly=returnBoard&&boardStatus==='pending'&&!query&&!taskMachineFilter&&taskScopeFilter==='all'
 const runningList=grouped&&!attentionOnly?grouped.runningList:[]
 const verifyList=grouped?grouped.verifyList:[]
 const externalList=grouped?grouped.externalList:[]
 const unverifiedExternalList=grouped?(grouped.unverifiedExternalList||[]):[]
 const externalNotices=grouped?(grouped.externalNotices||[]):[]
 const doneList=grouped?grouped.doneList:[]
 const errorsList=grouped?grouped.errorsList:[]
 const partialList=grouped?grouped.partialList:[]

 // C3: Explicit split summary ("AgentHub X · 外部只读 Y") & query-on-partial honesty notice
 if(!attentionOnly&&boardCounts&&boardBreakdown&&taskScopeFilter!=='collab'&&(boardCounts.running>0||boardBreakdown.unverifiedExternal>0||externalNotices.length>0)){
  const splitBar=el('div','runningSplitBar')
  const parts=[`运行中 ${boardCounts.running}（AgentHub ${boardBreakdown.runningLedger} · 外部只读 ${boardBreakdown.runningExternal}）`]
  if(boardBreakdown.unverifiedExternal>0)parts.push(`外部未核实 ${boardBreakdown.unverifiedExternal}`)
  if(query&&externalNotices.some(n=>n.eval?.hasMore||n.eval?.trust==='partial'||n.eval?.trust==='unavailable')){
   parts.push('当前筛选仅统计已加载项')
  }
  splitBar.textContent=parts.join(' · ')
  box.append(splitBar)
 }
 for(const {d,error} of errorsList){
  const warnCard=el('div','taskCard verifyCard')
  warnCard.append(el('div','taskTitle',`${d.name} 同步异常`),el('div','taskActionLine',errors[error]||'无法同步任务状态，其他电脑照常工作'))
  const btns=el('div','taskBtns')
  if(['unauthorized','certificate'].includes(error)){
   const fix=el('button','approveBtn','去设备页核对');fix.type='button';fix.onclick=()=>show('devices');btns.append(fix)
  }else{
   const ret=el('button','','重新同步');ret.type='button';ret.onclick=()=>syncDeviceTasks(d,true);btns.append(ret)
  }
  warnCard.append(btns);box.append(warnCard)
 }
 for(const {d,warning} of partialList){
  const warnCard=el('div','taskCard verifyCard')
  warnCard.append(el('div','taskTitle',`${d.name} 待办分页未拉齐`),el('div','taskActionLine',warning))
  const btns=el('div','taskBtns')
  const ret=el('button','','立即补齐');ret.type='button';ret.onclick=()=>syncDeviceTasks(d,true);btns.append(ret)
  warnCard.append(btns);box.append(warnCard)
 }

 let visibleCount=0
 const addGroup=(title,count)=>{
  const h=el('div','taskGroupHead')
  h.append(el('span','',title),el('span','',String(count)))
  box.append(h)
 }

 // F03: Direct per-device authorized deliverables shortcut so artifacts on older tasks (>25 or >50) are always reachable!
 const artDevices=devices.filter(d=>(!taskMachineFilter||taskMachineFilter===d.host)&&d.online&&d.artifacts&&d.serverFeatures?.artifacts)
 if(!filtering&&artDevices.length&&taskScopeFilter!=='collab'){
  const bar=el('div','taskBtns')
  bar.style.marginBottom='8px'
  for(const d of artDevices){
   const b=el('button','ghostSmall',artDevices.length>1?`${d.name} · 全部授权交付物`:'查看全部授权交付物')
   b.type='button';b.onclick=()=>openDeviceArtifactsSheet(d)
   bar.append(b)
  }
  box.append(bar)
 }

 if(pendingList.length&&taskScopeFilter!=='collab'){
  visibleCount+=pendingList.length
  addGroup('待处理（审批 / 提问）',pendingList.length)
  for(const {d,inter} of pendingList){
   const card=el('div','taskCard urgent')
   const top=el('div','taskTop')
   const cp=el('div','taskCopy')
   cp.append(el('div','taskTitle',inter.title||'待确认操作'))
   const sub=el('div','taskSub')
   sub.append(el('span','',`${d.name} · ${harnessMeta(inter.kind,d).name}`))
   const cd=el('span','countdownPill',Math.max(0,Math.ceil((inter.expiresAt-taskNow(d))/1000))+'s')
   cd.device=d
   cd.dataset.expiresAt=String(inter.expiresAt)
   sub.append(cd)
   cp.append(sub)
   top.append(badge(inter.kind,d),cp)
   const preview=inter.type==='user_input'
    ?(inter.summary?.questions?.[0]?.question||'Agent 等待你做出选择')
    :(inter.summary?.command||inter.summary?.reason||'需要你查看详情并确认')
   const btns=el('div','taskBtns')
   const openBtn=el('button','approveBtn',inter.type==='user_input'?'去回答':'查看并处理')
   openBtn.type='button';openBtn.onclick=()=>openInteractionSheet(d,inter)
   btns.append(openBtn)
   card.append(top,el('div','taskActionLine',preview),btns)
   box.append(card)
  }
 }

 if(runningList.length&&taskScopeFilter!=='collab'){
  visibleCount+=runningList.length
  addGroup(boardStatus==='pending'?'关联任务':boardStatus==='running'?'运行中（AgentHub 发起）':'进行中（AgentHub 发起）',runningList.length)
  for(const {d,tk} of runningList)box.append(buildTaskCard(d,tk))
 }

 // === 0.7.0 + 0.7.2 + S02 COLLABORATION TASKS SECTION (Single-source from groupTasksForView) ===
 const collabEntries=taskScopeFilter!=='mine'?(grouped?.collabDeviceEntries||[]):[]
 const collabNotices=taskScopeFilter==='collab'?(grouped?.collabNotices||[]):[]
 const collabMoreDevices=collabEntries.filter(({d})=>d.taskSync?.collab?.hasMore).map(({d})=>({d,c:d.taskSync.collab}))
 const collabLib=window.AgentHubCollab
 const dedupedCollab=collabLib?collabLib.dedupeMultiDeviceCollab(collabEntries):{roots:[],totalUnique:0}
 if(dedupedCollab.roots.length){
  visibleCount+=dedupedCollab.roots.length
  addGroup('多机协作任务（只读观察）',dedupedCollab.totalUnique)
  for(const node of dedupedCollab.roots){
   box.append(buildCollabCard(node))
  }
  for(const {d,c} of collabMoreDevices){
   const moreBtn=el('button','ghostBtn loadMoreCollabBtn',c.loadingMore?`正在加载 ${d.name} 更多协作任务…`:`加载更多协作任务 · ${d.name}（已加载 ${c.items.length} / 共 ${c.total}）`)
   moreBtn.type='button'
   moreBtn.disabled=!!c.loadingMore
   moreBtn.onclick=()=>syncDeviceCollab(d,false,{append:true})
   box.append(moreBtn)
  }
 }
 if(collabNotices.length){
  visibleCount+=collabNotices.length
  for(const {d,col} of collabNotices){
   const card=el('div','taskCard')
   card.append(el('div','taskTitle',`${d.name} · 协作任务状态`),el('div','taskActionLine',col?.note||'此设备尚未接入协作任务'))
   box.append(card)
  }
 }

 const localPendingVerify=grouped?.localPendingVerify||[]
 if(taskScopeFilter!=='collab'&&(verifyList.length||verifyInterList.length||localPendingVerify.length)){
  visibleCount+=verifyList.length+verifyInterList.length+localPendingVerify.length
  addGroup('待核实（中断、回写未确认或服务重启）',verifyList.length+verifyInterList.length+localPendingVerify.length)
  for(const {d,inter} of verifyInterList){
   const card=el('div','taskCard verifyCard')
   const top=el('div','taskTop'),cp=el('div','taskCopy')
   cp.append(el('div','taskTitle',inter.title||'交互回写待核实'))
   const sub=el('div','taskSub')
   sub.append(el('span','',`${d.name} · ${harnessMeta(inter.kind,d).name}`),el('span','tag warnTag','回写未确认'))
   cp.append(sub);top.append(badge(inter.kind,d),cp)
   const deliv=inter.resolution?.delivery==='uncertain'?'回复送达结果未知（已禁止自动重发），请先核对原会话':'工具拒收了本次回复，未确认生效，请核对原会话'
   const btns=el('div','taskBtns')
   if(inter.threadId){
    const openBtn=el('button','approveBtn','查看原会话')
    openBtn.type='button';openBtn.onclick=()=>jumpToThread(d,inter.threadId,inter.kind,inter.title,'')
    btns.append(openBtn)
   }
   const ackBtn=el('button','ghostSmall','已核对移除')
   ackBtn.type='button'
   ackBtn.onclick=async()=>{
    ackBtn.disabled=true
    const r=await call('resolveInteraction',{host:d.host,interactionId:inter.interactionId,taskId:inter.taskId,expectedVersion:inter.version,action:'ack'})
    if(r.ok){
     if(r.interaction||r.task){
      applyTaskEventToDevice(d,{type:'interaction_resolved',pairId:d.pairId,payload:{...(r.interaction?{interaction:r.interaction}:{}),...(r.task?{task:r.task}:{})}})
     }
     notice('已标记核对完成')
    }else notice(errors[r.error]||'状态已更新')
    syncDeviceTasks(d,false)
   }
   btns.append(ackBtn)
   card.append(top,el('div','taskActionLine',deliv),btns)
   box.append(card)
  }
  for(const {d,item} of localPendingVerify){
   const card=el('div','taskCard verifyCard')
   const top=el('div','taskTop'),cp=el('div','taskCopy')
   cp.append(el('div','taskTitle',item.op==='create'?'未确认的新建会话请求':'未确认的发送请求'))
   const sub=el('div','taskSub')
   sub.append(el('span','',`${d.name} · ${harnessMeta(item.kind||'Codex',d).name}`),el('span','tag warnTag','待核实回执'))
   cp.append(sub);top.append(badge(item.kind||'Codex',d),cp)
   const btns=el('div','taskBtns')
   const recheck=el('button','approveBtn','重新核对')
   recheck.type='button'
   recheck.onclick=async()=>{
    recheck.disabled=true
    try{
     const lk=await call('tasksLookup',{host:d.host,clientRequestId:item.clientRequestId})
     if(lk.found&&lk.task){
      applyTaskEventToDevice(d,{type:'task_updated',pairId:d.pairId,generation:lk.generation||'',payload:{task:lk.task}})
      applyUnifiedReceipt({
       d,
       clientRequestId:item.clientRequestId,
       taskId:lk.task.taskId||'',
       task:lk.task,
       row:lk.row||null,
       status:'accepted',
       source:'tasks_recheck',
       fromDelayed:true
      })
      notice(`${d.name}：已查到原任务记录并同步关联草稿`)
      renderTasks()
     }else if(lk.found&&lk.inFlight){
      notice(`${d.name}：电脑端仍在处理该请求，请稍候`)
     }else if(lk.error){
      notice(errors[lk.error]||'暂时无法连接电脑')
     }else{
      notice(`${d.name}：仍未查到记录，请核对原会话后再决定是否移除`)
     }
    }finally{
     recheck.disabled=false
    }
   }
   const dismiss=el('button','ghostSmall','已核对移除')
   dismiss.type='button'
   dismiss.onclick=async()=>{
    localVerifyOps.delete(d.host+'|'+item.clientRequestId)
    await call('clearPendingOp',{host:d.host,clientRequestId:item.clientRequestId})
    renderTasks()
   }
   btns.append(recheck,dismiss)
   card.append(top,el('div','taskActionLine',`${item.reason}（请求号 ${item.clientRequestId.slice(0,8)}）`),btns)
   box.append(card)
  }
  for(const {d,tk} of verifyList)box.append(buildTaskCard(d,tk))
 }

 if(externalList.length&&taskScopeFilter!=='collab'){
  visibleCount+=externalList.length
  addGroup('外部桌面运行中（只读观察）',externalList.length)
  for(const {d,ext,ageMs,legacyLimited} of externalList){
   const card=el('div','taskCard externalCard')
   const top=el('div','taskTop'),cp=el('div','taskCopy')
   cp.append(el('div','taskTitle',ext.title||'外部会话'))
   const sub=el('div','taskSub')
   const ageSec=Math.max(0,Math.floor((Number(ageMs)||0)/1000))
   sub.append(el('span','',`${d.name} · ${harnessMeta(ext.kind,d).name}`))
   if(ext.workspace)sub.append(el('span','tag',ext.workspace))
   sub.append(el('span','tag roTag',`外部运行中 · 只读`))
   sub.append(el('span','tag',`核实于 ${ageSec}s 前`))
   if(legacyLimited)sub.append(el('span','tag','旧端观察信息有限'))
   cp.append(sub);top.append(badge(ext.kind,d),cp)
   const btns=el('div','taskBtns')
   const viewBtn=el('button','ghostSmall','查看原会话')
   viewBtn.type='button';viewBtn.onclick=()=>jumpToThread(d,ext.threadId,ext.kind,ext.title,ext.workspace)
   btns.append(viewBtn)
   card.append(top,btns);box.append(card)
  }
  // C2 + C3: Explicit truncation notice with read-only expand & per-device filter
  for(const {d,eval:ev} of externalNotices){
   if(!ev?.hasMore)continue
   const trunc=el('div','taskCard extNoticeCard')
   const txt=query
    ?`${d.name}：已显示 ${ev.returned} 条，另有记录（授权范围内共观察到 ${ev.observedCount} 条；当前关键词筛选仅统计已加载项）`
    :`${d.name}：已显示 ${ev.returned} 条，另有记录（授权范围内共观察到 ${ev.observedCount} 条）`
   trunc.append(el('div','taskActionLine',txt))
   const btns=el('div','taskBtns')
   if(!d.taskSync.externalExpanded){
    const expBtn=el('button','ghostSmall','展开更多（只读）')
    expBtn.type='button'
    expBtn.onclick=()=>{d.taskSync.externalExpanded=true;refreshExternalTasks(d.host,{force:true,externalLimit:100})}
    btns.append(expBtn)
   }
   if(taskMachineFilter!==d.host){
    const filtBtn=el('button','ghostSmall',`仅看 ${d.name}`)
    filtBtn.type='button'
    filtBtn.onclick=()=>{taskMachineFilter=d.host;resetBoardPage()}
    btns.append(filtBtn)
   }
   trunc.append(btns)
   box.append(trunc)
  }
 }

 // C3: Unverified / expired / unavailable / partial external observations — NEVER in red active badge, NEVER in done!
 const unverifiedNotices=externalNotices.filter(n=>n.eval&&(n.eval.trust==='unavailable'||n.eval.trust==='expired'||n.eval.trust==='offline'||(n.eval.trust==='partial'&&n.eval.failedHarnesses?.length)))
 if(taskScopeFilter!=='collab'&&(unverifiedExternalList.length||unverifiedNotices.length)){
  visibleCount+=unverifiedExternalList.length+unverifiedNotices.length
  addGroup('外部状态未核实',unverifiedExternalList.length||unverifiedNotices.length)
  for(const {d,eval:ev} of unverifiedNotices){
   const nCard=el('div','taskCard extUnverifiedCard')
   nCard.append(
    el('div','taskTitle',`${d.name} · 外部状态暂未核实`),
    el('div','taskActionLine',ev.notice||'暂时无法核实外部桌面运行状态（不影响已记录任务）')
   )
   const btns=el('div','taskBtns')
   const reBtn=el('button','ghostSmall','重新核实')
   reBtn.type='button'
   reBtn.onclick=()=>refreshExternalTasks(d.host,{force:true})
   btns.append(reBtn)
   nCard.append(btns)
   box.append(nCard)
  }
  for(const {d,ext,trust} of unverifiedExternalList){
   const card=el('div','taskCard extUnverifiedCard')
   const top=el('div','taskTop'),cp=el('div','taskCopy')
   cp.append(el('div','taskTitle',ext.title||'外部会话'))
   const sub=el('div','taskSub')
   sub.append(el('span','',`${d.name} · ${harnessMeta(ext.kind,d).name}`))
   sub.append(el('span','tag warnTag',trust==='offline'?'设备离线 · 未核实':(trust==='unavailable'?'采集失败 · 未核实':'超过 30s · 未核实')))
   cp.append(sub);top.append(badge(ext.kind,d),cp)
   const btns=el('div','taskBtns')
   const reBtn=el('button','ghostSmall','重新核实')
   reBtn.type='button';reBtn.onclick=()=>refreshExternalTasks(d.host,{force:true})
   const viewBtn=el('button','ghostSmall','查看原会话')
   viewBtn.type='button';viewBtn.onclick=()=>jumpToThread(d,ext.threadId,ext.kind,ext.title,ext.workspace)
   btns.append(reBtn,viewBtn)
   card.append(top,btns);box.append(card)
  }
 }

 if(doneList.length&&taskScopeFilter!=='collab'){
  visibleCount+=doneList.length
  addGroup('最近结束',doneList.length)
  doneList.sort((a,b)=>(b.tk.updatedAt||0)-(a.tk.updatedAt||0))
  const shownDone=doneList.slice(0,doneVisibleCount)
  for(const {d,tk} of shownDone)box.append(buildTaskCard(d,tk))
  if(doneList.length>shownDone.length){
   const moreDone=el('button','ghostBtn loadMoreDoneBtn',`显示更多已结束任务（已显示 ${shownDone.length} / 共 ${doneList.length}）`)
   moreDone.type='button'
   moreDone.onclick=()=>{doneVisibleCount+=25;renderTasks()}
   box.append(moreDone)
  }
 }

 // S02: Compute empty state strictly from VISIBLE rendered items under active taskScopeFilter!
 if(visibleCount===0&&!errorsList.length&&!partialList.length){
  box.append(el('div','emptyState',attentionOnly?'暂无待确认事项，可能已处理或过期':filtering?'当前设备范围内无匹配任务':devices.length?(taskScopeFilter==='collab'?'当前没有可展示的协作任务。\n请先在电脑控制面板勾选「允许手机查看本机协作任务摘要」。':'当前没有进行中或近期任务。\n从「会话」页发起任务后，三台电脑的实时状态会汇总在这里。'):'请先在「设备」页添加你的电脑'))
 }
 if(isTasksVisible()){
  box.scrollTop=position.list
  by('tasks').scrollTop=position.pane
  restoreBoardTop=null
 }
}

// F05 + W5: Resolve TRUE origin host before returning to original session (never send /history to wrong executor!).
function handleCollabReturnToThread(reportingDev,item,isOriginHost=null){
 const collabLib=window.AgentHubCollab
 const resolved=collabLib?.resolveOriginTarget
  ?collabLib.resolveOriginTarget(item,reportingDev,devices,{isOriginHost})
  :{status:item?.threadId?'ready':'missing_thread',target:reportingDev,matches:reportingDev?[reportingDev]:[],readOnly:!reportingDev?.control,reason:''}
 const safeNotice=msg=>{if(typeof notice==='function')notice(msg)}
 const safeClose=()=>{if(typeof closeSheet==='function')closeSheet()}
 if(resolved.status==='ready'&&resolved.target){
  safeClose()
  if(resolved.readOnly)safeNotice(`「${resolved.target.name}」当前为只读模式，将打开原会话供查看`)
  jumpToThread(resolved.target,item.threadId,item.threadKind||item.originHarness||item.kind,item.title,item.project)
  return
 }
 if(resolved.status==='offline'||resolved.status==='unknown_origin'){
  safeNotice(resolved.reason||'发起设备当前不可达，暂无法打开原会话')
  return
 }
 if(resolved.status==='ambiguous'&&resolved.matches?.length&&typeof openSheet==='function'){
  openSheet({
   title:'选择原会话所在电脑',
   renderItems(box){
    box.textContent=''
    box.append(el('div','interWarn',resolved.reason))
    for(const cand of resolved.matches){
     const b=el('button','sheetOption',`${cand.name} (${cand.online?'在线':'离线'})`)
     b.type='button'
     b.onclick=()=>{safeClose();if(typeof machineFilter!=='undefined')machineFilter=cand.host;if(typeof show==='function')show('inbox');if(typeof reset==='function')reset();safeNotice(`已切到「${cand.name}」，请手动选择原会话核对（未自动新建）`)}
     box.append(b)
    }
   }
  })
  return
 }
 safeClose()
 if(resolved.target&&typeof machineFilter!=='undefined')machineFilter=resolved.target.host
 if(typeof show==='function')show('inbox')
 if(typeof reset==='function')reset()
 safeNotice(resolved.reason||'未找到可靠原会话关联，请手动选择对应会话核对（未自动新建）')
}

function buildCollabCard(node){
 const {d,item,children,isOriginHost}=node
 const collabLib=window.AgentHubCollab
 const badges=collabLib?collabLib.statusBadges(item):{exec:{label:item.executionStatus,cls:''},file:{label:item.fileStatus,cls:''},accept:{label:item.acceptanceStatus,cls:''}}
 const card=el('div','taskCard'+(item.executionStatus==='waiting_resource'||item.anomalies?.length?' verifyCard':''))
 const top=el('div','taskTop'),cp=el('div','taskCopy')
 cp.append(el('div','taskTitle',item.title||item.collabId))
 const sub=el('div','taskSub')
 const routeLabel=item.originDevice&&item.executorDevice&&item.originDevice!==item.executorDevice
  ?`${item.originDevice} → ${item.executorDevice}`
  :(item.executorDevice||d.name)
 sub.append(el('span','',routeLabel))
 if(item.executorHarness)sub.append(el('span','tag',item.executorHarness))
 sub.append(el('span','tag '+badges.exec.cls,badges.exec.label))
 sub.append(el('span','tag '+badges.file.cls,badges.file.label))
 sub.append(el('span','tag '+badges.accept.cls,badges.accept.label))
 if(item.updatedAt)sub.append(el('span','',when(item.updatedAt)))
 cp.append(sub);top.append(badge(item.threadKind||item.kind||'Codex',d),cp)
 card.append(top)
 if(item.waitReason)card.append(el('div','taskActionLine',item.executionStatus==='waiting_resource'?`等待资源：${item.waitReason}（不会自动切换服务）`:item.waitReason))
 else if(item.summary)card.append(el('div','taskActionLine',item.summary))
 const anom=collabLib?collabLib.anomalyMessages(item.anomalies):[]
 if(anom.length)card.append(el('div','taskActionLine','关系提示：'+anom.join('；')))
 if(children?.length){
  const listEl=el('div','collabChildList')
  for(const ch of children.slice(0,4)){
   const cb=collabLib?collabLib.statusBadges(ch.item):{exec:{label:ch.item.executionStatus,cls:''}}
   // F07: Clickable child row opens child detail sheet (supporting grandchildren & child-specific artifacts)!
   const row=el('button','collabChildRow collabChildBtn')
   row.type='button'
   const deepHint=ch.descendantCount>0?` · 含${ch.descendantCount}步`:''
   row.append(el('span','collabChildTitle',`${ch.item.step||ch.item.title} (${ch.item.executorDevice||d.name})${deepHint}`),el('span','tag '+cb.exec.cls,cb.exec.label))
   row.onclick=()=>openCollabDetailSheet(ch.d||d,ch.item,{isOriginHost:ch.isOriginHost})
   listEl.append(row)
  }
  if(children.length>4){
   const moreHint=el('div','collabChildMore',`还有 ${children.length-4} 个子步骤，点「查看详情」展开`)
   listEl.append(moreHint)
  }
  card.append(listEl)
 }
 const btns=el('div','taskBtns')
 const detBtn=el('button','approveBtn',item.authorizedArtifactCount?`详情与交付物 (${item.authorizedArtifactCount})`:'查看详情')
 detBtn.type='button';detBtn.onclick=()=>openCollabDetailSheet(d,item,{isOriginHost})
 btns.append(detBtn)
 const refKey=item.ref||item.collabId
 const watched=isCollabWatched(d.host,refKey)
 const activeCollab=collabLib?collabLib.isCollabActive(item):['queued','running','waiting_resource'].includes(item.executionStatus)
 if(activeCollab||watched){
  const wBtn=el('button',watched?'ghostSmall on':'ghostSmall',watched?'已关注':'关注进度')
  wBtn.type='button';wBtn.onclick=()=>toggleCollabWatch(d,item)
  btns.append(wBtn)
 }
 if(item.threadId){
  const thBtn=el('button','','回原会话')
  thBtn.type='button';thBtn.onclick=()=>handleCollabReturnToThread(d,item,isOriginHost)
  btns.append(thBtn)
 }
 card.append(btns)
 return card
}

async function openCollabDetailSheet(d,item,{isOriginHost=null}={}){
 const reqToken=openSheet({
  title:item.title||'协作任务详情',
  renderItems(box){
   box.textContent=''
   box.append(el('div','interNote','正在加载协作任务详情与已授权交付物…'))
  }
 })
 const detail=await call('collabDetail',{host:d.host,ref:item.ref||'',collabId:item.collabId||'',originDevice:item.originDevice||''})
 // F12: Discard late response if user already closed the sheet or switched to another sheet/view!
 if(activeSheetToken!==reqToken||!sheetClose)return
 const liveItem=detail?.item||item
 const collabLib=window.AgentHubCollab
 const badges=collabLib?collabLib.statusBadges(liveItem):{exec:{label:liveItem.executionStatus,cls:''},file:{label:liveItem.fileStatus,cls:''},accept:{label:liveItem.acceptanceStatus,cls:''}}
 const resolvedOrigin=collabLib?.resolveOriginTarget
  ?collabLib.resolveOriginTarget(liveItem,d,devices,{isOriginHost})
  :{status:liveItem.threadId?'ready':'missing_thread',target:d,readOnly:!d.control,reason:''}
 openSheet({
  title:liveItem.title||'协作任务详情',
  renderItems(box){
   box.textContent=''
   box.append(el('div','interNote','外部协作任务仅提供只读观察与授权交付物查看，不包含审批、回答或远程中止入口。'))
   if(detail?.parent){
    const pBtn=el('button','ghostBtn parentNavBtn',`↑ 返回父任务：${detail.parent.title||detail.parent.collabId}`)
    pBtn.type='button'
    pBtn.onclick=()=>openCollabDetailSheet(d,detail.parent,{isOriginHost})
    box.append(pBtn)
   }
   const grid=el('div','detailMeta')
   const addCell=(k,v)=>{const c=el('div','detailCell');c.append(el('small','',k),el('strong','',v||'未知'));grid.append(c)}
   addCell('发起端 / 执行设备',`${liveItem.originDevice||d.name} → ${liveItem.executorDevice||d.name}`)
   addCell('实际工具 / 流程',`${liveItem.executorHarness||liveItem.kind||'未知'}${liveItem.workflow?' · '+liveItem.workflow:''}`)
   addCell('执行状态',badges.exec.label)
   addCell('文件校验 / 验收',`${badges.file.label} · ${badges.accept.label}`)
   box.append(grid)
   if(liveItem.waitReason)box.append(el('div','interWarn',liveItem.executionStatus==='waiting_resource'?`资源等待中：${liveItem.waitReason}（请等待资源释放，系统不会自动切换服务）`:`原因：${liveItem.waitReason}`))
   const anom=collabLib?collabLib.anomalyMessages(liveItem.anomalies):[]
   if(anom.length)box.append(el('div','interWarn','任务关系说明：'+anom.join('；')))

   if(detail?.children?.length){
    box.append(el('div','fieldLabel',`子步骤（${detail.children.length}，点击查看详情与产物）`))
    for(const ch of detail.children){
     const cb=collabLib.statusBadges(ch)
     const r=el('button','diagRow diagRowBtn')
     r.type='button'
     const subHint=ch.childCount>0?` · 下级 ${ch.childCount} 步`:''
     r.append(el('strong','',`${ch.step||ch.title} (${ch.executorDevice})${subHint}`),el('span','',`${cb.exec.label} · ${cb.file.label} · ${cb.accept.label} ›`))
     r.onclick=()=>openCollabDetailSheet(d,ch,{isOriginHost})
     box.append(r)
    }
   }

   // Artifacts section
   box.append(el('div','fieldLabel','授权交付物'))
   if(detail?.error){
    box.append(el('div','interNote',errors[detail.error]||'暂时无法获取详情'))
   }else if(!detail?.artifactsAllowed){
    box.append(el('div','interNote','电脑端未开启「允许手机读取和下载授权交付物」。如需在手机预览报告或截图，请在电脑控制面板勾选该项。'))
   }else if(!detail?.artifacts?.length){
    box.append(el('div','interNote',liveItem.fileStatus==='not_collected'?'等待发起机取回并核验交付副本（手机刷新不会自动执行 collect 或搬运文件）。':'当前任务暂无已授权给手机的交付副本。'))
   }else{
    for(const art of detail.artifacts)box.append(buildArtifactRow(d,art))
   }

   // F11 + F05: Watch toggle & origin-host-aware return to original session (never auto-create!)
   const acts=el('div','interActions')
   const refKey=liveItem.ref||liveItem.collabId
   const watched=isCollabWatched(d.host,refKey)
   const activeCollab=collabLib?collabLib.isCollabActive(liveItem):['queued','running','waiting_resource'].includes(liveItem.executionStatus)
   if(activeCollab||watched){
    const wBtn=el('button','declineBtn',watched?'取消关注此任务':'关注此协作进度')
    wBtn.type='button'
    wBtn.onclick=async()=>{
     const next=await toggleCollabWatch(d,liveItem)
     wBtn.textContent=next?'取消关注此任务':'关注此协作进度'
    }
    acts.append(wBtn)
   }
   if(resolvedOrigin.status==='ready'&&resolvedOrigin.target){
    const backBtn=el('button','allowOnceBtn',resolvedOrigin.readOnly?`查看原会话（${resolvedOrigin.target.name}只读）`:`回到原会话继续（${resolvedOrigin.target.name}）`)
    backBtn.type='button'
    backBtn.onclick=()=>handleCollabReturnToThread(d,liveItem,isOriginHost)
    acts.append(backBtn)
   }else{
    const pickBtn=el('button','declineBtn',resolvedOrigin.status==='offline'?`发起端离线（${resolvedOrigin.target?.name||liveItem.originDevice}）`:'未关联原会话 · 手动选择核对')
    pickBtn.type='button'
    pickBtn.onclick=()=>handleCollabReturnToThread(d,liveItem,isOriginHost)
    acts.append(pickBtn)
   }
   box.append(acts)
  }
 })
}

function buildArtifactRow(d,art){
 const row=el('div','artifactRow')
 const head=el('div','artifactHead')
 head.append(el('span','artifactName',art.displayName),el('span','tag liveTag',art.fileVerification==='verified'?'文件未损坏 (SHA-256)':'待校验'))
 const accLabel=art.acceptanceStatus==='accepted'?'结论已验收':art.acceptanceStatus==='rejected'?'验收未通过':'结论待验收'
 const meta=el('div','artifactMeta')
 meta.append(
  el('span','',`${fmtSize(art.size)} · v${art.version}`),
  el('span','',art.source==='orchestration'?'编排副本':'手动发布'),
  el('span','tag '+(art.acceptanceStatus==='accepted'?'liveTag':'roTag'),accLabel)
 )
 const btns=el('div','artifactBtns')
 if(art.previewable){
  const pv=el('button','','安全预览')
  pv.type='button';pv.onclick=()=>openArtifactPreviewSheet(d,art)
  btns.append(pv)
 }
 const sv=el('button','primaryMini',art.saveOnly?'校验下载并另存 PDF':'下载并另存为')
 sv.type='button';sv.onclick=()=>downloadAndSaveArtifact(d,art,sv)
 btns.append(sv)
 row.append(head,meta,btns)
 return row
}

async function openArtifactPreviewSheet(d,art){
 const reqToken=openSheet({
  title:art.displayName||'交付物预览',
  renderItems(box){box.textContent='';box.append(el('div','interNote','正在校验并读取安全预览…'))}
 })
 const r=await call('artifactPreview',{host:d.host,artifactId:art.artifactId,taskId:art.taskId||'',collabId:art.collabId||'',originDevice:art.originDevice||''})
 // F12: Discard late response if user closed/replaced the sheet while loading!
 if(activeSheetToken!==reqToken||!sheetClose)return
 if(r.error){
  closeSheet()
  notice(errors[r.error]||'无法预览该交付物')
  return
 }
 openSheet({
  title:r.displayName||art.displayName,
  renderItems(box){
   box.textContent=''
   // F08: Explicitly distinguish accepted / rejected / unassessed in artifact preview!
   const accLabel=r.acceptanceStatus==='accepted'
    ?'结论已验收'
    :(r.acceptanceStatus==='rejected'?'验收未通过（已明确拒绝）':'结论尚未验收（文件未损坏不代表已验收）')
   box.append(el('div',r.acceptanceStatus==='rejected'?'interWarn':'interNote',`SHA-256 文件校验通过 · ${accLabel} · 预览已关闭外部资源加载`))
   if(r.kind==='text'){
    if(r.truncated)box.append(el('div','interWarn','文件超过 256 KB，当前仅安全预览前 256 KB；完整内容请点下方另存为。'))
    const mdBox=el('div','previewMd md')
    if(r.mimeType==='text/markdown')renderMarkdown(mdBox,r.text||'',false)
    else mdBox.textContent=r.text||''
    box.append(mdBox)
   }else if(r.kind==='image'){
    if(r.dataUrl){
     const img=el('img','previewImg');img.src=r.dataUrl;img.alt=r.displayName;box.append(img)
    }else{
     box.append(el('div','interNote',r.note||'图片较大，请直接点击下方下载校验并另存为查看。'))
    }
   }else{
    box.append(el('div','interNote',r.note||'PDF 仅支持下载校验后另存为查看。'))
   }
   const acts=el('div','interActions')
   const sv=el('button','allowOnceBtn','校验下载并另存为')
   sv.type='button';sv.onclick=()=>downloadAndSaveArtifact(d,r,sv)
   acts.append(sv);box.append(acts)
  }
 })
}

window.artifactProgress=raw=>{
 try{
  const p=JSON.parse(raw)
  if(p?.pct!=null)notice(`正在分块下载并校验… ${p.pct}%`)
 }catch{}
}

function downloadAndSaveArtifact(d,art,btn){
 ask(
  '下载并另存为本地文件？',
  `将通过 512 KB 分块下载并在手机原生层复算 SHA-256 校验。\n提示：另存到系统目录后，无法通过撤销配对自动收回该副本。`,
  '开始下载',
  async()=>{
   if(btn)btn.disabled=true
   notice('正在分块下载交付物并校验摘要…')
   const dl=await call('downloadArtifact',{
    host:d.host,artifactId:art.artifactId,version:art.version||1,
    sha256:art.sha256||'',size:art.size||0,taskId:art.taskId||'',collabId:art.collabId||''
   })
   if(btn)btn.disabled=false
   if(!dl.ok){
    notice(errors[dl.error]||'下载校验失败，请重试')
    return
   }
   const sv=await call('saveArtifact',{
    host:d.host,artifactId:art.artifactId,version:dl.version||art.version||1,
    sha256:dl.sha256||art.sha256||'',taskId:art.taskId||'',collabId:art.collabId||'',
    displayName:art.displayName||'artifact',mimeType:art.mimeType||'application/octet-stream'
   })
   if(sv.ok)notice('已通过最新授权与 SHA-256 校验并保存到选定位置')
   else if(!sv.cancelled)notice(errors[sv.error]||'当前无法确认电脑授权或校验失败，禁止直接另存，请联网后重试')
  }
 )
}

async function openDeviceArtifactsSheet(d){
 const reqToken=openSheet({
  title:`授权交付物 · ${d.name}`,
  renderItems(box){box.textContent='';box.append(el('div','interNote','正在读取该电脑上的全部已授权交付物…'))}
 })
 const r=await call('artifactsList',{host:d.host})
 if(activeSheetToken!==reqToken||!sheetClose)return
 openSheet({
  title:`授权交付物 · ${d.name}`,
  renderItems(box){
   box.textContent=''
   if(r.error){
    box.append(el('div','interWarn',errors[r.error]||'暂时无法读取交付物'))
    return
   }
   if(!r.items?.length){
    box.append(el('div','interNote','该电脑暂无已授权交付物。可在电脑端控制面板「管理交付物」发布。'))
    return
   }
   for(const art of r.items)box.append(buildArtifactRow(d,art))
  }
 })
}

async function openTaskArtifactsSheet(d,tk){
 const reqToken=openSheet({
  title:`任务交付物 · ${tk.title||'未命名任务'}`,
  renderItems(box){box.textContent='';box.append(el('div','interNote','正在读取该任务的已授权交付物…'))}
 })
 const r=await call('artifactsList',{host:d.host,taskId:tk.taskId})
 if(activeSheetToken!==reqToken||!sheetClose)return
 openSheet({
  title:`任务交付物 · ${tk.title||'未命名任务'}`,
  renderItems(box){
   box.textContent=''
   if(r.error){
    box.append(el('div','interWarn',errors[r.error]||'暂时无法读取交付物'))
    return
   }
   if(!r.items?.length){
    box.append(el('div','interNote','此任务暂无已授权交付物。可在电脑端控制面板「管理交付物」手动添加。'))
    return
   }
   for(const art of r.items)box.append(buildArtifactRow(d,art))
  }
 })
}

function probeDeviceHealth(d,{force=false}={}){
 if(!d)return Promise.resolve({ok:false,error:'offline'})
 const host=d.host
 const startPairId=d.pairId||''
 const existing=activeHealthProbes.get(host)
 if(existing&&!force&&existing.pairId===startPairId)return existing.promise
 const transport=normTransport(d)
 const probeSeq=diagStore?diagStore.beginProbe(host,startPairId,transport):0
 const t0=typeof performance!=='undefined'&&performance.now?performance.now():Date.now()
 const promise=(async()=>{
  let r=await call('health',{host,timeoutMs:3000}).catch(()=>({ok:false,error:'offline'}))
  const elapsed=Math.max(0,Math.round((typeof performance!=='undefined'&&performance.now?performance.now():Date.now())-t0))
  const liveDev=devices.find(x=>x.host===host)
  if(!liveDev)return {ok:false,error:'cancelled',cancelled:true}
  if(startPairId&&liveDev.pairId&&liveDev.pairId!==startPairId)return {ok:false,error:'cancelled',cancelled:true}
  if(diagStore&&probeSeq&&!diagStore.isProbeCurrent(host,liveDev.pairId||startPairId,probeSeq)){
   return {ok:false,error:'cancelled',cancelled:true}
  }
  if(r&&r.cancelled)return r
  if(typeof r?.networkAvailable==='boolean')lastNetworkAvailable=r.networkAvailable

  // Explicit 404 ONLY fallback to read-only /version for legacy <=0.15.1 desktops (NEVER on timeout/401/403/cert!)
  let legacyFallback=false
  if(r&&(r.error==='unsupported'||r.httpStatus===404)){
   const vr=await call('version',{host}).catch(()=>({error:'offline'}))
   const liveAfter=devices.find(x=>x.host===host)
   if(!liveAfter)return {ok:false,error:'cancelled',cancelled:true}
   if(diagStore&&probeSeq&&!diagStore.isProbeCurrent(host,liveAfter.pairId||startPairId,probeSeq)){
    return {ok:false,error:'cancelled',cancelled:true}
   }
   if(vr&&!vr.error&&vr.version){
    legacyFallback=true
    r={
     ok:true,legacyFallback:true,httpStatus:200,networkAvailable:true,
     version:vr.version,apiVersion:vr.apiVersion||1,pairId:vr.pairId||liveAfter.pairId||'',
     transport:normTransport(vr.transport||liveAfter),features:vr.features||{},
     latencyMs:Math.max(0,Math.round((typeof performance!=='undefined'&&performance.now?performance.now():Date.now())-t0))
    }
   }else if(vr&&vr.error){
    r={ok:false,error:vr.error,httpStatus:vr.error==='unauthorized'?401:0,networkAvailable:lastNetworkAvailable,transport,latencyMs:elapsed}
   }
  }

  const finalDev=devices.find(x=>x.host===host)
  if(!finalDev)return {ok:false,error:'cancelled',cancelled:true}
  if(finalDev.pairId&&r?.pairId&&finalDev.pairId!==r.pairId){
   return {ok:false,error:'cancelled',cancelled:true}
  }
  const lat=typeof r?.latencyMs==='number'?r.latencyMs:elapsed
  const effTransport=normTransport(r?.transport||finalDev)
  if(r&&r.connSnapshot)applyDeviceConnSnapshot(finalDev,r.connSnapshot,{source:'native'})

  if(r&&r.ok){
   // A2 invariant: Probe success NEVER resets an existing auth/certificate failure or grants write permissions!
   const authStillFailed=!!finalDev.authError
   if(!authStillFailed){
    finalDev.healthReachable=true
    if(r.version)finalDev.version=r.version
    if(r.apiVersion)finalDev.apiVersion=Math.max(finalDev.apiVersion||1,Number(r.apiVersion)||1)
    if(r.pairId&&!finalDev.pairId)finalDev.pairId=r.pairId
    if(effTransport!=='unknown')finalDev.transport=effTransport
    if(r.features&&typeof r.features==='object')finalDev.serverFeatures={...(finalDev.serverFeatures||{}),...r.features}
    finalDev.latencyMs=lat
   }
   const listLayer=finalDev.online
    ?{status:'ok',note:`已加载 ${finalDev.rows.length} 条会话`}
    :(finalDev.error&&!finalDev.authError
      ?{status:'failed',note:'电脑可达，会话列表未就绪'}
      :{status:'unknown',note:'尚未检测'})
   const harnessLayer=finalDev.online
    ?(Array.isArray(finalDev.fail)&&finalDev.fail.length
      ?{status:'partial',note:`${finalDev.fail.join('/')} 暂不可用`}
      :{status:'ok',note:`已就绪（${(finalDev.harnesses||[]).length||deviceHarnesses(finalDev).length} 个客户端）`})
    :{status:'unknown',note:'尚未检测'}
   if(diagStore){
    diagStore.recordLayers(host,finalDev.pairId||startPairId,{
     transport:effTransport,
     version:r.version||finalDev.version||'',
     latencyMs:lat,
     httpStatus:200,
     errorCategory:authStillFailed?finalDev.authError:'',
     markSuccess:!authStillFailed,
     network:{status:'ok',note:'手机网络已连接'},
     route:{status:'ok',note:`${transportName(effTransport)} 通道可达`},
     service:{status:'ok',note:legacyFallback?`旧版电脑端 v${r.version} 已响应（兼容模式）`:`AgentHub v${r.version||finalDev.version||'?'} 服务正常（${lat}ms）`},
     auth:authStillFailed
      ?{status:'failed',note:finalDev.authError==='certificate'?'证书校验失败，已停止重试':'权限已失效，已停止重试'}
      :{status:'ok',note:'配对凭据核验通过'},
     list:listLayer,
     harness:harnessLayer
    },probeSeq)
    scheduleSaveDiagSummary()
   }
   return {...r,legacyFallback,transport:effTransport,latencyMs:lat}
  }

  // Error path
  const errCode=String(r?.error||'offline')
  const info=diagMod?diagMod.classifyDiagError(errCode,{
   httpStatus:r?.httpStatus||0,
   transport:effTransport,
   etPhase:r?.etPhase||finalDev.conn?.phase||'',
   etReason:r?.connSnapshot?.reason||finalDev.conn?.reason||''
  }):{category:errCode,title:'此项未能确认',detail:'未能确认远端状态',advice:'请稍后重试',stopAutoRetry:false}

  if(errCode==='unauthorized'||errCode==='forbidden'||errCode==='certificate'){
   markDeviceAuthError(finalDev,errCode==='certificate'?'certificate':'unauthorized')
   if(diagStore){
    diagStore.recordLayers(host,finalDev.pairId||startPairId,{
     transport:effTransport,
     latencyMs:lat,
     httpStatus:r?.httpStatus||(errCode==='unauthorized'?401:errCode==='forbidden'?403:0),
     errorCategory:info.category,
     network:{status:'ok',note:'手机网络已连接'},
     route:{status:'ok',note:`${transportName(effTransport)} 已到达目标入口`},
     service:{status:'failed',note:info.title},
     auth:{status:'failed',note:info.detail}
    },probeSeq)
    scheduleSaveDiagSummary()
   }
  }else if(errCode==='noNetwork'){
   finalDev.healthReachable=false
   if(diagStore){
    diagStore.recordLayers(host,finalDev.pairId||startPairId,{
     transport:effTransport,
     latencyMs:0,
     httpStatus:0,
     errorCategory:'no_network',
     network:{status:'failed',note:'手机网络不可用。联网后将重新检查。'},
     route:{status:'unknown',note:'尚未检测'},
     service:{status:'unknown',note:'尚未检测'},
     auth:{status:'unknown',note:'尚未检测'}
    },probeSeq)
    scheduleSaveDiagSummary()
   }
  }else{
   finalDev.healthReachable=false
   const isGateway=info.category==='gateway_error'
   const isEtWait=info.category==='et_connecting'
   const isEtNodeOk=info.category==='et_no_computer'
   if(diagStore){
    diagStore.recordLayers(host,finalDev.pairId||startPairId,{
     transport:effTransport,
     latencyMs:lat,
     httpStatus:r?.httpStatus||0,
     errorCategory:info.category,
     network:{status:'ok',note:'手机网络已连接'},
     route:{
      status:isGateway?'ok':(isEtWait?'checking':(isEtNodeOk?'partial':'failed')),
      note:isGateway?`${transportName(effTransport)} 公网入口已响应（HTTP ${r?.httpStatus||502}）`:info.title
     },
     service:{
      status:isEtWait?'checking':'unknown',
      note:isEtWait?'等待 EasyTier 建链完成后核对':info.detail
     },
     auth:{status:'unknown',note:'尚未检测'}
    },probeSeq)
    scheduleSaveDiagSummary()
   }
  }
  return {...r,error:errCode,classified:info,transport:effTransport,latencyMs:lat}
 })().finally(()=>{
  const cur=activeHealthProbes.get(host)
  if(cur&&cur.promise===promise)activeHealthProbes.delete(host)
  if(isDevicesVisible())renderDevices()
 })
 activeHealthProbes.set(host,{seq:probeSeq,pairId:startPairId,promise})
 return promise
}

// Revalidate only the stored endpoint and pairing. Never re-pair or trust a new pin.
async function verifyCertificate(d){
 if(!d||d.authError!=='certificate'||d.verifyingCert||!devices.includes(d))return
 const pair=d.pairId
 if(!pair){notice('缺少配对标识，请在电脑上核对原配对');return}
 const vt=netVerify.beginVerify(d,devices)
 if(!vt.ok)return
 if(isDevicesVisible())renderDevices()
 try{
  const results=await refresh({targetHost:d.host,skipSideEffects:true,verifyDevice:d,verifyTicket:vt})
  const outcome=Array.isArray(results)?results[0]:null
  if(!devices.includes(d)||d.pairId!==pair)return
  if(vt.epoch!==netVerify.currentEpoch()||outcome?.abortedReason==='network_changed'){
   if(d.authError==='certificate'&&!d.verifyingCert)notice('网络已切换，请重新验证')
   return
  }
  if(d.verifySeq!==vt.verifySeq)return
  if(d.online&&!d.authError){
   // 0.19.1 A5: Reuse read-only receipt reconciliation & single stream recovery without re-reading /list or disturbing other PCs
   if(active&&d.apiVersion>=2){
    Promise.allSettled([
     reconcilePendingOps(d.host),
     syncNativeUploads(0,d.host),
     reconcilePendingNativeQueueItems(d.host)
    ]).catch(()=>{})
    if(!watchState.watching&&d.taskSync&&d.taskSync.supported!==false){
     syncDeviceTasks(d,true)
    }
   }
   if(view==='chat'&&selected&&selected.d?.host===d.host){
    if(selected.streaming&&selected.runId&&!activeStream)attachStream(selected,selected.runId)
    else if(!selected.new&&!selected.streaming)poll(true)
    else paintState(selected)
   }
   notice(d.name+' 证书和原配对验证通过')
  }else notice(errors[d.error]||'暂未通过验证，原配对已保留')
 }finally{
  if(netVerify.finishVerify(vt)&&isDevicesVisible())renderDevices()
 }
}

async function reconnectSingleDevice(d){
 if(!d)return
 const targetHost=d.host
 if(typeof orderedReconnectRecovery==='function'){
  await orderedReconnectRecovery({reason:'single',targetHost})
 }
}

function buildDeviceHandoffItems(d){
 // B3: Max 3 actionable entries ordered: 待用户处理 -> 回执待核实 -> 可继续的原会话
 // Strictly scoped to (host, pairId), zero message body copying, safe fallback to filtered Tasks tab!
 if(!d||!d.online||d.authError)return []
 const items=[]
 const host=d.host,pairId=d.pairId||''
 const now=taskNow(d)
 const findRow=tid=>tid?(d.rows||[]).find(r=>r.id===tid)||null:null
 const jumpTasks=()=>{
  restoreBoard()
  taskMachineFilter=host
  show('tasks')
  syncDeviceTasks(d,false)
  renderTasks()
 }

 // 1. 待用户处理 (live pending approvals / questions on this device & pair)
 const pendingInters=(d.taskSync?.interactions||[])
  .filter(i=>i&&i.status==='pending'&&Number(i.expiresAt||0)>now&&(!i.pairId||!pairId||i.pairId===pairId))
  .sort((a,b)=>(Number(a.expiresAt)||0)-(Number(b.expiresAt)||0))
 for(const inter of pendingInters){
  if(items.length>=3)break
  items.push({
   category:'pending',
   badge:inter.type==='user_input'?'待回答':'待审批',
   title:inter.title||'待用户处理的操作',
   sub:inter.kind?`${inter.kind} · 等待确认`:'等待确认',
   cta:'去处理',
   onOpen(){
    const live=devices.find(x=>x.host===host)
    if(!live||!live.online||live.authError||(pairId&&live.pairId&&live.pairId!==pairId)){
     notice('该电脑状态已变更，请先核对连接');return
    }
    const cur=(live.taskSync?.interactions||[]).find(x=>x.interactionId===inter.interactionId&&x.status==='pending'&&Number(x.expiresAt||0)>taskNow(live))
    if(!cur){jumpTasks();notice('该待办状态已更新，已定位到此电脑任务页');return}
    openInteractionSheet(live,cur)
   }
  })
 }

 // 2. 回执待核实 (verify submissions in msgQueue or ledger tasks for THIS host & pair)
 const verifySeen=new Set()
 for(const sub of msgQueue.listAll()){
  if(items.length>=3)break
  if(sub.dismissed||sub.host!==host)continue
  if(sub.pairId&&pairId&&sub.pairId!==pairId)continue
  if(sub.status!=='verify'&&sub.status!=='checking')continue
  const key='sub:'+(sub.clientRequestId||sub.threadId||items.length)
  if(verifySeen.has(key))continue
  verifySeen.add(key)
  const hit=findRow(sub.threadId)
  items.push({
   category:'verify',
   badge:'待核实',
   title:hit?hit.title:'有 1 条发送记录待核对',
   sub:hit?`${hit.kind||sub.kind||'会话'} · 确认是否已送达`:'请先核对回执，避免重复发送',
   cta:hit?'回到原会话':'查看任务',
   onOpen(){
    const live=devices.find(x=>x.host===host)
    if(!live||!live.online||live.authError||(pairId&&live.pairId&&live.pairId!==pairId)){
     notice('该电脑配对已变化，已阻止跳转');return
    }
    const r=sub.threadId?(live.rows||[]).find(x=>x.id===sub.threadId):null
    if(r)openChat(live,r)
    else jumpTasks()
   }
  })
 }
 for(const tk of (d.taskSync?.tasks||[])){
  if(items.length>=3)break
  if(tk.status!=='verify')continue
  if(tk.pairId&&pairId&&tk.pairId!==pairId)continue
  const key='tk:'+(tk.taskId||tk.threadId||items.length)
  if(verifySeen.has(key))continue
  verifySeen.add(key)
  const hit=findRow(tk.threadId)
  items.push({
   category:'verify',
   badge:'待核实',
   title:tk.title||hit?.title||'有 1 条发送记录待核对',
   sub:tk.kind?`${tk.kind} · 发送回执待核对`:'发送回执待核对',
   cta:hit?'回到原会话':'查看任务',
   onOpen(){
    const live=devices.find(x=>x.host===host)
    if(!live||!live.online||live.authError||(pairId&&live.pairId&&live.pairId!==pairId)){
     notice('该电脑配对已变化，已阻止跳转');return
    }
    const r=tk.threadId?(live.rows||[]).find(x=>x.id===tk.threadId):null
    if(r)openChat(live,r)
    else jumpTasks()
   }
  })
 }

 // 3. 可继续的原会话 (running ledger tasks with confirmed threadId in d.rows, or most recent session after recovery)
 const seenThreads=new Set()
 for(const tk of (d.taskSync?.tasks||[])){
  if(items.length>=3)break
  if(!isActiveTaskStatus(tk.status))continue
  if(tk.pairId&&pairId&&tk.pairId!==pairId)continue
  const hit=findRow(tk.threadId)
  if(!hit||seenThreads.has(hit.id))continue
  seenThreads.add(hit.id)
  const ro=!d.control||hit.direct===false
  items.push({
   category:'resume',
   badge:ro?'只读':'进行中',
   title:hit.title||tk.title||'原会话',
   sub:`${hit.kind||tk.kind||''}${ro?' · 只读查看':' · 可继续原会话'}`,
   cta:ro?'查看原会话':'回到原会话',
   onOpen(){
    const live=devices.find(x=>x.host===host)
    if(!live||!live.online||live.authError||(pairId&&live.pairId&&live.pairId!==pairId)){
     notice('该电脑配对已变化，已阻止跳转');return
    }
    const r=(live.rows||[]).find(x=>x.id===hit.id)
    if(r)openChat(live,r)
    else jumpTasks()
   }
  })
 }
 if(items.length<3&&d.lastRecoveryAt&&(Date.now()-d.lastRecoveryAt)<300000){
  for(const row of (d.rows||[])){
   if(items.length>=3)break
   if(!row?.id||seenThreads.has(row.id))continue
   seenThreads.add(row.id)
   const ro=!d.control||row.direct===false
   items.push({
    category:'resume',recent:true,
    badge:ro?'只读':'最近',
    title:row.title||'最近会话',
    sub:`${row.kind||''}${ro?' · 仅只读查看':' · 可继续原会话'}`,
    cta:ro?'查看原会话':'回到原会话',
    onOpen(){
     const live=devices.find(x=>x.host===host)
     if(!live||!live.online||live.authError||(pairId&&live.pairId&&live.pairId!==pairId)){
      notice('该电脑配对已变化，已阻止跳转');return
     }
     const r=(live.rows||[]).find(x=>x.id===row.id)
     if(r)openChat(live,r)
     else jumpTasks()
    }
   })
  }
 }
 return items.slice(0,3)
}

function buildHandoffCardElement(d,{inSheet=false}={}){
 const items=buildDeviceHandoffItems(d)
 if(!items.length)return null
 const wrap=el('div','handoffCard'+(inSheet?' inSheet':''))
 const recent=items.every(it=>it.recent)
 wrap.append(el('div','handoffHead',recent?'最近会话':'继续处理'))
 for(const it of items){
  const row=el('div','handoffRow cat-'+it.category)
  const btn=el('button','handoffBtn')
  btn.type='button'
  btn.setAttribute('aria-label',[it.badge,it.title,it.sub,it.cta].join('，'))
  const cp=el('span','handoffCopy'),meta=el('span','handoffMeta')
  if(!it.recent||it.badge==='只读')meta.append(el('span','handoffBadge '+it.category,it.badge))
  meta.append(el('span','',it.sub))
  cp.append(el('strong','handoffTitle',it.title),meta)
  btn.append(cp,icon('chevron'))
  btn.onclick=()=>{if(inSheet)closeSheet();it.onOpen()}
  row.append(btn)
  wrap.append(row)
 }
 return wrap
}

function openDeviceDiagnosticsSheet(d){
 if(!d)return
 const targetHost=d.host
 const startPairId=d.pairId||''
 const diagState={
  probing:true,
  deepLoading:false,
  deepData:null,
  deepError:'',
  harnessLoading:new Set(),
  harnessResults:new Map(),
  lastProbeRes:null
 }
 let sheetBox=null
 const isAlive=()=>activeSheetToken===reqToken&&!!sheetClose&&!!sheetBox&&sheetBox.isConnected&&devices.some(x=>x.host===targetHost&&(!startPairId||!x.pairId||x.pairId===startPairId))

 const renderDiagBody=box=>{
  sheetBox=box
  box.textContent=''
  const liveDev=devices.find(x=>x.host===targetHost)||d
  const rec=diagStore?diagStore.get(targetHost,liveDev.pairId||startPairId):null
  const tCode=normTransport(rec?.transport&&rec.transport!=='unknown'?rec.transport:liveDev)
  const tLabel=transportName(tCode)

  const addLayerRow=(label,layer,fallbackStatus='unknown',fallbackNote='尚未检测')=>{
   const st=layer?.status||fallbackStatus
   const note=layer?.note||fallbackNote
   const row=el('div','diagRow diagLayerRow diagSt-'+st)
   const left=el('div','diagLayerLeft')
   left.append(el('span','diagDot '+st),el('strong','',label))
   row.append(left,el('span','diagLayerNote',note))
   box.append(row)
  }

  // Always show immediate local evidence first (works completely offline!)
  const netLayer=rec?.network?.status&&rec.network.status!=='unknown'
   ?rec.network
   :{status:lastNetworkAvailable?'ok':'failed',note:lastNetworkAvailable?'手机网络已连接':'手机网络不可用。联网后将重新检查。'}
  const routeLayer=rec?.route?.status&&rec.route.status!=='unknown'
   ?rec.route
   :(liveDev.online
     ?{status:'ok',note:`${tLabel} 通道已连接`}
     :(tCode==='easytier'&&liveDev.conn?.phase&&liveDev.conn.phase!=='idle'
       ?{status:liveDev.conn.phase==='failed'?'failed':'checking',note:`${tLabel} · ${connPhaseLabel(liveDev)}`}
       :{status:'unknown',note:`${tLabel} · 尚未检测`}))
  const authSvcLayer=(()=>{
   if(liveDev.authError){
    return {status:'failed',note:liveDev.authError==='certificate'?'证书校验失败，已停止重试':'配对权限已失效，已停止重试'}
   }
   if(rec?.auth?.status==='failed')return rec.auth
   if(rec?.service?.status==='ok'&&rec?.auth?.status==='ok'){
    return {status:'ok',note:rec.service.note}
   }
   if(rec?.service?.status&&rec.service.status!=='unknown')return rec.service
   if(liveDev.online)return {status:'ok',note:`AgentHub ${liveDev.version?'v'+liveDev.version+' ':''}已鉴权在线`}
   return {status:diagState.probing?'checking':'unknown',note:diagState.probing?'正在核对服务与鉴权…':'尚未检测'}
  })()
  const harnessLayer=(()=>{
   if(rec?.harness?.status&&rec.harness.status!=='unknown')return rec.harness
   if(liveDev.online){
    if(Array.isArray(liveDev.fail)&&liveDev.fail.length)return {status:'partial',note:`${liveDev.fail.join('/')} 暂不可用，其他客户端可继续使用`}
    const hs=deviceHarnesses(liveDev)
    return {status:'ok',note:hs.length?`${hs.length} 个客户端可用`:'服务在线'}
   }
   return {status:'unknown',note:'尚未检测'}
  })()

  addLayerRow('1. 当前手机网络',netLayer)
  addLayerRow('2. 所选通道',routeLayer)
  addLayerRow('3. AgentHub 鉴权',authSvcLayer)
  addLayerRow('4. 客户端',harnessLayer)

  if(rec?.list?.status==='failed'||(liveDev.healthReachable&&!liveDev.online&&!liveDev.authError)){
   addLayerRow('会话列表',{status:'failed',note:'电脑可达，会话列表未就绪（可单独刷新列表）'})
  }

  const metaRow=el('div','diagMetaRow')
  const checkedTxt=rec?.lastCheckedAt?when(rec.lastCheckedAt):(diagState.probing?'检测中…':'尚未检测')
  const okTxt=rec?.lastSuccessAt?when(rec.lastSuccessAt):'尚未记录'
  metaRow.append(
   el('span','',`本次检测：${checkedTxt}`),
   el('span','',`上次成功：${okTxt}`),
   el('span','',`通道：${tLabel}${liveDev.version?' · v'+liveDev.version:''}`)
  )
  box.append(metaRow)

  // Honest localized advice banner (NEVER claims PC powered off or user not logged in!)
  let adviceText=''
  if(liveDev.authError){
   const cls=diagMod?.classifyDiagError(liveDev.authError,{transport:tCode})
   adviceText=cls?`${cls.detail} ${cls.advice}`:'权限或证书异常，已停止自动重试，未清除本机凭据。'
  }else if(!lastNetworkAvailable){
   adviceText='手机网络不可用。联网后将重新检查。原有草稿已保留。'
  }else if(diagState.lastProbeRes&&!diagState.lastProbeRes.ok&&diagState.lastProbeRes.classified){
   adviceText=`${diagState.lastProbeRes.classified.detail} ${diagState.lastProbeRes.classified.advice}`
  }else if(liveDev.healthReachable&&!liveDev.online){
   adviceText='电脑可达，会话列表未就绪。可点击「仅重连此电脑」刷新列表，或按需查看单客户端检测。'
  }else if(!liveDev.online&&!diagState.probing){
   adviceText='当前未收到电脑端响应，无法判断电脑是否关机或未登录。可先核对网络，再点「重新检测」或「仅重连此电脑」。'
  }
  if(adviceText){
   box.append(el('div','diagAdvice'+(liveDev.authError?' warn':''),adviceText))
  }

  // Primary action bar
  const btnBar=el('div','diagActionBar')
  const recheckBtn=el('button','ghostBtn',diagState.probing?'检测中…':'重新检测')
  recheckBtn.type='button'
  recheckBtn.disabled=diagState.probing
  recheckBtn.onclick=()=>runHealthCheck(true)

  const reconnectBtn=el('button','primaryBtn','仅重连此电脑')
  reconnectBtn.type='button'
  reconnectBtn.disabled=!!liveDev.authError
  reconnectBtn.onclick=async()=>{
   closeSheet()
   await reconnectSingleDevice(liveDev)
  }

  const deepBtn=el('button','ghostBtn',diagState.deepLoading?'读取摘要中…':'深度诊断')
  deepBtn.type='button'
  deepBtn.disabled=diagState.deepLoading||!!liveDev.authError||(!liveDev.online&&!liveDev.healthReachable)
  deepBtn.onclick=()=>runDeepSummary()

  if(liveDev.authError==='certificate'){
   const verify=el('button','primaryBtn','重新验证证书')
   verify.type='button'
   verify.disabled=!!liveDev.verifyingCert
   verify.onclick=()=>{closeSheet();verifyCertificate(liveDev)}
   btnBar.append(recheckBtn,verify)
  }else btnBar.append(recheckBtn,reconnectBtn,deepBtn)
  box.append(btnBar)

  // B3: Post-recovery "恢复后去哪" handoff card (strictly scoped to this device & pair, max 3 entries)
  const handoffCard=buildHandoffCardElement(liveDev,{inSheet:true})
  if(handoffCard)box.append(handoffCard)

  // On-demand deep summary & per-harness model check section
  if(diagState.deepError){
   box.append(el('div','interWarn',diagState.deepError))
  }
  if(diagState.deepData){
   const dd=diagState.deepData
   const p=dd.permissions||{}
   box.append(el('div','fieldLabel','电脑端摘要与权限'))
   const addInfo=(k,v)=>{const row=el('div','diagRow');row.append(el('strong','',k),el('span','',v));box.append(row)}
   addInfo('配对权限',`发送:${p.control?'开':'关'} / 审批:${p.approve?'开':'关'} / 上传:${p.upload?'开':'关'} / 协作:${p.collab?'开':'关'} / 交付物:${p.artifacts?'开':'关'}`)
   addInfo('协作任务导出',`${dd.orchestration?.state||'unknown'} · ${dd.orchestration?.note||'正常'}`)
   addInfo('近期工作区',`${dd.workspaces?.recentCount||0} 个`)
   box.append(el('div','fieldLabel','客户端按需检测（单机最多同时 2 项）'))
   for(const h0 of dd.harnesses||[]){
    const h=diagState.harnessResults.get(h0.id)||h0
    const row=el('div','diagRow diagHarnessRow')
    const left=el('div','diagHarnessCopy')
    const stText=!h.available
     ?'服务不可达'
     :(h.modelStatus==='ok'?`在线 · ${h.modelNote}`
      :h.modelStatus==='empty'?'在线 · 空模型列表'
      :h.modelStatus==='timeout'?'模型检测超时（3.5s）'
      :h.modelStatus==='busy'?'已有 2 项检测中，请稍候'
      :h.modelStatus==='error'?`模型读取失败（${h.modelNote}）`
      :h.modelStatus==='skipped'?'在线 · 无需模型列表'
      :'在线 · 模型尚未检测')
    left.append(el('strong','',h.name||h.id),el('span','',stText))
    row.append(left)
    if(h.available&&h.modelStatus!=='skipped'&&liveDev.serverFeatures?.diagnosticsV2){
     const testing=diagState.harnessLoading.has(h.id)
     const tBtn=el('button','ghostSmall',testing?'检测中…':'测模型')
     tBtn.type='button'
     tBtn.disabled=testing||diagState.harnessLoading.size>=2
     tBtn.onclick=()=>runHarnessProbe(h.id)
     row.append(tBtn)
    }
    box.append(row)
   }
  }

  // Strictly anonymized summary copy (NO device name, host, domain, IP, path, account, or message text!)
  const copyBtn=el('button','ghostBtn diagCopyBtn','复制脱敏摘要')
  copyBtn.type='button'
  copyBtn.onclick=async()=>{
   const summary=diagStore
    ?diagStore.buildAnonymizedSummary(targetHost,{
      pairId:liveDev.pairId||startPairId,
      appVersion:appMeta.versionName||'',
      advice:adviceText
     })
    :{schema:'agenthub-diag-v2',appVersion:appMeta.versionName||'',serverVersion:liveDev.version||'unknown',transport:tCode,advice:adviceText}
   await call('copy',{text:JSON.stringify(summary,null,2)})
   notice('已复制脱敏诊断摘要（不含设备名、路径、域名或正文）')
  }
  box.append(copyBtn)
 }

 const runHealthCheck=async(force=false)=>{
  const liveDev=devices.find(x=>x.host===targetHost)
  if(!liveDev)return
  diagState.probing=true
  if(isAlive())renderDiagBody(sheetBox)
  const res=await probeDeviceHealth(liveDev,{force})
  if(!isAlive())return
  diagState.probing=false
  diagState.lastProbeRes=res
  renderDiagBody(sheetBox)
 }

 const runDeepSummary=async()=>{
  const liveDev=devices.find(x=>x.host===targetHost)
  if(!liveDev||liveDev.authError)return
  diagState.deepLoading=true
  diagState.deepError=''
  if(isAlive())renderDiagBody(sheetBox)
  const useSummary=liveDev.serverFeatures?.diagnosticsV2!==false
  const res=await call('diagnostics',{host:targetHost,force:true,...(useSummary?{mode:'summary'}:{})}).catch(()=>({error:'offline'}))
  if(!isAlive())return
  diagState.deepLoading=false
  if(!res||res.error){
   if(res?.error==='unauthorized'||res?.error==='certificate'){
    markDeviceAuthError(liveDev,res.error)
   }
   diagState.deepError=res?.error==='missing'?'此电脑服务端暂不支持深度诊断接口':(errors[res?.error]||'深度诊断读取失败')
  }else{
   diagState.deepData=res
   if(diagStore){
    diagStore.recordLayers(targetHost,liveDev.pairId||startPairId,{
     transport:normTransport(res.transport||liveDev),
     version:res.version||liveDev.version||'',
     deepHarnesses:Array.isArray(res.harnesses)?res.harnesses:[]
    })
   }
  }
  renderDiagBody(sheetBox)
 }

 const runHarnessProbe=async harnessId=>{
  const liveDev=devices.find(x=>x.host===targetHost)
  if(!liveDev||liveDev.authError||diagState.harnessLoading.has(harnessId)||diagState.harnessLoading.size>=2)return
  diagState.harnessLoading.add(harnessId)
  if(isAlive())renderDiagBody(sheetBox)
  const res=await call('diagnostics',{host:targetHost,mode:'harness',harnessId}).catch(()=>({error:'offline'}))
  diagState.harnessLoading.delete(harnessId)
  if(!isAlive())return
  if(res&&res.harness){
   diagState.harnessResults.set(harnessId,res.harness)
   if(diagStore&&diagState.deepData){
    const merged=(diagState.deepData.harnesses||[]).map(x=>diagState.harnessResults.get(x.id)||x)
    diagStore.recordLayers(targetHost,liveDev.pairId||startPairId,{deepHarnesses:merged})
   }
  }else if(res?.error==='unauthorized'||res?.error==='certificate'){
   markDeviceAuthError(liveDev,res.error)
  }
  renderDiagBody(sheetBox)
 }

 const reqToken=openSheet({
  title:`连接诊断 · ${d.name}`,
  renderItems(box){renderDiagBody(box)},
  onClose(){
   call('cancelHealth',{host:targetHost}).catch(()=>{})
   if(diagStore)diagStore.beginProbe(targetHost,startPairId,normTransport(d))
  }
 })
 runHealthCheck(false)
}

function buildTaskCard(d,tk){
 const resolveTaskCardAbortCap=(dev,task)=>{
  if(!dev||!task||!isActiveTaskStatus(task.status))return {canAbort:false,reason:'not_running'}
  if(!dev.control)return {canAbort:false,reason:'readonly'}
  if(task.canAbort===false||task.turnScopedAbort===false){
   return {canAbort:false,reason:task.abortReason||(task.kind==='Pi'?'pi_turn_abort_unsupported':'cannot_abort')}
  }
  if(task.kind==='Pi'){
   if(dev.serverFeatures?.piSelfTurnAbort!==true||task.turnScopedAbort!==true){
    return {canAbort:false,reason:task.abortReason||'pi_turn_abort_unsupported'}
   }
  }
  return {canAbort:true,reason:''}
 }
 const getStableTaskAbortActionId=(dev,task)=>{
  const tid=String(task?.taskId||'task')
  if(!dev._taskAbortActions)dev._taskAbortActions=new Map()
  if(!dev._taskAbortActions.has(tid)){
   const clean=tid.replace(/[^a-zA-Z0-9_-]/g,'').slice(0,36)||'task'
   const rand=Math.random().toString(36).slice(2,8)
   dev._taskAbortActions.set(tid,`act_tk_${clean}_${rand}`)
  }
  return dev._taskAbortActions.get(tid)
 }
 const formatTaskAbortReason=reason=>{
  if(typeof abortReasonText==='function')return abortReasonText(reason)
  if(reason==='readonly')return '电脑端仅授予只读权限'
  if(reason==='pi_turn_abort_unsupported'||reason==='pi_turn_binding_pending'||reason==='instance_changed')return 'Pi 执行端暂不支持按轮次精确中止，请前往 Pi 端操作'
  return '当前任务暂不支持从手机精确中止，请回电脑端操作'
 }
 const statusMap={
  accepted:{text:'已受理',cls:'liveTag'},
  running:{text:'运行中',cls:'liveTag'},
  waiting_approval:{text:'待审批',cls:'warnTag'},
  waiting_input:{text:'待回答',cls:'warnTag'},
  aborting:{text:'中止中',cls:'warnTag'},
  verify:{text:'待核实',cls:'warnTag'},
  acknowledged:{text:'已核对（未确认送达）',cls:'roTag'},
  succeeded:{text:'已完成',cls:''},
  failed:{text:'失败',cls:'dangerTag'},
  aborted:{text:'已中止',cls:'roTag'}
 }
 const st=statusMap[tk.status]||{text:tk.status,cls:''}
 const card=el('div','taskCard'+(tk.status==='verify'?' verifyCard':''))
 const top=el('div','taskTop'),cp=el('div','taskCopy')
 cp.append(el('div','taskTitle',tk.title||'未命名任务'))
 const sub=el('div','taskSub')
 sub.append(el('span','',`${d.name} · ${harnessMeta(tk.kind,d).name}`))
 if(tk.workspace)sub.append(el('span','tag',tk.workspace))
 sub.append(el('span','tag '+st.cls,st.text))
 const fmtWhen=typeof when==='function'?when(tk.updatedAt):''
 if(isActiveTaskStatus(tk.status)){
  const clock=el('span','boardClock'),rate=el('span','boardRate')
  clock.board={d,tk,rate}
  updateBoardClock(clock)
  sub.append(clock,rate)
 }else sub.append(el('span','',tk.finishedAt&&tk.startedAt?fmtDur(tk.finishedAt-tk.startedAt):fmtWhen))
 cp.append(sub);top.append(badge(tk.kind,d),cp)
 card.append(top)
 if(tk.modelConfirmed&&isActiveTaskStatus(tk.status))sub.append(el('span','tag',tk.modelConfirmed))
 if(tk.latestAction)card.append(el('div','taskActionLine',tk.latestAction))
 const btns=el('div','taskBtns')
 if(tk.threadId){
  const openBtn=el('button','',tk.status==='verify'?'去原会话核对':'打开原会话')
  openBtn.type='button';openBtn.onclick=()=>jumpToThread(d,tk.threadId,tk.kind,tk.title,tk.workspace)
  btns.append(openBtn)
 }
 if(d.artifacts&&d.serverFeatures?.artifacts){
  const artBtn=el('button','ghostSmall','交付物')
  artBtn.type='button';artBtn.onclick=()=>openTaskArtifactsSheet(d,tk)
  btns.append(artBtn)
 }
 if(isActiveTaskStatus(tk.status)&&d.control){
  const abortCap=resolveTaskCardAbortCap(d,tk)
  const stopBtn=el('button','denyBtn','中止任务')
  stopBtn.type='button'
  stopBtn.disabled=!abortCap.canAbort||tk.status==='aborting'||!!d.connUncertain||!!d.authError
  if(!abortCap.canAbort)stopBtn.title=formatTaskAbortReason(abortCap.reason)
  stopBtn.onclick=async()=>{
   if(blockWriteIfConnUnsafe(d))return
   const liveCap=resolveTaskCardAbortCap(d,tk)
   if(!liveCap.canAbort){
    stopBtn.disabled=true
    notice(formatTaskAbortReason(liveCap.reason))
    return
   }
   stopBtn.disabled=true
   const actionId=getStableTaskAbortActionId(d,tk)
   const r=await call('abort',{host:d.host,id:tk.threadId||'',runId:tk.taskId,actionId})
   if(r?.stopped||r?.outcome==='aborted'){
    notice('任务已确认中止')
   }else if(r?.outcome==='already_completed'){
    notice('该任务已自然完成')
   }else if(r?.outcome==='already_failed'){
    notice('该任务已失败结束')
   }else if(r?.outcome==='requested'||(r?.accepted&&!r?.stopped)){
    notice('已发出中止请求，等待执行端确认')
   }else if(r?.conflict||r?.stale||r?.outcome==='turn_changed'){
    notice('目标轮次已变化，未影响新任务')
   }else if(r?.outcome==='cannot_abort'){
    notice(formatTaskAbortReason(r.reason))
   }else{
    stopBtn.disabled=false
    notice('未能确认中止，可核对任务状态后重试')
   }
   syncDeviceTasks(d,false)
  }
  btns.append(stopBtn)
 }
 if(btns.childNodes.length)card.append(btns)
 return card
}

function jumpToThread(d,threadId,kind,title,workspace){
 const existing=d.rows.find(r=>r.id===threadId)
 if(existing){openChat(d,existing);return}
 openChat(d,{id:threadId,kind:kind||'Codex',title:title||'原会话',workspace:workspace||'',time:Date.now(),direct:true})
}

// === M3: INTERACTIVE APPROVAL & AGENT QUESTION SHEET ===
function updateChatPendingBanner(){
 const banner=by('chatPendingBanner')
 if(!selected||selected.new){banner.hidden=true;return}
 const ts=selected.d.taskSync
 const hit=(ts?.interactions||[]).find(i=>i.status==='pending'&&i.expiresAt>taskNow(selected.d)&&(i.threadId===selected.r.id||i.taskId===selected.runId))
 // Avoid stacking full banner underneath the collapsed floating pill for the exact same interaction!
 if(!hit||(collapsedInteraction&&collapsedInteraction.inter.interactionId===hit.interactionId)){banner.hidden=true;return}
 banner.hidden=false
 by('chatPendingTitle').textContent=hit.title||'有一项待确认操作'
 by('chatPendingSub').textContent=hit.type==='user_input'?'Agent 正在等待你的回答':'解锁后点击右侧查看详情并选择允许或拒绝'
 by('chatPendingBtn').onclick=()=>openInteractionSheet(selected.d,hit)
}

function trackedInteractionSheets(){
 const out=[]
 if(activeInteractionSheet)out.push(activeInteractionSheet)
 if(collapsedInteraction?.sheetState&&collapsedInteraction.sheetState!==activeInteractionSheet){
  out.push(collapsedInteraction.sheetState)
 }
 return out
}

function syncOpenInteractionSheetForDevice(d,changedInter=null){
 const sheets=trackedInteractionSheets()
 for(const cur of sheets){
  if(!cur||cur.host!==d.host||cur.submitting||cur.invalidated)continue
  if(changedInter&&changedInter.interactionId===cur.interactionId){
   if(changedInter.status!=='pending'||changedInter.expiresAt<=taskNow(d)){
    cur.invalidate(changedInter.status==='expired'||changedInter.expiresAt<=taskNow(d)?'expired':'resolved')
    continue
   }
   cur.expiresAt=changedInter.expiresAt
   cur.version=changedInter.version
   cur.reschedule()
   cur.tick(taskNow(d))
   continue
  }
  const list=d.taskSync?.interactions||[]
  const live=list.find(i=>i.interactionId===cur.interactionId)
  if(!live){
   // M0 (v0.6.8): Never close an open/collapsed interaction sheet while subsequent pending pages are still loading!
   if(d.taskSync?.interactionMeta&&!d.taskSync.interactionMeta.pendingComplete)continue
   cur.invalidate('resolved')
   continue
  }
  if(live.status!=='pending'||live.expiresAt<=taskNow(d)){
   cur.invalidate(live.status==='expired'||live.expiresAt<=taskNow(d)?'expired':'resolved')
   continue
  }
  cur.expiresAt=live.expiresAt
  cur.version=live.version
  cur.reschedule()
  cur.tick(taskNow(d))
 }
}

function hideCollapsedInteractionBar(){
 const prevCol=collapsedInteraction
 collapsedInteraction=null
 if(prevCol?.sheetState&&typeof prevCol.sheetState.dispose==='function'){
  prevCol.sheetState.dispose()
 }
 const bar=by('collapsedInterBar')
 if(bar)bar.hidden=true
 updateChatPendingBanner()
}
function showCollapsedInteractionBar(entry){
 if(collapsedInteraction&&collapsedInteraction.sheetState!==entry.sheetState){
  hideCollapsedInteractionBar()
 }
 collapsedInteraction=entry
 const bar=by('collapsedInterBar'),titleEl=by('collapsedInterTitle'),timeEl=by('collapsedInterTime'),btn=by('collapsedInterBtn')
 if(!bar||!titleEl||!btn)return
 titleEl.textContent=entry.inter.title||(entry.sheetState.isInput?'Agent 提问':'操作审批确认')
 if(timeEl){
  const leftSec=Math.max(0,Math.ceil((entry.sheetState.expiresAt-taskNow(entry.d))/1000))
  timeEl.textContent=leftSec>0?`${leftSec}s`:'已过期'
 }
 btn.onclick=()=>{
  const snap=collapsedInteraction
  if(!snap)return
  const live=(snap.d.taskSync?.interactions||[]).find(i=>i.interactionId===snap.inter.interactionId)||snap.inter
  const savedDraft=snap.draft||null
  hideCollapsedInteractionBar()
  openInteractionSheet(snap.d,live,{initialDraft:savedDraft})
 }
 bar.hidden=false
 updateChatPendingBanner()
}

function openInteractionSheet(d,inter,opts={}){
 const isInput=inter.type==='user_input'
 if(inter.status!=='pending'||inter.expiresAt<=taskNow(d)){
  notice(isInput?'该提问已过期或已被处理':'该审批已过期或已被处理')
  return
 }
 if(collapsedInteraction&&collapsedInteraction.inter.interactionId===inter.interactionId){
  hideCollapsedInteractionBar()
 }
 const actionId=genReqId('act')
 let expiryTimer=null
 let getDraftSnapshot=()=>null
 let collapsing=false
 const sheetState={
  token:0,
  host:d.host,
  interactionId:inter.interactionId,
  expiresAt:inter.expiresAt,
  version:inter.version,
  isInput,
  submitting:false,
  invalidated:false,
  countdownEl:null,
  disableAll:()=>{},
  tick(now=taskNow(d)){
   if(this.invalidated)return
   const leftMs=this.expiresAt-now
   if(this.countdownEl){
    this.countdownEl.textContent=leftMs>0?`剩余 ${Math.max(0,Math.ceil(leftMs/1000))} 秒`:'已过期'
   }
   if(collapsedInteraction&&collapsedInteraction.sheetState===this){
    const te=by('collapsedInterTime')
    if(te)te.textContent=leftMs>0?`${Math.max(0,Math.ceil(leftMs/1000))}s`:'已过期'
   }
   if(leftMs<=0&&!this.submitting){
    this.invalidate('expired')
   }
  },
  reschedule(){
   clearTimeout(expiryTimer);expiryTimer=null
   if(this.invalidated||this.submitting)return
   const delay=Math.max(0,this.expiresAt-taskNow(d))+15
   expiryTimer=setTimeout(()=>this.tick(taskNow(d)),delay)
  },
  dispose(){
   this.invalidated=true
   clearTimeout(expiryTimer);expiryTimer=null
   if(activeInteractionSheet===this)activeInteractionSheet=null
  },
  invalidate(reason='expired'){
   if(this.invalidated)return
   this.invalidated=true
   clearTimeout(expiryTimer);expiryTimer=null
   if(this.countdownEl)this.countdownEl.textContent=reason==='expired'?'已过期':'已被处理'
   try{this.disableAll()}catch{}
   if(collapsedInteraction&&collapsedInteraction.sheetState===this)hideCollapsedInteractionBar()
   if(activeInteractionSheet===this)activeInteractionSheet=null
   if(activeSheetToken===this.token)closeSheet()
   notice(reason==='expired'
    ?(this.isInput?'该提问已过期，无法继续提交':'该审批已过期，无法继续操作')
    :(this.isInput?'该提问已被其他端处理':'该审批已被其他端处理'))
  }
 }

 openSheet({
  title:inter.title||(isInput?'Agent 提问':'操作审批确认'),
  actionText:'收起',
  onAction(){
   if(sheetState.invalidated||sheetState.submitting)return
   collapsing=true
   const draft=getDraftSnapshot()
   closeSheet()
   showCollapsedInteractionBar({d,inter,sheetState,draft})
   notice('已收起到顶部，可先查看上下文再点「展开」处理')
  },
  onClose(){
   if(collapsing){collapsing=false;return}
   clearTimeout(expiryTimer);expiryTimer=null
   if(activeInteractionSheet===sheetState)activeInteractionSheet=null
  },
  renderItems(box,_q,token){
   sheetState.token=token
   activeInteractionSheet=sheetState
   box.textContent=''
   const meta=el('div','interMeta')
   const countdownEl=el('span','tag warnTag',`剩余 ${Math.max(0,Math.ceil((sheetState.expiresAt-taskNow(d))/1000))} 秒`)
   countdownEl.dataset.expiresAt=String(sheetState.expiresAt)
   sheetState.countdownEl=countdownEl
   meta.append(
    el('span','tag',d.name),
    el('span','tag',harnessMeta(inter.kind,d).name),
    countdownEl
   )
   if(inter.summary?.cwd)meta.append(el('span','tag',inter.summary.cwd))
   box.append(meta)

   if(isInput){
    // S2 + Spec 4 + Spec 6: Keep preset selection & free-text input mutually exclusive;
    // block empty answers, verify live deadline/status before submit, and send NO answers on cancel!
    const questions=inter.summary?.questions||[]
    const qControls=[]
    const initDraft=opts.initialDraft||{}
    let syncSubmitBtn=()=>{}
    getDraftSnapshot=()=>{
     const snap={}
     for(const c of qControls){
      // Never retain secret password inputs in collapsed RAM snapshots
      snap[c.id]={selected:c.selected||'',text:(c.inp&&!c.isSecret)?c.inp.value:''}
     }
     return snap
    }
    for(const q of questions){
     const qb=el('div','qBlock')
     if(q.header)qb.append(el('div','qHeader',q.header))
     qb.append(el('div','qPrompt',q.question||''))
     const prevQ=initDraft[q.id]||{}
     const ctrl={id:q.id,isSecret:!!q.isSecret,selected:prevQ.selected||'',optBtns:[],inp:null}
     for(const o of q.options||[]){
      const ob=el('button','sheetOption'+(ctrl.selected===o.label?' on':''))
      const cp=el('div','sheetOptCopy')
      cp.append(el('span','sheetOptName',o.label))
      if(o.description)cp.append(el('span','sheetOptSub',o.description))
      const ck=el('div','sheetCheck')
      if(ctrl.selected===o.label)ck.replaceChildren(icon('check'))
      ob.append(cp,ck)
      ob.onclick=()=>{
       if(sheetState.invalidated||sheetState.submitting)return
       ctrl.optBtns.forEach(x=>{x.btn.classList.remove('on');x.ck.textContent=''})
       ob.classList.add('on');ck.replaceChildren(icon('check'))
       ctrl.selected=o.label
       if(ctrl.inp)ctrl.inp.value=''
       syncSubmitBtn()
      }
      ctrl.optBtns.push({btn:ob,ck});qb.append(ob)
     }
     if(q.isOther||!(q.options&&q.options.length)){
      const inp=el('input','qInput')
      inp.type=q.isSecret?'password':'text'
      inp.placeholder='输入你的回答…'
      if(prevQ.text)inp.value=prevQ.text
      inp.onfocus=()=>setTimeout(()=>{try{inp.scrollIntoView({block:'center',behavior:'smooth'})}catch{}},250)
      inp.oninput=()=>{
       if(sheetState.invalidated||sheetState.submitting)return
       if(inp.value.trim()){
        ctrl.selected=''
        ctrl.optBtns.forEach(x=>{x.btn.classList.remove('on');x.ck.textContent=''})
       }
       syncSubmitBtn()
      }
      ctrl.inp=inp
      qb.append(inp)
     }
     qControls.push(ctrl)
     box.append(qb)
    }
    box.append(el('div','interNote','说明：回答仅直交当前工具，不会写入历史数据库或日志，也不会自动授予命令执行权限。'))
    const acts=el('div','interActions')
    const cancelBtn=el('button','declineBtn','跳过 / 取消')
    const submitBtn=el('button','allowOnceBtn','提交回答')
    cancelBtn.type=submitBtn.type='button'
    const buildAnswers=()=>{
     const built={}
     for(const c of qControls){
      const txt=c.inp?c.inp.value.trim():''
      if(txt)built[c.id]=[txt]
      else if(c.selected)built[c.id]=[c.selected]
     }
     return built
    }
    syncSubmitBtn=()=>{
     const hasAns=Object.keys(buildAnswers()).length>0
     submitBtn.disabled=sheetState.invalidated||sheetState.submitting||(inter.kind==='Pi'&&!hasAns)
    }
    sheetState.disableAll=()=>{
     cancelBtn.disabled=submitBtn.disabled=true
     for(const c of qControls){
      if(c.inp)c.inp.disabled=true
      for(const x of c.optBtns)x.btn.disabled=true
     }
    }
    syncSubmitBtn()
    const sendAns=async(action)=>{
     if(sheetState.invalidated||sheetState.submitting)return
     if(blockWriteIfConnUnsafe(d))return
     if(taskNow(d)>=sheetState.expiresAt){sheetState.invalidate('expired');return}
     const live=(d.taskSync?.interactions||[]).find(i=>i.interactionId===inter.interactionId)
     if(!live||live.status!=='pending'||live.expiresAt<=taskNow(d)){
      sheetState.invalidate(live&&live.expiresAt<=taskNow(d)?'expired':'resolved')
      return
     }
     const payload={
      host:d.host,interactionId:inter.interactionId,taskId:inter.taskId,
      expectedVersion:live.version||sheetState.version,action,clientActionId:actionId
     }
     if(action==='answer'){
      const built=buildAnswers()
      if(inter.kind==='Pi'&&!Object.keys(built).length){
       notice(errors.emptyAnswer)
       syncSubmitBtn()
       return
      }
      payload.answers=built
     }
     sheetState.submitting=true
     clearTimeout(expiryTimer);expiryTimer=null
     sheetState.disableAll()
     const r=await call('resolveInteraction',payload)
     if(activeSheetToken===token)closeSheet()
     if(r.ok)notice(action==='answer'?'已提交回答':'已取消提问')
     else notice(errors[r.error]||'该提问已失效')
     syncDeviceTasks(d,false)
    }
    cancelBtn.onclick=()=>sendAns('cancel')
    submitBtn.onclick=()=>sendAns('answer')
    acts.append(cancelBtn,submitBtn);box.append(acts)
    return
   }

   // Approval flow (R2: strict allowlist — require explicit allowMobileApprove===true and complete scope!)
   const sum=inter.summary||{}
   const mustDesktop=!!(sum.allowMobileApprove!==true||sum.truncated||sum.scopeUnclear)
   if(sum.risk)box.append(el('div','interWarn','风险与范围：'+sum.risk))
   if(sum.networkHost)box.append(el('div','interWarn',`网络目标：${sum.networkProtocol?sum.networkProtocol+'://':''}${sum.networkHost}`))
   if(sum.command)box.append(el('pre','interCode',sum.command))
   if(Array.isArray(sum.actions)&&sum.actions.length){
    box.append(el('pre','interCode','涉及动作：\n'+sum.actions.map(a=>'• '+a).join('\n')))
   }
   if(Array.isArray(sum.files)&&sum.files.length){
    box.append(el('pre','interCode','涉及文件：\n'+sum.files.map(f=>'• '+f).join('\n')))
   }
   if(sum.grantRoot)box.append(el('div','interWarn','申请写入目录：'+sum.grantRoot))
   if(sum.reason)box.append(el('div','interNote','说明：'+sum.reason))
   if(mustDesktop){
    box.append(el('div','interWarn','内容已截断或影响范围不完整，按安全规则禁止在手机端直接批准。请回电脑端核对后再确认，或在下方直接拒绝。'))
   }else if(!d.approve){
    box.append(el('div','interWarn','当前电脑尚未开启「允许本配对处理审批」。请在电脑端 AgentHub 控制面板勾选该项后，再从手机批准操作。'))
   }else{
    box.append(el('div','interNote','仅本次允许生效（已屏蔽永久授权与提权选项）。敏感凭据已自动脱敏。'))
   }
   const acts=el('div','interActions')
   const denyBtn=el('button','declineBtn','拒绝')
   const allowBtn=el('button','allowOnceBtn',mustDesktop?'请回电脑确认':'仅本次允许')
   denyBtn.type=allowBtn.type='button'
   allowBtn.disabled=!d.approve||mustDesktop
   sheetState.disableAll=()=>{denyBtn.disabled=allowBtn.disabled=true}
   const sendDecision=async(action)=>{
    if(sheetState.invalidated||sheetState.submitting)return
    if(blockWriteIfConnUnsafe(d))return
    if(taskNow(d)>=sheetState.expiresAt){sheetState.invalidate('expired');return}
    const live=(d.taskSync?.interactions||[]).find(i=>i.interactionId===inter.interactionId)
    if(!live||live.status!=='pending'||live.expiresAt<=taskNow(d)){
     sheetState.invalidate(live&&live.expiresAt<=taskNow(d)?'expired':'resolved')
     return
    }
    sheetState.submitting=true
    clearTimeout(expiryTimer);expiryTimer=null
    sheetState.disableAll()
    const r=await call('resolveInteraction',{
     host:d.host,interactionId:inter.interactionId,taskId:inter.taskId,
     expectedVersion:live.version||sheetState.version,action,clientActionId:actionId
    })
    if(activeSheetToken===token)closeSheet()
    if(r.ok)notice(action==='approve'?'已批准本次操作':'已拒绝操作')
    else notice(errors[r.error]||'审批已过期或已被处理')
    syncDeviceTasks(d,false)
   }
   denyBtn.onclick=()=>sendDecision('decline')
   allowBtn.onclick=()=>sendDecision('approve')
   acts.append(denyBtn,allowBtn);box.append(acts)
  }
 })
 sheetState.reschedule()
}

// === M4: ATTACHMENTS PICKER, CHUNKED UPLOAD & PREVIEW ===
// Spec 5 + Standards 2: Align per-capability model eligibility strictly with desktop/harnesses.mjs!
// When per-capability details exist, NEVER borrow top-level feat.model or another capability's model;
// distinguish missing (null/undefined) from explicit empty string (''), while preserving legacy flat compatibility.
function evalHarnessAttachmentSupport(feat,modelId=''){
 const f=feat&&typeof feat==='object'?feat:{}
 const reqModel=String(modelId||'').trim()
 const detailsObj=f.details&&typeof f.details==='object'?f.details:null
 const hasDetails=!!(detailsObj&&Object.keys(detailsObj).length)
 const evalCap=cap=>{
  const status=f[cap]||'unverified'
  const det=detailsObj&&detailsObj[cap]&&typeof detailsObj[cap]==='object'?detailsObj[cap]:null
  const rawModel=det
   ?(det.actualModel??det.model)
   :(!hasDetails?(f.actualModel??f.model):'')
  const verifiedModelRaw=String(rawModel??'').trim()
  const verifiedModel=verifiedModelRaw==='default'?'':verifiedModelRaw
  if(status!=='verified'){
   const reason=det?.staleReason||f.staleByCapability?.[cap]||status
   return {ok:false,reason,verifiedModel}
  }
  if(reqModel){
   if(!verifiedModel)return {ok:false,reason:'model_unverified',verifiedModel:''}
   if(verifiedModel!=='*'&&verifiedModel!==reqModel)return {ok:false,reason:'model_mismatch',verifiedModel}
  }
  return {ok:true,reason:'',verifiedModel}
 }
 const img=evalCap('images')
 const doc=evalCap('files')
 return {
  images:img.ok,files:doc.ok,
  imageReason:img.reason,fileReason:doc.reason,
  imageModel:img.verifiedModel,fileModel:doc.verifiedModel
 }
}
function harnessAttachmentSupport(d,kind,modelId=''){
 const feat=harnessMeta(kind,d)?.features||{}
 return evalHarnessAttachmentSupport(feat,modelId)
}
function attachmentReasonText(kindName,capLabel,reason,modelName,verifiedModel){
 if(reason==='model_mismatch')return `当前仅验证了模型「${verifiedModel}」的${capLabel}能力，所选模型「${modelName}」暂未验证`
 if(reason==='model_unverified')return `所选模型「${modelName}」尚未记录本机${capLabel}实测结果，请先用默认模型或运行本机探测`
 if(reason==='tool_version_changed'||reason==='tool_version_unknown')return `${kindName} 工具版本已变更或无法识别，请重新运行本机探测`
 if(reason==='unsupported')return `${kindName} 暂不支持${capLabel}附件`
 return `${kindName} 暂未验证${capLabel}附件能力`
}
function attachmentMismatchReason(s,atts=currentAttachments(s)){
 if(!s||!atts.length)return ''
 const modelId=s.modelObj?.id||''
 const modelName=s.modelObj?.name||modelId||'当前模型'
 const kindName=harnessMeta(s.r.kind,s.d).name
 const sup=harnessAttachmentSupport(s.d,s.r.kind,modelId)
 if(atts.some(a=>a.isImage)&&!sup.images){
  return attachmentReasonText(kindName,'图片',sup.imageReason,modelName,sup.imageModel)
 }
 if(atts.some(a=>!a.isImage)&&!sup.files){
  return attachmentReasonText(kindName,'文档',sup.fileReason,modelName,sup.fileModel)
 }
 return ''
}

function startItemUpload(attId){
 const curRec=uploadMgr.get?uploadMgr.get(attId):null
 if(curRec){
  const hostDev=devices.find(x=>x.host===curRec.host)
  if(hostDev&&(hostDev.connUncertain||hostDev.authError)){
   notice(hostDev.authError?'需核对配对或权限，请前往「电脑」页检查或重新配对':`${connPhaseLabel(hostDev)}，连接恢复后再上传`)
   return
  }
 }
 const begin=uploadMgr.beginAttempt(attId)
 if(!begin.started){
  if(begin.reason==='reselect_required')notice('源文件已变更或权限失效，请重新选择附件')
  return
 }
 const rec=begin.record
 const attempt=begin.attempt
 // P3 (0.7.5): NEVER ignore result when user switched to Tasks/Notifications/another chat!
 call('uploadAttachment',{
  host:rec.host,
  localId:rec.localId,
  attId:rec.attId,
  attempt,
  pairId:rec.pairId,
  ownerType:rec.ownerType,
  ownerId:rec.ownerId,
  ...(rec.uploadId?{uploadId:rec.uploadId}:{})
 }).then(res=>{
  if(res?.error==='alreadyUploading'){
   syncNativeUploads().catch(()=>{})
   notice('该附件仍在上传中，已同步最新进度')
   return
  }
  const applied=uploadMgr.applyResult({
   attId:rec.attId,
   attempt,
   host:rec.host,
   pairId:rec.pairId,
   ok:!!(res?.ok&&res?.uploadId),
   uploadId:res?.uploadId||'',
   sha256:res?.sha256||'',
   offset:typeof res?.offset==='number'?res.offset:null,
   expiresAt:Number(res?.expiresAt)||0,
   error:res?.error||''
  })
  if((applied.applied||applied.alreadyApplied)&&!res?.ok){
   const err=res?.error||'failed'
   if(err==='fileChanged'||err==='missing'||err==='permissionDenied'){
    notice(errors[err]||'源文件已变更或读取权限失效，请重新选择附件（已保留文字）')
   }else if(err!=='aborted'){
    notice(errors[err]||'上传中断，可点「续传」从断点继续')
   }
  }
 })
}

const uploadReconcileInflight=new Set()

// U2 + 710-U1 + 710-U2: Single canonical upload recovery function shared by BOTH boot recovery AND 30s stall recovery!
async function reconcileSingleUpload(rec,{fromStall=false,nativeMap=null}={}){
 if(!rec||uploadReconcileInflight.has(rec.attId))return
 const d=devices.find(x=>x.host===rec.host)
 if(!d)return
 if(rec.pairId&&d.pairId&&rec.pairId!==d.pairId)return
 uploadReconcileInflight.add(rec.attId)
 try{
  const cur=uploadMgr.get(rec.attId)
  if(!cur||cur.status==='removed'||(cur.status==='error'&&cur.error==='aborted'))return

  // 1. 710-U2: Inspect active native upload on BOTH boot/WebView-recreate AND 30s stall checks!
  // If native reports inFlight === true (or fresh progress <25s), NEVER misclassify active transfer as interrupted!
  if(nativeMap){
   const nat=nativeMap.get(rec.attId)
   const isFreshNative=!!(nat&&(nat.status==='uploading'||nat.status==='verifying')&&(nat.inFlight===true||Number(nat.updatedAt||0)>(Date.now()-25000)))
   if(isFreshNative){
    uploadMgr.applyProgress({
     attId:rec.attId,
     host:cur.host,
     pairId:cur.pairId,
     attempt:nat.attempt||cur.attempt,
     uploadId:nat.uploadId||cur.uploadId,
     offset:nat.offset||cur.offset,
     pct:nat.pct||cur.pct,
     phase:nat.status==='verifying'?'verifying':'uploading'
    })
    return
   }
  }

  // Pin exact snapshot of (attempt, uploadId, progressVersion) BEFORE any async call!
  const snapAttempt=cur.attempt
  const snapUploadId=cur.uploadId
  const snapProgVer=cur.progressVersion||0
  const stillSameAttempt=()=>{
   const latest=uploadMgr.get(rec.attId)
   if(!latest||latest.status==='removed'||(latest.status==='error'&&latest.error==='aborted'))return false
   if(latest.attempt!==snapAttempt)return false
   if(snapUploadId&&latest.uploadId&&latest.uploadId!==snapUploadId)return false
   if((latest.progressVersion||0)!==snapProgVer)return false
   return true
  }

  const checkLocalFile=async()=>{
   if(!cur.localId)return false
   const lf=await call('hasLocalFile',{localId:cur.localId}).catch(()=>null)
   if(lf&&typeof lf.exists==='boolean')return lf.exists
   if(lf&&typeof lf.ok==='boolean')return lf.ok
   return false
  }

  if(!d.online){
   const hasLocalFile=await checkLocalFile()
   if(!stillSameAttempt())return
   uploadMgr.applyServerStatus(rec.attId,{error:'offline'},{hasLocalFile,expectedAttempt:snapAttempt,expectedUploadId:snapUploadId,expectedProgressVersion:snapProgVer})
   return
  }
  if(!snapUploadId){
   const hasLocalFile=await checkLocalFile()
   if(!stillSameAttempt())return
   uploadMgr.applyServerStatus(rec.attId,{error:'interrupted'},{hasLocalFile,expectedAttempt:snapAttempt,expectedUploadId:snapUploadId,expectedProgressVersion:snapProgVer})
   return
  }

  // 2. Server-first check via /uploads/status (passes attId + attempt so S2 notification cancel covers status check too)!
  const st=await call('uploadStatus',{host:d.host,uploadId:snapUploadId,attId:rec.attId,attempt:snapAttempt,pairId:d.pairId||''}).catch(()=>({error:'offline'}))
  if(!stillSameAttempt())return
  if(st&&st.error==='aborted')return

  const stState=String(st?.state||st?.status||'')
  const needsLocalCheck=!(st&&!st.error&&(stState==='ready'||(stState==='uploading'&&Number(st.offset||0)>=(Number(st.size)||cur.size||0)&&Number(st.size||cur.size||0)>0)))
  const hasLocalFile=needsLocalCheck?(await checkLocalFile()):true
  if(!stillSameAttempt())return

  const applied=uploadMgr.applyServerStatus(rec.attId,st,{hasLocalFile,expectedAttempt:snapAttempt,expectedUploadId:snapUploadId,expectedProgressVersion:snapProgVer})
  if(!applied||applied.ignored)return
  if(applied?.needsFinish&&snapUploadId){
   // 710-U1: Pass attId + attempt + pairId to native uploadFinish so native uploadLock enforces cancel guard!
   const fin=await call('uploadFinish',{host:d.host,uploadId:snapUploadId,attId:rec.attId,attempt:snapAttempt,pairId:d.pairId||''}).catch(()=>({error:'offline'}))
   if(!stillSameAttempt())return
   if(fin&&fin.error==='aborted')return
   const finState=String(fin?.state||fin?.status||'')
   const finSha=fin?.sha256||cur.sha256||''
   const finSize=Number(fin?.size)||cur.size||0
   if(fin&&!fin.error&&(finState==='ready'||fin.ok===true)&&finSha){
    uploadMgr.applyServerStatus(rec.attId,{
     state:'ready',
     uploadId:fin.uploadId||snapUploadId,
     size:finSize,
     sha256:finSha,
     expiresAt:fin.expiresAt||0
    },{hasLocalFile,expectedAttempt:snapAttempt,expectedUploadId:snapUploadId,expectedProgressVersion:snapProgVer})
   }else if(fin?.error){
    uploadMgr.applyServerStatus(rec.attId,{error:fin.error},{hasLocalFile,expectedAttempt:snapAttempt,expectedUploadId:snapUploadId,expectedProgressVersion:snapProgVer})
   }else{
    // Finish returned metadata without explicit state/status -> ONE read-only /uploads/status fallback!
    const st2=await call('uploadStatus',{host:d.host,uploadId:snapUploadId}).catch(()=>({error:'offline'}))
    if(!stillSameAttempt())return
    const local2=await checkLocalFile()
    if(!stillSameAttempt())return
    uploadMgr.applyServerStatus(rec.attId,st2,{hasLocalFile:local2,expectedAttempt:snapAttempt,expectedUploadId:snapUploadId,expectedProgressVersion:snapProgVer})
   }
  }
 }finally{
  uploadReconcileInflight.delete(rec.attId)
 }
}

async function reconcilePendingUploads(targetHost='',nativeMap=null){
 const list=uploadMgr.listNeedingReconcile(targetHost)
 for(const rec of list){
  await reconcileSingleUpload(rec,{fromStall:false,nativeMap})
 }
 uploadMgr.sweepExpired()
}

async function reconcileStalledUploads(targetHost=''){
 const natRes=await call('getUploads',{}).catch(()=>null)
 const rawItems=Array.isArray(natRes?.items)?natRes.items:[]
 const scopedItems=targetHost?rawItems.filter(it=>it.host===targetHost):rawItems
 const nativeMap=new Map(scopedItems.map(it=>[it.attId,it]))
 await reconcilePendingUploads(targetHost,nativeMap)
 const stalled=uploadMgr.findStalled(30000).filter(rec=>!targetHost||rec.host===targetHost)
 for(const rec of stalled){
  await reconcileSingleUpload(rec,{fromStall:true,nativeMap})
 }
 uploadMgr.sweepExpired()
}

async function syncNativeUploads(_requeryDepth=0,targetHost=''){
 const expectedVersions=uploadMgr.snapshotVersions?uploadMgr.snapshotVersions():null
 const res=await call('getUploads',{}).catch(()=>null)
 const rawItems=Array.isArray(res?.items)?res.items:[]
 const items=targetHost?rawItems.filter(it=>it.host===targetHost):rawItems
 const nativeMap=new Map(items.map(it=>[it.attId,it]))
 let recOut=null
 if(items.length){
  const activeList=targetHost?devices.filter(d=>d.host===targetHost):devices
  const activeMap=new Map(activeList.map(d=>[d.host,d]))
  recOut=uploadMgr.reconcileFromNative(items,activeMap,{expectedVersions})
 }
 if(_requeryDepth<1&&recOut?.staleIds?.length){
  setTimeout(()=>syncNativeUploads(_requeryDepth+1,targetHost).catch(()=>{}),0)
 }
 await reconcilePendingUploads(targetHost,nativeMap)
}

function renderAttachments(s){
 const tray=by('attTray')
 const atts=currentAttachments(s)
 if(!s||!atts.length){tray.hidden=true;tray.textContent='';return}
 tray.hidden=false;tray.textContent=''
 for(const a of atts){
  const chipCls='attChip'+(a.status==='error'?' err':(a.status==='verifying'||a.status==='needs_reconcile')?' verifying':(a.status==='expired'||a.status==='waiting_network')?' expired':'')
  const chip=el('div',chipCls)
  if(a.isImage&&a.preview){
   const img=el('img','attThumb');img.src=a.preview;img.alt=a.name;chip.append(img)
  }else{
   chip.append(el('div','attThumb',a.isImage?'IMG':(a.name.split('.').pop()||'DOC').toUpperCase().slice(0,4)))
  }
  const info=el('div','attInfo')
  info.append(el('span','attName',a.name))
  const stTxt=a.status==='uploading'?`上传中 ${a.pct||0}%`
   :a.status==='verifying'?'校验中…'
   :a.status==='needs_reconcile'?'核对上传状态中…'
   :a.status==='waiting_network'?'等待联网核对'
   :a.status==='expired'?'已过期，请核对重传'
   :a.status==='error'?(a.reselectRequired?'源文件失效，请重选':(errors[a.error]||'上传中断，可续传'))
   :`${fmtSize(a.size)} · 已就绪`
  info.append(el('span','attSub',stTxt))
  if(a.status==='waiting_network'){
   const btn=el('button','attRetry','重查')
   btn.type='button'
   btn.onclick=()=>reconcilePendingUploads(a.host)
   chip.append(info,btn)
  }else if(a.status==='error'||a.status==='expired'){
   const btn=el('button','attRetry',a.reselectRequired?'重选':(a.uploadId&&a.status!=='expired'?'续传':'重传'))
   btn.type='button'
   btn.onclick=async()=>{
    if(a.reselectRequired){
     const r=await call(a.isImage?'pickImages':'pickFiles',{})
     if(r.files?.length){
      // Replace expired/changed attachment while preserving draft text!
      const rem=uploadMgr.remove(a.attId)
      if(s.draftId)draftMgr.removeAttachment(s.draftId,a.attId)
      if(rem.cancelUploadId)call('cancelUpload',{host:a.host,attId:a.attId,uploadId:rem.cancelUploadId}).catch(()=>{})
      uploadPickedList(s,r.files.slice(0,1))
     }
     return
    }
    startItemUpload(a.attId)
   }
   chip.append(info,btn)
  }else{
   chip.append(info)
  }
  const del=el('button','attDel','×');del.type='button';del.setAttribute('aria-label','移除附件')
  del.onclick=()=>{
   const rem=uploadMgr.remove(a.attId)
   if(s.draftId)draftMgr.removeAttachment(s.draftId,a.attId)
   if(rem.removed){
    call('cancelUpload',{host:a.host,attId:a.attId,uploadId:rem.cancelUploadId||''}).catch(()=>{})
    if(rem.localId)call('clearPicked',{localId:rem.localId}).catch(()=>{})
   }
   renderAttachments(s);paintState(s)
  }
  chip.append(del);tray.append(chip)
 }
}

async function uploadPickedList(s,files){
 if(!files?.length||!s||!s.draftId)return
 const modelId=s.modelObj?.id||'',modelName=s.modelObj?.name||modelId
 const kindName=harnessMeta(s.r.kind,s.d).name
 const sup=harnessAttachmentSupport(s.d,s.r.kind,modelId)
 for(const f of files){
  if(currentAttachments(s).length>=5){notice(errors.tooManyFiles);break}
  if(f.isImage&&!sup.images){notice(attachmentReasonText(kindName,'图片',sup.imageReason,modelName,sup.imageModel));continue}
  if(!f.isImage&&!sup.files){notice(attachmentReasonText(kindName,'文档',sup.fileReason,modelName,sup.fileModel));continue}
  const rec=uploadMgr.createAttachment({
   host:s.d.host,
   pairId:s.d.pairId||'',
   ownerType:'draft',
   ownerId:s.draftId,
   localId:f.localId,
   name:f.name,
   mimeType:f.mime||f.mimeType||'',
   size:f.size,
   isImage:!!f.isImage,
   preview:f.preview||''
  })
  draftMgr.addAttachment(s.draftId,rec.attId)
  startItemUpload(rec.attId)
 }
 renderAttachments(s);paintState(s)
}

window.uploadProgress=raw=>{
 let p;try{p=JSON.parse(raw)}catch{return}
 uploadMgr.applyProgress({
  attId:p.attId||'',
  localId:p.localId||'',
  host:p.host||'',
  pairId:p.pairId||'',
  attempt:Number(p.attempt)||0,
  rev:Number(p.rev)||0,
  uploadId:p.uploadId||'',
  pct:Number(p.pct)||0,
  offset:typeof p.offset==='number'?p.offset:null,
  phase:p.phase||''
 })
}

window.uploadStateChanged=raw=>{
 let p;try{p=JSON.parse(raw)}catch{return}
 if(!p.attId)return
 // 710-U1: Handle native notification cancel explicitly so advanced attempt numbers are NEVER dropped!
 if(p.cancelled===true||(p.status==='error'&&p.error==='aborted')){
  uploadMgr.applyCancel({
   attId:p.attId,
   cancelledAttempt:Number(p.cancelledAttempt)||0,
   nextAttempt:Number(p.attempt)||0,
   rev:Number(p.rev)||0,
   host:p.host||'',
   pairId:p.pairId||''
  })
  return
 }
 if(p.status==='ready'||p.status==='error'||p.status==='expired'){
  uploadMgr.applyResult({
   attId:p.attId,
   attempt:Number(p.attempt)||0,
   rev:Number(p.rev)||0,
   host:p.host||'',
   pairId:p.pairId||'',
   ok:p.status==='ready',
   uploadId:p.uploadId||'',
   sha256:p.sha256||'',
   offset:typeof p.offset==='number'?p.offset:null,
   expiresAt:Number(p.expiresAt)||0,
   error:p.error||''
  })
 }
}

by('attachBtn').onclick=()=>{
 const s=selected
 if(!s||s.streaming)return
 if(!s.d.upload){
  notice(errors.uploadDisabled)
  return
 }
 const modelId=s.modelObj?.id||'',modelName=s.modelObj?.name||modelId
 const kindName=harnessMeta(s.r.kind,s.d).name
 const sup=harnessAttachmentSupport(s.d,s.r.kind,modelId)
 if(!sup.images&&!sup.files){
  const reason=sup.imageReason==='model_mismatch'||sup.imageReason==='model_unverified'
   ?attachmentReasonText(kindName,'图片与文档',sup.imageReason,modelName,sup.imageModel)
   :sup.fileReason==='model_mismatch'||sup.fileReason==='model_unverified'
   ?attachmentReasonText(kindName,'文档',sup.fileReason,modelName,sup.fileModel)
   :`${kindName} 暂未验证图片或文档附件能力`
  notice(reason)
  return
 }
 openSheet({
  title:`添加附件到 ${s.d.name} · ${kindName}`,
  renderItems(box){
   box.textContent=''
   box.append(el('div','interNote',`目标工作区：${s.new?(s.project?.name||'未选'):(s.r.workspace||'当前会话')} · 单文件上限 10 MB，最多 5 个`))
   if(sup.images){
    const b1=el('button','sheetOption')
    const cp=el('div','sheetOptCopy')
    cp.append(el('span','sheetOptName','选择截图 / 照片'),el('span','sheetOptSub','支持 JPEG、PNG、WebP，通过分块校验传至电脑'))
    b1.append(cp)
    b1.onclick=async()=>{closeSheet();const r=await call('pickImages',{});if(r.files?.length)uploadPickedList(s,r.files)}
    box.append(b1)
   }else{
    box.append(el('div','interNote','图片暂不可用：'+attachmentReasonText(kindName,'图片',sup.imageReason,modelName,sup.imageModel)))
   }
   if(sup.files){
    const b2=el('button','sheetOption')
    const cp=el('div','sheetOptCopy')
    cp.append(el('span','sheetOptName','选择文档 / 文件（MD / JSON / HTML / 代码 / PDF / Office）'),el('span','sheetOptSub','将安全放入目标工作区 .agenthub-attachments 子目录供只读引用'))
    b2.append(cp)
    b2.onclick=async()=>{closeSheet();const r=await call('pickFiles',{});if(r.files?.length)uploadPickedList(s,r.files)}
    box.append(b2)
   }else{
    box.append(el('div','interNote','文档暂不可用：'+attachmentReasonText(kindName,'文档',sup.fileReason,modelName,sup.fileModel)))
   }
  }
 })
}

// === INBOX & SESSION MANAGEMENT (P1) ===
function openSessionMenu(d,r){
 const m=getSessionMeta(d.host,r.id)
 openSheet({
  title:displayTitle(d,r),
  renderItems(box){
   box.textContent=''
   const addItem=(name,sub,fn)=>{
    const b=el('button','sheetOption'),cp=el('div','sheetOptCopy')
    cp.append(el('span','sheetOptName',name),el('span','sheetOptSub',sub))
    b.append(cp);b.onclick=()=>{closeSheet();fn()};box.append(b)
   }
   addItem(m.pinned?'取消置顶':'置顶会话','固定在当前设备与全局列表最上方',()=>setSessionMeta(d.host,r.id,{pinned:!m.pinned}))
   addItem(m.favorite?'取消收藏':'收藏会话','加入「收藏」筛选快捷访问',()=>setSessionMeta(d.host,r.id,{favorite:!m.favorite}))
   addItem('修改本地名称','仅影响手机显示，不修改电脑端原始记录',()=>{
    openSheet({
     title:'本地重命名',
     renderItems(b2){
      b2.textContent=''
      const inp=el('input','qInput');inp.value=m.alias||r.title;inp.placeholder='留空则恢复原标题'
      const saveBtn=el('button','primaryBtn','保存名称');saveBtn.type='button';saveBtn.style.marginTop='12px'
      saveBtn.onclick=()=>{setSessionMeta(d.host,r.id,{alias:inp.value.trim().slice(0,60)});closeSheet();notice('已更新本地名称')}
      b2.append(inp,saveBtn);setTimeout(()=>inp.focus(),60)
     }
    })
   })
   addItem(m.archived?'取消归档':'归档会话','移至「归档」筛选，不删除电脑端历史',()=>setSessionMeta(d.host,r.id,{archived:!m.archived}))
   addItem(m.hidden?'恢复显示':'移出列表','仅隐藏展示，可随时在「归档」筛选中撤销',()=>setSessionMeta(d.host,r.id,{hidden:!m.hidden}))
  }
 })
}

function renderDeviceRail(){
 const rail=by('deviceRail')
 if(!devices.length){rail.hidden=true;syncRailModeUI();return}
 rail.hidden=!!prefs.compactRail
 const offset=rail.scrollLeft
 rail.textContent=''
 const onlineCount=devices.filter(d=>d.online).length
 const allBtn=el('button','devPill'+(machineFilter===''?' on':''))
 allBtn.type='button'
 allBtn.append(document.createTextNode('全部电脑'),el('span','pillCount',`${onlineCount}/${devices.length}`))
 allBtn.onclick=()=>{machineFilter='';reset()}
 rail.append(allBtn)
 for(const d of devices){
  const hasBusy=d.rows.some(r=>r.busy||r.runId)
  const b=el('button','devPill'+(machineFilter===d.host?' on':''))
  b.type='button'
  b.append(el('span','dot '+(d.online?'live':''),d.name))
  if(hasBusy)b.append(el('span','busyDot'))
  b.onclick=()=>{machineFilter=d.host;reset()}
  rail.append(b)
 }
 rail.scrollLeft=offset
 syncRailModeUI()
}

function renderTabs(){
 const tabsBox=by('tabs')
 const map=new Map()
 for(const d of devices){
  if(machineFilter&&machineFilter!==d.host)continue
  for(const h of deviceHarnesses(d)){if(!map.has(h.id))map.set(h.id,h)}
  for(const r of d.rows){if(!map.has(r.kind))map.set(r.kind,harnessMeta(r.kind,d))}
 }
 const offset=tabsBox.scrollLeft
 const changed=tabsBox.dataset.current!==filter
 tabsBox.dataset.current=filter
 tabsBox.textContent=''
 const allBtn=el('button',filter===''?'on':'','全部')
 allBtn.type='button';allBtn.onclick=()=>{filter='';reset()}
 tabsBox.append(allBtn)
 for(const h of map.values()){
  const on=filter===h.id
  const b=el('button',on?'on':'',h.name);b.type='button'
  if(on){b.style.backgroundColor=h.color;b.style.color='#FFFFFF'}
  b.onclick=()=>{filter=h.id;reset()}
  tabsBox.append(b)
 }
 tabsBox.scrollLeft=offset
 const updateFade=()=>tabsBox.classList.toggle('overflow',tabsBox.scrollWidth>tabsBox.scrollLeft+tabsBox.clientWidth+2)
 tabsBox.onscroll=updateFade
 if(changed)tabsBox.querySelector('.on')?.scrollIntoView({inline:'nearest',block:'nearest'})
 updateFade()
 by('allTools').onclick=()=>openSheet({
  title:'全部工具',searchable:true,
  renderItems(box,q){
   box.textContent=''
   for(const h of [{id:'',name:'全部'},...map.values()]){
    if(q&&!(h.name+' '+h.id).toLowerCase().includes(q))continue
    const b=el('button','sheetOption'+(filter===h.id?' on':''),h.name)
    b.onclick=()=>{filter=h.id;closeSheet();reset()}
    box.append(b)
   }
  }
 })
}

// Retain existing nodes when they are already in the right position.
function reconcileList(parent,nodes){
 const keep=new Set(nodes)
 for(const child of Array.from(parent.children))if(!keep.has(child))child.remove()
 let next=parent.firstElementChild
 for(const node of nodes){
  if(node!==next)parent.insertBefore(node,next)
  else next=next.nextElementSibling
 }
}

let refreshFrame=0
function paintRefresh(){
 if(isInboxVisible())render()
 else{
  updateWorkStrip()
  updateOnlineSummary()
  if(isDevicesVisible())renderDevices()
 }
}
function updateOnlineSummary(){
 const online=devices.filter(d=>d.online).length
 by('summary').textContent=online+' / '+devices.length+' 台在线'
 by('summary').className='statusPill'+(online?' live':'')
}
function render(){
 updateWorkStrip()
 updateOnlineSummary()
 const q=by('search').value.toLowerCase().trim()
 renderDeviceRail()
 renderTabs()
 const rows=[],issues=[]
 for(const d of devices){
  if(machineFilter&&machineFilter!==d.host)continue
  if(d.error)issues.push(d.name+'：'+(errors[d.error]||'连接异常'))
  if(d.fail&&d.fail.length)issues.push(d.name+'：'+d.fail.map(id=>harnessMeta(id,d).name).join('、')+' 暂不可用')
  for(const r of d.rows){
   const sm=getSessionMeta(d.host,r.id)
   if(viewFilter==='all'&&(sm.archived||sm.hidden))continue
   if(viewFilter==='favorite'&&!sm.favorite)continue
   if(viewFilter==='archived'&&!sm.archived&&!sm.hidden)continue
   if(filter&&r.kind!==filter)continue
   const hName=harnessMeta(r.kind,d).name
   const shownTitle=sm.alias||r.title
   if(q&&!(d.name+' '+shownTitle+' '+r.title+' '+r.kind+' '+hName+' '+(r.workspace||'')).toLowerCase().includes(q))continue
   rows.push({r,d,sm})
  }
 }
 const ib=by('issues')
 ib.hidden=!issues.length;ib.textContent=issues.join(' · ')
 rows.sort((a,b)=>(b.sm.pinned?1:0)-(a.sm.pinned?1:0)||b.r.time-a.r.time)
 const list=by('threads'),nodes=[]
 const oldRows=new Map(Array.from(list.querySelectorAll('.threadRow'),n=>[n.rowKey,n]))
 const oldGroups=new Map(Array.from(list.querySelectorAll('.projGroup'),n=>[n.groupKey,n]))
 const focused=list.contains(document.activeElement)?document.activeElement:null
 const scroll=list.scrollTop,inboxScroll=by('inbox').scrollTop
 const awaitingThreads=new Set()
 for(const d of devices){
  for(const it of (d.taskSync?.interactions||[])){
   if(it.status==='pending'&&it.expiresAt>taskNow(d)&&it.threadId)awaitingThreads.add(`${d.host}|${it.threadId}`)
  }
 }
 const buildThreadRow=({r,d,sm})=>{
  const isSelected=!selected?.new&&selected?.d?.host===d.host&&selected?.r?.id===r.id
  const isAwaiting=awaitingThreads.has(`${d.host}|${r.id}`)
  const isBusy=!!(r.busy||r.runId)
  const key=JSON.stringify([d.host,d.pairId,r.kind,r.id])
  const h=harnessMeta(r.kind,d),time=when(r.time)
  const display=JSON.stringify([d.name,h.name,h.color,h.bg,h.short,sm.favorite,sm.alias||r.title,
    sm.pinned,inboxGroupMode,r.workspace,isAwaiting,isBusy,r.direct,isSelected])
  const previous=oldRows.get(key)
  if(previous?.display===display){
   // Even an unchanged title can have a new revision, path or capability.
   const stamp=previous.querySelector('time')
   if(stamp.textContent!==time)stamp.textContent=time
   previous.target={d,r}
   return previous
  }
  const rowWrap=el('div','threadRow'+(isSelected?' activeRow':''))
  rowWrap.rowKey=key
  rowWrap.display=display
  rowWrap.target={d,r}
  const card=el('button','threadCard'),body=el('div','threadBody'),top=el('div','threadTop'),meta=el('div','threadMeta')
  card.type='button'
  if(isAwaiting)top.append(el('span','stDot awaiting'))
  else if(isBusy)top.append(el('span','stDot running'))
  top.append(el('span','topic',(sm.favorite?'★ ':'')+(sm.alias||r.title)),el('time','threadTime',time))
  meta.append(el('span','',d.name+' · '+harnessMeta(r.kind,d).name))
  if(sm.pinned)meta.append(el('span','tag pinTag','置顶'))
  if(r.workspace&&inboxGroupMode!=='project')meta.append(el('span','tag',r.workspace))
  if(isAwaiting)meta.append(el('span','tag warnTag','待确认'))
  else if(isBusy)meta.append(el('span','tag liveTag','生成中'))
  else if(r.direct===false)meta.append(el('span','tag roTag','只读记录'))
  body.append(top,meta);card.append(badge(r.kind,d),body)
  card.onclick=()=>openChat(rowWrap.target.d,rowWrap.target.r)
  const more=el('button','threadMoreBtn','⋯');more.type='button';more.setAttribute('aria-label','会话操作')
  more.onclick=e=>{e.stopPropagation();openSessionMenu(rowWrap.target.d,rowWrap.target.r)}
  rowWrap.append(card,more)
  return rowWrap
 }
 const visibleRows=rows.slice(0,limit)
 if(inboxGroupMode==='project'&&visibleRows.length){
  const pinnedList=visibleRows.filter(x=>x.sm.pinned)
  const restList=visibleRows.filter(x=>!x.sm.pinned)
  if(pinnedList.length){
   nodes.push(list.querySelector('.pinnedSectionLabel')||el('div','pinnedSectionLabel','置顶会话'))
   for(const item of pinnedList)nodes.push(buildThreadRow(item))
  }
  const groups=new Map()
  for(const item of restList){
   const gName=item.r.workspace||'未指定工作区'
   if(!groups.has(gName))groups.set(gName,[])
   groups.get(gName).push(item)
  }
  for(const [gName,gItems] of groups.entries()){
   const isCollapsed=collapsedProjectGroups.has(gName)
   const gEl=oldGroups.get(gName)||el('div','projGroup')
   gEl.groupKey=gName
   gEl.classList.toggle('collapsed',isCollapsed)
   const gRow=el('div','projGroupRow')
   const head=el('button','projGroupHead');head.type='button'
   const left=el('div','projGroupLeft')
   const arr=icon('chevron');arr.classList.add('projGroupArrow')
   left.append(arr,el('span','projGroupName',gName))
   const right=el('div','projGroupRight')
   const gAwait=gItems.filter(x=>awaitingThreads.has(`${x.d.host}|${x.r.id}`)).length
   const gRun=gItems.filter(x=>x.r.busy||x.r.runId).length
   if(gAwait)right.append(el('span','stDot awaiting'))
   if(gRun)right.append(el('span','stDot running'))
   right.append(el('span','',String(gItems.length)))
   head.append(left,right)
   head.onclick=()=>{
    if(collapsedProjectGroups.has(gName))collapsedProjectGroups.delete(gName)
    else collapsedProjectGroups.add(gName)
    gEl.classList.toggle('collapsed',collapsedProjectGroups.has(gName))
   }
   gRow.append(head)
   const sampleItem=gItems.find(x=>x.d?.online&&x.d?.control&&x.r?.projectId)||gItems.find(x=>x.d?.online&&x.d?.control)
   gEl.sample=sampleItem
   if(sampleItem){
    const pAdd=el('button','projNewBtn')
    pAdd.type='button'
    pAdd.setAttribute('aria-label',`在 ${gName} 新建会话`)
    pAdd.append(icon('add'))
    pAdd.onclick=e=>{
     e.stopPropagation()
     startNewChat({host:gEl.sample.d.host,kind:gEl.sample.r.kind,projectId:gEl.sample.r.projectId||''})
    }
    gRow.append(pAdd)
   }
   const body=gEl.lastElementChild||el('div','projGroupBody')
   if(!gEl.firstElementChild)gEl.append(gRow,body)
   else if(!gEl.firstElementChild.isEqualNode(gRow))gEl.firstElementChild.replaceWith(gRow)
   reconcileList(body,gItems.map(buildThreadRow))
   nodes.push(gEl)
  }
 }else{
  for(const item of visibleRows)nodes.push(buildThreadRow(item))
 }
 // F4: Keep local list overflow, server remaining, and unfetched local-metadata batches SEPARATE (never let negative overflow cancel extraRemaining!)
 const localOverflow=Math.max(0,rows.length-limit)
 const serverRemaining=devices.reduce((n,d)=>n+((!machineFilter||machineFilter===d.host)&&d.query===queryKey()?(d.remaining||0):0),0)
 const extraRemaining=devices.reduce((n,d)=>n+((!machineFilter||machineFilter===d.host)&&d.query===queryKey()?(d.extraRemaining||0):0),0)
 const remaining=localOverflow+serverRemaining+extraRemaining
 if(remaining>0){
  const label=localOverflow===0&&serverRemaining===0&&extraRemaining>0
   ?`继续搜索更多本地记录 · 尚余 ${extraRemaining} 条未拉取`
   :`再加载 ${Math.min(60,remaining)} 条 · 剩余 ${remaining} 条`
  const more=el('button','moreBtn',label);more.type='button'
  more.onclick=()=>{limit+=60;render();refresh()};nodes.push(more)
 }
 if(!rows.length){
  const empty=el('div','emptyState',!devices.length?'还没有绑定电脑':devices.some(d=>d.loading)?'正在读取各设备会话…':issues.length?'请检查电脑在线状态后重试':'没有找到匹配的会话')
  if(!devices.length){
   const btn=el('button','primaryBtn','去添加电脑');btn.type='button';btn.style.marginTop='16px';btn.style.maxWidth='220px'
   btn.onclick=()=>show('connect')
   empty.append(document.createElement('br'),btn)
  }
  nodes.push(empty)
 }
 reconcileList(list,nodes)
 if(focused&&document.activeElement!==focused){
  const key=focused.closest('.threadRow')?.rowKey
  const row=key&&Array.from(list.querySelectorAll('.threadRow')).find(n=>n.rowKey===key)
  const target=focused.isConnected?focused:row?.querySelector(focused.matches('.threadMoreBtn')?'.threadMoreBtn':'.threadCard')
  target?.focus({preventScroll:true})
 }
 list.scrollTop=scroll
 by('inbox').scrollTop=inboxScroll
 if(isDevicesVisible())renderDevices()
}

function deviceCardStatus(d){
 const rec=diagStore?diagStore.get(d.host,d.pairId||''):null
 const lat=d.online&&typeof d.latencyMs==='number'?`${d.latencyMs} ms · `:''
 if(d.authError){
  return {
   state:'check',
   label:'需检查',
   reason:d.authError==='certificate'?'证书校验失败，请查看原因':'配对权限已失效，请核对配对',
   diagBtn:'查看原因',
   showReconnect:false
  }
 }
 if(!lastNetworkAvailable){
  return {
   state:'offline',
   label:'离线',
   reason:'手机网络不可用，联网后将重新检查',
   diagBtn:'查看原因',
   showReconnect:true
  }
 }
 if(d.online){
  if(Array.isArray(d.fail)&&d.fail.length){
   return {
    state:'partial',
    label:'部分可用',
    reason:`服务已连接，${d.fail.join('/')} 暂不可用`,
    diagBtn:'查看诊断',
    showReconnect:false
   }
  }
  return {
   state:'ok',
   label:d.control?'可用':'只读',
   reason:`${lat}${d.rows.length} 条会话`,
   diagBtn:'诊断',
   showReconnect:false
  }
 }
 if(d.healthReachable&&!d.online&&d.error){
  return {
   state:'partial',
   label:'部分可用',
   reason:'电脑可达，会话列表未就绪',
   diagBtn:'查看原因',
   showReconnect:true
  }
 }
 if(d.loading||d.connUncertain){
  const lastOk=rec?.lastSuccessAt?` · 上次连通 ${when(rec.lastSuccessAt)}`:''
  return {
   state:'checking',
   label:'正在核对',
   reason:(d.connUncertain?connPhaseLabel(d):'正在核对连接状态…')+lastOk,
   diagBtn:'查看原因',
   showReconnect:true
  }
 }
 const errCat=rec?.lastErrorCategory||d.error||''
 const errHint=errCat==='gateway_error'||d.error==='gatewayError'
  ?'已到达公网入口，未确认电脑端服务'
  :(errCat==='et_no_computer'||d.error==='etNoComputer'
    ?'节点已连通，尚未找到这台电脑'
    :(rec?.lastSuccessAt?`上次连通 ${when(rec.lastSuccessAt)}`:(errors[d.error]||'尚未确认连通状态')))
 return {
  state:errCat==='gateway_error'?'check':'offline',
  label:errCat==='gateway_error'?'需检查':'离线',
  reason:errHint,
  diagBtn:'查看原因',
  showReconnect:true
 }
}

function renderDevices(){
 const box=by('machines');box.textContent=''
 for(const d of devices){
  const st=deviceCardStatus(d)
  const card=el('div','deviceCard'+(d.online?' onlineCard':'')+' st-'+st.state),h=el('div','deviceHead'),ic=el('div','deviceIcon'),cp=el('div','deviceCopy'),act=el('div','deviceActions')
  ic.append(icon('pc'))
  const titleRow=el('div','deviceTitleRow')
  const tCode=normTransport(d)
  const modeCls=tCode==='easytier'?' et':(tCode==='tunnel'?'':(tCode==='tailscale'?' ts':' unk'))
  const modeLbl=transportName(tCode)
  const statusPill=el('span','deviceStatePill st-'+st.state,st.label)
  titleRow.append(el('div','deviceName',d.name),statusPill)
  const sub=el('div','deviceSub')
  const prefix=d.name+'：'
  const reason=st.reason.startsWith(prefix)?st.reason.slice(prefix.length):st.reason
  sub.append(el('span','modeBadge'+modeCls,modeLbl),' · '+reason)
  cp.append(titleRow,sub)
  h.append(ic,cp)

  const perms=el('div','permRow')
  perms.append(
   el('span','permPill'+(d.control?' on':''),d.control?'✓ 可发送':'只读'),
   el('span','permPill'+(d.approve?' on':''),d.approve?'✓ 可手机审批':'审批关闭'),
   el('span','permPill'+(d.upload?' on':''),d.upload?'✓ 可传附件':'上传关闭')
  )
  if(d.serverFeatures?.collab){
   perms.append(el('span','permPill'+(d.collab?' on':''),d.collab?'✓ 协作可见':'协作关闭'))
  }
  if(d.serverFeatures?.artifacts){
   perms.append(el('span','permPill'+(d.artifacts?' on':''),d.artifacts?'✓ 交付物可读':'交付物关闭'))
  }

  const hs=deviceHarnesses(d)
  const capRow=el('div','capRow')
  for(const hm of hs){
   const tag=el('span','capTag',hm.name)
   tag.style.color=hm.color;tag.style.backgroundColor=hm.bg
   capRow.append(tag)
  }

  const browse=el('button','','查看会话'),newHere=el('button','newHereBtn','在此新建'),diag=el('button','diagBtn',st.diagBtn),manage=el('button','deviceManage','管理')
  browse.type=newHere.type=diag.type=manage.type='button'
  browse.onclick=()=>{machineFilter=d.host;filter='';by('search').value='';show('inbox');reset()}
  newHere.disabled=!d.online||!d.control||!!d.authError
  newHere.onclick=()=>startNewChat({host:d.host})
  // A1: Diagnostics button is ALWAYS enabled (even offline and without cached serverFeatures!)
  diag.disabled=false
  diag.onclick=()=>openDeviceDiagnosticsSheet(d)
  const confirmForget=()=>ask('解除与「'+d.name+'」的配对？','手机将清除此电脑的连接凭据与临时交付缓存，电脑端原有对话不受影响。','解除配对',async()=>{
   call('cancelHealth',{host:d.host}).catch(()=>{})
   activeHealthProbes.delete(d.host)
   if(diagStore)diagStore.invalidateHost(d.host)
   if(prefs.diagSummary&&prefs.diagSummary[d.host]){
    delete prefs.diagSummary[d.host]
    savePrefs()
   }
   clearHostDrafts(d.host)
   if(prefs.watchedCollabs){
    let changed=false
    for(const k of Object.keys(prefs.watchedCollabs)){
     if(prefs.watchedCollabs[k]?.host===d.host){delete prefs.watchedCollabs[k];changed=true}
    }
    if(changed)savePrefs()
   }
   const r=await call('forget',{host:d.host})
   if(r.devices){setDevices(r.devices);notice(r.remote?'已解除配对':'本机已移除，请在电脑端撤销授权')}
  })
  const info=el('div','deviceInfo')
  info.append(el('div','deviceIp',d.ip+(d.version?' · v'+d.version:'')))
  if(d.online)info.append(perms)
  if(hs.length)info.append(capRow)
  const renderQuotaIntoInfo=()=>{
   info.querySelector('.quotaMini')?.remove()
   if(d.quota?.pools?.length){
    const qtxt=d.quota.pools.map(p=>{
     const pct=p.remainingPct!=null?`余 ${p.remainingPct}%`:(p.usedPct!=null?`已用 ${p.usedPct}%`:(p.remaining||p.status||'未知'))
     return `${p.provider}: ${pct}${p.window?' ('+p.window+')':''}${p.sharedPool?' ['+p.sharedPool+']':''}`
    }).join(' · ')
    const src=d.quota.source&&d.quota.source!=='none'?` · ${d.quota.source}`:''
    const ts=d.quota.pools.find(p=>p.updatedAt)?.updatedAt
    info.append(el('div','quotaMini',`额度缓存（${ts?when(ts):'未知时间'}${src}）：${qtxt}`))
   }
  }
  renderQuotaIntoInfo()
  manage.onclick=()=>openSheet({
   title:`管理 ${d.name}`,
   renderItems(mBox){
    mBox.textContent=''
    const addOpt=(name,sub,fn,danger=false)=>{
     const b=el('button','sheetOption'+(danger?' dangerOpt':'')),cp=el('div','sheetOptCopy')
     cp.append(el('span','sheetOptName',name),el('span','sheetOptSub',sub))
     if(danger)cp.firstChild.style.color='var(--danger)'
     b.append(cp);b.onclick=()=>{closeSheet();fn()};mBox.append(b)
    }
    renderQuotaIntoInfo()
    mBox.append(info)
    if(d.online&&!d.authError&&d.apiVersion>=2&&(!d.quota||!d.quota.pools?.length||Date.now()-(d.quotaFetchedAt||0)>15000)){
     const tok=activeSheetToken,pair=d.pairId||''
     call('quota',{host:d.host}).then(r=>{
      if(!r||r.error||!devices.includes(d)||d.authError||(d.pairId||'')!==pair)return
      d.quota=r;d.quotaFetchedAt=Date.now()
      if(tok===activeSheetToken&&info.isConnected)renderQuotaIntoInfo()
     }).catch(()=>{})
    }
    // A1: Diagnostics & single-PC reconnect are ALWAYS available in manage menu (even offline!)
    addOpt('连接与能力诊断','分层核对手机网络、通道、鉴权与客户端状态',()=>openDeviceDiagnosticsSheet(d))
    if(!d.authError){
     addOpt('仅重连此电脑','只重连与核对当前电脑，不打断其余电脑的回复或上传',()=>reconnectSingleDevice(d))
    }
    if(d.online&&!d.authError){
     addOpt('浏览工作区文件','查看此电脑已授权项目目录中的文件',()=>{fileState.host=d.host;fileState.preferredRootId='';fileState.preferredWorkspace='';switchSidebarTab('files')})
     addOpt('查看客户端能力矩阵','核对各 Harness 原会话接续、原生分支、锚点与队列能力',()=>openCapabilityMatrixSheet(d))
    }
    addOpt('解除配对','移除本机连接凭据与临时缓存（需二次确认）',confirmForget,true)
   }
  })
  h.append(manage)
  card.append(h)
  act.append(browse,diag)
  if(d.authError==='certificate'){
   const verify=el('button','reconnectSingleBtn',d.verifyingCert?'验证中…':'重新验证')
   verify.type='button'
   verify.disabled=!!d.verifyingCert
   verify.onclick=()=>verifyCertificate(d)
   act.append(verify)
  }else if(st.showReconnect&&!d.authError){
   const reBtn=el('button','reconnectSingleBtn','重连')
   reBtn.setAttribute('aria-label','仅重连此电脑')
   reBtn.type='button'
   reBtn.onclick=()=>reconnectSingleDevice(d)
   act.append(reBtn)
  }else{
   act.append(newHere)
  }
  card.append(act)
  const inlineHandoff=buildHandoffCardElement(d,{inSheet:false})
  if(inlineHandoff)card.append(inlineHandoff)
  box.append(card)
 }
}

function localExtraIdsFor(d,q){
 const priority=[]
 const fallback=[]
 const prefix=d.host+'|'
 for(const [k,m] of Object.entries(prefs.sessions||{})){
  if(!k.startsWith(prefix)||!m)continue
  const sid=k.slice(prefix.length)
  const aliasHit=!!(q&&m.alias&&m.alias.toLowerCase().includes(q))
  if(viewFilter==='favorite'){
   if(!m.favorite)continue
   if(aliasHit)priority.push(sid)
   else fallback.push(sid)
  }else if(viewFilter==='archived'){
   if(!m.archived&&!m.hidden)continue
   if(aliasHit)priority.push(sid)
   else fallback.push(sid)
  }else if(aliasHit){
   priority.push(sid)
  }else if(viewFilter==='all'&&m.pinned){
   fallback.push(sid)
  }
 }
 return [...priority,...fallback]
}

function queryKey(){return JSON.stringify([filter,viewFilter,by('search').value.trim().toLowerCase()])}
async function refresh({skipSideEffects=false,targetHost='',skipAuthError=false,verifyDevice=null,verifyTicket=null}={}){
 const key=queryKey(),kind=filter,q=by('search').value.trim().toLowerCase(),wanted=limit
 const effVerifyTicket=verifyTicket||(verifyDevice&&verifyDevice.verifyingCert?{device:verifyDevice,host:verifyDevice.host,pairId:verifyDevice.pairId,verifySeq:verifyDevice.verifySeq||0,epoch:netVerify.currentEpoch()}:null)
 const targets=(targetHost?devices.filter(x=>x.host===targetHost):devices).filter(x=>!skipAuthError||!x.authError)
 const outcomes=await Promise.all(targets.map(async d=>{
  if(d.authError==='certificate'&&verifyDevice!==d)return {host:d.host,skipped:true}
  if(verifyDevice&&(d!==verifyDevice||d.authError!=='certificate'))return {host:d.host,skipped:true}
  const rt=netVerify.beginRefresh(d,{devices,queryKey:key,verifyTicket:effVerifyTicket})
  if(!rt.ok)return {host:d.host,abortedReason:rt.reason}
  const startPairId=rt.startPairId
  const extraIds=localExtraIdsFor(d,q)
  const params={host:d.host,kind,q:d.name.toLowerCase().includes(q)?'':q,limit:Math.max(80,Math.min(wanted,300))}
  const rows=new Map()
  let r
  do{
   r=await call('list',params)
   const step=netVerify.validateStep(rt,{devices,queryKey:key,resp:r})
   if(!step.ok)return {host:d.host,abortedReason:step.reason}
   for(const row of r.rows||[])rows.set(row.id,row)
   if(!r.before||!r.rows?.length||JSON.stringify(r.before)===JSON.stringify(params.before))break
   params.before=r.before
  }while(rows.size<wanted)
  // A4: Batch-fetch missing pinned/favorite/archived/aliased IDs in chunks of 100 so >100 matches NEVER drop items!
  const missingIds=extraIds.filter(id=>!rows.has(id))
  let extraRemaining=0
  if(missingIds.length&&!r.error){
   const batchBudget=Math.max(100,Math.ceil(wanted/100)*100)
   const toFetch=missingIds.slice(0,batchBudget)
   extraRemaining=Math.max(0,missingIds.length-toFetch.length)
   for(let i=0;i<toFetch.length;i+=100){
    const chunk=toFetch.slice(i,i+100)
    const extraRes=await call('list',{host:d.host,kind,ids:chunk,limit:chunk.length})
    const step=netVerify.validateStep(rt,{devices,queryKey:key,resp:extraRes})
    if(!step.ok)return {host:d.host,abortedReason:step.reason}
    if(extraRes.error==='certificate'||extraRes.error==='unauthorized'){
     r=extraRes
     rows.clear()
     break
    }
    if(verifyDevice&&extraRes.error)return {host:d.host,abortedReason:'extra_failed'}
    if(extraRes.error){extraRemaining+=toFetch.length-i;break}
    for(const row of extraRes.rows||[])rows.set(row.id,row)
   }
  }
  const preCommit=netVerify.validateStep(rt,{devices,queryKey:key})
  if(!preCommit.ok)return {host:d.host,abortedReason:preCommit.reason}
  if(rt.isVerify&&!r.error){
   const confirmEpoch=typeof rt.nativeNetEpoch==='number'?rt.nativeNetEpoch:netVerify.currentEpoch()
   const conf=await call('confirmCertVerified',{host:d.host,pairId:startPairId,nativeNetEpoch:confirmEpoch})
   const postConfirm=netVerify.validateStep(rt,{devices,queryKey:key})
   if(!postConfirm.ok)return {host:d.host,abortedReason:postConfirm.reason}
   if(conf&&conf.ok===false){
    return {host:d.host,abortedReason:conf.error||'network_changed'}
   }
  }
  if(startPairId&&r?.pairId&&r.pairId!==startPairId){
   // Pair changed on desktop: keep honest pairId update only after clearing old cached list/diag
   if(diagStore)diagStore.invalidateHost(d.host)
  }
  const wasOnline=!!d.online
  const prevError=d.error
  d.loading=false;d.online=!r.error;d.error=r.error;d.fail=r.fail
  if(!r.error||d.authError!=='certificate')d.rows=[...rows.values()]
  if(!r.error){
   d.connUncertain=false
   d.authError=''
   d.healthReachable=true
   applyDeviceConnSnapshot(d,{route:r.transport||d.mode||'tailscale',phase:'ready',observedAt:Date.now(),reason:''},{source:'js'})
   if((!wasOnline&&prevError)||netPillState==='reconnecting')showNetPill('ok',`${d.name} 已恢复连接`)
   else if(!devices.some(x=>x.connUncertain&&!x.authError))clearTimeout(netPillDelayTimer)
   d.query=key;d.remaining=r.remaining||0;d.extraRemaining=extraRemaining
   d.control=!!r.control;d.controlKnown=true;d.approve=!!r.approve;d.upload=!!r.upload
   d.collab=!!r.collab;d.artifacts=!!r.artifacts;d.serverFeatures=r.features||{}
   d.pairId=r.pairId||d.pairId||''
   if(!d.control||startPairId!==d.pairId){pickerStats.delete(d);d.quota=null}
   pruneVisits()
   d.compose=r.compose;d.streaming=!!r.streaming;d.apiVersion=r.apiVersion||d.apiVersion||1
   d.version=r.version||'';d.transport=normTransport(r.transport||d.mode||'unknown')
   d.capabilities=r.capabilities;d.harnesses=r.harnesses;d.update=r.update||null
   if(typeof r.latencyMs==='number')d.latencyMs=r.latencyMs
   if(diagStore){
    diagStore.recordLayers(d.host,d.pairId||'',{
     transport:d.transport,
     version:d.version,
     latencyMs:typeof r.latencyMs==='number'?r.latencyMs:undefined,
     httpStatus:200,
     markSuccess:true,
     allowAuthReset:true,
     network:{status:'ok',note:'手机网络已连接'},
     route:{status:'ok',note:`${transportName(d.transport)} 通道正常`},
     service:{status:'ok',note:`AgentHub ${d.version?'v'+d.version+' ':''}服务正常`},
     auth:{status:'ok',note:'配对凭据有效'},
     list:{status:'ok',note:`已加载 ${d.rows.length} 条会话`},
     harness:Array.isArray(d.fail)&&d.fail.length
      ?{status:'partial',note:`${d.fail.join('/')} 暂不可用`}
      :{status:'ok',note:`${(d.harnesses||[]).length} 个客户端可用`}
    })
    scheduleSaveDiagSummary()
   }
  }else if(r.error==='unauthorized'||r.error==='certificate'){
   // Only revoke cached permissions & pagination on explicit auth/cert failure — NEVER on transient network timeout/offline!
   markDeviceAuthError(d,r.error)
  }else if(d.authError==='certificate'){
   // Keep certificate lock sticky on transient TLS/timeout during revalidation without triggering auto-reconnect spinner
   d.connUncertain=false
  }else{
   d.connUncertain=true
   if(r.error==='etNoNode'||r.error==='etNoComputer'||r.error==='etUnavailable'){
    applyDeviceConnSnapshot(d,{route:'easytier',phase:'failed',observedAt:Date.now(),reason:r.error},{source:'js'})
   }
   if(diagStore){
    if(d.healthReachable&&r.error!=='tls'){
     diagStore.recordLayers(d.host,d.pairId||'',{
      transport:normTransport(d),
      errorCategory:'list_timeout',
      list:{status:'failed',note:'电脑可达，会话列表未就绪'}
     })
    }else{
     diagStore.recordLayers(d.host,d.pairId||'',{
      transport:normTransport(d),
      list:{status:'failed',note:errors[r.error]||'会话列表读取失败'}
     })
    }
   }
   scheduleNetPillReconnecting(connPhaseLabel(d),1500)
  }
  // N3 + F2: When device comes back online in standalone list refresh, reattach task stream & reconcile pending ops.
  // When called inside orderedReconnectRecovery Phase 1 (skipSideEffects=true), Phase 2 & Phase 3 handle these strictly in order!
  if(!skipSideEffects){
   if(d.online&&d.apiVersion>=2&&active&&!watchState.watching&&d.taskSync&&d.taskSync.supported!==false&&!d.taskSync.streamId){
    syncDeviceTasks(d,true)
   }
   if(d.online&&!wasOnline&&d.apiVersion>=2&&active){
    reconcilePendingOps(d.host)
    reconcilePendingUploads(d.host)
   }
  }
  if(skipAuthError){
   if(!refreshFrame)refreshFrame=requestAnimationFrame(()=>{refreshFrame=0;paintRefresh()})
  }else paintRefresh()
  if(view==='chat'&&selected&&selected.d.host===d.host){
   updateParamPills(selected);paintState(selected)
  }
  return {host:d.host,online:d.online,error:d.error||''}
 }))
 detectUpdate()
 return outcomes
}
by('reload').onclick=async()=>{
 const res=await orderedReconnectRecovery({reason:'manual'})
 if(res&&typeof res.summaryText==='string'&&res.summaryText)notice(res.summaryText)
}

// === MODEL & EFFORT PICKER ===
async function ensureModels(s,force=false,keepSelection=false){
 const cacheKey=s.r.kind
 if(!force&&s.d.modelCache?.[cacheKey]?.length)return s.d.modelCache[cacheKey]
 const res=await call('options',{host:s.d.host,kind:s.r.kind,part:'models',force})
 if(Array.isArray(res.models)){
  const norm=res.models.map(m=>typeof m==='string'?{id:m,name:m,levels:[],defaultLevel:''}:m)
  s.d.modelCache=s.d.modelCache||{}
  if(force&&!keepSelection&&s===selected){
   const id=s.modelObj?.id,prior=s.effort
   s.defaultLevels=norm.find(m=>m.default)?.levels||[]
   s.modelObj=norm.find(m=>m.id===id)||null
   if(!levelsFor(s).includes(prior)||id&&!s.modelObj)s.effort=''
   if((id&&!s.modelObj)||(prior&&!s.effort))notice('模型或档位已失效，请重新选择')
   updateParamPills(s);paintState(s)
  }
  s.d.modelCache[cacheKey]=norm
  return norm
 }
 return null
}
function levelsFor(s){return s.modelObj?(s.modelObj.levels||[]):(s.defaultLevels||[])}

function updateParamPills(s){
 const mp=by('modelPill'),ep=by('effortPill'),ml=by('modelLabel'),elbl=by('effortLabel')
 const meta=s?harnessMeta(s.r.kind,s.d):null
 if(!s||!s.d.control||(s.history&&s.history.direct===false)||(meta&&meta.supportsModels===false&&!meta.supportsEffort)){by('paramBar').hidden=true;return}
 by('paramBar').hidden=false
 mp.hidden=meta?.supportsModels===false
 const m=s.modelObj
 ml.textContent=m?m.name:'沿用默认模型'
 mp.className='paramPill'+(m?' selected':'')
 const levels=levelsFor(s)
 if(levels.length){
  ep.hidden=false
  const eff=s.effort||''
  elbl.textContent=eff?('思考: '+(effortNames[eff]||eff)):'思考强度: 默认'
  ep.className='paramPill effortPill'+(eff?' selected':'')
 }else ep.hidden=true
}

by('modelPill').onclick=()=>openModelPicker()
// Stats are optional. Only cache the grouped response, never the recent traces.
const pickerStats=new WeakMap()
function statsScope(d){
 return JSON.stringify([d.pairId,d.taskSync?.generation,d.serverFeatures?.generation,d.control,d.approve,d.upload,d.collab,d.artifacts])
}
function fetchPickerStats(d){
 const scope=statsScope(d),cached=pickerStats.get(d)
 if(cached?.scope===scope&&cached.expires>Date.now())return cached.promise
 const pair=d.pairId
 const entry={scope,expires:Date.now()+2000}
 entry.promise=new Promise(resolve=>{
  const timeout=setTimeout(()=>resolve(null),2000)
  call('stats',{host:d.host,days:7}).then(r=>{
   clearTimeout(timeout)
   resolve(r&&!r.error&&r.days===7&&r.pairId===pair&&Array.isArray(r.groups)?r.groups:null)
  },()=>{clearTimeout(timeout);resolve(null)})
 }).then(groups=>{
  if(pickerStats.get(d)!==entry||statsScope(d)!==scope)return null
  if(groups)entry.expires=Date.now()+60000
  else pickerStats.delete(d)
  return groups
 })
 pickerStats.set(d,entry)
 return entry.promise
}
function pickerQuota(d,kind){
 // These pools describe the CLI, not arbitrary model providers configured inside Pi.
 const provider=({Codex:'codex',Antigravity:'agy'})[kind]
 const pools=d.quota?.pools?.filter(p=>p.provider===provider&&p.sharedPool&&!/unknown|assume/i.test(p.sharedPool))
 const now=Date.now(),p=pools?.length===1?pools[0]:null
 if(!provider||!p||!p.updatedAt||now<p.updatedAt||now-p.updatedAt>300000||!p.status||p.status==='unknown')return ''
 const values=(p.windows||[]).filter(w=>w.window&&Number.isFinite(w.remainingPct)&&w.remainingPct>=0&&w.remainingPct<=100&&Date.parse(w.reset)>now)
 if(!values.length)return ''
 return kind+' 客户端共享池 · '+p.sharedPool+' · '+new Date(p.updatedAt).toLocaleTimeString()+'\n'+
  values.map(w=>[w.group,w.window,w.remainingPct+'%'].filter(Boolean).join(' ')).join(' · ')
}
function modelPerformance(s){
 const d=s.d,scope=statsScope(d),kind=s.r.kind
 const guard=()=>{
  if(closed)return
  if(!workOnline(d)||!devices.includes(d)||statsScope(d)!==scope||!d.serverFeatures?.runStats||s!==selected||s.r.kind!==kind){
   pickerStats.delete(d)
   by('sheetBody').replaceChildren()
   closeSheet()
  }
 }
 let groups=null,state='idle',render=()=>{},closed=false
 const available=()=>!closed&&!prefs.workbench?.hideStats&&selected===s&&workOnline(d)&&devices.includes(d)&&d.pairId&&d.control&&
  d.serverFeatures?.runStats&&statsScope(d)===scope&&s.r.kind===kind
 function mount(box,token){
  if(!available())return ()=>{}
  checkPickerScope=guard
  const toggle=el('button','workStatsToggle','查看表现 · 近 7 天')
  const note=el('small','workStat')
  box.append(toggle,note)
  const targets=[]
  render=()=>{
   if(!toggle.isConnected||token!==activeSheetToken||!available())return
   toggle.disabled=state==='loading'
   toggle.textContent=state==='loading'?'读取中…':state==='error'?'统计暂不可用 · 重试':state==='visible'?'收起表现':'查看表现 · 近 7 天'
   note.textContent=state==='visible'?[d.name+' · 近 7 天 · 最多 1,000 条',pickerQuota(d,kind)||'额度未匹配，可在电脑页查看'].join('\n'):''
   for(const [m,out] of targets){
    out.textContent=''
    if(state!=='visible')continue
    const effort=m.levels?.includes(s.effort)?s.effort:''
    const rows=work.matches(groups,kind,m.id,effort)
    out.textContent=rows.map(g=>[
     (effortNames[g.effort]||g.effort||'未指定档位')+' · 完成 '+g.success+' / 失败 '+g.failed+' / 中止 '+g.aborted,
     work.metrics(g)
    ].join('\n')).join('\n')||'暂无可比数据'
   }
  }
  toggle.onclick=async()=>{
   if(!available()||state==='loading')return
   if(groups){state=state==='visible'?'idle':'visible';render();return}
   state='loading';render()
   const result=await fetchPickerStats(d)
   if(!available()||activeSheetToken!==token)return
   groups=result
   state=groups?'visible':'error'
   render()
  }
  queueMicrotask(()=>render())
  return (m,cp)=>{
   if(!m)return
   const out=el('span','workStat')
   cp.append(out)
   targets.push([m,out])
  }
 }
 return {mount,close(){if(checkPickerScope===guard)checkPickerScope=null;closed=true;groups=null;render=()=>{}}}
}
async function openModelPicker(failedModel='',refresh=false){
 const s=selected
 if(!s||s.streaming||s.picking)return
 s.picking=true;paintState(s)
 const cached=s.d.modelCache?.[s.r.kind]
 let models
 try{models=await ensureModels(s,refresh,refresh)}
 finally{s.picking=false;if(s===selected)paintState(s)}
 if(s!==selected||by('modelPill').disabled||s.history?.busy)return
 if(refresh&&!models&&cached?.length){
  models=cached
  notice('刷新失败，显示上次的模型列表')
 }
 if(!models?.length){notice(errors.model);return}
 const lastGood=(s.d.taskSync?.tasks||[]).filter(t=>t.kind===s.r.kind&&t.status==='succeeded'&&t.modelConfirmed)
  .sort((a,b)=>(b.finishedAt||b.updatedAt||0)-(a.finishedAt||a.updatedAt||0))[0]?.modelConfirmed
 const openList=(list)=>{
  const performanceView=modelPerformance(s)
  openSheet({
   title:`选择 ${s.r.kind} 模型`,
   onClose:performanceView.close,
   actionText:'刷新',
   searchable:list.length>6,
   onAction:async()=>{
    pickerStats.delete(s.d)
    notice('正在刷新模型列表…')
    const sheet=sheetClose
    const fresh=await ensureModels(s,true)
    if(s!==selected||sheet!==sheetClose)return
    if(!fresh?.length)closeSheet()
    if(fresh?.length)openList(fresh)
    else notice(errors.model)
   },
   renderItems(box,q,token){
    box.textContent=''
    const addMetrics=performanceView.mount(box,token)
    const addOpt=(m)=>{
     const activeOpt=(!m&&!s.modelObj)||(m&&s.modelObj?.id===m.id)
     const b=el('button','sheetOption'+(activeOpt?' on':''))
     const cp=el('div','sheetOptCopy')
     const name=m?m.name:'沿用客户端默认模型'
     const sub=m?[m.id===failedModel?'该次请求失败':m.id===lastGood?'最近成功':'',m.subtitle,m.default?'当前默认':m.recommended?'推荐配置':m.static?'静态候选':'',m.levels?.length?`支持 ${m.levels.length} 档思考强度`:''].filter(Boolean).join(' · '):'不覆盖电脑端当前设置'
     cp.append(el('span','sheetOptName',name),el('span','sheetOptSub',sub))
     addMetrics(m,cp)
     const ck=el('div','sheetCheck');if(activeOpt)ck.append(icon('check'))
     b.append(cp,ck)
     b.onclick=()=>{
      if(selected!==s||s.streaming||s.submitting||s.history?.busy||by('modelPill').disabled)return
      s.modelObj=m
      if(s.receipt==='所选模型不可用，请核对后重试')s.receipt=''
      if(by('toast').textContent==='所选模型不可用，请核对后重试')by('toast').hidden=true
      if(m?.levels?.length){if(!m.levels.includes(s.effort))s.effort=m.levels.includes(m.defaultLevel)?m.defaultLevel:''}
      else s.effort=''
      updateParamPills(s);paintState(s);closeSheet()
      const attErr=attachmentMismatchReason(s)
      if(attErr)notice(attErr+'，请移除附件或切换回已验证模型')
     }
     box.append(b)
    }
    if(!q)addOpt(null)
    for(const m of list){
     if(q&&!(m.name+' '+(m.subtitle||'')+' '+m.id).toLowerCase().includes(q))continue
     addOpt(m)
    }
   }
  })
 }
 openList(models)
}

by('effortPill').onclick=()=>{
 const s=selected
 if(!s||s.streaming)return
 const levels=levelsFor(s)
 if(!levels.length)return
 openSheet({
  title:'思考强度',
  renderItems(box){
   box.textContent=''
   const grid=el('div','effortGrid')
   for(const lv of (s.modelObj?.requiresLevel?levels:['', ...levels])){
    const b=el('button','effortCard'+(s.effort===lv?' on':''))
    b.type='button'
    b.append(el('strong','',lv?(effortNames[lv]||lv):'默认'),el('small','',lv||'auto'))
    b.onclick=()=>{s.effort=lv;updateParamPills(s);paintState(s);closeSheet()}
    grid.append(b)
   }
   box.append(grid)
  }
 })
}

// === CHAT & NEW SESSION ===
let lastAutoGrowVal=null,lastAutoGrowWidth=0
function autoGrow(force=false){
 const ta=by('message')
 if(!ta)return
 const w=ta.clientWidth||0
 if(!force&&ta.value===lastAutoGrowVal&&w===lastAutoGrowWidth&&ta.style.height)return
 lastAutoGrowVal=ta.value
 lastAutoGrowWidth=w
 ta.style.height='auto'
 ta.style.height=Math.min(126,Math.max(34,ta.scrollHeight))+'px'
}
window.addEventListener('resize',()=>{
 const wasSplit=document.body.classList.contains('splitView')
 syncSplitLayout()
 const nowSplit=document.body.classList.contains('splitView')
 if(nowSplit!==wasSplit){
  if(isInboxVisible())render()
  if(isTasksVisible()){renderTasks();scheduleCollabRefresh()}else{stopCollabRefresh()}
  if(isDevicesVisible()){renderDevices();renderOta();renderEncDraftToggle()}
 }
 if(view==='chat')autoGrow(true)
})
let justPasted=false
const suggestState={open:false,seq:0,trigger:'',query:'',start:0,end:0,dir:'',host:'',pairId:'',rootId:'',viewId:0,draftId:''}
function closeComposerSuggest(){
 suggestState.seq++
 suggestState.open=false
 suggestState.trigger=''
 suggestState.dir=''
 const box=by('composerSuggest')
 if(box){box.hidden=true;box.textContent=''}
}
function replaceComposerSpan(start,end,replacement,expectedToken=null){
 const ta=by('message')
 if(!ta||ta.disabled||!selected)return false
 const val=ta.value
 let sIdx=Math.max(0,Math.min(start,val.length))
 let eIdx=Math.max(sIdx,Math.min(end,val.length))
 // H2 (0.11.0): If expectedToken was captured before async IPC, verify it still sits at [sIdx, eIdx)
 // (or immediately before the live caret if shifted); NEVER delete unrelated newly-typed user text!
 if(typeof expectedToken==='string'&&expectedToken.length>0){
  if(val.slice(sIdx,eIdx)!==expectedToken){
   const caret=Number.isInteger(ta.selectionStart)?ta.selectionStart:val.length
   const nearStart=caret-expectedToken.length
   if(nearStart>=0&&val.slice(nearStart,caret)===expectedToken){
    sIdx=nearStart;eIdx=caret
   }else{
    return false
   }
  }
 }
 const nextVal=val.slice(0,sIdx)+replacement+val.slice(eIdx)
 const nextPos=sIdx+replacement.length
 ta.value=nextVal
 ta.focus()
 try{ta.setSelectionRange(nextPos,nextPos)}catch{}
 autoGrow()
 saveChatDraft(selected)
 paintState(selected)
 return true
}
function openFileExcerptSheet(d,rootId,relPath,fileRes,replaceSpan=null){
 const Q=window.AgentHubQuotes
 if(!Q||!selected||!d)return
 const rawContent=String(fileRes?.content||'')
 if(!rawContent.trim()){notice('该文件暂无可引用的文本内容');return}
 const originViewId=selected.viewId||0
 const originDraftId=selected.draftId||''
 const originRootId=resolveActiveChatRootId(selected)
 const tgt=currentTargetSpec(selected)
 const isCross=d.host!==tgt.host
 const srcVer=`${fileRes.size||0}:${fileRes.mtimeMs||0}`
 liveFileVersions.set(`${d.host}|${rootId}|${relPath}`,srcVer)
 openSheet({
  title:`引用文件选段 · ${relPath}`,
  renderItems(box){
   box.textContent=''
   box.append(el('div','interNote',isCross?'跨电脑引用：仅发送下方确认的纯文字选段，目标电脑不继承原路径。':'可编辑下方选段后附加为结构化引用；发送前按 8,000 字统一计数。'))
   const ta=document.createElement('textarea')
   ta.className='qInput'
   ta.rows=7
   ta.style.width='100%'
   ta.style.fontFamily='var(--font-mono)'
   ta.value=rawContent.slice(0,1600)
   box.append(ta)
   const acts=el('div','interActions')
   const cancelBtn=el('button','declineBtn','取消')
   const okBtn=el('button','allowOnceBtn',isCross?'确认跨电脑引用':'加入当前引用')
   cancelBtn.type=okBtn.type='button'
   cancelBtn.onclick=()=>closeSheet()
   okBtn.onclick=()=>{
    if(!selected||view!=='chat'||selected.viewId!==originViewId||selected.draftId!==originDraftId){
     closeSheet();notice('目标会话已切换，未写入引用');return
    }
    if(d.authError){closeSheet();notice('来源电脑授权已失效，已阻止引用');return}
    if(!isCross&&originRootId&&resolveActiveChatRootId(selected)!==originRootId){
     closeSheet();notice('当前工作区已变化，请重新选择引用');return
    }
    const excerpt=Q.sanitizeExcerpt(ta.value)
    if(!excerpt){notice('请保留要引用的文字');return}
    if(replaceSpan)replaceComposerSpan(replaceSpan.start,replaceSpan.end,'',replaceSpan.token)
    const rec=Q.createQuoteRecord({
     type:'file_excerpt',
     sourceHost:d.host,
     sourcePairId:d.pairId||'',
     sourceName:d.name,
     rootId,
     relPath,
     sourceVersion:srcVer,
     excerpt,
     crossHostConfirmed:isCross,
     confirmedTargetKey:isCross?Q.targetKeyOf(currentTargetSpec(selected)):''
    })
    ensureActiveWritableDraft(selected)
    draftMgr.addQuote(selected.draftId,rec)
    closeSheet()
    renderQuotes(selected);paintState(selected)
    notice(`已引用 ${relPath} 选段`)
   }
   acts.append(cancelBtn,okBtn)
   box.append(acts)
  }
 })
}
async function loadAtSuggest(dirPath=''){
 const s=selected
 const box=by('composerSuggest')
 if(!s||!box||view!=='chat'||!suggestState.open||suggestState.trigger!=='@')return
 const originViewId=s.viewId||0
 const originDraftId=s.draftId||''
 const originHost=s.d?.host||''
 const originPairId=s.d?.pairId||''
 const originRootId=resolveActiveChatRootId(s)
 const reqSeq=++suggestState.seq
 suggestState.dir=dirPath
 suggestState.host=originHost
 suggestState.pairId=originPairId
 suggestState.rootId=originRootId
 suggestState.viewId=originViewId
 suggestState.draftId=originDraftId

 box.hidden=false
 box.textContent=''
 if(!originRootId){
  const hd=el('div','suggestHead')
  hd.append(el('span','','@ 文件引用 · 未确认工作区根目录'))
  const cls=el('button','suggestMiniBtn','关闭');cls.type='button';cls.onclick=closeComposerSuggest
  hd.append(cls)
  box.append(hd,el('div','interNote',s.new&&!s.project?'请先在上方选择工作区目录，再使用 @ 引用文件。':'当前会话未确认工作区根目录，请前往「文件」页手动浏览并复制。'))
  return
 }
 const scopeLabel=dirPath?`/${dirPath}`:'根目录 /'
 const hd=el('div','suggestHead')
 hd.append(el('span','',`搜索范围：当前工作区 ${scopeLabel}`))
 const cls=el('button','suggestMiniBtn','关闭');cls.type='button';cls.onclick=closeComposerSuggest
 hd.append(cls)
 box.append(hd,el('div','interNote','正在加载当前目录文件…'))

 const res=await call('filesList',{host:originHost,rootId:originRootId,path:dirPath}).catch(()=>({error:'offline'}))
 // B2 stale-race guard: discard if request superseded, view/chat/draft/root switched, or IME composing!
 if(reqSeq!==suggestState.seq||!suggestState.open||suggestState.trigger!=='@'||imeComposing)return
 if(!selected||selected.viewId!==originViewId||selected.draftId!==originDraftId||selected.d?.host!==originHost||resolveActiveChatRootId(selected)!==originRootId)return
 // Re-verify current caret is still on the active '@' trigger!
 const ta=by('message')
 const liveTrig=window.AgentHubQuotes?.detectComposerTrigger(ta.value,ta.selectionStart,{isComposing:imeComposing,justPasted:false})
 if(!liveTrig||liveTrig.trigger!=='@'){closeComposerSuggest();return}
 suggestState.start=liveTrig.start;suggestState.end=liveTrig.end;suggestState.query=liveTrig.query

 box.textContent=''
 const hd2=el('div','suggestHead')
 hd2.append(el('span','',`搜索范围：当前工作区 ${scopeLabel}`))
 const cls2=el('button','suggestMiniBtn','关闭');cls2.type='button';cls2.onclick=closeComposerSuggest
 hd2.append(cls2)
 box.append(hd2)

 if(res?.error){
  box.append(el('div','interNote',errors[res.error]||'读取工作区目录失败'))
  return
 }
 if(res.hasParent){
  const upRow=el('button','suggestRow');upRow.type='button'
  const cp=el('div','suggestRowCopy');cp.append(el('strong','','.. 返回上级目录'),el('small','',res.parentPath||'根目录'))
  upRow.append(cp)
  upRow.onclick=()=>loadAtSuggest(res.parentPath||'')
  box.append(upRow)
 }
 const qLow=String(suggestState.query||'').toLowerCase()
 const ents=(Array.isArray(res.entries)?res.entries:[]).filter(e=>!qLow||(e.name||'').toLowerCase().includes(qLow)||(e.relPath||'').toLowerCase().includes(qLow))
 if(!ents.length){
  box.append(el('div','interNote',qLow?`当前目录无匹配「${suggestState.query}」的文件（支持先点子目录逐级浏览）`:'当前目录为空'))
  return
 }
 for(const ent of ents.slice(0,20)){
  const row=el('div','suggestRow')
  const cp=el('div','suggestRowCopy')
  cp.append(el('strong','',(ent.isDir?'📁 ':'')+ent.name),el('small','',ent.relPath+(ent.isDir?' · 点击进入目录':` · ${fmtSize(ent.size||0)}`)))
  row.append(cp)
  if(ent.isDir){
   row.onclick=()=>loadAtSuggest(ent.relPath)
  }else{
   cp.onclick=()=>{
    const verdict=canQuoteFileIntoTarget({host:originHost,pairId:originPairId,rootId:originRootId},selected)
    if(!verdict.ok){notice('目标工作区已变化，请重新选择');closeComposerSuggest();return}
    replaceComposerSpan(suggestState.start,suggestState.end,`@${ent.relPath} `)
    closeComposerSuggest()
   }
   const acts=el('div','suggestActs')
   const exBtn=el('button','suggestMiniBtn','选段');exBtn.type='button'
   exBtn.onclick=async e=>{
    e.stopPropagation()
    const taNow=by('message')
    const span={start:suggestState.start,end:suggestState.end,token:taNow?taNow.value.slice(suggestState.start,suggestState.end):''}
    closeComposerSuggest()
    const fr=await call('filesRead',{host:originHost,rootId:originRootId,path:ent.relPath}).catch(()=>({error:'offline'}))
    if(!selected||view!=='chat'||selected.viewId!==originViewId||selected.draftId!==originDraftId||selected.d?.authError||resolveActiveChatRootId(selected)!==originRootId)return
    if(fr?.error){notice(errors[fr.error]||'文件读取失败');return}
    openFileExcerptSheet(selected.d,originRootId,ent.relPath,fr,span)
   }
   const upBtn=el('button','suggestMiniBtn','上传副本');upBtn.type='button'
   upBtn.onclick=e=>{
    e.stopPropagation()
    replaceComposerSpan(suggestState.start,suggestState.end,'')
    closeComposerSuggest()
    by('attachBtn')?.click()
   }
   acts.append(exBtn,upBtn)
   row.append(acts)
  }
  box.append(row)
 }
}
function renderSlashSuggest(trig){
 const box=by('composerSuggest')
 if(!box||!selected)return
 box.hidden=false;box.textContent=''
 const hd=el('div','suggestHead')
 hd.append(el('span','','/ 内置可编辑模板（不授予额外权限）'))
 const cls=el('button','suggestMiniBtn','关闭');cls.type='button';cls.onclick=closeComposerSuggest
 hd.append(cls)
 box.append(hd)
 const qLow=String(trig.query||'').toLowerCase()
 const list=(window.AgentHubQuotes?.BUILTIN_TEMPLATES||[]).filter(t=>!qLow||t.id.includes(qLow)||t.name.includes(qLow)||t.slash.includes(qLow))
 if(!list.length){
  box.append(el('div','interNote',`未匹配模板「/${trig.query}」（当前目标未声明已验证的原生斜杠命令）`))
  return
 }
 for(const tpl of list){
  const btn=el('button','suggestRow');btn.type='button'
  const cp=el('div','suggestRowCopy')
  cp.append(el('strong','',`${tpl.slash} · ${tpl.name}`),el('small','',tpl.desc))
  btn.append(cp)
  btn.onclick=()=>{
   replaceComposerSpan(suggestState.start,suggestState.end,tpl.body)
   closeComposerSuggest()
  }
  box.append(btn)
 }
}
function buildMessageQuote(srcDev,srcRow,msg,histObj,{targetSession=null,crossConfirmed=false}={}){
 const Q=window.AgentHubQuotes
 if(!Q||!srcDev||!srcRow||!msg)return null
 const tgt=targetSession?currentTargetSpec(targetSession):{}
 const isCross=!!(tgt.host&&srcDev.host!==tgt.host)
 return Q.createQuoteRecord({
  type:'message_excerpt',
  sourceHost:srcDev.host,
  sourcePairId:srcDev.pairId||'',
  sourceName:srcDev.name,
  sourceKind:srcRow.kind||histObj?.kind||'',
  sourceThreadId:srcRow.id||'',
  sourceTitle:srcRow.title||histObj?.title||'原会话',
  messageId:msg.id||'',
  role:msg.role==='user'?'user':'assistant',
  sourceVersion:histObj?.revision||'',
  excerpt:String(msg.text||''),
  partialHistory:!!histObj?.partial,
  crossHostConfirmed:isCross&&crossConfirmed,
  confirmedTargetKey:(isCross&&crossConfirmed)?Q.targetKeyOf(tgt):''
 })
}
function exportMessageSnippet(srcDev,srcRow,msg,histObj){
 const roleLbl=msg.role==='user'?'用户':'回复'
 const head=[srcDev?.name,srcRow?.kind||histObj?.kind,srcRow?.title||histObj?.title,roleLbl].filter(Boolean).join(' · ')
 const partialTag=histObj?.partial?'（仅部分历史）':''
 return `### ${head}${partialTag}\n\n${String(msg.text||'').trim()}`
}
async function openSessionQuotePicker(srcDev,srcRow,{replaceSpan=null,targetSession=selected}={}){
 if(!srcDev||!srcRow)return
 if(srcDev.authError){notice(`来源电脑「${srcDev.name}」授权已失效，无法引用`);return}
 const tgtViewId=targetSession?.viewId||0
 const tgtDraftId=targetSession?.draftId||''
 const res=await call('history',{host:srcDev.host,id:srcRow.id}).catch(()=>({error:'offline'}))
 if(targetSession&&(!selected||view!=='chat'||selected.viewId!==tgtViewId||selected.draftId!==tgtDraftId))return
 if(res?.error){
  if(res.error==='unauthorized'||res.error==='certificate')markDeviceAuthError(srcDev,res.error)
  notice(errors[res.error]||'读取来源会话失败')
  return
 }
 if(res.revision)liveThreadRevisions.set(`${srcDev.host}|${srcRow.id}`,String(res.revision))
 const msgs=(Array.isArray(res.messages)?res.messages:[]).filter(m=>m&&String(m.text||'').trim())
 if(!msgs.length){notice('该会话暂无可引用的文字消息');return}
 const isCross=!!(targetSession&&srcDev.host!==targetSession.d?.host)
 const chosenIds=new Set() // B3: NEVER pre-check whole history by default!
 openSheet({
  title:`引用问答 · ${srcRow.title||res.title||'原会话'}`,
  renderItems(box){
   box.textContent=''
   if(isCross&&targetSession){
    box.append(el('div','handoffRoute',`跨电脑引用：${srcDev.name} (${harnessMeta(srcRow.kind,srcDev).name}) → ${targetSession.d.name} (${harnessMeta(targetSession.r.kind,targetSession.d).name})`))
   }
   if(res.partial){
    box.append(el('div','interWarn',`仅部分历史：当前仅加载最近 ${msgs.length} 条记录，更早内容未包含在内。`))
   }
   box.append(el('div','interNote','请手动勾选要引用的单条消息（默认不选整段历史；不含思考过程、工具输出与附件本体）。'))
   const fullSelection=el('div','quoteSelection')
   const confirmBtn=el('button','allowOnceBtn',isCross?'确认跨电脑引用 (0)':'加入引用 (0)')
   confirmBtn.type='button';confirmBtn.disabled=true
   const syncCnt=()=>{
    const chosen=msgs.filter((m,i)=>chosenIds.has(m.id||('idx_'+i)))
    const blocks=chosen.map(m=>window.AgentHubQuotes.formatQuoteBlock(buildMessageQuote(srcDev,srcRow,m,res,{targetSession})))
    fullSelection.replaceChildren()
    if(blocks.length)fullSelection.append(el('div','fieldLabel','已选全文 · 将加入草稿'),el('pre','handoffPreviewBox fullQuotePreview',blocks.join('\n\n')))
    confirmBtn.disabled=chosenIds.size===0
    confirmBtn.textContent=(isCross?'确认跨电脑引用':'加入引用')+` (${chosenIds.size})`
   }
   for(let i=0;i<msgs.length;i++){
    const m=msgs[i]
    const key=m.id||`idx_${i}`
    const row=el('button','sheetOption')
    row.type='button'
    const cp=el('div','sheetOptCopy')
    const roleLbl=m.role==='user'?'用户':'回复'
    const preview=String(m.text||'').replace(/\s+/g,' ').trim()
    cp.append(el('span','sheetOptName',`${roleLbl}：${preview.slice(0,68)}${preview.length>68?'…':''}`),el('span','sheetOptSub',`${String(m.text||'').length} 字`+(m.id?` · ${m.id.slice(0,10)}`:'')))
    const ck=el('div','sheetCheck')
    row.append(cp,ck)
    row.onclick=()=>{
     if(chosenIds.has(key)){chosenIds.delete(key);row.classList.remove('on');ck.textContent=''}
     else{chosenIds.add(key);row.classList.add('on');ck.replaceChildren(icon('check'))}
     syncCnt()
    }
    box.append(row)
   }
   const acts=el('div','interActions')
   const cancelBtn=el('button','declineBtn','取消')
   cancelBtn.type='button';cancelBtn.onclick=()=>closeSheet()
   confirmBtn.onclick=()=>{
    if(!targetSession||!selected||view!=='chat'||selected.viewId!==tgtViewId||selected.draftId!==tgtDraftId){
     closeSheet();notice('目标会话已切换，未写入引用');return
    }
    if(srcDev.authError){closeSheet();notice('来源电脑授权已失效，已阻止引用');return}
    if(replaceSpan)replaceComposerSpan(replaceSpan.start,replaceSpan.end,'',replaceSpan.token)
    ensureActiveWritableDraft(selected)
    let added=0
    for(let i=0;i<msgs.length;i++){
     const m=msgs[i]
     const key=m.id||`idx_${i}`
     if(!chosenIds.has(key))continue
     const q=buildMessageQuote(srcDev,srcRow,m,res,{targetSession:selected,crossConfirmed:isCross})
     if(q){draftMgr.addQuote(selected.draftId,q);added++}
    }
    closeSheet()
    renderQuotes(selected);paintState(selected)
    notice(`已加入 ${added} 条引用（发送前按 8,000 字统一校验）`)
   }
   acts.append(cancelBtn,confirmBtn)
   box.append(fullSelection,acts)
  }
 })
}
function openHandoffNewSheet(srcDev,srcRow,msg,histObj){
 const Q=window.AgentHubQuotes
 if(!Q||!srcDev||!srcRow||!msg)return
 if(srcDev.authError){notice(`来源电脑「${srcDev.name}」授权已失效，无法带引用交接`);return}
 if(view==='chat'&&selected)saveChatDraft(selected)
 const eligibleDevs=devices.filter(d=>d.online&&!d.authError&&d.control&&availableKinds(d).length>0)
 if(!eligibleDevs.length){notice('暂无可新建会话的在线电脑');return}
 let chosenDev=eligibleDevs.find(d=>d.host!==srcDev.host)||eligibleDevs[0]
 let chosenKind=availableKinds(chosenDev)[0]?.id||''
 let excerptDraft=Q.sanitizeExcerpt(msg.text||'')

 openSheet({
  title:'带引用新建会话（交接预览）',
  renderItems(box){
   const renderBody=()=>{
    box.textContent=''
    const isCross=chosenDev.host!==srcDev.host
    box.append(el('div','handoffRoute',`来源：${srcDev.name} · ${harnessMeta(srcRow.kind,srcDev).name} → 目标：${chosenDev.name} · ${harnessMeta(chosenKind,chosenDev).name}`))
    box.append(el('div','interNote',isCross
     ?'跨电脑交接：只发送确认过的纯文字；同名项目不代表文件相同，来源路径不会自动映射到目标电脑，附件不跨配对复用。取消后原会话与目标草稿均不受影响。'
     :'同机带引用新建：将打开独立新建页供选择工作区、模型与强度，点击发送后才会创建新会话。'))

    // Target computer selector
    const devLabel=el('div','fieldLabel','1. 选择目标电脑')
    const devRow=el('div','chipRow')
    for(const d of devices){
     const ok=!!(d.online&&!d.authError&&d.control&&availableKinds(d).length>0)
     const b=el('button','selectChip'+(d.host===chosenDev.host?' on':''))
     b.type='button';b.disabled=!ok
     b.textContent=d.name+(ok?'':(d.authError?' (权限失效)':(!d.online?' (离线)':' (只读)')))
     b.onclick=()=>{
      chosenDev=d
      const ks=availableKinds(d)
      if(!ks.some(k=>k.id===chosenKind))chosenKind=ks[0]?.id||''
      renderBody()
     }
     devRow.append(b)
    }
    box.append(devLabel,devRow)

    // Target harness selector
    const kindLabel=el('div','fieldLabel','2. 选择目标客户端')
    const kindRow=el('div','chipRow')
    for(const h of availableKinds(chosenDev)){
     const b=el('button','selectChip'+(h.id===chosenKind?' on':''))
     b.type='button';b.textContent=h.name
     b.onclick=()=>{chosenKind=h.id;renderBody()}
     kindRow.append(b)
    }
    box.append(kindLabel,kindRow)

    // Editable excerpt preview
    const exLabel=el('div','fieldLabel','3. 确认交接引用文字（可精简，不含思考与工具输出）')
    const ta=document.createElement('textarea')
    ta.className='qInput'
    ta.rows=5
    ta.style.width='100%'
    ta.value=excerptDraft
    ta.oninput=()=>{excerptDraft=ta.value}
    box.append(exLabel,ta)

    const acts=el('div','interActions')
    const cancelBtn=el('button','declineBtn','取消')
    const nextBtn=el('button','allowOnceBtn','进入新建页预览')
    cancelBtn.type=nextBtn.type='button'
    cancelBtn.onclick=()=>closeSheet()
    nextBtn.onclick=()=>{
     const cleanEx=Q.sanitizeExcerpt(excerptDraft)
     if(!cleanEx){notice('请保留要交接的引用文字');return}
     const q=buildMessageQuote(srcDev,srcRow,{...msg,text:cleanEx},histObj,{crossConfirmed:false})
     closeSheet()
     openNewForm(chosenDev,chosenKind,'',{forceNew:true,handoffQuote:q})
    }
    acts.append(cancelBtn,nextBtn)
    box.append(acts)
   }
   renderBody()
  }
 })
}
function openMessageMoreSheet(s,msg){
 if(!s||!msg)return
 openSheet({
  title:'消息操作',
  renderItems(box){
   box.textContent=''
   const add=(name,sub,fn)=>{
    const b=el('button','sheetOption');b.type='button'
    const cp=el('div','sheetOptCopy')
    cp.append(el('span','sheetOptName',name),el('span','sheetOptSub',sub))
    b.append(cp)
    b.onclick=()=>{closeSheet();fn()}
    box.append(b)
   }
   add('带引用新建','新建独立会话并选择目标电脑、Harness 与项目，预览确认后才发送',()=>{
    if(typeof openHandoffNewSheet==='function')openHandoffNewSheet(s.d,s.r,msg,s.history)
   })
   add('导出所选','复制包含来源标题与可见正文的 Markdown 片段（不含思考与凭据）',async()=>{
    await call('copy',{text:exportMessageSnippet(s.d,s.r,msg,s.history)}).catch(()=>{})
    notice('已导出并复制所选消息片段')
   })
   add('另建会话（空白）','保留空白新建语义，不复制任何历史内容',()=>{
    startNewChat({host:s.d.host,kind:s.r.kind,projectId:s.r.projectId||s.history?.projectId||''})
   })
   if(typeof canNativeBranch==='function'&&canNativeBranch(s.d,s.r)){
    add('从这里编辑 / 分支','使用目标适配器已验证的原生分支能力',()=>{
     if(typeof startNativeBranch==='function')startNativeBranch(s,msg)
    })
   }
  }
 })
}
function renderHashSuggest(trig){
 const box=by('composerSuggest')
 if(!box||!selected)return
 box.hidden=false;box.textContent=''
 const hd=el('div','suggestHead')
 hd.append(el('span','','# 选择来源会话以引用问答（仅携带选中文字）'))
 const cls=el('button','suggestMiniBtn','关闭');cls.type='button';cls.onclick=closeComposerSuggest
 hd.append(cls)
 box.append(hd)
 const qLow=String(trig.query||'').toLowerCase()
 const cands=[]
 for(const d of devices){
  if(d.authError)continue
  for(const r of d.rows||[]){
   const hay=`${d.name} ${r.workspace||''} ${r.kind||''} ${r.title||''}`.toLowerCase()
   if(qLow&&!hay.includes(qLow))continue
   cands.push({d,r})
  }
 }
 if(!cands.length){
  box.append(el('div','interNote','暂无匹配的已加载会话'))
  return
 }
 for(const item of cands.slice(0,15)){
  const btn=el('button','suggestRow');btn.type='button'
  const cp=el('div','suggestRowCopy')
  cp.append(el('strong','',item.r.title||'未命名会话'),el('small','',`${item.d.name} · ${harnessMeta(item.r.kind,item.d).name}${item.r.workspace?' · '+item.r.workspace:''}`))
  btn.append(cp)
  btn.onclick=()=>{
   const taNow=by('message')
   const span={start:suggestState.start,end:suggestState.end,token:taNow?taNow.value.slice(suggestState.start,suggestState.end):''}
   closeComposerSuggest()
   if(typeof openSessionQuotePicker==='function')openSessionQuotePicker(item.d,item.r,{replaceSpan:span,targetSession:selected})
  }
  box.append(btn)
 }
}
function updateComposerSuggest(){
 const Q=window.AgentHubQuotes
 const ta=by('message')
 if(!Q||!ta||!selected||view!=='chat'||ta.disabled){closeComposerSuggest();return}
 const trig=Q.detectComposerTrigger(ta.value,ta.selectionStart,{isComposing:imeComposing,justPasted})
 if(!trig){closeComposerSuggest();return}
 const prevTrigger=suggestState.trigger
 const prevDir=suggestState.dir
 suggestState.open=true
 suggestState.trigger=trig.trigger
 suggestState.query=trig.query
 suggestState.start=trig.start
 suggestState.end=trig.end
 if(trig.trigger==='/')renderSlashSuggest(trig)
 else if(trig.trigger==='@')loadAtSuggest(prevTrigger==='@'?prevDir:'')
 else if(trig.trigger==='#')renderHashSuggest(trig)
}
by('message').addEventListener('paste',()=>{justPasted=true;closeComposerSuggest();setTimeout(()=>{justPasted=false},50)})
by('message').addEventListener('keydown',e=>{
 if(e.key==='Escape'&&suggestState.open){e.preventDefault();closeComposerSuggest()}
})
by('message').addEventListener('compositionstart',()=>{
 imeComposing=true;closeComposerSuggest()
 if(selected){selected.userInteractSeq=(selected.userInteractSeq||0)+1;readingStore?.cancelLocate('user_ime')}
})
by('message').addEventListener('compositionend',()=>{
 imeComposing=false
 autoGrow(true)
 if(selected?.draftId)saveChatDraft(selected)
 if(selected)paintState(selected)
})
by('message').addEventListener('blur',()=>{
 // v0.7.12: Auto-heal stuck Android IME composition state on blur so subsequent edits/drafts never get stuck!
 if(imeComposing)imeComposing=false
 if(selected?.draftId)saveChatDraft(selected)
})
by('message').oninput=e=>{
 // v0.7.12: If Android IME dropped compositionend, trust InputEvent.isComposing===false to heal immediately!
 if(e&&e.isComposing===false&&imeComposing)imeComposing=false
 autoGrow()
 if(!selected)return
 selected.userInteractSeq=(selected.userInteractSeq||0)+1
 readingStore?.cancelLocate('user_input')
 selected.receipt=''
 const curVal=by('message').value
 if(selected.draftId&&!imeComposing){
  draftMgr.edit(selected.draftId,{
   text:curVal,
   selStart:by('message').selectionStart||0,
   selEnd:by('message').selectionEnd||0
  })
 }
 // P2 (0.7.5): Editing draft B NEVER clears any prior submission's clientRequestId!
 if(selected.uncertainReq){
  if(curVal!==selected.uncertainReq.draft)selected.uncertainReq.draftEdited=true
 }
 if(selected.new&&!selected.project)renderDraftBackupBar(selected)
 updateComposerSuggest()
 paintState(selected)
}
const syncSel=()=>{
 if(!selected?.draftId||imeComposing)return
 const ta=by('message')
 draftMgr.edit(selected.draftId,{text:ta.value,selStart:ta.selectionStart||0,selEnd:ta.selectionEnd||0})
 updateComposerSuggest()
}
by('message').addEventListener('keyup',syncSel)
by('message').addEventListener('click',syncSel)

function canNativeBranch(d,r){
 if(!d||!r||!d.online||d.authError||!d.control||d.apiVersion<2)return false
 if(d.serverFeatures?.nativeBranch!==true)return false
 const h=harnessMeta(r.kind,d)
 return h?.features?.nativeBranch==='verified'
}
async function startNativeBranch(s,msg){
 if(!s||!msg||s.branching)return
 if(blockWriteIfConnUnsafe(s.d))return
 if(!canNativeBranch(s.d,s.r)){
  notice('当前客户端未验证原生分支能力，请使用「带引用新建」完成交接')
  return
 }
 const originViewId=s.viewId||0
 const parentRow={...s.r}
 const clientRequestId=genReqId('br')
 s.branching=true
 let r
 try{
  r=await call('branch',{host:s.d.host,id:s.r.id,kind:s.r.kind,messageId:msg.id||'',revision:s.history?.revision||'',clientRequestId}).catch(()=>({error:'offline'}))
 }finally{
  s.branching=false
 }
 if(!selected||selected.viewId!==originViewId)return
 if(r?.error||!r?.ok||!r?.row){
  // B5: Native branch failure MUST NEVER silently fall back to blank create!
  notice(r?.error==='unsupported'?'目标服务端或客户端不支持原生分支（未创建新会话）':'原生分支失败，未自动改为普通新建，原会话保持不变')
  return
 }
 openChat(s.d,r.row,{branchParent:{d:s.d,row:parentRow,branchPointMessageId:r.branchPointMessageId||msg.id||''}})
 notice('已进入原生分支，可随时点顶部返回原路径')
}
function openCapabilityMatrixSheet(d){
 const hs=deviceHarnesses(d)
 const fmtCap=v=>v==='verified'?'已验证':(v==='best_effort'?'部分锚点':(v==='unverified'?'未验证':'不支持'))
 const resolveTurnControl=h=>{
  const f=h.features||{}
  if(h.id==='Codex')return d.codexExternalAbort?.available?'verified':(f.turnControl||'unverified')
  if(h.id==='Pi')return (d.piExternalAbort?.available||d.serverFeatures?.piSelfTurnAbort)?'verified':(f.turnControl||'unverified')
  return f.turnControl||'unverified'
 }
 openSheet({
  title:`客户端能力矩阵 · ${d.name}`,
  renderItems(box){
   box.textContent=''
   box.append(el('div','interNote','能力按目标电脑实际声明与服务端核验结果展示；未验证的原生分支保持关闭，跨会话交接统一使用「带引用新建」。'))
   if(!hs.length){box.append(el('div','interNote','该电脑暂未上报客户端列表'));return}
   for(const h of hs){
    const f=h.features||{}
    const card=el('div','sheetOption')
    card.style.cursor='default'
    const cp=el('div','sheetOptCopy')
    cp.append(el('span','sheetOptName',`${h.name}（${f.transportMode||h.protocol||'直连'}）`))
    const subParts=[]
    if(f.desktopSessionIsolated)subParts.push('独立 CLI 会话与桌面已打开会话严格区分，不冒充桌面窗口')
    subParts.push(`降级：${f.branchFallback||'带引用新建'}`)
    cp.append(el('span','sheetOptSub',subParts.join(' · ')))
    const row=el('div','capMatrixRow')
    const items=[
     ['原会话接续',f.resumeNative||'unverified'],
     ['原生分支',f.nativeBranch||'unsupported'],
     ['消息锚点',f.messageAnchors||'best_effort'],
     ['追问队列',f.queue||'unsupported'],
     ['轮次控制',resolveTurnControl(h)]
    ]
    for(const [lbl,st] of items){
     row.append(el('span','capBadge '+(st==='verified'?'ok':'no'),`${lbl}：${fmtCap(st)}`))
    }
    cp.append(row)
    card.append(cp)
    box.append(card)
   }
  }
 })
}
function isAgyDesktop(s){
 return !!(s&&!s.new&&s.r?.kind==='Antigravity'&&s.r.desktop!==false&&s.history?.desktop!==false)
}
function isAgyIndependentCli(s){
 return !!(s&&!s.new&&s.r?.kind==='Antigravity'&&(s.r.desktop===false||s.history?.desktop===false))
}
function updateSyncWarn(s){
 const box=by('syncWarn')
 if(!box)return
 if(s?.branchParent?.row?.id){
  by('syncWarnText').textContent=`当前为原生分支（源自「${s.branchParent.row.title||'原会话'}」），原路径保持完整。`
  by('syncWarnClose').textContent='返回原路径'
  box.hidden=false
  return
 }
 if(s?.recoveredTarget?.row?.id){
  by('syncWarnText').textContent='已找回上次新建的原会话，当前编辑草稿已保留。'
  by('syncWarnClose').textContent='回到原会话'
  box.hidden=false
  return
 }
 by('syncWarnClose').textContent='知道了'
 if(isAgyIndependentCli(s)&&!s.syncWarnDismissed&&s.history?.direct!==false){
  by('syncWarnText').textContent='Antigravity 独立 CLI 会话：与电脑上已打开的桌面窗口相互独立，不会冒充或修改桌面会话。'
  box.hidden=false
 }else if(isAgyDesktop(s)&&!s.syncWarnDismissed&&s.history?.direct!==false){
  by('syncWarnText').textContent='Antigravity 桌面会话：电脑端已打开此会话时不会实时刷新，请勿双端交替发消息；手机续聊后回电脑请先重启 Antigravity 再发，以免覆盖记录。'
  box.hidden=false
 }else box.hidden=true
}
by('syncWarnClose').onclick=()=>{
 if(!selected)return
 if(selected.branchParent?.row?.id){
  const bp=selected.branchParent
  openChat(bp.d,bp.row)
  return
 }
 if(selected.recoveredTarget?.row?.id){
  const {d,row}=selected.recoveredTarget
  // Item 1: Preserve edited draft ONLY when returning to the SAME device; NEVER leak draft across devices!
  const sameDevice=selected.d.host===d.host
  const carryDraft=sameDevice?by('message').value:''
  selected.recoveredTarget=null
  openChat(d,row,{carryDraft})
  return
 }
 selected.syncWarnDismissed=true
 updateSyncWarn(selected)
}

function prepareChat(s){
 imeComposing=false
 invalidatePendingAbort(selected)
 stopLiveStream()
 show('chat')
 s.viewId=++viewSeq
 s.openPair=s.d.pairId
 selected=s
 updateWorkStrip()
 if(s.d?.online&&netPillState==='reconnecting')showNetPill('hide')
 if(isInboxVisible())render()
 by('title').textContent=s.new?'新建会话':displayTitle(s.d,s.r)
 by('from').textContent=[s.d.name,harnessMeta(s.r.kind,s.d).name,s.r.workspace,s.parameters].filter(Boolean).join(' · ')
 by('newForm').hidden=!s.new
 by('messages').hidden=!!s.new
 if(by('chatInfoBtn'))by('chatInfoBtn').hidden=true
 by('strip').hidden=true;by('strip').textContent=''
 by('syncWarn').hidden=true
 by('messages').textContent=''
 by('desktopBanner').hidden=true
 by('composerWrap').hidden=false
 by('message').placeholder=s.new?'输入第一条消息，开启实时流式对话…':'发消息到这条会话…'
 by('liveBadge').hidden=true
 renderContextJumpBanner(s)
 syncComposerFromDraft(s,{restoreSelection:false})
 if(s.new)renderNewFormSubmissions(s)
 updateParamPills(s)
 updateSyncWarn(s)
 updateChatPendingBanner()
 paintState(s)
 call('setActiveChat',{host:s.d.host,threadId:s.r.id||'',kind:s.r.kind||''}).catch(()=>{})
 if(s.d.online&&s.d.control&&s.r.direct!==false&&harnessMeta(s.r.kind,s.d).supportsModels!==false){
  ensureModels(s,false).then(models=>{
   if(s!==selected||!models?.length)return
   const def=models.find(m=>m.default)
   s.defaultLevels=def?.levels||[]
   updateParamPills(s)
  })
 }
}

function openChat(d,r,opts={}){
 closeComposerSuggest()
 if(view==='chat'&&selected){
  flushReadingPositionBeforeLeave(selected)
  saveChatDraft(selected)
 }
 readingStore?.cancelLocate('open_chat')
 const draft=draftMgr.openThread({host:d.host,pairId:d.pairId||'',kind:r.kind||'',threadId:r.id})
 if(typeof opts.carryDraft==='string'){
  draftMgr.edit(draft.draftId,{text:opts.carryDraft,selStart:opts.carryDraft.length,selEnd:opts.carryDraft.length})
 }
 const locateReq=opts.locateMessageId?{messageId:String(opts.locateMessageId),snippet:String(opts.locateSnippet||''),time:Number(opts.locateTime)||0}:null
 const resumeEntry=!locateReq&&opts.resumeReading&&readingMod?opts.resumeReading:null
 const s={
  d,r,draftId:draft.draftId,modelObj:null,effort:'',defaultLevels:[],streaming:false,live:null,
  kindUnconfirmed:!!r._kindUnconfirmed,branchParent:opts.branchParent||null,
  contextWindow:null,locateFallback:null,unreadNewCount:0,
  locateRequest:locateReq,
  locateSeq:0,
  readingResumeRequest:resumeEntry,
  readingResumePending:!!resumeEntry,
  readingLocateTicket:null,
  readingJump:null,
  readingFallback:null,
  userInteractSeq:0,
  userScrollIntent:false,
  hasUnsampledUserScroll:false,
  programmaticScrollDepth:0
 }
 prepareChat(s)
 if(resumeEntry&&readingStore){
  s.readingLocateTicket=readingStore.beginLocate({
   viewId:s.viewId,
   scope:{host:d.host,pairId:d.pairId||'',kind:r.kind||'',threadId:r.id,projectId:r.projectId||'',rootId:r.rootId||''},
   entry:resumeEntry,
   netEpoch:netVerify.currentEpoch(),
   interactSeq:s.userInteractSeq
  })
 }
 poll(true)
 hydrateThreadNativeQueue(s)
}

const workspaceChoices=new Map()
const workspaceKey=s=>JSON.stringify([s.d.host,s.r.kind])
function availableKinds(d){
 if(!d?.online||!d.control||d.compose===false)return []
 return deviceHarnesses(d).filter(h=>!d.fail?.includes(h.id))
}
function startNewChat(pref={}){
 if(!devices.length){show('connect');return}
 const host=pref.host||machineFilter,kind=pref.kind??(pref.host?'':filter)
 const candidates=devices.filter(d=>(!host||d.host===host)&&availableKinds(d).some(h=>!kind||h.id===kind))
 if(!candidates.length){notice('没有支持该工具的在线可写电脑，请检查设备或筛选条件');return}
 const choose=d=>{
  closeSheet()
  openNewForm(d,kind||availableKinds(d)[0]?.id,pref.projectId||'')
 }
 if(candidates.length===1){choose(candidates[0]);return}
 openSheet({title:'选择执行电脑',renderItems(box){
  box.textContent=''
  for(const d of candidates){
   const b=el('button','sheetOption',d.name)
   b.onclick=()=>choose(d)
   box.append(b)
  }
 }})
}
by('plus').onclick=()=>startNewChat()

async function openNewForm(d,kind,preferredProjectId='',opts={}){
 closeComposerSuggest()
 if(view==='chat'&&selected){
  flushReadingPositionBeforeLeave(selected)
  saveChatDraft(selected)
 }
 readingStore?.cancelLocate('open_new')
 const chosenKind=kind
 const rememberedPid=opts.forceNew?'':(preferredProjectId||workspaceChoices.get(JSON.stringify([d.host,chosenKind]))||'')
 // S1 + S2 (0.7.7): ALWAYS allocate a unique non-empty formId; when no project remembered and !forceNew,
 // automatically restore an existing non-empty unbound draft (text + selection + attachments) in this scope!
 const initDraft=rememberedPid
  ?draftMgr.openProject({host:d.host,pairId:d.pairId||'',kind:chosenKind,projectId:rememberedPid})
  :draftMgr.openNewForm({host:d.host,pairId:d.pairId||'',kind:chosenKind,forceNew:!!opts.forceNew})
 if(opts.handoffQuote){
  draftMgr.addQuote(initDraft.draftId,opts.handoffQuote)
 }
 const s={
  new:true,d,r:{kind:chosenKind,direct:true},
  draftId:initDraft.draftId,formId:initDraft.formId,
  loading:true,projects:[],project:null,modelObj:null,effort:'',defaultLevels:[]
 }
 prepareChat(s)
 if(initDraft.restored||opts.handoffQuote){
  syncComposerFromDraft(s,{restoreSelection:!!initDraft.restored})
 }
 renderDeviceCards(s)
 renderKindCards(s)
 by('projectName').textContent='正在读取工作区…'
 by('projectHint').textContent=''
 s.error=!d.online?'offline':!d.control?'readonly':!availableKinds(d).some(h=>h.id===chosenKind)?'unavailable':''
 paintState(s)
 if(s.error){s.loading=false;by('projectName').textContent='请在此电脑上重新选择可用工具';paintState(s);return}
 const v=await call('options',{host:d.host,kind:chosenKind,part:'projects'})
 if(s!==selected)return
 s.loading=false
 s.error=v.error||(!v.projects?.length?'project':'')
 s.projects=v.projects||[]
 const wanted=opts.forceNew?'':(preferredProjectId||workspaceChoices.get(workspaceKey(s)))
 const autoProj=s.projects.find(p=>p.id===wanted)||(!wanted&&!opts.forceNew&&s.projects.length===1?s.projects[0]:null)
 if(autoProj){
  // Use the EXACT SAME migration/conflict path as manual project selection!
  applyProjectSelection(s,autoProj,{fromAuto:true})
 }else{
  updateProjectCard(s)
  renderDraftBackupBar(s)
  paintState(s)
 }
}

function renderDeviceCards(s){
 const box=by('deviceCards');box.textContent=''
 const current=el('button','selectChip on currentDevice')
 current.type='button'
 current.append(el('span','',s.d.name))
 const hasChoices=devices.length>1
 current.disabled=!hasChoices
 if(hasChoices)current.append(el('span','switchHint','切换'))
 current.setAttribute('aria-expanded','false')
 current.onclick=()=>{
  const expand=current.getAttribute('aria-expanded')!=='true'
  current.setAttribute('aria-expanded',String(expand))
  current.lastElementChild.textContent=expand?'收起':'切换'
  for(const choice of box.querySelectorAll('.deviceChoice'))choice.hidden=!expand
 }
 box.append(current)
 for(const d of devices){
  if(d.host===s.d.host)continue
  const b=el('button','selectChip deviceChoice');b.hidden=true
  b.type='button'
  b.append(el('span','dot '+(d.online?'live':''),d.name))
  b.disabled=!availableKinds(d).length
  b.onclick=()=>{if(d.host!==s.d.host)openNewForm(d,availableKinds(d).some(h=>h.id===s.r.kind)?s.r.kind:availableKinds(d)[0]?.id)}
  box.append(b)
 }
}
function renderKindCards(s){
 const box=by('kindCards');box.textContent=''
 const list=availableKinds(s.d)
 for(const h of list){
  const on=s.r.kind===h.id
  const b=el('button','kindCard'+(on?' on':''))
  b.type='button'
  if(on){b.style.borderColor=h.color;b.style.backgroundColor=h.bg}
  b.append(badge(h.id,s.d),el('strong','',h.name),el('small','',h.desc||'直连会话'))
  b.onclick=()=>{if(h.id!==s.r.kind)openNewForm(s.d,h.id)}
  box.append(b)
 }
}
function updateProjectCard(s){
 if(s.project){
  by('projectName').textContent=s.project.name
  by('projectHint').textContent=s.project.hint?`位于 ${s.project.hint} 目录`:'电脑本地工作区'
 }else{
  by('projectName').textContent=s.projects.length?'请选择工作区':'暂无可用工作区'
  by('projectHint').textContent=''
 }
}
by('projectPick').onclick=()=>{
 const s=selected
 if(!s||!s.new||!s.projects?.length||s.streaming)return
 openSheet({
  title:'选择工作区目录',
  searchable:s.projects.length>6,
  renderItems(box,q){
   box.textContent=''
   for(const p of s.projects){
    if(q&&!(p.name+' '+(p.hint||'')).toLowerCase().includes(q))continue
    const on=s.project?.id===p.id
    const b=el('button','sheetOption'+(on?' on':''))
    const cp=el('div','sheetOptCopy')
    cp.append(el('span','sheetOptName',p.name),el('span','sheetOptSub',p.hint?`上级目录：${p.hint}`:'本地目录'))
    const ck=el('div','sheetCheck');if(on)ck.append(icon('check'))
    b.append(cp,ck)
    b.onclick=()=>{
     closeSheet()
     if(s.project?.id!==p.id){
      applyProjectSelection(s,p,{fromAuto:false})
     }else{
      paintState(s)
     }
    }
    box.append(b)
   }
  }
 })
}

// === RENDER MESSAGES & LIVE STREAMING ===
function thinkPreviewSnippet(text){
 const lines=String(text||'').trim().split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
 const pick=lines.length?lines[lines.length-1]:''
 return pick.length>90?pick.slice(0,90)+'…':pick
}
function buildThinkBox(thinkingText,isStreaming,defaultOpen=false){
 const box=el('div','thinkBox'+(isStreaming?' streaming':'')+(defaultOpen?' open':''))
 const btn=el('button','thinkToggle');btn.type='button'
 const left=el('div','thinkToggleLeft')
 const titleEl=el('span','thinkTitle',isStreaming?'正在思考…':'思考过程')
 const previewEl=el('span','thinkPreview',thinkPreviewSnippet(thinkingText))
 left.append(el('span','thinkDot'),titleEl,previewEl)
 const arr=icon('chevron');arr.classList.add('thinkToggleArrow')
 btn.append(left,arr)
 const body=el('div','thinkBody',thinkingText)
 body.hidden=!defaultOpen
 btn.onclick=()=>{const open=box.classList.toggle('open');body.hidden=!open}
 box.append(btn,body)
 return {box,titleEl,previewEl,bodyEl:body}
}

function latestRunningTool(s){
 const last=s?.history?.messages?.at(-1)
 if(!last||last.role!=='assistant'||!Array.isArray(last.tools))return null
 return last.tools.filter(t=>t&&t.running).at(-1)||null
}

// Use a monotonic local timeline for timers, even if phone and PC clocks disagree.
function toolNow(){return performance.timeOrigin+performance.now()}

function buildToolCard(t,s=null,keyHint=''){
 const running=!!t.running
 const incomplete=!running&&!!t.incomplete
 let startedAt=0
 const timed=running&&!t.timingUnknown
 if(timed){
  if(Number(t.startedAt)>0){
   startedAt=Number(t.startedAt)+(keyHint.startsWith('h:')?s?.toolClockOffset||0:0)
  }else{
   const k=keyHint||`${t.toolId||''}|${t.name||''}|${t.detail||''}`
   if(s){
    s._toolSeenAt=s._toolSeenAt||new Map()
    if(!s._toolSeenAt.has(k))s._toolSeenAt.set(k,toolNow())
    startedAt=s._toolSeenAt.get(k)
   }else startedAt=toolNow()
  }
 }
 const elapsed=timed?Math.max(0,toolNow()-startedAt):(t.durationMs||0)
 const slow=running&&elapsed>=30000
 const cls='toolCard'+(running?(slow?' running slow':' running'):incomplete?' incomplete':(t.ok===false?' err':''))
 const card=el('button',cls);card.type='button'
 const row=el('div','toolRow')
 const ic=el('span','toolIcon',running?'•':incomplete?'!':(t.ok===false?'✕':'✓'))
 const nm=el('span','toolName',t.name||'tool')
 const dt=el('span','toolDetail',t.detail||'')
 const durTxt=running?(timed?fmtDur(elapsed):'执行中'):incomplete?'未完成':(elapsed>0?fmtDur(elapsed):'完成')
 const dur=el('span','toolDur',durTxt)
 if(timed)dur.dataset.startedAt=String(startedAt)
 row.append(ic,nm,dt,dur);card.append(row)
 const live=keyHint.startsWith('live:')
 const owner=live?s?.live:s
 const key=live&&t.toolId?'call:'+t.toolId:keyHint
 const expanded=owner?(owner.expandedTools??=new Set()):new Set()
 function expand(open){
  card.classList.toggle('expanded',open)
  card.setAttribute('aria-expanded',String(open))
 }
 // Consume each live selection once, then use the history message key on refresh.
 if(!live&&t.toolId&&s?.carryTools?.get(t.toolId)===t.name&&!s.contextWindow){
  expanded.add(key)
  s.carryTools.delete(t.toolId)
 }
 expand(expanded.has(key))
 card.onclick=()=>{
  if(expanded.has(key))expanded.delete(key)
  else expanded.add(key)
  expand(expanded.has(key))
 }
 return card
}

function renderToolsInto(container,tools,s=null,prefix=''){
 container.textContent=''
 if(!tools?.length){container.hidden=true;return}
 container.hidden=false
 for(let idx=0;idx<tools.length;idx++)container.append(buildToolCard(tools[idx],s,`${prefix}:${idx}:${tools[idx].name||''}`))
}

function currentSubScope(s){
 if(!s)return null
 return s.new
  ?{host:s.d.host,pairId:s.d.pairId||'',kind:s.r.kind,formId:s.formId||'',projectId:s.project?.id||''}
  :{host:s.d.host,pairId:s.d.pairId||'',kind:s.r.kind,threadId:s.r.id||''}
}

const dismissedTaskFailureIds=new Set()

function isModelLikeFailure(errCode,errDetail){
 if(errCode==='model')return true
 const low=String(errDetail||'').toLowerCase()
 return low.includes('model_not_found')||low.includes('model not found')||low.includes('invalid model')||low.includes('unknown model')||(low.includes('does not exist')&&low.includes('model'))
}

function formatRunFailureSummary(errCode,errDetail){
 if(isModelLikeFailure(errCode,errDetail))return '所选模型不可用，请核对后重试'
 if(errCode&&errors[errCode])return errors[errCode]
 if(errDetail)return String(errDetail).slice(0,120)
 return '电脑端执行失败，请查看详情'
}

function addModelRecovery(card,acts,s,failedModel=''){
 const hint=el('div','subHint modelRecoveryHint')
 const sw=el('button','subBtn primary modelRecovery','切换模型')
 sw.type='button'
 sw.onclick=()=>{if(selected===s&&!sw.hidden)openModelPicker(failedModel,true)}
 card.append(hint)
 acts.append(sw)
}

function syncFailureControls(s){
 if(selected!==s)return
 const busy=!!(s.streaming||s.submitting||s.history?.busy)
 const pill=by('modelPill')
 const available=!busy&&!s.error&&s.history?.control!==false&&!pill.hidden&&!pill.disabled&&!by('paramBar').hidden&&s.d.online&&!s.d.authError
 for(const sw of document.querySelectorAll('.modelRecovery')){
  sw.hidden=!available
  sw.disabled=!available
  const hint=sw.closest('.subCard').querySelector('.modelRecoveryHint')
  hint.textContent=available?'可切换模型，核对后再重试。':busy?'当前任务结束后可再处理这条记录。':'请检查电脑连接、权限和可用模型。'
 }
 for(const btn of document.querySelectorAll('.retryCompleted')){
  btn.disabled=busy||!!s.aborting||!!s.compacting||!!s.error||!s.d.control||!s.d.online||!!s.d.authError||!!s.d.connUncertain||s.history?.control===false
 }
}

function pastFailure(s,sub,content){
 const box=el('details','pastFailure')
 const reason=isModelLikeFailure(sub.error,sub.errorDetail)?'模型不可用':'执行失败'
 const label=el('summary','pastSummary')
 label.append(el('span','',reason),el('span','pastPreview',String(sub.rawUserText||sub.text||'').replace(/\s+/g,' ').slice(0,80)),icon('chevron'))
 const expanded=s.expandedFailures??=new Set()
 box.open=expanded.has(sub.submissionId)
 box.ontoggle=()=>{
  if(!box.isConnected)return
  if(box.open)expanded.add(sub.submissionId)
  else expanded.delete(sub.submissionId)
 }
 box.append(label,content)
 return box
}

function buildSubmissionElement(sub,s,opts={}){
 const wrap=el('div','msgWrap userWrap')
 const attNames=(sub.attachments||[]).map(a=>a.name).filter(Boolean)
 const bodyTxt=attNames.length?`${sub.text}\n\n[附件: ${attNames.join(', ')}]`:sub.text
 if(!opts.skipUserBubble){
  wrap.append(el('div','userBubble',bodyTxt))
 }

 const isAcceptedFailed=sub.status==='accepted'&&(sub.taskStatus==='failed'||sub.taskStatus==='error')
 const isAcceptedAborted=sub.status==='accepted'&&sub.taskStatus==='aborted'
 const isAcceptedVerify=sub.status==='accepted'&&sub.taskStatus==='verify'
 const isAcceptedRunning=sub.status==='accepted'&&(sub.taskStatus==='running'||sub.taskStatus==='queued'||sub.taskStatus==='waiting_input')
 const cardCls=isAcceptedFailed?'failed':isAcceptedAborted?'aborted':isAcceptedVerify?'verify':isAcceptedRunning?'sending':sub.status
 const card=el('div','subCard '+cardCls)
 card.dataset.subId=sub.submissionId
 card.dataset.reqId=sub.clientRequestId
 const stMap={
  sending:'发送中…',
  checking:'核对回执中…',
  accepted:'已接收',
  rejected:`未发送（${errors[sub.error]||sub.error||'被电脑拒绝'}）`,
  verify:'待核实（结果未确认）'
 }
 let statusLabel=stMap[sub.status]||sub.status
 if(isAcceptedFailed){
  const reasonLabel=isModelLikeFailure(sub.error,sub.errorDetail)?'模型不可用':(errors[sub.error]||sub.error||'电脑端报错')
  statusLabel=`执行失败（${reasonLabel}）`
 }else if(isAcceptedAborted){
  statusLabel='已中止'
 }else if(isAcceptedVerify){
  statusLabel='结果待核实（请查看原会话）'
 }else if(isAcceptedRunning){
  statusLabel=sub.taskStatus==='waiting_input'?'等待你确认':'执行中…'
 }
 const head=el('div','subHead')
 head.append(el('span','subStatus',statusLabel),el('span','subMeta',`编号 ${sub.clientRequestId.slice(0,8)}`))
 card.append(head)
 if(sub.errorDetail){
  card.append(el('div','subMeta',String(sub.errorDetail).slice(0,320)))
 }

 if(isAcceptedVerify)card.append(el('div','subHint','原任务可能仍在执行。请核对回执和原会话，避免重复执行。'))
 const acts=el('div','subActions')
 if(sub.status==='checking'||sub.status==='verify'||isAcceptedVerify){
  const chk=el('button','subBtn primary','核对回执');chk.type='button'
  chk.onclick=()=>checkSubmissionNow(sub.submissionId)
  acts.append(chk)
 }
 // D3 (0.7.9): Always expose direct access to non-empty follow-up draft B without requiring resend of A!
 const bDraft=sub.op==='create'&&sub.followUpDraftId?draftMgr.get(sub.followUpDraftId):null
 const hasFollowUp=!!(bDraft&&draftMgr.isNonEmptyDraft(bDraft))
 if(hasFollowUp){
  const viewFu=el('button','subBtn','查看追问');viewFu.type='button'
  viewFu.onclick=()=>openFollowUpDraftSheet(s,sub)
  acts.append(viewFu)
 }
 if(isAcceptedFailed||isAcceptedAborted||isAcceptedVerify){
  if(isAcceptedFailed&&isModelLikeFailure(sub.error,sub.errorDetail))addModelRecovery(card,acts,s,sub.model)
  if(!isAcceptedVerify){
   const asNew=el('button','subBtn retryCompleted',isAcceptedFailed?'作为新消息重试':'作为新消息发送')
   asNew.type='button'
   asNew.onclick=()=>{
    const unbound=sub.op==='create'&&!sub.boundThreadId
    const model=s.modelObj?.name||s.modelObj?.id||'客户端默认模型'
    const action=unbound?'尚未绑定会话。确认后将再次请求新建会话':'将在当前会话中再次发送原消息'
    ask(unbound?'再建一条会话？':'作为新消息重试？',
     action+'，使用'+model+'。此前的操作可能已经部分完成，请先核对结果。',
     '确认发送',()=>sendSubmissionAsNew(sub.submissionId,{origin:s,expected:sub}))
   }
   acts.append(asNew)
  }
  const viewOrig=el('button','subBtn','查看原文');viewOrig.type='button'
  viewOrig.onclick=()=>openSheet({
   title:`原提交内容（${sub.clientRequestId.slice(0,8)}）`,
   renderItems(box){
    box.textContent=''
    box.append(el('pre','interCode',sub.text))
    if(sub.errorDetail)box.append(el('div','interNote','报错详情：'+sub.errorDetail))
    if(attNames.length)box.append(el('div','interNote','附件：'+attNames.join('、')))
   }
  })
  const cp=el('button','subBtn','复制');cp.type='button'
  cp.onclick=async()=>{await call('copy',{text:sub.text});notice('已复制原文')}
  const rm=el('button','subBtn','移除');rm.type='button'
  rm.onclick=()=>{
   msgQueue.dismiss(sub.submissionId)
   if(sub.taskId)dismissedTaskFailureIds.add(`${sub.host}|${sub.taskId}`)
   if(selected){renderMessages(selected);paintState(selected)}
  }
  acts.append(viewOrig,cp,rm)
 }
 if(sub.status==='rejected'||sub.status==='verify'){
  if(sub.error!=='changed'){
   const ret=el('button','subBtn primary','重试原请求');ret.type='button'
   ret.onclick=()=>retrySubmissionExact(sub.submissionId,{continueView:true})
   acts.append(ret)
   if(sub.op==='create'){
    const bgRet=el('button','subBtn','仅后台重试');bgRet.type='button'
    bgRet.onclick=()=>retrySubmissionExact(sub.submissionId,{continueView:false})
    acts.append(bgRet)
   }
  }
  const asNew=el('button','subBtn','作为新消息发送');asNew.type='button'
  asNew.onclick=()=>ask(
   '作为新消息发送？',
   '将生成新的请求编号发送（可能与原请求重复执行），原提交记录仍会保留以供核对。',
   '确认发送新消息',
   ()=>sendSubmissionAsNew(sub.submissionId)
  )
  const viewOrig=el('button','subBtn','查看原文');viewOrig.type='button'
  viewOrig.onclick=()=>openSheet({
   title:`原提交内容（${sub.clientRequestId.slice(0,8)}）`,
   renderItems(box){
    box.textContent=''
    box.append(el('pre','interCode',sub.text))
    if(attNames.length)box.append(el('div','interNote','附件：'+attNames.join('、')))
   }
  })
  const cp=el('button','subBtn','复制');cp.type='button'
  cp.onclick=async()=>{await call('copy',{text:sub.text});notice('已复制原文')}
  const rm=el('button','subBtn','移除');rm.type='button'
  rm.onclick=()=>{
   const doDismiss=()=>{
    if(sub.op==='create'&&sub.followUpDraftId){
     const rel=draftMgr.releaseAwaitingBind(sub.followUpDraftId)
     if(rel.outcome==='restored'&&selected&&selected.new&&selected.project?.id===sub.projectId&&!by('message').value.trim()){
      bindViewToDraft(selected,rel.draft,{restoreSelection:false})
     }
    }
    msgQueue.dismiss(sub.submissionId)
    call('clearPendingOp',{host:sub.host,clientRequestId:sub.clientRequestId}).catch(()=>{})
    localVerifyOps.delete(sub.host+'|'+sub.clientRequestId)
    if(selected){renderDraftBackupBar(selected);paintState(selected)}
   }
   if(hasFollowUp){
    ask(
     '移除原提交记录？',
     '将保留你刚才编写的追问草稿（默认保留在当前项目或原草稿备份中），仅移除这条失败卡片。',
     '保留追问并移除卡片',
     doDismiss
    )
   }else{
    doDismiss()
   }
  }
  acts.append(asNew,viewOrig,cp,rm)
 }
 if(acts.childElementCount)card.append(acts)
 wrap.append(card)
 return wrap
}

function renderNewFormSubmissions(s){
 const hostBox=by('newForm')
 if(!hostBox)return
 let box=hostBox.querySelector('.newSubBox')
 const scope=currentSubScope(s)
 const subs=s?.new&&scope?msgQueue.listForScope({...scope,includeRestoredForProject:true}).filter(x=>x.status!=='accepted'||['failed','error','verify','aborted'].includes(x.taskStatus)):[]
 if(!subs.length){if(box)box.remove();return}
 if(!box){box=el('div','newSubBox');hostBox.append(box)}
 box.textContent=''
 for(const sub of subs)box.append(buildSubmissionElement(sub,s))
 syncFailureControls(s)
}

function highlightMessageInView(messageId){
 const box=by('messages')
 if(!box||!messageId)return false
 const target=[...box.querySelectorAll('[data-msg-id]')].find(n=>n.dataset.msgId===messageId)
 if(!target)return false
 target.scrollIntoView({block:'center',behavior:'auto'})
 target.classList.remove('msgLocatePulse')
 void target.offsetWidth
 target.classList.add('msgLocatePulse')
 return true
}

async function resolveMessageLocate(s){
 if(!s||s!==selected||!s.locateRequest)return
 const req=s.locateRequest
 const mySeq=++s.locateSeq
 const loadedMsgs=s.history?.messages||[]
 // Strict exact messageId match ONLY — NEVER fall back to identical text of another message!
 if(loadedMsgs.some(m=>m&&m.id===req.messageId)){
  s.locateRequest=null
  s.contextWindow=null
  s.locateFallback=null
  renderContextJumpBanner(s)
  highlightMessageInView(req.messageId)
  updateScrollBottomBtn()
  return
 }
 // Hit is outside recent 100 messages -> fetch on-demand context window via independent /history/context route!
 const res=await call('historyContext',{host:s.d.host,id:s.r.id,messageId:req.messageId,beforeCount:20,afterCount:20}).catch(()=>({error:'offline'}))
 if(s!==selected||s.locateSeq!==mySeq)return
 s.locateRequest=null
 if(res&&!res.error&&res.found&&Array.isArray(res.messages)&&res.messages.length){
  s.contextWindow={
   messageId:req.messageId,
   anchorIndex:Number(res.anchorIndex)||0,
   windowStart:Number(res.windowStart)||0,
   windowEnd:Number(res.windowEnd)||res.messages.length,
   totalMessages:Number(res.totalMessages)||res.messages.length,
   hasOlder:!!res.hasOlder,
   hasNewer:!!res.hasNewer,
   partial:!!res.partial,
   messages:res.messages
  }
  s.locateFallback=null
  renderContextJumpBanner(s)
  renderMessages(s,{preserveScroll:true})
  highlightMessageInView(req.messageId)
  updateScrollBottomBtn()
  return
 }
 // Failed locate: preserve hit snippet in banner, NEVER jump to another message with identical text!
 s.contextWindow=null
 s.locateFallback={
  messageId:req.messageId,
  snippet:req.snippet,
  reason:res?.reason||res?.error||(s.history?.partial?'partial_history':'anchor_not_found')
 }
 renderContextJumpBanner(s)
}

function handleReadingLocateUnavailable(s,entry,reason){
 if(!s||s!==selected)return
 s.readingResumeRequest=null
 s.readingResumePending=false
 s.readingJump=null
 s.contextWindow=null
 s.readingFallback={reason:String(reason||'anchor_not_found')}
 const scope=currentReadingScope(s)
 if(scope&&entry&&readingStore?.get(scope)?.ref===entry.ref){
  readingStore.clearScope(scope)
  scheduleWorkUpdate()
 }
 if(s.readingLocateTicket)readingStore?.finishLocate(s.readingLocateTicket)
 s.readingLocateTicket=null
 renderContextJumpBanner(s)
 renderMessages(s,{forceStick:true})
}

function applyReadingParagraphPosition(s,msgIndex,entry,ticket,{partialWindow=false}={}){
 if(!readingStore||!readingMod||!s||s!==selected)return
 const checkValid=()=>readingStore.validateLocate(ticket,{
  currentViewId:selected?.viewId||0,
  selectedScope:currentReadingScope(selected),
  device:s.d,
  netEpoch:netVerify.currentEpoch(),
  interactSeq:selected?.userInteractSeq||0
 }).ok
 const positionOnce=pulse=>{
  if(!checkValid())return null
  const box=by('messages')
  if(!box)return null
  const wraps=[...box.querySelectorAll('.msgWrap')]
  let targetWrap=wraps[msgIndex]
  if(!targetWrap||targetWrap.dataset.readRef!==entry.ref){
   targetWrap=wraps.find(w=>w.dataset.readRef===entry.ref)||null
  }
  if(!targetWrap)return null
  let degradedToMessage=false,targetY=0,highlightEl=targetWrap
  if(Number.isInteger(entry.blockIndex)&&entry.blockIndex>=0){
   const md=targetWrap.querySelector('.md')
   const blk=(entry.rendererVersion===readingMod.RENDERER_VERSION&&md)
    ?md.querySelector(`[data-read-block="${entry.blockIndex}"]`)
    :null
   if(blk){
    targetY=measureBlockTargetY(blk,entry)
    highlightEl=blk
   }else{
    degradedToMessage=true
    targetY=targetWrap.getBoundingClientRect().top
   }
  }else{
   targetY=targetWrap.getBoundingClientRect().top
  }
  const boxRect=box.getBoundingClientRect()
  const desiredY=boxRect.top+box.clientHeight*readingMod.THRESHOLDS.refLineRatio
  const maxScroll=Math.max(0,box.scrollHeight-box.clientHeight)
  const delta=targetY-desiredY
  const nextTop=Math.max(0,Math.min(maxScroll,box.scrollTop+delta))
  withProgrammaticScroll(s,()=>{box.scrollTop=nextTop})
  if(pulse&&highlightEl){
   highlightEl.classList.remove('msgLocatePulse')
   void highlightEl.offsetWidth
   highlightEl.classList.add('msgLocatePulse')
  }
  return {degradedToMessage,delta,nextTop}
 }
 requestAnimationFrame(()=>{
  const first=positionOnce(true)
  if(!first)return
  s.readingJump={active:true,partialWindow,degradedToMessage:first.degradedToMessage}
  s.readingFallback=null
  renderContextJumpBanner(s)
  updateScrollBottomBtn()
  if(s.readingCompTimer){clearTimeout(s.readingCompTimer);s.readingCompTimer=null}
  s.readingCompTimer=setTimeout(()=>{
   s.readingCompTimer=null
   if(!checkValid())return
   const box=by('messages')
   if(!box)return
   const wraps=[...box.querySelectorAll('.msgWrap')]
   let targetWrap=wraps[msgIndex]
   if(!targetWrap||targetWrap.dataset.readRef!==entry.ref){
    targetWrap=wraps.find(w=>w.dataset.readRef===entry.ref)||null
   }
   if(!targetWrap){readingStore.finishLocate(ticket);return}
   const md=targetWrap.querySelector('.md')
   const blk=(Number.isInteger(entry.blockIndex)&&entry.blockIndex>=0&&entry.rendererVersion===readingMod.RENDERER_VERSION&&md)
    ?md.querySelector(`[data-read-block="${entry.blockIndex}"]`):null
   const curY=blk?measureBlockTargetY(blk,entry):targetWrap.getBoundingClientRect().top
   const desiredY=box.getBoundingClientRect().top+box.clientHeight*readingMod.THRESHOLDS.refLineRatio
   if(Math.abs(curY-desiredY)>12){
    const maxScroll=Math.max(0,box.scrollHeight-box.clientHeight)
    const nextTop=Math.max(0,Math.min(maxScroll,box.scrollTop+(curY-desiredY)))
    withProgrammaticScroll(s,()=>{box.scrollTop=nextTop})
    updateScrollBottomBtn()
   }
   readingStore.finishLocate(ticket)
  },120)
 })
}

async function resolveReadingLocate(s){
 if(!readingStore||!readingMod||!s||s!==selected||!s.readingResumeRequest)return
 const entry=s.readingResumeRequest
 const ticket=s.readingLocateTicket
 const validNow=()=>readingStore.validateLocate(ticket,{
  currentViewId:selected?.viewId||0,
  selectedScope:currentReadingScope(selected),
  device:s.d,
  netEpoch:netVerify.currentEpoch(),
  interactSeq:selected?.userInteractSeq||0
 })
 if(!validNow().ok){s.readingResumeRequest=null;s.readingResumePending=false;return}
 // Claim the resume request immediately so concurrent poll() / refresh cannot issue duplicate /history/context calls
 s.readingResumeRequest=null
 if(!deviceSupportsReading(s.d)){
  handleReadingLocateUnavailable(s,entry,'unsupported')
  return
 }
 const anchors=Array.isArray(s.history?.readingV1?.anchors)?s.history.readingV1.anchors:[]
 const localHits=anchors.filter(a=>a&&a.ref===entry.ref&&Number.isInteger(a.index)&&a.index>=0&&a.index<(s.history?.messages?.length||0))
 if(localHits.length===1){
  const hadCtx=!!s.contextWindow
  s.readingResumeRequest=null
  s.readingResumePending=false
  s.contextWindow=null
  s.locateFallback=null
  if(hadCtx)renderMessages(s,{preserveScroll:true})
  applyReadingParagraphPosition(s,localHits[0].index,entry,ticket,{partialWindow:false})
  return
 }
 if(localHits.length>1){
  handleReadingLocateUnavailable(s,entry,'ambiguous_anchor')
  return
 }
 if(entry.mode!=='stable'){
  handleReadingLocateUnavailable(s,entry,'window_changed')
  return
 }
 // Cross-window lookup: at most ONE logical historyContext call per reading resume!
 const res=await call('historyContext',{
  host:s.d.host,
  id:s.r.id,
  readingRef:entry.ref,
  beforeCount:20,
  afterCount:20
 }).catch(()=>({error:'offline'}))
 if(!validNow().ok){
  if(s===selected){s.readingResumeRequest=null;s.readingResumePending=false}
  return
 }
 if(res&&!res.error&&res.found&&Array.isArray(res.messages)&&res.messages.length){
  const localIdx=Number(res.anchorIndex)-Number(res.windowStart)
  const wAnchors=Array.isArray(res.readingV1?.anchors)?res.readingV1.anchors:[]
  const exactHits=wAnchors.filter(a=>a&&a.ref===entry.ref&&a.index===localIdx)
  if(Number.isInteger(localIdx)&&localIdx>=0&&localIdx<res.messages.length&&exactHits.length===1){
   s.readingResumeRequest=null
   s.readingResumePending=false
   s.locateFallback=null
   // Preserve s.history.revision untouched — historical context never overrides latest revision!
   s.contextWindow={
    messageId:res.messages[localIdx]?.id||'',
    readingRef:entry.ref,
    anchorIndex:Number(res.anchorIndex)||0,
    localAnchorIndex:localIdx,
    windowStart:Number(res.windowStart)||0,
    windowEnd:Number(res.windowEnd)||res.messages.length,
    totalMessages:Number(res.totalMessages)||res.messages.length,
    hasOlder:!!res.hasOlder,
    hasNewer:!!res.hasNewer,
    partial:true,
    messages:res.messages,
    readingV1:res.readingV1
   }
   renderMessages(s,{preserveScroll:true})
   applyReadingParagraphPosition(s,localIdx,entry,ticket,{partialWindow:true})
   return
  }
 }
 handleReadingLocateUnavailable(s,entry,res?.reason||res?.error||'anchor_not_found')
}

function triggerReadingResumeInChat(s,entry){
 if(!s||s!==selected||s.new||!entry||!readingStore)return
 const scope=currentReadingScope(s)
 if(!scope||!workOnline(s.d))return
 s.readingResumeRequest=entry
 s.readingResumePending=true
 s.readingFallback=null
 s.locateRequest=null
 s.locateFallback=null
 s.readingLocateTicket=readingStore.beginLocate({
  viewId:s.viewId,
  scope,
  entry,
  netEpoch:netVerify.currentEpoch(),
  interactSeq:s.userInteractSeq||0
 })
 if(s.history&&Array.isArray(s.history.messages)){
  resolveReadingLocate(s).catch(()=>{})
 }else{
  poll(true)
 }
}

function renderMessages(s,opts={}){
 const box=by('messages')
 const distBefore=box.scrollHeight-box.scrollTop-box.clientHeight
 const suppressStick=!!(opts.preserveScroll||s.contextWindow||s.readingResumePending||s.readingJump?.active)
 const stick=opts.forceStick?true:(suppressStick?false:(distBefore<120||!s.renderedOnce))
 const prevScroll=box.scrollTop
 box.textContent=''
 const msgs=s.contextWindow?.messages||s.history?.messages||[]
 const anchorList=s.contextWindow
  ?(Array.isArray(s.contextWindow.readingV1?.anchors)?s.contextWindow.readingV1.anchors:[])
  :(Array.isArray(s.history?.readingV1?.anchors)?s.history.readingV1.anchors:[])
 const anchorByIndex=new Map()
 for(const a of anchorList){
  if(a&&Number.isInteger(a.index)&&a.ref&&a.mode)anchorByIndex.set(a.index,a)
 }
 const desktopBusy=!s.contextWindow&&!s.live&&!s.streaming&&!!s.history?.busy
 const runTool=desktopBusy?latestRunningTool(s):null
 for(let i=0;i<msgs.length;i++){
  const m=msgs[i]
  const wrap=el('div','msgWrap'+(m.role==='user'?' userWrap':''))
  if(m.id)wrap.dataset.msgId=String(m.id)
  const rAnchor=anchorByIndex.get(i)
  if(rAnchor&&m.text&&String(m.text).trim()){
   wrap.dataset.readRef=String(rAnchor.ref)
   wrap.dataset.readMode=String(rAnchor.mode)
  }
  if(m.role==='user'){
   wrap.append(el('div','userBubble',m.text))
  }else{
   const head=el('div','asstHead')
   head.append(badge(s.r.kind,s.d),el('span','asstName',harnessMeta(s.r.kind,s.d).name))
   if(desktopBusy&&i===msgs.length-1&&runTool){
    head.append(el('span','asstStatus',`正在执行 ${runTool.name}…`))
   }
   wrap.append(head)
   if(m.thinking)wrap.append(buildThinkBox(m.thinking,false,false).box)
   if(m.tools?.length){
    const tl=el('div','toolList');renderToolsInto(tl,m.tools,s,`h:${m.id||i}`)
    const hasPendingTool=m.tools.some(t=>t&&(t.running||t.incomplete))
    const canCollapseGroup=(!desktopBusy||i<msgs.length-1)&&!hasPendingTool&&m.tools.length>=4&&!!(m.text&&m.text.trim())
    if(canCollapseGroup){
     const groupKey=m.id||i
     const groups=s.toolGroups??=new Map()
     const gw=el('div','toolGroupWrap')
     const gt=el('button','toolGroupToggle');gt.type='button'
     const arr=icon('chevron');arr.classList.add('toolGroupArrow')
     const errCnt=m.tools.filter(t=>t&&t.ok===false).length
     const totalMs=m.tools.every(t=>t?.durationMs>0)?m.tools.reduce((acc,t)=>acc+t.durationMs,0):0
     const summaryTxt=`已执行 ${m.tools.length} 步工具调用`+(errCnt?`（${errCnt} 项异常）`:'')
     gt.append(arr,el('span','',summaryTxt),el('span','toolGroupMeta',totalMs>0?'累计 '+fmtDur(totalMs):''))
     const showGroup=open=>{
      gw.classList.toggle('collapsed',!open)
      gt.setAttribute('aria-expanded',String(open))
     }
     showGroup(groups.get(groupKey)??!!tl.querySelector('.toolCard.expanded'))
     gt.onclick=()=>{
      const open=gw.classList.contains('collapsed')
      groups.set(groupKey,open)
      showGroup(open)
     }
     gw.append(gt,tl)
     wrap.append(gw)
    }else{
     wrap.append(tl)
    }
   }
   if(m.text){const md=el('div','md');renderMarkdown(md,m.text,false,{annotateBlocks:true});wrap.append(md)}
  }
  if(m.text&&String(m.text).trim()){
   const acts=el('div','msgActionsBar')
   const copyBtn=el('button','msgActBtn','复制');copyBtn.type='button'
   copyBtn.onclick=async()=>{
    await call('copy',{text:String(m.text)}).catch(()=>{})
    notice('已复制消息正文')
   }
   const quoteBtn=el('button','msgActBtn','引用');quoteBtn.type='button'
   quoteBtn.onclick=async()=>{
    if(s.d.authError){notice('当前电脑授权已失效，无法引用');return}
    const q=buildMessageQuote(s.d,s.r,m,s.history,{targetSession:s})
    if(!q)return
    if(by('composerWrap')?.hidden||by('message').disabled){
     await call('copy',{text:window.AgentHubQuotes.formatQuoteBlock(q)}).catch(()=>{})
     notice('当前会话仅供查看，已复制引用片段')
     return
    }
    ensureActiveWritableDraft(s)
    draftMgr.addQuote(s.draftId,q)
    renderQuotes(s);paintState(s)
    by('message')?.focus()
    notice('已加入消息引用')
   }
   const moreBtn=el('button','msgActBtn','更多');moreBtn.type='button'
   moreBtn.onclick=()=>openMessageMoreSheet(s,m)
   acts.append(copyBtn,quoteBtn,moreBtn)
   const toggle=el('button','msgToggle','⋯')
   toggle.type='button'
   toggle.setAttribute('aria-label','消息操作')
   toggle.setAttribute('aria-expanded','false')
   acts.hidden=true
   toggle.onclick=()=>{
    acts.hidden=!acts.hidden
    toggle.setAttribute('aria-expanded',String(!acts.hidden))
    if(!acts.hidden)withProgrammaticScroll(s,()=>acts.scrollIntoView({block:'nearest'}))
   }
   if(m.role==='user'){
    const line=el('div','userMessageLine')
    line.append(toggle,wrap.firstElementChild)
    wrap.append(line)
   }else wrap.querySelector('.asstHead').append(toggle)
   wrap.append(acts)
  }
  box.append(wrap)
 }
 if(desktopBusy&&!runTool){
  const waitWrap=el('div','msgWrap liveWaitWrap')
  const head=el('div','asstHead')
  head.append(badge(s.r.kind,s.d),el('span','asstName',harnessMeta(s.r.kind,s.d).name))
  const statusText=s.history?.awaitingInput?'等待电脑端确认或输入…':'正在等待模型回复…'
  head.append(el('span','asstStatus'+(s.history?.awaitingInput?' warn':''),statusText))
  waitWrap.append(head)
  waitWrap.append(el('div','liveWaitHint',s.history?.awaitingInput?'电脑端正在等待确认或输入，完成后将自动同步':'电脑端正在思考或等待模型返回，自动同步中…'))
  box.append(waitWrap)
 }
 // P2 (0.7.5) + v0.12.1: Render pending / rejected / verify / failed-after-accepted submissions directly in stream!
 const subs=msgQueue.listForScope(currentSubScope(s))
 const lastUserInHistory=msgs.filter(m=>m.role==='user').at(-1)?.text||''
 const lastMsgInHistory=msgs.at(-1)||null
 const renderedTaskIds=new Set()
 const lastAccepted=subs.filter(sub=>sub.status==='accepted').at(-1)
 for(const sub of subs){
  const isAcceptedProblem=sub.status==='accepted'&&(sub.taskStatus==='failed'||sub.taskStatus==='error'||sub.taskStatus==='verify'||sub.taskStatus==='aborted')
  const alreadyInLastUser=!!(lastUserInHistory&&sub.text&&lastUserInHistory.includes(sub.text))
  if(sub.status==='accepted'&&!isAcceptedProblem&&(s.live||alreadyInLastUser))continue
  if(s.live&&sub.submissionId===s.live.submissionId)continue
  if(sub.taskId)renderedTaskIds.add(sub.taskId)
  const content=buildSubmissionElement(sub,s,{skipUserBubble:isAcceptedProblem&&alreadyInLastUser})
  // Use the current thread's timeline, never a search context or another device's clock.
  const failedAt=sub.taskStatusAuthoritative&&sub.taskUpdatedAt?sub.taskUpdatedAt:
   (sub.updatedAt||0)-(s.toolClockOffset||0)
  const newerMessage=failedAt>0&&Number(s.history?.messages?.at(-1)?.time)>failedAt
  const superseded=sub.status==='accepted'&&['failed','error'].includes(sub.taskStatus)&&
   (sub!==lastAccepted||s.live&&s.runId!==sub.taskId||desktopBusy||newerMessage)
  box.append(superseded?pastFailure(s,sub,content):content)
 }
 // v0.12.1: Even after app restart (when local msgQueue is empty), surface the latest server-recorded failure for this thread
 // if no newer run or assistant reply superseded it!
 if(!s.new&&!s.live&&!desktopBusy&&Array.isArray(s.d?.taskSync?.tasks)){
  const threadTasks=s.d.taskSync.tasks
   .filter(t=>t&&t.threadId===s.r.id)
   .sort((a,b)=>Math.max(b.updatedAt||0,b.finishedAt||0,b.startedAt||0)-Math.max(a.updatedAt||0,a.finishedAt||0,a.startedAt||0))
  const latestTk=threadTasks[0]||null
  const lastAsstAfterLatest=!!(lastMsgInHistory&&lastMsgInHistory.role==='assistant'&&(Number(lastMsgInHistory.time)||0)>=(latestTk?.startedAt||0))
  if(latestTk&&latestTk.status==='failed'&&!renderedTaskIds.has(latestTk.taskId)&&!dismissedTaskFailureIds.has(`${s.d.host}|${latestTk.taskId}`)&&!lastAsstAfterLatest){
   const wrap=el('div','msgWrap userWrap')
   const card=el('div','subCard failed')
   card.dataset.taskId=latestTk.taskId
   const head=el('div','subHead')
   const reasonLabel=isModelLikeFailure(latestTk.errorCode,latestTk.errorDetail)?'模型不可用':(errors[latestTk.errorCode]||latestTk.errorCode||'电脑端报错')
   head.append(
    el('span','subStatus',`最近一轮执行失败（${reasonLabel}）`),
    el('span','subMeta',latestTk.clientRequestId?`编号 ${String(latestTk.clientRequestId).slice(0,8)}`:`任务 ${String(latestTk.taskId||'').slice(0,8)}`)
   )
   card.append(head)
   if(latestTk.errorDetail)card.append(el('div','subMeta',String(latestTk.errorDetail).slice(0,320)))
   const acts=el('div','subActions')
   if(isModelLikeFailure(latestTk.errorCode,latestTk.errorDetail))addModelRecovery(card,acts,s,latestTk.modelConfirmed||latestTk.modelRequested)
   const rm=el('button','subBtn','知道了');rm.type='button'
   rm.onclick=()=>{
    dismissedTaskFailureIds.add(`${s.d.host}|${latestTk.taskId}`)
    if(selected)renderMessages(selected)
   }
   acts.append(rm)
   card.append(acts)
   wrap.append(card)
   box.append(wrap)
  }
 }
 if(s.partial){
  const part=el('div','msgWrap')
  part.append(el('span','asstStatus','未完成 · 已接收片段'))
  const md=el('div','md');renderMarkdown(md,s.partial,false)
  part.append(md);box.append(part)
 }
 if(s.live){
  if(s.live.userText){
   const uWrap=el('div','msgWrap userWrap')
   uWrap.append(el('div','userBubble',s.live.userText))
   box.append(uWrap)
  }
  const aWrap=el('div','msgWrap')
  const head=el('div','asstHead')
  head.append(badge(s.r.kind,s.d),el('span','asstName',harnessMeta(s.r.kind,s.d).name))
  const st=el('span','asstStatus',s.live.status||'正在生成…')
  head.classList.add('liveHead')
  head.append(st);aWrap.append(head)
  let thinkUI=null
  if(s.live.thinking){
   thinkUI=buildThinkBox(s.live.thinking,s.live.isThinking!==false,s.live.thinkOpen!==false)
   thinkUI.box.querySelector('.thinkToggle').onclick=()=>{
    const open=thinkUI.box.classList.toggle('open')
    thinkUI.bodyEl.hidden=!open;s.live.thinkOpen=open
   }
   aWrap.append(thinkUI.box)
  }
  const toolEl=el('div','toolList');renderToolsInto(toolEl,s.live.tools,s,'live');aWrap.append(toolEl)
  const md=el('div','md');renderMarkdown(md,s.live.text,true);aWrap.append(md)
  box.append(aWrap)
  s.liveDom={wrap:aWrap,statusEl:st,thinkUI,toolEl,mdEl:md}
  paintOutputRate(s)
 }else s.liveDom=null
 syncFailureControls(s)
 s.renderedOnce=true
 withProgrammaticScroll(s,()=>{box.scrollTop=stick?box.scrollHeight:prevScroll})
 updateScrollBottomBtn()
}

function paintOutputRate(s){
 if(s!==selected)return
 const link=by('progressLink')
 const p=s?.streaming&&s.live?.progress
 if(s?.statsInspector?.wasRunning&&!s.streaming&&s.statsInspector.box.isConnected){
  showSessionStats(s,s.statsInspector.box)
 }
 if(s?.statsInspector&&p&&!by('sheetVeil').hidden&&s.statsInspector.box.isConnected){
  const {box,started}=s.statsInspector
  const node=box.querySelector('[data-live-time]')
  const seconds=fmtDur(p.elapsedMs+Math.max(0,performance.now()-p.received))
  if(node&&node.textContent!==seconds)node.textContent=seconds
  if(started!==p)s.statsInspector.update()
 }
 const c=contextSummary(p,s?.streaming?null:s?.history?.sessionInfo)
 const parts=[]
 if(p){
  parts.push(fmtDur(p.elapsedMs+Math.max(0,performance.now()-p.received)))
  if(p.firstMs!=null)parts.push('首字 '+fmtDur(p.firstMs))
  if(p.tools)parts.push('工具 '+p.tools)
 }
 if(c.pct!==null)parts.push('上下文 '+c.pct+'%')
 const showInline=!!prefs.showInlineStats
 link.hidden=!!s?.new||!parts.length||(!showInline&&!(c.pct>=80))
 link.classList.toggle('pressure',c.pct>=80)
 const summary=parts.join(' · ')
 if(link.textContent!==summary)link.textContent=summary
 const el=by('outputRate')
 const r=s?.streaming&&s.live?.rate
 const show=showInline&&!!r&&performance.now()<r.expires
 el.hidden=!show
 if(show){
  const text='↓ ≈'+r.tokens+'  ·  '+r.tps.toFixed(1)+' t/s'
  if(el.textContent!==text)el.textContent=text
 }
}

function updateLiveDom(s){
 if(s.frame)return
 s.frame=setTimeout(()=>{s.frame=null;if(selected===s&&s.streaming)flushLive(s)},64)
}
function flushLive(s){
 if(!s||!s.live)return
 const box=by('messages')
 const stick=box.scrollHeight-box.scrollTop-box.clientHeight<140
 if(!s.liveDom){renderMessages(s);return}
 const {wrap,statusEl,toolEl,mdEl}=s.liveDom
 paintOutputRate(s)
 statusEl.textContent=s.live.status||'正在生成…'
 if(s.live.thinking){
  if(!s.liveDom.thinkUI){
   const ui=buildThinkBox(s.live.thinking,s.live.isThinking!==false,s.live.thinkOpen!==false)
   ui.box.querySelector('.thinkToggle').onclick=()=>{const open=ui.box.classList.toggle('open');ui.bodyEl.hidden=!open;s.live.thinkOpen=open}
   wrap.insertBefore(ui.box,toolEl);s.liveDom.thinkUI=ui
  }else{
   s.liveDom.thinkUI.bodyEl.textContent=s.live.thinking
   if(s.liveDom.thinkUI.previewEl)s.liveDom.thinkUI.previewEl.textContent=thinkPreviewSnippet(s.live.thinking)
   if(s.live.thinkOpen!==false)s.liveDom.thinkUI.bodyEl.scrollTop=s.liveDom.thinkUI.bodyEl.scrollHeight
  }
 }
 if(s.liveDom.thinkUI){
  const thinking=s.live.isThinking!==false
  s.liveDom.thinkUI.box.classList.toggle('streaming',thinking)
  s.liveDom.thinkUI.titleEl.textContent=thinking?'正在思考…':'思考过程'
 }
 if(s.toolsDirty){renderToolsInto(toolEl,s.live.tools,s,'live');s.toolsDirty=false}
 if(s.textDirty){renderMarkdown(mdEl,s.live.text,true);s.textDirty=false}
 if(stick&&!s.contextWindow&&!s.readingResumePending&&!s.readingJump?.active){
  withProgrammaticScroll(s,()=>{box.scrollTop=box.scrollHeight})
  s.unreadNewCount=0
 }else if(!stick||s.contextWindow||s.readingJump?.active){
  s.unreadNewCount=Math.max(1,Number(s.unreadNewCount)||0)
  renderContextJumpBanner(s)
 }
 updateScrollBottomBtn()
}

// C2 (0.7.9): Cancel pending abort polling timer & invalidate old abort target whenever a turn ends or a new turn begins!
function invalidatePendingAbort(s){
 if(!s)return
 clearTimeout(s.abortTimer);s.abortTimer=null
 s.aborting=false;s.abortActionId='';s.abortTarget=null;s.abortHint=''
}
function abortTargetStillMatches(s,target){
 if(!s||!target||s!==selected)return false
 if(s.viewId!==target.viewId||s.abortActionId!==target.actionId)return false
 if(s.d.host!==target.host)return false
 if(s.d.pairId&&target.pairId&&s.d.pairId!==target.pairId)return false
 if(target.threadId&&s.r?.id&&s.r.id!==target.threadId)return false
 if(target.runId){
  // If a newer turn started (streaming/submitting with different runId, or different history.runId), old abort result MUST be discarded!
  if(s.submitting)return false
  if(s.streaming)return s.runId===target.runId
  if(s.runId&&s.runId!==target.runId)return false
  if(s.history?.runId&&s.history.runId!==target.runId)return false
  return true
 }
 if(target.abortRef){
  if(s.streaming||s.submitting)return false
  if(s.history?.abortRef&&s.history.abortRef!==target.abortRef)return false
  return true
 }
 return false
}

function attachStream(s,runId){
 if(s.runId&&s.runId!==runId)invalidatePendingAbort(s)
 stopLiveStream()
 if(s.runId!==runId)s.lastSeq=0
 if(s.live)s.live.rate=null
 const afterSeq=s.lastSeq||0
 const streamId=++seq
 activeStream={streamId,runId,host:s.d.host}
 s.streaming=true;s.runId=runId
 by('liveBadge').hidden=false;by('liveBadge').textContent='实时流连接中'
 paintState(s)
 Hub.invoke(streamId,'stream',JSON.stringify({host:s.d.host,runId,afterSeq}))
}

window.streamData=(streamId,raw)=>{
 // Route per-device summary task streams cleanly without interfering with chat activeStream!
 if(taskStreams.has(streamId)){
  const host=taskStreams.get(streamId)
  const d=devices.find(x=>x.host===host)
  if(d){try{applyTaskEventToDevice(d,JSON.parse(raw))}catch{}}
  return
 }
 if(!activeStream||activeStream.streamId!==streamId||!selected)return
 let ev;try{ev=JSON.parse(raw)}catch{return}
 const s=selected
 if(s.runId!==activeStream.runId||s.d.host!==activeStream.host)return
 if(typeof ev.seq==='number'){
  if(ev.seq<=s.lastSeq)return
  s.lastSeq=ev.seq
 }
 if(ev.type==='tool_start'||ev.type==='tool_end')s.toolsDirty=true
 if(ev.type==='delta')s.textDirty=true
 if(!s.live)s.live={userText:'',thinking:'',text:'',tools:[],status:'正在生成…',thinkOpen:true}
 by('liveBadge').hidden=false;by('liveBadge').textContent='● 实时流式'

 if(ev.type==='thinking')s.live.isThinking=true
 if(['tool_start','tool_end','interaction','delta'].includes(ev.type))s.live.isThinking=false
 if(Number.isFinite(ev.progress?.elapsedMs)){
  s.live.progress={...ev.progress,received:performance.now()}
  paintOutputRate(s)
 }
 if(ev.type==='rate'){
  const age=Number.isFinite(ev.ageMs)?Math.max(0,ev.ageMs):0
  s.live.rate=age<2200&&Number.isFinite(ev.tps)&&ev.tps>0&&Number.isSafeInteger(ev.tokens)&&ev.tokens>0
   ?{tokens:ev.tokens,tps:ev.tps,expires:performance.now()+2200-age}:null
  paintOutputRate(s)
  return
 }
 if(['gap','tool_start','tool_end','interaction','parameters'].includes(ev.type)){
  s.live.rate=null;paintOutputRate(s)
 }
 if(ev.type==='interaction'&&ev.interaction){
  applyTaskEventToDevice(s.d,{type:'interaction_created',payload:{interaction:ev.interaction}})
  s.live.status=ev.interaction.type==='user_input'?'等待你的回答…':'等待你的审批…'
  updateLiveDom(s);updateChatPendingBanner()
  return
 }
 if(ev.type==='interaction_resolved'){
  if(ev.interactionId){
   for(const sh of trackedInteractionSheets()){
    if(!sh.submitting&&sh.host===s.d.host&&sh.interactionId===ev.interactionId){
     sh.invalidate(ev.status==='expired'?'expired':'resolved')
    }
   }
  }
  syncDeviceTasks(s.d,false)
  return
 }
 if(ev.type==='turn_binding'){
  s.turnScopedAbort=!!ev.turnScopedAbort
  s.turnAbortReason=ev.reason||''
  paintState(s)
  return
 }
 if(ev.type==='parameters'){
  const tag=ev.confirmed===false?'未回传':'已确认'
  s.parameters=[ev.model?`${tag}: ${ev.model}`:'',ev.effort].filter(Boolean).join(' · ')
  if(s.parameters)by('from').textContent=[s.d.name,harnessMeta(s.r.kind,s.d).name,s.r.workspace,s.parameters].filter(Boolean).join(' · ')
  return
 }
 if(ev.type==='gap'){
  s.live.progress=null;s.live.text='';s.live.thinking='';s.live.tools=[];s.live.expandedTools?.clear()
  s.live.status='仅显示近期片段，结束后同步历史'
  s.receipt=s.live.status;renderMessages(s)
 }
 if((ev.type==='bound'||ev.type==='gap')&&ev.row){
  // R1 (0.7.7): Route late SSE bound/gap events through the unified receipt handler so follow-up draft B migrates atomically!
  s.draft=''
  const u=applyUnifiedReceipt({
   d:s.d,
   taskId:s.runId||'',
   row:ev.row,
   status:'accepted',
   source:ev.type==='bound'?'stream_bound':'stream_gap'
  })
  if(!u.handled&&!u.conflict){
   s.new=false;s.r={...s.r,...ev.row}
   by('newForm').hidden=true;by('messages').hidden=false
   by('title').textContent=displayTitle(s.d,s.r)
   by('from').textContent=[s.d.name,harnessMeta(s.r.kind,s.d).name,s.r.workspace,s.parameters].filter(Boolean).join(' · ')
   call('setActiveChat',{host:s.d.host,threadId:s.r.id||'',kind:s.r.kind||''}).catch(()=>{})
   renderDraftBackupBar(s)
   renderMessages(s)
  }
 }else if(ev.type==='status'){
  const activeTool=s.live.tools?.find(t=>t.running)
  const premature=activeTool&&/工具(执行完成|报错)，等待模型/.test(ev.text)
  s.live.status=premature?'正在运行工具：'+activeTool.name:ev.text;updateLiveDom(s)
 }else if(ev.type==='tool_start'){
  s.live.tools=s.live.tools||[]
  s.live.priorIds??=new Set((s.history?.messages||[]).flatMap(m=>(m.tools||[]).map(t=>t.toolId)))
  if(!s.live.tools.find(t=>t.toolId&&t.toolId===ev.toolId)){
   // Legacy streams have no server age. Count from observation instead of subtracting remote wall time.
   const startedAt=toolNow()-(Number.isFinite(ev.elapsedMs)?Math.max(0,ev.elapsedMs):0)
   s.live.tools.push({toolId:ev.toolId,name:ev.name,detail:ev.detail,startedAt,running:true,ok:true,durationMs:0})
   s.live.status='运行工具：'+ev.name;updateLiveDom(s)
  }
 }else if(ev.type==='tool_end'){
  s.live.tools=s.live.tools||[]
  const candidates=ev.toolId?[]:s.live.tools.filter(t=>t.running&&t.name===ev.name)
  const hit=ev.toolId?s.live.tools.find(t=>t.toolId===ev.toolId):candidates.length===1?candidates[0]:null
  if(hit&&!hit.running)return
  const durationMs=Number.isFinite(ev.durationMs)&&ev.durationMs>=0?ev.durationMs:hit?Math.max(0,toolNow()-hit.startedAt):0
  if(hit){hit.running=false;hit.ok=ev.ok!==false;hit.durationMs=durationMs}
  else if(ev.toolId||!candidates.length)s.live.tools.push({toolId:ev.toolId,name:ev.name,detail:'',running:false,ok:ev.ok!==false,durationMs})
  const activeTool=s.live.tools.find(t=>t.running)
  if(activeTool)s.live.status='正在运行工具：'+activeTool.name
  else{
   s.live.status=ev.ok===false?'工具报错，等待模型处理…':'工具执行完成，等待模型回复…'
  }
  updateLiveDom(s)
 }else if(ev.type==='thinking'&&ev.delta){
  s.live.thinking+=ev.delta
  s.live.status='思考中…'
  updateLiveDom(s)
 }else if(ev.type==='delta'&&ev.delta){
  if(!s.live.text&&s.live.thinking&&s.live.thinkOpen!==false){
   s.live.thinkOpen=false
   if(s.liveDom?.thinkUI){
    s.liveDom.thinkUI.box.classList.remove('open','streaming')
    s.liveDom.thinkUI.bodyEl.hidden=true;s.liveDom.thinkUI.titleEl.textContent='思考过程'
   }
  }
  s.live.status='正在回复…';s.live.text+=ev.delta;updateLiveDom(s)
 }else if(ev.type==='done'||ev.type==='aborted'||ev.type==='error'){
  if(ev.row)s.r={...s.r,...ev.row}
  finishStream(s,ev.type==='error'?ev.error||'failed':ev.type==='aborted'?'aborted':'',{verify:!!ev.verify,acknowledged:!!ev.acknowledged,detail:ev.detail||''})
  return
 }
 if(!['thinking','delta'].includes(ev.type))paintState(s)
}

function finishStream(s,reason,meta=null){
 // 710-R1 + T4 (0.7.11): Capture run identity BEFORE clearing s.runId, preserve verify/acknowledged states,
 // and NEVER stamp phone Date.now() as server taskUpdatedAt (so authoritative server receipts are never blocked by clock skew)!
 const endedRunId=s?.runId||''
 const endedHost=s?.d?.host||''
 const endedPairId=s?.d?.pairId||''
 const endedSub=endedRunId?msgQueue.findByTask(endedHost,endedRunId,endedPairId):null
 const endedCid=s?.pendingReqId||endedSub?.clientRequestId||''
 const endedThreadId=(!s?.new&&s?.r?.id)?s.r.id:''
 const isStreamTerminal=!!endedRunId&&!['offline','timeout','tls','certificate','unauthorized','missing'].includes(reason)
 const errDetail=String(meta?.detail||'').trim()
 if(isStreamTerminal){
  const isVerifyEnd=!!(meta?.verify||reason==='interactionDeliveryUncertain'||reason==='interactionDeliveryFailed'||reason==='uncertain')
  const mappedTaskSt=meta?.acknowledged?'acknowledged':(isVerifyEnd?'verify':(reason==='aborted'?'aborted':(reason?'failed':'succeeded')))
  markRunTerminal(endedHost,endedRunId,mappedTaskSt,endedCid)
  msgQueue.reconcileReceipt({
   host:endedHost,
   pairId:endedPairId,
   clientRequestId:endedCid,
   taskId:endedRunId,
   status:'accepted',
   taskStatus:mappedTaskSt,
   taskUpdatedAt:0,
   statusSource:'stream',
   boundThreadId:endedThreadId,
   error:reason&&reason!=='aborted'?reason:'',
   errorDetail:errDetail
  })
 }
 stopLiveStream()
 clearTimeout(s.frame);s.frame=null
 invalidatePendingAbort(s)
 s.streaming=false;s.runId=null
 by('liveBadge').hidden=true
 const modelFail=typeof isModelLikeFailure==='function'?isModelLikeFailure(reason,errDetail):reason==='model'
 const msg=reason?(modelFail?'所选模型不可用，请核对后重试':(errors[reason]||'生成中断，请核对历史记录')):''
 s.receipt=msg
 if(msg)notice(msg)
 if(s.new){
  if(reason==='certificate'||reason==='unauthorized')s.error=reason
  // P2 (0.7.5): Only restore failed create text to #message if user has NOT started typing a new draft B!
  const curD=currentDraft(s)
  if(!by('message').value.trim()&&(!curD||curD.editVersion===0)&&(s.draft||s.live?.userText)){
   const restoreTxt=s.draft??s.live?.userText??''
   by('message').value=restoreTxt;autoGrow()
   if(s.draftId)draftMgr.edit(s.draftId,{text:restoreTxt})
  }
  by('title').textContent='新建会话'
  by('newForm').hidden=false;by('messages').hidden=true
  by('messages').textContent=''
  s.live=null;s.liveDom=null;autoGrow()
  renderNewFormSubmissions(s)
 }else{
  if(reason&&s.live){
   s.live.status=msg;s.partial=s.live.text||''
   for(const tool of s.live.tools||[])tool.running=false
   flushLive(s)
  }
  // Only transfer known call IDs for the just-finished turn, never match by tool name alone.
  s.carryTools=new Map((s.live?.tools||[]).filter(t=>t.toolId&&!s.live.priorIds?.has(t.toolId)&&s.live.expandedTools?.has('call:'+t.toolId)).map(t=>[t.toolId,t.name]))
  s.live=null;s.liveDom=null
  if(s.history)s.history.revision=''
  if(reason&&typeof renderMessages==='function')renderMessages(s)
  if(reason==='certificate'||reason==='unauthorized')s.error=reason
  else poll(true)
 }
 paintState(s)
 if(reason!=='certificate'&&reason!=='unauthorized'){refresh();syncDeviceTasks(s.d,false)}
}

window.streamDone=(streamId,reason)=>{
 if(taskStreams.has(streamId)){
  const host=taskStreams.get(streamId)
  taskStreams.delete(streamId)
  const d=devices.find(x=>x.host===host)
  if(d&&d.taskSync){
   d.taskSync.streamId=0
   d.taskSync.measurement=null
   if(['unauthorized','certificate'].includes(reason)){
    markDeviceAuthError(d,reason)
    if(view==='chat'&&selected?.d?.host===d.host)paintState(selected)
    if(isTasksVisible())renderTasks()
    return
   }
   if(reason==='missing'){d.taskSync.supported=false;clearTimeout(d.taskSync.retryTimer);return}
   scheduleTaskSyncRetry(d)
  }
  return
 }
 if(!activeStream||activeStream.streamId!==streamId)return
 activeStream=null
 const s=selected
 if(!s?.streaming)return
 if(['missing','unauthorized','certificate'].includes(reason)){
  if(reason==='unauthorized'||reason==='certificate')markDeviceAuthError(s.d,reason)
  finishStream(s,reason==='missing'?'uncertain':reason)
  return
 }
 by('liveBadge').textContent='重连中…'
 clearTimeout(retryTimer)
 if(active)retryTimer=setTimeout(()=>{
  if(selected===s&&s.streaming&&s.runId&&active&&!activeStream)attachStream(s,s.runId)
 },1400)
}

function abortReasonText(reason){
 if(reason==='readonly')return '电脑端仅授予只读权限'
 if(reason==='external_abort_disabled')return '电脑端已关闭外部 Codex 手机中止开关，请在电脑端中止'
 if(reason==='pi_turn_abort_unsupported'||reason==='pi_turn_binding_pending'||reason==='instance_changed')return 'Pi 执行端暂不支持按轮次精确中止，请前往 Pi 端操作'
 if(reason==='pi_external_abort_disabled')return '电脑端已关闭外部 Pi 手机中止开关，请前往 Pi 端操作'
 if(reason==='self_managed_takeover')return '该会话已由新任务接管，旧中止操作已失效'
 if(reason==='desktop_private_stdio'||reason==='thread_not_loaded_in_instance'||reason==='external_unsupported'||reason==='abort_ref_required'){
  return '此任务由电脑端运行，请在电脑端中止'
 }
 if(reason==='no_active_turn')return '未检测到可中止的活动轮次'
 return '此任务由电脑端运行，请在电脑端中止'
}

// C2 + C3 (0.7.9): Single source of truth for abort capability across self-managed, external & mixed-version servers!
// For Pi (BOTH self-managed AND external), NEVER allow abort unless server explicitly declares turn-scoped support
// AND the current run has confirmed turnScopedAbort === true! Unknown / older server (<0.7.9) MUST refuse!
function resolveAbortCapability(s){
 if(!s)return {canAbort:false,runSource:'none',abortRef:'',runId:'',reason:'not_running'}
 const isPi=s.r?.kind==='Pi'
 const target=piFollowUpTarget(s)
 if(isPi&&target?.canAbort&&s.d.control&&!s.error&&!s.d.authError&&!s.d.connUncertain&&s.d.online&&(s.history?.busy||s.streaming)){
  return {canAbort:true,runSource:'pi_extension',target}
 }
 if(s.streaming){
  if(!s.d.control)return {canAbort:false,runSource:'agenthub',abortRef:'',runId:'',reason:'readonly'}
  if(!s.runId)return {canAbort:false,runSource:'agenthub',abortRef:'',runId:'',reason:'starting'}
  if(isPi){
   if(s.d.serverFeatures?.piSelfTurnAbort!==true||s.turnScopedAbort!==true){
    return {canAbort:false,runSource:'agenthub',abortRef:'',runId:s.runId,reason:s.turnAbortReason||'pi_turn_abort_unsupported'}
   }
  }else if(s.turnScopedAbort===false){
   return {canAbort:false,runSource:'agenthub',abortRef:'',runId:s.runId,reason:s.turnAbortReason||'pi_turn_abort_unsupported'}
  }
  return {canAbort:true,runSource:'agenthub',abortRef:'',runId:s.runId,reason:''}
 }
 if(s.submitting){
  return {canAbort:false,runSource:'agenthub',abortRef:'',runId:'',reason:'starting'}
 }
 const v=s.history||{}
 if(s.new||!v.busy)return {canAbort:false,runSource:'none',abortRef:'',runId:'',reason:'not_running'}
 if(!s.d.control)return {canAbort:false,runSource:v.runSource||'external_desktop',abortRef:'',runId:'',reason:'readonly'}
 // C2 + C3 (0.7.9): Re-entered AgentHub self-managed run -> direct runId without 5-minute abortRef!
 // For self-managed Pi, explicitly require serverFeatures.piSelfTurnAbort === true AND v.turnScopedAbort === true!
 if(v.runId&&(v.runSource==='agenthub'||!v.runSource)){
  if(isPi){
   if(s.d.serverFeatures?.piSelfTurnAbort!==true||v.turnScopedAbort!==true||v.canAbort===false){
    return {canAbort:false,runSource:'agenthub',abortRef:'',runId:v.runId,reason:v.abortReason||'pi_turn_abort_unsupported'}
   }
   return {canAbort:true,runSource:'agenthub',abortRef:'',runId:v.runId,reason:''}
  }
  if(v.canAbort===false){
   return {canAbort:false,runSource:'agenthub',abortRef:'',runId:v.runId,reason:v.abortReason||'pi_turn_abort_unsupported'}
  }
  return {canAbort:true,runSource:'agenthub',abortRef:'',runId:v.runId,reason:''}
 }
 // C3 (0.7.8+): Mixed-version safety for external Pi — NEVER send blind session abort on older servers!
 const isExternalPi=(v.runSource==='external_pi'||v.runSource==='external_pi_runtime'||(isPi&&!v.runId))
 if(isExternalPi){
  if(s.d.serverFeatures?.piTurnAbort===true&&v.runSource==='external_pi_runtime'&&v.canAbort===true&&v.abortRef){
   return {canAbort:true,runSource:'external_pi_runtime',abortRef:v.abortRef,runId:'',reason:''}
  }
  return {canAbort:false,runSource:'external_pi',abortRef:'',runId:'',reason:v.abortReason||'pi_turn_abort_unsupported'}
 }
 // v0.7.6+ server explicitly reports per-task canAbort + abortRef
 if(typeof v.canAbort==='boolean'){
  return {
   canAbort:!!v.canAbort,
   runSource:v.runSource||'external_desktop',
   abortRef:v.abortRef||'',
   runId:v.runId||'',
   reason:v.abortReason||''
  }
 }
 // Mixed-version compatibility: new phone connected to older (<0.7.6) server (non-Pi only; Pi already handled above!)
 if(v.runId)return {canAbort:true,runSource:'agenthub',abortRef:'',runId:v.runId,reason:''}
 return {canAbort:false,runSource:'external_desktop',abortRef:'',runId:'',reason:'desktop_private_stdio'}
}

function paintState(s){
 if(!s)return
 paintOutputRate(s)
 const v=s.history||{}
 const isDesktopRO=!s.new&&v.direct===false
 updateSyncWarn(s)
 by('desktopBanner').hidden=!isDesktopRO
 by('composerWrap').hidden=isDesktopRO
 if(isDesktopRO)return

 const isRunning=!!(s.streaming||s.submitting||(!s.new&&v.busy))
 const desktopRunTool=(!s.streaming&&!s.submitting&&!s.new&&v.busy)?latestRunningTool(s):null
 if(!s.streaming&&!s.submitting){
  if(!s.new&&v.busy){
   by('liveBadge').hidden=false
   by('liveBadge').textContent=v.awaitingInput?'● 等待确认':(desktopRunTool?'● 工具执行中':'● 等待模型回复')
  }else{
   by('liveBadge').hidden=true
  }
 }
 const atts=currentAttachments(s)
 const uploadingAtt=atts.some(a=>a.status==='uploading'||a.status==='verifying'||a.status==='needs_reconcile')
 const waitingNetAtt=atts.some(a=>a.status==='waiting_network')
 const errorAtt=atts.some(a=>a.status==='error'||a.status==='expired')
 const verifyingAtt=atts.some(a=>a.status==='verifying')
 const reconcilingAtt=atts.some(a=>a.status==='needs_reconcile')
 const attMismatch=attachmentMismatchReason(s)
 const subInFlight=msgQueue.hasInFlight(currentSubScope(s))
 const locked=!!(pendingPiDraft(s)||s.streaming||s.submitting||s.picking||s.aborting||s.kindUnconfirmed||subInFlight)
 const needsLevel=s.modelObj?.requiresLevel&&!s.effort
 const devReadOnly=!!(s.d.controlKnown&&s.d.control===false)
 const connBlocked=!!(s.d.connUncertain||s.d.authError)
 const harnessDown=!!(s.d.online&&Array.isArray(s.d.fail)&&s.d.fail.includes(s.r.kind))
 const can=s.new?(!!s.project&&!s.loading&&!devReadOnly&&!connBlocked&&!harnessDown&&availableKinds(s.d).some(h=>h.id===s.r.kind)):!!(v.control&&!devReadOnly&&!connBlocked&&!harnessDown&&!v.busy&&v.revision&&!s.kindUnconfirmed)
 // Real-device UX fix (v0.7.12): ONLY disable #message when the server has AUTHORITATIVELY confirmed read-only
 // pairing (control === false). Never lock #message on cold start, deep link, transient timeout/offline, or loading!
 const confirmedReadOnly=s.new?devReadOnly:(devReadOnly||(s.history?v.control===false:false))
 const writable=!confirmedReadOnly
 const ta=by('message')
 if(ta.disabled!==!writable)ta.disabled=!writable
 const compBox=ta.closest('.composerBox')
 if(compBox){
  compBox.classList.toggle('readonlyBox',!writable)
  compBox.classList.toggle('runningBox',isRunning&&writable)
 }
 const wantPh=!writable?'电脑端仅授予只读权限，无法输入':(s.new?'输入第一条消息，开启实时流式对话…':'发消息到这条会话…')
 if(ta.placeholder!==wantPh)ta.placeholder=wantPh
 by('attachBtn').disabled=!!(s.streaming||s.picking||s.aborting||s.kindUnconfirmed||connBlocked||harnessDown)||!writable||!s.d.control

 const btn=by('send')
 const abortCap=isRunning?resolveAbortCapability(s):null
 const canStop=!!(isRunning&&abortCap?.canAbort&&!s.aborting&&!connBlocked)
 const nextBtnCls='sendBtn'+(isRunning?(abortCap?.canAbort?' stopMode':' stopMode disabledStop'):'')
 if(btn.className!==nextBtnCls)btn.className=nextBtnCls
 const nextAria=isRunning?(abortCap?.canAbort?'中止会话':'请在电脑端中止'):'发送'
 if(btn.getAttribute('aria-label')!==nextAria)btn.setAttribute('aria-label',nextAria)
 // v0.7.12: Only rebuild #send SVG when mode actually flips (send <-> stop) so per-keystroke oninput causes ZERO DOM thrash!
 const nextBtnMode=isRunning?'stop':'send'
 if(btn.dataset.mode!==nextBtnMode){
  btn.dataset.mode=nextBtnMode
  btn.replaceChildren(icon(nextBtnMode))
 }
 const composed=composeActiveMessage(s)
 const Q=window.AgentHubQuotes
 const quotesNow=currentQuotes(s)
 const quoteVerdict=(Q&&quotesNow.length)?Q.validateQuotesForSend({quotes:quotesNow,target:currentTargetSpec(s),activeDevices:new Map(devices.map(d=>[d.host,d])),sourceVersions:collectLiveSourceVersions(s,quotesNow)}):{ok:true,reason:'',message:''}
 const overLimit=composed.overflow>0
 const counter=by('charCounter')
 if(counter){
  const showCounter=overLimit||quotesNow.length>0||composed.length>=6500
  counter.hidden=!showCounter
  counter.classList.toggle('over',overLimit)
  counter.textContent=overLimit?`${composed.length}/${composed.maxLength} (+${composed.overflow})`:`${composed.length}/${composed.maxLength}`
 }
 btn.disabled=isRunning?!canStop:(!can||needsLevel||locked||!!s.compacting||uploadingAtt||waitingNetAtt||errorAtt||!!attMismatch||!!s.error||overLimit||!quoteVerdict.ok||composed.empty)

 by('modelPill').disabled=locked||!!s.compacting||!!s.loading||!s.d.control||connBlocked||harnessDown
 by('effortPill').disabled=locked||!!s.compacting||!!s.loading||!s.d.control||connBlocked||harnessDown
 // 710-C2a: Keep manual refresh available even if an abort is pending/unconfirmed so users are never stuck!
 by('refreshChat').disabled=!!s.picking
 syncFailureControls(s)

 by('state').textContent=s.d.authError?'需核对配对或权限，请前往「电脑」页检查或重新配对'
  :s.compacting?'正在执行原生上下文压缩，请稍候（压缩期间已锁定本会话写入）…'
  :s.d.connUncertain?`${connPhaseLabel(s.d)}（可继续阅读与编辑，连接恢复后可发送）`
  :harnessDown?`${s.d.name} 在线 · ${harnessMeta(s.r.kind,s.d).name} 暂不可用（其他客户端不受影响，点右上角刷新重试）`
  :overLimit?`最终发送内容为 ${composed.length} 字，超出 8,000 字上限 ${composed.overflow} 字，请缩短后再发送（已保留草稿，不会静默截断）`
  :!quoteVerdict.ok?(quoteVerdict.message||'引用来源或目标待核对')
  :s.error?(errors[s.error]||'读取失败')
  :reconcilingAtt?'正在向电脑核对附件上传状态…'
  :waitingNetAtt?'等待联网核对附件状态，可点附件上的「重查」'
  :verifyingAtt?'附件已传完，正在等待电脑校验文件摘要…'
  :uploadingAtt?'附件正在分块上传与校验，完成后即可发送…'
  :errorAtt?'请续传、重选或移除异常/过期附件后再发送'
  :attMismatch?(attMismatch+'（请移除附件或改回已验证模型）')
  :s.aborting?(s.abortHint||'正在请求中止…')
  :subInFlight?'上一条消息正在发送或核对中，当前草稿已保留'
  :s.streaming?(abortCap?.canAbort?'实时流式接收中 · 点右侧红色方块可随时中止':`实时流式接收中 · ${abortReasonText(abortCap?.reason)}`)
  :s.picking?'正在加载可用模型…'
  :s.loading?'正在读取工作区，可先输入内容…'
  :needsLevel?'请为这个模型选择思考强度'
  :s.receipt||(s.new?`直连 ${s.d.name} · ${harnessMeta(s.r.kind,s.d).name}`:!v.control?'电脑端仅授予只读权限':v.busy?(!abortCap?.canAbort?`${v.awaitingInput?'电脑端正在等待确认或输入':desktopRunTool?`电脑端正在执行 ${desktopRunTool.name}`:'电脑端正在等待模型回复'} · ${abortReasonText(abortCap?.reason)}`:v.awaitingInput?'电脑端正在等待确认或输入 · 点右侧红色方块可中止':desktopRunTool?`电脑端正在执行 ${desktopRunTool.name} · 点右侧红色方块可中止`:'电脑端正在等待模型回复 · 点右侧红色方块可中止'):isAgyDesktop(s)?'Antigravity 桌面会话 · 手机续聊后回电脑请先重启桌面端，防覆盖':'')
 renderFollowUpControls(s)
}

let lastChatPollAt=0
async function poll(force=false){
 const s=selected
 if(!s||s.new||s.reading||s.streaming||((s.error==='certificate'||s.error==='unauthorized'||s.d.authError)&&!force))return
 lastChatPollAt=Date.now()
 const ticket=s.reading=++seq
 const v=await call('history',{host:s.d.host,id:s.r.id})
 if(s!==selected||ticket!==s.reading)return
 s.reading=false;s.error=v.error
 if(v.error){
  if(v.error==='unauthorized'||v.error==='certificate'){
   by('messages').textContent='';s.history=null
   markDeviceAuthError(s.d,v.error)
  }
  paintState(s);return
 }
 if(v.kind){s.r.kind=v.kind;s.kindUnconfirmed=false}
 if(v.title&&(!s.r.title||s.r.title==='加载原会话…'||s.r.title==='原会话')){s.r.title=v.title;by('title').textContent=displayTitle(s.d,s.r)}
 if(v.workspace||v.kind||v.rootId){
  if(v.workspace){s.r.workspace=v.workspace;s.r.projectId=v.projectId}
  if(v.rootId){s.r.rootId=v.rootId}
  by('from').textContent=[s.d.name,s.r.kind?harnessMeta(s.r.kind,s.d).name:'确认工具中…',s.r.workspace,s.parameters].filter(Boolean).join(' · ')
 }
 const prevMsgCount=s.history?.messages?.length||0
 const changed=!s.history||v.revision!==s.history.revision
 const boxEl=by('messages')
 const wasNearBottom=!s.contextWindow&&(!s.renderedOnce||!boxEl||(boxEl.scrollHeight-boxEl.scrollTop-boxEl.clientHeight<=40))
 const last=v.messages?.at(-1)
 if(s.partial&&last?.role==='assistant'&&last.text?.includes(s.partial.trim()))s.partial=''
 s.history=v
 if(Array.isArray(v.messages)&&(!v.pairId||v.pairId===s.openPair))noteVisit(s)
 if(s.statsInspector&&s===selected)s.statsInspector.update()
 s.toolClockOffset=Number.isFinite(v.serverNow)?toolNow()-v.serverNow:0
 if(v.revision){
  liveThreadRevisions.set(`${s.d.host}|${s.r.id}`,String(v.revision))
  if(currentQuotes(s).length)renderQuotes(s)
 }
 // 710-C2a: Compare pending abort target against fresh history — immediately invalidate old abort when task ended,
 // switched directly A->B with no idle frame (different runId or abortRef), or target ref disappeared!
 if(s.abortTarget){
  const tgt=s.abortTarget
  const ended=!v.busy&&!v.runId
  const runSwitched=!!(tgt.runId&&v.runId&&v.runId!==tgt.runId)
  const refSwitched=!!(tgt.abortRef&&(v.abortRef!==tgt.abortRef))
  if(ended||runSwitched||refSwitched){
   invalidatePendingAbort(s)
   if(ended)s.receipt='任务已结束'
  }
 }else if(s.aborting&&!v.busy&&!v.runId){
  invalidatePendingAbort(s);s.receipt='任务已结束'
 }
 if(changed){
  if(s.renderedOnce&&!wasNearBottom){
   const delta=Math.max(1,(v.messages?.length||0)-prevMsgCount)
   s.unreadNewCount=(Number(s.unreadNewCount)||0)+delta
   renderContextJumpBanner(s)
  }
  const strip=by('strip')
  const tip=v.partial?'仅展示近期可读取的消息记录':v.messages.length?'':'暂无可显示的文字记录'
  strip.hidden=!tip;strip.textContent=tip
  if(!s.streaming&&!s.contextWindow)renderMessages(s)
  else updateScrollBottomBtn()
 }
 if(s.locateRequest){
  resolveMessageLocate(s).catch(()=>{})
 }else if(s.readingResumeRequest){
  resolveReadingLocate(s).catch(()=>{})
 }
 if(v.runId&&!s.streaming&&!getTerminalRun(s.d.host,v.runId)){
  s.live={userText:'',thinking:'',text:'',tools:[],status:'已重新连接实时流…',thinkOpen:true}
  renderMessages(s);attachStream(s,v.runId)
 }
 updateParamPills(s);updateChatPendingBanner();paintState(s)
}

by('forkDirect').onclick=()=>{
 const s=selected
 if(!s)return
 startNewChat({host:s.d.host,kind:s.r.kind,projectId:s.r.projectId||s.history?.projectId||''})
}
by('refreshChat').onclick=async()=>{
 if(!selected)return
 const s=selected
 if(s.new){
  await refresh()
  if(selected===s&&!s.streaming)openNewForm(s.d,s.r.kind,s.project?.id||'')
 }else{
  if(!s.d.online||s.d.connUncertain||s.d.authError||(Array.isArray(s.d.fail)&&s.d.fail.includes(s.r.kind))){
   await refresh({skipSideEffects:true})
   if(selected!==s)return
  }
  poll(true)
 }
}

async function checkNativePendingOpNow(card,{resolvedNativeChecks=null}={}){
 if(!card||!card.host||!card.clientRequestId||!card.pairId)return
 const rk=card.host+'|'+card.clientRequestId
 if(inflightCheckKeys.has(rk))return
 const d=devices.find(x=>x.host===card.host)
 if(!d||!d.online){notice('目标电脑当前离线，暂无法核对回执');return}
 if(d.authError||d.pairId!==card.pairId){notice('配对已变更，请重新核对原会话');return}
 inflightCheckKeys.add(rk)
 if(workSheet)workSheet()
 try{
  const lk=await call('tasksLookup',{host:d.host,clientRequestId:card.clientRequestId}).catch(()=>null)
  if(!devices.includes(d)||d.authError||d.pairId!==card.pairId)return
  if(lk?.pairId&&lk.pairId!==card.pairId)return
  if(lk?.found&&lk.task&&lk.task.clientRequestId===card.clientRequestId){
   const prevOp=localVerifyOps.get(rk)
   localVerifyOps.delete(rk)
   pendingLookupCounts.delete(rk)
   call('clearPendingOp',{host:d.host,clientRequestId:card.clientRequestId}).catch(()=>{})
   applyTaskEventToDevice(d,{type:'task_updated',pairId:d.pairId,generation:lk.generation||'',payload:{task:lk.task}})
   recoverSessionFromLookup(d,card.clientRequestId,lk,{fromDelayed:true,source:'workbench_recheck'})
   const tid=lk.task.threadId||lk.row?.id||card.threadId||''
   if(resolvedNativeChecks&&tid){
    resolvedNativeChecks.set(rk,{
     submissionId:'',
     clientRequestId:card.clientRequestId,
     host:card.host,
     pairId:card.pairId,
     kind:lk.task.kind||card.kind||'',
     op:prevOp?.op||'send',
     threadId:tid,
     boundThreadId:tid,
     createdAt:prevOp?.at||0,
     status:'accepted',
     boundStatus:'bound',
     taskStatus:lk.task.status||'',
     error:''
    })
   }
   updateWorkStrip()
   return
  }
  const curOp=localVerifyOps.get(rk)
  if(lk?.found&&lk.inFlight){
   if(curOp)curOp.error='inFlight'
   schedulePendingReconcile(3000,d.host)
   return
  }
  if(curOp)curOp.error=lk?.error||'not_found'
 }finally{
  inflightCheckKeys.delete(rk)
  if(workSheet)workSheet()
 }
}

async function checkSubmissionNow(submissionId,{fromWorkbench=false}={}){
 const sub=msgQueue.get(submissionId)
 if(!sub)return
 const rk=sub.host+'|'+sub.clientRequestId
 if(inflightCheckKeys.has(rk))return
 const d=devices.find(x=>x.host===sub.host)
 if(!d||!d.online){notice('目标电脑当前离线，暂无法核对回执');return}
 if(d.authError||d.pairId!==sub.pairId){notice('配对已变更，请重新核对原会话');return}
 const lookupSource=fromWorkbench?'workbench_recheck':'chat_recheck'
 const stillCurrent=()=>{
  const cur=msgQueue.get(submissionId)
  return devices.includes(d)&&!d.authError&&d.pairId===sub.pairId&&cur&&!cur.dismissed&&cur.pairId===sub.pairId&&
   cur.clientRequestId===sub.clientRequestId&&cur.taskId===sub.taskId&&cur.status===(sub.status==='accepted'?'accepted':'checking')
 }
 inflightCheckKeys.add(rk)
 try{
  if(sub.status==='accepted'){
   if(workSheet)workSheet()
   const result=await call('tasksLookup',{host:d.host,clientRequestId:sub.clientRequestId}).catch(()=>null)
   if(!stillCurrent()||(result?.pairId&&result.pairId!==sub.pairId))return
   if(result?.found&&result.inFlight){
    schedulePendingReconcile(3000,d.host)
    return
   }
   if(!result?.found||!result.task||result.task.clientRequestId!==sub.clientRequestId||
      (sub.taskId&&result.task.taskId!==sub.taskId)){
    notice('暂未核实原任务，请查看原会话');return
   }
   applyTaskEventToDevice(d,{type:'task_updated',pairId:d.pairId,generation:result.generation||'',payload:{task:result.task}})
   recoverSessionFromLookup(d,sub.clientRequestId,result,{fromDelayed:true,source:lookupSource})
   if(matchesSubmissionView(sub,selected)){renderMessages(selected);paintState(selected)}
   if(result.task.status==='verify')notice('原任务结果仍待核实，请查看原会话')
   return
  }
  msgQueue.applyOutcome({host:sub.host,pairId:sub.pairId,clientRequestId:sub.clientRequestId,status:'checking'})
  if(workSheet)workSheet()
  const lk=await call('tasksLookup',{host:d.host,clientRequestId:sub.clientRequestId}).catch(()=>null)
  if(!stillCurrent())return
  if((lk?.pairId&&lk.pairId!==sub.pairId)||(lk?.task&&(lk.task.clientRequestId!==sub.clientRequestId||(sub.taskId&&lk.task.taskId!==sub.taskId)))){
   msgQueue.applyOutcome({host:sub.host,pairId:sub.pairId,clientRequestId:sub.clientRequestId,status:'verify',error:'not_found',errorDetail:'回执不匹配，请核对原会话'})
   return
  }
  if(lk?.found&&lk.task){
   applyTaskEventToDevice(d,{type:'task_updated',pairId:d.pairId,generation:lk.generation||'',payload:{task:lk.task}})
   recoverSessionFromLookup(d,sub.clientRequestId,lk,{fromDelayed:true,source:lookupSource})
   return
  }
  if(lk?.found&&lk.inFlight){
   msgQueue.applyOutcome({host:sub.host,pairId:sub.pairId,clientRequestId:sub.clientRequestId,status:'verify',error:'inFlight',errorDetail:'电脑端已接收并仍在处理建档，稍后自动复查'})
   schedulePendingReconcile(3000,d.host)
   return
  }
  msgQueue.applyOutcome({
   host:sub.host,pairId:sub.pairId,clientRequestId:sub.clientRequestId,status:'verify',
   error:lk?.error||'not_found',
   errorDetail:lk?.error?'查询回执超时或异常，请核对原会话':'暂未查到回执，请先核对原会话后再决定是否重试'
  })
 }finally{
  inflightCheckKeys.delete(rk)
  if(workSheet)workSheet()
 }
}

async function retrySubmissionExact(submissionId,{continueView=true}={}){
 const sub=msgQueue.get(submissionId)
 if(!sub)return
 const d=devices.find(x=>x.host===sub.host)
 if(blockWriteIfConnUnsafe(d))return
 const qv=validateSubmissionQuotes(sub)
 if(!qv.ok){notice(qv.message||'引用来源授权已变更，已阻止重发');return}
 // 710-D3b + W1 (0.7.11): Persist foreground vs background mode & decouple foreground composer draft on background retry!
 if(continueView){
  msgQueue.setDeliveryMode(submissionId,'foreground')
  if(selected&&selected.new&&selected.d.host===sub.host&&selected.r.kind===sub.kind&&(!sub.projectId||selected.project?.id===sub.projectId)){
   const curFg=ensureActiveWritableDraft(selected)
   const fgFormId=curFg?.formId||selected.formId||sub.formId
   selected.formId=fgFormId
   msgQueue.rebindView(submissionId,selected.viewId,'foreground',fgFormId)
  }
 }else{
  if(selected)saveChatDraft(selected)
  msgQueue.setDeliveryMode(submissionId,'background')
  if(sub.op==='create'&&sub.followUpDraftId&&selected&&selected.new&&selected.draftId===sub.followUpDraftId&&draftMgr.forkForBackgroundRetry){
   const fk=draftMgr.forkForBackgroundRetry(sub.followUpDraftId,{submissionId,clientRequestId:sub.clientRequestId})
   if(fk.forked){
    if(msgQueue.setFollowUpDraftId)msgQueue.setFollowUpDraftId(submissionId,fk.backgroundDraft?fk.backgroundDraft.draftId:'')
    if(fk.foregroundDraft&&selected&&selected.draftId===fk.foregroundDraft.draftId){
     selected.formId=fk.foregroundDraft.formId
    }
   }
  }
 }
 // P2: Check ledger FIRST before re-posting so an already-created task is recovered instead of re-executed!
 if(d.apiVersion>=2){
  const lk=await call('tasksLookup',{host:d.host,clientRequestId:sub.clientRequestId})
  if(lk?.found&&lk.task){
   applyTaskEventToDevice(d,{type:'task_updated',pairId:d.pairId,generation:lk.generation||'',payload:{task:lk.task}})
   recoverSessionFromLookup(d,sub.clientRequestId,lk,{fromDelayed:false,source:'exact_retry_lookup'})
   if(!continueView)notice('后台重试已找回原会话，当前编辑不受影响')
   return
  }
 }
 const prep=msgQueue.prepareExactRetry(submissionId)
 if(!prep.ok){
  if(prep.reason==='already_accepted')notice('该请求已由电脑接收')
  return
 }
 if(!continueView)notice('已在后台重试原请求，当前页面与草稿不受影响')
 await executeSubmission(prep.submission,prep.payload,continueView?selected:null)
}

async function sendSubmissionAsNew(submissionId,confirmation=null){
 const sub=msgQueue.get(submissionId)
 if(!sub||sub.dismissed||sub.inFlight)return
 const d=devices.find(x=>x.host===sub.host)
 if(blockWriteIfConnUnsafe(d))return
 if(d.pairId!==sub.pairId||!d.control){notice('配对或权限已改变，请重新核对目标');return}
 const qv=validateSubmissionQuotes(sub)
 if(!qv.ok){notice(qv.message||'引用来源授权已变更，已阻止重发');return}
 const s=selected
 const overrides={revision:(!s?.new&&s?.d.host===sub.host&&s.r.id===sub.threadId)?(s.history?.revision||sub.revision):sub.revision}
 if(confirmation||sub.status==='accepted'){
  const expected=confirmation?.expected
  if(!expected||sub.status!=='accepted'||!['failed','error','aborted'].includes(sub.taskStatus)||
     sub.taskStatus!==expected.taskStatus||sub.boundThreadId!==expected.boundThreadId||sub.error==='binding_conflict'||
     !s||s!==confirmation.origin||!matchesSubmissionView(sub,s,true)){
   notice('任务或会话已变化，请重新核对');return
  }
  const tgt=currentTargetSpec(s)
  if((sub.projectId&&tgt.projectId&&sub.projectId!==tgt.projectId)||(sub.rootId&&tgt.rootId&&sub.rootId!==tgt.rootId)||
     s.submitting||s.streaming||s.aborting||s.error||s.kindUnconfirmed||s.history?.busy||d.fail?.includes(sub.kind)||
     (s.new?(!s.project||s.project.id!==sub.projectId):(!s.history?.revision||!s.history.control||s.history.direct===false))){
   notice('请先刷新目标会话，确认项目、权限与运行状态');return
  }
  if(s.modelObj?.requiresLevel&&!s.effort){notice('请先选择思考强度');return}
  const mismatch=attachmentMismatchReason(s,sub.attachments||[])
  if(mismatch){notice(mismatch);return}
  Object.assign(overrides,{revision:s.new?'':s.history.revision,model:s.modelObj?.id||'',modelName:s.modelObj?.name||'',effort:s.effort||'',viewId:s.viewId})
  if(sub.op==='create'&&sub.boundThreadId){
   // Only the thread returned by this create may inherit its confirmed quote scope.
   overrides.resumeBound=true
   overrides.quotes=(sub.quotes||[]).map(q=>q.crossHostConfirmed?
    {...q,confirmedTargetKey:window.AgentHubQuotes.targetKeyOf({...sub,threadId:sub.boundThreadId})}:q)
  }
 }
 const copy=msgQueue.createModifiedCopy(submissionId,overrides)
 if(!copy.ok){notice('任务状态已变化，请核对原会话');return}
 if(confirmation){
  msgQueue.dismiss(submissionId)
  if(sub.taskId)dismissedTaskFailureIds.add(`${sub.host}|${sub.taskId}`)
 }
 await executeSubmission(copy.submission,msgQueue.buildPayload(copy.submission),selected)
}

async function executeSubmission(sub,payload,originSession){
 const d=devices.find(x=>x.host===sub.host)||originSession?.d
 if(!d)return
 const isNew=sub.op==='create'
 const originViewId=originSession?.viewId||sub.viewId||0
 const originFormId=originSession?.formId||sub.formId||''
 const originDraftId=sub.followUpDraftId||originSession?.draftId||''
 const matchesView=()=>matchesSubmissionView(msgQueue.get(sub.submissionId)||sub,selected)

 // D4 + W2 (0.7.11): Shared pre-send encrypted persistence gate covering ALL 3 paths (initial send, exact retry, modified copy)!
 // Rollback carries (originViewId, originFormId, originDraftId): ONLY rollback into composer if user is STILL on that exact
 // original form & draft! If user navigated away and opened draft C, NEVER evict C into backups — keep C active & keep A recoverable!
 if(prefs.persistDraftsEncrypted){
  const saved=await persistEncryptedDraftsNow()
  if(!saved.ok){
   const bDraft=sub.followUpDraftId?draftMgr.get(sub.followUpDraftId):null
   const bEmpty=!!(sub.attempts===1&&bDraft&&!bDraft.inBackup&&(bDraft.editVersion||0)===0&&!bDraft.text.trim()&&!bDraft.attachmentIds.length&&!(bDraft.quotes?.length))
   const stillOwnsComposer=!!(
    bEmpty
    &&matchesView()
    &&selected
    &&(!originViewId||selected.viewId===originViewId)
    &&(!originFormId||!selected.new||selected.formId===originFormId)
    &&selected.draftId===originDraftId
   )
   if(stillOwnsComposer){
    // First attempt with empty B on the SAME active view: restore A cleanly into composer and dismiss pending shell
    msgQueue.dismiss(sub.submissionId)
    uploadMgr.bindToSubmission(sub.attachmentIds||[],'')
    if(sub.followUpDraftId)draftMgr.clearAwaitingBind(sub.followUpDraftId)
    draftMgr.edit(bDraft.draftId,{text:typeof sub.rawUserText==='string'?sub.rawUserText:sub.text,quotes:Array.isArray(sub.quotes)?sub.quotes:[]})
    for(const a of (sub.attachmentIds||[]))draftMgr.addAttachment(bDraft.draftId,a)
    bindViewToDraft(selected,draftMgr.get(bDraft.draftId)||bDraft,{restoreSelection:false})
   }else{
    // User already left / opened C (W2) OR B was already edited OR retry/copy path:
    // Keep C 100% active & writable; clean empty awaitingBind shell B (or back up non-empty B); preserve A as recoverable save_failed!
    if(bDraft&&!bDraft.inBackup&&bDraft.awaitingBind){
     if(!draftMgr.isNonEmptyDraft(bDraft))draftMgr.discard(bDraft.draftId)
     else draftMgr.releaseAwaitingBind(bDraft.draftId)
    }
    msgQueue.markSaveFailed(sub.submissionId,'本机加密保存失败，未发送到电脑，原内容已保留可重试')
   }
   if(matchesView()){
    selected.submitting=false;selected.streaming=false;selected.live=null;selected.liveDom=null
    if(selected.new)renderNewFormSubmissions(selected)
    else renderMessages(selected)
    paintState(selected)
   }else if(selected&&selected.new){
    renderNewFormSubmissions(selected)
    renderDraftBackupBar(selected)
    paintState(selected)
   }
   notice('本机加密保存失败，未发送给电脑，原内容已保留可重试')
   return
  }
 }

 if(matchesView()){
  const s=selected
  // C2 (0.7.9): Starting a new turn IMMEDIATELY invalidates any stale pending abort from an earlier turn!
  invalidatePendingAbort(s)
  s.parameters=sub.model?`请求: ${sub.modelName||sub.model}`:''
  s.partial='';s.draft=sub.text;s.reading=false;s.submitting=true;s.streaming=false;s.receipt=''
  s.turnScopedAbort=s.r?.kind==='Pi'?false:null;s.turnAbortReason=s.r?.kind==='Pi'?'pi_turn_binding_pending':''
  s.pendingReqId=sub.clientRequestId
  const attNames=(sub.attachments||[]).map(a=>a.name)
  s.live={
   submissionId:sub.submissionId,
   userText:attNames.length?`${sub.text}\n\n[附件: ${attNames.join(', ')}]`:sub.text,
   thinking:'',text:'',tools:[],
   status:isNew?'正在发起新会话…':'正在发送…',
   thinkOpen:true
  }
  if(isNew){
   by('newForm').hidden=true;by('messages').hidden=false
   by('title').textContent=sub.text.slice(0,30)
   by('from').textContent=[s.d.name,harnessMeta(s.r.kind,s.d).name,s.project?.name].filter(Boolean).join(' · ')
  }
  renderMessages(s);paintState(s)
 }

 let r=await call(isNew?'create':'send',payload)

 // P2 (0.7.5) + R1/R2 (0.7.7) + N1 (0.7.8): Handle uncertain response strictly by sub.clientRequestId!
 if(r.error==='uncertain'&&d.apiVersion>=2){
  msgQueue.applyOutcome({host:d.host,pairId:d.pairId||'',clientRequestId:sub.clientRequestId,status:'checking',error:'uncertain'})
  if(matchesView()){
   selected.uncertainReq={host:d.host,pairId:d.pairId||'',cid:sub.clientRequestId,draft:sub.text,isNew,draftEdited:!!(by('message').value.trim())}
  }
  let lk=await call('tasksLookup',{host:d.host,clientRequestId:sub.clientRequestId})
  if(lk.found&&lk.inFlight){
   if(matchesView()){selected.receipt='电脑端正在处理并建档，正在核对回执…';paintState(selected)}
   await new Promise(ok=>setTimeout(ok,1200))
   lk=await call('tasksLookup',{host:d.host,clientRequestId:sub.clientRequestId})
  }
  if(lk.found&&lk.inFlight){
   msgQueue.applyOutcome({host:d.host,pairId:d.pairId||'',clientRequestId:sub.clientRequestId,status:'checking',error:'inFlight',errorDetail:'电脑端仍在处理建档，将在后台自动核对'})
   if(matchesView()){
    selected.submitting=false;selected.streaming=false;selected.live=null;selected.liveDom=null
    selected.receipt='电脑端仍在处理上次提交，原消息保留在上方可核对（不影响继续输入）'
    renderMessages(selected);paintState(selected)
   }
   schedulePendingReconcile(3000,d.host)
   syncDeviceTasks(d,false)
   return
  }
  if(lk.found&&lk.task){
   applyTaskEventToDevice(d,{type:'task_updated',pairId:d.pairId,generation:lk.generation||'',payload:{task:lk.task}})
   const rec=recoverSessionFromLookup(d,sub.clientRequestId,lk,{fromDelayed:false,source:'uncertain_lookup'})
   if(rec.activeRun&&rec.originViewActive){
    r={ok:true,runId:lk.task.taskId,task:lk.task,row:rec.boundRow,idempotent:true}
   }else{
    return
   }
  }else{
   msgQueue.applyOutcome({
    host:d.host,pairId:d.pairId||'',clientRequestId:sub.clientRequestId,status:'checking',
    error:lk.error||'uncertain',
    errorDetail:lk.error?'查询回执超时，90 秒内自动复查（重试将沿用同一编号）':'尚未查到回执，90 秒内自动复查（重试将沿用同一编号）'
   })
   if(matchesView()){
    selected.submitting=false;selected.streaming=false;selected.live=null;selected.liveDom=null
    selected.receipt=lk.error
     ?'查询回执超时，原请求已留存待核对（当前输入不受影响）'
     :'尚未查到回执，原请求已留存待核对（当前输入不受影响）'
    if(selected.new){
     by('newForm').hidden=false;by('messages').hidden=true
     renderNewFormSubmissions(selected)
    }else{
     renderMessages(selected)
    }
    paintState(selected)
   }
   schedulePendingReconcile(4000,d.host)
   syncDeviceTasks(d,false)
   return
  }
 }

 if(r.ok&&r.runId){
  // N1 (0.7.8): Single receipt handler transitions form->thread AND attaches ONE stream using fresh updated sub!
  applyUnifiedReceipt({
   d,
   clientRequestId:sub.clientRequestId,
   taskId:r.runId,
   task:r.task||null,
   row:r.row||null,
   status:'accepted',
   source:'http_response'
  })
  refresh();syncDeviceTasks(d,false)
 }else if(r.ok){
  const u=applyUnifiedReceipt({
   d,
   clientRequestId:sub.clientRequestId,
   taskId:r.task?.taskId||'',
   task:r.task||null,
   row:r.row||null,
   status:'accepted',
   source:'http_response'
  })
  if(u.originViewActive&&selected){
   const s=selected
   s.submitting=false;s.pendingReqId=''
   s.streaming=false;s.live=null;s.liveDom=null
   if(isNew&&r.row&&s.new){openChat(s.d,r.row);refresh();return}
   s.receipt='已提交，等待更新';poll(true)
  }else{
   refresh()
  }
 }else{
  const errCode=r.error||'failed'
  // D3 (0.7.9): On explicit create rejection (e.g. busy/invalid), release awaitingBind on follow-up B
  // so B is NEVER trapped as an unreachable orphan after leaving & re-opening the project!
  if(isNew&&sub.followUpDraftId){
   const rel=draftMgr.releaseAwaitingBind(sub.followUpDraftId)
   if(rel.outcome==='backed_up'&&selected&&selected.new&&selected.project?.id===sub.projectId){
    renderDraftBackupBar(selected)
   }
  }
  msgQueue.applyOutcome({
   host:d.host,pairId:d.pairId||'',clientRequestId:sub.clientRequestId,
   status:'rejected',error:errCode,
   errorDetail:errCode==='changed'?'电脑端历史已更新，请先核对再决定是否作为新消息发送':(errors[errCode]||'电脑拒绝了本次提交')
  })
  persistEncryptedDraftsNow().catch(()=>{})
  if(matchesView()){
   const s=selected
   s.submitting=false
   s.live=null;s.liveDom=null
   finishStream(s,errCode)
   renderDraftBackupBar(s)
   if(!isNew){
    renderMessages(s)
    if(errCode==='changed'||errCode==='busy')poll(true)
   }
  }
 }
}

async function pollAbortStatus(s,target,startedAt){
 if(!abortTargetStillMatches(s,target))return
 const elapsed=Date.now()-startedAt
 if(elapsed>=10000){
  s.abortHint='中止未确认，正在核对'
  s.receipt='中止未确认，正在核对'
  paintState(s)
 }
 const st=await call('abortStatus',{host:target.host,actionId:target.actionId}).catch(()=>null)
 if(!abortTargetStillMatches(s,target))return
 if(st?.found&&st.outcome==='aborted'){
  invalidatePendingAbort(s);s.receipt='已中止'
  notice('已中止当前轮次');if(!s.streaming)poll(true);paintState(s);return
 }
 if(st?.found&&st.outcome==='already_completed'){
  if(s.streaming&&s.runId===target.runId){stopLiveStream();s.streaming=false;s.runId=null;s.live=null;s.liveDom=null}
  invalidatePendingAbort(s);s.receipt='任务已完成（自然结束）'
  notice('任务已完成（自然结束）');poll(true);paintState(s);return
 }
 if(st?.found&&st.outcome==='already_failed'){
  if(s.streaming&&s.runId===target.runId){stopLiveStream();s.streaming=false;s.runId=null;s.live=null;s.liveDom=null}
  invalidatePendingAbort(s);s.receipt='任务已失败结束'
  notice('任务已失败结束');poll(true);paintState(s);return
 }
 if(st?.found&&st.outcome==='unconfirmed'&&st.reason==='task_verify'){
  invalidatePendingAbort(s);s.receipt='任务结果待核实，未重发中止'
  notice(s.receipt);if(!s.streaming)poll(true);paintState(s);return
 }
 if(st?.found&&st.outcome==='turn_changed'){
  invalidatePendingAbort(s);s.receipt='任务轮次已变化，未影响新一轮'
  notice(s.receipt);if(!s.streaming)poll(true);paintState(s);return
 }
 if(elapsed<30000&&s.aborting&&abortTargetStillMatches(s,target)){
  clearTimeout(s.abortTimer)
  s.abortTimer=setTimeout(()=>pollAbortStatus(s,target,startedAt),2000)
 }else if(s.aborting&&abortTargetStillMatches(s,target)){
  invalidatePendingAbort(s)
  s.receipt='中止未确认，请刷新或核对电脑端状态'
  paintState(s)
 }
}

by('send').onclick=async()=>{
 const s=selected
 if(!s)return
 const isRunning=!!(s.streaming||(!s.new&&s.history?.busy))
 if(isRunning){
  const abortCap=resolveAbortCapability(s)
  if(!abortCap.canAbort){
   notice(abortReasonText(abortCap.reason))
   return
  }
  if(s.aborting)return
  if(abortCap.runSource==='pi_extension'){
   const target=abortCap.target
   const pair=s.d.pairId,thread=s.r.id
   ask('停止当前 Pi 任务？','只停止 '+s.d.name+' 上的这一轮（'+target.turnId.slice(0,6)+'）。尚未提交的追问将取消。','确认停止',async()=>{
    if(selected!==s||s.aborting||pair!==s.d.pairId||thread!==s.r.id||piFollowUpTarget(s)?.turnId!==target.turnId){notice('轮次已变化，未停止');return}
    s.aborting=true;paintState(s)
    const res=await call('abort',{host:s.d.host,id:thread,protocol:target.protocol,actionId:genReqId('abt'),
     expectedInstanceId:target.instanceId,expectedTurnId:target.turnId}).catch(()=>null)
    s.aborting=false
    if(selected!==s)return
    notice(res?.confirmed&&res?.outcome==='aborted'?'Pi 已确认停止':res?.error==='turn_changed'||res?.outcome==='turn_changed'?'轮次已变化，未停止':'尚未确认停止，请核对原会话')
    hydrateThreadNativeQueue(s);paintState(s);if(!s.streaming)poll(true)
   })
   return
  }
  const actionId=genReqId('abt')
  const startedAt=Date.now()
  const runId=s.runId||abortCap.runId||''
  const isSelfManaged=abortCap.runSource==='agenthub'&&!!runId
  // C2 (0.7.9): Pin full target identity at click time so late responses/polls NEVER disrupt a subsequent turn!
  const abortTarget={
   actionId,
   host:s.d.host,
   pairId:s.d.pairId||'',
   threadId:s.r?.id||'',
   runId:isSelfManaged?runId:'',
   abortRef:!isSelfManaged?(abortCap.abortRef||''):'',
   viewId:s.viewId||0
  }
  clearTimeout(s.abortTimer);s.abortTimer=null
  s.aborting=true;s.abortActionId=actionId;s.abortTarget=abortTarget;s.abortHint='正在请求中止…'
  paintState(s);notice('正在请求中止…')
  const abortPayload={
   host:abortTarget.host,
   id:abortTarget.threadId,
   ...(abortTarget.runId?{runId:abortTarget.runId}:{}),
   actionId,
   ...(abortTarget.abortRef?{abortRef:abortTarget.abortRef}:{})
  }
  const r=await call('abort',abortPayload)
  if(!abortTargetStillMatches(s,abortTarget))return
  const outcome=r.outcome||(r.stopped?'aborted':r.accepted?'requested':'')
  if(outcome==='aborted'){
   invalidatePendingAbort(s);s.receipt='已中止'
   notice('已中止当前轮次');if(!s.streaming)poll(true)
  }else if(outcome==='already_completed'){
   if(s.streaming&&s.runId===abortTarget.runId){stopLiveStream();s.streaming=false;s.runId=null;s.live=null;s.liveDom=null}
   invalidatePendingAbort(s);s.receipt='任务已完成（自然结束）'
   notice('任务已完成（自然结束）');poll(true)
  }else if(outcome==='already_failed'){
   if(s.streaming&&s.runId===abortTarget.runId){stopLiveStream();s.streaming=false;s.runId=null;s.live=null;s.liveDom=null}
   invalidatePendingAbort(s);s.receipt='任务已失败结束'
   notice('任务已失败结束');poll(true)
  }else if(outcome==='unconfirmed'&&r.reason==='task_verify'){
   invalidatePendingAbort(s);s.receipt='任务结果待核实，未重发中止'
   notice(s.receipt);if(!s.streaming)poll(true)
  }else if(outcome==='turn_changed'||r.stale){
   invalidatePendingAbort(s);s.receipt='任务轮次已变化，未影响新一轮'
   notice('原轮次已变化，未影响当前新轮次');if(!s.streaming)poll(true)
  }else if(outcome==='cannot_abort'){
   invalidatePendingAbort(s);s.receipt=abortReasonText(r.reason||r.error)
   notice(s.receipt);if(!s.streaming)poll(true)
  }else if(outcome==='requested'||outcome==='unconfirmed'||r.error==='timeout'||r.error==='tls'||r.error==='offline'){
   s.abortHint=outcome==='requested'?'已请求中止，等待电脑确认':'中止未确认，正在核对'
   s.receipt=s.abortHint
   notice(s.receipt)
   if(!s.streaming)poll(true)
   if(s.d.serverFeatures?.turnAbort){
    clearTimeout(s.abortTimer)
    s.abortTimer=setTimeout(()=>pollAbortStatus(s,abortTarget,startedAt),2000)
   }else{invalidatePendingAbort(s)}
  }else{
   invalidatePendingAbort(s)
   s.receipt=errors[r.error]||'中止未确认，任务可能仍在运行'
   notice(s.receipt);if(!s.streaming)poll(true)
  }
  paintState(s);return
 }
 const rawUserText=by('message').value
 const quotes=currentQuotes(s)
 const Q=window.AgentHubQuotes
 const composed=composeActiveMessage(s)
 if(composed.overflow>0){
  notice(`最终发送内容超出 8,000 字上限 ${composed.overflow} 字，请缩短后再发送`)
  paintState(s);return
 }
 if(Q&&quotes.length){
  const srcVers=collectLiveSourceVersions(s,quotes)
  const qv=Q.validateQuotesForSend({quotes,target:currentTargetSpec(s),activeDevices:new Map(devices.map(d=>[d.host,d])),sourceVersions:srcVers})
  if(!qv.ok){
   notice(qv.message||'引用来源或目标待核对')
   if(qv.reason==='cross_host_unconfirmed'&&qv.quote)openCrossHostConfirmSheet(s,qv.quote)
   else if(qv.reason==='source_changed'&&qv.quote)openSourceChangedConfirmSheet(s,qv.quote,srcVers.get(qv.quote.quoteId)||'')
   paintState(s);return
  }
 }
 const text=composed.finalText
 if(!text||s.streaming||s.error||pendingPiDraft(s)||by('send').disabled)return
 const atts=currentAttachments(s)
 if(atts.some(a=>a.status!=='ready'||!a.uploadId)){
  notice('附件尚未全部校验就绪，请等待或移除异常附件')
  return
 }
 if(atts.length&&s.d.apiVersion<2){
  notice('该电脑服务端版本较低，不支持附件发送，请先升级电脑端或移除附件')
  return
 }
 // S1 + D3 (0.7.8): Comprehensive pre-send ownership verification (host, pairId, kind, formId, scopeType, projectId/threadId)!
 const curD=currentDraft(s)
 const draftMatchesTarget=!!(
  curD
  &&curD.host===s.d.host
  &&(!curD.pairId||!s.d.pairId||curD.pairId===s.d.pairId)
  &&(!curD.kind||!s.r.kind||curD.kind===s.r.kind)
  &&(s.new
   ?(curD.scopeType==='new_project'&&curD.projectId===(s.project?.id||'')&&(!s.formId||!curD.formId||curD.formId===s.formId))
   :(curD.scopeType==='thread'&&curD.threadId===(s.r.id||'')))
 )
 if(!draftMatchesTarget){
  notice('当前草稿归属与页面目标不一致，已暂停发送并保留输入，请核对后再发')
  return
 }
 // Persist latest edits before detaching draft A -> fresh draft B
 saveChatDraft(s)
 const det=draftMgr.detachForSend(s.draftId)
 if(!det)return
 const isNew=!!s.new
 const enq=msgQueue.enqueue({
  host:s.d.host,
  pairId:s.d.pairId||'',
  op:isNew?'create':'send',
  kind:s.r.kind,
  threadId:isNew?'':s.r.id,
  formId:s.formId||det.detached?.formId||'',
  followUpDraftId:det.nextDraft.draftId,
  viewId:s.viewId||0,
  projectId:isNew?(s.project?.id||''):(s.r.projectId||''),
  rootId:resolveActiveChatRootId(s),
  revision:isNew?'':(s.history?.revision||''),
  model:s.modelObj?.id||'',
  modelName:s.modelObj?.name||'',
  effort:s.effort||'',
  text,
  rawUserText,
  quotes:det.snapshot?.quotes||[],
  attachmentIds:atts.map(a=>a.attId),
  attachments:atts.map(a=>({attId:a.attId,uploadId:a.uploadId,name:a.name,sha256:a.sha256,size:a.size,isImage:a.isImage}))
 })
 if(!enq.ok){
  // Restore draft if blocked by concurrent double-click
  draftMgr.edit(det.nextDraft.draftId,{text:rawUserText,quotes:det.snapshot?.quotes||[]})
  for(const a of atts)draftMgr.addAttachment(det.nextDraft.draftId,a.attId)
  s.draftId=det.nextDraft.draftId
  syncComposerFromDraft(s)
  notice('上一条消息正在发送中，请稍候')
  return
 }
 // D3 (0.7.8): Mark follow-up draft B awaiting bind so re-opening the same project never silently steals B!
 if(isNew){
  draftMgr.markAwaitingBind(det.nextDraft.draftId,{
   submissionId:enq.submission.submissionId,
   clientRequestId:enq.submission.clientRequestId
  })
 }
 // Bind attachments to submission A so editing B or switching pages NEVER cancels A's uploads!
 uploadMgr.bindToSubmission(atts.map(a=>a.attId),enq.submission.submissionId)
 // Switch composer immediately to brand-new empty draft B (user can keep typing B while A persists & sends)!
 s.draftId=det.nextDraft.draftId
 by('message').value='';autoGrow()
 renderQuotes(s)
 renderAttachments(s)
 renderDraftBackupBar(s)
 // D4 (0.7.8): Encrypted pre-send save gate runs inside executeSubmission() for ALL send/retry/copy paths!
 await executeSubmission(enq.submission,msgQueue.buildPayload(enq.submission),s)
}

window.foreground=v=>{
 active=v
 if(!v){
  if(view==='chat'&&selected){
   flushReadingPositionBeforeLeave(selected)
   saveChatDraft(selected)
  }
  persistEncryptedDraftsNow().catch(()=>{})
  stopFileVersionPoll()
  stopAllTaskStreams();stopCollabRefresh();return
 }
 if(fileViewerState.open)startFileVersionPoll()
 if(devices.length){
  call('watchState',{}).then(ws=>{if(ws&&!ws.error){watchState={...watchState,...ws};renderWatchControls()}}).catch(()=>{})
  if(view==='chat'&&selected&&selected.streaming&&selected.runId&&!activeStream&&selected.d.online&&!selected.d.authError&&!selected.d.connUncertain){
   attachStream(selected,selected.runId)
  }
  orderedReconnectRecovery({reason:'foreground'}).catch(()=>{})
 }
}

setInterval(()=>{
 if(!active)return
 if(selected){
  paintOutputRate(selected)
  document.querySelectorAll('.toolDur[data-started-at]').forEach(el=>{
   const start=Number(el.dataset.startedAt)||toolNow()
   const elapsed=Math.max(0,toolNow()-start)
   el.textContent=fmtDur(elapsed)
   const card=el.closest('.toolCard')
   if(card&&elapsed>=30000)card.classList.add('slow')
  })
 }
 // Issue B + Spec 4: Automatically revoke expired pending interactions in BOTH list AND open interaction sheets!
 let expiredRemoved=false
 for(const d of devices){
  const ts=d.taskSync
  if(!ts||!ts.interactions?.length)continue
  const before=ts.interactions.length
  ts.interactions=ts.interactions.filter(i=>!(i.status==='pending'&&i.expiresAt<=taskNow(d)))
  if(ts.interactions.length!==before)expiredRemoved=true
 }
 for(const sh of trackedInteractionSheets())sh.tick()
 if(expiredRemoved){
  updateTasksBadge()
  if(isTasksVisible())renderTasks()
 }else if(isTasksVisible()){
  tickBoard()
  document.querySelectorAll('.countdownPill[data-expires-at]').forEach(el=>{
   const left=Math.max(0,Math.ceil((Number(el.dataset.expiresAt)-taskNow(el.device))/1000))
   el.textContent=left+'s'
  })
 }
},500)
setInterval(()=>{
 if(!active||!selected||selected.new||selected.streaming)return
 const interval=selected.history?.busy?2000:5000
 if(Date.now()-lastChatPollAt>=interval)poll()
},1000)
setInterval(()=>{if(active&&['inbox','devices'].includes(view))refresh({skipAuthError:true})},12000)
setInterval(()=>{if(active)reconcileStalledUploads()},10000)

// R3 (0.7.7): Read-only lookup for restored encrypted submissions on boot (NEVER auto-resends!)
async function reconcileRestoredQueue(){
 const restored=msgQueue.listAll().filter(x=>x.status==='verify'||x.status==='checking'||(x.status==='accepted'&&x.boundStatus==='pending_bind'))
 for(const sub of restored){
  const d=devices.find(x=>x.host===sub.host)
  if(!d||!d.online||d.apiVersion<2)continue
  const lk=await call('tasksLookup',{host:d.host,clientRequestId:sub.clientRequestId}).catch(()=>null)
  if(lk?.found&&lk.task){
   applyTaskEventToDevice(d,{type:'task_updated',pairId:d.pairId,generation:lk.generation||'',payload:{task:lk.task}})
   applyUnifiedReceipt({
    d,
    clientRequestId:sub.clientRequestId,
    taskId:lk.task.taskId||'',
    task:lk.task,
    row:lk.row||null,
    status:'accepted',
    source:'boot_reconcile',
    fromDelayed:true
   })
  }
 }
}

// === WORKSPACE FILE BROWSER & IN-APP VIEWER (v0.10.0) ===
function fileBadgeInfo(ent){
 if(ent.isDir)return {cls:'dir',label:''}
 const ext=String(ent.ext||'').toLowerCase()
 if(ent.kind==='markdown')return {cls:'md',label:'M↓'}
 if(ent.kind==='html')return {cls:'html',label:'</>'}
 if(ent.kind==='image')return {cls:'img',label:'IMG'}
 if(ext==='.json'||ext==='.jsonl')return {cls:'',label:'{}'}
 if(ext==='.py')return {cls:'',label:'PY'}
 if(ext==='.js'||ext==='.mjs'||ext==='.cjs')return {cls:'',label:'JS'}
 if(ext==='.ts'||ext==='.tsx')return {cls:'',label:'TS'}
 if(ext==='.css'||ext==='.scss')return {cls:'',label:'CSS'}
 if(ext==='.pdf')return {cls:'',label:'PDF'}
 if(ext==='.csv'||ext==='.xlsx')return {cls:'',label:'CSV'}
 if(ext==='.docx')return {cls:'',label:'DOC'}
 if(ent.kind==='audio')return {cls:'img',label:'AUD'}
 if(ext==='.sh'||ext==='.ps1')return {cls:'',label:'SH'}
 return {cls:'',label:(ext.replace('.','').slice(0,3)||'TXT').toUpperCase()}
}

function sanitizeHtmlForPreview(rawHtml){
 const safeCsp='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:;">'
 const baseCss='<style>html,body{margin:0;padding:14px 16px 32px;background:#fff;color:#1a1a1a;font:14px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}pre{overflow-x:auto;padding:10px;border-radius:6px;background:#f5f6f8}table{border-collapse:collapse;max-width:100%;display:block;overflow-x:auto}th,td{border:1px solid #e0e0e0;padding:6px 10px;text-align:left}</style>'
 try{
  const parser=new DOMParser()
  const doc=parser.parseFromString(String(rawHtml||''),'text/html')
  // M1: Block <template>, <svg>, <math>, <style> in addition to script/iframe/object/embed/meta/link/media
  const blockedTags=['script','noscript','template','svg','math','style','iframe','frame','frameset','object','embed','applet','base','meta','link','audio','video','source']
  for(const tag of blockedTags){
   doc.querySelectorAll(tag).forEach(n=>n.remove())
  }
  const urlAttrs=new Set(['href','src','srcset','action','formaction','xlink:href','poster','data'])
  doc.querySelectorAll('*').forEach(node=>{
   for(const attr of [...node.attributes]){
    const name=attr.name.toLowerCase()
    const val=String(attr.value||'').trim()
    if(name.startsWith('on')){node.removeAttribute(attr.name);continue}
    if(name==='style'){
     if(/url\s*\(|@import|expression\s*\(|behavior\s*:/i.test(val))node.removeAttribute(attr.name)
     continue
    }
    if(urlAttrs.has(name)){
     const low=val.toLowerCase().replace(/[\x00-\x20]+/g,'')
     const allowAnchor=name==='href'&&node.tagName==='A'&&low.startsWith('#')
     const allowImgData=name==='src'&&node.tagName==='IMG'&&/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(low)
     if(!allowAnchor&&!allowImgData){
      node.removeAttribute(attr.name)
     }
    }
   }
  })
  const bodyHtml=doc.body?doc.body.innerHTML:''
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${safeCsp}${baseCss}</head><body>${bodyHtml}</body></html>`
 }catch{
  const esc=String(rawHtml||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
  return `<!doctype html><html><head><meta charset="utf-8">${safeCsp}${baseCss}</head><body><pre>${esc}</pre></body></html>`
 }
}

function renderFileDeviceRail(){
 const rail=by('fileDeviceRail')
 if(!rail)return
 if(devices.length<=1){rail.hidden=true;return}
 rail.hidden=false
 rail.textContent=''
 for(const d of devices){
  const b=el('button','devPill'+(fileState.host===d.host?' on':''))
  b.type='button'
  b.append(el('span','dot '+(d.online?'live':''),d.name))
  b.onclick=()=>{
   if(fileState.host!==d.host){
    // M1 + M2: Stop foreground file stat poll & clear Git state immediately on computer switch!
    stopFileVersionPoll()
    clearGitState('')
    fileState.host=d.host
    fileState.preferredRootId=''
    fileState.preferredWorkspace=''
    fileState.roots=[];fileState.rootId='';fileState.rootName='';fileState.entries=[];fileState.path='';fileState.hasParent=false
    loadFileRoots(d,true)
   }
  }
  rail.append(b)
 }
}

function renderFileList(){
 const listEl=by('fileList')
 const rootLbl=by('fileRootLabel')
 const pathEl=by('filePathText')
 const upBtn=by('fileUpBtn')
 const uploadBtn=by('fileUploadBtn')
 const hidBtn=by('fileHiddenBtn')
 if(!listEl)return
 renderFileDeviceRail()
 if(rootLbl)rootLbl.textContent=fileState.rootName||(fileState.loading?'读取工作区…':'暂无工作区')
 if(pathEl)pathEl.textContent=fileState.path?`/${fileState.path}`:'/'
 if(upBtn)upBtn.disabled=!fileState.hasParent||fileState.loading
 if(uploadBtn)uploadBtn.disabled=!fileState.rootId||fileState.loading||!fileState.controlAllowed
 if(hidBtn){
  hidBtn.classList.toggle('on',!!fileState.showHidden)
  hidBtn.setAttribute('aria-pressed',String(!!fileState.showHidden))
 }
 listEl.textContent=''
 if(fileState.loading&&!fileState.entries.length){
  listEl.append(el('div','emptyState','正在读取目录…'))
  return
 }
 if(fileState.error){
  listEl.append(el('div','emptyState',errors[fileState.error]||'当前电脑暂不支持工作区文件浏览，请升级电脑端服务到 v0.10.0'))
  return
 }
 if(!fileState.rootId){
  listEl.append(el('div','emptyState','暂无可浏览的工作区目录'))
  return
 }
 const q=fileState.filter.trim().toLowerCase()
 const shown=q?fileState.entries.filter(e=>e.name.toLowerCase().includes(q)):fileState.entries
 if(!shown.length){
  listEl.append(el('div','emptyState',q?'没有匹配的文件':'当前目录为空'))
  return
 }
 const activeRel=fileViewerState.open&&fileViewerState.host===fileState.host&&fileViewerState.rootId===fileState.rootId?fileViewerState.relPath:''
 for(const ent of shown){
  const b=el('button','fileRow'+(activeRel===ent.relPath?' activeFile':''))
  b.type='button'
  const bi=fileBadgeInfo(ent)
  const bdg=el('span','fileBadge'+(bi.cls?' '+bi.cls:''),bi.label)
  if(ent.isDir)bdg.append(icon('folder'))
  b.append(bdg,el('span','fileRowName',ent.name))
  if(ent.isDir){
   b.append(el('span','fileRowChev','›'))
   b.onclick=()=>loadFileDir(ent.relPath)
  }else{
   b.append(el('span','fileRowMeta',fmtSize(ent.size)))
   b.onclick=()=>openWorkspaceFile(ent)
  }
  listEl.append(b)
 }
}

async function loadFileRoots(d,force=false){
 if(!d)return
 // M2: Increment fileReqSeq BEFORE any early return (including !d.online) so slow previous-device responses cannot overwrite state!
 const reqId=++fileReqSeq
 fileState.host=d.host
 if(!d.online){
  fileState.loading=false;fileState.error='offline';fileState.roots=[];fileState.rootId='';fileState.rootName='';fileState.entries=[];fileState.path='';fileState.hasParent=false
  clearGitState('offline')
  renderFileList()
  return
 }
 fileState.loading=true;fileState.error=''
 clearGitState('')
 renderFileList()
 const res=await call('filesRoots',{host:d.host}).catch(()=>({error:'offline'}))
 if(reqId!==fileReqSeq)return
 if(res?.error){
  fileState.loading=false;fileState.error=res.error;fileState.roots=[];fileState.rootId='';fileState.rootName='';fileState.entries=[]
  clearGitState(res.error)
  renderFileList()
  return
 }
 fileState.loadedHost=d.host
 fileState.roots=Array.isArray(res.roots)?res.roots:[]
 fileState.uploadAllowed=!!res.upload
 fileState.controlAllowed=!!res.control
 let target=null
 if(fileState.preferredRootId)target=fileState.roots.find(r=>r.id===fileState.preferredRootId)
 if(!target&&fileState.preferredWorkspace){
  const want=fileState.preferredWorkspace.toLowerCase()
  target=fileState.roots.find(r=>String(r.name||'').toLowerCase()===want||String(r.name||'').toLowerCase().endsWith('/ '+want))
 }
 if(!target&&!force&&fileState.rootId)target=fileState.roots.find(r=>r.id===fileState.rootId)
 if(!target)target=fileState.roots[0]||null
 fileState.preferredRootId='';fileState.preferredWorkspace=''
 if(!target){
  fileState.loading=false;fileState.rootId='';fileState.rootName='';fileState.entries=[];fileState.path='';fileState.hasParent=false
  clearGitState('')
  renderFileList()
  return
 }
 const sameRoot=target.id===fileState.rootId
 fileState.rootId=target.id
 fileState.rootName=target.name
 await loadFileDir(sameRoot&&!force?fileState.path:'')
 if(gitState.mode==='changes')loadGitSummary(true)
}

async function loadFileDir(relPath=''){
 const d=devices.find(x=>x.host===fileState.host)
 if(!d||!fileState.rootId)return
 const reqId=++fileReqSeq
 fileState.loading=true;fileState.error=''
 renderFileList()
 const res=await call('filesList',{
  host:d.host,
  rootId:fileState.rootId,
  path:relPath||'',
  showHidden:!!fileState.showHidden
 }).catch(()=>({error:'offline'}))
 if(reqId!==fileReqSeq)return
 fileState.loading=false
 if(res?.error){
  fileState.error=res.error;fileState.entries=[]
  renderFileList()
  return
 }
 fileState.path=res.path||''
 fileState.parentPath=res.parentPath||''
 fileState.hasParent=!!res.hasParent
 fileState.uploadAllowed=res.upload!==undefined?!!res.upload:fileState.uploadAllowed
 fileState.controlAllowed=res.control!==undefined?!!res.control:fileState.controlAllowed
 fileState.entries=Array.isArray(res.entries)?res.entries:[]
 fileState.filter=''
 if(by('fileFilter'))by('fileFilter').value=''
 renderFileList()
}

function ensureFilesLoaded(force=false){
 if(!devices.length){
  fileState.loading=false;fileState.error='';fileState.roots=[];fileState.entries=[]
  renderFileList()
  return
 }
 let d=devices.find(x=>x.host===fileState.host&&x.online)
 if(!d&&selected?.d?.online)d=selected.d
 if(!d)d=devices.find(x=>x.online)||devices[0]
 if(!d)return
 const needsReload=force||fileState.loadedHost!==d.host||!fileState.roots.length||!!fileState.preferredRootId||!!fileState.preferredWorkspace
 if(needsReload)loadFileRoots(d,force)
 else renderFileList()
}

function openCurrentWorkspaceFiles(){
 const s=selected
 if(s?.d){
  fileState.host=s.d.host
  if(s.new){
   fileState.preferredRootId=s.project?.rootId||''
   fileState.preferredWorkspace=s.project?.name||''
  }else{
   fileState.preferredRootId=resolveActiveChatRootId(s)
   fileState.preferredWorkspace=s.r?.workspace||''
  }
 }
 if(!isSplitLayout()&&view==='chat'){
  openDrawer('files')
 }else{
  switchSidebarTab('files')
 }
}

function resolveActiveChatRootId(s){
 if(!s)return ''
 if(s.new){
  if(!s.project)return ''
  if(s.project.rootId)return String(s.project.rootId).trim()
  if(s.project.id&&fileState.host===s.d?.host&&fileState.roots.length){
   const matches=fileState.roots.filter(r=>Array.isArray(r.projectIds)&&r.projectIds.includes(s.project.id))
   if(matches.length===1)return String(matches[0].id||'').trim()
  }
  return ''
 }
 const directRoot=String(s.r?.rootId||s.history?.rootId||'').trim()
 if(directRoot)return directRoot
 const pid=String(s.r?.projectId||s.history?.projectId||'').trim()
 if(pid&&fileState.host===s.d?.host&&fileState.roots.length){
  const matches=fileState.roots.filter(r=>Array.isArray(r.projectIds)&&r.projectIds.includes(pid))
  if(matches.length===1)return String(matches[0].id||'').trim()
 }
 return ''
}

function canQuoteFileIntoTarget(fv,s){
 if(!s||view!=='chat')return {ok:false,reason:'no_chat'}
 if(!s.new&&s.history?.direct===false)return {ok:false,reason:'readonly'}
 if(by('composerWrap')?.hidden||by('message').disabled)return {ok:false,reason:'readonly'}
 const fvHost=String(fv?.host||'').trim()
 const sHost=String(s.d?.host||'').trim()
 if(!fvHost||!sHost||fvHost!==sHost)return {ok:false,reason:'host_mismatch'}
 const fvPair=String(fv?.pairId||'').trim()
 const sPair=String(s.d?.pairId||'').trim()
 if((fvPair||sPair)&&fvPair!==sPair)return {ok:false,reason:'pair_mismatch'}
 const fvRoot=String(fv?.rootId||'').trim()
 if(!fvRoot)return {ok:false,reason:'root_unknown'}
 if(s.new&&!s.project)return {ok:false,reason:'new_form_no_project'}
 const targetRoot=resolveActiveChatRootId(s)
 if(!targetRoot)return {ok:false,reason:'root_unknown'}
 if(fvRoot!==targetRoot)return {ok:false,reason:'root_mismatch'}
 return {ok:true,reason:'',targetRoot}
}

let fileStatTimer=null
let fileStatSeq=0

function revokeFileViewerAudioUrl(){
 if(fileViewerState.audioUrl&&String(fileViewerState.audioUrl).startsWith('blob:')){
  try{URL.revokeObjectURL(fileViewerState.audioUrl)}catch{}
 }
 fileViewerState.audioUrl=''
}

function stopFileVersionPoll(){
 clearTimeout(fileStatTimer);fileStatTimer=null
 fileStatSeq++
}

function renderFileRefreshPrompt(){
 const bar=by('fileRefreshPrompt')
 if(!bar)return
 bar.hidden=!(fileViewerState.open&&fileViewerState.hasRemoteUpdate)
}

function startFileVersionPoll(){
 stopFileVersionPoll()
 if(!active||!fileViewerState.open||fileViewerState.loading||fileViewerState.kind==='git_diff'||!fileViewerState.host||!fileViewerState.rootId||!fileViewerState.relPath)return
 const pollMs=Number(window.__fileStatPollMs)>0?Number(window.__fileStatPollMs):3500
 const mySeq=++fileStatSeq
 const snapHost=fileViewerState.host,snapRoot=fileViewerState.rootId,snapPath=fileViewerState.relPath
 const tick=async()=>{
  if(mySeq!==fileStatSeq||!active||!fileViewerState.open||fileViewerState.host!==snapHost||fileViewerState.rootId!==snapRoot||fileViewerState.relPath!==snapPath)return
  const d=devices.find(x=>x.host===snapHost)
  if(!d||!d.online||d.authError){stopFileVersionPoll();return}
  const st=await call('filesStat',{host:snapHost,rootId:snapRoot,path:snapPath}).catch(()=>null)
  if(mySeq!==fileStatSeq||!active||!fileViewerState.open||fileViewerState.host!==snapHost||fileViewerState.rootId!==snapRoot||fileViewerState.relPath!==snapPath)return
  if(st&&!st.error&&st.fileVersion){
   liveFileVersions.set(`${snapHost}|${snapRoot}|${snapPath}`,String(st.fileVersion))
   if(selected&&currentQuotes(selected).length)renderQuotes(selected)
   if(fileViewerState.fileVersion&&st.fileVersion!==fileViewerState.fileVersion){
    fileViewerState.hasRemoteUpdate=true
    fileViewerState.remoteFileVersion=st.fileVersion
    renderFileRefreshPrompt()
   }
  }
  if(mySeq===fileStatSeq&&active&&fileViewerState.open){
   fileStatTimer=setTimeout(tick,pollMs)
  }
 }
 fileStatTimer=setTimeout(tick,pollMs)
}

function closeFileViewer(){
 if(!fileViewerState.open)return
 fileViewSeq++
 stopFileVersionPoll()
 revokeFileViewerAudioUrl()
 fileViewerState.open=false
 fileViewerState.hasRemoteUpdate=false
 renderFileRefreshPrompt()
 syncSplitLayout()
 if(isFilesVisible())renderFileList()
}

const gitState={
 mode:'browse',
 scope:'all',
 loading:false,
 error:'',
 available:true,
 isRepo:true,
 reason:'',
 baselineSha:'',
 baselineShort:'',
 branch:'',
 observedAt:0,
 attribution:'workspace',
 attributionLabel:'工作区改动',
 files:[],
 truncated:false,
 reqSeq:0
}

function clearGitState(err=''){
 gitState.reqSeq++
 gitState.loading=false
 gitState.error=err||''
 gitState.available=true
 gitState.isRepo=true
 gitState.reason=''
 gitState.baselineSha=''
 gitState.baselineShort=''
 gitState.branch=''
 gitState.observedAt=0
 gitState.files=[]
 gitState.truncated=false
 renderGitChanges()
}

function switchFileSubTab(mode){
 gitState.mode=mode==='changes'?'changes':'browse'
 const isChg=gitState.mode==='changes'
 if(by('fileTabBrowse'))by('fileTabBrowse').classList.toggle('on',!isChg)
 if(by('fileTabChanges'))by('fileTabChanges').classList.toggle('on',isChg)
 if(by('filePathBar'))by('filePathBar').hidden=isChg
 if(by('fileList'))by('fileList').hidden=isChg
 if(by('gitChangesPane'))by('gitChangesPane').hidden=!isChg
 if(isChg)loadGitSummary(false)
 else renderFileList()
}

function gitStatusLabel(st){
 return {added:'新增',modified:'修改',deleted:'删除',renamed:'重命名',copied:'复制',untracked:'未跟踪',typechange:'类型变更'}[st]||st||'变更'
}

function renderGitChanges(){
 const metaBar=by('gitMetaBar')
 const listEl=by('gitFileList')
 const badgeEl=by('fileChangesBadge')
 if(badgeEl){
  const cnt=gitState.isRepo&&gitState.available?gitState.files.length:0
  badgeEl.hidden=cnt<=0
  badgeEl.textContent=String(cnt)
 }
 if(!listEl||!metaBar)return
 metaBar.textContent=''
 listEl.textContent=''
 if(gitState.loading&&!gitState.files.length){
  listEl.append(el('div','emptyState','正在只读读取 Git 改动…'))
  return
 }
 if(gitState.error){
  listEl.append(el('div','emptyState',errors[gitState.error]||'读取 Git 改动失败（旧版电脑端或连接异常）'))
  return
 }
 if(!fileState.rootId){
  listEl.append(el('div','emptyState','请先选择一个已授权工作区目录'))
  return
 }
 if(!gitState.available){
  const box=el('div','emptyState')
  box.append(el('p','','当前电脑未检测到 Git 可执行程序，普通文件浏览仍可正常使用。'))
  const back=el('button','ghostSmall','返回文件浏览');back.type='button';back.onclick=()=>switchFileSubTab('browse')
  box.append(back)
  listEl.append(box)
  return
 }
 if(!gitState.isRepo){
  const box=el('div','emptyState')
  box.append(el('p','','当前工作区目录不是 Git 仓库，普通文件浏览仍可正常使用。'))
  const back=el('button','ghostSmall','返回文件浏览');back.type='button';back.onclick=()=>switchFileSubTab('browse')
  box.append(back)
  listEl.append(box)
  return
 }
 metaBar.append(
  el('span','gitAttrBadge',gitState.attributionLabel||'工作区改动'),
  el('span','',`${gitState.branch||'HEAD'} @ ${gitState.baselineShort||'unborn'}`),
  el('span','',gitState.observedAt?`读取于 ${when(gitState.observedAt)}`:'')
 )
 if(gitState.truncated){
  listEl.append(el('div','msgSearchStatus warn','改动文件过多，已截断显示前 200 项'))
 }
 const shown=gitState.files.filter(f=>{
  if(gitState.scope==='staged')return !!f.staged
  if(gitState.scope==='unstaged')return !!f.unstaged
  return true
 })
 if(!shown.length){
  listEl.append(el('div','emptyState',gitState.scope==='all'?'当前工作区暂无未提交改动':'当前筛选条件下无改动文件'))
  return
 }
 for(const f of shown){
  const row=el('button','gitFileRow')
  row.type='button'
  row.dataset.gitRelPath=f.relPath
  row.append(el('span','gitStatusTag '+(f.status||'modified'),gitStatusLabel(f.status)))
  const info=el('div','gitFileInfo')
  info.append(el('strong','',f.relPath))
  const subParts=[]
  if(f.oldRelPath)subParts.push(`原路径：${f.oldRelPath}`)
  if(f.staged&&f.unstaged)subParts.push('已暂存 + 未暂存')
  else if(f.staged)subParts.push('已暂存')
  else if(f.status!=='untracked')subParts.push('未暂存')
  if(f.isBinary)subParts.push('二进制文件')
  if(subParts.length)info.append(el('small','',subParts.join(' · ')))
  row.append(info)
  const stEl=el('div','gitFileStats')
  if(f.isBinary){
   stEl.append(el('span','tag roTag','BIN'))
  }else{
   if(f.additions>0)stEl.append(el('span','gitStatAdd',`+${f.additions}`))
   if(f.deletions>0)stEl.append(el('span','gitStatDel',`-${f.deletions}`))
  }
  row.append(stEl)
  row.onclick=()=>openGitDiffFile(f)
  listEl.append(row)
 }
}

async function loadGitSummary(force=false){
 const d=devices.find(x=>x.host===fileState.host)
 const reqId=++gitState.reqSeq
 if(!d||!fileState.rootId){
  gitState.loading=false;gitState.files=[];gitState.error=!d?'':'';renderGitChanges();return
 }
 if(!d.online){
  gitState.loading=false;gitState.error='offline';gitState.files=[];renderGitChanges();return
 }
 if(d.authError){
  gitState.loading=false;gitState.error=d.authError;gitState.files=[];renderGitChanges();return
 }
 gitState.loading=true;gitState.error=''
 renderGitChanges()
 const res=await call('filesGitSummary',{host:d.host,rootId:fileState.rootId}).catch(()=>({error:'offline'}))
 if(reqId!==gitState.reqSeq)return
 gitState.loading=false
 if(res?.error){
  if(res.error==='unauthorized'||res.error==='certificate')markDeviceAuthError(d,res.error)
  gitState.error=res.error;gitState.files=[]
  renderGitChanges();return
 }
 gitState.available=res.available!==false
 gitState.isRepo=!!res.isRepo
 gitState.reason=res.reason||''
 gitState.baselineSha=res.baselineSha||''
 gitState.baselineShort=res.baselineShort||''
 gitState.branch=res.branch||''
 gitState.observedAt=Number(res.observedAt)||Date.now()
 gitState.attribution=res.attribution||'workspace'
 gitState.attributionLabel=res.attributionLabel||'工作区改动'
 gitState.truncated=!!res.truncated
 gitState.files=Array.isArray(res.files)?res.files:[]
 for(const f of gitState.files){
  if(f.relPath&&f.fileVersion){
   liveFileVersions.set(`${d.host}|${fileState.rootId}|${f.relPath}`,String(f.fileVersion))
  }
 }
 if(selected&&currentQuotes(selected).length)renderQuotes(selected)
 renderGitChanges()
}

async function openGitDiffFile(fileItem){
 const d=devices.find(x=>x.host===fileState.host)
 if(!d||!fileState.rootId||!fileItem?.relPath)return
 if(drawerOpen)closeDrawer()
 const seqId=++fileViewSeq
 const snapHost=d.host,snapPairId=d.pairId||'',snapRootId=fileState.rootId,snapScope=gitState.scope
 Object.assign(fileViewerState,{
  open:true,host:snapHost,pairId:snapPairId,hostName:d.name,rootId:snapRootId,rootName:fileState.rootName,
  relPath:fileItem.relPath,name:fileItem.relPath.split('/').pop()||fileItem.relPath,ext:'',
  kind:'git_diff',content:'',dataUrl:'',size:fileItem.size||0,truncated:false,tooLarge:false,mode:'preview',
  loading:true,error:'',gitDiff:null
 })
 renderFileViewer()
 const res=await call('filesGitDiff',{host:snapHost,rootId:snapRootId,path:fileItem.relPath,scope:snapScope}).catch(()=>({error:'offline'}))
 const liveDev=devices.find(x=>x.host===snapHost)
 if(seqId!==fileViewSeq||!fileViewerState.open||fileViewerState.host!==snapHost||fileViewerState.rootId!==snapRootId||(snapPairId&&liveDev&&liveDev.pairId&&liveDev.pairId!==snapPairId))return
 fileViewerState.loading=false
 if(res?.error){
  if(res.error==='unauthorized'||res.error==='certificate')markDeviceAuthError(d,res.error)
  fileViewerState.error=res.error
  renderFileViewer();return
 }
 if(res.fileVersion){
  liveFileVersions.set(`${snapHost}|${snapRootId}|${fileItem.relPath}`,String(res.fileVersion))
 }
 fileViewerState.gitDiff=res
 fileViewerState.truncated=!!res.truncated
 fileViewerState.content=(res.hunks||[]).map(h=>h.raw).join('\n\n')
 renderFileViewer()
}

function quoteGitDiffHunk(hunk){
 const Q=window.AgentHubQuotes
 if(!Q||!fileViewerState.gitDiff||!hunk)return
 const gd=fileViewerState.gitDiff
 const dev=devices.find(x=>x.host===fileViewerState.host)
 if(dev?.authError){notice('来源电脑授权已失效，无法引用');return}
 const excerptText=`[Git ${gd.baselineShort||''} · ${hunk.header}]\n${String(hunk.raw||'').slice(0,1800)}`
 const qRec=Q.createQuoteRecord({
  type:'file_excerpt',
  sourceHost:fileViewerState.host,
  sourcePairId:fileViewerState.pairId||dev?.pairId||'',
  sourceName:fileViewerState.hostName||dev?.name||'',
  sourceKind:'Git',
  sourceTitle:`${fileViewerState.relPath} (${gd.baselineShort||'HEAD'})`,
  rootId:fileViewerState.rootId,
  relPath:fileViewerState.relPath,
  sourceVersion:String(gd.fileVersion||''),
  excerpt:excerptText
 })
 if(gd.fileVersion){
  liveFileVersions.set(`${fileViewerState.host}|${fileViewerState.rootId}|${fileViewerState.relPath}`,String(gd.fileVersion))
 }
 if(selected&&view==='chat'&&!by('composerWrap')?.hidden&&!by('message').disabled){
  ensureActiveWritableDraft(selected)
  draftMgr.addQuote(selected.draftId,qRec)
  closeFileViewer()
  renderQuotes(selected);paintState(selected)
  by('message')?.focus()
  notice('已引用 Git 差异段（发送前将校验文件版本）')
  return
 }
 call('copy',{text:Q.formatQuoteBlock(qRec)}).catch(()=>{})
 notice('当前未打开可编辑会话，已复制差异引用片段')
}

function renderFileViewer(){
 const fv=by('fileViewer')
 if(!fv)return
 syncSplitLayout()
 if(!fileViewerState.open)return
 by('fileViewerName').textContent=fileViewerState.name||'文件预览'
 by('fileViewerSub').textContent=[fileViewerState.hostName,fileViewerState.rootName,fileViewerState.relPath].filter(Boolean).join(' · ')
 const seg=by('fileViewerSeg')
 const copyBtn=by('fileViewerCopy')
 const noteEl=by('fileViewerNotice')
 const body=by('fileViewerBody')
 const isPreviewable=fileViewerState.kind==='markdown'||fileViewerState.kind==='html'
 if(seg)seg.hidden=!isPreviewable
 if(by('fileModeSource'))by('fileModeSource').classList.toggle('on',fileViewerState.mode==='source')
 if(by('fileModePreview'))by('fileModePreview').classList.toggle('on',fileViewerState.mode==='preview')
 if(copyBtn)copyBtn.hidden=!(fileViewerState.kind==='markdown'||fileViewerState.kind==='html'||fileViewerState.kind==='text'||fileViewerState.kind==='pdf'||fileViewerState.kind==='docx')
 renderFileRefreshPrompt()
 if(noteEl){
  if(fileViewerState.truncated){
   noteEl.textContent=fileViewerState.kind==='pdf'?'本页文本已超过上限，已安全截断':fileViewerState.kind==='docx'?'文档段落过多，已安全截断前 600 段':'文件超过 512 KB，仅展示前 512 KB 内容'
   noteEl.hidden=false
  }else{
   noteEl.hidden=true;noteEl.textContent=''
  }
 }
 const restoreScroll=typeof fileViewerState._restoreScrollTop==='number'?fileViewerState._restoreScrollTop:null
 fileViewerState._restoreScrollTop=null
 body.textContent=''
 body.scrollTop=0
 if(fileViewerState.loading){
  const loadWrap=el('div','emptyState')
  loadWrap.append(el('p','',fileViewerState.loadingText||'正在加载文件内容…'))
  const cancelBtn=el('button','ghostSmall','取消加载')
  cancelBtn.type='button'
  cancelBtn.onclick=()=>{closeFileViewer()}
  loadWrap.append(cancelBtn)
  body.append(loadWrap)
  return
 }
 if(fileViewerState.error){
  body.append(el('div','emptyState',fileViewerState.errorMessage||errors[fileViewerState.error]||'文件读取失败'))
  return
 }
 if(fileViewerState.kind==='pdf'){
  const wrap=el('div','pdfPreviewWrap')
  const tb=el('div','pdfToolbar')
  const nav=el('div','pdfNavGroup')
  const prevBtn=el('button','ghostSmall','上一页');prevBtn.type='button';prevBtn.disabled=(fileViewerState.pdfPage||1)<=1
  prevBtn.onclick=()=>loadPdfPage(Math.max(1,(fileViewerState.pdfPage||1)-1))
  const nextBtn=el('button','ghostSmall','下一页');nextBtn.type='button';nextBtn.disabled=(fileViewerState.pdfPage||1)>=(fileViewerState.pdfTotalPages||1)
  nextBtn.onclick=()=>loadPdfPage(Math.min(fileViewerState.pdfTotalPages||1,(fileViewerState.pdfPage||1)+1))
  nav.append(prevBtn,el('span','pdfPageLabel',`第 ${fileViewerState.pdfPage||1} / ${fileViewerState.pdfTotalPages||1} 页`),nextBtn)
  const zGrp=el('div','pdfZoomGroup')
  const zOut=el('button','ghostSmall','-');zOut.type='button';zOut.setAttribute('aria-label','缩小')
  zOut.onclick=()=>{fileViewerState.pdfZoom=Math.max(75,(fileViewerState.pdfZoom||100)-25);renderFileViewer()}
  const zIn=el('button','ghostSmall','+');zIn.type='button';zIn.setAttribute('aria-label','放大')
  zIn.onclick=()=>{fileViewerState.pdfZoom=Math.min(200,(fileViewerState.pdfZoom||100)+25);renderFileViewer()}
  zGrp.append(zOut,el('span','pdfZoomLabel',`${fileViewerState.pdfZoom||100}%`),zIn)
  tb.append(nav,zGrp)
  wrap.append(tb)
  if(fileViewerState.pdfImage){
   const bitmap=el('img','pdfPageBitmap')
   bitmap.alt='PDF 第 '+fileViewerState.pdfPage+' 页'
   bitmap.style.width=(fileViewerState.pdfZoom||100)+'%'
   bitmap.src='data:image/jpeg;base64,'+fileViewerState.pdfImage
   const viewport=el('div','pdfBitmapViewport')
   viewport.append(bitmap)
   wrap.append(viewport)
   if(copyBtn)copyBtn.hidden=!fileViewerState.content
  }else{
   wrap.append(el('div','interNote','旧版电脑仅提供提取文字，请核对原件。'))
  }
  const sheet=el('div','pdfPageSheet',fileViewerState.content||'（本页无可提取的文字层，可能是扫描图片页；可点击右上角 @ 在对话中引用路径）')
  sheet.style.fontSize=`${Math.round(14*(fileViewerState.pdfZoom||100)/100)}px`
  if(!fileViewerState.pdfImage)wrap.append(sheet)
  else if(fileViewerState.content){
   const details=el('details','pdfText')
   details.append(el('summary','','查看提取文字'),sheet)
   wrap.append(details)
  }
  body.append(wrap)
  if(restoreScroll!==null)body.scrollTop=restoreScroll
  return
 }
 if(fileViewerState.kind==='audio'){
  const wrap=el('div','audioPreviewWrap')
  const card=el('div','audioCard')
  card.append(el('strong','',fileViewerState.name),el('span','fileRowMeta',`${fmtSize(fileViewerState.size)} · ${fileViewerState.mimeType||'音频'}`))
  if(fileViewerState.audioUrl){
   const aud=document.createElement('audio')
   aud.className='audioPlayerEl'
   aud.controls=true
   aud.preload='metadata'
   aud.src=fileViewerState.audioUrl
   card.append(aud)
  }else{
   card.append(el('p','','音频未就绪'))
  }
  wrap.append(card)
  body.append(wrap)
  return
 }
 if(fileViewerState.kind==='docx'){
  const wrap=el('div','docxPreviewWrap')
  const blocks=Array.isArray(fileViewerState.docxBlocks)?fileViewerState.docxBlocks:[]
  if(!blocks.length){
   wrap.append(el('div','emptyState','此 DOCX 文档没有可显示的文本段落'))
  }else{
   for(const blk of blocks){
    if(blk.type==='heading'){
     wrap.append(el('div',`docxHeading h${blk.level||1}`,blk.text||''))
    }else if(blk.type==='table'&&Array.isArray(blk.rows)){
     const tw=el('div','docxTableWrap')
     const tbl=el('table','docxTable')
     for(const r of blk.rows){
      const tr=document.createElement('tr')
      for(const c of r)tr.append(el('td','',c||''))
      tbl.append(tr)
     }
     tw.append(tbl)
     wrap.append(tw)
    }else{
     wrap.append(el('p','docxPara',blk.text||''))
    }
   }
  }
  body.append(wrap)
  if(restoreScroll!==null)body.scrollTop=restoreScroll
  return
 }
 if(fileViewerState.kind==='git_diff'){
  const gd=fileViewerState.gitDiff
  if(!gd){body.append(el('div','emptyState','暂无差异内容'));return}
  const wrap=el('div','gitDiffWrap')
  const meta=el('div','gitDiffMetaStrip')
  meta.append(
   el('span','gitAttrBadge',gitState.attributionLabel||'工作区改动'),
   el('span','',`基线：${gd.branch||'HEAD'} @ ${gd.baselineShort||'unborn'}`),
   el('span','',`状态：${gitStatusLabel(gd.status)}`),
   el('span','',gd.observedAt?`读取时间：${when(gd.observedAt)}`:'')
  )
  if(gd.oldRelPath)meta.append(el('span','',`原路径：${gd.oldRelPath}`))
  wrap.append(meta)
  if(gd.truncated){
   wrap.append(el('div','msgSearchStatus warn','差异体积超过单次展示上限，已安全截断。'))
  }
  if(gd.isBinary){
   wrap.append(el('div','emptyState','此文件为二进制改动，不支持文本差异展示。'))
   body.append(wrap);return
  }
  const hunks=Array.isArray(gd.hunks)?gd.hunks:[]
  if(!hunks.length){
   wrap.append(el('div','emptyState','当前筛选范围下无文本差异段。'))
   body.append(wrap);return
  }
  for(const h of hunks){
   const card=el('div','gitDiffHunk')
   const head=el('div','gitDiffHunkHead')
   head.append(el('span','',h.header||`@@ 差异段 #${h.index+1} @@`))
   const qBtn=el('button','msgActBtn','引用此差异段')
   qBtn.type='button'
   qBtn.onclick=()=>quoteGitDiffHunk(h)
   head.append(qBtn)
   const code=el('div','gitDiffHunkCode')
   for(const ln of (h.lines||[])){
    const row=el('div','gitDiffLine '+(ln.type||'ctx'))
    const noStr=ln.type==='del'?(ln.oldNo??''):(ln.newNo??ln.oldNo??'')
    const sign=ln.type==='add'?'+':(ln.type==='del'?'-':' ')
    row.append(el('span','gitDiffLineNo',String(noStr)),el('span','gitDiffLineSign',sign),el('span','',String(ln.text||'')))
    code.append(row)
   }
   card.append(head,code)
   wrap.append(card)
  }
  body.append(wrap)
  return
 }
 if(fileViewerState.kind==='markdown'&&fileViewerState.mode==='preview'){
  const mdWrap=el('div','md fileViewerMd')
  renderMarkdown(mdWrap,fileViewerState.content,false)
  body.append(mdWrap)
  return
 }
 if(fileViewerState.kind==='html'&&fileViewerState.mode==='preview'){
  const ifr=document.createElement('iframe')
  ifr.className='htmlPreviewFrame'
  ifr.setAttribute('sandbox','')
  ifr.setAttribute('referrerpolicy','no-referrer')
  ifr.setAttribute('title',fileViewerState.name||'HTML 预览')
  ifr.srcdoc=sanitizeHtmlForPreview(fileViewerState.content)
  body.append(ifr)
  return
 }
 if(fileViewerState.kind==='image'&&fileViewerState.dataUrl){
  const wrap=el('div','fileViewerImgWrap')
  const img=document.createElement('img')
  img.className='fileViewerImg'
  img.src=fileViewerState.dataUrl
  img.alt=fileViewerState.name||''
  wrap.append(img,el('span','fileRowMeta',`${fileViewerState.name} · ${fmtSize(fileViewerState.size)}`))
  body.append(wrap)
  return
 }
 if(fileViewerState.kind==='binary'){
  const box=el('div','fileViewerBinary')
  box.append(
   el('strong','',fileViewerState.name),
   el('span','fileRowMeta',`${fmtSize(fileViewerState.size)} · ${fileViewerState.ext||'二进制文件'}`),
   el('p','',fileViewerState.tooLarge
    ?'图片体积超过 5 MB，暂不支持直接预览。可点击右上角 @ 在对话中引用路径交给电脑端处理。'
    :'此文件为二进制或非文本格式，暂不支持直接预览。可点击右上角 @ 在对话中引用路径交给 Agent 读取或处理。')
  )
  body.append(box)
  return
 }
 body.append(el('pre','fileSourcePre',fileViewerState.content))
 if(restoreScroll!==null)body.scrollTop=restoreScroll
}

function base64ToUint8Array(b64){
 const bin=atob(String(b64||''))
 const arr=new Uint8Array(bin.length)
 for(let i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i)
 return arr
}

async function loadPdfPage(pageNum,{preserveScroll=false}={}){
 const snapHost=fileViewerState.host,snapPairId=fileViewerState.pairId,snapRootId=fileViewerState.rootId,snapRel=fileViewerState.relPath
 const seqId=++fileViewSeq
 const savedScroll=preserveScroll?(by('fileViewerBody')?.scrollTop||0):null
 fileViewerState.loading=true
 fileViewerState.loadingText=`正在读取 PDF 第 ${pageNum} 页…`
 fileViewerState.error='';fileViewerState.errorMessage=''
 renderFileViewer()
 const res=await call('filesPreview',{host:snapHost,rootId:snapRootId,path:snapRel,format:'pdf',page:pageNum}).catch(()=>({error:'offline'}))
 const liveDev=devices.find(x=>x.host===snapHost)
 if(seqId!==fileViewSeq||!fileViewerState.open||fileViewerState.host!==snapHost||fileViewerState.rootId!==snapRootId||(snapPairId&&liveDev&&liveDev.pairId&&liveDev.pairId!==snapPairId))return
 fileViewerState.loading=false;fileViewerState.loadingText=''
 if(!res||res.error||res.ok===false){
  fileViewerState.error=res?.error||'failed'
  fileViewerState.errorMessage=res?.message||''
  renderFileViewer();return
 }
 fileViewerState.kind='pdf'
 fileViewerState.pdfPage=Number(res.page)||1
 fileViewerState.pdfTotalPages=Number(res.totalPages)||1
 fileViewerState.pdfImage=typeof res.imageBase64==='string'?res.imageBase64:''
 fileViewerState.content=String(res.text||'')
 fileViewerState.size=Number(res.size)||fileViewerState.size||0
 fileViewerState.truncated=!!res.pageTruncated
 fileViewerState.fileVersion=String(res.fileVersion||'')
 fileViewerState.hasRemoteUpdate=false
 if(savedScroll!==null)fileViewerState._restoreScrollTop=savedScroll
 if(fileViewerState.fileVersion)liveFileVersions.set(`${snapHost}|${snapRootId}|${snapRel}`,fileViewerState.fileVersion)
 renderFileViewer()
 startFileVersionPoll()
}

async function loadDocxPreview({preserveScroll=false}={}){
 const snapHost=fileViewerState.host,snapPairId=fileViewerState.pairId,snapRootId=fileViewerState.rootId,snapRel=fileViewerState.relPath
 const seqId=++fileViewSeq
 const savedScroll=preserveScroll?(by('fileViewerBody')?.scrollTop||0):null
 fileViewerState.loading=true
 fileViewerState.loadingText='正在只读解析 DOCX 文档…'
 fileViewerState.error='';fileViewerState.errorMessage=''
 renderFileViewer()
 const res=await call('filesPreview',{host:snapHost,rootId:snapRootId,path:snapRel,format:'docx'}).catch(()=>({error:'offline'}))
 const liveDev=devices.find(x=>x.host===snapHost)
 if(seqId!==fileViewSeq||!fileViewerState.open||fileViewerState.host!==snapHost||fileViewerState.rootId!==snapRootId||(snapPairId&&liveDev&&liveDev.pairId&&liveDev.pairId!==snapPairId))return
 fileViewerState.loading=false;fileViewerState.loadingText=''
 if(!res||res.error||res.ok===false){
  fileViewerState.error=res?.error||'failed'
  fileViewerState.errorMessage=res?.message||''
  renderFileViewer();return
 }
 fileViewerState.kind='docx'
 fileViewerState.docxBlocks=Array.isArray(res.blocks)?res.blocks:[]
 fileViewerState.content=fileViewerState.docxBlocks.map(b=>b.type==='table'?(b.rows||[]).map(r=>r.join('\t')).join('\n'):(b.text||'')).join('\n\n')
 fileViewerState.size=Number(res.size)||fileViewerState.size||0
 fileViewerState.truncated=!!res.truncated
 fileViewerState.fileVersion=String(res.fileVersion||'')
 fileViewerState.hasRemoteUpdate=false
 if(savedScroll!==null)fileViewerState._restoreScrollTop=savedScroll
 if(fileViewerState.fileVersion)liveFileVersions.set(`${snapHost}|${snapRootId}|${snapRel}`,fileViewerState.fileVersion)
 renderFileViewer()
 startFileVersionPoll()
}

async function loadAudioPreview(){
 const snapHost=fileViewerState.host,snapPairId=fileViewerState.pairId,snapRootId=fileViewerState.rootId,snapRel=fileViewerState.relPath
 const seqId=++fileViewSeq
 revokeFileViewerAudioUrl()
 fileViewerState.loading=true
 fileViewerState.loadingText='正在分块加载音频…'
 fileViewerState.error='';fileViewerState.errorMessage=''
 renderFileViewer()
 const parts=[]
 let offset=0,mimeType='audio/mpeg',totalSize=0,fileVersion=''
 for(let guard=0;guard<40;guard++){
  const res=await call('filesPreview',{host:snapHost,rootId:snapRootId,path:snapRel,format:'audio',offset,chunkBytes:512*1024}).catch(()=>({error:'offline'}))
  const liveDev=devices.find(x=>x.host===snapHost)
  if(seqId!==fileViewSeq||!fileViewerState.open||fileViewerState.host!==snapHost||fileViewerState.rootId!==snapRootId||(snapPairId&&liveDev&&liveDev.pairId&&liveDev.pairId!==snapPairId))return
  if(!res||res.error||res.ok===false){
   fileViewerState.loading=false;fileViewerState.loadingText=''
   fileViewerState.error=res?.error||'failed'
   fileViewerState.errorMessage=res?.message||''
   renderFileViewer();return
  }
  mimeType=res.mimeType||mimeType
  totalSize=Number(res.totalSize)||totalSize
  const chunkVer=String(res.fileVersion||'')
  // L5: Detect mid-download audio replacement so mismatched chunks are NEVER concatenated!
  if(fileVersion&&chunkVer&&chunkVer!==fileVersion){
   fileViewerState.loading=false;fileViewerState.loadingText=''
   fileViewerState.error='fileChanged'
   fileViewerState.errorMessage='音频文件在读取期间已在电脑端变更，请重新打开或点击刷新'
   fileViewerState.hasRemoteUpdate=true
   fileViewerState.remoteFileVersion=chunkVer
   renderFileViewer();return
  }
  fileVersion=chunkVer||fileVersion
  if(res.base64Chunk)parts.push(base64ToUint8Array(res.base64Chunk))
  const pct=totalSize>0?Math.min(100,Math.round((Number(res.nextOffset)||0)*100/totalSize)):100
  fileViewerState.loadingText=`正在分块加载音频（${pct}%）…`
  if(res.eof||!res.nextOffset||res.nextOffset<=offset)break
  offset=res.nextOffset
 }
 fileViewerState.loading=false;fileViewerState.loadingText=''
 const blob=new Blob(parts,{type:mimeType})
 fileViewerState.kind='audio'
 fileViewerState.mimeType=mimeType
 fileViewerState.size=totalSize||blob.size
 fileViewerState.fileVersion=fileVersion
 fileViewerState.hasRemoteUpdate=false
 fileViewerState.audioUrl=URL.createObjectURL(blob)
 if(fileVersion)liveFileVersions.set(`${snapHost}|${snapRootId}|${snapRel}`,fileVersion)
 renderFileViewer()
 startFileVersionPoll()
}

async function openWorkspaceFile(ent,{preserveView=false,host='',rootId='',rootName=''}={}){
 // M1: Prefer explicit viewer target (host/rootId) when refreshing an already-open file!
 const wantHost=host||fileState.host
 const wantRootId=rootId||fileState.rootId
 const wantRootName=rootName||fileState.rootName
 const d=devices.find(x=>x.host===wantHost)
 if(!d||!wantRootId||!ent?.relPath)return
 if(drawerOpen)closeDrawer()
 stopFileVersionPoll()
 revokeFileViewerAudioUrl()
 const seqId=++fileViewSeq
 const snapHost=d.host,snapPairId=d.pairId||'',snapRootId=wantRootId
 const prevScroll=preserveView?(by('fileViewerBody')?.scrollTop||0):null
 const prevPdfPage=preserveView?(fileViewerState.pdfPage||1):1
 const prevPdfZoom=preserveView?(fileViewerState.pdfZoom||100):100
 const prevMode=preserveView?fileViewerState.mode:((ent.kind==='markdown'||ent.kind==='html')?'preview':'source')
 const ext=String(ent.ext||'').toLowerCase()
 const isPdf=ent.kind==='pdf'||ext==='.pdf'
 const isDocx=ent.kind==='docx'||ext==='.docx'
 const isAudio=ent.kind==='audio'||['.mp3','.wav','.ogg','.m4a','.aac','.flac','.webm'].includes(ext)
 Object.assign(fileViewerState,{
  open:true,host:snapHost,pairId:snapPairId,hostName:d.name,rootId:snapRootId,rootName:wantRootName,
  relPath:ent.relPath,name:ent.name,ext:ent.ext||'',kind:isPdf?'pdf':isDocx?'docx':isAudio?'audio':(ent.kind||''),
  content:'',dataUrl:'',size:ent.size||0,truncated:false,tooLarge:false,mode:prevMode,
  loading:true,loadingText:'',error:'',errorMessage:'',
  pdfPage:prevPdfPage,pdfTotalPages:1,pdfZoom:prevPdfZoom,docxBlocks:[],fileVersion:'',hasRemoteUpdate:false
 })
 renderFileViewer()
 if(isFilesVisible())renderFileList()

 if(isPdf){
  if(d.features&&d.features.pdfPreview===false){
   fileViewerState.loading=false;fileViewerState.error='unsupportedFile';fileViewerState.errorMessage='当前电脑未开启 PDF 预览开关，可点击右上角 @ 引用路径交给电脑端处理';renderFileViewer();return
  }
  await loadPdfPage(prevPdfPage,{preserveScroll:preserveView})
  return
 }
 if(isDocx){
  if(d.features&&d.features.docxPreview===false){
   fileViewerState.loading=false;fileViewerState.error='unsupportedFile';fileViewerState.errorMessage='当前电脑未开启 DOCX 预览开关，可点击右上角 @ 引用路径交给电脑端处理';renderFileViewer();return
  }
  await loadDocxPreview({preserveScroll:preserveView})
  return
 }
 if(isAudio){
  if(d.features&&d.features.audioPreview===false){
   fileViewerState.loading=false;fileViewerState.error='unsupportedFile';fileViewerState.errorMessage='当前电脑未开启音频预览开关，可点击右上角 @ 引用路径交给电脑端处理';renderFileViewer();return
  }
  await loadAudioPreview()
  return
 }

 const res=await call('filesRead',{host:snapHost,rootId:snapRootId,path:ent.relPath}).catch(()=>({error:'offline'}))
 const liveDev=devices.find(x=>x.host===snapHost)
 if(seqId!==fileViewSeq||!fileViewerState.open||fileViewerState.host!==snapHost||fileViewerState.rootId!==snapRootId||(snapPairId&&liveDev&&liveDev.pairId&&liveDev.pairId!==snapPairId))return
 fileViewerState.loading=false
 if(res?.error){
  fileViewerState.error=res.error
  renderFileViewer()
  return
 }
 const fVer=(Number(res.size)||0)+':'+(Number(res.mtimeMs)||0)
 if(fVer&&fVer!=='0:0')liveFileVersions.set(`${snapHost}|${snapRootId}|${res.relPath||ent.relPath}`,fVer)
 Object.assign(fileViewerState,{
  name:res.name||ent.name,
  relPath:res.relPath||ent.relPath,
  ext:res.ext||ent.ext||'',
  kind:res.kind||'text',
  content:typeof res.content==='string'?res.content:'',
  dataUrl:typeof res.dataUrl==='string'?res.dataUrl:'',
  size:Number(res.size)||0,
  truncated:!!res.truncated,
  tooLarge:!!res.tooLarge,
  fileVersion:fVer,
  hasRemoteUpdate:false,
  mode:preserveView?prevMode:((res.kind==='markdown'||res.kind==='html')?'preview':'source'),
  error:''
 })
 if(prevScroll!==null)fileViewerState._restoreScrollTop=prevScroll
 renderFileViewer()
 startFileVersionPoll()
}

async function quoteFileToChat(){
 const rel=fileViewerState.relPath
 if(!rel)return
 const ref=`@${rel}`
 const fvSnap={host:fileViewerState.host,pairId:fileViewerState.pairId,rootId:fileViewerState.rootId}
 const verdict=canQuoteFileIntoTarget(fvSnap,selected)
 closeFileViewer()
 if(drawerOpen)closeDrawer()
 // A1: Insert relative path ONLY when host, pairId, and explicit non-empty rootId match the active chat/form!
 if(verdict.ok&&selected&&view==='chat'&&!by('message').disabled){
  const ta=by('message')
  const start=Number.isInteger(ta.selectionStart)?ta.selectionStart:ta.value.length
  const end=Number.isInteger(ta.selectionEnd)?ta.selectionEnd:ta.value.length
  const before=ta.value.slice(0,start)
  const after=ta.value.slice(end)
  const prefix=before&&!/\s$/.test(before)?' ':''
  const suffix=after&&!/^\s/.test(after)?' ':' '
  const insert=prefix+ref+suffix
  ta.value=before+insert+after
  const nextPos=before.length+insert.length
  ta.selectionStart=ta.selectionEnd=nextPos
  saveChatDraft(selected)
  autoGrow()
  paintState(selected)
  ta.focus()
  notice(`已引用 ${ref}`)
  return
 }
 await call('copy',{text:ref}).catch(()=>{})
 const hint=verdict.reason==='new_form_no_project'
  ?`请先选择对应工作区目录，已复制 ${ref}`
  :verdict.reason==='root_unknown'
  ?`当前会话未确认工作区根目录，已复制 ${ref} 供手动粘贴`
  :(selected&&view==='chat'?`该文件来自其他电脑或工作区，已复制 ${ref}`:`已复制 ${ref}，打开对应工作区会话后可直接粘贴`)
 notice(hint)
}

async function uploadToCurrentFileDir(){
 const d=devices.find(x=>x.host===fileState.host)
 if(!d||!fileState.rootId)return
 if(blockWriteIfConnUnsafe(d))return
 if(!fileState.controlAllowed){notice(errors.readonly);return}
 if(!fileState.uploadAllowed){notice(errors.uploadDisabled);return}
 // H3: Freeze (host, pairId, rootId, dir) BEFORE async pickFiles so switching dirs/devices mid-upload never saves into wrong folder!
 const snapHost=d.host
 const snapPairId=d.pairId||''
 const snapRootId=fileState.rootId
 const snapDir=fileState.path||''
 const picked=await call('pickFiles',{}).catch(()=>({files:[]}))
 if(!picked?.files?.length)return
 const liveDev=devices.find(x=>x.host===snapHost)
 if(blockWriteIfConnUnsafe(liveDev)){
  for(const pf of picked.files)call('clearPicked',{localId:pf.localId}).catch(()=>{})
  return
 }
 let savedCount=0,lastErr=''
 notice(`正在上传 ${picked.files.length} 个文件到当前目录…`)
 for(const pf of picked.files){
  const attId='wsup_'+genUuid().slice(0,12)
  let upId=''
  let savedOk=false
  try{
   const up=await call('uploadAttachment',{
    host:snapHost,localId:pf.localId,attId,attempt:1,pairId:snapPairId,ownerType:'workspace',ownerId:snapRootId
   }).catch(()=>({error:'offline'}))
   if(!up?.ok||!up?.uploadId){lastErr=up?.error||'failed';continue}
   upId=up.uploadId
   const sv=await call('filesSaveUpload',{
    host:snapHost,rootId:snapRootId,dir:snapDir,uploadId:upId,filename:pf.name
   }).catch(()=>({error:'offline'}))
   if(sv?.ok){savedOk=true;savedCount++}
   else lastErr=sv?.error||'failed'
  }finally{
   // H3: Always clean up native uploadRecords entry + picked URI (and cancel server temp file if save failed)!
   call('cancelUpload',{host:snapHost,attId,uploadId:savedOk?'':upId}).catch(()=>{})
   call('clearPicked',{localId:pf.localId}).catch(()=>{})
  }
 }
 if(savedCount>0){
  notice(lastErr?`已上传 ${savedCount} 个文件，部分失败（${errors[lastErr]||lastErr}）`:`已上传 ${savedCount} 个文件到当前目录`)
  if(fileState.host===snapHost&&fileState.rootId===snapRootId&&fileState.path===snapDir){
   await loadFileDir(snapDir)
  }
 }else if(lastErr){
  notice(errors[lastErr]||'上传到工作区失败')
 }
}

if(by('fileRootBtn'))by('fileRootBtn').onclick=()=>{
 if(!fileState.roots.length){ensureFilesLoaded(true);return}
 openSheet({
  title:'切换工作区根目录',
  searchable:fileState.roots.length>6,
  renderItems(box,q){
   box.textContent=''
   for(const r of fileState.roots){
    if(q&&!(r.name+' '+(r.hint||'')).toLowerCase().includes(q))continue
    const on=r.id===fileState.rootId
    const b=el('button','sheetOption'+(on?' on':''))
    const cp=el('div','sheetOptCopy')
    cp.append(el('span','sheetOptName',r.name),el('span','sheetOptSub',r.hint?`位于 ${r.hint}`:'工作区根目录'))
    const ck=el('div','sheetCheck');if(on)ck.append(icon('check'))
    b.append(cp,ck)
    b.onclick=()=>{
     closeSheet()
     if(fileState.rootId!==r.id){
      fileState.rootId=r.id;fileState.rootName=r.name;fileState.path='';fileState.entries=[];fileState.hasParent=false
      clearGitState('')
      loadFileDir('')
      if(gitState.mode==='changes')loadGitSummary(true)
     }
    }
    box.append(b)
   }
  }
 })
}
if(by('fileTabBrowse'))by('fileTabBrowse').onclick=()=>switchFileSubTab('browse')
if(by('fileTabChanges'))by('fileTabChanges').onclick=()=>switchFileSubTab('changes')
if(by('gitScopeTabs')){
 for(const btn of by('gitScopeTabs').querySelectorAll('[data-git-scope]')){
  btn.onclick=()=>{
   gitState.scope=btn.dataset.gitScope||'all'
   for(const x of by('gitScopeTabs').querySelectorAll('[data-git-scope]'))x.classList.toggle('on',x===btn)
   renderGitChanges()
  }
 }
}
if(by('fileUpBtn'))by('fileUpBtn').onclick=()=>{if(fileState.hasParent)loadFileDir(fileState.parentPath)}
if(by('fileRefreshBtn'))by('fileRefreshBtn').onclick=()=>{
 if(gitState.mode==='changes'){loadGitSummary(true);return}
 if(fileState.rootId)loadFileDir(fileState.path);else ensureFilesLoaded(true)
}
if(by('fileHiddenBtn'))by('fileHiddenBtn').onclick=()=>{fileState.showHidden=!fileState.showHidden;loadFileDir(fileState.path)}
if(by('fileUploadBtn'))by('fileUploadBtn').onclick=()=>uploadToCurrentFileDir()
if(by('fileFilter'))by('fileFilter').oninput=()=>{fileState.filter=by('fileFilter').value;renderFileList()}
function openSessionInspectorSheet(s){
 if(!s||s.new)return
 const hMeta=harnessMeta(s.r.kind,s.d)
 const feats=hMeta?.features||{}
 openSheet({
  title:'会话信息与上下文',
  onClose:()=>{s.statsInspector=null},
  renderItems(box){
   box.textContent=''
   const grid=el('div','infoMetricGrid')
   const addMetric=(label,val)=>{
    const card=el('div','infoMetricCard')
    card.append(el('small','',label),el('strong',val===null?'unknown':'',val===null?'未知':String(val)))
    grid.append(card)
   }
   const effMap={minimal:'极简',low:'低',medium:'中',high:'高',xhigh:'超高',max:'最高',off:'关闭',none:'无'}
   const drawHeader=(live,ctx)=>{
    const info=s.history?.sessionInfo||{}
    const effort=live?.effort||(!s.streaming&&info.effort)||s.effort
    grid.textContent=''
    addMetric('当前模型',live?.model||(!s.streaming&&info.model)||s.modelObj?.name||null)
    addMetric('思考强度',effort?(effMap[String(effort).toLowerCase()]||String(effort)):null)
    if(!s.streaming)addMetric('运行时间',Number.isFinite(info.elapsedMs)&&info.elapsedMs>=0?fmtDur(info.elapsedMs):null)
    addMetric('上下文占用',ctx.text)
    addMetric('可得费用',Number.isFinite(info.costUsd)&&info.costUsd>=0?'$'+info.costUsd.toFixed(4):null)
    addMetric('所属目标',s.d.name+' · '+hMeta.name)
   }
   box.append(grid)

   // Native Compaction section (fail-closed: requires verified nativeCompact + control + 2-step confirm + mutual exclusion!)
   const compCard=el('div','compactCard')
   compCard.append(el('strong','','原生上下文压缩'))
   const canNativeCompact=feats.nativeCompact==='verified'&&s.d.control&&!s.d.authError&&s.d.online
   if(!canNativeCompact){
    const why=!s.d.control?'当前为只读配对，不允许执行上下文压缩'
     :feats.nativeCompact==='verified'?'目标电脑当前离线或授权异常'
     :`${hMeta.name} 暂未验证原生压缩能力（入口保持关闭，不模拟压缩）`
    compCard.append(el('div','interMeta',why))
   }else{
    compCard.append(el('div','interMeta','压缩将直接调用电脑端原生压缩能力，执行期间会锁定当前会话写入以避免冲突。'))
    const cBtn=el('button','primaryBtn',s.compacting?'正在压缩上下文…':'压缩当前会话上下文')
    cBtn.type='button'
    cBtn.disabled=!!(s.compacting||s.streaming||s.history?.busy)
    cBtn.onclick=()=>{
     closeSheet()
     ask('确认压缩当前会话上下文？',`目标：${s.d.name} · ${hMeta.name} · ${displayTitle(s.d,s.r)}\n执行期间将暂停本会话新消息发送，压缩结果以电脑端返回为准。`,'确认压缩',async()=>{
      if(selected!==s)return
      if(s.streaming||s.history?.busy||s.compacting){notice('会话正在运行中，暂不可压缩');return}
      s.compacting=true;paintState(s)
      const res=await call('compact',{host:s.d.host,id:s.r.id,revision:s.history?.revision||'',confirmed:true}).catch(()=>({error:'offline'}))
      s.compacting=false
      if(selected===s)paintState(s)
      if(!res||res.error){
       notice(res?.error==='unsupported'?'目标工具不支持原生压缩':(res?.error==='busy'?'会话正在运行中，压缩已拒绝':`压缩失败：${errors[res?.error]||res?.error||'未知错误'}`))
       return
      }
      notice(res.summary?`上下文已压缩：${res.summary}`:'原生上下文压缩完成')
      if(selected===s)poll(true)
     })
    }
    compCard.append(cBtn)
   }
   box.append(compCard)
   const summary=el('div','statsBody')
   summary.drawHeader=drawHeader
   box.insertBefore(summary,compCard)
   showSessionStats(s,summary)
  }
 })
}

for(const id of ['chatInfoBtn','outputRate','progressLink']){
 by(id).onclick=()=>{if(selected&&!selected.new)openSessionInspectorSheet(selected)}
}

// === C5: HONEST FOLLOW-UP QUEUE & CURRENT-TURN STEERING ===
function nativeQueueStatusLabel(st){
 return {queued:'等待执行',executing:'执行中',executed:'已执行',cancelled:'已取消',verify:'待核对'}[st]||st||'未知'
}

function piFollowUpTarget(s){
 return s?.r?.kind==='Pi'&&s.piTarget?.protocol==='pi-boundary-v1'&&s.piTarget.instanceId&&s.piTarget.turnId?s.piTarget:null
}

// While streaming, history polling is paused. Only read the extension's lease and receipts.
setInterval(()=>{
 const s=selected
 if(!active||!s||s.new||s.r?.kind!=='Pi'||view!=='chat'||!s.d.online||s.d.authError||s.queueBusy)return
 if(s.streaming||s.history?.busy||s.piTarget||nativeQueueMgr.listForThread(s.d.host,s.d.pairId||'',s.r.id).some(it=>it.canCheckStatus)){
  hydrateThreadNativeQueue(s)
 }
},2500)

function renderFollowUpControls(s){
 const bar=by('followUpBar'),listEl=by('nativeQueueList')
 if(!bar||!listEl)return
 if(!s||s.new||view!=='chat'){
  bar.hidden=true;listEl.hidden=true;return
 }
 const isRunning=!!(s.streaming||s.history?.busy)
 const hMeta=harnessMeta(s.r.kind,s.d)
 const feats=hMeta?.features||{}
 const target=!s.error&&!s.compacting&&s.history?.control!==false?piFollowUpTarget(s):null
 const canQueue=!!((target||feats.queue==='verified')&&s.d.control&&!s.d.authError&&!s.d.connUncertain&&s.d.online)
 const activeTurn=target||s.history?.activeTurn||null
 const hasExactTurn=!!(activeTurn&&activeTurn.instanceId&&activeTurn.turnId)
 const canSteer=!!((target?target.steer:feats.steer==='verified')&&hasExactTurn&&s.d.control&&!s.d.authError&&!s.d.connUncertain&&s.d.online)

 if(!s.followUpMode||!isRunning||s.chosenPiTurn!==target?.turnId)s.followUpMode='draft'
 if(s.followUpMode==='queue'&&!canQueue)s.followUpMode='draft'
 if(s.followUpMode==='steer'&&!canSteer)s.followUpMode='draft'

 if(isRunning){
  bar.hidden=false;bar.textContent=''
  const modes=el('div','followUpModes')
  const mkChip=(id,label,enabled,title)=>{
   const b=el('button','followUpChip'+(s.followUpMode===id?' on':''),label)
   b.type='button';b.disabled=!enabled;b.title=title||''
   b.dataset.followupMode=id
   b.onclick=()=>{s.chosenPiTurn=target?.turnId;s.followUpMode=id;renderFollowUpControls(s)}
   return b
  }
  modes.append(mkChip('draft',canQueue||canSteer?'暂存追问':'仅暂存追问',true,'仅保存在本机草稿，不会自动发送'))
  if(canQueue)modes.append(mkChip('queue','下一轮发送',true,'使用电脑端原生追问队列入队'))
  if(canSteer)modes.append(mkChip('steer','补充当前轮',true,'向精确匹配的当前运行轮次补充指令'))
  bar.classList.toggle('draftOnly',!canQueue&&!canSteer)
  bar.append(modes)
  if(target&&s.followUpMode!=='draft'){
   bar.append(el('small','piTurnHint','Pi · 本轮 '+target.turnId.slice(0,6)+' · 沿用当前模型'))
  }
  if(s.followUpMode==='queue'&&canQueue){
   const go=el('button','smallPrimary','入队下一轮')
   go.type='button';go.id='nativeQueueSubmitBtn'
   go.disabled=pendingPiDraft(s)||!!s.queueBusy||!by('message').value.trim()
   go.onclick=()=>enqueueNativeFollowUp(s)
   bar.append(go)
  }else if(s.followUpMode==='steer'&&canSteer){
   const go=el('button','smallPrimary','补充当前轮')
   go.type='button';go.id='nativeSteerSubmitBtn'
   go.disabled=pendingPiDraft(s)||!!s.queueBusy||!by('message').value.trim()
   go.onclick=()=>target?enqueueNativeFollowUp(s,'steer'):steerCurrentTurn(s)
   bar.append(go)
  }
 }else{
  bar.hidden=true;bar.textContent=''
 }

 // Always display existing native queue items for this thread EVEN IF capability toggle turned off!
 const qItems=nativeQueueMgr.listForThread(s.d.host,s.d.pairId||'',s.r.id)
  .sort((a,b)=>Number(a.terminal)-Number(b.terminal)||b.createdAt-a.createdAt)
 if(!qItems.length){
  listEl.hidden=true;listEl.textContent=''
  return
 }
 listEl.hidden=false;listEl.textContent=''
 for(const it of qItems){
  const card=el('div','nqCard'+(it.status==='verify'?' verify':''))
  card.dataset.queueItemId=it.queueItemId
  const cp=el('div','nqCopy')
  cp.append(
   el('strong','',it.text||'（原生排队追问）'),
   el('small','',`${it.queueItemId.startsWith('pis_')?'本轮补充':it.queueItemId.startsWith('piq_')?'下一轮追问':'原生队列'} · ${it.reason==='in_context'?'已进入上下文':nativeQueueStatusLabel(it.status)}${it.reason&&it.status==='verify'?'（结果待查，已禁用重复操作）':''}`)
  )
  const acts=el('div','nqActs')
  if(it.status==='cancelled'&&it.text&&/^pi[qs]_/.test(it.queueItemId)){
   const copy=el('button','msgActBtn',it.text.length===140?'复制摘要':'复制');copy.type='button'
   copy.onclick=()=>call('copy',{text:it.text})
   acts.append(copy)
  }
  if(it.canCheckStatus){
   const chk=el('button','msgActBtn','核对状态');chk.type='button'
   chk.onclick=()=>reconcileNativeQueueItem(s.d,it.queueItemId)
   acts.append(chk)
  }
  if(it.status==='verify'&&piPending.has(it.clientRequestId)){
   const release=el('button','msgActBtn','撤回待核对项');release.type='button'
   release.onclick=async()=>{
    const res=await call('queueCancel',{host:it.host,id:it.threadId,protocol:'pi-boundary-v1',clientRequestId:it.clientRequestId}).catch(()=>null)
    if(res?.outcome!=='cancelled'){notice('未确认撤回，先核对状态');return}
    nativeQueueMgr.reconcileStatus(it.queueItemId,{status:'cancelled'})
    nativeQueueMgr.dismissTerminal(it.queueItemId)
    finishPiIntent(it.clientRequestId,false)
    if(selected===s)paintState(s)
   }
   acts.append(release)
  }
  if(it.canCancel){
   const cxl=el('button','msgActBtn','取消排队');cxl.type='button'
   cxl.onclick=()=>cancelNativeQueueItem(s.d,it.queueItemId)
   acts.append(cxl)
  }
  if(it.terminal){
   const rm=el('button','msgActBtn','移除');rm.type='button'
   rm.onclick=()=>{(s.dismissedQueue??=new Set()).add(it.queueItemId);nativeQueueMgr.dismissTerminal(it.queueItemId);renderFollowUpControls(s)}
   acts.append(rm)
  }
  card.append(cp,acts)
  listEl.append(card)
 }
}

function clearFollowUpDraft(s,snapDraftId,rawText){
 // L2: Clear the exact captured draftId (text + quotes) even if the user switched sessions mid-flight!
 const d=snapDraftId?draftMgr.get(snapDraftId):null
 if(d&&String(d.text||'').trim()===rawText){
  draftMgr.edit(snapDraftId,{text:'',selStart:0,selEnd:0})
  for(const q of [...(d.quotes||[])]){
   if(q?.quoteId)draftMgr.removeQuote(snapDraftId,q.quoteId)
  }
  persistEncryptedDraftsNow().catch(()=>{})
 }
 if(selected===s){
  const ta=by('message')
  if(ta&&ta.value.trim()===rawText){ta.value='';autoGrow()}
  renderQuotes(s);paintState(s)
 }
}

async function hydrateThreadNativeQueue(s){
 // H3: Hydrate server-persisted native queue items on session open/reload even after restart or capability toggle off!
 if(!s||s.new||!s.d?.online||s.d.authError||s.d.apiVersion<2||!s.r?.id)return
 const snapHost=s.d.host,snapPair=s.d.pairId||'',snapThread=s.r.id
 if(s.queueReading||s.queueBusy)return
 s.queueReading=true
 const gen=s.queueGeneration
 const res=await call('queueStatus',{host:snapHost,id:snapThread}).catch(()=>null)
 s.queueReading=false
 if(s!==selected||s.r.id!==snapThread||s.d.host!==snapHost||(s.d.pairId||'')!==snapPair||s.queueGeneration!==gen)return
 if(!res||res.error||!Array.isArray(res.items)){
  if(s.piTarget){s.piTarget=null;paintState(s)}
  return
 }
 const oldTarget=s.piTarget
 s.piTarget=res.piTarget||null
 if(s.piTarget?.turnId!==oldTarget?.turnId||s.piTarget?.canAbort!==oldTarget?.canAbort)paintState(s)
 for(const it of res.items){
  if(!it?.queueItemId||s.dismissedQueue?.has(it.queueItemId)||it.threadId&&it.threadId!==snapThread)continue
  if(!piPending.get(it.clientRequestId)?.sending)finishPiIntent(it.clientRequestId,it.status!=='cancelled')
  nativeQueueMgr.recordEnqueued({
   queueItemId:it.queueItemId,
   host:snapHost,
   pairId:snapPair,
   kind:it.kind||s.r.kind||'',
   threadId:it.threadId||snapThread,
   clientRequestId:it.clientRequestId||it.queueItemId,
   text:it.text||'',
   instanceId:it.instanceId||'',
   turnId:it.turnId||'',
   status:it.status||'verify',
   reason:it.reason||''
  })
 }
 if(selected===s)renderFollowUpControls(s)
}

async function enqueueNativeFollowUp(s,mode='queue'){
 if(!s||s.new||s.queueBusy||pendingPiDraft(s)||s!==selected||!(s.streaming||s.history?.busy))return
 const pi=piFollowUpTarget(s)
 if(s.chosenPiTurn!==pi?.turnId||mode==='steer'&&!pi?.steer){notice('轮次已变，请重新选择');return}
 if(s.error||s.compacting||s.d.authError||s.d.connUncertain||!s.d.online||!s.d.control||s.history?.control===false){
  notice('连接或权限已变化，草稿已保留');return
 }
 if(currentAttachments(s).length){notice('追问仅支持文本，附件和草稿已保留');return}
 const ta=by('message')
 const rawText=ta?ta.value.trim():''
 const composed=composeActiveMessage(s)
 if(composed.empty)return
 if(composed.overflow>0){notice(`最终内容为 ${composed.length} 字，超出 8,000 字上限 ${composed.overflow} 字，请缩短后再入队`);return}
 const Q=window.AgentHubQuotes
 const quotesNow=currentQuotes(s)
 if(Q&&quotesNow.length){
  const qv=Q.validateQuotesForSend({quotes:quotesNow,target:currentTargetSpec(s),activeDevices:new Map(devices.map(d=>[d.host,d])),sourceVersions:collectLiveSourceVersions(s,quotesNow)})
  if(!qv.ok){notice(qv.message||'请先核对或确认引用后再入队');return}
 }
 const finalText=composed.finalText
 const snapDraftId=s.draftId
 const version=currentDraft(s)?.editVersion
 const pair=s.d.pairId||''
 const cid=genReqId('nq')
 s.queueGeneration=(s.queueGeneration||0)+1
 s.queueBusy=true
 renderFollowUpControls(s)
 if(pi){
  piPending.set(cid,{cid,host:s.d.host,pairId:pair,threadId:s.r.id,draftId:snapDraftId,text:rawText,version,sending:true})
  paintState(s)
  const saved=await persistEncryptedDraftsNow()
  if(!saved.ok||!piPending.has(cid)||s.d.authError||(s.d.pairId||'')!==pair||s!==selected||
     s.piTarget?.turnId!==pi.turnId||s.piTarget?.instanceId!==pi.instanceId){
   s.queueBusy=false
   finishPiIntent(cid,false)
   notice('状态变化或草稿未保存，未发送');return
  }
 }
 const activeTurn=pi||s.history?.activeTurn||null
 const res=await call(mode==='steer'?'steerTurn':'queueEnqueue',{
  ...(pi?{protocol:pi.protocol,expectedInstanceId:pi.instanceId,expectedTurnId:pi.turnId}:{}),
  host:s.d.host,
  id:s.r.id,
  clientRequestId:cid,
  text:finalText,
  model:s.modelObj?.id||'',
  effort:s.effort||'',
  targetInstanceId:activeTurn?.instanceId||'',
  targetTurnId:activeTurn?.turnId||''
 }).catch(()=>({error:'offline'}))
 s.queueBusy=false
 s.queueGeneration++
 if(piPending.has(cid))piPending.get(cid).sending=false
 if(pair!==(s.d.pairId||'')||!devices.some(d=>d.host===s.d.host&&(d.pairId||'')===pair)){
  finishPiIntent(cid,false);return
 }
 if(pi)s.followUpMode='draft'
 const clearCaptured=()=>{
  if(draftMgr.get(snapDraftId)?.editVersion===version)clearFollowUpDraft(s,snapDraftId,rawText)
 }
 if(!res||res.error||!res.item){
  if(!res||['offline','timeout','tls','uncertain','failed','network'].includes(res?.error)){
   // Keep the full Pi draft and all quote IDs until the original request is resolved.
   nativeQueueMgr.recordEnqueued({
    queueItemId:`pending_${cid}`,host:s.d.host,pairId:s.d.pairId||'',kind:s.r.kind,
    threadId:s.r.id,clientRequestId:cid,text:rawText||finalText.slice(0,140),status:'verify'
   })
   if(!pi)clearCaptured()
   notice('入队回执未确认，已记为待核对（请核对状态，切勿重复入队）')
  }else{
   if(res?.error==='turn_changed')s.piTarget=null
   finishPiIntent(cid,false)
   notice(res?.error==='turn_changed'?'原轮次已结束或切换，已保留本地草稿':res?.error==='unsupported'?'当前工具不支持原生下一轮队列，已保留在本地草稿':`入队失败：${errors[res?.error]||res?.error||'未知错误'}`)
  }
  if(selected===s)renderFollowUpControls(s)
  return
 }
 nativeQueueMgr.recordEnqueued({
  queueItemId:res.item.queueItemId,
  host:s.d.host,
  pairId:s.d.pairId||'',
  kind:s.r.kind,
  threadId:s.r.id,
  clientRequestId:cid,
  text:rawText||finalText.slice(0,140),
  instanceId:res.item.instanceId||'',
  turnId:res.item.turnId||'',
  reason:res.item.reason||'',status:res.item.status||'queued'
 })
 if(pi)finishPiIntent(cid,res.item.status!=='cancelled')
 else clearCaptured()
 notice(mode==='steer'?'已登记补充，将在本轮步骤结束时加入':'已加入电脑端原生下一轮队列')
 if(selected===s)renderFollowUpControls(s)
}

async function reconcileNativeQueueItem(d,queueItemId){
 const cur=nativeQueueMgr.get(queueItemId)
 if(!d||!cur)return
 const payload={host:d.host}
 if(cur.queueItemId.startsWith('pending_'))payload.clientRequestId=cur.clientRequestId
 else payload.queueItemId=cur.queueItemId
 const res=await call('queueStatus',payload).catch(()=>({error:'offline'}))
 if(!res||res.error){
  nativeQueueMgr.reconcileStatus(cur.queueItemId,{status:'verify',reason:res?.error||'offline'})
  if(selected)renderFollowUpControls(selected)
  notice('无法连接电脑核对排队状态，已保持待核对')
  return
 }
 if(res.found&&res.item){
  if(res.item.clientRequestId===cur.clientRequestId&&res.item.threadId===cur.threadId)finishPiIntent(cur.clientRequestId,res.item.status!=='cancelled')
  if(cur.queueItemId.startsWith('pending_')&&res.item.queueItemId!==cur.queueItemId){
   nativeQueueMgr.recordEnqueued({
    queueItemId:res.item.queueItemId,host:d.host,pairId:d.pairId||cur.pairId||'',kind:cur.kind,
    threadId:cur.threadId,clientRequestId:cur.clientRequestId,text:cur.text||res.item.text||'',
    instanceId:res.item.instanceId||'',turnId:res.item.turnId||'',status:res.item.status||'verify',reason:res.item.reason||''
   })
  }else{
   nativeQueueMgr.reconcileStatus(cur.queueItemId,{status:res.item.status,reason:res.item.reason||''})
  }
  notice(`排队状态：${nativeQueueStatusLabel(res.item.status)}`)
 }else{
  nativeQueueMgr.reconcileStatus(cur.queueItemId,{status:'verify',reason:'not_found'})
  notice('电脑端未查到该排队项，已保持待核对（未重发）')
 }
 if(selected)renderFollowUpControls(selected)
}

async function cancelNativeQueueItem(d,queueItemId){
 const cur=nativeQueueMgr.get(queueItemId)
 if(!d||!cur||!cur.canCancel)return
 const res=await call('queueCancel',{host:d.host,queueItemId:cur.queueItemId}).catch(()=>({error:'offline'}))
 if(!res||res.error){
  nativeQueueMgr.applyCancelOutcome(cur.queueItemId,{outcome:'verify',reason:res?.error||'cancel_unconfirmed'})
  notice('取消排队结果未确认，已记为待核对（请点核对状态）')
 }else{
  const out=res.outcome||res.item?.status||'verify'
  if(out==='executing'){
   nativeQueueMgr.reconcileStatus(cur.queueItemId,{status:'executing'})
   if(selected)renderFollowUpControls(selected)
   notice('该项已开始提交，无法取消');return
  }
  nativeQueueMgr.applyCancelOutcome(cur.queueItemId,{outcome:out,reason:res.reason||''})
  notice(out==='cancelled'?'已取消原生排队':out==='executed'?'该排队项已先一步开始执行，未能取消':'取消结果待核对')
 }
 if(selected)renderFollowUpControls(selected)
}

async function steerCurrentTurn(s){
 if(!s||s.new||s.queueBusy)return
 const activeTurn=s.history?.activeTurn||null
 if(!activeTurn?.instanceId||!activeTurn?.turnId){
  notice('当前轮次标识已失效，内容已保留在本机草稿（未转下一轮，未中止原任务）')
  renderFollowUpControls(s);return
 }
 const ta=by('message')
 const rawText=ta?ta.value.trim():''
 const composed=composeActiveMessage(s)
 if(composed.empty)return
 if(composed.overflow>0){notice(`最终内容为 ${composed.length} 字，超出 8,000 字上限 ${composed.overflow} 字，请缩短后再补充`);return}
 const Q=window.AgentHubQuotes
 const quotesNow=currentQuotes(s)
 if(Q&&quotesNow.length){
  const qv=Q.validateQuotesForSend({quotes:quotesNow,target:currentTargetSpec(s),activeDevices:new Map(devices.map(d=>[d.host,d])),sourceVersions:collectLiveSourceVersions(s,quotesNow)})
  if(!qv.ok){notice(qv.message||'请先核对或确认引用后再补充当前轮');return}
 }
 const finalText=composed.finalText
 const snapDraftId=s.draftId
 const cid=genReqId('str')
 s.queueBusy=true
 renderFollowUpControls(s)
 const res=await call('steerTurn',{
  host:s.d.host,
  id:s.r.id,
  clientRequestId:cid,
  text:finalText,
  expectedInstanceId:activeTurn.instanceId,
  expectedTurnId:activeTurn.turnId
 }).catch(()=>({error:'offline'}))
 s.queueBusy=false
 if(!res||res.error||!res.steered){
  // C5: Expired/rejected steer returns text to draft — NEVER converts to next-turn and NEVER aborts old turn!
  const msg=res?.error==='turn_changed'?'当前轮次已结束或切换，内容已退回本机草稿（未转下一轮，未中止原任务）'
   :res?.error==='unsupported'?'当前工具不支持补充当前轮，内容已保留在本机草稿'
   :`补充当前轮未生效（${errors[res?.error]||res?.error||'未知错误'}），内容已保留在本机草稿`
  notice(msg)
  if(selected===s){s.followUpMode='draft';renderFollowUpControls(s)}
  return
 }
 clearFollowUpDraft(s,snapDraftId,rawText)
 notice('已补充至当前运行轮次')
 if(selected===s)renderFollowUpControls(s)
}

async function reconcilePendingNativeQueueItems(targetHost=''){
 const all=nativeQueueMgr.listAll().filter(it=>it.canCheckStatus&&(!targetHost||it.host===targetHost))
 await Promise.allSettled(all.map(it=>{
  const d=devices.find(x=>x.host===it.host)
  if(!d||!d.online||d.authError)return Promise.resolve()
  return reconcileNativeQueueItem(d,it.queueItemId)
 }))
}

if(by('fileViewerBack'))by('fileViewerBack').onclick=()=>closeFileViewer()
if(by('fileRefreshNowBtn'))by('fileRefreshNowBtn').onclick=()=>{
 if(!fileViewerState.open||!fileViewerState.relPath)return
 fileViewerState.hasRemoteUpdate=false
 renderFileRefreshPrompt()
 // M1: Always reload the viewed file's exact (host, rootId, rootName), never fileState's switched target!
 openWorkspaceFile({
  name:fileViewerState.name,relPath:fileViewerState.relPath,ext:fileViewerState.ext,kind:fileViewerState.kind,size:fileViewerState.size
 },{
  preserveView:true,
  host:fileViewerState.host,
  rootId:fileViewerState.rootId,
  rootName:fileViewerState.rootName
 })
}
if(by('fileRefreshDismissBtn'))by('fileRefreshDismissBtn').onclick=()=>{
 fileViewerState.hasRemoteUpdate=false
 if(fileViewerState.remoteFileVersion)fileViewerState.fileVersion=fileViewerState.remoteFileVersion
 renderFileRefreshPrompt()
}
if(by('fileViewerQuote'))by('fileViewerQuote').onclick=()=>quoteFileToChat()
if(by('fileModeSource'))by('fileModeSource').onclick=()=>{fileViewerState.mode='source';renderFileViewer()}
if(by('fileModePreview'))by('fileModePreview').onclick=()=>{fileViewerState.mode='preview';renderFileViewer()}
if(by('fileViewerCopy'))by('fileViewerCopy').onclick=async()=>{
 if(!fileViewerState.content)return
 await call('copy',{text:fileViewerState.content})
 notice('已复制文件内容')
}

async function pollConnSnapshots(targetHost=''){
 const res=await call('connStatus',{}).catch(()=>null)
 if(!res||!Array.isArray(res.devices))return
 if(typeof res.networkAvailable==='boolean')lastNetworkAvailable=res.networkAvailable
 let changed=false
 for(const item of res.devices){
  if(targetHost&&item.host!==targetHost)continue
  const d=devices.find(x=>x.host===item.host)
  if(!d)continue
  if(item.etState)d.etState=item.etState
  if(item.connSnapshot&&applyDeviceConnSnapshot(d,item.connSnapshot,{source:'native'}))changed=true
 }
 if(changed){
  const curDev=targetHost?devices.find(x=>x.host===targetHost):(selected?.d||devices.find(x=>x.connUncertain))
  if(curDev&&curDev.connUncertain&&netPillState==='reconnecting'){
   const tx=by('netPillText')
   if(tx)tx.textContent=connPhaseLabel(curDev)
  }
  if(view==='chat'&&selected&&(!targetHost||selected.d.host===targetHost))paintState(selected)
  if(isDevicesVisible())renderDevices()
 }
}

let netSwitchEpoch=0,reconnectSeq=0
const hostRecoveryState=new Map() // host -> { seq, pairId, epoch, promise }
window.onNetworkChanged=async epoch=>{
 const hadVerifying=devices.some(d=>d&&d.verifyingCert)
 netSwitchEpoch=netVerify.switchNetwork(epoch,devices)
 readingStore?.cancelLocate('network_changed')
 if(hadVerifying){
  if(isDevicesVisible())renderDevices()
  notice('网络已切换，请重新验证')
 }
 for(const d of devices){
  if(d.authError)continue
  d.connUncertain=true
  applyDeviceConnSnapshot(d,{route:d.mode||'tailscale',phase:'reconnecting',observedAt:Date.now(),reason:'network_changed'},{source:'js'})
 }
 if(view==='chat'&&selected)paintState(selected)
 const focusDev=selected?.d||devices[0]
 if(focusDev&&!focusDev.authError){
  scheduleNetPillReconnecting(connPhaseLabel(focusDev),1500)
 }
 await orderedReconnectRecovery({reason:'network_changed'})
}

// B1 + B2: Per-host isolated 3-phase recovery (NEVER touches other hosts' streams, uploads, drafts, selection, or scroll!)
async function recoverSingleHost(targetHost,{reason='single',epoch=netSwitchEpoch}={}){
 const d0=devices.find(x=>x.host===targetHost)
 if(!d0)return {host:targetHost,status:'missing'}
 // B2: Stop network recovery immediately on auth/certificate failure — NEVER switch route or clear credentials!
 if(d0.authError){
  return {host:targetHost,status:'auth_blocked',error:d0.authError}
 }
 const startPairId=d0.pairId||''
 const prev=hostRecoveryState.get(targetHost)
 // B2: Coalesce repeated clicks / concurrent requests on the same host within the same epoch & pairId!
 if(prev&&prev.promise&&prev.epoch===epoch&&prev.pairId===startPairId&&reason!=='network_changed'){
  return prev.promise
 }
 const mySeq=(prev?.seq||0)+1
 const entry={seq:mySeq,pairId:startPairId,epoch,promise:null}
 const isStillCurrent=()=>{
  const cur=hostRecoveryState.get(targetHost)
  if(!cur||cur.seq!==mySeq||cur.epoch!==netSwitchEpoch)return false
  const live=devices.find(x=>x.host===targetHost)
  if(!live)return false
  if(startPairId&&live.pairId&&live.pairId!==startPairId)return false
  return true
 }

 const run=(async()=>{
  // Only capture/restore composer focus & scroll if the currently open chat belongs to THIS targetHost!
  const ta=by('message'),msgBox=by('messages')
  const targetIsSelected=!!(view==='chat'&&selected&&selected.d?.host===targetHost)
  const originViewId=targetIsSelected?selected.viewId:0
  const originDraftId=targetIsSelected?selected.draftId:''
  const hadFocus=!!(targetIsSelected&&ta&&document.activeElement===ta)
  const savedVal=targetIsSelected&&ta?ta.value:''
  const savedSelStart=hadFocus&&Number.isInteger(ta.selectionStart)?ta.selectionStart:null
  const savedSelEnd=hadFocus&&Number.isInteger(ta.selectionEnd)?ta.selectionEnd:null
  const savedScrollTop=targetIsSelected&&msgBox?msgBox.scrollTop:0
  const wasNearBottom=targetIsSelected&&msgBox?(msgBox.scrollHeight-msgBox.scrollTop-msgBox.clientHeight<=40):true
  let userEdited=false,userScrolled=false
  const onUserEdit=()=>{userEdited=true}
  const onUserScroll=()=>{userScrolled=true}
  if(targetIsSelected&&ta){ta.addEventListener('input',onUserEdit);ta.addEventListener('compositionstart',onUserEdit)}
  if(targetIsSelected&&msgBox){msgBox.addEventListener('wheel',onUserScroll,{passive:true});msgBox.addEventListener('touchstart',onUserScroll,{passive:true});msgBox.addEventListener('pointerdown',onUserScroll,{passive:true})}
  try{
   // Phase 1: Verify target connection snapshot, pairing & list ONLY for targetHost
   await pollConnSnapshots(targetHost)
   if(!isStillCurrent())return {host:targetHost,status:'superseded'}
   await refresh({skipSideEffects:true,targetHost})
   if(!isStillCurrent())return {host:targetHost,status:'superseded'}
   const d=devices.find(x=>x.host===targetHost)
   if(!d)return {host:targetHost,status:'missing'}
   if(d.authError){
    if(selected&&selected.d?.host===targetHost&&activeStream){
     finishStream(selected,'unauthorized')
    }
    return {host:targetHost,status:'auth_blocked',error:d.authError}
   }
   if(!d.online){
    // Still populate localVerifyOps for offline pending submissions so user sees visible 待核实 cards!
    await reconcilePendingOps(targetHost).catch(()=>{})
    if(!isStillCurrent())return {host:targetHost,status:'superseded'}
    // Light health check to separate reachable-but-list-failed vs unreachable without blocking other hosts
    if(reason==='single'){
     await probeDeviceHealth(d,{force:true})
     if(!isStillCurrent())return {host:targetHost,status:'superseded'}
    }
    return {host:targetHost,status:'pending',error:d.error||'offline'}
   }

   // Phase 2: Reconcile & deduplicate pending ops, uploads & native queue items STRICTLY scoped to targetHost
   await Promise.allSettled([
    reconcilePendingOps(targetHost),
    syncNativeUploads(0,targetHost).then(()=>reconcileStalledUploads(targetHost)),
    reconcilePendingNativeQueueItems(targetHost)
   ])
   if(!isStillCurrent())return {host:targetHost,status:'superseded'}

   // Phase 3: Resume task stream (ONLY if background TaskSyncService watch is NOT active!), collab & target chat stream
   if(d.online&&!d.authError&&d.apiVersion>=2&&active&&!watchState.watching&&d.taskSync&&d.taskSync.supported!==false){
    syncDeviceTasks(d,true)
   }
   if(isTasksVisible()&&(!taskMachineFilter||taskMachineFilter===targetHost)){
    syncDeviceCollab(d,false)
   }
   if(view==='chat'&&selected&&selected.d?.host===targetHost&&d.online&&!d.authError){
    if(selected.streaming&&selected.runId&&!activeStream){
     attachStream(selected,selected.runId)
    }else if(!selected.new&&!selected.streaming){
     await poll(true)
    }else{
     paintState(selected)
    }
   }
   if(!isStillCurrent())return {host:targetHost,status:'superseded'}

   // Restore focus/selection ONLY for targetHost's own chat when user did NOT edit/compose and focus was lost
   const sameChat=!!(targetIsSelected&&view==='chat'&&selected&&selected.d?.host===targetHost&&selected.viewId===originViewId&&selected.draftId===originDraftId)
   if(sameChat&&hadFocus&&ta&&!ta.disabled&&!imeComposing&&!userEdited&&ta.value===savedVal&&document.activeElement!==ta){
    ta.focus()
    if(savedSelStart!==null&&savedSelEnd!==null){
     const len=ta.value.length
     try{ta.setSelectionRange(Math.min(savedSelStart,len),Math.min(savedSelEnd,len))}catch{}
    }
   }
   if(sameChat&&msgBox&&!wasNearBottom&&!userScrolled&&!selected?.readingResumePending&&!readingStore?.activeLocateId()){
    withProgrammaticScroll(selected,()=>{msgBox.scrollTop=savedScrollTop})
   }
   d.lastRecoveryAt=Date.now()
   d.lastRecoveryResult='ok'
   if(isDevicesVisible())renderDevices()
   return {host:targetHost,status:'ok'}
  }finally{
   if(targetIsSelected&&ta){ta.removeEventListener('input',onUserEdit);ta.removeEventListener('compositionstart',onUserEdit)}
   if(targetIsSelected&&msgBox){msgBox.removeEventListener('wheel',onUserScroll);msgBox.removeEventListener('touchstart',onUserScroll);msgBox.removeEventListener('pointerdown',onUserScroll)}
   const cur=hostRecoveryState.get(targetHost)
   if(cur&&cur.seq===mySeq)cur.promise=null
  }
 })()
 entry.promise=run
 hostRecoveryState.set(targetHost,entry)
 return run
}

// A3 + B1 + B2 canonical ordered recovery: supports single-host isolated recovery AND parallel multi-host recovery!
async function orderedReconnectRecovery({reason='manual',targetHost=''}={}){
 if(!devices.length)return {results:[],summaryText:''}
 const epoch=netSwitchEpoch
 if(targetHost){
  const r=await recoverSingleHost(targetHost,{reason:reason==='manual'?'single':reason,epoch})
  const d=devices.find(x=>x.host===targetHost)
  const nm=d?.name||'该电脑'
  let summaryText=''
  if(r.status==='ok'){
   const verifyCnt=msgQueue.listAll().filter(x=>!x.dismissed&&x.host===targetHost&&(x.status==='verify'||x.status==='checking')).length
   summaryText=verifyCnt?`${nm} 已恢复 · 有 ${verifyCnt} 条发送记录待核对`:`${nm} 已恢复连接`
  }else if(r.status==='auth_blocked'){
   summaryText=`${nm} 需核对配对或证书，已停止自动重连`
  }else if(r.status==='pending'){
   summaryText=`${nm} 暂未恢复，可点「查看原因」诊断`
  }
  if(reason==='single'&&summaryText)notice(summaryText)
  return {results:[r],summaryText}
 }
 ++reconnectSeq
 const hostList=devices.map(d=>d.host)
 const settled=await Promise.all(hostList.map(h=>recoverSingleHost(h,{reason,epoch}).catch(()=>({host:h,status:'pending'}))))
 if(epoch!==netSwitchEpoch)return {results:settled,summaryText:''}
 const okCount=settled.filter(x=>x.status==='ok').length
 const checkCount=settled.filter(x=>x.status==='pending'||x.status==='auth_blocked').length
 let summaryText=''
 if(checkCount===0&&okCount>0)summaryText=`已恢复全部 ${okCount} 台电脑`
 else if(okCount>0&&checkCount>0)summaryText=`${okCount} 台已恢复，${checkCount} 台待检查`
 else if(checkCount>0)summaryText=`${checkCount} 台待检查，可查看离线诊断`
 return {results:settled,summaryText}
}

Promise.all([call('appInfo'),call('devices'),call('getPrefs'),call('watchState')]).then(async([info,dev,pf,ws])=>{
 if(info&&info.versionName)appMeta=info
 if(pf&&!pf.error){
  const migratedSlim=!pf.slimV19
  prefs={
   theme:pf.theme||'auto',
   sessions:pf.sessions||{},
   watchedCollabs:pf.watchedCollabs||{},
   persistDraftsEncrypted:!!pf.persistDraftsEncrypted,
   inboxGroupMode:pf.inboxGroupMode==='time'?'time':'project',
   compactRail:migratedSlim?true:(pf.compactRail!==false),
   showInlineStats:!!pf.showInlineStats,
   slimV19:true,
   diagSummary:pf.diagSummary&&typeof pf.diagSummary==='object'?pf.diagSummary:{}
  }
  visits=pf.workbench?.disabled?[]:work.restore(pf.workbench)
  prefs.workbench={v:1,hideStats:!!pf.workbench?.hideStats,disabled:!!pf.workbench?.disabled,rows:visits}
  readingStore?.setDisabled(!!prefs.workbench.disabled)
  inboxGroupMode=prefs.inboxGroupMode
  if(migratedSlim)savePrefs()
 }
 if(typeof dev?.networkAvailable==='boolean')lastNetworkAvailable=dev.networkAvailable
 syncGroupModeBtn()
 syncRailModeUI()
 syncSplitLayout()
 if(ws&&!ws.error)watchState={...watchState,...ws}
 applyTheme()
 renderOta()
 renderWatchControls()
 syncWatchedCollabsToNative()
 const devList=dev.devices||[]
 const activeMap=new Map(devList.map(d=>[d.host,d]))
 if(prefs.persistDraftsEncrypted){
  const enc=await call('loadEncryptedDrafts',{}).catch(()=>null)
  if(enc&&(enc.ok===false||enc.corrupt||enc.error)){
   encLoadCorrupt=true
   encSaveState='failed'
   renderEncDraftToggle()
   if(Number(enc.writeGen)>encWriteVersion)encWriteVersion=Number(enc.writeGen)
   notice('本机加密草稿读取失败，已保留原文件未覆盖，请检查存储后重试')
  }else if(enc&&!enc.error){
   if(Number(enc.writeGen)>encWriteVersion)encWriteVersion=Number(enc.writeGen)
   if(enc.drafts)draftMgr.importSnapshot(enc.drafts,activeMap)
   if(enc.queue)msgQueue.importVerifySnapshot(enc.queue,activeMap)
     restorePiIntents(enc,activeMap)
  }
 }
 const hadPendingDl=!!pendingDeepLinkRaw
 setDevices(devList,{skipShow:hadPendingDl})
 bootReady=true
 updateWorkStrip()
 if(pendingDeepLinkRaw){
  const rawDl=pendingDeepLinkRaw
  pendingDeepLinkRaw=null
  window.openDeepLink(rawDl)
 }
 if(prefs.persistDraftsEncrypted){
  setTimeout(()=>reconcileRestoredQueue().catch(()=>{}),400)
 }
})
function contextSummary(live,info){
 // A usage and its limit must come from the same model snapshot.
 const source=live||info
 const used=source?.contextTokens
 const limit=source?.contextWindow
 if(!Number.isFinite(used)||used<0)return {pct:null,text:null}
 if(!Number.isFinite(limit)||limit<=0)return {pct:null,text:used.toLocaleString()+' tokens'}
 const pct=Math.round(used*100/limit)
 return {pct,text:used.toLocaleString()+' / '+limit.toLocaleString()+' ('+pct+'%)'}
}
const statsValue=(n,suffix='')=>Number.isFinite(n)?n.toLocaleString()+suffix:'未知'
const statsTime=n=>Number.isFinite(n)?fmtDur(n):'未知'
const statsRate=n=>Number.isFinite(n)?'≈ '+n.toFixed(1)+' t/s':'未知'
function statsGrid(items){
 const grid=el('div','statsGrid')
 for(const [label,value] of items){
  const cell=el('div','statCell')
  cell.append(el('small','',label),el('strong','',value))
  grid.append(cell)
 }
 return grid
}
function statsBar(pct){
 const bar=el('div','statsBar')
 const fill=el('div','')
 fill.style.width=Math.min(100,Math.max(0,pct))+'%'
 bar.append(fill)
 return bar
}
function quotaBreakdown(data){
 const box=el('details','statsDetails')
 box.append(el('summary','','电脑额度缓存 · '+(data?.pools?.length||0)+' 个来源'))
 if(!data?.pools?.length)box.append(el('p','statsHint','暂无可用缓存，剩余额度未知'))
 for(const pool of data?.pools||[]){
  const head=el('div','statProvider',pool.provider||'未知来源')
  const age=pool.updatedAt?new Date(pool.updatedAt).toLocaleString():'未知时间'
  const meta=[pool.sharedPool?'共享池 '+pool.sharedPool:'',pool.source||data.source,age].filter(Boolean).join(' · ')
  const windows=pool.windows?.length?pool.windows:[pool]
  box.append(head,el('small','statsHint',meta))
  for(const w of windows){
   const pct=w.remainingPct
   const title=[w.group,w.window].filter(Boolean).join(' · ')||'额度'
   const valid=Number.isFinite(pct)&&pct>=0&&pct<=100
   box.append(el('div','statsWindow',title+'　剩余 '+(valid?statsValue(pct,'%'):'未知')))
   if(valid)box.append(statsBar(pct))
   if(w.reset)box.append(el('small','statsHint','重置时间 '+String(w.reset)))
  }
 }
 return box
}
function modelCaption(r){
 return [r.kind,r.provider,r.model||'模型未回传',r.effort].filter(Boolean).join(' · ')
}
function recentStats(rows){
 const list=el('details','statsDetails')
 list.append(el('summary','','最近结束的任务 · '+rows.length))
 for(const r of rows){
  const label={done:'完成',error:'失败',aborted:'中止',verify:'待核实',acknowledged:'已核对'}[r.status]||'未知'
  const one=el('div','statHistory')
  one.append(el('strong','',modelCaption(r)),el('small','statsHint',
   [new Date(r.at).toLocaleString(),label,statsTime(r.elapsedMs),statsRate(r.avgTps)].join(' · ')))
  list.append(one)
 }
 return list
}
function showSessionStats(s,box){
 const d=s.d,id=s.r.id,pair=d.pairId
 const available=d.online&&!!d.serverFeatures?.runStats&&!d.authError
 let quota=d.quota,latest=null
 const paint=report=>{
  latest=report
  box.textContent=''
  const running=s.streaming?(s.live?.progress||report?.current?.[0]):report?.current?.[0]
  const r=running||(!s.streaming&&report?.recent?.[0])
  const ctx=contextSummary(running,s.streaming?null:s.history?.sessionInfo)
  box.drawHeader(running,ctx)
  if(ctx.pct!==null){
   const c=el('div','contextMeter'+(ctx.pct>=80?' pressure':''))
   c.append(el('strong','',ctx.pct>=80?'上下文已使用 '+ctx.pct+'% · 建议整理后继续':'上下文已使用 '+ctx.pct+'%'),statsBar(ctx.pct))
   if(ctx.pct>=80)c.append(el('small','statsHint','可先让模型整理交接摘要，再开新会话。支持原生压缩时也可在下方手动操作。'))
   box.append(c)
  }
  if(r){
   box.append(el('strong','statHeading',running?'本次运行':'最近一次 AgentHub 任务'),
    el('div','statsHint',modelCaption(r)),
    statsGrid([['首字耗时',statsTime(r.firstMs)],['平均生成',statsRate(r.avgTps)],['运行耗时',statsTime(r.elapsedMs)],
     [r.lastCall?'末次输入 Token':'输入 Token',statsValue(r.input)],[r.lastCall&&r.output!=null?'末次输出 Token':'输出 Token',r.output!=null?statsValue(r.output):r.estimatedTokens?'≈ '+statsValue(r.estimatedTokens):'未知'],['工具调用',statsValue(r.tools,' 次')]]))
   if(running)box.querySelector('.statCell:nth-child(3) strong').dataset.liveTime='1'
   const usageNote=r.lastCall?'Codex 的原生用量仅指最后一次模型调用。':'输入、输出按客户端回传口径显示。'
   box.append(el('p','statsHint','≈ 为分段估算，含思考和工具参数，排除工具等待。'+usageNote))
  }else box.append(el('p','statsHint',!available?'此电脑未连接或未提供统计':report?.error?'运行统计暂不可用':report?(s.streaming?'等待本轮采样…':'近 30 天暂无本会话的运行记录'):'正在读取运行记录…'))
  if(report?.recent?.length)box.append(recentStats(report.recent))
  box.append(quotaBreakdown(quota))
 }
 const inspector=s.statsInspector={box,wasRunning:s.streaming,started:s.live?.progress,update(){
  const state=[...box.querySelectorAll('details')].map(el=>el.open)
  this.started=s.live?.progress
  paint(latest)
  box.querySelectorAll('details').forEach((el,i)=>el.open=!!state[i])
 }}
 paint(null)
 const valid=()=>s.statsInspector===inspector&&box.isConnected&&selected===s&&d.pairId===pair&&s.r.id===id&&devices.includes(d)&&!d.authError
 if(d.online&&!d.authError&&d.apiVersion>=2)call('quota',{host:d.host}).then(q=>{
  if(!valid()||q.error)return
  d.quota=quota=q
  const old=box.lastElementChild,next=quotaBreakdown(q)
  next.open=old.open
  old.replaceWith(next)
 })
 if(available&&id)call('stats',{host:d.host,threadId:id,days:30}).then(r=>{
  if(!valid())return
  const expanded=box.lastElementChild.open
  paint(r.pairId===pair?r:{error:'unavailable'})
  box.lastElementChild.open=expanded
 })
}

function showModelStats(){
 let days=7,device='',revision=0,refresh
 openSheet({title:'模型表现与额度',actionText:'刷新',onAction:()=>refresh(),renderItems(box){
  box.textContent=''
  const tabs=el('div','statsTabs'),select=el('select','statsDevice')
  select.setAttribute('aria-label','选择统计电脑')
  select.add(new Option('全部电脑',''))
  for(const d of devices)select.add(new Option(d.name,d.host))
  select.onchange=()=>{device=select.value;draw()}
  tabs.append(select)
  for(const n of [1,7,30]){
   const b=el('button','',n===1?'24 小时':n+' 天')
   b.type='button';b.dataset.days=n;b.onclick=()=>{days=n;draw()}
   tabs.append(b)
  }
  const results=el('div','statsResults')
  box.append(tabs,el('p','statsHint','每台电脑分别统计当前配对最近 1,000 条记录。耗时和估算速度取成功任务的中位数，缺少采样的任务不参与对应计算。'),results)
  function draw(){
   const ticket=++revision
   for(const b of tabs.querySelectorAll('button'))b.setAttribute('aria-pressed',String(+b.dataset.days===days))
   results.textContent=''
   for(const d of devices.filter(x=>!device||x.host===device)){
    const pair=d.pairId
    const section=el('section','statsSection')
    results.append(section)
    const title=el('h3','',d.name)
    const info=el('div','statsHint','读取中…'),body=el('div',''),credits=el('div','')
    section.append(title,info,body,credits)
    if(!d.online||d.authError){info.textContent='电脑离线或需要重新配对';continue}
    const valid=()=>section.isConnected&&revision===ticket&&devices.includes(d)&&pair===d.pairId&&!d.authError
    if(d.apiVersion>=2)call('quota',{host:d.host}).then(q=>{
     if(valid())credits.append(quotaBreakdown(q))
    })
    if(!d.serverFeatures?.runStats){info.textContent='升级电脑端到 0.15.0 后可查看统计';continue}
    call('stats',{host:d.host,days}).then(r=>{
     if(!valid())return
     if(r.error||r.pairId!==pair||!Array.isArray(r.groups)){info.textContent='统计暂不可用，请刷新';return}
     info.textContent='已结束 '+r.count+' 次 · 运行中 '+r.current.length+' 次'
     for(const g of r.groups){
      const card=el('div','statsModel')
      const other=g.total-g.success-g.failed-g.aborted
      card.append(el('strong','statHeading',modelCaption(g)),
       el('small','statsHint','完成 '+g.success+' · 失败 '+g.failed+' · 中止 '+g.aborted+(other?' · 其他 '+other:'')+' · 测速 '+g.measured+' 次'),
       statsGrid([['首字耗时',statsTime(g.firstMs)],['生成速度',statsRate(g.avgTps)],['总耗时',statsTime(g.elapsedMs)]]))
      body.append(card)
     }
     if(r.recent.length)body.append(recentStats(r.recent))
    })
   }
   if(!results.childElementCount)results.append(el('div','emptyState','请先添加电脑'))
  }
  refresh=draw
  draw()
 }})
}
by('statsOpen').onclick=showModelStats
