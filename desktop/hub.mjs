import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import https from 'node:https'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes,createHash} from 'node:crypto'
import {digest} from './history.mjs'

export const token=()=>randomBytes(32).toString('hex')
export function save(file,value){
 const tmp=file+'.'+randomBytes(5).toString('hex')
 fs.writeFileSync(tmp,JSON.stringify(value),{mode:0o600})
 fs.renameSync(tmp,file)
}
export function load(file,otherwise=null){try{return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''))}catch(e){if(e.code==='ENOENT')return otherwise;throw e}}

const errors=new Set(['busy','draft','focus','changed','locked','mismatch','select','oneLine','uncertain','piUnavailable','piConfig','format','model','project','unsupported','quota','protocol','failed','invalid','unauthorized','invalidPair','readonly','missing','duplicate','unavailable','rateLimited','aborted'])
function problem(status,message){throw Object.assign(Error(message),{status})}

function isLoopback(addr=''){
 return addr==='127.0.0.1'||addr==='::1'||addr==='::ffff:127.0.0.1'
}

function pubRow(r,runId){
 return {
  id:r.id,
  kind:r.kind,
  title:r.title,
  time:r.time,
  busy:!!(r.busy||runId),
  direct:r.direct!==false,
  desktop:!!r.desktop,
  workspace:r.workspace||'',
  projectId:r.projectId||'',
  ...(runId?{runId}:{})
 }
}

export function makeCore({dir,adapter,apkPath='',versionPath=''}){
 const database=new DatabaseSync(path.join(dir,'receipts.sqlite'))
 database.exec('CREATE TABLE IF NOT EXISTS sent (request TEXT PRIMARY KEY, at INTEGER NOT NULL)')
 const device=path.join(dir,'paired.json'), invite=path.join(dir,'invite.json'), dlFile=path.join(dir,'download.json')
 let current,until=0,loading
 const runs=new Map()
 const activeByThread=new Map()
 let pairFails=0,pairLockedUntil=0
 let apkMetaCache=null

 const readUpdateInfo=()=>{
  if(!apkPath||!fs.existsSync(apkPath))return null
  try{
   const st=fs.statSync(apkPath)
   if(apkMetaCache&&apkMetaCache.mtimeMs===st.mtimeMs&&apkMetaCache.size===st.size)return apkMetaCache.info
   let ver='',code=0,sha256=''
   if(versionPath&&fs.existsSync(versionPath)){
    const v=JSON.parse(fs.readFileSync(versionPath,'utf8').replace(/^\uFEFF/,''))
    if(v.version)ver=String(v.version)
    if(Number.isInteger(v.code))code=v.code
    if(typeof v.sha256==='string')sha256=v.sha256.toLowerCase()
   }
   if(!code||!ver||!sha256||sha256!==createHash('sha256').update(fs.readFileSync(apkPath)).digest('hex'))return null
   const info={version:ver,code,sha256,size:st.size}
   apkMetaCache={mtimeMs:st.mtimeMs,size:st.size,info}
   return info
  }catch{return null}
 }

 const pruneRuns=()=>{
  const cutoff=Date.now()-30*60*1000
  for(const [id,r] of runs){
   if(r.status!=='running'&&r.finishedAt<cutoff)runs.delete(id)
  }
  while(runs.size>30){
   const oldest=[...runs.values()].filter(r=>r.status!=='running').sort((a,b)=>a.finishedAt-b.finishedAt)[0]
   if(!oldest)break
   runs.delete(oldest.id)
  }
 }

 const cleanupTimer=setInterval(pruneRuns,60000).unref()
 const getList=async(force=false)=>{
  if(!force&&current&&until>Date.now())return current
  if(!loading)loading=adapter.index().then(r=>{current=r;until=Date.now()+4000;return r}).finally(()=>loading=null)
  return loading
 }

 function authorize(peer,key,isTunnel){
  const d=load(device)
  if(!d||!key||d.hash!==digest(key))problem(401,'unauthorized')
  if(isTunnel){
   if(!isLoopback(peer))problem(403,'denied')
   // Tunnel paired devices have mode==='tunnel'; also allow existing devices if user switched to tunnel with same token
   if(d.mode&&d.mode!=='tunnel'&&d.peer!==peer)problem(401,'unauthorized')
  }else{
   if(d.mode!=='tunnel'&&d.peer!==peer)problem(401,'unauthorized')
  }
  return d
 }

 function createRun({kind,row,revision,project,model,effort,text,contentId}){
  pruneRuns()
  const runId=token().slice(0,24)
  const ctrl=new AbortController()
  const run={
   seq:0,bytes:0,
   id:runId,
   kind,
   threadId:row?.id||'',
   row:row?pubRow(row,runId):null,
   status:'running',
   events:[],
   listeners:new Set(),
   createdAt:Date.now(),
   finishedAt:0,
   abort(){if(!ctrl.signal.aborted)ctrl.abort()}
  }
  runs.set(runId,run)
  if(row?.id)activeByThread.set(row.id,runId)

  let boundResolve
  const boundPromise=new Promise(r=>boundResolve=r)
  const push=(type,payload={})=>{
   const ev={seq:++run.seq,type,...payload}
   const size=Buffer.byteLength(JSON.stringify(ev))
   run.events.push({ev,size})
   run.bytes+=size
   while(run.bytes>2*1024*1024||run.events.length>8192){
    run.bytes-=run.events.shift().size
   }
   for(const fn of run.listeners)try{fn(ev)}catch{}
  }
  const logRun=(ev,extra='')=>{
   try{fs.appendFileSync(path.join(dir,'net.log'),`${new Date().toISOString()} run:${ev} id=${runId.slice(0,8)} kind=${kind} ${extra}\n`)}catch{}
  }
  let sawThink=false,sawDelta=false
  const emit=(type,value)=>{
   if(type==='parameters'){
    push(type,{model:String(value.model||'').slice(0,180),effort:String(value.effort||'').slice(0,32)})
   }else if(type==='thinking'){
    if(!sawThink){sawThink=true;logRun('first_think',`ms=${Date.now()-run.createdAt}`)}
    push('thinking',{delta:String(value||'')})
   }else if(type==='delta'){
    if(!sawDelta){sawDelta=true;logRun('first_delta',`ms=${Date.now()-run.createdAt}`)}
    push('delta',{delta:String(value||'')})
   }else if(type==='status'){
    push('status',{text:String(value||'')})
   }else if(type==='tool_start'&&value&&typeof value==='object'){
    push('tool_start',{toolId:String(value.toolId||''),name:String(value.name||'tool'),detail:String(value.detail||''),startedAt:Number(value.startedAt)||Date.now()})
   }else if(type==='tool_end'&&value&&typeof value==='object'){
    push('tool_end',{toolId:String(value.toolId||''),name:String(value.name||'tool'),ok:value.ok!==false,durationMs:Number(value.durationMs)||0})
   }
  }
  const onBound=boundRow=>{
   run.threadId=boundRow.id
   run.row=pubRow(boundRow,runId)
   activeByThread.set(boundRow.id,runId)
   push('bound',{row:run.row})
   boundResolve(run.row)
  }

  ;(async()=>{
   try{
    await adapter.runTurn({kind,row,revision,project,model,effort,text,signal:ctrl.signal},emit,onBound)
    run.status='done'
    run.finishedAt=Date.now()
    until=0
    if(run.threadId&&activeByThread.get(run.threadId)===runId)activeByThread.delete(run.threadId)
    if(run.row)run.row={...run.row,busy:false,runId:undefined}
    push('done',{row:run.row})
    logRun('done',`events=${run.events.length} ms=${Date.now()-run.createdAt}`)
    boundResolve(run.row)
   }catch(e){
    const code=e?.message==='aborted'?'aborted':(errors.has(e?.message)?e.message:'failed')
    if(['model','project','unsupported','quota','busy','aborted'].includes(code)){
     try{database.prepare('DELETE FROM sent WHERE request=?').run(contentId)}catch{}
    }
    run.status=code==='aborted'?'aborted':'error'
    run.finishedAt=Date.now()
    until=0
    if(run.threadId&&activeByThread.get(run.threadId)===runId)activeByThread.delete(run.threadId)
    if(run.row)run.row={...run.row,busy:false,runId:undefined}
    if(code==='aborted'){
     push('aborted',{row:run.row})
     logRun('aborted',`ms=${Date.now()-run.createdAt}`)
    }else{
     logRun('error',code)
     push('error',{error:code,detail:typeof e?.detail==='string'?e.detail.slice(0,240):''})
    }
    boundResolve(null)
   }
  })()

  return {run,boundPromise}
 }

 async function dispatch(url,b,peer,key,isTunnel){
  if(url==='/pair'){
   if(Date.now()<pairLockedUntil)problem(429,'rateLimited')
   const ticket=load(invite)
   const peerOk=isTunnel
    ?(isLoopback(peer)&&ticket?.mode==='tunnel')
    :(ticket?.peer===peer)
   if(!ticket||ticket.expires<Date.now()||!peerOk||ticket.hash!==digest(String(b.secret||''))){
    pairFails++
    if(pairFails>=6){pairLockedUntil=Date.now()+300000;pairFails=0}
    problem(401,'invalidPair')
   }
   pairFails=0
   fs.unlinkSync(invite)
   const access=token()
   save(device,{
    mode:isTunnel?'tunnel':'tailscale',
    peer:isTunnel?'tunnel':peer,
    hash:digest(access),
    control:!!ticket.control,
    at:Date.now()
   })
   return {access,name:ticket.name,control:!!ticket.control,version:'0.5.1'}
  }
  const d=authorize(peer,key,isTunnel)
  if(url==='/forget'){try{fs.unlinkSync(device)}catch{};return {ok:true}}
  if(url==='/version'){
   return {version:'0.5.1',update:readUpdateInfo()}
  }
  if(url==='/list'){
   const {rows,fail,capabilities,harnesses}=await getList()
   authorize(peer,key,isTunnel)
   const maxRows=Number.isInteger(b.limit)&&b.limit>0?Math.min(b.limit,300):80
   const all=new Map(rows.map(r=>[r.id,r]))
   for(const {row} of runs.values())if(row&&!all.has(row.id))all.set(row.id,row)
   const q=typeof b.q==='string'?b.q.trim().toLowerCase():''
   const labels=new Map((harnesses||[]).map(h=>[h.id,h.name]))
   const cursor=b.before
   const ordered=[...all.values()].filter(r=>
    (!b.kind||r.kind===b.kind)&&(!q||[r.title,r.workspace,r.kind,labels.get(r.kind)].some(v=>String(v||'').toLowerCase().includes(q)))
    &&(!Array.isArray(cursor)||r.time<cursor[0]||(r.time===cursor[0]&&r.id>cursor[1])))
    .sort((a,b)=>b.time-a.time||(a.id<b.id?-1:a.id>b.id?1:0))
   const out=ordered.slice(0,maxRows).map(r=>pubRow(r,activeByThread.get(r.id)))
   const last=out.at(-1),remaining=ordered.length-out.length
   return {
    before:remaining&&last?[last.time,last.id]:null,remaining,
    version:'0.5.1',
    compose:true,
    streaming:true,
    transport:isTunnel?'tunnel':'tailscale',
    control:d.control,
    capabilities:capabilities||['Codex','Antigravity','Pi'],
    harnesses:Array.isArray(harnesses)?harnesses:[],
    fail,
    update:readUpdateInfo(),
    rows:out
   }
  }
  if(url==='/abort'){
   if(!d.control)problem(403,'readonly')
   const runId=b.runId||activeByThread.get(b.id)
   const run=runs.get(runId)
   let accepted=false
   if(run&&(!b.id||run.threadId===b.id)){
    if(run.status==='running'){
     run.abort()
     accepted=true
     await new Promise(resolve=>setTimeout(resolve,80))
    }
    until=0
    return {ok:true,accepted,stopped:run.status==='aborted'}
   }
   if(!runId&&b.id&&adapter.abortSession){
    const {rows}=await getList(true)
    const row=rows.find(r=>r.id===b.id)
    if(row&&!activeByThread.has(row.id)){
     try{accepted=!!await adapter.abortSession(row)}catch{}
    }
   }
   until=0
   return {ok:true,accepted,stopped:false}
  }
  if(!['/history','/send','/options','/create'].includes(url))problem(404,'missing')
  if(url!=='/history'&&!d.control)problem(403,'readonly')
  const creating=url==='/create'
  const validKind=k=>typeof k==='string'&&k.length>0&&k.length<=32&&(adapter.isKnownKind?adapter.isKnownKind(k):['Codex','Antigravity','Pi'].includes(k))
  if((creating||url==='/options')&&!validKind(b.kind))problem(400,'invalid')
  if(url==='/options'){
   if(!['models','projects'].includes(b.part))problem(400,'invalid')
   const result=await adapter.options(b.kind,b.part,!!b.force)
   authorize(peer,key,isTunnel)
   return result
  }
  const {rows,fail}=await getList(url!=='/history')
  const row=creating?null:rows.find(r=>r.id===b.id)
  if(!creating&&!row)problem(404,'missing')
  if(creating&&fail.includes(b.kind))problem(503,'unavailable')
  const view=creating?{}:await adapter.history(row)
  authorize(peer,key,isTunnel)
  if(url==='/history'){
   const runId=activeByThread.get(row.id)||null
   return {control:d.control,...view,busy:!!(view.busy||runId),runId}
  }
  const kind=creating?b.kind:row.kind
  const text=typeof b.text==='string'?b.text.trim():''
  const model=b.model??''
  const effort=b.effort??''
  if(typeof model!=='string'||model.length>180||/[\x00-\x1f\x7f]/.test(model))problem(400,'model')
  if(typeof effort!=='string'||effort.length>32||/[^a-zA-Z0-9_-]/.test(effort))problem(400,'model')
  if(creating&&(typeof b.project!=='string'||!b.project||b.project.length>80))problem(400,'project')
  if(!text||text.length>8000||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)||!(/^[a-f0-9-]{32,40}$/.test(b.request||'')))problem(400,'invalid')
  if(!creating&&(row.direct===false||view.direct===false))problem(403,'unsupported')
  if(!creating&&kind==='Antigravity'&&!b.revision)problem(409,'changed')
  if(!creating&&(activeByThread.has(row.id)||view.busy))problem(409,'busy')
  if(!creating&&b.revision&&b.revision!==view.revision)problem(409,'changed')

  const target=creating?'new:'+kind+':'+b.project:row.id+(view.revision||'')
  const reqId=digest(d.hash+b.request),contentId=digest(d.hash+target+text)
  if(database.prepare('SELECT 1 FROM sent WHERE request=? AND at>?').get(contentId,Date.now()-30000))problem(409,'duplicate')
  if(!database.prepare('INSERT OR IGNORE INTO sent VALUES(?,?)').run(reqId,Date.now()).changes)problem(409,'duplicate')
  database.prepare('INSERT OR REPLACE INTO sent VALUES(?,?)').run(contentId,Date.now())

  const {run,boundPromise}=createRun({kind,row,revision:b.revision,project:b.project,model,effort,text,contentId})
  if(creating){
   const bound=await Promise.race([boundPromise,new Promise(r=>setTimeout(()=>r(null),600))])
   return {ok:true,runId:run.id,row:bound||run.row,pending:!bound}
  }
  return {ok:true,runId:run.id,row:run.row}
 }

 function handleStream(req,res,body,peer,key,isTunnel){
  authorize(peer,key,isTunnel)
  const runId=typeof body.runId==='string'?body.runId:''
  const afterSeq=Number.isInteger(body.afterSeq)&&body.afterSeq>=0?body.afterSeq:0
  const run=runs.get(runId)
  if(!run){
   res.writeHead(404,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'})
   res.end(JSON.stringify({error:'missing'}))
   return
  }
  req.setTimeout(0)
  res.setTimeout(0)
  req.socket?.setNoDelay?.(true)
  res.writeHead(200,{
   'Content-Type':'text/event-stream; charset=utf-8',
   'Cache-Control':'no-cache, no-store, no-transform',
   'Content-Encoding':'identity',
   'Connection':'keep-alive',
   'X-Accel-Buffering':'no'
  })
  res.flushHeaders?.()
  res.write(': open\n\n')
  const writeEv=ev=>{
   if(!res.writableEnded)res.write(`data: ${JSON.stringify(ev)}\n\n`)
  }
  let closed=false
  const cleanup=()=>{
   if(closed)return
   closed=true
   clearInterval(hb)
   run.listeners.delete(onEv)
  }
  const onEv=ev=>{
   try{
    authorize(peer,key,isTunnel)
    writeEv(ev)
    if(ev.type==='done'||ev.type==='error'||ev.type==='aborted'){cleanup();res.end()}
   }catch{
    cleanup();if(!res.writableEnded)res.end()
   }
  }
  const hb=setInterval(()=>{
   try{
    authorize(peer,key,isTunnel)
    if(!res.writableEnded)res.write(': ping\n\n')
   }catch{cleanup();if(!res.writableEnded)res.end()}
  },8000)
  req.on('close',cleanup)
  res.on('close',cleanup)

  // A slow client may have missed a prefix. Ask it to fetch authoritative history.
  const floor=(run.events[0]?.ev.seq??run.seq+1)-1
  if(afterSeq<floor)writeEv({type:'gap',seq:floor,row:run.row})
  for(const {ev} of run.events){
   if(ev.seq>afterSeq)writeEv(ev)
  }
  if(run.status!=='running'){
   cleanup();res.end();return
  }
  run.listeners.add(onEv)
 }

 function serveApk(res,info){
  res.writeHead(200,{
   'Content-Type':'application/vnd.android.package-archive',
   'Content-Disposition':'attachment; filename="AgentHub.apk"',
   'Content-Length':String(info.size),
   'X-Apk-Sha256':info.sha256,
   'X-Apk-Version':info.version,
   'X-Apk-Code':String(info.code),
   'Cache-Control':'no-store'
  })
  fs.createReadStream(apkPath).on('error',()=>res.destroy()).pipe(res)
 }

 function createServer({tls=null,tunnel=false}={}){
  const handler=async(req,res)=>{
   const t0=Date.now(), peer=req.socket.remoteAddress||'', url=req.url||''
   const logNet=(ev,extra='')=>{
    try{fs.appendFileSync(path.join(dir,'net.log'),`${new Date().toISOString()} ${tunnel?'cf':'ts'}:${ev} peer=${peer} url=${url.split('?')[0].slice(0,40)} ${extra}\n`)}catch{}
   }
   const send=(status,result)=>{
    if(res.headersSent)return
    const raw=Buffer.from(JSON.stringify(result),'utf8')
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Content-Length':String(raw.length),'Connection':'close'})
    res.end(raw)
    logNet('res',`status=${status} bytes=${raw.length} ms=${Date.now()-t0}`)
   }
   try{
    // Temporary one-time QR APK download over tunnel: GET /dl/<64hex>/AgentHub.apk
    if(tunnel&&req.method==='GET'&&url.startsWith('/dl/')){
     const cfg=load(dlFile)
     const info=readUpdateInfo()
     if(!isLoopback(peer)||!cfg||cfg.expires<Date.now()||!info||url!=='/dl/'+cfg.secret+'/AgentHub.apk'){
      res.writeHead(403,{'Cache-Control':'no-store'});res.end();return
     }
     logNet('dl_apk',`bytes=${info.size}`)
     serveApk(res,info)
     return
    }
    if(req.method!=='POST'||req.headers.origin||!String(req.headers['content-type']||'').startsWith('application/json'))problem(403,'denied')
    const key=req.headers.authorization?.match(/^Bearer ([0-9a-f]{64})$/)?.[1]
    if(url==='/apk'){
     authorize(peer,key,tunnel)
     const info=readUpdateInfo()
     if(!info)problem(404,'missing')
     logNet('ota_apk',`ver=${info.version} bytes=${info.size}`)
     serveApk(res,info)
     return
    }
    let size=0,data=[]
    for await(const chunk of req){size+=chunk.length;if(size>32768)problem(413,'invalid');data.push(chunk)}
    let body;try{body=JSON.parse(Buffer.concat(data))}catch{problem(400,'invalid')}
    if(!body||typeof body!=='object')problem(400,'invalid')
    if(url==='/stream'){
     logNet('stream_open')
     handleStream(req,res,body,peer,key,tunnel)
     return
    }
    const result=await dispatch(url,body,peer,key,tunnel)
    send(200,result)
   }catch(e){send(e.status||503,{error:e.status||errors.has(e.message)?e.message:'unavailable'})}
  }
  const server=tunnel?http.createServer(handler):https.createServer({...tls,minVersion:'TLSv1.2'},handler)
  server.requestTimeout=0
  server.headersTimeout=15000
  server.maxConnections=64
  return server
 }

 return {
  createServer,
  close(){clearInterval(cleanupTimer);try{database.close()}catch{}}
 }
}

// Backwards-compatible wrapper for tests
export function makeHub({dir,tls,adapter,apkPath='',versionPath='',tunnel=false}){
 const core=makeCore({dir,adapter,apkPath,versionPath})
 const srv=core.createServer({tls,tunnel})
 srv.on('close',()=>core.close())
 return srv
}
