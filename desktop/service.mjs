import path from 'node:path'
import fs from 'node:fs'
import http from 'node:http'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
import {save,load,makeCore} from './hub.mjs'
import * as adapter from './history.mjs'

const dir=process.env.AGENTHUB_HOME
if(!dir||!path.isAbsolute(dir))throw Error('Missing private directory')
const file=k=>path.join(dir,k)
const apk=fileURLToPath(new URL('../dist/AgentHub.apk',import.meta.url))
const versionPath=fileURLToPath(new URL('../dist/version.json',import.meta.url))

const core=makeCore({dir,adapter,apkPath:apk,versionPath})
let tsServer,tunnelServer,download,address,stopping=false

async function ensureTunnel(){
 if(tunnelServer)return
 tunnelServer=core.createServer({tunnel:true})
 await new Promise((ok,no)=>{tunnelServer.once('error',no);tunnelServer.listen(43728,'127.0.0.1',ok)})
}

async function serveTailscale(ip){
 const tls={cert:fs.readFileSync(file('host.crt')),key:fs.readFileSync(file('host.key'))}
 tsServer=core.createServer({tls,tunnel:false})
 await new Promise((ok,no)=>{tsServer.once('error',no);tsServer.listen(43726,ip,ok)})
 address=ip
}

function closeTailscale(){
 for(const s of [tsServer,download])if(s){s.close();s.closeAllConnections()}
 tsServer=download=address=undefined
}

function closeAll(){
 closeTailscale()
 if(tunnelServer){tunnelServer.close();tunnelServer.closeAllConnections();tunnelServer=undefined}
 core.close()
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
  if(!cfg?.running){stopping=true;closeAll();save(file('status.json'),{state:'stopped',at:Date.now()});process.exit(0)}

  // 1. Always bind local loopback port 43728 for Cloudflare Tunnel
  await ensureTunnel()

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
  save(file('status.json'),{
   state:'running',
   version:'0.5.0',
   ip:address||'',
   tunnelPort:43728,
   tunnelHost:tunnelCfg.host||'',
   at:Date.now(),
   download:!!(download||(offer?.expires>Date.now()&&offer.peer==='tunnel'))
  })
 }catch(e){
  if(e.code==='EADDRINUSE')process.exit(2)
  save(file('status.json'),{state:'offline',at:Date.now()})
 }
 setTimeout(tick,4000)
}
tick()
