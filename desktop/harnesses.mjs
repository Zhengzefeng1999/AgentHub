import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createHash,randomBytes} from 'node:crypto'

const home=os.homedir()
const cleanId=s=>String(s||'').trim().replace(/[^A-Za-z0-9_-]/g,'').slice(0,32)
const safeColor=c=>/^#[0-9a-fA-F]{6}$/.test(String(c||''))?String(c):'#1D4ED8'

function softBg(hex){
 try{
  const n=parseInt(hex.slice(1),16)
  const r=(n>>16)&255,g=(n>>8)&255,b=n&255
  const mix=v=>Math.round(v*0.1+255*0.9)
  return '#'+[mix(r),mix(g),mix(b)].map(v=>v.toString(16).padStart(2,'0')).join('')
 }catch{return '#EFF6FF'}
}

function searchDirs(){
 const dirs=[]
 const envPath=process.env.PATH||process.env.Path||''
 for(const p of envPath.split(path.delimiter))if(p&&fs.existsSync(p))dirs.push(p)
 for(const extra of [
  path.join(home,'.opencode','bin'),
  path.join(home,'.local','bin'),
  path.join(home,'AppData','Roaming','npm'),
  path.join(home,'AppData','Local','Programs')
 ]){
  if(fs.existsSync(extra)&&!dirs.some(d=>d.toLowerCase()===extra.toLowerCase()))dirs.push(extra)
 }
 return dirs
}

const cmdCache=new Map()
export function resolveCommand(raw){
 const cmd=String(raw||'').trim()
 if(!cmd)return ''
 const cached=cmdCache.get(cmd)
 if(cached&&cached.until>Date.now())return cached.resolved
 let resolved=''
 const exts=process.platform==='win32'?['','.exe','.cmd','.bat']:['']
 if(path.isAbsolute(cmd)||cmd.includes('\\')||cmd.includes('/')){
  for(const ext of exts){
   const candidate=cmd.toLowerCase().endsWith(ext)?cmd:cmd+ext
   if(fs.existsSync(candidate)&&fs.statSync(candidate).isFile()){resolved=candidate;break}
  }
 }else{
  for(const dir of searchDirs()){
   for(const ext of exts){
    const candidate=path.join(dir,cmd.toLowerCase().endsWith(ext)?cmd:cmd+ext)
    try{if(fs.existsSync(candidate)&&fs.statSync(candidate).isFile()){resolved=candidate;break}}catch{}
   }
   if(resolved)break
  }
 }
 cmdCache.set(cmd,{resolved,until:Date.now()+20000})
 return resolved
}

export function clearCommandCache(){cmdCache.clear()}

export function unwrapShim(resolvedPath){
 if(!resolvedPath||process.platform!=='win32')return {exec:resolvedPath,prefix:[]}
 const low=resolvedPath.toLowerCase()
 if(!low.endsWith('.cmd')&&!low.endsWith('.bat'))return {exec:resolvedPath,prefix:[]}
 try{
  const body=fs.readFileSync(resolvedPath,'utf8')
  const dp0=path.dirname(resolvedPath)
  // Pattern 1: "%_prog%" "%dp0%\node_modules\...\bin.js" %*
  const mNode=body.match(/"%_prog%"\s+"%dp0%\\([^"]+)"/i)
  if(mNode){
   const script=path.join(dp0,mNode[1])
   if(fs.existsSync(script))return {exec:process.execPath,prefix:[script]}
  }
  // Pattern 2: "%dp0%\node_modules\...\tool.exe" %*
  const mExe=body.match(/"%dp0%\\([^"]+\.exe)"/i)
  if(mExe){
   const exe=path.join(dp0,mExe[1])
   if(fs.existsSync(exe))return {exec:exe,prefix:[]}
  }
 }catch{}
 return {exec:process.env.ComSpec||'cmd.exe',prefix:['/d','/s','/c',resolvedPath]}
}

function hasCodexInstalled(cmdOverride){
 if(cmdOverride&&resolveCommand(cmdOverride))return true
 try{
  const dir=path.join(home,'.codex')
  if(fs.existsSync(dir)&&fs.readdirSync(dir).some(n=>/^state_\d+\.sqlite$/.test(n)))return true
 }catch{}
 return !!resolveCommand('codex')
}
function hasAgyInstalled(cmdOverride){
 if(cmdOverride&&resolveCommand(cmdOverride))return true
 const agy=path.join(home,'.gemini','antigravity','conversation_summaries.db')
 const cli=path.join(home,'.gemini','antigravity-cli','conversation_summaries.db')
 return fs.existsSync(agy)||fs.existsSync(cli)||!!resolveCommand('agy')
}
function hasPiInstalled(){
 try{
  const rp=path.join(home,'.pi','agent','remote-agents.json')
  if(!fs.existsSync(rp))return false
  const remote=JSON.parse(fs.readFileSync(rp,'utf8')).remotes||{}
  return Object.values(remote).some(x=>/^http:\/\/(localhost|127\.0\.0\.1):[0-9]+\/?$/.test(x.url||''))
 }catch{return false}
}
function hasOpenCodeInstalled(cmdOverride){
 return !!resolveCommand(cmdOverride||'opencode')||fs.existsSync(path.join(home,'.local','share','opencode','opencode.db'))
}
function hasClaudeInstalled(cmdOverride){
 return !!resolveCommand(cmdOverride||'claude')
}
function hasDshInstalled(cmdOverride){
 return !!resolveCommand(cmdOverride||'dsh')
}

export const BUILTINS=[
 {
  id:'Codex',name:'Codex',short:'CX',color:'#1D4ED8',bg:'#EFF6FF',
  desc:'App Server 直连',protocol:'codex',builtin:true,
  command:'codex',args:['app-server'],useProxy:true,
  supportsModels:true,supportsEffort:true,detect:hasCodexInstalled
 },
 {
  id:'Antigravity',name:'Antigravity',short:'AG',color:'#6D28D9',bg:'#F5F3FF',
  desc:'ACP 原生直连',protocol:'antigravity',builtin:true,
  command:'agy',args:['acp'],useProxy:true,
  supportsModels:true,supportsEffort:true,detect:hasAgyInstalled
 },
 {
  id:'Pi',name:'Pi',short:'Pi',color:'#047857',bg:'#ECFDF5',
  desc:'Pi Web 实时流',protocol:'pi',builtin:true,
  command:'',args:[],useProxy:false,
  supportsModels:true,supportsEffort:true,detect:hasPiInstalled
 },
 {
  id:'ClaudeCode',name:'Claude Code',short:'CC',color:'#C2410C',bg:'#FFF7ED',
  desc:'Stream-JSON 直连',protocol:'claude',builtin:true,
  command:'claude',args:[],useProxy:true,
  supportsModels:true,supportsEffort:true,detect:hasClaudeInstalled
 },
 {
  id:'OpenCode',name:'OpenCode',short:'OC',color:'#0F766E',bg:'#F0FDFA',
  desc:'ACP 原生直连',protocol:'opencode',builtin:true,
  command:'opencode',args:['acp'],useProxy:false,
  supportsModels:true,supportsEffort:false,detect:hasOpenCodeInstalled
 },
 {
  id:'DeepSeek',name:'DeepSeek',short:'DS',color:'#2563EB',bg:'#EFF6FF',
  desc:'DSH Headless 流',protocol:'dsh',builtin:true,
  command:'dsh',args:['--profile','headless'],useProxy:false,
  supportsModels:false,supportsEffort:false,detect:hasDshInstalled
 }
]

const VALID_CUSTOM_PROTOCOLS=new Set(['acp','claude-stream','dsh-json','cli'])

function configPath(){
 const base=process.env.AGENTHUB_HOME
 return base?path.join(base,'harnesses.json'):''
}

let cfgCache={mtimeMs:-1,data:{disabled:[],overrides:{},custom:[]}}
function readConfig(){
 const p=configPath()
 if(!p||!fs.existsSync(p))return {disabled:[],overrides:{},custom:[]}
 try{
  const st=fs.statSync(p)
  if(st.mtimeMs===cfgCache.mtimeMs)return cfgCache.data
  const raw=JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''))
  const data={
   disabled:Array.isArray(raw.disabled)?raw.disabled.map(String):[],
   overrides:(raw.overrides&&typeof raw.overrides==='object')?raw.overrides:{},
   custom:Array.isArray(raw.custom)?raw.custom:[]
  }
  cfgCache={mtimeMs:st.mtimeMs,data}
  return data
 }catch{return {disabled:[],overrides:{},custom:[]}}
}

export function listHarnesses({includeDisabled=false}={}){
 const cfg=readConfig()
 const out=[]
 const seen=new Set()

 for(const b of BUILTINS){
  const ov=cfg.overrides[b.id]||{}
  const command=typeof ov.command==='string'&&ov.command.trim()?ov.command.trim():b.command
  const disabled=cfg.disabled.includes(b.id)
  const detected=b.detect(command)
  if(!includeDisabled&&(disabled||!detected))continue
  seen.add(b.id)
  out.push({
   ...b,
   name:typeof ov.name==='string'&&ov.name.trim()?ov.name.trim().slice(0,24):b.name,
   command,
   useProxy:typeof ov.useProxy==='boolean'?ov.useProxy:b.useProxy,
   enabled:!disabled&&detected,
   detected
  })
 }

 for(const raw of cfg.custom){
  if(!raw||typeof raw!=='object')continue
  const id=cleanId(raw.id||raw.name)
  if(!id||seen.has(id))continue
  const protocol=VALID_CUSTOM_PROTOCOLS.has(raw.protocol)?raw.protocol:'cli'
  const command=String(raw.command||'').trim()
  if(!command)continue
  const enabled=raw.enabled!==false
  const resolved=resolveCommand(command)
  if(!includeDisabled&&(!enabled||!resolved))continue
  seen.add(id)
  const color=safeColor(raw.color)
  const name=String(raw.name||id).trim().slice(0,24)||id
  const short=String(raw.short||name.replace(/[^A-Za-z0-9\u4e00-\u9fa5]/g,'').slice(0,2).toUpperCase()||id.slice(0,2)).slice(0,3)
  const defaultDesc=protocol==='acp'?'ACP 自定义直连':protocol==='claude-stream'?'Stream-JSON 自定义':protocol==='dsh-json'?'JSON 事件流自定义':'CLI 流式自定义'
  const models=Array.isArray(raw.models)?raw.models.map(m=>typeof m==='string'?{id:m,name:m,levels:[]}:{id:String(m.id||''),name:String(m.name||m.id||''),levels:Array.isArray(m.levels)?m.levels:[]}).filter(m=>m.id):[]
  out.push({
   id,name,short,color,bg:safeColor(raw.bg)&&raw.bg?raw.bg:softBg(color),
   desc:String(raw.desc||defaultDesc).slice(0,24),
   protocol,builtin:false,enabled:enabled&&!!resolved,detected:!!resolved,
   command,
   args:Array.isArray(raw.args)?raw.args.map(String):typeof raw.args==='string'&&raw.args.trim()?raw.args.trim().split(/\s+/):[],
   resumeFlag:typeof raw.resumeFlag==='string'?raw.resumeFlag.trim():'',
   modelFlag:typeof raw.modelFlag==='string'?raw.modelFlag.trim():'',
   effortFlag:typeof raw.effortFlag==='string'?raw.effortFlag.trim():'',
   promptMode:raw.promptMode==='stdin'?'stdin':'arg',
   modelsCmd:Array.isArray(raw.modelsCmd)?raw.modelsCmd.map(String):[],
   models,
   supportsModels:!!(models.length||(Array.isArray(raw.modelsCmd)&&raw.modelsCmd.length)||protocol==='acp'||protocol==='claude-stream'),
   supportsEffort:!!(raw.effortFlag||protocol==='claude-stream'),
   useProxy:!!raw.useProxy
  })
 }
 return out
}

export function getHarness(id){
 return listHarnesses({includeDisabled:false}).find(h=>h.id===id)||null
}

let capCache={path:'',mtimeMs:-1,size:-1,data:{}}
function readCapabilityProbes(){
 const base=process.env.AGENTHUB_HOME
 if(!base)return {}
 const p=path.join(base,'capabilities.json')
 if(!fs.existsSync(p))return {}
 try{
  const st=fs.statSync(p)
  if(capCache.path===p&&st.mtimeMs===capCache.mtimeMs&&st.size===capCache.size)return capCache.data
  const raw=JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''))
  capCache={path:p,mtimeMs:st.mtimeMs,size:st.size,data:(raw&&typeof raw==='object')?raw:{}}
  return capCache.data
 }catch{return {}}
}

const verCache=new Map()
export function detectToolVersion(h){
 const cmdName=h?.command||(h?.protocol==='codex'?'codex':h?.protocol==='antigravity'?'agy':h?.protocol==='opencode'?'opencode':h?.protocol==='claude'||h?.protocol==='claude-stream'?'claude':'')
 if(!cmdName)return ''
 const now=Date.now()
 const cached=verCache.get(cmdName)
 if(cached&&now-cached.at<60000)return cached.ver
 let ver=''
 try{
  const resolved=resolveCommand(cmdName)||cmdName
  const {exec,prefix}=unwrapShim(resolved)
  const out=execFileSync(exec,[...prefix,'--version'],{encoding:'utf8',timeout:2500,windowsHide:true,stdio:['ignore','pipe','ignore']})
  ver=String(out||'').trim().split(/\r?\n/)[0].slice(0,64)
 }catch{}
 verCache.set(cmdName,{ver,at:now})
 return ver
}

const CLI_VERSIONED_PROTOCOLS=new Set(['codex','antigravity','opencode','claude','claude-stream'])

export function harnessFeatures(h,opts={}){
 const p=h?.protocol||''
 const probes=readCapabilityProbes()
 const recorded=probes[h?.id]||probes[p]||null
 // Spec §6 (A5): Without an explicit per-device local probe record in $AGENTHUB_HOME/capabilities.json,
 // protocol-capable features MUST default to 'unverified' (never fake hardcoded verified dates across machines!).
 const base=p==='codex'
  ?{approvals:'unverified',userInput:'unverified',images:'unverified',files:'unverified',abort:'verified',resumeNative:'verified',nativeBranch:'unsupported',nativeCompact:'unsupported',messageAnchors:'best_effort',queue:'unsupported',steer:'unsupported',turnControl:'unverified',desktopSessionIsolated:false,transportMode:'codex-app-server',branchFallback:'带引用新建',probedAt:null,source:'unprobed'}
  :p==='pi'
  ?{approvals:'unverified',userInput:'unverified',images:'unverified',files:'unverified',abort:'verified',resumeNative:'verified',nativeBranch:'unsupported',nativeCompact:'unsupported',messageAnchors:'best_effort',queue:'unsupported',steer:'unsupported',turnControl:'unverified',desktopSessionIsolated:false,transportMode:'pi-web-sse',branchFallback:'带引用新建',probedAt:null,source:'unprobed'}
  :p==='antigravity'
  ?{approvals:'unverified',userInput:'unsupported',images:'unverified',files:'unverified',abort:'verified',resumeNative:'verified',nativeBranch:'unsupported',nativeCompact:'unsupported',messageAnchors:'verified',queue:'unsupported',steer:'unsupported',turnControl:'unverified',desktopSessionIsolated:true,transportMode:'agy-acp-isolated',branchFallback:'带引用新建',probedAt:null,source:'unprobed'}
  :p==='opencode'
  ?{approvals:'unverified',userInput:'unsupported',images:'unverified',files:'unverified',abort:'verified',resumeNative:'verified',nativeBranch:'unsupported',nativeCompact:'unsupported',messageAnchors:'best_effort',queue:'unsupported',steer:'unsupported',turnControl:'unverified',desktopSessionIsolated:false,transportMode:'opencode-acp',branchFallback:'带引用新建',probedAt:null,source:'unprobed'}
  :p==='acp'
  ?{approvals:'unverified',userInput:'unsupported',images:'unverified',files:'unverified',abort:'verified',resumeNative:'unverified',nativeBranch:'unsupported',nativeCompact:'unsupported',messageAnchors:'best_effort',queue:'unsupported',steer:'unsupported',turnControl:'unverified',desktopSessionIsolated:false,transportMode:'custom-acp',branchFallback:'带引用新建',probedAt:null,source:'unprobed-custom'}
  :p==='claude'||p==='claude-stream'
  ?{approvals:'unsupported',userInput:'unsupported',images:'unsupported',files:'unverified',abort:'verified',resumeNative:'verified',nativeBranch:'unsupported',nativeCompact:'unsupported',messageAnchors:'best_effort',queue:'unsupported',steer:'unsupported',turnControl:'unverified',desktopSessionIsolated:false,transportMode:'claude-stream-json',branchFallback:'带引用新建',probedAt:null,source:'unprobed'}
  :{approvals:'unsupported',userInput:'unsupported',images:'unsupported',files:'unsupported',abort:'verified',resumeNative:'unsupported',nativeBranch:'unsupported',nativeCompact:'unsupported',messageAnchors:'best_effort',queue:'unsupported',steer:'unsupported',turnControl:'unsupported',desktopSessionIsolated:false,transportMode:p||'cli-stdout',branchFallback:'带引用新建',probedAt:null,source:'protocol-limit'}
 if(recorded&&typeof recorded==='object'){
  const merged={...base}
  const itemsObj=(recorded.items&&typeof recorded.items==='object')?recorded.items:null
  const hasItems=!!(itemsObj&&Object.keys(itemsObj).length)
  const needsCliVer=CLI_VERSIONED_PROTOCOLS.has(p)
  let curVerLoaded=false,curVer=''
  const getCurVer=()=>{
   if(curVerLoaded)return curVer
   curVerLoaded=true
   curVer=opts.currentToolVersion!==undefined?String(opts.currentToolVersion||'').trim():detectToolVersion(h)
   return curVer
  }
  const reqModel=typeof opts.model==='string'?opts.model.trim():''
  const details={}
  const staleReasons={}
  let latestProbedAt=null,latestVer='',latestModel='',latestSrc=''

  for(const k of ['approvals','userInput','images','files','abort']){
   const itemRec=itemsObj&&itemsObj[k]&&typeof itemsObj[k]==='object'?itemsObj[k]:null
   const rawStatus=itemRec?itemRec.status:recorded[k]
   if(!['verified','unverified','unsupported','unavailable'].includes(rawStatus))continue
   // Spec 5: When per-capability items exist, NEVER borrow top-level or another capability's model/version;
   // distinguish missing (null/undefined) from explicit empty string ('').
   const recVer=String((itemRec?itemRec.toolVersion:(!hasItems?recorded.toolVersion:''))||'').trim()
   const recReqModelRaw=String((itemRec?itemRec.requestedModel:(!hasItems?recorded.requestedModel:''))||'').trim()
   const recReqModel=recReqModelRaw==='default'?'':recReqModelRaw
   const rawActual=itemRec?(itemRec.actualModel??itemRec.model):(!hasItems?(recorded.actualModel??recorded.model):'')
   const recActualRaw=String(rawActual??'').trim()
   const recActualModel=recActualRaw==='default'?'':recActualRaw
   const recAt=typeof (itemRec?itemRec.probedAt:(!hasItems?recorded.probedAt:null))==='string'?(itemRec?itemRec.probedAt:recorded.probedAt):null
   const recSrc=String((itemRec?itemRec.source:(!hasItems?recorded.source:''))||'').slice(0,64)

   let effective=rawStatus
   let stale=''
   if(rawStatus==='verified'&&k!=='abort'){
    // Item 3 + Issue D (A5): Validate toolVersion AND actualModel independently per capability; unknown/changed version or model downgrades to unverified!
    if(needsCliVer||recVer){
     const cur=getCurVer()
     if(!recVer){effective='unverified';stale='missing_tool_version'}
     else if(!cur){effective='unverified';stale='tool_version_unknown'}
     else if(recVer!==cur){effective='unverified';stale='tool_version_changed'}
    }
    if(effective==='verified'&&reqModel){
     if(!recActualModel){effective='unverified';stale='model_unverified'}
     else if(recActualModel!=='*'&&recActualModel!==reqModel){effective='unverified';stale='model_mismatch'}
    }
   }
   merged[k]=effective
   if(stale)staleReasons[k]=stale
   if(k!=='abort'){
    details[k]={
     status:effective,probedAt:recAt,toolVersion:recVer,
     requestedModel:recReqModel,actualModel:recActualModel,model:recActualModel,
     source:recSrc,...(stale?{staleReason:stale}:{})
    }
    if(recAt&&(!latestProbedAt||recAt>latestProbedAt)){
     latestProbedAt=recAt;latestVer=recVer;latestModel=recActualModel;latestSrc=recSrc
    }
   }
  }
  if(latestProbedAt)merged.probedAt=latestProbedAt
  else if(typeof recorded.probedAt==='string'&&recorded.probedAt)merged.probedAt=recorded.probedAt
  if(latestSrc)merged.source=latestSrc
  else if(typeof recorded.source==='string'&&recorded.source)merged.source=String(recorded.source).slice(0,64)
  if(latestVer)merged.toolVersion=latestVer.slice(0,64)
  if(latestModel)merged.model=latestModel.slice(0,96)
  if(Object.keys(details).length)merged.details=details
  const firstStale=Object.values(staleReasons)[0]
  if(firstStale){merged.staleReason=firstStale;merged.staleByCapability=staleReasons}
  return merged
 }
 return base
}

export function publicHarnessMeta(h){
 return {
  id:h.id,
  name:h.name,
  short:h.short,
  color:h.color,
  bg:h.bg,
  desc:h.desc,
  protocol:h.protocol,
  builtin:!!h.builtin,
  supportsModels:!!h.supportsModels,
  supportsEffort:!!h.supportsEffort,
  features:harnessFeatures(h)
 }
}

// Non-intrusive local runtime probe: fills missing/stale capability entries in $AGENTHUB_HOME/capabilities.json
// for actually-reachable local runtimes (Pi Web / installed CLIs) without overwriting ANY manual probe (verified OR failed/legacy).
export async function autoProbeLocalCapabilities(dir,{piConfigProvider=null,harnesses=null,versionDetector=null}={}){
 const baseDir=dir||process.env.AGENTHUB_HOME
 if(!baseDir)return {updated:false,harnesses:[]}
 const capFile=path.join(baseDir,'capabilities.json')
 let existing={}
 try{
  if(fs.existsSync(capFile)){
   const parsed=JSON.parse(fs.readFileSync(capFile,'utf8').replace(/^\uFEFF/,''))
   if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))existing=parsed
  }
 }catch{}

 const list=Array.isArray(harnesses)?harnesses:listHarnesses({includeDisabled:false})
 const detectVer=typeof versionDetector==='function'?versionDetector:detectToolVersion
 const nowIso=new Date().toISOString()
 let changed=false
 const updatedIds=[]

 const migrateLegacyFlat=entry=>{
  if(entry.items&&typeof entry.items==='object')return
  const flatSrc=String(entry.source||'')
  const items={}
  for(const k of ['approvals','userInput','images','files']){
   if(typeof entry[k]==='string'){
    items[k]={
     status:entry[k],
     probedAt:entry.probedAt||null,
     toolVersion:entry.toolVersion||'',
     requestedModel:entry.requestedModel||'',
     actualModel:entry.actualModel??entry.model??'',
     model:entry.actualModel??entry.model??'',
     source:flatSrc||'manual-legacy'
    }
   }
  }
  entry.items=items
 }

 const ensureItem=(entry,capName,itemData)=>{
  migrateLegacyFlat(entry)
  const cur=entry.items[capName]
  // H1: Preserve EVERY non-auto manual probe record regardless of status or omitted source!
  if(cur&&!String(cur.source||'').startsWith('auto-')){
   if(!itemData.toolVersion||!cur.toolVersion||cur.toolVersion===itemData.toolVersion)return false
  }
  if(cur&&cur.status===itemData.status&&cur.toolVersion===itemData.toolVersion&&cur.actualModel===itemData.actualModel&&cur.source===itemData.source){
   return false
  }
  entry.items[capName]=itemData
  entry[capName]=itemData.status
  entry.probedAt=nowIso
  if(itemData.toolVersion)entry.toolVersion=itemData.toolVersion
  entry.source=itemData.source
  changed=true
  return true
 }

 for(const h of list){
  if(!h||!h.id)continue
  const proto=h.protocol||''
  if(proto==='pi'){
   let piOk=false
   try{
    const cfg=typeof piConfigProvider==='function'?piConfigProvider():null
    if(cfg&&cfg.url){
     const r=await fetch(cfg.url+'/api/sessions',{
      headers:cfg.headers||{},
      redirect:'error',
      signal:AbortSignal.timeout(4000)
     })
     piOk=r.ok
    }
   }catch{}
   if(piOk){
    const rec=(existing[h.id]&&typeof existing[h.id]==='object')?{...existing[h.id]}:{}
    const meta={status:'verified',probedAt:nowIso,toolVersion:'',requestedModel:'',actualModel:'*',model:'*',source:'auto-live-pi'}
    let hChanged=false
    for(const cap of ['images','files','approvals','userInput'])if(ensureItem(rec,cap,{...meta}))hChanged=true
    existing[h.id]=rec
    if(hChanged)updatedIds.push(h.id)
   }
  }else if(CLI_VERSIONED_PROTOCOLS.has(proto)){
   const ver=String(detectVer(h)||'').trim()
   if(!ver)continue
   const rec=(existing[h.id]&&typeof existing[h.id]==='object')?{...existing[h.id]}:{}
   // Workspace-staged files work across every model once the CLI is present; images auto-enabled only for multimodal built-ins (not OpenCode mixed models)
   const fileMeta={status:'verified',probedAt:nowIso,toolVersion:ver,requestedModel:'',actualModel:'*',model:'*',source:'auto-local-cli'}
   let hChanged=ensureItem(rec,'files',fileMeta)
   if(proto==='codex'||proto==='antigravity'){
    if(ensureItem(rec,'images',{...fileMeta}))hChanged=true
   }
   existing[h.id]=rec
   if(hChanged)updatedIds.push(h.id)
  }
 }

 if(changed){
  const tmp=capFile+'.'+process.pid+'.'+randomBytes(5).toString('hex')+'.tmp'
  try{
   fs.mkdirSync(baseDir,{recursive:true})
   fs.writeFileSync(tmp,JSON.stringify(existing,null,2),{encoding:'utf8',mode:0o600})
   fs.renameSync(tmp,capFile)
   capCache={path:'',mtimeMs:-1,size:-1,data:{}}
  }catch{
   try{fs.unlinkSync(tmp)}catch{}
   return {updated:false,harnesses:[]}
  }
 }
 return {updated:changed,harnesses:updatedIds}
}

// === LOCAL SESSION MIRROR FOR CUSTOM / CLI / DSH HARNESSES ===
function storeDir(kind){
 const base=process.env.AGENTHUB_HOME||path.join(os.tmpdir(),'agenthub')
 return path.join(base,'sessions',cleanId(kind)||'custom')
}

function safeFileKey(key){
 return createHash('sha256').update(String(key)).digest('hex').slice(0,32)+'.json'
}

export function listLocalSessions(kind){
 const dir=storeDir(kind)
 if(!fs.existsSync(dir))return []
 const rows=[]
 for(const name of fs.readdirSync(dir)){
  if(!name.endsWith('.json'))continue
  try{
   const obj=JSON.parse(fs.readFileSync(path.join(dir,name),'utf8'))
   if(obj&&obj.key&&Array.isArray(obj.messages)&&obj.messages.length){
    rows.push(obj)
   }
  }catch{}
 }
 rows.sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0))
 return rows.slice(0,200)
}

export function readLocalSession(kind,key){
 const file=path.join(storeDir(kind),safeFileKey(key))
 if(!fs.existsSync(file))return null
 try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch{return null}
}

export function appendLocalTurn(kind,{key,resumable,title,cwd,userText,assistantText,thinking,tools}){
 if(!key)return
 const dir=storeDir(kind)
 fs.mkdirSync(dir,{recursive:true})
 const file=path.join(dir,safeFileKey(key))
 let doc=readLocalSession(kind,key)
 if(!doc){
  doc={kind,key,title:String(title||userText||'未命名会话').slice(0,120),cwd:cwd||'',createdAt:Date.now(),updatedAt:Date.now(),messages:[]}
 }
 doc.resumable=resumable===true
 if(cwd&&!doc.cwd)doc.cwd=cwd
 if(userText){
  doc.messages.push({role:'user',text:String(userText).slice(0,32000)})
 }
 const aText=String(assistantText||'').trim()
 const aThink=String(thinking||'').trim()
 const aTools=Array.isArray(tools)?tools.filter(Boolean).map(t=>({
  name:String(t.name||'tool').slice(0,40),
  detail:String(t.detail||'').slice(0,90),
  ok:t.ok!==false,
  durationMs:Number(t.durationMs)||0
 })):[]
 if(aText||aThink||aTools.length){
  const msg={role:'assistant',text:aText.slice(0,32000)}
  if(aThink)msg.thinking=aThink.slice(0,16000)
  if(aTools.length)msg.tools=aTools
  doc.messages.push(msg)
 }
 doc.updatedAt=Date.now()
 doc.messages=doc.messages.slice(-200)
 const tmp=file+'.tmp'
 fs.writeFileSync(tmp,JSON.stringify(doc),'utf8')
 fs.renameSync(tmp,file)
}
