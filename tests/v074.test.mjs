import test from 'node:test'
import assert from 'node:assert/strict'
import {parsePiContextMessages,parseCodexLines} from '../desktop/history.mjs'

test('v0.7.4 Pi history parser marks trailing unresolved toolCall as running when busy=true and incomplete when busy=false',()=>{
 const t0=Date.now()-18000
 const t1=t0+4600
 const t2=Date.now()-7000
 const ctxMessages=[
  {role:'user',content:[{type:'text',text:'跑一下防洪校核'}],timestamp:t0-1000},
  {
   role:'assistant',
   timestamp:t0,
   content:[
    {type:'toolCall',toolCallId:'call-done',toolName:'bash',input:{command:'python verify.py'}},
    {type:'text',text:'先修一下脚本。'}
   ]
  },
  {role:'toolResult',toolCallId:'call-done',toolName:'bash',isError:true,durationMs:4600,timestamp:t1},
  {
   role:'assistant',
   timestamp:t2,
   content:[
    {type:'thinking',thinking:'替换循环变量'},
    {type:'toolCall',toolCallId:'call-run',toolName:'bash',input:{command:"sed -i 's/a/b/g' verify.py && python verify.py"}}
   ]
  }
 ]

 // 1. Session is actively busy -> trailing unresolved tool MUST be running:true with startedAt=t2!
 const runningMsgs=parsePiContextMessages(ctxMessages,{busy:true})
 assert.equal(runningMsgs.length,3)
 const firstTool=runningMsgs[1].tools[0]
 assert.equal(firstTool.name,'bash')
 assert.equal(firstTool.ok,false)
 assert.equal(firstTool.durationMs,4600)
 assert.ok(!firstTool.running)

 const lastTool=runningMsgs[2].tools[0]
 assert.equal(lastTool.name,'bash')
 assert.equal(lastTool.running,true,'trailing unresolved toolCall in busy session must be running')
 assert.equal(lastTool.startedAt,t2,'running tool must carry stable message timestamp as startedAt')
 assert.ok(!lastTool.incomplete)

 // 2. Session is NOT busy (e.g. aborted before toolResult) -> MUST be incomplete:true, ok:false (never completed!)
 const abortedMsgs=parsePiContextMessages(ctxMessages,{busy:false})
 const abortedTool=abortedMsgs[2].tools[0]
 assert.ok(!abortedTool.running)
 assert.equal(abortedTool.incomplete,true,'unresolved toolCall in non-busy session must be marked incomplete')
 assert.equal(abortedTool.ok,false)

 // 3. Earlier unresolved tool superseded by a newer user turn stays incomplete even if session is busy now
 const superseded=parsePiContextMessages([
  ...ctxMessages,
  {role:'user',content:[{type:'text',text:'换个方法'}],timestamp:Date.now()-1000}
 ],{busy:true})
 assert.equal(superseded[2].tools[0].running,undefined)
 assert.equal(superseded[2].tools[0].incomplete,true)
})

test('v0.7.4 Codex rollout parser marks trailing unresolved tool call as running when task_started and incomplete when turn_aborted',()=>{
 const baseTs='2026-12-24T15:40:00.000Z'
 const endTs='2026-12-24T15:40:03.200Z'
 const runTs='2026-12-24T15:40:05.000Z'
 const linesBusy=[
  JSON.stringify({type:'event_msg',timestamp:baseTs,payload:{type:'task_started'}}),
  JSON.stringify({type:'response_item',timestamp:baseTs,payload:{type:'function_call',call_id:'c1',name:'exec_command',arguments:JSON.stringify({cmd:'echo ok'})}}),
  JSON.stringify({type:'response_item',timestamp:endTs,payload:{type:'function_call_output',call_id:'c1',output:'ok'}}),
  JSON.stringify({type:'response_item',timestamp:runTs,payload:{type:'custom_tool_call',call_id:'c2',name:'apply_patch',input:'*** Begin Patch'}})
 ]
 const rBusy=parseCodexLines(linesBusy)
 assert.equal(rBusy.busy,true)
 assert.equal(rBusy.messages.length,1)
 assert.equal(rBusy.messages[0].tools.length,2)
 assert.equal(rBusy.messages[0].tools[0].durationMs,3200)
 assert.ok(!rBusy.messages[0].tools[0].running)
 assert.equal(rBusy.messages[0].tools[1].running,true,'trailing unresolved Codex tool must be running while busy')
 assert.equal(rBusy.messages[0].tools[1].startedAt,Date.parse(runTs))

 const linesAborted=[
  ...linesBusy,
  JSON.stringify({type:'event_msg',timestamp:'2026-12-24T15:40:10.000Z',payload:{type:'turn_aborted'}})
 ]
 const rAborted=parseCodexLines(linesAborted)
 assert.equal(rAborted.busy,false)
 assert.ok(!rAborted.messages[0].tools[1].running)
 assert.equal(rAborted.messages[0].tools[1].incomplete,true,'aborted unresolved Codex tool must be incomplete')
 assert.equal(rAborted.messages[0].tools[1].ok,false)
})
