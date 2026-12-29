/** Optional offline integration against the installed Pi Web SDK. No model or network requests. */
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {DatabaseSync} from 'node:sqlite'
import {makeCore} from '../desktop/hub.mjs'
import {digest,parsePiContextMessages} from '../desktop/history.mjs'
import {setup} from '../desktop/pi-followup-setup.mjs'
import {piTarget,putPiItem} from '../desktop/pi-followup.mjs'
const root=process.env.PI_WEB_ROOT||join(process.env.APPDATA,'npm/node_modules/@agegr/pi-web')
const load=rel=>import(pathToFileURL(join(root,'node_modules/@earendil-works',rel)))
const {SessionManager,DefaultResourceLoader,createAgentSession}=await load('pi-coding-agent/dist/index.js')
const {ModelRuntime}=await load('pi-coding-agent/dist/core/model-runtime.js')
const {createAssistantMessageEventStream}=await load('pi-ai/dist/utils/event-stream.js')
const {fauxAssistantMessage,fauxText}=await load('pi-ai/dist/providers/faux.js')
const dir=mkdtempSync(join(tmpdir(),'agenthub-pi-test-'))
const core=makeCore({dir,adapter:{}})
const auth={pairId:'test',control:true}
writeFileSync(join(dir,'paired.json'),JSON.stringify(auth))
const db=new DatabaseSync(join(dir,'receipts.sqlite'))
const sm=SessionManager.inMemory(dir)
const id=digest('Pi|'+sm.getSessionId())
const rt=await ModelRuntime.create({authPath:join(dir,'auth.json'),modelsPath:join(dir,'models.json')})
const model=rt.getModel('openai','gpt-4o')
assert.ok(model)
const contexts=[]
rt.hasConfiguredAuth=()=>true
rt.streamSimple=(_,ctx)=>{
 contexts.push(ctx.messages)
 const stream=createAssistantMessageEventStream()
 const message=fauxAssistantMessage([fauxText('answer '+contexts.length)])
 const target=piTarget(db,id)
 if(contexts.length===1){
  assert.ok(target)
  for(const mode of ['queue','steer']){
   putPiItem(db,{id,mode,instance:target.instanceId,turn:target.turnId,cid:mode,text:'sample '+mode,auth,reqHash:mode},()=>assert.fail('rejected'))
  }
 }
 if(contexts.length>3)throw Error('unexpected continuation')
 stream.push({type:'start',partial:message})
 stream.push({type:'done',reason:'stop',message})
 stream.end()
 return stream
}
const config={agentDir:dir,dir,root}
assert.equal(setup('install',config),'installed')
assert.equal(setup('status',config),'installed')
process.env.PI_WEB_HOSTNAME='127.0.0.1'
process.chdir(root)
const loader=new DefaultResourceLoader({cwd:dir,agentDir:dir,noExtensions:false,noSkills:true,noThemes:true,noContextFiles:true,noPromptTemplates:true})
await loader.reload()
assert.equal(loader.getExtensions().errors.length,0)
assert.ok(loader.getExtensions().extensions.length)
const {session}=await createAgentSession({cwd:dir,agentDir:dir,modelRuntime:rt,model,resourceLoader:loader,sessionManager:sm,noTools:'all'})
try{
 await session.bindExtensions({onError:e=>console.error('extension',e.error)})
 await session.prompt('test')
 const rows=db.prepare('select status,reason from queue_items').all()
 console.log('requests',contexts.length,'receipts',rows)
 assert.equal(contexts.length,3)
 assert.deepEqual(contexts.map(ms=>ms.filter(m=>m.role==='user').flatMap(m=>typeof m.content==='string'?[m.content]:m.content.map(c=>c.text)).filter(t=>t?.startsWith('sample '))),[[],['sample steer'],['sample steer','sample queue']])
 assert.equal(parsePiContextMessages(sm.buildSessionContext().messages).filter(m=>m.role==='user').length,3)
 assert.deepEqual(rows.map(r=>r.status),['executed','executed'])
 assert.equal(piTarget(db,id),null)
}finally{await session.dispose();db.close();core.close();assert.equal(setup('uninstall',config),'removed')}
