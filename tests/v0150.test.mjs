import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {makeCore,save} from '../desktop/hub.mjs'
import {parseCodexLines,digest} from '../desktop/history.mjs'
import {measureRun,runStore,summarize} from '../desktop/runtime-stats.mjs'
import {codexLastUsage} from '../desktop/direct.mjs'
import {outputMeter} from '../desktop/output-meter.mjs'

test('0.15 Codex counts are per invocation, bound to a turn and never taken from session totals',()=>{
 const p={turnId:'A',tokenUsage:{last:{inputTokens:5,outputTokens:9,totalTokens:14},total:{inputTokens:5000},modelContextWindow:900}}
 assert.equal(codexLastUsage(p,'B'),null)
 assert.equal(codexLastUsage(p,''),null)
 assert.deepEqual(codexLastUsage(p,'A'),{lastCall:true,input:5,output:9,contextTokens:14,contextWindow:900})
})

test('0.15 statistics isolate first text, weighted speed, usage gaps and distinct tool calls',()=>{
 let time=0
 const meter=outputMeter(()=>{},()=>time),stats=measureRun({meter,now:()=>time})
 stats.record('parameters',{model:'requested',confirmed:false})
 assert.equal(stats.read().model,'')
 stats.record('thinking','hello')
 meter.add('中文')
 time+=500
 meter.add('一二三四五')
 meter.reset()
 stats.record('tool_start',{toolId:'t1'})
 stats.record('tool_start',{toolId:'t1'})
 time+=30000
 stats.record('delta','hi')
 meter.add('hi')
 time+=1500
 meter.add('一二三')
 stats.record('delta','text')
 stats.record('usage',{provider:'a',model:'c',invocation:true,input:10,output:3,contextWindow:8000,contextTokens:145})
 stats.record('usage',{invocation:true,input:8,output:0,contextTokens:168})
 const r=stats.read()
 assert.equal(r.firstMs,30500)
 assert.equal(r.tools,1)
 assert.equal(r.avgTps,4)
 assert.equal(r.estimatedTokens,11)
 assert.equal(r.input,18)
 assert.equal(r.output,3)
 assert.equal(r.contextTokens,168)
 assert.equal(r.contextWindow,8000)
 meter.reset()
 assert.equal(stats.read().avgTps,4)
 stats.record('usage',{invocation:true})
 assert.equal(stats.read().input,null)
 assert.equal(stats.read().output,null)
 stats.record('usage',{model:'different',contextTokens:2100})
 assert.equal(stats.read().contextWindow,null)
 stats.record('usage',{lastCall:true,input:100,output:7,contextTokens:107})
 stats.record('usage',{lastCall:true,input:100,output:7,contextTokens:107})
 assert.equal(stats.read().input,100)
 assert.equal(stats.read().output,7)
 assert.equal(stats.read().lastCall,true)
})

test('0.15 pair, project, time and thread boundaries survive restart with capped, redacted storage',()=>{
 const db=new DatabaseSync(':memory:')
 const store=runStore(db)
 const write=(id,patch={})=>store.save({id,pairId:'a',threadId:'first',statsProject:'ok',kind:'Pi',status:'done',finishedAt:Date.now(),
  metrics:measureRun({meter:outputMeter(()=>{})}),text:'NOT_STORED',...patch})
 write('old',{finishedAt:Date.now()-10*86400000})
 write('x')
 write('x')
 write('b',{pairId:'b'})
 write('y',{threadId:'second',statsProject:'out'})
 const after=runStore(db)
 const report=(d,b)=>after.report({pairId:'a',...d},b||{},new Map())
 assert.equal(report({},{}).count,2)
 assert.equal(report({allowedProjects:['ok']}).count,1)
 assert.equal(report({},{days:30,threadId:'first'}).count,2)
 assert.equal(report({},{threadId:'second'}).count,1)
 assert.ok(!JSON.stringify(db.prepare('SELECT * FROM run_stats').all()).includes('NOT_STORED'))
 for(let i=0;i<1001;i++)write('extra'+i)
 assert.equal(db.prepare('SELECT count(*) AS n FROM run_stats').get().n,1000)
 db.close()
})

test('0.15 medians skip failed, missing and aborted measurements and distinguish providers',()=>{
 const sample={provider:'1',kind:'Pi',model:'x',status:'done',elapsedMs:10,firstMs:0,avgTps:10}
 const [g]=summarize([sample,{...sample,avgTps:null},{...sample,avgTps:20},{...sample,status:'error',avgTps:500},{...sample,status:'aborted'},{...sample,provider:'2'}])
 assert.equal(g.total,5)
 assert.equal(g.success,3)
 assert.equal(g.firstMs,0)
 assert.equal(g.avgTps,15)
 assert.equal(g.measured,2)
 const payload={type:'event_msg',payload:{type:'token_count',info:{last_token_usage:{total_tokens:850},model_context_window:1000}}}
 assert.equal(parseCodexLines([JSON.stringify(payload)]).sessionInfo.contextTokens,850)
 assert.equal(parseCodexLines([JSON.stringify(payload),JSON.stringify({type:'event_msg',payload:{type:'context_compacted'}})]).sessionInfo,undefined)
})

test('0.15 real send, current and historical statistics, no prompt data, no accidental retransmission',async t=>{
 const dir=mkdtempSync(path.join(tmpdir(),'ah150-'))
 const access=digest('test'),hash=digest(access)
 save(path.join(dir,'paired.json'),{pairId:'pairA',hash,mode:'tunnel',peer:'tunnel',control:true,allowedProjects:['r1']})
 const row={id:'t1',rootId:'r1',kind:'Codex',title:'local',key:'k1',direct:true,projectId:'p1',workspace:'allowed'}
 let release,count=0
 const hold=new Promise(r=>release=r)
 const adapter={index:async()=>({fail:[],capabilities:['Codex'],rows:[row]}),
  history:async()=>({revision:'v1',busy:false,direct:true,messages:[]}),
  runTurn:async(args,emit,bound)=>{
   count++;bound(row)
   emit('parameters',{model:'small',confirmed:true})
   emit('delta','private-answer')
   emit('usage',{invocation:true,input:99,output:15,provider:'local'})
   await hold
  }}
 const core=makeCore({dir,adapter}),srv=core.createServer({tunnel:true})
 await new Promise(ok=>srv.listen(0,'127.0.0.1',ok))
 t.after(async()=>{release();srv.closeAllConnections();srv.close();core.close()})
 async function post(route,body={}){
  const res=await fetch('http://127.0.0.1:'+srv.address().port+'/'+route,{method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},body:JSON.stringify(body)})
  assert.equal(res.status,200,route)
  return res.json()
 }
 const body={id:'t1',revision:'v1',text:'private-request',clientRequestId:'stats_1234567890'}
 assert.equal((await post('list')).features.runStats,true)
 const {runId}=await post('send',body)
 const stream=await fetch('http://127.0.0.1:'+srv.address().port+'/stream',{method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},body:JSON.stringify({runId})})
 const reader=stream.body.getReader()
 let first=''
 const decoder=new TextDecoder()
 while(!first.includes('data: ')||!first.split('data: ')[1].includes('\n')){
  const {done,value}=await reader.read()
  assert.ok(!done)
  first+=decoder.decode(value,{stream:true})
 }
 assert.match(first,/"progress":/)
 await reader.cancel()
 assert.equal((await post('stats')).current[0].input,99)
 assert.equal((await post('stats',{threadId:'other'})).current.length,0)
 release()
 await delay(50)
 await post('send',body)
 const report=await post('stats',{threadId:'t1'})
 assert.equal(report.count,1)
 assert.equal(count,1)
 assert.equal(report.recent[0].output,15)
 assert.equal(report.groups[0].model,'small')
 assert.ok(!JSON.stringify(report).includes('private-'))
 save(path.join(dir,'paired.json'),{pairId:'pairA',hash,mode:'tunnel',peer:'tunnel',control:true,allowedProjects:['unrelated']})
 assert.equal((await post('stats',{threadId:'t1'})).count,0)
})
