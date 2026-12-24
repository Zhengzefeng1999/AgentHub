import fs from 'node:fs'
import path from 'node:path'
import {createArtifactStore} from './artifacts.mjs'

const dir=process.env.AGENTHUB_HOME
if(!dir||!path.isAbsolute(dir)){
 console.error(JSON.stringify({error:'missing_home'}))
 process.exit(2)
}

function readPairId(){
 try{
  const p=JSON.parse(fs.readFileSync(path.join(dir,'paired.json'),'utf8').replace(/^\uFEFF/,''))
  return (typeof p.pairId==='string'&&p.pairId)?p.pairId:String(p.hash||'').slice(0,16)
 }catch{return ''}
}

const args=process.argv.slice(2)
const cmd=args[0]||''
const opts={}
for(let i=1;i<args.length;i++){
 if(args[i].startsWith('--')&&i+1<args.length){
  opts[args[i].slice(2)]=args[++i]
 }
}

const store=createArtifactStore(dir)
try{
 if(cmd==='list'){
  const pairId=opts.pairId||readPairId()
  console.log(JSON.stringify({ok:true,pairId,items:pairId?store.listArtifacts({pairId}):[]}))
 }else if(cmd==='publish'){
  const pairId=opts.pairId||readPairId()
  if(!pairId)throw Object.assign(Error('notPaired'),{status:400})
  const art=store.publishArtifact({
   pairId,
   sourcePath:opts.file||'',
   displayName:opts.name||'',
   taskId:opts.taskId||'',
   collabId:opts.collabId||'',
   project:opts.project||'',
   source:opts.source||'manual',
   acceptanceStatus:opts.acceptance||'unassessed'
  })
  console.log(JSON.stringify({ok:true,artifact:art}))
 }else if(cmd==='revoke'){
  const ok=store.revokeArtifact(opts.id||'')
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
