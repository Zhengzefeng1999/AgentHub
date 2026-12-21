import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawn,execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {createInterface} from 'node:readline'
import {randomUUID} from 'node:crypto'
import {resolveCommand,unwrapShim} from './harnesses.mjs'

const check=(ok,msg='protocol')=>{if(!ok)throw Error(msg)}
const fail=(msg,detail)=>{const e=new Error(msg);if(detail)e.detail=detail;return e}
const clientInfo={name:'agenthub',title:'AgentHub',version:'0.5.0'}

export function clientEnv(useProxy=true){
 const env={...process.env}
 delete env.CODEX_THREAD_ID
 delete env.CODEX_INTERNAL_ORIGINATOR_OVERRIDE
 delete env.CLAUDECODE
 if(useProxy){
  try{
   const u=new URL(JSON.parse(fs.readFileSync(path.join(os.homedir(),'.agentctl','cli-proxy.json'),'utf8').replace(/^\uFEFF/,'')).proxy)
   if(['localhost','127.0.0.1','[::1]'].includes(u.hostname)&&u.protocol==='http:'&&!u.username&&!u.password){
    env.HTTPS_PROXY=env.HTTP_PROXY=u.origin
    env.NO_PROXY='localhost,127.0.0.1,::1'
   }
  }catch{}
 }
 return env
}

function spawnCli(command,args,{cwd,useProxy=true,stdio=['pipe','pipe','pipe']}={}){
 const resolved=resolveCommand(command)||command
 const {exec,prefix}=unwrapShim(resolved)
 return spawn(exec,[...prefix,...args],{cwd,env:clientEnv(useProxy),windowsHide:true,stdio})
}

function killTree(child){
 if(!child||child.exitCode!==null)return
 try{child.kill()}catch{}
 if(process.platform==='win32'&&child.pid){
  try{spawn('taskkill',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'})}catch{}
 }
}

function classifyError(errObj,method){
 const msg=String(errObj?.message||errObj||'').toLowerCase()
 if(msg.includes('usage limit')||msg.includes('rate limit')||msg.includes('quota')||msg.includes('429'))return fail('quota',errObj?.message)
 if(method?.includes('model'))return fail('model',errObj?.message)
 if(method==='session/load'||errObj?.code===-32002)return fail('unsupported',errObj?.message)
 return fail('protocol',errObj?.message)
}

// One transport per operation. The phone can never supply a method, executable or command line.
async function connect(agy,cwd,operation,appDataDir='',cmdOverride=''){
 const args=agy?['acp',...(appDataDir?['--app-data-dir',appDataDir]:[]),'--disable-telemetry']:['app-server']
 const child=spawnCli(cmdOverride||(agy?'agy':'codex'),args,{cwd,useProxy:true})
 const pending=new Map()
 let seq=0,ended=false,stderrBuf=''
 child.stderr?.on('data',d=>{if(stderrBuf.length<2000)stderrBuf+=d.toString('utf8')})
 const write=d=>{if(!ended)child.stdin.write(JSON.stringify(agy?{jsonrpc:'2.0',...d}:d)+'\n')}
 const rpc={
  onEvent:()=>{},onClose:()=>{},
  notify(method,params){write({method,params})},
  forceClose(){try{child.kill()}catch{};close()},
  call(method,params,timeout=25000){
   if(ended)return Promise.reject(fail('protocol'))
   return new Promise((resolve,reject)=>{
    const id=++seq
    const timer=setTimeout(()=>{pending.delete(id);reject(fail('uncertain'))},timeout)
    pending.set(id,r=>{
     clearTimeout(timer)
     if(r.error)reject(classifyError(r.error,method))
     else resolve(r.result)
    })
    write({id,method,params})
   })
  }
 }
 const close=()=>{
  if(ended)return
  ended=true
  for(const cb of pending.values())cb({error:{message:stderrBuf||'closed'}})
  pending.clear();rpc.onClose()
 }
 child.on('error',close);child.on('exit',close);child.stdin.on('error',close)
 const lines=createInterface({input:child.stdout,crlfDelay:Infinity})
 lines.on('line',line=>{
  let r
  try{r=JSON.parse(line)}catch{return}
  if(!r||typeof r!=='object')return
  if(!r.method){
   const cb=pending.get(r.id);pending.delete(r.id);cb?.(r);return
  }
  if(r.id!=null){
   // No automatic approvals or interactive input delegated to the phone.
   if(agy&&r.method==='session/request_permission')write({id:r.id,result:{outcome:{outcome:'cancelled'}}})
   else if(!agy&&/^item\/(commandExecution|fileChange)\/requestApproval$/.test(r.method))write({id:r.id,result:{decision:'decline'}})
   else write({id:r.id,error:{code:-32601,message:'Unsupported client request'}})
   rpc.onEvent('approval',{});return
  }
  rpc.onEvent(r.method,r.params||{})
 })
 try{
  await rpc.call('initialize',agy?{protocolVersion:1,clientCapabilities:{},clientInfo}:{clientInfo})
  if(!agy)write({method:'initialized',params:{}})
  return await operation(rpc)
 }finally{
  rpc.onEvent=rpc.onClose=()=>{}
  try{child.stdin.end()}catch{}
  const timer=setTimeout(()=>{if(child.exitCode===null)try{child.kill()}catch{}},4500)
  timer.unref()
 }
}

export async function codexModels(cmdOverride=''){
 return connect(false,undefined,async rpc=>{
  const {data}=await rpc.call('model/list',{})
  return data.filter(m=>!m.hidden).map(m=>({
   id:m.model,
   name:m.displayName||m.model,
   levels:(m.supportedReasoningEfforts||[]).map(e=>e.reasoningEffort).filter(Boolean),
   defaultLevel:m.defaultReasoningEffort||'',
   default:!!m.isDefault
  }))
 },'',cmdOverride)
}

export async function agyModels(cmdOverride=''){
 const resolved=resolveCommand(cmdOverride||'agy')||'agy'
 const {exec,prefix}=unwrapShim(resolved)
 const {stdout}=await promisify(execFile)(exec,[...prefix,'models'],{encoding:'utf8',env:clientEnv(true),windowsHide:true,timeout:16000})
 const items=new Map()
 for(const line of stdout.split(/\r?\n/)){
  const hit=line.trim().match(/^([a-z0-9_.-]+)\t+(.+)$/i)
  if(!hit)continue
  const suffix=hit[1].match(/-(off|none|minimal|low|medium|high|xhigh|max|ultra)$/)
  const id=suffix?hit[1].slice(0,-suffix[0].length):hit[1]
  if(!items.has(id)){
   items.set(id,{
    id,
    name:hit[2].replace(/ \((?:off|none|minimal|low|medium|high|xhigh|max|ultra)\)$/i,''),
    levels:[],
    defaultLevel:suffix?.[1]||'',
    default:items.size===0
   })
  }
  if(suffix&&!items.get(id).levels.includes(suffix[1]))items.get(id).levels.push(suffix[1])
 }
 check(items.size,'model')
 return [...items.values()]
}

const activities={
 commandExecution:'正在运行命令',
 fileChange:'正在编辑文件',
 mcpToolCall:'正在调用工具',
 webSearch:'正在搜索资料',
 reasoning:'思考中',
 plan:'正在制定计划',
 collabAgentToolCall:'正在协作处理'
}

export function codexEvent(method,p,emit){
 if(method==='item/agentMessage/delta'&&p.delta)emit('delta',p.delta)
 if(method==='item/reasoning/summaryTextDelta'&&p.delta)emit('thinking',p.delta)
 if(method==='item/started'&&activities[p.item?.type])emit('status',activities[p.item.type])
 if(method==='turn/plan/updated')emit('status','已更新执行计划')
}

function summarizeToolArgs(name,args){
 if(!args)return ''
 if(typeof args==='string')return args.replace(/\s+/g,' ').trim().slice(0,90)
 if(typeof args==='object'){
  const pick=args.command||args.cmd||args.path||args.file_path||args.Path||args.CommandLine||args.query||args.url||args.pattern||args.name
  if(typeof pick==='string')return pick.replace(/\s+/g,' ').trim().slice(0,90)
  try{return JSON.stringify(args).slice(0,90)}catch{return ''}
 }
 return ''
}

export async function codexTurn({cwd,key,model,effort,text,signal,command=''},emit,bind){
 return connect(false,cwd,async rpc=>{
  emit('status',key?'正在连接 Codex 原会话…':'正在创建 Codex 会话…')
  const init=key
   ?await rpc.call('thread/resume',{threadId:key,excludeTurns:true})
   :await rpc.call('thread/start',{cwd,threadSource:'user',...(model?{model}:{})})
  const thread=init.thread
  check(thread?.id&&(!key||thread.id===key),'changed')
  check(thread.status?.type!=='active','busy')
  bind(thread.id)
  let finish,active,seen=new Set(),seenReason=new Set(),completed
  const toolStarts=new Map()
  const done=new Promise(resolve=>finish=resolve)
  const onAbort=()=>{
   if(active)rpc.call('turn/interrupt',{threadId:thread.id,turnId:active},4000).catch(()=>{})
   finish('aborted')
  }
  if(signal?.aborted)return onAbort()
  signal?.addEventListener('abort',onAbort,{once:true})
  rpc.onClose=()=>finish('uncertain')
  rpc.onEvent=(method,p)=>{
   if(method==='approval'){emit('status','需要电脑端审批，已自动拒绝授权');return}
   if(p.threadId&&p.threadId!==thread.id)return
   if(active&&p.turnId&&p.turnId!==active)return
   if(method==='turn/started')active=p.turn?.id
   if(method==='item/agentMessage/delta'&&p.delta)seen.add(p.itemId)
   if(method==='item/reasoning/summaryTextDelta'&&p.delta)seenReason.add(p.itemId)
   if(method==='item/started'&&p.item&&['commandExecution','fileChange','mcpToolCall','webSearch'].includes(p.item.type)){
    const tid=p.item.id||('c_'+Date.now())
    const name=p.item.toolName||p.item.type
    const detail=summarizeToolArgs(name,p.item.command||p.item.args||p.item.query||p.item.path||p.item.input)
    const startedAt=Date.now()
    toolStarts.set(tid,{name,startedAt})
    emit('tool_start',{toolId:tid,name,detail,startedAt})
   }
   if(method==='item/completed'){
    if(p.item?.type==='agentMessage'&&!seen.has(p.item.id)&&p.item.text)emit('delta',p.item.text)
    if(p.item?.type==='reasoning'&&!seenReason.has(p.item.id)&&Array.isArray(p.item.summary)){
     const s=p.item.summary.map(x=>x.text||'').filter(Boolean).join('\n')
     if(s)emit('thinking',s)
    }
    if(p.item?.id&&toolStarts.has(p.item.id)){
     const st=toolStarts.get(p.item.id);toolStarts.delete(p.item.id)
     const ok=p.item.status!=='failed'&&p.item.status!=='error'&&p.item.exitCode!==1
     emit('tool_end',{toolId:p.item.id,name:st.name,ok,durationMs:Math.max(0,Date.now()-st.startedAt)})
    }
   }
   codexEvent(method,p,emit)
   if(method==='turn/completed'){
    completed=p.turn?.id
    const errMsg=p.turn?.error?.message||p.turn?.error?.codexErrorInfo||''
    if(p.turn?.status==='completed')finish(null)
    else if(p.turn?.status==='interrupted'||p.turn?.status==='cancelled')finish('aborted')
    else if(String(errMsg).toLowerCase().includes('usage')||String(errMsg).toLowerCase().includes('limit')||String(errMsg).toLowerCase().includes('quota'))finish('quota')
    else finish('failed')
   }
  }
  emit('status','已发送，等待响应…')
  const {turn}=await rpc.call('turn/start',{
   threadId:thread.id,
   input:[{type:'text',text,text_elements:[]}],
   ...(model?{model}:{}),
   ...(effort?{effort}:{}),
   summary:'auto'
  })
  check(turn?.id&&(!active||turn.id===active),'uncertain')
  active=turn.id
  const timer=setTimeout(()=>finish('uncertain'),1800000)
  try{
   const err=await done
   if(err==='aborted')throw fail('aborted')
   if(err)throw fail(err)
   check(completed===turn.id,'uncertain')
  }finally{
   clearTimeout(timer)
   signal?.removeEventListener('abort',onAbort)
  }
 },'',command)
}

export async function agyTurn({cwd,key,model,effort,text,desktop=true,signal,command=''},emit,bind){
 const dataDir=(key&&!desktop)?'antigravity-cli':'antigravity'
 return connect(true,cwd,async rpc=>{
  emit('status',key?'正在连接 Antigravity 原会话…':'正在创建 Antigravity 会话…')
  const init=await rpc.call(key?'session/load':'session/new',{cwd,mcpServers:[],...(key?{sessionId:key}:{})})
  const sessionId=key||init.sessionId
  check(sessionId&&(!init.sessionId||init.sessionId===sessionId),'changed')
  if(model){
   const avail=init.models?.availableModels||[]
   const candidate=effort?`${model}-${effort}`:model
   const target=avail.find(m=>m.modelId===candidate)?.modelId||avail.find(m=>m.modelId===model)?.modelId||avail.find(m=>m.modelId.startsWith(model+'-'))?.modelId
   check(target,'model')
   await rpc.call('session/set_model',{sessionId,modelId:target})
  }else if(effort&&init.configOptions?.some(c=>c.id==='thought_level')){
   try{await rpc.call('session/set_config_option',{sessionId,configId:'thought_level',value:effort})}catch{}
  }
  bind(sessionId)
  // Register live listener ONLY after session/load completes so historical replay chunks are not duplicated.
  let thoughtSeen=false
  const toolStarts=new Map()
  rpc.onEvent=(method,p)=>{
   if(method==='approval'){emit('status','需要电脑端审批，已自动拒绝授权');return}
   if(method!=='session/update'||p.sessionId!==sessionId)return
   const u=p.update||{}
   if(u.sessionUpdate==='agent_message_chunk'&&u.content?.type==='text'&&u.content.text){
    emit('delta',u.content.text)
   }else if(u.sessionUpdate==='agent_thought_chunk'){
    if(!thoughtSeen){thoughtSeen=true;emit('status','思考中…')}
    if(u.content?.type==='text'&&u.content.text)emit('thinking',u.content.text)
   }else if(u.sessionUpdate==='tool_call'){
    const tid=u.toolCallId||('a_'+Date.now())
    const name=u.title||u.name||u.kind||'tool'
    const detail=summarizeToolArgs(name,u.rawInput||u.input||u.locations?.[0]?.path)
    const startedAt=Date.now()
    toolStarts.set(tid,{name,startedAt})
    emit('tool_start',{toolId:tid,name:String(name).slice(0,40),detail,startedAt})
    emit('status','正在调用工具：'+String(name).slice(0,40))
   }else if(u.sessionUpdate==='tool_call_update'&&(u.status==='completed'||u.status==='failed'||u.status==='cancelled')){
    const tid=u.toolCallId
    const st=tid&&toolStarts.get(tid)
    if(st){
     toolStarts.delete(tid)
     emit('tool_end',{toolId:tid,name:st.name,ok:u.status==='completed',durationMs:Math.max(0,Date.now()-st.startedAt)})
    }
    emit('status',u.status==='completed'?'工具执行完成，继续生成…':'工具执行中断')
   }else if(u.sessionUpdate==='plan'){
    emit('status','已更新执行计划')
   }
  }
  let aborted=false
  const onAbort=()=>{
   aborted=true
   try{rpc.notify?.('session/cancel',{sessionId})}catch{}
   rpc.forceClose?.()
  }
  if(signal?.aborted){onAbort();throw fail('aborted')}
  signal?.addEventListener('abort',onAbort,{once:true})
  emit('status','已发送，等待响应…')
  try{
   const r=await rpc.call('session/prompt',{sessionId,prompt:[{type:'text',text}]},1800000)
   if(aborted||r?.stopReason==='cancelled')throw fail('aborted')
   check(r?.stopReason==='end_turn'||r?.stopReason==='max_tokens','failed')
  }catch(e){
   if(aborted)throw fail('aborted')
   throw e
  }finally{
   signal?.removeEventListener('abort',onAbort)
  }
 },dataDir,command)
}

export async function piAbort({cfg,key}){
 const r=await fetch(cfg.url+'/api/agent/'+encodeURIComponent(key),{
  method:'POST',
  headers:cfg.headers,
  body:JSON.stringify({type:'abort'}),
  redirect:'error',
  signal:AbortSignal.timeout(10000)
 })
 return r.ok
}

export async function piTurn({cfg,cwd,key,model,effort,text,signal},emit,bind){
 const headers=cfg.headers
 const post=async(ep,body)=>{
  const r=await fetch(cfg.url+ep,{method:'POST',headers,body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(25000)})
  const data=await r.json().catch(()=>({}))
  if(!r.ok)throw fail(data?.error?.toLowerCase?.().includes('model')?'model':'piUnavailable',data?.error)
  return data
 }
 let provider='',modelId=''
 if(model){
  const idx=model.indexOf('::')
  if(idx>0){provider=model.slice(0,idx);modelId=model.slice(idx+2)}
  else{
   const slash=model.indexOf('/')
   if(slash>0){provider=model.slice(0,slash);modelId=model.slice(slash+1)}
  }
 }
 let sessionId=key
 if(!sessionId){
  emit('status','正在创建 Pi Web 会话…')
  const created=await post('/api/agent/new',{
   cwd,
   type:'ensure_session',
   ...(provider&&modelId?{provider,modelId}:{}),
   ...(effort?{thinkingLevel:effort}:{})
  })
  check(created?.sessionId,'piUnavailable')
  sessionId=created.sessionId
  bind(sessionId)
 }else{
  bind(sessionId)
  if(provider&&modelId){
   emit('status','正在切换模型…')
   await post('/api/agent/'+encodeURIComponent(sessionId),{type:'set_model',provider,modelId})
  }
  if(effort){
   await post('/api/agent/'+encodeURIComponent(sessionId),{type:'set_thinking_level',level:effort})
  }
 }
 // Open SSE stream BEFORE sending prompt so we never miss the first thinking/text delta.
 const ctrl=new AbortController()
 const sseRes=await fetch(cfg.url+'/api/agent/'+encodeURIComponent(sessionId)+'/events',{
  headers:{Authorization:headers.Authorization,Accept:'text/event-stream'},
  redirect:'error',
  signal:ctrl.signal
 })
 check(sseRes.ok&&sseRes.body,'piUnavailable')

 let doneResolve,doneReject,promptSent=false,sawStart=false,finished=false,streamedText=false,streamedThinking=false,aborted=false
 const toolStarts=new Map()
 const done=new Promise((res,rej)=>{doneResolve=res;doneReject=rej})
 const timeout=setTimeout(()=>{if(!finished){finished=true;try{ctrl.abort()}catch{};doneReject(fail('uncertain'))}},1800000)

 const onAbort=()=>{
  if(aborted)return
  aborted=true
  emit('status','正在中止任务…')
  piAbort({cfg,key:sessionId}).catch(()=>{})
  setTimeout(()=>{if(!finished){finished=true;doneReject(fail('aborted'))}},1800).unref()
 }
 if(signal?.aborted){onAbort();throw fail('aborted')}
 signal?.addEventListener('abort',onAbort,{once:true})

 const reader=sseRes.body.getReader()
 const dec=new TextDecoder()
 let buf=''
 ;(async()=>{
  try{
   while(!finished){
    const {value,done:eof}=await reader.read()
    if(eof)break
    buf+=dec.decode(value,{stream:true})
    let nl
    while((nl=buf.indexOf('\n'))!==-1){
     const line=buf.slice(0,nl).trimEnd()
     buf=buf.slice(nl+1)
     if(!line.startsWith('data:'))continue
     let ev
     try{ev=JSON.parse(line.slice(5).trim())}catch{continue}
     if(!promptSent)continue
     if(ev.type==='agent_start'||ev.type==='turn_start'){sawStart=true;emit('status','正在生成…')}
     else if(ev.type==='message_start'&&ev.message?.role==='assistant'){streamedText=false;streamedThinking=false}
     else if(ev.type==='message_update'&&ev.assistantMessageEvent){
      const ae=ev.assistantMessageEvent
      if(ae.type==='thinking_delta'&&ae.delta){
       if(!sawStart)sawStart=true
       if(!streamedThinking){streamedThinking=true;emit('status','思考中…')}
       emit('thinking',ae.delta)
      }else if(ae.type==='text_delta'&&ae.delta){
       if(!sawStart)sawStart=true
       streamedText=true
       emit('delta',ae.delta)
      }
     }else if(ev.type==='message_end'&&ev.message?.role==='assistant'){
      if(ev.message.errorMessage){
       finished=true;doneReject(fail(aborted?'aborted':'piUnavailable',ev.message.errorMessage));break
      }
      if(Array.isArray(ev.message.content)){
       if(!streamedThinking){
        const th=ev.message.content.filter(c=>c.type==='thinking'&&c.thinking).map(c=>c.thinking).join('\n\n')
        if(th){streamedThinking=true;emit('thinking',th)}
       }
       if(!streamedText){
        const tx=ev.message.content.filter(c=>c.type==='text'&&c.text).map(c=>c.text).join('\n')
        if(tx){streamedText=true;emit('delta',tx)}
       }
      }
     }else if(ev.type==='tool_execution_start'){
      const tid=ev.toolCallId||('p_'+Date.now())
      const name=String(ev.toolName||'tool').slice(0,40)
      const detail=summarizeToolArgs(name,ev.args||ev.input)
      const startedAt=Date.now()-(Number(ev.elapsedMs)||0)
      toolStarts.set(tid,{name,startedAt})
      emit('tool_start',{toolId:tid,name,detail,startedAt})
      emit('status','正在运行工具：'+name)
     }else if(ev.type==='tool_execution_end'){
      const tid=ev.toolCallId
      const st=tid&&toolStarts.get(tid)
      const name=st?.name||String(ev.toolName||'tool').slice(0,40)
      const durationMs=st?Math.max(0,Date.now()-st.startedAt):(Number(ev.durationMs)||0)
      if(tid)toolStarts.delete(tid)
      emit('tool_end',{toolId:tid||('p_'+Date.now()),name,ok:!ev.isError,durationMs})
      emit('status',ev.isError?'工具报错，继续处理…':'工具执行完成，继续生成…')
     }else if(ev.type==='agent_end'||ev.type==='agent_settled'){
      if(sawStart||aborted){finished=true;if(aborted)doneReject(fail('aborted'));else doneResolve();break}
     }else if(ev.type==='startup_error'||ev.type==='error'){
      finished=true;doneReject(fail(aborted?'aborted':'piUnavailable',ev.errorMessage||ev.error));break
     }
    }
   }
   if(!finished){finished=true;if(aborted)doneReject(fail('aborted'));else doneResolve()}
  }catch(e){
   if(!finished){finished=true;doneReject(aborted?fail('aborted'):e?.name==='AbortError'?fail('uncertain'):e)}
  }
 })()

 try{
  emit('status','已发送，等待响应…')
  promptSent=true
  const res=await post('/api/agent/'+encodeURIComponent(sessionId),{type:'prompt',message:text})
  if(res?.accepted===false)throw fail('busy')
  await done
 }finally{
  clearTimeout(timeout)
  signal?.removeEventListener('abort',onAbort)
  const wasFinished=finished
  finished=true
  await reader.cancel().catch(()=>{})
  if(!wasFinished)try{ctrl.abort()}catch{}
 }
}


// === PLUGGABLE HARNESS DRIVERS (v0.5.0) ===

export async function opencodeModels(cmdOverride=''){
 const resolved=resolveCommand(cmdOverride||'opencode')||'opencode'
 const {exec,prefix}=unwrapShim(resolved)
 const {stdout}=await promisify(execFile)(exec,[...prefix,'models'],{encoding:'utf8',env:clientEnv(false),windowsHide:true,timeout:15000,maxBuffer:4e6})
 const out=[]
 const seen=new Set()
 for(const raw of stdout.split(/\r?\n/)){
  const id=raw.trim()
  if(!id||!id.includes('/')||seen.has(id)||/\s/.test(id))continue
  seen.add(id)
  const slash=id.indexOf('/')
  out.push({id,name:id.slice(slash+1),subtitle:id.slice(0,slash),levels:[],defaultLevel:'',default:out.length===0})
 }
 check(out.length,'model')
 return out
}

export async function claudeModels(){
 const levels=['low','medium','high','xhigh','max']
 return [
  {id:'sonnet',name:'Claude Sonnet',subtitle:'均衡推荐',levels,defaultLevel:'high',default:true},
  {id:'opus',name:'Claude Opus',subtitle:'深度推理',levels,defaultLevel:'high',default:false},
  {id:'haiku',name:'Claude Haiku',subtitle:'快速轻量',levels,defaultLevel:'low',default:false}
 ]
}

export async function customModels(harness){
 if(harness.protocol==='opencode')return opencodeModels(harness.command)
 if(harness.protocol==='claude'||harness.protocol==='claude-stream'){
  return harness.models?.length?harness.models:claudeModels()
 }
 if(harness.models?.length)return harness.models
 if(harness.modelsCmd?.length){
  const resolved=resolveCommand(harness.command)||harness.command
  const {exec,prefix}=unwrapShim(resolved)
  const {stdout}=await promisify(execFile)(exec,[...prefix,...harness.modelsCmd],{encoding:'utf8',env:clientEnv(!!harness.useProxy),windowsHide:true,timeout:15000,maxBuffer:4e6})
  const out=[]
  const seen=new Set()
  for(const raw of stdout.split(/\r?\n/)){
   const id=raw.trim().split(/\s+/)[0]
   if(!id||seen.has(id)||id.length>120)continue
   seen.add(id)
   out.push({id,name:id,subtitle:harness.name,levels:[],defaultLevel:'',default:out.length===0})
  }
  check(out.length,'model')
  return out
 }
 throw fail('model')
}

export async function genericAcpTurn({command,args=['acp'],useProxy=false,label='ACP',cwd,key,model,effort,text,signal},emit,bind){
 const child=spawnCli(command,args,{cwd,useProxy})
 const pending=new Map()
 let seq=0,ended=false,stderrBuf='',aborted=false
 child.stderr?.on('data',d=>{if(stderrBuf.length<2000)stderrBuf+=d.toString('utf8')})
 const write=d=>{if(!ended)try{child.stdin.write(JSON.stringify({jsonrpc:'2.0',...d})+'\n')}catch{}}
 const rpc={
  onEvent:()=>{},
  notify(method,params){write({method,params})},
  call(method,params,timeout=30000){
   if(ended)return Promise.reject(fail('protocol',stderrBuf))
   return new Promise((resolve,reject)=>{
    const id=++seq
    const timer=setTimeout(()=>{pending.delete(id);reject(fail('uncertain'))},timeout)
    pending.set(id,r=>{
     clearTimeout(timer)
     if(r.error)reject(classifyError(r.error,method))
     else resolve(r.result)
    })
    write({id,method,params})
   })
  }
 }
 const close=()=>{
  if(ended)return
  ended=true
  for(const cb of pending.values())cb({error:{message:stderrBuf||'closed'}})
  pending.clear()
 }
 child.on('error',close);child.on('exit',close);child.stdin.on('error',close)
 const lines=createInterface({input:child.stdout,crlfDelay:Infinity})
 lines.on('line',line=>{
  let r
  try{r=JSON.parse(line)}catch{return}
  if(!r||typeof r!=='object')return
  if(!r.method){
   const cb=pending.get(r.id);pending.delete(r.id);cb?.(r);return
  }
  if(r.id!=null){
   if(r.method==='session/request_permission')write({id:r.id,result:{outcome:{outcome:'cancelled'}}})
   else write({id:r.id,error:{code:-32601,message:'Unsupported client request'}})
   rpc.onEvent('approval',{});return
  }
  rpc.onEvent(r.method,r.params||{})
 })

 let boundSession=''
 const onAbort=()=>{
  aborted=true
  if(boundSession)try{rpc.notify('session/cancel',{sessionId:boundSession})}catch{}
  killTree(child)
 }
 if(signal?.aborted){onAbort();throw fail('aborted')}
 signal?.addEventListener('abort',onAbort,{once:true})

 try{
  emit('status',`正在连接 ${label}…`)
  await rpc.call('initialize',{protocolVersion:1,clientCapabilities:{},clientInfo})
  let init
  if(key){
   try{
    init=await rpc.call('session/load',{cwd,mcpServers:[],sessionId:key})
   }catch(e){
    if(aborted)throw fail('aborted')
    throw fail('unsupported',e.detail||e.message)
   }
  }else{
   init=await rpc.call('session/new',{cwd,mcpServers:[]})
  }
  const sessionId=key||init?.sessionId
  check(sessionId,'protocol')
  boundSession=sessionId
  if(model){
   const avail=init?.models?.availableModels||[]
   const target=avail.find(m=>m.modelId===model)?.modelId||model
   try{await rpc.call('session/set_model',{sessionId,modelId:target})}catch{}
  }
  if(effort&&init?.configOptions?.some(c=>c.id==='thought_level'||c.id==='reasoning_effort')){
   const cid=init.configOptions.find(c=>c.id==='thought_level'||c.id==='reasoning_effort').id
   try{await rpc.call('session/set_config_option',{sessionId,configId:cid,value:effort})}catch{}
  }
  bind(sessionId)

  let thoughtSeen=false
  const toolStarts=new Map()
  rpc.onEvent=(method,p)=>{
   if(method==='approval'){emit('status','需要电脑端审批，已自动拒绝授权');return}
   if(method!=='session/update'||(p.sessionId&&p.sessionId!==sessionId))return
   const u=p.update||{}
   if(u.sessionUpdate==='agent_message_chunk'&&u.content?.type==='text'&&u.content.text){
    emit('delta',u.content.text)
   }else if(u.sessionUpdate==='agent_thought_chunk'){
    if(!thoughtSeen){thoughtSeen=true;emit('status','思考中…')}
    if(u.content?.type==='text'&&u.content.text)emit('thinking',u.content.text)
   }else if(u.sessionUpdate==='tool_call'){
    const tid=u.toolCallId||('acp_'+Date.now())
    const name=String(u.title||u.name||u.kind||'tool').slice(0,40)
    const detail=summarizeToolArgs(name,u.rawInput||u.input||u.locations?.[0]?.path)
    const startedAt=Date.now()
    toolStarts.set(tid,{name,startedAt})
    emit('tool_start',{toolId:tid,name,detail,startedAt})
    emit('status','正在调用工具：'+name)
   }else if(u.sessionUpdate==='tool_call_update'&&(u.status==='completed'||u.status==='failed'||u.status==='cancelled')){
    const tid=u.toolCallId
    const st=tid&&toolStarts.get(tid)
    if(st){
     toolStarts.delete(tid)
     emit('tool_end',{toolId:tid,name:st.name,ok:u.status==='completed',durationMs:Math.max(0,Date.now()-st.startedAt)})
    }
    emit('status',u.status==='completed'?'工具执行完成，继续生成…':'工具执行中断')
   }else if(u.sessionUpdate==='plan'){
    emit('status','已更新执行计划')
   }
  }
  emit('status','已发送，等待响应…')
  const r=await rpc.call('session/prompt',{sessionId,prompt:[{type:'text',text}]},1800000)
  if(aborted||r?.stopReason==='cancelled')throw fail('aborted')
  if(r?.stopReason&&!['end_turn','max_tokens'].includes(r.stopReason))throw fail('failed')
 }catch(e){
  if(aborted)throw fail('aborted')
  throw e
 }finally{
  signal?.removeEventListener('abort',onAbort)
  rpc.onEvent=()=>{}
  try{child.stdin.end()}catch{}
  const timer=setTimeout(()=>killTree(child),2500)
  timer.unref()
 }
}

export async function claudeTurn({command='claude',args=[],useProxy=true,cwd,key,model,effort,text,signal},emit,bind){
 const cliArgs=[...args,'-p','--output-format','stream-json','--verbose','--include-partial-messages']
 if(key)cliArgs.push('--resume',key)
 if(model)cliArgs.push('--model',model)
 if(effort)cliArgs.push('--effort',effort)
 const child=spawnCli(command,cliArgs,{cwd,useProxy})
 let aborted=false,stderrBuf='',bound=false,streamedText=false,streamedThink=false,resultErr='',finalText=''
 const toolStarts=new Map()
 const emitBind=id=>{if(id&&!bound){bound=true;bind(id)}}
 if(key)emitBind(key)

 const onAbort=()=>{aborted=true;killTree(child)}
 if(signal?.aborted){onAbort();throw fail('aborted')}
 signal?.addEventListener('abort',onAbort,{once:true})
 child.stderr?.on('data',d=>{if(stderrBuf.length<2000)stderrBuf+=d.toString('utf8')})

 emit('status',key?'正在连接 Claude Code 会话…':'正在启动 Claude Code…')
 try{child.stdin.write(text,'utf8');child.stdin.end()}catch{}

 const lines=createInterface({input:child.stdout,crlfDelay:Infinity})
 lines.on('line',line=>{
  if(!line.trim())return
  let ev
  try{ev=JSON.parse(line)}catch{return}
  if(ev.session_id)emitBind(ev.session_id)
  if(ev.type==='stream_event'&&ev.event){
   const e=ev.event
   if(e.type==='content_block_start'&&e.content_block?.type==='tool_use'){
    const tid=e.content_block.id||('cc_'+Date.now())
    const name=String(e.content_block.name||'tool').slice(0,40)
    const detail=summarizeToolArgs(name,e.content_block.input)
    const startedAt=Date.now()
    toolStarts.set(tid,{name,startedAt})
    emit('tool_start',{toolId:tid,name,detail,startedAt})
    emit('status','正在运行工具：'+name)
   }else if(e.type==='content_block_delta'&&e.delta){
    if(e.delta.type==='thinking_delta'&&e.delta.thinking){
     if(!streamedThink){streamedThink=true;emit('status','思考中…')}
     emit('thinking',e.delta.thinking)
    }else if(e.delta.type==='text_delta'&&e.delta.text){
     streamedText=true
     emit('delta',e.delta.text)
    }
   }
  }else if(ev.type==='assistant'&&Array.isArray(ev.message?.content)){
   for(const blk of ev.message.content){
    if(blk.type==='tool_use'){
     const tid=blk.id||('cc_'+Date.now())
     if(!toolStarts.has(tid)){
      const name=String(blk.name||'tool').slice(0,40)
      const detail=summarizeToolArgs(name,blk.input)
      const startedAt=Date.now()
      toolStarts.set(tid,{name,startedAt})
      emit('tool_start',{toolId:tid,name,detail,startedAt})
      emit('status','正在运行工具：'+name)
     }
    }else if(blk.type==='thinking'&&blk.thinking&&!streamedThink){
     streamedThink=true;emit('thinking',blk.thinking)
    }else if(blk.type==='text'&&blk.text&&!streamedText){
     streamedText=true;emit('delta',blk.text)
    }
   }
  }else if(ev.type==='user'&&Array.isArray(ev.message?.content)){
   for(const blk of ev.message.content){
    if(blk.type==='tool_result'&&blk.tool_use_id){
     const st=toolStarts.get(blk.tool_use_id)
     if(st){
      toolStarts.delete(blk.tool_use_id)
      emit('tool_end',{toolId:blk.tool_use_id,name:st.name,ok:!blk.is_error,durationMs:Math.max(0,Date.now()-st.startedAt)})
      emit('status',blk.is_error?'工具报错，继续处理…':'工具执行完成，继续生成…')
     }
    }
   }
  }else if(ev.type==='result'){
   if(ev.is_error)resultErr=String(ev.result||ev.error||'failed')
   else if(typeof ev.result==='string'&&ev.result)finalText=ev.result
  }
 })

 const code=await new Promise((resolve,reject)=>{
  child.on('error',reject)
  child.on('close',c=>resolve(c))
 }).finally(()=>signal?.removeEventListener('abort',onAbort))

 if(aborted)throw fail('aborted')
 if(!bound)emitBind('cc-'+randomUUID().slice(0,12))
 if(resultErr){
  const low=resultErr.toLowerCase()
  throw fail(low.includes('limit')||low.includes('quota')||low.includes('429')?'quota':'failed',resultErr)
 }
 if(!streamedText&&finalText)emit('delta',finalText)
 if(code!==0&&!streamedText&&!finalText){
  const low=stderrBuf.toLowerCase()
  throw fail(low.includes('limit')||low.includes('quota')||low.includes('429')?'quota':'failed',stderrBuf.trim().slice(0,220))
 }
}

export async function dshTurn({command='dsh',args=['--profile','headless'],useProxy=false,cwd,key,text,signal},emit,bind){
 const cliArgs=[...args,'--json']
 if(key)cliArgs.push('--session-id',key)
 cliArgs.push('-')
 const child=spawnCli(command,cliArgs,{cwd,useProxy})
 let aborted=false,stderrBuf='',bound=false,streamedText=false,streamedThink=false,finalText='',errText=''
 const toolStarts=new Map()
 const emitBind=id=>{if(id&&!bound){bound=true;bind(id)}}
 if(key)emitBind(key)

 const onAbort=()=>{aborted=true;killTree(child)}
 if(signal?.aborted){onAbort();throw fail('aborted')}
 signal?.addEventListener('abort',onAbort,{once:true})
 child.stderr?.on('data',d=>{if(stderrBuf.length<2000)stderrBuf+=d.toString('utf8')})

 emit('status',key?'正在连接 DeepSeek Harness 会话…':'正在启动 DeepSeek Harness…')
 try{child.stdin.write(text,'utf8');child.stdin.end()}catch{}

 const lines=createInterface({input:child.stdout,crlfDelay:Infinity})
 lines.on('line',line=>{
  if(!line.trim())return
  let ev
  try{ev=JSON.parse(line)}catch{
   streamedText=true;emit('delta',line+'\n');return
  }
  const sid=ev.sessionId||ev.session_id||ev.session?.id||ev.data?.sessionId
  if(typeof sid==='string'&&sid)emitBind(sid)
  const tp=String(ev.type||ev.event||'').toLowerCase()
  if(tp.includes('error')&&!tp.includes('tool')){
   errText=String(ev.message||ev.error?.message||ev.error||'')
   return
  }
  if(tp.includes('think')||tp.includes('reason')){
   const chunk=ev.delta||ev.text||ev.thinking||ev.content||''
   if(typeof chunk==='string'&&chunk){
    if(!streamedThink){streamedThink=true;emit('status','思考中…')}
    emit('thinking',chunk)
   }
   return
  }
  if(tp.includes('tool')&&(tp.includes('start')||tp.includes('call')||tp.includes('begin'))&&!tp.includes('end')&&!tp.includes('result')){
   const tid=ev.toolCallId||ev.callId||ev.id||('dsh_'+Date.now())
   const name=String(ev.toolName||ev.name||ev.tool||'tool').slice(0,40)
   const detail=summarizeToolArgs(name,ev.args||ev.arguments||ev.input)
   const startedAt=Date.now()
   toolStarts.set(tid,{name,startedAt})
   emit('tool_start',{toolId:tid,name,detail,startedAt})
   emit('status','正在运行工具：'+name)
   return
  }
  if(tp.includes('tool')&&(tp.includes('end')||tp.includes('result')||tp.includes('complete')||tp.includes('done'))){
   const tid=ev.toolCallId||ev.callId||ev.id
   const st=tid&&toolStarts.get(tid)
   const name=st?.name||String(ev.toolName||ev.name||ev.tool||'tool').slice(0,40)
   if(tid)toolStarts.delete(tid)
   emit('tool_end',{toolId:tid||('dsh_'+Date.now()),name,ok:!ev.isError&&!ev.error,durationMs:st?Math.max(0,Date.now()-st.startedAt):(Number(ev.durationMs)||0)})
   emit('status','工具执行完成，继续生成…')
   return
  }
  if(typeof ev.delta==='string'&&ev.delta){
   streamedText=true;emit('delta',ev.delta)
  }else if((tp.includes('text')||tp.includes('delta')||tp.includes('chunk'))&&typeof ev.text==='string'&&ev.text){
   streamedText=true;emit('delta',ev.text)
  }else if(tp.includes('result')||tp.includes('final')||tp.includes('complete')||tp.includes('done')||tp.includes('message')){
   const tx=typeof ev.result==='string'?ev.result:typeof ev.text==='string'?ev.text:typeof ev.content==='string'?ev.content:typeof ev.message==='string'?ev.message:''
   if(tx)finalText=tx
  }
 })

 const code=await new Promise((resolve,reject)=>{
  child.on('error',reject)
  child.on('close',c=>resolve(c))
 }).finally(()=>signal?.removeEventListener('abort',onAbort))

 if(aborted)throw fail('aborted')
 if(!bound)emitBind('dsh-'+randomUUID().slice(0,12))
 if(errText)throw fail('failed',errText.slice(0,220))
 if(!streamedText&&finalText)emit('delta',finalText)
 if(code!==0&&!streamedText&&!finalText){
  throw fail('failed',stderrBuf.trim().slice(0,220))
 }
}

export async function genericCliTurn({harness,cwd,key,model,effort,text,signal},emit,bind){
 const rawArgs=[...(harness.args||[])]
 if(key&&harness.resumeFlag)rawArgs.push(harness.resumeFlag,key)
 if(model&&harness.modelFlag)rawArgs.push(harness.modelFlag,model)
 if(effort&&harness.effortFlag)rawArgs.push(harness.effortFlag,effort)
 let usedPlaceholder=false
 const cliArgs=rawArgs.map(a=>{
  if(a==='{prompt}'){usedPlaceholder=true;return text}
  if(a.includes('{prompt}')){usedPlaceholder=true;return a.replaceAll('{prompt}',text)}
  return a
 })
 const useStdin=harness.promptMode==='stdin'&&!usedPlaceholder
 if(!useStdin&&!usedPlaceholder)cliArgs.push(text)

 const sid=key||(`${harness.id.toLowerCase()}-${randomUUID().slice(0,12)}`)
 let bound=false
 const emitBind=id=>{if(id&&!bound){bound=true;bind(id)}}
 if(key)emitBind(key)

 const child=spawnCli(harness.command,cliArgs,{cwd,useProxy:!!harness.useProxy})
 let aborted=false,stderrBuf='',gotAny=false
 const onAbort=()=>{aborted=true;killTree(child)}
 if(signal?.aborted){onAbort();throw fail('aborted')}
 signal?.addEventListener('abort',onAbort,{once:true})
 child.stderr?.on('data',d=>{if(stderrBuf.length<2000)stderrBuf+=d.toString('utf8')})

 emit('status',`正在运行 ${harness.name}…`)
 if(useStdin){try{child.stdin.write(text,'utf8');child.stdin.end()}catch{}}
 else{try{child.stdin.end()}catch{}}

 let buf=''
 child.stdout?.on('data',chunk=>{
  const s=chunk.toString('utf8')
  buf+=s
  // Emit line-by-line when newlines arrive, or stream immediately for non-JSON output
  let nl
  while((nl=buf.indexOf('\n'))!==-1){
   const line=buf.slice(0,nl)
   buf=buf.slice(nl+1)
   const trimmed=line.trim()
   if(trimmed.startsWith('{')&&trimmed.endsWith('}')){
    try{
     const ev=JSON.parse(trimmed)
     const esid=ev.session_id||ev.sessionId
     if(typeof esid==='string'&&esid)emitBind(esid)
     if(typeof ev.thinking==='string'&&ev.thinking){emit('thinking',ev.thinking);continue}
     if(typeof ev.delta==='string'&&ev.delta){gotAny=true;emit('delta',ev.delta);continue}
     if(typeof ev.text==='string'&&ev.text){gotAny=true;emit('delta',ev.text);continue}
     if(typeof ev.result==='string'&&ev.result){gotAny=true;emit('delta',ev.result);continue}
    }catch{}
   }
   gotAny=true
   emit('delta',line+'\n')
  }
 })

 const code=await new Promise((resolve,reject)=>{
  child.on('error',reject)
  child.on('close',c=>resolve(c))
 }).finally(()=>signal?.removeEventListener('abort',onAbort))

 if(buf){gotAny=true;emit('delta',buf)}
 if(aborted)throw fail('aborted')
 emitBind(sid)
 if(code!==0&&!gotAny){
  throw fail('failed',stderrBuf.trim().slice(0,220))
 }
}
