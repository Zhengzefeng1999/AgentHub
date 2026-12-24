import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createHash,randomBytes} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {codexTurn} from './direct.mjs'
import {stageWorkspaceFiles,cleanupWorkspaceCopies} from './history.mjs'
import {getHarness,detectToolVersion} from './harnesses.mjs'

// Issue D: Consume confirmed `parameters` events emitted by codexTurn/adapters so actualModel is accurately captured.
export function createProbeEventCollector(){
 let reply=''
 let actualModel=''
 return {
  onEvent(ev,val){
   if(ev==='delta')reply+=String(val||'')
   if(ev==='parameters'&&val&&typeof val==='object'&&val.confirmed&&typeof val.model==='string'&&val.model.trim()){
    actualModel=val.model.trim()
   }
  },
  get reply(){return reply},
  get actualModel(){return actualModel}
 }
}

export function mergeCapabilityProbeRecord(existingAll,tool,probeResult){
 const nextAll={...(existingAll&&typeof existingAll==='object'?existingAll:{})}
 const prev=(nextAll[tool]&&typeof nextAll[tool]==='object')?nextAll[tool]:{}
 // Item 3: Preserve per-capability provenance (toolVersion/model/probedAt) independently!
 // Migrate legacy flat fields ONLY with their original legacy version/model/probedAt — NEVER overwrite untested capabilities!
 const items={...(prev.items&&typeof prev.items==='object'?prev.items:{})}
 for(const k of ['approvals','userInput','images','files']){
  if(!items[k]&&['verified','unverified','unsupported','unavailable'].includes(prev[k])){
   const legacyModel=String(prev.model||'').trim()
   const cleanLegacy=legacyModel==='default'?'':legacyModel
   items[k]={
    status:prev[k],
    probedAt:typeof prev.probedAt==='string'?prev.probedAt:null,
    toolVersion:typeof prev.toolVersion==='string'?prev.toolVersion:'',
    requestedModel:cleanLegacy,
    actualModel:cleanLegacy,
    model:cleanLegacy,
    source:typeof prev.source==='string'?prev.source:'legacy-migrated'
   }
  }
 }
 const probedAt=probeResult.probedAt||new Date().toISOString()
 const toolVersion=String(probeResult.toolVersion||'').trim()
 const cleanModel=v=>{const s=String(v||'').trim();return s==='default'?'':s}
 const topRequested=cleanModel(probeResult.requestedModel??probeResult.model)
 const topActual=cleanModel(probeResult.actualModel??probeResult.confirmedModel)
 for(const k of ['files','images']){
  const r=probeResult.results?.[k]
  if(!r)continue
  const requestedModel=cleanModel(r.requestedModel??topRequested)
  const actualModel=cleanModel(r.actualModel??r.confirmedModel??topActual)
  items[k]={
   status:r.passed?'verified':'unverified',
   probedAt,
   toolVersion,
   requestedModel,
   actualModel,
   model:actualModel||requestedModel,
   source:'local-probe-script'
  }
 }
 nextAll[tool]={abort:'verified',items}
 return nextAll
}

function usage(){
 console.log('Usage: node desktop/probe-capabilities.mjs [--tool Codex] [--mode file|image|all] [--model <model>] [--write]')
}

async function main(){
const args=process.argv.slice(2)
let tool='Codex',mode='file',model='',write=false
for(let i=0;i<args.length;i++){
 if(args[i]==='--tool'&&args[i+1])tool=args[++i]
 else if(args[i]==='--mode'&&args[i+1])mode=args[++i]
 else if(args[i]==='--model'&&args[i+1])model=args[++i]
 else if(args[i]==='--write')write=true
 else if(args[i]==='-h'||args[i]==='--help'){usage();process.exit(0)}
}

const h=getHarness(tool)
if(!h||h.protocol!=='codex'){
 console.error(`Currently probe-capabilities.mjs supports live readback probing for Codex (got: ${tool})`)
 process.exit(2)
}

const dataDir=process.env.AGENTHUB_HOME
if(write&&(!dataDir||!path.isAbsolute(dataDir))){
 console.error('Missing absolute AGENTHUB_HOME for --write')
 process.exit(2)
}

function makeCodePng(outPath,code){
 // Render high-contrast visible text PNG using local Python + Pillow (same Python env as control.py)
 const py=[
  'from PIL import Image, ImageDraw, ImageFont',
  'import sys',
  'img = Image.new("RGB", (480, 140), (255, 255, 255))',
  'd = ImageDraw.Draw(img)',
  'font = None',
  'for p in [r"C:\\Windows\\Fonts\\consola.ttf", r"C:\\Windows\\Fonts\\arial.ttf"]:',
  '  try: font = ImageFont.truetype(p, 52); break',
  '  except Exception: pass',
  'if font is None: font = ImageFont.load_default()',
  'd.text((32, 42), sys.argv[2], fill=(0, 0, 0), font=font)',
  'img.save(sys.argv[1], "PNG")'
 ].join('\n')
 execFileSync('python',['-c',py,outPath,code],{windowsHide:true,timeout:15000})
}

async function runProbe(){
 const toolVersion=detectToolVersion(h)
 const tmpRoot=fs.mkdtempSync(path.join(os.tmpdir(),'ah-cap-probe-'))
 const wsDir=path.join(tmpRoot,'ws')
 fs.mkdirSync(wsDir,{recursive:true})
 const res={tool,toolVersion,requestedModel:model||'',actualModel:'',probedAt:new Date().toISOString(),results:{}}

 try{
  if(mode==='file'||mode==='all'){
   const docCode='DOC-'+randomBytes(3).toString('hex').toUpperCase()
   const srcPath=path.join(tmpRoot,'probe-doc.txt')
   const content=`AgentHub synthetic capability probe document.\nVERIFICATION_CODE=${docCode}\n`
   fs.writeFileSync(srcPath,content,'utf8')
   const sha=createHash('sha256').update(content).digest('hex')
   const {staged,created}=stageWorkspaceFiles(wsDir,[
    {uploadId:'probe'+randomBytes(4).toString('hex'),filename:'probe-doc.txt',filePath:srcPath,sha256:sha,isImage:false}
   ],tmpRoot)
   const col=createProbeEventCollector()
   const ac=new AbortController()
   const timer=setTimeout(()=>ac.abort(),60000)
   try{
    await codexTurn({
     cwd:wsDir,key:'',model,effort:'',
     text:'Please read the attached document in this workspace and reply with ONLY the exact VERIFICATION_CODE value.',
     attachments:staged,allowApprove:false,onInteraction:null,signal:ac.signal,command:h.command
    },col.onEvent,()=>{})
   }finally{
    clearTimeout(timer)
    cleanupWorkspaceCopies(created,tmpRoot)
   }
   const passed=col.reply.includes(docCode)
   res.results.files={passed,code:docCode,requestedModel:model||'',actualModel:col.actualModel,confirmedModel:col.actualModel,replySnippet:col.reply.trim().slice(0,120)}
   if(col.actualModel&&!res.actualModel)res.actualModel=col.actualModel
  }

  if(mode==='image'||mode==='all'){
   const imgCode='IMG-'+randomBytes(3).toString('hex').toUpperCase()
   const imgPath=path.join(tmpRoot,'probe-img.png')
   makeCodePng(imgPath,imgCode)
   const sha=createHash('sha256').update(fs.readFileSync(imgPath)).digest('hex')
   const col=createProbeEventCollector()
   const ac=new AbortController()
   const timer=setTimeout(()=>ac.abort(),60000)
   try{
    await codexTurn({
     cwd:wsDir,key:'',model,effort:'',
     text:'Please read the visible text code inside the attached image and reply with ONLY that exact code.',
     attachments:[{uploadId:'probeimg',filename:'probe-img.png',mimeType:'image/png',filePath:imgPath,sha256:sha,isImage:true}],
     allowApprove:false,onInteraction:null,signal:ac.signal,command:h.command
    },col.onEvent,()=>{})
   }finally{
    clearTimeout(timer)
   }
   const passed=col.reply.includes(imgCode)
   res.results.images={passed,code:imgCode,requestedModel:model||'',actualModel:col.actualModel,confirmedModel:col.actualModel,replySnippet:col.reply.trim().slice(0,120)}
   if(col.actualModel&&!res.actualModel)res.actualModel=col.actualModel
  }

  if(write){
   const capPath=path.join(dataDir,'capabilities.json')
   let existing={}
   if(fs.existsSync(capPath)){
    try{existing=JSON.parse(fs.readFileSync(capPath,'utf8').replace(/^\uFEFF/,''))}catch{}
   }
   const updated=mergeCapabilityProbeRecord(existing,tool,res)
   const tmp=capPath+'.tmp'
   fs.writeFileSync(tmp,JSON.stringify(updated,null,2),'utf8')
   fs.renameSync(tmp,capPath)
   res.writtenTo=capPath
  }
  console.log(JSON.stringify(res,null,2))
 }finally{
  try{fs.rmSync(tmpRoot,{recursive:true,force:true,maxRetries:6,retryDelay:250})}catch{}
 }
}

await runProbe()
}

if(process.argv[1]&&path.resolve(process.argv[1])===path.resolve(fileURLToPath(import.meta.url))){
 main().catch(e=>{
  console.error(e?.message||e)
  process.exit(1)
 })
}
