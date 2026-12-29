import test from 'node:test'
import assert from 'node:assert/strict'
import {piTurn} from '../desktop/direct.mjs'
import {parsePiContextMessages} from '../desktop/history.mjs'
import {outputMeter} from '../desktop/output-meter.mjs'

test('0.12.3: estimate output only, tolerate split Unicode and exclude tool wait',()=>{
 let ms=0
 const samples=[]
 const m=outputMeter(e=>samples.push(e),()=>ms)
 m.add('abcd')
 ms=300;m.add('中\ud840')
 ms=499;m.add('\udc00')
 assert.equal(samples.length,0)
 ms=1000;m.add('abcd')
 assert.deepEqual(samples,[{tokens:4,tps:3}])
 m.reset()
 assert.deepEqual(samples.at(-1),{tokens:0,tps:0})
 ms=33000;m.add('新')
 ms+=500;m.add('文'.repeat(50))
 assert.deepEqual(samples.at(-1),{tokens:51,tps:100})
})

test('0.12.3: Pi tool result does not include pre-tool generation or another call',()=>{
 const assistant={role:'assistant',timestamp:1000,content:[{type:'toolCall',toolCallId:'a',name:'bash'}]}
 const result={role:'toolResult',toolCallId:'a',timestamp:34000}
 const tool=(...messages)=>parsePiContextMessages(messages,{busy:true})[0].tools[0]
 assert.equal(tool(assistant,result).toolId,'a')
 assert.equal(parsePiContextMessages([assistant])[0].time,1000)
 assert.equal(tool(assistant,result).durationMs,0)
 assert.equal(tool(assistant,{...result,durationMs:0}).durationMs,0)
 assert.equal(tool(assistant,{...result,durationMs:800}).durationMs,800)
 assert.ok(tool(assistant).timingUnknown)
 assert.equal(tool({...assistant,durationMs:31500}).startedAt,32500)
})

test('0.12.3: Pi parallel bash completion, replay, subagent and tool-result fallback',async t=>{
 const orig=globalThis.fetch
 t.after(()=>{globalThis.fetch=orig})
 const frames=[
  {type:'agent_start'},
  {type:'message_start',message:{role:'assistant'}},
  {type:'message_update',assistantMessageEvent:{type:'toolcall_delta',delta:'test'}},
  ...['a','b','b'].map(toolCallId=>({type:'tool_execution_start',toolName:'bash',toolCallId,elapsedMs:32000})),
  {type:'tool_execution_start',toolCallId:'child',parentToolCallId:'a',toolName:'bash'},
  {type:'tool_execution_end',toolCallId:'b',durationMs:800},
  {type:'tool_execution_end',toolCallId:'b',durationMs:32000},
  {type:'message_end',message:{role:'toolResult',toolCallId:'a',durationMs:0}},
  {type:'tool_execution_end',toolCallId:'a',durationMs:42000},
  {type:'message_update',assistantMessageEvent:{type:'text_delta',delta:'ok'}},
  {type:'agent_end'}
 ]
 let stream
 globalThis.fetch=async (url,req)=>{
  if(!req.body)return new Response(new ReadableStream({start(c){stream=c}}),{headers:{'Content-Type':'text/event-stream'}})
  if(JSON.parse(req.body).type==='prompt'){
   stream.enqueue(new TextEncoder().encode(frames.map(e=>'data: '+JSON.stringify(e)+'\n\n').join('')))
   stream.close()
  }
  return Response.json({ok:true})
 }
 const out=[]
 await piTurn({cfg:{url:'http://mock.invalid',headers:{}},key:'demo',text:'test'},(type,value)=>out.push({type,value}),()=>{})
 const events=type=>out.filter(e=>e.type===type).map(e=>e.value)
 assert.deepEqual(events('tool_start').map(e=>e.toolId),['a','b'])
 assert.deepEqual(events('tool_end').map(e=>[e.toolId,e.durationMs]),[['b',800],['a',0]])
 const first=out.findIndex(e=>e.type==='tool_end')
 assert.match(out[first+1].value,/正在运行工具/)
 assert.equal(events('status').filter(e=>e.includes('等待模型')).length,1)
 assert.deepEqual(events('tool_input_delta'),['test'])
})
