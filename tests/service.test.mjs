import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import https from 'node:https'
import {mkdtempSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import {makeHub,save,token} from '../desktop/hub.mjs'
import {digest,index,history,options} from '../desktop/history.mjs'

test('TLS, access scopes, streaming SSE replay, effort passthrough, per-thread lock and desktop guard',async t=>{
 const dir=mkdtempSync(path.join(process.env.AGENTHUB_HOME,'test-'))
 const tls={cert:fs.readFileSync(path.join(process.env.AGENTHUB_HOME,'host.crt')),key:fs.readFileSync(path.join(process.env.AGENTHUB_HOME,'host.key'))}
 let writes=0,lastArgs=null
 let created=[
  {id:'a',key:'PRIVATE',file:'not-shared',title:'demo',kind:'Codex',time:8,direct:true,workspace:'工作',projectId:'p1'},
  {id:'desk',key:'DESK',title:'desktop only',kind:'Antigravity',time:7,desktop:true,direct:false,workspace:'工作',projectId:'p2'}
 ]
 const adapter={
  options:async(kind,part)=>part==='models'
   ?{models:[{id:'Model A',name:'Model A',levels:['low','high'],defaultLevel:'high',default:true}]}
   :{projects:[{id:'p1',name:'工作',hint:'D'}]},
  index:async()=>({fail:['Pi'],rows:created}),
  history:async r=>({revision:'v',busy:false,direct:r.direct!==false,workspace:r.workspace,projectId:r.projectId,messages:[{role:'user',text:r.text||'demo'}]}),
  runTurn:async(args,emit,onBound)=>{
   writes++;lastArgs=args
   const isNew=!args.row
   if(isNew){
    const nr={id:'new1',kind:args.kind,title:args.text,time:Date.now(),direct:true,workspace:'工作',projectId:'p1'}
    created.unshift(nr)
    onBound(nr)
   }else{
    onBound(args.row)
   }
   emit('status','思考中')
   await delay(40)
   emit('thinking','第一步分析')
   await delay(40)
   emit('delta','你好，')
   await delay(40)
   emit('delta','世界！')
  }
 }
 const host=process.env.P1_IP
 let srv
 async function start(){srv=makeHub({dir,tls,adapter});await new Promise((ok,no)=>{srv.once('error',no);srv.listen(0,host,ok)})}
 async function stop(){await new Promise(ok=>{srv.close(ok);srv.closeAllConnections()})}
 t.after(async()=>{if(srv?.listening)await stop();for(const f of fs.readdirSync(dir))fs.unlinkSync(path.join(dir,f));fs.rmdirSync(dir)})
 await start()

 function post(op,body={},key='',headers={}){
  return new Promise((ok,no)=>{
   const call=https.request({host,port:srv.address().port,path:'/'+op,ca:tls.cert,method:'POST',agent:false,headers:{'Content-Type':'application/json',Authorization:'Bearer '+key,...headers}},r=>{
    let buf='';r.on('data',c=>buf+=c);r.on('end',()=>ok({code:r.statusCode,...JSON.parse(buf)}))
   })
   call.on('error',no);call.end(JSON.stringify(body))
  })
 }
 function readStream(body,key){
  return new Promise((ok,no)=>{
   const events=[]
   const call=https.request({host,port:srv.address().port,path:'/stream',ca:tls.cert,method:'POST',agent:false,headers:{'Content-Type':'application/json',Authorization:'Bearer '+key}},r=>{
    let buf=''
    r.on('data',c=>{
     buf+=c.toString('utf8')
     let i
     while((i=buf.indexOf('\n\n'))!==-1){
      const chunk=buf.slice(0,i);buf=buf.slice(i+2)
      for(const line of chunk.split('\n')){
       if(line.startsWith('data:'))events.push(JSON.parse(line.slice(5).trim()))
      }
     }
    })
    r.on('end',()=>ok({code:r.statusCode,events}))
   })
   call.on('error',no);call.end(JSON.stringify(body))
  })
 }
 function invite(control,expires=Date.now()+20000,peer=host){
  const secret=token();save(path.join(dir,'invite.json'),{hash:digest(secret),name:'fixture',control,peer,expires});return {secret}
 }

 // Auth checks
 assert.equal((await post('list')).code,401)
 assert.equal((await post('pair',invite(true,1))).code,401)
 const read=(await post('pair',invite(false))).access
 const list=await post('list',{},read)
 assert.equal(list.version,'0.18.1')
 assert.equal(list.apiVersion,2)
 assert.equal(list.streaming,true)
 assert.equal(list.rows[0].key,undefined)
 assert.equal(list.rows[0].file,undefined)
 assert.equal(list.rows[1].direct,false)
 for(const op of ['send','create','options'])assert.equal((await post(op,{},read)).code,403)

 const key=(await post('pair',invite(true))).access
 // A read-only archive must never be sent to a driver.
 const deskSend=await post('send',{id:'desk',revision:'v',text:'hi',request:token().slice(0,32)},key)
 assert.equal(deskSend.code,403)

 // Multiline message + effort passthrough + SSE streaming + replay
 const payload={request:token().slice(0,32),text:'第一行\n第二行',model:'Model A',effort:'high',id:'a',revision:'v'}
 const race=await Promise.all([post('send',payload,key),post('send',payload,key)])
 assert.deepEqual(race.map(x=>x.code).sort(),[200,409])
 const okSend=race.find(x=>x.code===200)
 assert.ok(okSend.runId)

 const stream1=await readStream({runId:okSend.runId,afterSeq:0},key)
 assert.equal(stream1.code,200)
 assert.equal(stream1.events.filter(e=>e.type==='thinking').map(e=>e.delta).join(''),'第一步分析')
 assert.equal(stream1.events.filter(e=>e.type==='delta').map(e=>e.delta).join(''),'你好，世界！')
 assert.equal(stream1.events.at(-1).type,'done')
 assert.equal(lastArgs.effort,'high')
 assert.equal(lastArgs.text,'第一行\n第二行')

 // Replay from afterSeq=2 should skip earlier events and still finish cleanly
 const stream2=await readStream({runId:okSend.runId,afterSeq:2},key)
 assert.ok(stream2.events.every(e=>e.seq>2))
 assert.equal(stream2.events.at(-1).type,'done')

 // Create flow + streaming
 const cr=await post('create',{kind:'Codex',project:'p1',model:'Model A',effort:'low',text:'新对话测试',request:token().slice(0,32)},key)
 assert.equal(cr.code,200)
 assert.equal(cr.row.id,'new1')
 assert.ok(cr.runId)
 const stream3=await readStream({runId:cr.runId,afterSeq:0},key)
 assert.equal(stream3.events.at(-1).type,'done')

 // Forget revokes access
 assert.equal((await post('forget',{},key)).ok,true)
 assert.equal((await post('list',{},key)).code,401)
})

test('UTF-8 workspaces & model options check',{skip:!process.env.HUB_LIVE_CHECK},async()=>{
 for(const k of ['Codex','Antigravity','Pi']){
  const p=await options(k,'projects')
  assert.ok(p.projects.length>0)
  assert.ok(p.projects.every(x=>!/^\?+$/.test(x.name)),`garbled project name in ${k}`)
  const m=await options(k,'models')
  assert.ok(m.models.length>0)
  console.log(k,'projects:',p.projects.length,'models:',m.models.length)
 }
})


test('Cloudflare Tunnel loopback mode, rate-limit, OTA /apk & one-time /dl',async t=>{
 const dir=mkdtempSync(path.join(process.env.AGENTHUB_HOME,'test-cf-'))
 const fakeApk=path.join(dir,'fake.apk')
 const fakeVer=path.join(dir,'version.json')
 fs.writeFileSync(fakeApk,Buffer.from('FAKE-APK-BYTES-040'))
 const wantSha=digest('FAKE-APK-BYTES-040')
 fs.writeFileSync(fakeVer,JSON.stringify({version:'0.4.1',code:5,sha256:wantSha,size:18}))
 const adapter={
  options:async()=>({projects:[{id:'p1',name:'工作'}]}),
  index:async()=>({fail:[],capabilities:['Pi'],rows:[]}),
  history:async()=>({revision:'v',busy:false,direct:true,messages:[]}),
  runTurn:async()=>{}
 }
 const srv=makeHub({dir,adapter,apkPath:fakeApk,versionPath:fakeVer,tunnel:true})
 await new Promise((ok,no)=>{srv.once('error',no);srv.listen(0,'127.0.0.1',ok)})
 t.after(async()=>{await new Promise(ok=>{srv.close(ok);srv.closeAllConnections()});for(const f of fs.readdirSync(dir))fs.unlinkSync(path.join(dir,f));fs.rmdirSync(dir)})
 const base=`http://127.0.0.1:${srv.address().port}`
 const secret=token()
 const hostFile=path.join(dir,'tunnel.json')
 save(hostFile,{host:'old.invalid'})
 const ticket={mode:'tunnel',peer:'tunnel',tunnelHost:'new.invalid',name:'笔记本',control:true,expires:Date.now()+60000,hash:digest(secret)}
 const pair=key=>fetch(base+'/pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret:key})})
 save(path.join(dir,'invite.json'),{...ticket,expires:Date.now()-1000})
 assert.equal((await pair(secret)).status,401)
 assert.equal(JSON.parse(fs.readFileSync(hostFile)).host,'old.invalid')
 save(path.join(dir,'invite.json'),ticket)
 assert.equal((await pair('bad')).status,401)
 assert.equal(JSON.parse(fs.readFileSync(hostFile)).host,'old.invalid')
 const pairRes=await pair(secret)
 assert.equal(pairRes.status,200)
 assert.equal(JSON.parse(fs.readFileSync(hostFile)).host,'new.invalid')
 assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'paired.json'))).tunnelHost,'new.invalid')
 const {access}=await pairRes.json()
 assert.ok(access)
 // /list returns update info & capabilities
 const list=await (await fetch(base+'/list',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+access},body:'{}'})).json()
 assert.equal(list.transport,'tunnel')
 assert.deepEqual(list.capabilities,['Pi'])
 assert.equal(list.update.version,'0.4.1')
 assert.equal(list.update.sha256,wantSha)
 // OTA /apk requires auth
 assert.equal((await fetch(base+'/apk',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,401)
 const apkRes=await fetch(base+'/apk',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+access},body:'{}'})
 assert.equal(apkRes.status,200)
 assert.equal(apkRes.headers.get('x-apk-sha256'),wantSha)
 assert.equal(await apkRes.text(),'FAKE-APK-BYTES-040')
 // One-time /dl endpoint
 const dlSecret=token()
 save(path.join(dir,'download.json'),{expires:Date.now()+60000,secret:dlSecret,peer:'tunnel'})
 assert.equal((await fetch(base+'/dl/wrong/AgentHub.apk')).status,403)
 const dlRes=await fetch(base+'/dl/'+dlSecret+'/AgentHub.apk')
 assert.equal(dlRes.status,200)
 assert.equal(await dlRes.text(),'FAKE-APK-BYTES-040')
})


test('Tool execution events & /abort cancels stuck bash run cleanly',async t=>{
 const dir=mkdtempSync(path.join(process.env.AGENTHUB_HOME,'test-abort-'))
 let abortHit=false
 const adapter={
  options:async()=>({projects:[{id:'p1',name:'工作'}]}),
  index:async()=>({fail:[],capabilities:['Pi'],rows:[{id:'t1',key:'k1',kind:'Pi',title:'stuck test',time:1,direct:true}]}),
  history:async()=>({revision:'v1',busy:false,direct:true,messages:[{role:'user',text:'hi'}]}),
  abortSession:async()=>true,
  runTurn:async({signal},emit,onBound)=>{
   onBound({id:'t1',kind:'Pi',title:'stuck test',time:1,direct:true})
   emit('turn_binding',{turnScopedAbort:true,turnId:'t1-turn',instanceId:'inst-1'})
   emit('tool_start',{toolId:'call1',name:'bash',detail:'sleep 3600',startedAt:Date.now()})
   await new Promise((_,rej)=>{
    signal.addEventListener('abort',()=>{abortHit=true;rej(Error('aborted'))},{once:true})
   })
  }
 }
 const srv=makeHub({dir,adapter,tunnel:true})
 await new Promise((ok,no)=>{srv.once('error',no);srv.listen(0,'127.0.0.1',ok)})
 t.after(async()=>{await new Promise(ok=>{srv.close(ok);srv.closeAllConnections()});for(const f of fs.readdirSync(dir))fs.unlinkSync(path.join(dir,f));fs.rmdirSync(dir)})
 const base=`http://127.0.0.1:${srv.address().port}`
 const secret=token()
 save(path.join(dir,'invite.json'),{mode:'tunnel',peer:'tunnel',name:'pc',control:true,expires:Date.now()+60000,hash:digest(secret)})
 const {access}=await (await fetch(base+'/pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret})})).json()
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}
 const sent=await (await fetch(base+'/send',{method:'POST',headers:hdr,body:JSON.stringify({id:'t1',revision:'v1',text:'run long task',request:token().slice(0,32)})})).json()
 assert.equal(sent.ok,true)
 // Give run a moment to emit tool_start
 await delay(60)
 const ab=await (await fetch(base+'/abort',{method:'POST',headers:hdr,body:JSON.stringify({id:'t1',runId:sent.runId})})).json()
 assert.equal(ab.ok,true)
 assert.equal(ab.stopped,true)
 assert.equal(abortHit,true)
 // Stream replay should contain tool_start and aborted
 const streamText=await (await fetch(base+'/stream',{method:'POST',headers:hdr,body:JSON.stringify({runId:sent.runId,afterSeq:0})})).text()
 assert.ok(streamText.includes('"type":"tool_start"'))
 const toolFrame=streamText.split('\n').find(line=>line.includes('"type":"tool_start"'))
 assert.ok(JSON.parse(toolFrame.slice(5)).elapsedMs>=0)
 assert.ok(streamText.includes('"name":"bash"'))
 assert.ok(streamText.includes('"type":"aborted"'))
})


test('Custom harness registry, dynamic /create + streaming + local session persistence',async t=>{
 const origHome=process.env.AGENTHUB_HOME
 const dir=mkdtempSync(path.join(origHome,'test-custom-'))
 const cliScript=path.join(dir,'mock-zcode.mjs')
 fs.writeFileSync(cliScript,`
  const args=process.argv.slice(2);
  console.log(JSON.stringify({session_id:'zc-demo-1',thinking:'分析自定义命令'}));
  console.log(JSON.stringify({delta:'来自自定义 Zcode: '+args.join(' ')}));
 `,'utf8')
 fs.writeFileSync(path.join(dir,'harnesses.json'),JSON.stringify({
  disabled:['Codex','Antigravity','Pi','ClaudeCode','OpenCode','DeepSeek'],
  custom:[{
   id:'ZcodeDemo',name:'Zcode Demo',short:'ZC',color:'#0284C7',
   desc:'CLI 自定义测试',protocol:'cli',command:process.execPath,
   args:[cliScript],resumeFlag:'--resume',promptMode:'arg',enabled:true
  }]
 }),'utf8')
 process.env.AGENTHUB_HOME=dir
 const realAdapter=await import('../desktop/history.mjs')
 const srv=makeHub({dir,adapter:realAdapter,tunnel:true})
 await new Promise((ok,no)=>{srv.once('error',no);srv.listen(0,'127.0.0.1',ok)})
 t.after(async()=>{
  process.env.AGENTHUB_HOME=origHome
  await new Promise(ok=>{srv.close(ok);srv.closeAllConnections()})
  fs.rmSync(dir,{recursive:true,force:true})
 })
 const base=`http://127.0.0.1:${srv.address().port}`
 const secret=token()
 save(path.join(dir,'invite.json'),{mode:'tunnel',peer:'tunnel',name:'pc',control:true,expires:Date.now()+60000,hash:digest(secret)})
 const {access}=await (await fetch(base+'/pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret})})).json()
 const hdr={'Content-Type':'application/json',Authorization:'Bearer '+access}

 const list=await (await fetch(base+'/list',{method:'POST',headers:hdr,body:'{}'})).json()
 assert.ok(list.harnesses.some(h=>h.id==='ZcodeDemo'&&h.short==='ZC'&&h.color==='#0284C7'))
 const projs=await (await fetch(base+'/options',{method:'POST',headers:hdr,body:JSON.stringify({kind:'ZcodeDemo',part:'projects'})})).json()
 assert.ok(projs.projects.length>0)

 const created=await (await fetch(base+'/create',{method:'POST',headers:hdr,body:JSON.stringify({kind:'ZcodeDemo',project:projs.projects[0].id,text:'hello-custom',request:token().slice(0,32)})})).json()
 assert.equal(created.ok,true)
 const streamText=await (await fetch(base+'/stream',{method:'POST',headers:hdr,body:JSON.stringify({runId:created.runId,afterSeq:0})})).text()
 assert.ok(streamText.includes('分析自定义命令'))
 assert.ok(streamText.includes('来自自定义 Zcode: hello-custom'))
 assert.ok(streamText.includes('"type":"done"'))

 // Verify persisted local history shows up in /list and /history
 const list2=await (await fetch(base+'/list',{method:'POST',headers:hdr,body:'{}'})).json()
 const row=list2.rows.find(r=>r.kind==='ZcodeDemo')
 assert.ok(row,'custom harness session persisted')
 const hist=await (await fetch(base+'/history',{method:'POST',headers:hdr,body:JSON.stringify({id:row.id})})).json()
 assert.equal(hist.messages.length,2)
 assert.equal(hist.messages[0].text,'hello-custom')
 assert.equal(hist.direct,true)
 assert.ok(hist.messages[1].text.includes('来自自定义 Zcode: hello-custom'))
 assert.equal(hist.messages[1].thinking,'分析自定义命令')
})

import {genericCliTurn,genericAcpTurn,piTurn,claudeTurn,dshTurn} from '../desktop/direct.mjs'
import {runTurn} from '../desktop/history.mjs'
const noop=()=>{}
const cli=script=>({id:'Echo',name:'Echo',command:process.execPath,args:['-e',script,'--']})

test('CLI streams split UTF-8, retains partial text and reports failing exit',async()=>{
 const chunks=[]
 const harness=cli("const b=Buffer.from('中文');process.stdout.write(b.subarray(0,1));setTimeout(()=>process.stdout.write(b.subarray(1)),40);setTimeout(()=>{process.stdout.write('尾');process.exitCode=1},160)")
 await assert.rejects(genericCliTurn({harness,text:'hello'},(t,v)=>{if(t==='delta')chunks.push(v)},noop),/failed/)
 assert.equal(chunks.join(''),'中文尾')
 assert.ok(chunks.length>=2)
 let native
 await genericCliTurn({harness:{...cli("console.log('hello')"),resumeFlag:'--resume'},text:'hi'},noop,(_,valid)=>native=valid)
 assert.equal(native,false)
 await assert.rejects(genericCliTurn({harness,key:'local-only',text:'a'},noop,noop),/unsupported/)
 await assert.rejects(genericCliTurn({harness,model:'abc',text:'a'},noop,noop),/model/)
})

test('Claude and DSH cannot override a failing exit with a partial result',async()=>{
 for(const turn of [claudeTurn,dshTurn]){
  const harness=cli("console.log(JSON.stringify({type:'result',result:'partial',text:'partial'}));process.exitCode=1")
  await assert.rejects(turn({...harness,text:'hello',key:'session'},noop,noop),/failed/)
 }
})

test('ACP rejects unavailable model or effort before binding or prompting',async()=>{
 const script="require('node:readline').createInterface({input:process.stdin}).on('line',line=>{const {id,method}=JSON.parse(line);if(!id)return;const result={sessionId:'x',models:{availableModels:[{modelId:'m'}]},configOptions:[{id:'thought_level'}]};console.log(JSON.stringify(method.startsWith('session/set_')?{id,error:{message:'denied'}}:{id,result}))})"
 for(const params of [{model:'m'},{model:'absent'},{effort:'high'}]){
  await assert.rejects(genericAcpTurn({...cli(script),...params,text:'test'},noop,()=>assert.fail('bound')),/model/)
 }
})

test('Pi requires trustworthy terminal SSE and checks actual model before prompting',async t=>{
 const original=globalThis.fetch
 t.after(()=>{globalThis.fetch=original})
 let events=[],prompts=0
 globalThis.fetch=async (url,opts)=>{
  if(url.endsWith('/events'))return new Response(events.map(type=>'data: '+JSON.stringify({type})+'\n\n').join(''))
  if(JSON.parse(opts.body).type==='get_state')return Response.json({data:{model:{provider:'a',id:'b'},thinkingLevel:'low'}})
  if(JSON.parse(opts.body).type==='prompt')prompts++
  await delay(40);return Response.json({accepted:true})
 }
 const turn=(params={})=>piTurn({cfg:{url:'http://127.0.0.1',headers:{}},key:'id',text:'hi',...params},noop,noop)
 await assert.rejects(turn({model:'a::wrong'}),/model/)
 await assert.rejects(turn({effort:'high'}),/model/)
 assert.equal(prompts,0)
 await assert.rejects(turn(),/uncertain/)
 events=['agent_start','error']
 await assert.rejects(turn(),/piUnavailable/)
 events=['agent_start','agent_end']
 await turn({model:'a::b',effort:'low'})
})

test('missing workspace cannot redirect a resumed task to home',async()=>{
 await assert.rejects(runTurn({kind:'Pi',row:{key:'a',cwd:''}},noop,noop),/project/)
})

test('server filters before stable pagination and reports truncated event prefixes',async t=>{
 const dir=mkdtempSync(path.join(process.env.AGENTHUB_HOME,'test-page-'))
 const rows=Array.from({length:141},(_,i)=>({id:String(i).padStart(3,'0'),kind:'Pi',title:'t'+i,time:42}))
 const adapter={index:async()=>({rows,fail:[]}),history:async()=>({revision:'v'}),runTurn:async(args,emit)=>{
  for(let i=0;i<8300;i++)emit('delta','a')
 }}
 const srv=makeHub({dir,adapter,tunnel:true})
 await new Promise(ok=>srv.listen(0,'127.0.0.1',ok))
 t.after(async()=>{await new Promise(ok=>{srv.close(ok);srv.closeAllConnections()});for(const f of fs.readdirSync(dir))fs.unlinkSync(path.join(dir,f));fs.rmdirSync(dir)})
 const secret=token()
 save(path.join(dir,'invite.json'),{mode:'tunnel',peer:'tunnel',name:'pc',control:true,expires:Date.now()+60000,hash:digest(secret)})
 const headers={'Content-Type':'application/json'}
 const post=(api,body={})=>fetch('http://127.0.0.1:'+srv.address().port+'/'+api,{method:'POST',headers,body:JSON.stringify(body)}).then(r=>api==='stream'?r.text():r.json())
 headers.Authorization='Bearer '+(await post('pair',{secret})).access
 const first=await post('list')
 assert.equal(first.remaining,61)
 assert.equal((await post('list',{before:first.before})).rows[0].id,'080')
 assert.equal((await post('list',{q:'t80',kind:'Pi'})).rows[0].id,'080')
 const {runId}=await post('send',{id:'000',revision:'v',request:token().slice(0,32),text:'test'})
 const events=(await post('stream',{runId})).trim().split('\n\n').filter(x=>x.startsWith('data:')).map(x=>JSON.parse(x.slice(5)))
 assert.equal(events[0].type,'gap')
 assert.equal(events.at(-1).seq,8301)
 assert.equal(events.at(-1).type,'done')
 assert.equal((await post('abort',{runId,id:'000'})).stopped,false)
})
