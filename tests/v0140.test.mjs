import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import path from 'node:path'
import {tmpdir} from 'node:os'
import {setTimeout as delay} from 'node:timers/promises'
import {makeCore,save} from '../desktop/hub.mjs'
import {digest} from '../desktop/history.mjs'
import board from '../android/assets/task-sync-state.js'

test('board scopes approvals by device, preserves unrelated external rows and honors search',()=>{
 const devices=['a','b'].map(host=>({host,name:host,taskSync:{
  tasks:[{taskId:'same',status:'running',title:'Hello '+host},{taskId:'end',status:'failed'}],
  interactions:host==='a'?[{taskId:'same',status:'pending',title:'Approval'}]:[],
  externalBusy:[{title:'Other app'}]
 }}))
 devices[1].taskSync.tasks.push({status:'waiting_input',taskId:'extra'})
 const groups=board.groupTasksForView({devices,localVerifyOps:[{host:'a'}]})
 const {counts,view}=board.projectBoard(groups,{status:'running'})
 assert.deepEqual(counts,{pending:2,running:3,verify:1,done:2})
 assert.deepEqual(view.runningList.map(r=>r.d.host),['b'])
 assert.equal(board.projectBoard(groups,{scope:'mine'}).counts.running,1)
 assert.equal(board.projectBoard(groups,{query:'HELLO A'}).view.pendingList.length,1)
 assert.equal(board.projectBoard(groups,{query:'approval'}).view.runningList[0].d.host,'a')
 assert.equal(groups.runningList.length,3)
})

test('task metrics are opt-in, scoped, transient and reset on tools', {timeout:12000},async t=>{
 const dir=mkdtempSync(path.join(tmpdir(),'ah140-'))
 const access=digest('test'),hash=digest(access)
 const setPair=pairId=>save(path.join(dir,'paired.json'),{pairId,hash,mode:'tunnel',peer:'tunnel',control:true,allowedProjects:['p1']})
 setPair('pairA')
 const row={id:'t1',kind:'Codex',title:'local',key:'k1',direct:true,projectId:'p1',workspace:'allowed'}
 let release,emit
 const hold=new Promise(r=>release=r)
 const adapter={
  index:async()=>({fail:[],capabilities:['Codex'],rows:[row,{...row,id:'yes',busy:true},{...row,id:'no',busy:true,projectId:'p2',workspace:'private'}]}),
  history:async()=>({revision:'v1',busy:false,direct:true,messages:[]}),
  runTurn:async(args,fn,bound)=>{emit=fn;bound(row);emit('delta','a');await hold}
 }
 const core=makeCore({dir,adapter}),srv=core.createServer({tunnel:true})
 await new Promise(ok=>srv.listen(0,'127.0.0.1',ok))
 t.after(async()=>{release();await delay(40);srv.closeAllConnections();srv.close();core.close()})
 async function post(route,body={}){
  const res=await fetch('http://127.0.0.1:'+srv.address().port+'/'+route,{method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},body:JSON.stringify(body)})
  assert.equal(res.status,200,route)
  return route==='tasks/events'?res:res.json()
 }
 const {runId}=await post('send',{id:'t1',revision:'v1',text:'test',clientRequestId:'board_1234567890'})
 await delay(560)
 emit('delta','test private data')
 const snapshot=await post('tasks/snapshot')
 assert.deepEqual(snapshot.externalBusy.map(r=>r.threadId),['yes'])
 const external=await post('tasks/snapshot',{externalOnly:true})
 assert.deepEqual(external.externalBusy,snapshot.externalBusy)
 assert.equal(external.tasks,undefined)
 assert.equal(external.pairId,snapshot.pairId)
 const {generation,pairId,cursor}=snapshot
 const listen=async liveMetrics=>{
  const r=await post('tasks/events',{generation,afterCursor:cursor,liveMetrics})
  const events=[]
  const done=(async()=>{
   let s=''
   for await(const chunk of r.body.pipeThrough(new TextDecoderStream())){
    s+=chunk
    const lines=s.split('\n')
    s=lines.pop()
    for(const line of lines)if(line.startsWith('data: '))events.push(JSON.parse(line.slice(6)))
   }
  })().catch(()=>{})
  return {events,done}
 }
 const legacy=await listen(false),live=await listen(true)
 const wait=async cond=>{for(let i=0;i<100&&!cond();i++)await delay(30);assert.ok(cond())}
 const samples=()=>live.events.filter(e=>e.type==='task_metrics')
 await wait(()=>samples().length)
 const ev=samples()[0]
 assert.equal(ev.pairId,pairId)
 assert.equal(ev.generation,generation)
 assert.ok(!('cursor' in ev))
 assert.deepEqual(Object.keys(ev.samples[0]).sort(),['elapsedMs','taskId','tps'])
 assert.equal(ev.samples[0].taskId,runId)
 assert.ok(ev.samples[0].tps>0&&ev.samples[0].elapsedMs>=500)
 assert.equal((await post('tasks/snapshot')).cursor,cursor)
 emit('tool_start',{id:'tool',name:'test'})
 await wait(()=>samples().at(-1).samples[0].tps===0)
 assert.ok(!legacy.events.some(e=>e.type==='task_metrics'))
 const before=samples().length
 setPair('pairB')
 await live.done
 assert.equal(samples().length,before)
})
