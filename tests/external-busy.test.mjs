import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'

test('external desktop activity uses the current turn, not old starts or blank summaries',async t=>{
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'ah-busy-'))
 const prev=process.env.AGENTHUB_HOME
 t.after(()=>{
  oc.close();ag.close()
  if(prev===undefined)delete process.env.AGENTHUB_HOME
  else process.env.AGENTHUB_HOME=prev
  fs.rmSync(home,{force:true,recursive:true})
 })
 process.env.AGENTHUB_HOME=home
 t.mock.method(os,'homedir',()=>home)
 function dbAt(name){
  const file=path.join(home,name)
  fs.mkdirSync(path.dirname(file),{recursive:true})
  return new DatabaseSync(file)
 }
 const oc=dbAt('.local/share/opencode/opencode.db')
 const ag=dbAt('.gemini/antigravity-cli/conversation_summaries.db')

 oc.exec('create table session_v2(id,directory,title,time_updated,time_busy,time_idle,time_suspended,time_archived,parent_id)')
 const insert=oc.prepare("insert into session_v2 values(?,'',?,100,?,?,?,null,null)")
 for(const [id,busy,idle,suspended=null] of [['finished',10,20],['same',10,10],['never',null,null],['active',10,null],['resumed',30,20],['paused',10,null,12]]){
  insert.run(id,id,busy,idle,suspended)
 }
 ag.exec('create table conversation_summaries(conversation_id,workspace_uris,title,last_modified_time,not_fully_idle,status,killed,nesting_depth,step_count)')
 const summary=ag.prepare("insert into conversation_summaries values(?,'[]',?,'2026-01-01 00:00:00+00:00',?,?,?,0,1)")
 for(let i=0;i<47;i++)summary.run(randomUUID(),'legacy',0,'',0)
 summary.run(randomUUID(),'unset',0,null,0)
 summary.run(randomUUID(),'idle',0,'CASCADE_RUN_STATUS_IDLE',0)
 summary.run(randomUUID(),'killed',1,'CASCADE_RUN_STATUS_RUNNING',1)
 summary.run(randomUUID(),'running',0,'CASCADE_RUN_STATUS_RUNNING',0)
 summary.run(randomUUID(),'child',1,'CASCADE_RUN_STATUS_IDLE',0)
 const {index}=await import('../desktop/history.mjs')
 async function check(n,expected){
  const {rows}=await index()
  const observed=rows.filter(r=>['Antigravity','OpenCode'].includes(r.kind))
  assert.equal(observed.length,n)
  assert.deepEqual(observed.filter(r=>r.busy).map(r=>r.title).sort(),expected)
 }
 await check(58,['active','child','resumed','running'])
 oc.exec('update session_v2 set time_idle=40')
 ag.exec("update conversation_summaries set status='CASCADE_RUN_STATUS_IDLE',not_fully_idle=0")
 await check(58,[])
 // Older schemas can still provide history without reliable activity timestamps.
 oc.exec('alter table session_v2 drop column time_suspended;alter table session_v2 drop column time_idle')
 ag.exec('alter table conversation_summaries drop column killed')
 await check(58,[])
})
