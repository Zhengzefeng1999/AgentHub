import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {piTurn} from '../desktop/direct.mjs'

test('v0.6.5: Pi one-way extension_ui_request broadcasts (setWidget/setStatus/notify/setTitle/custom) NEVER create interactions; genuine select/confirm still work and deduplicate by id',async t=>{
 const receivedResponses=[]
 const interactions=[]
 const srv=http.createServer((req,res)=>{
  if(req.method==='POST'&&req.url==='/api/agent/pi-sess-1'){
   let body=''
   req.on('data',c=>body+=c)
   req.on('end',()=>{
    const msg=JSON.parse(body||'{}')
    if(msg.type==='get_state'){
     res.writeHead(200,{'Content-Type':'application/json'})
     res.end(JSON.stringify({state:{model:{id:'m1'},thinkingLevel:'high'}}))
     return
    }
    if(msg.type==='prompt'){
     res.writeHead(200,{'Content-Type':'application/json'})
     res.end(JSON.stringify({ok:true}))
     return
    }
    if(msg.type==='extension_ui_response'){
     receivedResponses.push(msg)
     res.writeHead(200,{'Content-Type':'application/json'})
     res.end(JSON.stringify({ok:true}))
     return
    }
    res.writeHead(200,{'Content-Type':'application/json'})
    res.end(JSON.stringify({ok:true}))
   })
   return
  }
  if(req.method==='GET'&&req.url==='/api/agent/pi-sess-1/events'){
   res.writeHead(200,{'Content-Type':'text/event-stream'})
   const send=obj=>res.write(`data: ${JSON.stringify(obj)}\n\n`)
   setTimeout(()=>{
    send({type:'agent_start'})
    // Flood of one-way UI updates that previously created 836 blank cards on Xiaomi 15!
    send({type:'extension_ui_request',id:'w1',method:'setWidget',widgetKey:'quota',widgetLines:['90%']})
    send({type:'extension_ui_request',id:'s1',method:'setStatus',statusKey:'caffeinate',statusText:'on'})
    send({type:'extension_ui_request',id:'n1',method:'notify',message:'Released pi-caffeinate (agent finished).'})
    send({type:'extension_ui_request',id:'t1',method:'setTitle',title:'Pi'})
    send({type:'extension_ui_request',id:'e1',method:'set_editor_text',text:'draft'})
    send({type:'extension_ui_request',id:'c1',method:'custom',lines:['frame']})
    send({type:'extension_ui_request',id:'u1',method:'unknown_future_broadcast',message:'ignore me'})
    // Genuine blocking select dialog (plus duplicate id that must be ignored)
    send({type:'extension_ui_request',id:'real-sel-1',method:'select',title:'请选择格式',message:'输出哪种格式？',options:['Markdown','HTML'],timeout:30000})
    send({type:'extension_ui_request',id:'real-sel-1',method:'select',title:'重复事件',message:'应被去重',options:['Markdown']})
   },30)
   setTimeout(()=>{
    send({type:'message_start',message:{role:'assistant'}})
    send({type:'message_update',assistantMessageEvent:{type:'text_delta',delta:'done'}})
    send({type:'agent_end'})
    res.end()
   },140)
   return
  }
  res.writeHead(404);res.end()
 })
 await new Promise(ok=>srv.listen(0,'127.0.0.1',ok))
 t.after(()=>new Promise(ok=>{srv.close(ok);srv.closeAllConnections()}))

 const cfg={url:`http://127.0.0.1:${srv.address().port}`,headers:{Authorization:'Basic dTpw'}}
 await piTurn({
  cfg,cwd:'D:\\ws',key:'pi-sess-1',model:'',effort:'',text:'hello',
  allowApprove:true,
  onInteraction:async req=>{
   interactions.push(req)
   return {action:'answer',answers:{pi_ui:['Markdown']}}
  }
 },()=>{},()=>{})

 assert.equal(interactions.length,1,'ONLY the single genuine select dialog may create an interaction (all 7 one-way broadcasts + duplicate id must be ignored)')
 assert.equal(interactions[0].type,'user_input')
 assert.equal(interactions[0].summary.questions[0].question,'输出哪种格式？')
 assert.equal(interactions[0].ttlMs,30000)
 for(let i=0;i<20&&receivedResponses.length===0;i++)await new Promise(r=>setTimeout(r,20))
 assert.equal(receivedResponses.length,1,'must send extension_ui_response ONLY for real interactive request')
 assert.deepEqual(receivedResponses[0],{type:'extension_ui_response',id:'real-sel-1',value:'Markdown'})
})
