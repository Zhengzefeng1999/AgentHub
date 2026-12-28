import fs from 'node:fs'
import path from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {
 parseRelSegments,isSensitiveRelPath,resolveSafePath
} from './workspace-files.mjs'

const execFileAsync=promisify(execFile)

export const MAX_GIT_SUMMARY_FILES=200
export const DEFAULT_MAX_DIFF_BYTES=128*1024
export const MAX_DIFF_BYTES=256*1024
const GIT_TIMEOUT_MS=6000

const SAFE_GIT_PREFIX=[
 '-c','diff.external=',
 '-c','core.fsmonitor=false',
 '-c','core.quotepath=false',
 '-c','gc.auto=0',
 '-c','diff.mnemonicPrefix=false',
 '-c','color.ui=false',
 '--no-pager'
]

function err(status,message){
 return Object.assign(Error(message),{status})
}

function safeGitEnv(){
 return {
  ...process.env,
  GIT_EXTERNAL_DIFF:'',
  GIT_PAGER:'',
  GIT_TERMINAL_PROMPT:'0',
  GIT_CONFIG_NOSYSTEM:'1',
  LC_ALL:'C'
 }
}

async function runGit(cwd,args,{maxBuffer=2*1024*1024,allowExit1=false}={}){
 try{
  const {stdout,stderr}=await execFileAsync('git',[...SAFE_GIT_PREFIX,...args],{
   cwd,
   encoding:'utf8',
   windowsHide:true,
   timeout:GIT_TIMEOUT_MS,
   maxBuffer,
   env:safeGitEnv()
  })
  return {ok:true,code:0,stdout:String(stdout||''),stderr:String(stderr||'')}
 }catch(e){
  if(e?.code==='ENOENT'){
   return {ok:false,notInstalled:true,code:-1,stdout:'',stderr:'git_unavailable'}
  }
  if(allowExit1&&e?.code===1){
   return {ok:true,code:1,stdout:String(e.stdout||''),stderr:String(e.stderr||'')}
  }
  return {
   ok:false,
   notInstalled:false,
   code:typeof e?.code==='number'?e.code:-1,
   stdout:String(e?.stdout||''),
   stderr:String(e?.stderr||e?.message||'')
  }
 }
}

function isWithinReal(rootReal,targetReal){
 const r=process.platform==='win32'?rootReal.toLowerCase():rootReal
 const t=process.platform==='win32'?targetReal.toLowerCase():targetReal
 if(t===r)return true
 const sep=r.endsWith(path.sep)?'':path.sep
 return t.startsWith(r+sep)
}

async function resolveGitContext(rootDir){
 if(!rootDir||typeof rootDir!=='string')throw err(404,'missing')
 let rootReal
 try{
  rootReal=fs.realpathSync(rootDir)
  if(!fs.statSync(rootReal).isDirectory())throw err(404,'missing')
 }catch(e){
  if(e?.status)throw e
  throw err(404,'missing')
 }
 const topRes=await runGit(rootReal,['rev-parse','--show-toplevel'])
 if(topRes.notInstalled){
  return {available:false,isRepo:false,reason:'git_unavailable',rootReal}
 }
 if(!topRes.ok||!topRes.stdout.trim()){
  return {available:true,isRepo:false,reason:'not_git_repo',rootReal}
 }
 let repoTopReal
 try{
  repoTopReal=fs.realpathSync(topRes.stdout.trim())
 }catch{
  return {available:true,isRepo:false,reason:'not_git_repo',rootReal}
 }
 // Compute POSIX subPrefix from repoTopReal -> rootReal
 const relFromTop=path.relative(repoTopReal,rootReal).replace(/\\/g,'/')
 if(relFromTop.startsWith('..')||path.isAbsolute(relFromTop)){
  return {available:true,isRepo:false,reason:'not_git_repo',rootReal}
 }
 const subPrefix=(relFromTop&&relFromTop!=='.')?relFromTop.replace(/\/+$/,''):''

 // Baseline revision & branch
 const headRes=await runGit(rootReal,['rev-parse','HEAD'])
 const hasHead=headRes.ok&&/^[0-9a-f]{40}$/i.test(headRes.stdout.trim())
 const baselineSha=hasHead?headRes.stdout.trim():''
 const baselineShort=hasHead?baselineSha.slice(0,7):'unborn'
 const branchRes=await runGit(rootReal,['rev-parse','--abbrev-ref','HEAD'])
 const branch=branchRes.ok&&branchRes.stdout.trim()?branchRes.stdout.trim():(hasHead?'HEAD':'unborn')

 return {
  available:true,
  isRepo:true,
  reason:'',
  rootReal,
  repoTopReal,
  subPrefix,
  hasHead,
  baselineSha,
  baselineShort,
  branch
 }
}

function mapRepoRelToScopedRel(repoRel,subPrefix,rootReal){
 const clean=String(repoRel||'').replace(/\\/g,'/').replace(/^\/+/,'')
 if(!clean)return null
 let scoped=clean
 if(subPrefix){
  const pref=subPrefix+'/'
  const matched=process.platform==='win32'
   ?clean.toLowerCase().startsWith(pref.toLowerCase())
   :clean.startsWith(pref)
  if(!matched)return null
  scoped=clean.slice(pref.length)
 }
 let segs
 try{segs=parseRelSegments(scoped)}catch{return null}
 if(!segs.length)return null
 const relPath=segs.join('/')
 if(isSensitiveRelPath(relPath))return null
 const full=path.join(rootReal,...segs)
 if(!isWithinReal(rootReal,full))return null
 // If file currently exists on disk, verify realpath stays inside rootReal & is non-sensitive
 try{
  const st=fs.lstatSync(full)
  if(st.isSymbolicLink()||st.isFile()||st.isDirectory()){
   const real=fs.realpathSync(full)
   if(!isWithinReal(rootReal,real))return null
   const realRel=path.relative(rootReal,real)
   if(realRel&&isSensitiveRelPath(realRel))return null
  }
 }catch(e){
  if(e?.code!=='ENOENT')return null
 }
 return relPath
}

function classifyStatusCode(xy){
 const x=xy[0]||' '
 const y=xy[1]||' '
 if(x==='?'&&y==='?')return {status:'untracked',staged:false,unstaged:true}
 const staged=x!==' '&&x!=='?'
 const unstaged=y!==' '
 const primary=x!==' '&&x!=='?'?x:y
 if(primary==='R')return {status:'renamed',staged,unstaged}
 if(primary==='C')return {status:'copied',staged,unstaged}
 if(primary==='A')return {status:'added',staged,unstaged}
 if(primary==='D')return {status:'deleted',staged,unstaged}
 if(primary==='T')return {status:'typechange',staged,unstaged}
 return {status:'modified',staged,unstaged}
}

export function parsePorcelainZ(raw){
 const out=[]
 const tokens=String(raw||'').split('\0')
 for(let i=0;i<tokens.length;i++){
  const tok=tokens[i]
  if(!tok||tok.length<4)continue
  const xy=tok.slice(0,2)
  const filePath=tok.slice(3)
  let oldPath=''
  if(xy[0]==='R'||xy[0]==='C'||xy[1]==='R'||xy[1]==='C'){
   oldPath=tokens[i+1]||''
   i++
  }
  out.push({xy,path:filePath,oldPath})
 }
 return out
}

function parseNumstatZ(raw){
 const map=new Map()
 const tokens=String(raw||'').split('\0')
 for(let i=0;i<tokens.length;i++){
  const tok=tokens[i]
  if(!tok)continue
  const tab1=tok.indexOf('\t')
  if(tab1<0)continue
  const tab2=tok.indexOf('\t',tab1+1)
  if(tab2<0)continue
  const addStr=tok.slice(0,tab1)
  const delStr=tok.slice(tab1+1,tab2)
  let filePath=tok.slice(tab2+1)
  // For renames in `diff --numstat -z`, filePath is empty and followed by oldPath\0newPath\0
  if(!filePath){
   const _old=tokens[i+1]||''
   const _new=tokens[i+2]||''
   i+=2
   filePath=_new||_old
  }
  if(!filePath)continue
  const isBinary=(addStr==='-'||delStr==='-')
  const additions=isBinary?0:(parseInt(addStr,10)||0)
  const deletions=isBinary?0:(parseInt(delStr,10)||0)
  map.set(filePath.replace(/\\/g,'/'),{isBinary,additions,deletions})
 }
 return map
}

function probeFileStatAndBinary(fullPath){
 let fd
 try{fd=fs.openSync(fullPath,'r')}catch{return {exists:false,size:0,mtimeMs:0,isBinary:false}}
 try{
  const st=fs.fstatSync(fd)
  if(!st.isFile())return {exists:false,size:0,mtimeMs:0,isBinary:false}
  const n=Math.min(st.size,8192)
  const buf=Buffer.alloc(n)
  if(n>0)fs.readSync(fd,buf,0,n,0)
  return {exists:true,size:st.size,mtimeMs:Math.round(st.mtimeMs||0),isBinary:buf.includes(0)}
 }finally{fs.closeSync(fd)}
}

export function parseUnifiedDiffHunks(rawDiff,{maxBytes=DEFAULT_MAX_DIFF_BYTES}={}){
 const cap=Math.max(4096,Math.min(MAX_DIFF_BYTES,Number(maxBytes)||DEFAULT_MAX_DIFF_BYTES))
 const src=String(rawDiff||'')
 let truncated=false
 let text=src
 if(Buffer.byteLength(src,'utf8')>cap){
  truncated=true
  // Truncate cleanly on UTF-8 byte boundary and last complete newline
  const buf=Buffer.from(src,'utf8').subarray(0,cap)
  text=buf.toString('utf8')
  const lastNl=text.lastIndexOf('\n')
  if(lastNl>0)text=text.slice(0,lastNl)
 }
 const lines=text.split(/\r?\n/)
 const hunks=[]
 let cur=null
 let oldNo=0,newNo=0
 let isBinary=false
 for(const ln of lines){
  if(/^Binary files .+ differ$/i.test(ln)||/^GIT binary patch$/i.test(ln)){
   isBinary=true
   continue
  }
  const m=ln.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/)
  if(m){
   if(cur)hunks.push(cur)
   oldNo=parseInt(m[1],10)||0
   const oldLines=m[2]!==undefined?parseInt(m[2],10):1
   newNo=parseInt(m[3],10)||0
   const newLines=m[4]!==undefined?parseInt(m[4],10):1
   cur={
    index:hunks.length,
    header:ln,
    oldStart:oldNo,
    oldLines,
    newStart:newNo,
    newLines,
    lines:[],
    rawLines:[ln]
   }
   continue
  }
  if(!cur)continue
  if(ln.startsWith('+')&&!ln.startsWith('+++')){
   cur.lines.push({type:'add',oldNo:null,newNo:newNo++,text:ln.slice(1)})
   cur.rawLines.push(ln)
  }else if(ln.startsWith('-')&&!ln.startsWith('---')){
   cur.lines.push({type:'del',oldNo:oldNo++,newNo:null,text:ln.slice(1)})
   cur.rawLines.push(ln)
  }else if(ln.startsWith(' ')){
   cur.lines.push({type:'ctx',oldNo:oldNo++,newNo:newNo++,text:ln.slice(1)})
   cur.rawLines.push(ln)
  }else if(ln.startsWith('\\')){
   cur.lines.push({type:'meta',oldNo:null,newNo:null,text:ln})
   cur.rawLines.push(ln)
  }
 }
 if(cur)hunks.push(cur)
 return {
  isBinary,
  truncated,
  hunks:hunks.map(h=>({
   index:h.index,
   header:h.header,
   oldStart:h.oldStart,
   oldLines:h.oldLines,
   newStart:h.newStart,
   newLines:h.newLines,
   lines:h.lines,
   raw:h.rawLines.join('\n')
  }))
 }
}

export async function getGitSummary(rootDir,{activeTasksCount=0,attributedFiles=null}={}){
 const observedAt=Date.now()
 const ctx=await resolveGitContext(rootDir)
 if(!ctx.available||!ctx.isRepo){
  return {
   ok:true,
   available:ctx.available,
   isRepo:false,
   reason:ctx.reason,
   observedAt,
   files:[],
   counts:{total:0,staged:0,unstaged:0,untracked:0},
   truncated:false
  }
 }
 const [stRes,unstagedNumRes,stagedNumRes]=await Promise.all([
  // Run status without subdir pathspec so cross-root renames (outside->inside) retain full oldPath metadata,
  // then strictly filter BOTH newPath and oldPath to ctx.subPrefix inside Node!
  runGit(ctx.rootReal,['status','--porcelain=v1','-z','-uall']),
  runGit(ctx.rootReal,['diff','--no-ext-diff','--no-textconv','--numstat','-z','--','.']),
  // L1: `git diff --cached` works on unborn repos too (shows newly staged additions)!
  runGit(ctx.rootReal,['diff','--cached','--no-ext-diff','--no-textconv','--numstat','-z','--','.'])
 ])
 if(!stRes.ok){
  return {
   ok:true,available:true,isRepo:true,reason:'git_status_failed',observedAt,
   baselineSha:ctx.baselineSha,baselineShort:ctx.baselineShort,branch:ctx.branch,
   files:[],counts:{total:0,staged:0,unstaged:0,untracked:0},truncated:false
  }
 }
 const unstagedStats=parseNumstatZ(unstagedNumRes.ok?unstagedNumRes.stdout:'')
 const stagedStats=parseNumstatZ(stagedNumRes.ok?stagedNumRes.stdout:'')
 const parsed=parsePorcelainZ(stRes.stdout)
 const files=[]
 let filteredOutCount=0
 for(const rec of parsed){
  const relPath=mapRepoRelToScopedRel(rec.path,ctx.subPrefix,ctx.rootReal)
  if(!relPath){filteredOutCount++;continue}
  let oldRelPath=''
  if(rec.oldPath){
   const mappedOld=mapRepoRelToScopedRel(rec.oldPath,ctx.subPrefix,ctx.rootReal)
   if(!mappedOld){filteredOutCount++;continue}
   oldRelPath=mappedOld
  }
  const cls=classifyStatusCode(rec.xy)
  const fullPath=path.join(ctx.rootReal,...relPath.split('/'))
  const probe=cls.status==='deleted'?{exists:false,size:0,mtimeMs:0,isBinary:false}:probeFileStatAndBinary(fullPath)
  const repoKey=rec.path.replace(/\\/g,'/')
  const uStat=unstagedStats.get(repoKey)
  const sStat=stagedStats.get(repoKey)
  const isBinary=!!(uStat?.isBinary||sStat?.isBinary||probe.isBinary)
  const additions=(uStat?.additions||0)+(sStat?.additions||0)
  const deletions=(uStat?.deletions||0)+(sStat?.deletions||0)
  const fileVersion=probe.exists?`${probe.size}:${probe.mtimeMs}`:`deleted:${ctx.baselineShort}`
  files.push({
   relPath,
   ...(oldRelPath?{oldRelPath}:{}),
   status:cls.status,
   staged:cls.staged,
   unstaged:cls.unstaged,
   isBinary,
   additions,
   deletions,
   size:probe.size,
   mtimeMs:probe.mtimeMs,
   fileVersion
  })
 }
 const truncated=files.length>MAX_GIT_SUMMARY_FILES
 const slice=files.slice(0,MAX_GIT_SUMMARY_FILES)

 // Honesty rule: ONLY label 'turn' when single task AND verifiable attribution covers all changes; otherwise 'workspace'!
 const hasVerifiableSingleTurn=activeTasksCount===1
  &&Array.isArray(attributedFiles)
  &&attributedFiles.length>0
  &&slice.length>0
  &&slice.every(f=>attributedFiles.includes(f.relPath))
 const attribution=hasVerifiableSingleTurn?'turn':'workspace'
 const attributionLabel=attribution==='turn'?'本轮改动':'工作区改动'

 return {
  ok:true,
  available:true,
  isRepo:true,
  reason:'',
  baselineSha:ctx.baselineSha,
  baselineShort:ctx.baselineShort,
  branch:ctx.branch,
  observedAt,
  attribution,
  attributionLabel,
  activeTasksCount:Math.max(0,Number(activeTasksCount)||0),
  counts:{
   total:files.length,
   staged:files.filter(f=>f.staged).length,
   unstaged:files.filter(f=>f.unstaged&&f.status!=='untracked').length,
   untracked:files.filter(f=>f.status==='untracked').length
  },
  filteredOutCount,
  truncated,
  files:slice
 }
}

export async function getGitFileDiff(rootDir,{relPath='',scope='all',maxBytes=DEFAULT_MAX_DIFF_BYTES}={}){
 const observedAt=Date.now()
 if(!['all','staged','unstaged'].includes(scope))throw err(400,'invalid')
 const {rootReal,fullPath,relPath:safeRel}=resolveSafePath(rootDir,relPath,{allowMissing:true})
 if(!safeRel)throw err(400,'notFile')
 // If file exists on disk, re-verify realpath stays inside rootReal & non-sensitive
 let existsOnDisk=false
 try{
  const real=fs.realpathSync(fullPath)
  if(!isWithinReal(rootReal,real))throw err(403,'pathDenied')
  const realRel=path.relative(rootReal,real)
  if(realRel&&isSensitiveRelPath(realRel))throw err(403,'sensitiveFile')
  existsOnDisk=fs.statSync(real).isFile()
 }catch(e){
  if(e?.status)throw e
  if(e?.code!=='ENOENT')throw err(403,'pathDenied')
 }

 const ctx=await resolveGitContext(rootDir)
 if(!ctx.available||!ctx.isRepo){
  return {ok:true,available:ctx.available,isRepo:false,reason:ctx.reason,observedAt,relPath:safeRel,hunks:[]}
 }

 // Re-check full repo status (no pathspec) so cross-root renames (outside->inside) expose their true oldPath!
 const stRes=await runGit(ctx.rootReal,['status','--porcelain=v1','-z','-uall'])
 const stRecs=stRes.ok?parsePorcelainZ(stRes.stdout):[]
 let rec=null
 for(const item of stRecs){
  const mapped=mapRepoRelToScopedRel(item.path,ctx.subPrefix,ctx.rootReal)
  if(mapped&&mapped.toLowerCase()===safeRel.toLowerCase()){
   if(item.oldPath){
    const mappedOld=mapRepoRelToScopedRel(item.oldPath,ctx.subPrefix,ctx.rootReal)
    if(!mappedOld)throw err(403,'pathDenied')
    item._oldScoped=mappedOld
   }
   rec=item
   break
  }
 }
 const cls=rec?classifyStatusCode(rec.xy):{status:existsOnDisk?'modified':'deleted',staged:false,unstaged:false}
 const probe=existsOnDisk?probeFileStatAndBinary(fullPath):{exists:false,size:0,mtimeMs:0,isBinary:false}
 const fileVersion=probe.exists?`${probe.size}:${probe.mtimeMs}`:`deleted:${ctx.baselineShort}`

 // Untracked file: synthesize bounded read-only addition hunk (rejecting binary)
 if(cls.status==='untracked'){
  if(!existsOnDisk)throw err(404,'missing')
  if(probe.isBinary){
   return {
    ok:true,available:true,isRepo:true,relPath:safeRel,status:'untracked',scope,
    baselineSha:ctx.baselineSha,baselineShort:ctx.baselineShort,branch:ctx.branch,
    observedAt,fileVersion,isBinary:true,truncated:false,hunks:[]
   }
  }
  const cap=Math.max(4096,Math.min(MAX_DIFF_BYTES,Number(maxBytes)||DEFAULT_MAX_DIFF_BYTES))
  const fd=fs.openSync(fullPath,'r')
  let content=''
  let truncated=false
  try{
   const st=fs.fstatSync(fd)
   const readLen=Math.min(st.size,cap)
   truncated=st.size>cap
   const buf=Buffer.alloc(readLen)
   let off=0
   while(off<readLen){const n=fs.readSync(fd,buf,off,readLen-off,off);if(n<=0)break;off+=n}
   content=buf.subarray(0,off).toString('utf8')
  }finally{fs.closeSync(fd)}
  const fileLines=content.split(/\r?\n/)
  const hLines=fileLines.map((t,i)=>({type:'add',oldNo:null,newNo:i+1,text:t}))
  const header=`@@ -0,0 +1,${fileLines.length} @@`
  return {
   ok:true,available:true,isRepo:true,relPath:safeRel,status:'untracked',scope,
   baselineSha:ctx.baselineSha,baselineShort:ctx.baselineShort,branch:ctx.branch,
   observedAt,fileVersion,isBinary:false,truncated,
   hunks:[{
    index:0,header,oldStart:0,oldLines:0,newStart:1,newLines:fileLines.length,
    lines:hLines,raw:[header,...fileLines.map(t=>'+'+t)].join('\n')
   }]
  }
 }

 // Tracked file diff: fixed read-only args only!
 // L1: On unborn repos (!ctx.hasHead), `scope==='all'` uses `--cached` so newly staged files show real hunks!
 const diffArgs=['diff','--no-ext-diff','--no-textconv','--no-color','--unified=3']
 if(scope==='staged'||(scope==='all'&&!ctx.hasHead))diffArgs.push('--cached')
 else if(scope==='all'&&ctx.hasHead)diffArgs.push('HEAD')
 diffArgs.push('--',safeRel)

 const diffRes=await runGit(ctx.rootReal,diffArgs,{maxBuffer:4*1024*1024})
 if(!diffRes.ok&&!diffRes.stdout){
  return {
   ok:true,available:true,isRepo:true,relPath:safeRel,status:cls.status,scope,
   ...(rec?._oldScoped?{oldRelPath:rec._oldScoped}:{}),
   baselineSha:ctx.baselineSha,baselineShort:ctx.baselineShort,branch:ctx.branch,
   observedAt,fileVersion,isBinary:probe.isBinary,truncated:false,hunks:[]
  }
 }
 const parsedDiff=parseUnifiedDiffHunks(diffRes.stdout,{maxBytes})
 return {
  ok:true,
  available:true,
  isRepo:true,
  relPath:safeRel,
  ...(rec?._oldScoped?{oldRelPath:rec._oldScoped}:{}),
  status:cls.status,
  staged:cls.staged,
  unstaged:cls.unstaged,
  scope,
  baselineSha:ctx.baselineSha,
  baselineShort:ctx.baselineShort,
  branch:ctx.branch,
  observedAt,
  fileVersion,
  isBinary:parsedDiff.isBinary||probe.isBinary,
  truncated:parsedDiff.truncated,
  hunks:parsedDiff.isBinary||probe.isBinary?[]:parsedDiff.hunks
 }
}
