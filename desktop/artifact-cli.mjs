import fs from 'node:fs'
import path from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {createArtifactStore} from './artifacts.mjs'
import {createLedger} from './ledger.mjs'
import {createUploadManager} from './uploads.mjs'
import {createOrchestrationBridge} from './orchestration.mjs'

const dir=process.env.AGENTHUB_HOME
if(!dir||!path.isAbsolute(dir)){
 console.error(JSON.stringify({error:'missing_home'}))
 process.exit(2)
}

function readPair(){
 try{
  const p=JSON.parse(fs.readFileSync(path.join(dir,'paired.json'),'utf8').replace(/^\uFEFF/,''))
  const pairId=(typeof p.pairId==='string'&&p.pairId)?p.pairId:String(p.hash||'').slice(0,16)
  return {
   ...p,
   pairId,
   artifacts:!!p.artifacts,
   collab:!!p.collab,
   allowedProjects:Array.isArray(p.allowedProjects)?p.allowedProjects.map(String).filter(Boolean):[]
  }
 }catch{return null}
}

function listPairTasks(pairId){
 const dbPath=path.join(dir,'tasks.sqlite')
 if(!pairId||!fs.existsSync(dbPath))return []
 const db=new DatabaseSync(dbPath,{readOnly:true})
 try{
  const rows=db.prepare(
   'SELECT task_id, kind, title, workspace, status, updated_at FROM runs WHERE pair_id=? ORDER BY updated_at DESC LIMIT 80'
  ).all(pairId)
  return rows.map(r=>({
   taskId:r.task_id,
   kind:r.kind,
   title:r.title||'未命名任务',
   workspace:r.workspace||'',
   status:r.status,
   updatedAt:r.updated_at
  }))
 }catch{
  return []
 }finally{
  try{db.close()}catch{}
 }
}

function findPairTask(pairId,taskId){
 if(!pairId||!taskId)return null
 return listPairTasks(pairId).find(t=>t.taskId===taskId)||null
}

const args=process.argv.slice(2)
const cmd=args[0]||''
const opts={}
const flags=new Set()
for(let i=1;i<args.length;i++){
 if(args[i].startsWith('--')){
  const key=args[i].slice(2)
  if(i+1<args.length&&!args[i+1].startsWith('--'))opts[key]=args[++i]
  else flags.add(key)
 }
}

if(cmd==='revoke-pair'){
 // F04: Shared full revocation cleanup used by desktop control panel (mirrors hub.mjs /forget)!
 const pair=readPair()
 const pairId=opts.pairId||pair?.pairId||''
 if(!pairId){
  console.log(JSON.stringify({ok:true,revokedArtifacts:0,invalidatedInteractions:0}))
  process.exit(0)
 }
 const artStore=createArtifactStore(dir)
 const ledger=createLedger(dir)
 const uploads=createUploadManager(dir)
 const orch=createOrchestrationBridge({dir})
 try{
  const revokedArtifacts=artStore.revokePairArtifacts(pairId)
  const invalidatedInteractions=ledger.invalidatePairInteractions(pairId,'revoked')
  uploads.invalidatePair(pairId)
  const removedLinks=orch.removeLinksForPair(pairId)
  console.log(JSON.stringify({ok:true,pairId,revokedArtifacts,invalidatedInteractions,removedLinks}))
 }finally{
  artStore.close();uploads.close();ledger.close()
 }
 process.exit(0)
}

const store=createArtifactStore(dir)
try{
 const pair=readPair()
 const pairId=opts.pairId||pair?.pairId||''
 const allowedProjects=pair?.allowedProjects||[]

 if(cmd==='tasks'){
  if(!pairId)throw Object.assign(Error('notPaired'),{status:400})
  const tasks=listPairTasks(pairId)
  console.log(JSON.stringify({
   ok:true,pairId,
   artifactsAllowed:!!pair?.artifacts,
   collabAllowed:!!pair?.collab,
   allowedProjects,
   tasks
  }))
 }else if(cmd==='list'){
  console.log(JSON.stringify({
   ok:true,pairId,
   artifactsAllowed:!!pair?.artifacts,
   allowedProjects,
   items:pairId?store.listArtifacts({pairId}):[]
  }))
 }else if(cmd==='publish'){
  if(!pairId)throw Object.assign(Error('notPaired'),{status:400})
  const taskId=String(opts.taskId||'').trim()
  const collabId=String(opts.collabId||'').trim()
  const strict=flags.has('strict')
  if(strict&&!taskId&&!collabId){
   throw Object.assign(Error('bindingRequired'),{status:400})
  }
  let project=String(opts.project||'').trim()
  if(taskId){
   const tk=findPairTask(pairId,taskId)
   if(!tk)throw Object.assign(Error('unknownTask'),{status:404})
   if(!project&&tk.workspace)project=tk.workspace
  }
  // F03: When project scope is restricted, refuse publishing artifacts whose project cannot be determined or is out of scope!
  if(allowedProjects.length){
   const allowSet=new Set(allowedProjects.map(p=>p.toLowerCase()))
   if(!project||!allowSet.has(project.toLowerCase())){
    throw Object.assign(Error('projectOutOfScope'),{status:403})
   }
  }
  const art=store.publishArtifact({
   pairId,
   sourcePath:opts.file||'',
   displayName:opts.name||'',
   taskId,
   collabId,
   originDevice:String(opts.originDevice||'').trim(),
   project,
   source:opts.source||'manual',
   acceptanceStatus:opts.acceptance||'unassessed',
   assessmentOutputHash:String(opts.assessmentHash||'').trim(),
   requireBinding:strict
  })
  console.log(JSON.stringify({ok:true,artifact:art}))
 }else if(cmd==='rebind'){
  if(!pairId)throw Object.assign(Error('notPaired'),{status:400})
  const taskId=String(opts.taskId||'').trim()
  const collabId=String(opts.collabId||'').trim()
  let project=String(opts.project||'').trim()
  if(taskId){
   const tk=findPairTask(pairId,taskId)
   if(!tk)throw Object.assign(Error('unknownTask'),{status:404})
   if(!project&&tk.workspace)project=tk.workspace
  }
  if(allowedProjects.length){
   const allowSet=new Set(allowedProjects.map(p=>p.toLowerCase()))
   if(!project||!allowSet.has(project.toLowerCase())){
    throw Object.assign(Error('projectOutOfScope'),{status:403})
   }
  }
  const art=store.rebindArtifact({
   artifactId:opts.id||opts.artifactId||'',
   pairId,taskId,collabId,
   originDevice:String(opts.originDevice||'').trim(),
   project
  })
  console.log(JSON.stringify({ok:true,artifact:art}))
 }else if(cmd==='link-collab'){
  if(!pairId)throw Object.assign(Error('notPaired'),{status:400})
  const collabId=String(opts.collabId||'').trim()
  const originDevice=String(opts.originDevice||'').trim()
  const originHost=String(opts.originHost||'').trim()
  const threadId=String(opts.threadId||'').trim()
  const hubTaskId=String(opts.taskId||'').trim()
  let project=String(opts.project||'').trim()
  let kind=String(opts.kind||'').trim()
  if(hubTaskId){
   const tk=findPairTask(pairId,hubTaskId)
   if(!tk)throw Object.assign(Error('unknownTask'),{status:404})
   if(!project&&tk.workspace)project=tk.workspace
   if(!kind&&tk.kind)kind=tk.kind
  }
  const orch=createOrchestrationBridge({dir})
  const link=orch.registerLink({pairId,collabId,originDevice,originHost,threadId,hubTaskId,kind,project})
  if(!link)throw Object.assign(Error('invalid'),{status:400})
  console.log(JSON.stringify({ok:true,link}))
 }else if(cmd==='revoke'){
  const ok=store.revokeArtifact(opts.id||opts.artifactId||'')
  console.log(JSON.stringify({ok}))
 }else if(cmd==='prune'){
  const count=store.pruneExpired()
  console.log(JSON.stringify({ok:true,pruned:count}))
 }else{
  console.error(JSON.stringify({error:'unknown_cmd'}))
  process.exit(2)
 }
}catch(e){
 console.error(JSON.stringify({error:e?.message||'failed',...(e?.extra||{})}))
 process.exit(1)
}finally{
 store.close()
}
