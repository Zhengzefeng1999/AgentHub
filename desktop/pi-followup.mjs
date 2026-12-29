/** Optional Pi Web extension. Only the Pi process consumes work, at SDK boundaries.
 * The local hub and the extension share the same transactional receipt database.
 * Nothing in this module calls prompt, abort, or clearQueue.
 */
import {DatabaseSync} from 'node:sqlite'
import {createHash,randomUUID} from 'node:crypto'
import {readFileSync,existsSync} from 'node:fs'
import path from 'node:path'

export const PROTOCOL='pi-boundary-v1'
const leaseMs=15000
const hash=s=>createHash('sha256').update(s).digest('hex')
const authScope=p=>JSON.stringify(p?.allowedProjects||[])

function atomic(db,fn){
 db.exec('BEGIN IMMEDIATE')
 try{
  const result=fn()
  db.exec('COMMIT')
  return result
 }catch(e){db.exec('ROLLBACK');throw e}
}

export function initPiQueue(db){
 db.exec(`PRAGMA busy_timeout=1500;
 CREATE TABLE IF NOT EXISTS pi_withdrawn(pair TEXT, cid TEXT, thread TEXT, PRIMARY KEY(pair,cid));
 CREATE TABLE IF NOT EXISTS pi_stops(pair TEXT, action TEXT, thread TEXT, instance TEXT, turn TEXT, scope TEXT, state TEXT, deadline INTEGER, PRIMARY KEY(pair,action));
 CREATE TABLE IF NOT EXISTS pi_boundaries(
  thread TEXT PRIMARY KEY, instance TEXT NOT NULL, turn TEXT NOT NULL,
  until_ms INTEGER NOT NULL, steer INTEGER NOT NULL
 );
 CREATE TABLE IF NOT EXISTS pi_inbox(
  id TEXT PRIMARY KEY REFERENCES queue_items(queue_item_id) ON DELETE CASCADE,
  mode TEXT NOT NULL, body TEXT NOT NULL, scope TEXT NOT NULL
 );
 CREATE INDEX IF NOT EXISTS pi_receipt_turn ON queue_items(thread_id,turn_id,status);
 CREATE TRIGGER IF NOT EXISTS pi_clean AFTER DELETE ON queue_items
 BEGIN DELETE FROM pi_inbox WHERE id=old.queue_item_id; END;`)
}
function finish(db,id,status,reason){
 db.prepare('UPDATE queue_items SET status=?, reason=?, updated_at=? WHERE queue_item_id=?').run(status,reason,Date.now(),id)
 db.prepare('DELETE FROM pi_inbox WHERE id=?').run(id)
}
function closeTurn(db,thread,turn,reason){
 for(const r of db.prepare("SELECT queue_item_id id,status FROM queue_items WHERE thread_id=? AND turn_id=? AND status IN ('queued','executing') AND queue_item_id GLOB 'pi[qs]_*'").all(thread,turn)){
  if(r.status==='queued')finish(db,r.id,'cancelled',reason)
  else finish(db,r.id,'verify','delivery_unconfirmed')
 }
 db.prepare("UPDATE pi_stops SET state=CASE WHEN state='pending' THEN 'turn_changed' WHEN ?='aborted' THEN 'aborted' ELSE 'unconfirmed' END WHERE turn=? AND state IN ('pending','issued')").run(reason,turn)
 db.prepare('DELETE FROM pi_boundaries WHERE thread=? AND turn=?').run(thread,turn)
}
export function expirePiTurns(db){
 if(!db.prepare('SELECT 1 FROM pi_boundaries WHERE until_ms<=? LIMIT 1').get(Date.now()))return
 atomic(db,()=>{for(const r of db.prepare('SELECT * FROM pi_boundaries WHERE until_ms<=?').all(Date.now()))closeTurn(db,r.thread,r.turn,'expired')})
}
export function piTarget(db,id){
 const r=db.prepare('SELECT * FROM pi_boundaries WHERE thread=? AND until_ms>? AND steer>=0').get(id,Date.now())
 return r?{protocol:PROTOCOL,instanceId:r.instance,turnId:r.turn,steer:!!r.steer,canAbort:r.steer===1}:null
}
export function putPiItem(db,{id,instance,turn,mode,text,cid,reqHash,auth},reject){
 return atomic(db,()=>{
  const old=db.prepare('SELECT * FROM queue_items WHERE pair_id=? AND client_request_id=?').get(auth.pairId,cid)
  if(old){
   if(old.request_hash!==reqHash)reject(409,'conflict')
   return {item:old,idempotent:true}
  }
  if(db.prepare('SELECT 1 FROM pi_withdrawn WHERE pair=? AND cid=?').get(auth.pairId,cid))reject(409,'turn_changed')
  const target=piTarget(db,id)
  if(!target||target.instanceId!==instance||target.turnId!==turn||mode==='steer'&&!target.steer)reject(409,'turn_changed')
  if(db.prepare("SELECT COUNT(*) n FROM queue_items WHERE thread_id=? AND status IN ('queued','executing')").get(id).n>=12)reject(409,'busy')
  const qid=(mode==='steer'?'pis_':'piq_')+randomUUID()
  const now=Date.now()
  db.prepare(`INSERT INTO queue_items(queue_item_id,pair_id,client_request_id,thread_id,kind,instance_id,turn_id,status,text_preview,request_hash,created_at,updated_at)
    VALUES(?,?,?,?,'Pi',?,?,'queued',?,?,?,?)`).run(qid,auth.pairId,cid,id,instance,turn,text.slice(0,140),reqHash,now,now)
  db.prepare('INSERT INTO pi_inbox VALUES(?,?,?,?)').run(qid,mode,text,authScope(auth))
  return {item:db.prepare('SELECT * FROM queue_items WHERE queue_item_id=?').get(qid),idempotent:false}
 })
}
export function withdrawPiIntent(db,pair,cid,thread,reject){
 return atomic(db,()=>{
  const item=db.prepare('SELECT * FROM queue_items WHERE pair_id=? AND client_request_id=?').get(pair,cid)
  if(item){
   if(item.thread_id!==thread||!/^pi[qs]_/.test(item.queue_item_id))reject(409,'conflict')
   if(item.status!=='queued')return item.status
   finish(db,item.queue_item_id,'cancelled','cancelled')
  }
  db.prepare('INSERT OR IGNORE INTO pi_withdrawn VALUES(?,?,?)').run(pair,cid,thread)
  return 'cancelled'
 })
}

export async function stopPiTurn(db,auth,{id,expectedInstanceId:instance,expectedTurnId:turn,actionId:action},reject){
 if(![id,instance,turn,action].every(x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{6,64}$/.test(x)))reject(400,'invalid')
 const get=()=>db.prepare('SELECT * FROM pi_stops WHERE pair=? AND action=?').get(auth.pairId,action)
 atomic(db,()=>{
  const old=get()
  if(old){
   if(old.thread!==id||old.turn!==turn||old.instance!==instance)reject(409,'conflict')
   return
  }
  const x=piTarget(db,id)
  if(!x?.canAbort||x.instanceId!==instance||x.turnId!==turn)reject(409,'turn_changed')
  db.prepare("UPDATE pi_stops SET state='turn_changed' WHERE turn=? AND state='pending' AND deadline<=?").run(turn,Date.now())
  if(db.prepare("SELECT 1 FROM pi_stops WHERE turn=? AND state IN ('pending','issued')").get(turn))reject(409,'busy')
  db.prepare("INSERT INTO pi_stops VALUES(?,?,?,?,?,?,'pending',?)").run(auth.pairId,action,id,instance,turn,authScope(auth),Date.now()+2200)
 })
 for(let i=0;i<28;i++){
  const row=get()
  if(!row||row.state==='turn_changed')return {ok:false,outcome:'turn_changed'}
  if(row.state==='aborted')return {ok:true,confirmed:true,outcome:'aborted'}
  if(row.state==='unconfirmed')break
  await new Promise(resolve=>setTimeout(resolve,100))
 }
 return {ok:false,confirmed:false,outcome:'unconfirmed'}
}

export function cancelPiItem(db,pair,qid){
 return atomic(db,()=>{
  const get=()=>db.prepare('SELECT * FROM queue_items WHERE pair_id=? AND queue_item_id=?').get(pair,qid)
  const item=get()
  if(item?.status==='queued')finish(db,qid,'cancelled','cancelled')
  return get()
 })
}

export function bindPiQueue(pi,dir){
 const file=path.join(dir,'receipts.sqlite')
 let db,run,timer
 const instance=randomUUID()
 const threadOf=ctx=>hash('Pi|'+ctx.sessionManager.getSessionId())
 function stop(reason){
  clearInterval(timer)
  const prev=run
  run=null
  if(prev)atomic(db,()=>closeTurn(db,prev.thread,prev.turn,reason))
 }
 function hook(event,fn){
  pi.on(event,(ev,ctx)=>{
   try{return fn(ev,ctx)}catch{
    try{stop('extension_error')}catch{}
    // Extension failure must not interrupt the user's ordinary Pi run.
   }
  })
 }
 hook('agent_start',(_,ctx)=>{
  if(!existsSync(file))return
  if(!db){db=new DatabaseSync(file);db.exec('PRAGMA busy_timeout=1000')}
  if(run)confirm(ctx)
  stop('turn_changed')
  const thread=threadOf(ctx),turn=randomUUID()
  atomic(db,()=>{
   const old=db.prepare('SELECT turn FROM pi_boundaries WHERE thread=?').get(thread)
   if(old)closeTurn(db,thread,old.turn,'turn_changed')
   db.prepare('INSERT INTO pi_boundaries VALUES(?,?,?,?,1)').run(thread,instance,turn,Date.now()+leaseMs)
  })
  run={thread,turn}
  let nextBeat=0
  timer=setInterval(()=>{
   try{
    const now=Date.now()
    const request=db.prepare("SELECT * FROM pi_stops WHERE thread=? AND instance=? AND turn=? AND state='pending'").get(thread,instance,turn)
    if(request){
     const issue=atomic(db,()=>{
      const live=piTarget(db,thread)
      const auth=JSON.parse(readFileSync(path.join(dir,'paired.json'),'utf8').replace(/^\uFEFF/,''))
      const valid=request.deadline>Date.now()&&live?.canAbort&&live.turnId===turn&&live.instanceId===instance&&run?.turn===turn&&
       threadOf(ctx)===thread&&!ctx.isIdle()&&auth.control&&(auth.pairId||auth.hash?.slice(0,16))===request.pair&&authScope(auth)===request.scope
      const updated=db.prepare("UPDATE pi_stops SET state=? WHERE turn=? AND pair=? AND action=? AND state='pending'")
       .run(valid?'issued':'turn_changed',turn,request.pair,request.action)
      if(!updated.changes)return false
      if(valid)db.prepare('UPDATE pi_boundaries SET steer=-1 WHERE turn=?').run(turn)
      return valid
     })
     if(issue)ctx.abort() // no await between checking this live Pi loop and aborting it
    }
    if(now<nextBeat)return
    nextBeat=now+4000
    const ok=db.prepare('UPDATE pi_boundaries SET until_ms=? WHERE thread=? AND turn=? AND until_ms>?').run(now+leaseMs,thread,turn,now)
    if(!ok.changes)stop('expired')
   }catch{try{stop('extension_error')}catch{clearInterval(timer)}}
  },200)
  timer.unref()
 })
 // Confirm only entries committed to this branch, never by matching message text.
 function confirm(ctx){
  if(!run||threadOf(ctx)!==run.thread)return
  const pending=db.prepare("SELECT queue_item_id id FROM queue_items WHERE thread_id=? AND status='executing' AND instance_id=?").all(run.thread,instance)
  if(pending.length){
   const branch=new Set(ctx.sessionManager.getBranch().filter(e=>e.type==='custom_message'&&e.customType===PROTOCOL).map(e=>e.details?.queueItemId))
   for(const r of pending)if(branch.has(r.id))finish(db,r.id,'executed','in_context')
  }
 }
 hook('turn_start',(_,ctx)=>{
  if(!run)return
  confirm(ctx)
  db.prepare('UPDATE pi_boundaries SET steer=1 WHERE turn=? AND steer>=0').run(run.turn)
 })
 function boundary(mode,ev,ctx){
  if(!run)return
  const {thread,turn}=run
  if(threadOf(ctx)!==thread||ev.outcome!=='completed'||ctx.signal?.aborted){stop(ev.outcome==='aborted'?'aborted':'turn_ended');return}
  const entries=atomic(db,()=>{
   if(piTarget(db,thread)?.turnId!==turn)return []
   db.prepare('UPDATE pi_boundaries SET steer=0 WHERE turn=?').run(turn)
   const items=db.prepare(`SELECT i.*,q.pair_id FROM pi_inbox i JOIN queue_items q ON q.queue_item_id=i.id
      WHERE q.thread_id=? AND q.instance_id=? AND q.turn_id=? AND q.status='queued' AND i.mode=? ORDER BY i.rowid`).all(thread,instance,turn,mode)
   const batch=[]
   if(items.length){
    const paired=JSON.parse(readFileSync(path.join(dir,'paired.json'),'utf8').replace(/^\uFEFF/,''))
    for(const item of items){
     if(!paired.control||(paired.pairId||paired.hash?.slice(0,16))!==item.pair_id||authScope(paired)!==item.scope){finish(db,item.id,'cancelled','revoked');continue}
     finish(db,item.id,'executing','committing')
     batch.push({type:'custom_message',customType:PROTOCOL,content:item.body,display:true,details:{queueItemId:item.id,mode}})
    }
   }
   // Atomically close admission before final settlement, even if no work was queued.
   if(mode==='queue')db.prepare('UPDATE pi_boundaries SET steer=-1 WHERE turn=?').run(turn)
   return batch
  })
  if(entries.length)return {entries:[...ev.entries,...entries],continue:true}
 }
 hook('turn_end',(ev,ctx)=>boundary('steer',ev,ctx))
 hook('agent_before_settle',(ev,ctx)=>boundary('queue',ev,ctx))
 hook('agent_settled',ev=>stop(ev.aborted?'aborted':'settled'))
 hook('session_shutdown',()=>{stop('shutdown');db?.close();db=null})
}
