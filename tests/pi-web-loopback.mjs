/** Opt-in, temporary loopback Pi Web with a synthetic, local-only model. */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {tmpdir} from 'node:os'
import http from 'node:http'
import {randomUUID} from 'node:crypto'
import {spawn} from 'node:child_process'
import {setTimeout as sleep} from 'node:timers/promises'
import {makeCore,save} from '../desktop/hub.mjs'
import {digest,parsePiContextMessages} from '../desktop/history.mjs'
import {piTurn} from '../desktop/direct.mjs'
import {setup} from '../desktop/pi-followup-setup.mjs'
const root=process.env.PI_WEB_ROOT||path.join(process.env.APPDATA,'npm/node_modules/@agegr/pi-web')
const dir=fs.mkdtempSync(path.join(tmpdir(),'ah-piweb-'))
const agentDir=path.join(dir,'agent')
fs.mkdirSync(agentDir)
const access=digest(randomUUID()), password=randomUUID()
const listen=async s=>{await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));return 'http://127.0.0.1:'+s.address().port}
const empty=http.createServer()
const url=await listen(empty)
await new Promise(done=>empty.close(done))
let thread,key,issue,stopResult,firstTarget
const inputs=[],outputs=[]
const core=makeCore({dir,adapter:{index:async()=>({rows:[{id:thread,key,kind:'Pi'}],fail:[],harnesses:[]})}})
save(path.join(dir,'paired.json'),{mode:'tunnel',peer:'tunnel',pairId:digest(access).slice(0,16),hash:digest(access),control:true})
const service=core.createServer({tunnel:true})
const base=await listen(service)
const post=async(route,data)=>{const res=await fetch(base+route,{method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},body:JSON.stringify(data)});const json=await res.json();assert.equal(res.status,200,route+' '+json.error);return json}
const mock=http.createServer(async(req,res)=>{
 try{
  let body=''
  for await(const part of req)body+=part
  const payload=JSON.parse(body)
  inputs.push(payload.messages.filter(m=>m.role==='user').map(m=>JSON.stringify(m.content)).join('\n'))
  if(inputs.length===1){
   const {piTarget:x}=await post('/queue/status',{id:thread})
   assert.ok(x,'Missing Pi Web lease')
   firstTarget=x
   const item={protocol:x.protocol,id:thread,targetInstanceId:x.instanceId,targetTurnId:x.turnId,expectedInstanceId:x.instanceId,expectedTurnId:x.turnId}
   for(const [op,text] of [['queue/enqueue','next sample'],['steer','step sample']])await post('/'+op,{...item,text,clientRequestId:randomUUID()})
  }
  if(inputs.length===4){
   const {piTarget:x}=await post('/queue/status',{id:thread})
   assert.ok(x.canAbort)
   assert.notEqual(x.turnId,firstTarget.turnId)
   stopResult=post('/abort',{id:thread,protocol:x.protocol,expectedTurnId:x.turnId,expectedInstanceId:x.instanceId,actionId:randomUUID()})
   await stopResult
   res.end()
   return
  }
  assert.ok(inputs.length<=3)
  res.writeHead(200,{'content-type':'text/event-stream'})
  for(const [delta,finish_reason] of [[{role:'assistant',content:'reply'+inputs.length},null],[{},'stop']]){
   res.write('data: '+JSON.stringify({id:'local',object:'chat.completion.chunk',created:1234567,model:'offline-test',usage:finish_reason?{prompt_tokens:120,completion_tokens:6,total_tokens:126}:undefined,choices:[{index:0,delta,finish_reason}]})+'\n\n')
  }
  res.end('data: [DONE]\n\n')
 }catch(e){issue=e;res.writeHead(400);res.end('mock error')}
})
const endpoint=await listen(mock)
save(path.join(agentDir,'settings.json'),{defaultProvider:'local-test',defaultModel:'offline-test'})
save(path.join(agentDir,'models.json'),{providers:{'local-test':{api:'openai-completions',apiKey:'dummy',baseUrl:endpoint+'/v1',models:[{id:'offline-test',name:'offline-test',contextWindow:64000,maxTokens:4096}]}}})
setup('install',{agentDir,dir,root})
const env=Object.fromEntries(['SYSTEMROOT','COMSPEC','PATH','PATHEXT','TEMP','TMP','SystemDrive'].map(k=>[k,process.env[k]]))
const child=spawn(process.execPath,[path.join(root,'bin/pi-web.js'),'--no-open','--hostname','127.0.0.1','--port',new URL(url).port],{windowsHide:true,cwd:dir,env:{...env,HOME:dir,USERPROFILE:dir,APPDATA:dir,LOCALAPPDATA:dir,PI_CODING_AGENT_DIR:agentDir,PI_WEB_PASSWORD:password,PI_WEB_SKIP_VERSION_CHECK:'1',NEXT_TELEMETRY_DISABLED:'1',NO_PROXY:'127.0.0.1,localhost'}})
let log=''
for(const s of [child.stdout,child.stderr])s.on('data',b=>{log+=b})
const cfg={url,agentDir,headers:{Authorization:'Basic '+Buffer.from('pi:'+password).toString('base64'),'Content-Type':'application/json'}}
try{
 for(let i=0;i<65;i++){
  if(await fetch(url+'/api/sessions',{headers:cfg.headers,signal:AbortSignal.timeout(2500)}).then(r=>r.ok).catch(()=>false))break
  if(child.exitCode!==null||i===64)throw Error('test server not ready')
  await sleep(300)
 }
 const measurements=[]
 await piTurn({cfg,cwd:dir,key:'',model:'local-test::offline-test',text:'first',signal:AbortSignal.timeout(45000)},(type,data)=>{if(type==='delta')outputs.push(data);if(type==='usage'||type==='parameters')measurements.push(data)},k=>{key=k;thread=digest('Pi|'+k)})
 if(issue)throw issue
 const result=await post('/queue/status',{id:thread})
 console.log('Synthetic requests',inputs.length,'stream',outputs,'receipts',result.items.map(x=>x.status))
 assert.deepEqual(inputs.map(m=>[m.includes('step sample'),m.includes('next sample')]),[[false,false],[true,false],[true,true]])
 assert.deepEqual(result.items.map(x=>x.status),['executed','executed'])
 assert.ok(outputs.join('').includes('reply3'))
 const history=await fetch(url+'/api/sessions/'+encodeURIComponent(key)+'/context',{headers:cfg.headers}).then(r=>r.json())
 const usage=measurements.filter(m=>m.invocation)
 assert.equal(usage.length,3)
 for(const m of usage){
  assert.equal(m.provider,'local-test')
  assert.equal(m.input,120)
  assert.equal(m.output,6)
  assert.equal(m.contextTokens,126)
  assert.equal(m.contextWindow,64000)
 }
 console.log('Pi usage and configured context limit verified')
 const users=parsePiContextMessages(history.context.messages).filter(m=>m.role==='user').map(m=>m.text)
 assert.deepEqual(users,['first','step sample','next sample'])
 const stopped=await piTurn({cfg,cwd:dir,key,text:'test stop',signal:AbortSignal.timeout(15000)},()=>{},()=>{}).then(()=>'completed',e=>e.message)
 if(issue)throw issue
 assert.equal((await stopResult)?.outcome,'aborted')
 assert.equal(stopped,'aborted')
 console.log('Pi Web local integration and turn-bound stop passed')
}catch(e){
 console.error('mock',inputs.length,'launcher:',log.replaceAll(password,'[redacted]').replace(/[0-9a-f-]{36}/gi,'[test]').slice(-500));throw issue||e
}finally{
 child.kill()
 service.closeAllConnections();service.close();mock.closeAllConnections();mock.close();core.close()
}
