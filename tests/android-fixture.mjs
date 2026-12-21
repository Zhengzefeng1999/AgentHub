// Local-only emulator exercise. No access to desktop adapters or real pairings.
import fs from 'node:fs'
import path from 'node:path'
import {X509Certificate} from 'node:crypto'
import {makeHub,save,token} from '../desktop/hub.mjs'
import {digest} from '../desktop/history.mjs'
const dir=process.env.P1_FIXTURE
if(!dir||!dir.endsWith('p1-fixture'))throw Error('fixture only')
const tls={cert:fs.readFileSync(path.join(dir,'host.crt')),key:fs.readFileSync(path.join(dir,'host.key'))}
const peer=process.env.P1_IP
const secret=token()
const fp=new X509Certificate(tls.cert).fingerprint256.replaceAll(':','').toLowerCase()
const rows=['Codex','Antigravity','Pi'].map((kind,i)=>({kind,id:String(i),title:['核对更新记录','整理项目文档','制作测试清单'][i],time:Date.now()-i*60000}))
const adapter={
 async index(){return {rows,fail:[]}},
 async options(kind,part){return part==='projects'?{projects:[{id:'demo',name:'示例项目'}]}:{models:['Test A','Test B']}},
 async create(kind,project,text,model){
  if(project!=='demo'||text!=='Test'||model!=='Test B')throw Error('invalid')
  rows.unshift({kind,id:'new',title:'测试会话已建立',time:Date.now(),text})
 },
 async history(row){return {messages:[{role:'user',text:row.text||'请核对本次更新。'},{role:'assistant',text:'已收到测试消息。'}],revision:'1',busy:false}}
}
const service=makeHub({dir,tls,adapter})
service.on('request',(req,res)=>res.once('finish',()=>console.log(req.url,res.statusCode)))
service.listen(43726,peer,()=>{
 if(process.env.V2_RESUME==='1'){console.log('ready');return}
 save(path.join(dir,'invite.json'),{peer,expires:Date.now()+90000,name:'联调笔记本',control:true,hash:digest(secret)})
 fs.writeFileSync(path.join(dir,'code-v2'),'AH1-'+peer+'-'+fp+'-'+secret)
 console.log('ready')
})
setTimeout(()=>process.exit(),90000)
