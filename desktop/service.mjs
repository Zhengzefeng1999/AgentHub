import path from 'node:path'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
import {save,load,makeCore,VERSION} from './hub.mjs'
import * as adapter from './history.mjs'
import {autoProbeLocalCapabilities} from './harnesses.mjs'
import {redactText} from './ledger.mjs'
import {DEFAULT_ET_PORT,createEasyTierRunner,ensureEasyTierCert} from './easytier.mjs'

const dir=process.env.AGENTHUB_HOME
if(!dir||!path.isAbsolute(dir))throw Error('Missing private directory')
const file=k=>path.join(dir,k)
const apk=fileURLToPath(new URL('../dist/AgentHub.apk',import.meta.url))
const versionPath=fileURLToPath(new URL('../dist/version.json',import.meta.url))
const logPath=file('service.log')

let lastHeartbeatAt=0
function recordRuntimeEvent(event,reason=''){
 try{
  save(file('runtime-event.json'),{
   event:String(event||'unknown').slice(0,32),
   reason:String(reason||'').slice(0,48),
   version:VERSION,
   at:Date.now()
  })
 }catch{}
}
function logService(event,detail=''){
 try{
  try{
   const st=fs.statSync(logPath)
   if(st.size>512*1024)fs.truncateSync(logPath,0)
  }catch{}
  const safe=detail?' '+redactText(String(detail).replace(/[\r\n]+/g,' '),220):''
  fs.appendFileSync(logPath,`${new Date().toISOString()} pid=${process.pid} v=${VERSION} ${event}${safe}\n`,'utf8')
 }catch{}
}

// Claim the Windows instance before opening SQLite or touching shared status.
// The OS releases the pipe automatically on exit, even after a crash.
if(process.platform==='win32'){
 const instance=net.createServer(socket=>socket.destroy())
 instance.once('error',e=>{
  if(e.code==='EADDRINUSE'||e.code==='EACCES'){logService('duplicate_start');process.exit(2)}
  throw e
 })
 await new Promise(resolve=>instance.listen({path:String.raw`\\.\pipe\AgentHub-local-43728`,exclusive:true},resolve))
}

logService('start','booting')
recordRuntimeEvent('started','service_start')

let core=null,tsServer,tunnelServer,etServer,etRunner,etCertFp='',download,address,stopping=false

process.on('uncaughtException',err=>{
 logService('uncaughtException',`${err?.code||''} ${err?.message||err} lastHb=${lastHeartbeatAt}`)
 recordRuntimeEvent('crashed','uncaughtException')
 try{save(file('status.json'),{state:'crashed',version:VERSION,reason:'uncaughtException',lastHeartbeatAt,at:Date.now()})}catch{}
 process.exit(1)
})
process.on('unhandledRejection',reason=>{
 logService('unhandledRejection',`${reason?.message||reason} lastHb=${lastHeartbeatAt}`)
})
for(const sig of ['SIGINT','SIGTERM']){
 process.on(sig,()=>{
  logService('signal',`${sig} lastHb=${lastHeartbeatAt}`)
  stopping=true;closeAll()
  recordRuntimeEvent('stopped',sig)
  try{save(file('status.json'),{state:'stopped',version:VERSION,reason:sig,lastHeartbeatAt,at:Date.now()})}catch{}
  process.exit(0)
 })
}
process.on('exit',code=>{
 logService('exit',`code=${code} lastHb=${lastHeartbeatAt}`)
})

try{adapter.cleanupOrphanedWorkspaceCopies?.(dir)}catch{}
core=makeCore({dir,adapter,apkPath:apk,versionPath})

let lastAutoProbeAt=0
async function runAutoProbe(){
 const now=Date.now()
 if(now-lastAutoProbeAt<10*60*1000)return
 lastAutoProbeAt=now
 try{
  const res=await autoProbeLocalCapabilities(dir,{piConfigProvider:()=>adapter.getPiConfig()})
  if(res?.updated)logService('auto_probe_caps',`updated=${res.harnesses.join(',')}`)
 }catch(e){
  logService('auto_probe_err',`${e?.message||e}`)
 }
}
runAutoProbe()

async function ensureTunnel(){
 if(tunnelServer)return
 tunnelServer=core.createServer({tunnel:true})
 await new Promise((ok,no)=>{tunnelServer.once('error',no);tunnelServer.listen(43728,'127.0.0.1',ok)})
 logService('listen_tunnel','127.0.0.1:43728')
}

async function serveTailscale(ip){
 const tls={cert:fs.readFileSync(file('host.crt')),key:fs.readFileSync(file('host.key'))}
 tsServer=core.createServer({tls,tunnel:false})
 await new Promise((ok,no)=>{tsServer.once('error',no);tsServer.listen(43726,ip,ok)})
 address=ip
 logService('listen_tailscale','43726')
}

async function ensureEasyTier(){
 if(!etServer){
  const etCert=ensureEasyTierCert(dir)
  if(etCert){
   const srv=core.createServer({tls:{cert:etCert.cert,key:etCert.key},transport:'easytier'})
   try{
    await new Promise((ok,no)=>{srv.once('error',no);srv.listen(DEFAULT_ET_PORT,'127.0.0.1',ok)})
    etServer=srv
    etCertFp=etCert.fingerprint
    logService('listen_easytier',`127.0.0.1:${DEFAULT_ET_PORT}`)
   }catch(err){
    try{srv.close()}catch{}
    throw err
   }
  }
 }
 if(!etRunner&&etServer){
  etRunner=createEasyTierRunner({
   dir,
   tlsPort:DEFAULT_ET_PORT,
   onLog:(ev,detail)=>logService(ev,detail)
  })
 }
 if(etRunner){
  await etRunner.ensure()
 }
}

function closeTailscale(){
 for(const s of [tsServer,download])if(s){s.close();s.closeAllConnections()}
 tsServer=download=address=undefined
}

function closeAll(){
 closeTailscale()
 if(etRunner){etRunner.stop();etRunner=undefined}
 if(etServer){etServer.close();etServer.closeAllConnections();etServer=undefined}
 if(tunnelServer){tunnelServer.close();tunnelServer.closeAllConnections();tunnelServer=undefined}
 if(core)core.close()
}

async function detectTailscaleIp(){
 try{
  const {stdout}=await promisify(execFile)('tailscale',['status','--json'],{windowsHide:true,timeout:5000,maxBuffer:4e6})
  const n=JSON.parse(stdout)
  if(n.BackendState!=='Running')return ''
  return n.Self?.TailscaleIPs?.find(x=>/^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(x))||''
 }catch{return ''}
}

async function tick(){
 if(stopping)return
 try{
  const cfg=load(file('settings.json'))
  if(!cfg?.running){
   stopping=true;closeAll()
   logService('stop_requested','settings.running=false')
   recordRuntimeEvent('stopped','manual_stop')
   save(file('status.json'),{state:'stopped',version:VERSION,reason:'manual_stop',lastHeartbeatAt,at:Date.now()})
   process.exit(0)
  }

  // 1. Always bind local loopback port 43728 for Cloudflare Tunnel
  await ensureTunnel()

  // 1b. Start native EasyTier P2P TLS channel on 127.0.0.1:43729 (no Cloudflare / no VPN required)
  try{await ensureEasyTier()}catch(etErr){logService('easytier_init_err',`${etErr?.code||''} ${etErr?.message||etErr}`)}

  // 1c. Refresh local runtime capability auto-probe periodically (unlocks Pi / CLI attachments if started later)
  runAutoProbe()

  // 2. Optionally bind Tailscale HTTPS 43726 when Tailscale is online & cert exists
  const ip=await detectTailscaleIp()
  if(ip&&fs.existsSync(file('host.crt'))&&fs.existsSync(file('host.key'))){
   if(address!==ip){closeTailscale();await serveTailscale(ip)}
   const offer=load(file('download.json'))
   if(offer?.expires>Date.now()&&offer.peer&&offer.peer!=='tunnel'&&!download){
    download=http.createServer((req,res)=>{
     const dl=load(file('download.json'))
     if(req.method!=='GET'||!dl||dl.expires<Date.now()||req.socket.remoteAddress!==dl.peer||req.url!=='/'+dl.secret+'/AgentHub.apk'||!fs.existsSync(apk)){
      res.writeHead(403);res.end();return
     }
     res.writeHead(200,{'Content-Type':'application/vnd.android.package-archive','Content-Disposition':'attachment; filename="AgentHub.apk"','Content-Length':fs.statSync(apk).size,'Cache-Control':'no-store'})
     fs.createReadStream(apk).on('error',()=>res.destroy()).pipe(res)
    })
    await new Promise((ok,no)=>{download.once('error',no);download.listen(43727,ip,ok)})
   }else if(!(offer?.expires>Date.now())&&download){download.close();download=undefined}
  }else if(address){
   closeTailscale()
  }

  const offer=load(file('download.json'))
  const tunnelCfg=load(file('tunnel.json'))||{}
  const etStatus=etRunner?etRunner.getStatus():{state:'disabled',nodeConnected:false,phones:0,port:DEFAULT_ET_PORT}
  const lastEv=load(file('runtime-event.json'))||null
  lastHeartbeatAt=Date.now()
  save(file('status.json'),{
   state:'running',
   version:VERSION,
   ip:address||'',
   tunnelPort:43728,
   tunnelHost:load(file('paired.json'))?.tunnelHost||tunnelCfg.host||'',
   easytier:{...etStatus,certSha256:etCertFp},
   ...(lastEv?{lastEvent:lastEv.event||'',lastReason:lastEv.reason||'',lastEventAt:Number(lastEv.at)||0}:{}),
   at:lastHeartbeatAt,
   download:!!(download||(offer?.expires>Date.now()&&offer.peer==='tunnel'))
  })
 }catch(e){
  logService('tick_error',`${e?.code||''} ${e?.message||e}`)
  if(e.code==='EADDRINUSE')process.exit(2)
  save(file('status.json'),{state:'offline',version:VERSION,lastHeartbeatAt,error:String(e?.code||e?.message||'error').slice(0,80),at:Date.now()})
 }
 setTimeout(tick,4000)
}
tick()
