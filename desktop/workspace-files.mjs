import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createHash,randomBytes} from 'node:crypto'

export const MAX_LIST_ENTRIES=500
export const MAX_SCAN_ENTRIES=2000
export const MAX_TEXT_BYTES=512*1024
export const MAX_IMAGE_BYTES=5*1024*1024

const IMAGE_MIME={
 '.png':'image/png',
 '.jpg':'image/jpeg',
 '.jpeg':'image/jpeg',
 '.webp':'image/webp',
 '.gif':'image/gif'
}

const TEXT_EXTS=new Set([
 '.txt','.md','.markdown','.html','.htm','.json','.jsonl','.csv','.tsv',
 '.xml','.yaml','.yml','.toml','.ini','.cfg','.conf','.log',
 '.py','.js','.mjs','.cjs','.ts','.tsx','.jsx','.css','.scss','.less',
 '.sql','.sh','.bash','.zsh','.ps1','.bat','.cmd',
 '.java','.kt','.go','.rs','.c','.h','.cpp','.hpp','.cs','.rb','.php',
 '.swift','.r','.tex','.bib','.svg','.vue','.svelte','.graphql','.proto',
 '.gitignore','.gitattributes','.editorconfig','.dockerignore','.npmrc_example'
])

const TEXT_BASENAMES=new Set([
 'readme','license','notice','makefile','dockerfile','cmakelists.txt','changelog','authors','contributing'
])

const SENSITIVE_EXACT=new Set([
 '.env','credentials.json','secrets.json','secrets.yaml','secrets.yml','secrets.toml',
 'paired.json','invite.json','easytier.json','tunnel.json','remote-agents.json',
 'harnesses.json','settings.json','capabilities.json',
 '.netrc','.npmrc','.pypirc','.git-credentials','.gitconfig',
 'auth.json','token.json','cookies.json','oauth_creds.json','google_accounts.json','.credentials.json',
 'id_rsa','id_ed25519','id_ecdsa','id_dsa','known_hosts','authorized_keys'
])

const SENSITIVE_EXTS=new Set([
 '.key','.pem','.p12','.pfx','.jks','.keystore','.kdbx','.crt','.sqlite','.sqlite3','.db'
])

const SENSITIVE_DIRS=new Set([
 '.git','.ssh','.gnupg','.aws','.kube','.docker','.azure','.gcloud','.claude','.gemini','.codex','.agentctl'
])

const WIN_RESERVED_RE=/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i

const DISALLOWED_SAVE_EXTS=new Set([
 '.bat','.cmd','.vbs','.vbe','.wsf','.wsh','.hta','.reg','.exe','.dll','.msi','.com','.scr','.pif','.ps1','.psm1','.sh','.svg','.lnk','.url','.inf'
])

function err(status,message){
 return Object.assign(Error(message),{status})
}

export function rootIdFor(dir){
 const clean=path.resolve(String(dir||'')).toLowerCase()
 return createHash('sha256').update(clean).digest('hex').slice(0,16)
}

function normSegForCheck(seg){
 return String(seg||'').trim().replace(/[. ]+$/,'').toLowerCase()
}

export function isSensitiveName(name){
 const low=normSegForCheck(name)
 if(!low)return false
 if(SENSITIVE_EXACT.has(low))return true
 if(low.startsWith('.env.'))return true
 if(low.startsWith('id_rsa.')||low.startsWith('id_ed25519.')||low.startsWith('id_ecdsa.')||low.startsWith('id_dsa.'))return true
 if(low.startsWith('service-account')&&low.endsWith('.json'))return true
 const ext=path.extname(low)
 if(ext&&SENSITIVE_EXTS.has(ext))return true
 return false
}

export function isSensitiveRelPath(relPath){
 const segs=String(relPath||'').split(/[\\/]+/).filter(Boolean)
 for(const raw of segs){
  const s=normSegForCheck(raw)
  if(SENSITIVE_DIRS.has(s))return true
  if(isSensitiveName(s))return true
 }
 return false
}

function isWithin(rootReal,targetReal){
 const r=process.platform==='win32'?rootReal.toLowerCase():rootReal
 const t=process.platform==='win32'?targetReal.toLowerCase():targetReal
 if(t===r)return true
 const sep=r.endsWith(path.sep)?'':path.sep
 return t.startsWith(r+sep)
}

function isDisallowedWorkspaceRoot(realDir){
 const norm=realDir.replace(/\\/g,'/').replace(/\/+$/,'')
 const low=norm.toLowerCase()
 // Never expose drive root (e.g. C:, D:, /) or sensitive dot-directory roots (e.g. ~/.codex, ~/.ssh)
 if(!norm||/^[a-z]:$/i.test(norm))return true
 if(SENSITIVE_DIRS.has(normSegForCheck(path.basename(norm))))return true
 // Never expose user profile root (os.homedir()) or AGENTHUB_HOME or AppData
 try{
  const homeReal=fs.realpathSync(os.homedir()).replace(/\\/g,'/').replace(/\/+$/,'').toLowerCase()
  if(low===homeReal)return true
  if(low===homeReal+'/appdata'||low===homeReal+'/appdata/local'||low===homeReal+'/appdata/roaming'||low.startsWith(homeReal+'/appdata/roaming/')||low===homeReal+'/appdata/locallow'||low.startsWith(homeReal+'/appdata/locallow/')||low.startsWith(homeReal+'/appdata/local/agenthub')||low.startsWith(homeReal+'/appdata/local/microsoft'))return true
 }catch{}
 try{
  const ahHome=process.env.AGENTHUB_HOME
  if(ahHome&&fs.existsSync(ahHome)){
   const ahReal=fs.realpathSync(ahHome).replace(/\\/g,'/').replace(/\/+$/,'').toLowerCase()
   if(low===ahReal||low.startsWith(ahReal+'/'))return true
  }
 }catch{}
 return false
}

export function parseRelSegments(rawRel){
 const s=String(rawRel||'').trim()
 if(!s||s==='.'||s==='./')return []
 if(s.length>1024||/[\x00-\x1f\x7f]/.test(s))throw err(400,'invalid')
 if(s.startsWith('/')||s.startsWith('\\')||/^[a-zA-Z]:/.test(s))throw err(403,'pathDenied')
 const segs=s.replace(/\\/g,'/').split('/').filter(x=>x&&x!=='.')
 for(const seg of segs){
  if(seg==='..'||seg.includes(':')||seg.includes('\0'))throw err(403,'pathDenied')
  // Reject trailing dot or space (Windows strips them silently, enabling denylist bypass!)
  if(/[. ]$/.test(seg))throw err(403,'pathDenied')
  if(WIN_RESERVED_RE.test(seg))throw err(403,'pathDenied')
 }
 return segs
}

export function resolveSafePath(rootDir,rawRel='',{allowMissing=false}={}){
 if(!rootDir||typeof rootDir!=='string')throw err(404,'missing')
 let rootReal
 try{
  rootReal=fs.realpathSync(rootDir)
  if(!fs.statSync(rootReal).isDirectory())throw err(404,'missing')
 }catch(e){
  if(e?.status)throw e
  throw err(404,'missing')
 }
 const segs=parseRelSegments(rawRel)
 const relPath=segs.join('/')
 if(relPath&&isSensitiveRelPath(relPath))throw err(403,'sensitiveFile')
 const candidate=segs.length?path.join(rootReal,...segs):rootReal
 if(!isWithin(rootReal,candidate))throw err(403,'pathDenied')
 if(allowMissing){
  return {rootReal,fullPath:candidate,relPath,segs}
 }
 let real
 try{
  real=fs.realpathSync(candidate)
 }catch(e){
  if(e?.code==='ENOENT')throw err(404,'missing')
  throw err(403,'pathDenied')
 }
 if(!isWithin(rootReal,real))throw err(403,'pathDenied')
 // B2: Re-check sensitivity on the canonical post-realpath relative path (defeats 8.3 short names & intra-workspace symlinks!)
 const realRel=path.relative(rootReal,real)
 if(realRel&&isSensitiveRelPath(realRel))throw err(403,'sensitiveFile')
 return {rootReal,fullPath:real,relPath,segs}
}

export function listWorkspaceRoots(rawItems,{allowedProjects=[]}={}){
 const hasAllow=Array.isArray(allowedProjects)&&allowedProjects.length>0
 const allowLower=hasAllow?new Set(allowedProjects.map(x=>String(x||'').trim().toLowerCase()).filter(Boolean)):null
 const byReal=new Map()
 for(const item of rawItems||[]){
  const dir=typeof item==='string'?item:item?.dir
  const pids=typeof item==='object'&&Array.isArray(item?.projectIds)?item.projectIds:[]
  if(!dir||typeof dir!=='string')continue
  let real
  try{
   real=fs.realpathSync(dir)
   if(!fs.statSync(real).isDirectory())continue
  }catch{continue}
  if(isDisallowedWorkspaceRoot(real))continue
  const key=process.platform==='win32'?real.toLowerCase():real
  const existing=byReal.get(key)
  if(existing){
   for(const pid of pids)existing.projectIds.add(String(pid))
   continue
  }
  byReal.set(key,{
   id:rootIdFor(real),
   dir:real,
   base:path.basename(real)||real,
   parent:path.basename(path.dirname(real))||'',
   projectIds:new Set(pids.map(String))
  })
 }
 let allList=[...byReal.values()]
 // Count basenames BEFORE filtering so ambiguous bare basenames cannot bypass allowedProjects across directories (H2)
 const allBaseCounts=new Map()
 for(const r of allList){
  const k=r.base.toLowerCase()
  allBaseCounts.set(k,(allBaseCounts.get(k)||0)+1)
 }
 let list=allList
 if(allowLower){
  list=allList.filter(r=>{
   if(allowLower.has(r.id.toLowerCase()))return true
   if(allowLower.has(r.dir.toLowerCase()))return true
   if([...r.projectIds].some(pid=>allowLower.has(pid.toLowerCase())))return true
   // Only allow bare basename match when unambiguous across all known roots!
   if(allBaseCounts.get(r.base.toLowerCase())===1&&allowLower.has(r.base.toLowerCase()))return true
   return false
  })
 }
 list=list.slice(0,50)
 const counts=new Map()
 for(const r of list){
  const k=r.base.toLowerCase()
  counts.set(k,(counts.get(k)||0)+1)
 }
 return list.map(r=>({
  id:r.id,
  name:counts.get(r.base.toLowerCase())>1&&r.parent?`${r.parent} / ${r.base}`:r.base,
  hint:r.parent&&r.parent!==r.base?r.parent:'',
  projectIds:[...r.projectIds],
  dir:r.dir
 }))
}

function classifyExt(name){
 const low=String(name||'').toLowerCase()
 const ext=path.extname(low)
 if(ext==='.md'||ext==='.markdown')return {ext,kind:'markdown'}
 if(ext==='.html'||ext==='.htm')return {ext,kind:'html'}
 if(IMAGE_MIME[ext])return {ext,kind:'image'}
 if(TEXT_EXTS.has(ext)||TEXT_BASENAMES.has(low))return {ext,kind:'text'}
 if(ext==='.pdf')return {ext,kind:'pdf'}
 if(ext==='.docx')return {ext,kind:'docx'}
 if(['.mp3','.wav','.ogg','.m4a','.aac','.flac','.webm'].includes(ext))return {ext,kind:'audio'}
 if(['.xlsx','.pptx','.zip','.7z','.tar','.gz'].includes(ext))return {ext,kind:'archive'}
 return {ext,kind:'file'}
}

export function statWorkspaceFile(rootDir,rawRel){
 const {fullPath,relPath}=resolveSafePath(rootDir,rawRel)
 if(!relPath)throw err(400,'notFile')
 const name=path.basename(fullPath)
 const {ext,kind}=classifyExt(name)
 let st
 try{st=fs.statSync(fullPath)}catch(e){
  if(e?.code==='ENOENT')throw err(404,'missing')
  throw err(403,'pathDenied')
 }
 if(!st.isFile())throw err(400,'notFile')
 const mtimeMs=Math.round(st.mtimeMs||0)
 return {
  ok:true,
  name,
  relPath,
  ext,
  kind,
  size:st.size,
  mtimeMs,
  fileVersion:`${st.size}:${mtimeMs}`
 }
}

export function listDirectory(rootDir,rawRel='',{showHidden=false,maxEntries=MAX_LIST_ENTRIES}={}){
 const {rootReal,fullPath,relPath,segs}=resolveSafePath(rootDir,rawRel)
 let st
 try{st=fs.statSync(fullPath)}catch{throw err(404,'missing')}
 if(!st.isDirectory())throw err(400,'notDirectory')
 let dirents
 try{dirents=fs.readdirSync(fullPath,{withFileTypes:true})}catch{throw err(403,'pathDenied')}

 const dirs=[]
 const files=[]
 let scanTruncated=false
 const scanCap=Math.min(dirents.length,MAX_SCAN_ENTRIES)
 if(dirents.length>MAX_SCAN_ENTRIES)scanTruncated=true

 for(let idx=0;idx<scanCap;idx++){
  const ent=dirents[idx]
  const name=ent.name
  if(!name)continue
  if(!showHidden&&name.startsWith('.'))continue
  if(SENSITIVE_DIRS.has(normSegForCheck(name))||isSensitiveName(name))continue
  const childRel=relPath?`${relPath}/${name}`:name
  if(isSensitiveRelPath(childRel))continue
  const childFull=path.join(fullPath,name)
  let childStat
  try{
   if(ent.isSymbolicLink()){
    const childReal=fs.realpathSync(childFull)
    if(!isWithin(rootReal,childReal))continue
    const realRel=path.relative(rootReal,childReal)
    if(realRel&&isSensitiveRelPath(realRel))continue
    childStat=fs.statSync(childReal)
   }else{
    childStat=fs.lstatSync(childFull)
    if(childStat.isSymbolicLink()){
     const childReal=fs.realpathSync(childFull)
     if(!isWithin(rootReal,childReal))continue
     const realRel=path.relative(rootReal,childReal)
     if(realRel&&isSensitiveRelPath(realRel))continue
     childStat=fs.statSync(childReal)
    }
   }
  }catch{continue}
  const isDir=childStat.isDirectory()
  if(!isDir&&!childStat.isFile())continue
  const {ext,kind}=isDir?{ext:'',kind:'dir'}:classifyExt(name)
  const row={
   name,
   relPath:childRel,
   isDir,
   size:isDir?0:childStat.size,
   mtimeMs:Math.round(childStat.mtimeMs||0),
   ext,
   kind
  }
  if(isDir)dirs.push(row)
  else files.push(row)
 }
 const cmp=(a,b)=>a.name.localeCompare(b.name,'zh-Hans-CN',{numeric:true,sensitivity:'base'})
 dirs.sort(cmp)
 files.sort(cmp)
 const combined=[...dirs,...files]
 const cap=Math.max(1,Math.min(MAX_LIST_ENTRIES,Number(maxEntries)||MAX_LIST_ENTRIES))
 const parentPath=segs.length>1?segs.slice(0,-1).join('/'):''
 return {
  path:relPath,
  parentPath,
  hasParent:segs.length>0,
  total:combined.length,
  truncated:scanTruncated||combined.length>cap,
  entries:combined.slice(0,cap)
 }
}

export function readWorkspaceFile(rootDir,rawRel){
 const {fullPath,relPath}=resolveSafePath(rootDir,rawRel)
 if(!relPath)throw err(400,'notFile')
 const name=path.basename(fullPath)
 const {ext,kind}=classifyExt(name)

 // M3: Use fd + fstatSync + bounded readSync for BOTH image & text reads (zero TOCTOU / unbounded readFileSync!)
 let fd
 try{fd=fs.openSync(fullPath,'r')}catch(e){
  if(e?.code==='ENOENT')throw err(404,'missing')
  throw err(403,'pathDenied')
 }
 try{
  const st=fs.fstatSync(fd)
  if(!st.isFile())throw err(400,'notFile')

  if(kind==='image'){
   const mimeType=IMAGE_MIME[ext]||'application/octet-stream'
   if(st.size>MAX_IMAGE_BYTES){
    return {
     name,relPath,ext,kind:'binary',mimeType,
     size:st.size,mtimeMs:Math.round(st.mtimeMs||0),
     tooLarge:true,truncated:false
    }
   }
   const buf=Buffer.alloc(st.size)
   let off=0
   while(off<st.size){
    const n=fs.readSync(fd,buf,off,st.size-off,off)
    if(n<=0)break
    off+=n
   }
   const actual=off===buf.length?buf:buf.subarray(0,off)
   return {
    name,relPath,ext,kind:'image',mimeType,
    size:actual.length,mtimeMs:Math.round(st.mtimeMs||0),
    truncated:false,
    dataUrl:`data:${mimeType};base64,${actual.toString('base64')}`
   }
  }

  const readLen=Math.min(st.size,MAX_TEXT_BYTES)
  const buf=Buffer.alloc(readLen)
  let off=0
  while(off<readLen){
   const n=fs.readSync(fd,buf,off,readLen-off,off)
   if(n<=0)break
   off+=n
  }
  const actual=off===buf.length?buf:buf.subarray(0,off)

  // Detect binary content via NUL bytes in first 8 KiB
  const probe=actual.subarray(0,Math.min(actual.length,8192))
  if(probe.includes(0)){
   return {
    name,relPath,ext,kind:'binary',mimeType:'application/octet-stream',
    size:st.size,mtimeMs:Math.round(st.mtimeMs||0),
    truncated:false
   }
  }
  const finalKind=kind==='markdown'?'markdown':kind==='html'?'html':'text'
  return {
   name,relPath,ext,kind:finalKind,
   mimeType:finalKind==='markdown'?'text/markdown':finalKind==='html'?'text/html':'text/plain',
   size:st.size,mtimeMs:Math.round(st.mtimeMs||0),
   truncated:st.size>MAX_TEXT_BYTES,
   content:actual.toString('utf8')
  }
 }finally{fs.closeSync(fd)}
}

export function saveUploadedFileToWorkspace(rootDir,rawDirRel,{filePath,filename,allowedExts=null}){
 const {rootReal,fullPath:dirReal,relPath:dirRel}=resolveSafePath(rootDir,rawDirRel||'')
 let st
 try{st=fs.statSync(dirReal)}catch{throw err(404,'missing')}
 if(!st.isDirectory())throw err(400,'notDirectory')
 if(!filePath||!fs.existsSync(filePath))throw err(404,'missing')

 // B2 + B3: Strip control/path chars AND reject trailing dots/spaces, Windows reserved names, sensitive names, and disallowed extensions!
 const rawBase=path.basename(String(filename||'upload.txt').replace(/[\\/\x00-\x1f\x7f:*?"<>|]/g,'_')).trim().slice(0,120)
 if(!rawBase||rawBase==='.'||rawBase==='..'||/[. ]$/.test(rawBase)||WIN_RESERVED_RE.test(rawBase))throw err(400,'invalid')
 if(SENSITIVE_DIRS.has(normSegForCheck(rawBase))||isSensitiveName(rawBase))throw err(403,'sensitiveFile')
 const testRel=dirRel?`${dirRel}/${rawBase}`:rawBase
 if(isSensitiveRelPath(testRel))throw err(403,'sensitiveFile')

 const ext=path.extname(rawBase).toLowerCase()
 if(DISALLOWED_SAVE_EXTS.has(ext))throw err(400,'unsupportedFile')
 if(Array.isArray(allowedExts)&&allowedExts.length){
  if(!ext||!allowedExts.includes(ext))throw err(400,'unsupportedFile')
 }

 const stem=ext?rawBase.slice(0,-ext.length):rawBase
 let chosenName=rawBase
 let destFull=path.join(dirReal,chosenName)
 if(!isWithin(rootReal,destFull))throw err(403,'pathDenied')

 let copied=false
 for(let attempt=0;attempt<100;attempt++){
  chosenName=attempt===0?rawBase:`${stem} (${attempt})${ext}`
  destFull=path.join(dirReal,chosenName)
  try{
   fs.copyFileSync(filePath,destFull,fs.constants.COPYFILE_EXCL)
   copied=true
   break
  }catch(e){
   if(e?.code==='EEXIST')continue
   throw e
  }
 }
 if(!copied){
  chosenName=`${stem}-${randomBytes(3).toString('hex')}${ext}`
  destFull=path.join(dirReal,chosenName)
  fs.copyFileSync(filePath,destFull,fs.constants.COPYFILE_EXCL)
 }
 const outStat=fs.statSync(destFull)
 const outRel=dirRel?`${dirRel}/${chosenName}`:chosenName
 return {
  ok:true,
  name:chosenName,
  relPath:outRel,
  size:outStat.size,
  mtimeMs:Math.round(outStat.mtimeMs||0)
 }
}
