// Only two synthetic threads are permitted. No production credentials.
import fs from 'node:fs'
import path from 'node:path'
import {X509Certificate} from 'node:crypto'
import {makeHub,save,token} from '../desktop/hub.mjs'
import * as native from '../desktop/history.mjs'
const dir=process.env.P1_FIXTURE
if(!dir||!dir.endsWith('p1-fixture'))throw Error('private fixture only')
const tls={cert:fs.readFileSync(path.join(dir,'host.crt')),key:fs.readFileSync(path.join(dir,'host.key'))}
const peer=process.env.P1_IP
const secret=token()
const fp=new X509Certificate(tls.cert).fingerprint256.replaceAll(':','').toLowerCase()
const allow=new Map([['Codex','HUB-C-7352'],['Antigravity','HUB-A-9361']])
const safe={history:native.history,async index(){
 const {rows}=await native.index()
 const filtered=[]
 for(const r of rows.filter(x=>allow.has(x.kind)).slice(0,8)){
  const key=allow.get(r.kind)
  const v=await native.history(r)
  if(v.messages[0]?.text.startsWith(key+' is the only test word.')&&v.messages.every(m=>m.text.includes(key)||m.text.startsWith('Reply ')||m.text.startsWith('仅回复')))filtered.push({...r,title:'移动端联调 · '+r.kind})
 }
 return {rows:filtered,fail:[]}
},async submit(row,v,text){
 if(!v.messages[0].text.startsWith(allow.get(row.kind)+' is the only test word.')||!['Reply with the test word only','仅回复测试词，不调用任何工具'].includes(text))throw Error('invalid')
 await native.submit(row,v,text)
}}
const service=makeHub({dir,tls,adapter:safe})
service.on('connection',s=>console.log('incoming self',s.remoteAddress===peer))
service.on('request',(r,res)=>res.once('finish',()=>{if(r.url!=='/history'||res.statusCode!==200)console.log(r.url,res.statusCode)}))
service.listen(43726,peer,()=>{
 save(path.join(dir,'invite.json'),{peer,expires:Date.now()+600000,name:'联调笔记本',control:true,hash:native.digest(secret)})
 fs.writeFileSync(path.join(dir,'code'),'AH1-'+peer+'-'+fp+'-'+secret)
 console.log('ready')
})
setTimeout(()=>process.exit(),1200000)
