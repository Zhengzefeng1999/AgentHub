import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import path from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {makeCore,save} from '../desktop/hub.mjs'
import {digest,parsePiContextMessages} from '../desktop/history.mjs'
import {bindPiQueue} from '../desktop/pi-followup.mjs'

async function fixture(t){
 const dir=mkdtempSync(path.join(tmpdir(),'ah130-'))
 const key='session-A',id=digest('Pi|'+key)
 const access=digest('synthetic'),hash=digest(access)
 const pair=(extra={})=>save(path.join(dir,'paired.json'),{pairId:hash.slice(0,16),hash,mode:'tunnel',peer:'tunnel',control:true,...extra})
 pair()
 const adapter={index:async()=>({rows:[{id,key,kind:'Pi',projectId:'project-A'}],fail:[]})}
 let core,srv,base
 const boot=async()=>{
  if(core){srv.closeAllConnections();srv.close();core.close()}
  core=makeCore({dir,adapter})
  srv=core.createServer({tunnel:true})
  await new Promise(ok=>srv.listen(0,'127.0.0.1',ok))
  base='http://127.0.0.1:'+srv.address().port
 }
 await boot()
 const handlers={},branch=[]
 bindPiQueue({on:(k,f)=>handlers[k]=f},dir)
 const fire=(k,extra={})=>handlers[k]({entries:[],outcome:'completed',...extra},{isIdle:()=>false,abort:()=>handlers.agent_settled({aborted:true}),sessionManager:{getSessionId:()=>key,getBranch:()=>branch}})
 const req=async(route,body,status=200)=>{
  const r=await fetch(base+'/'+route,{method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},body:JSON.stringify(body)})
  const value=await r.json()
  assert.equal(r.status,status,route+' '+value.error)
  return value
 }
 const status=()=>req('queue/status',{id})
 const target=async()=>{
  const x=(await status()).piTarget
  return {id,protocol:x.protocol,targetInstanceId:x.instanceId,targetTurnId:x.turnId,expectedInstanceId:x.instanceId,expectedTurnId:x.turnId,text:'identical'}
 }
 const db=new DatabaseSync(path.join(dir,'receipts.sqlite'))
 t.after(()=>{fire('session_shutdown');db.close();srv.closeAllConnections();srv.close();core.close()})
 return {req,pair,boot,branch,fire,target,status,db}
}

test('0.13 Pi: two identical items, exact cancellation, replay, steering and recovery across hub restart',async t=>{
 const {req,boot,branch,fire,target,status}=await fixture(t)
 assert.equal((await status()).piTarget,null)
 fire('agent_start')
 const x=await target()
 const a={...x,clientRequestId:'follow-1'}
 const [one,dup]=await Promise.all([req('queue/enqueue',a),req('queue/enqueue',a)])
 assert.equal(one.item.queueItemId,dup.item.queueItemId)
 const two=await req('queue/enqueue',{...a,clientRequestId:'follow-2'})
 await req('queue/enqueue',{...a,targetTurnId:'changed'},409)
 await req('queue/enqueue',{...a,text:'another'},409)
 await req('steer',{...x,clientRequestId:'steer-01'})
 await boot()
 assert.equal((await status()).items.length,3)
 assert.equal((await req('queue/cancel',one.item)).outcome,'cancelled')
 const step=fire('turn_end')
 assert.equal(step.entries.length,1)
 assert.equal(step.entries[0].details.mode,'steer')
 assert.equal(fire('turn_end'),undefined)
 await req('steer',{...x,clientRequestId:'steer-02'},409)
 branch.push(...step.entries)
 fire('turn_start')
 const next=fire('agent_before_settle')
 assert.equal(next.entries.length,1)
 assert.equal(next.entries[0].details.queueItemId,two.item.queueItemId)
 assert.equal((await req('queue/cancel',two.item)).outcome,'executing')
 await req('queue/enqueue',{...x,clientRequestId:'follow-3'},409)
 branch.push(...next.entries)
 fire('agent_start')
 assert.deepEqual((await status()).items.map(r=>r.status),['cancelled','executed','executed'])
 assert.equal((await req('queue/enqueue',a)).item.status,'cancelled')
 assert.equal(fire('agent_before_settle'),undefined)
 assert.deepEqual(parsePiContextMessages(branch.map(e=>({...e,role:'custom'}))).map(m=>m.text),['identical','identical'])
})

test('0.13 Pi: authority change, replacement, aborted turn, stalled lease and ambiguous commit never replay',async t=>{
 const {req,pair,fire,target,status,db}=await fixture(t)
 fire('agent_start')
 const x=await target()
 const enqueue=async cid=>req('queue/enqueue',{...await target(),clientRequestId:cid})
 await enqueue('pending1')
 pair({control:false})
 assert.equal((await status()).piTarget,null)
 await req('steer',{...x,clientRequestId:'steer-03'},403)
 assert.equal(fire('agent_before_settle'),undefined)
 pair()
 fire('agent_start')
 await req('queue/enqueue',{...x,clientRequestId:'pending2'},409)
 pair({allowedProjects:['different']})
 await req('queue/enqueue',{...x,clientRequestId:'pending2'},403)
 pair()
 await enqueue('pending2')
 fire('turn_end',{outcome:'aborted'})
 fire('agent_start')
 await enqueue('pending3')
 db.exec('UPDATE pi_boundaries SET until_ms=0')
 assert.equal((await status()).piTarget,null)
 assert.equal(fire('agent_before_settle'),undefined)
 fire('agent_start')
 await enqueue('pending4')
 assert.ok(fire('agent_before_settle').continue)
 fire('agent_settled')
 assert.deepEqual((await status()).items.map(r=>r.status),['cancelled','cancelled','cancelled','verify'])
 assert.equal(db.prepare('SELECT count(*) n FROM pi_inbox').get().n,0)
 fire('agent_start')
 assert.equal(fire('agent_before_settle'),undefined)
})
test('0.13 Pi: withdrawal seals the missing receipt before a delayed enqueue and stale stop never hits another turn',async t=>{
 const {fire,req,target}=await fixture(t)
 fire('agent_start')
 const a={...await target(),clientRequestId:'missing01'}
 assert.equal((await req('queue/cancel',a)).outcome,'cancelled')
 await req('queue/enqueue',a,409)
 fire('agent_start')
 await req('abort',{...a,actionId:'oldstop-1'},409)
 assert.notEqual((await target()).targetTurnId,a.targetTurnId)
 assert.equal(fire('agent_before_settle'),undefined)
})
test('0.13 Pi: an expired, never-issued stop cannot block another action on the same live turn',async t=>{
 const {req,fire,target,db}=await fixture(t)
 fire('agent_start')
 const x=await target()
 db.prepare("INSERT INTO pi_stops VALUES(?,?,?,?,?,?,'pending',0)").run(digest(digest('synthetic')).slice(0,16),'expired1',x.id,x.targetInstanceId,x.targetTurnId,'[]')
 await new Promise(r=>setTimeout(r,400))
 assert.equal(db.prepare('SELECT state FROM pi_stops').get().state,'turn_changed')
 const fresh=req('abort',{...x,actionId:'fresh-stop'})
 assert.equal((await fresh).outcome,'aborted')
 assert.equal(db.prepare("SELECT state FROM pi_stops WHERE action='expired1'").get().state,'turn_changed')
})
