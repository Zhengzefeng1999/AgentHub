import fs from 'node:fs'
import path from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes,createHash} from 'node:crypto'

export const MAX_ARTIFACT_BYTES=20*1024*1024 // 20 MiB
export const MAX_ARTIFACT_CHUNK_BYTES=512*1024 // 512 KiB
export const MAX_TEXT_PREVIEW_BYTES=256*1024 // 256 KiB
export const MAX_IMAGE_INLINE_PREVIEW_BYTES=2*1024*1024 // 2 MiB
export const MAX_ARTIFACT_QUOTA_BYTES=300*1024*1024 // 300 MiB
export const DEFAULT_ARTIFACT_TTL_MS=7*24*3600*1000

const ALLOWED_ARTIFACT_TYPES={
 '.md':{mime:'text/markdown',previewable:true,kind:'text'},
 '.markdown':{mime:'text/markdown',previewable:true,kind:'text'},
 '.txt':{mime:'text/plain',previewable:true,kind:'text'},
 '.png':{mime:'image/png',previewable:true,kind:'image'},
 '.jpg':{mime:'image/jpeg',previewable:true,kind:'image'},
 '.jpeg':{mime:'image/jpeg',previewable:true,kind:'image'},
 '.pdf':{mime:'application/pdf',previewable:false,kind:'pdf'}
}

const VALID_ARTIFACT_ID=/^[a-f0-9]{24}$/
const VALID_SHA=/^[a-f0-9]{64}$/i

// Redaction & sharing safety guard for text/markdown artifacts (mirrors agentctl share redlines)
const SENSITIVE_CONTENT_PATTERNS=[
 {code:'private_key',re:/-----BEGIN [A-Z ]*PRIVATE KEY-----/},
 {code:'api_token',re:/\b(sk-[A-Za-z0-9_\-]{16,}|ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z\-_]{24,}|xox[baprs]-[A-Za-z0-9\-]{12,})\b/},
 {code:'auth_header',re:/Authorization\s*:\s*Bearer\s+[A-Za-z0-9._\-]{16,}/i},
 {code:'secret_assign',re:/(?:password|passwd|api[_-]?key|client[_-]?secret|access[_-]?token)\s*[:=]\s*["']?[^\s"'\r\n]{8,}/i},
 {code:'local_user_path',re:/[A-Za-z]:\\Users\\[^\\\s"']+/i},
 {code:'tailscale_ip',re:/\b100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}\b/}
]

function problem(status,message,extra=null){
 return Object.assign(Error(message),{status,...(extra?{extra}:{})})
}

function sanitizeDisplayName(raw){
 const base=path.basename(String(raw||'artifact').replace(/[\\/\x00-\x1f\x7f:*?"<>|]/g,'_')).trim()
 return (base||'artifact').slice(0,120)
}

function sha256File(filePath){
 const h=createHash('sha256')
 const fd=fs.openSync(filePath,'r')
 try{
  const buf=Buffer.alloc(65536)
  let n
  while((n=fs.readSync(fd,buf,0,buf.length,null))>0)h.update(buf.subarray(0,n))
 }finally{fs.closeSync(fd)}
 return h.digest('hex')
}

export function inspectArtifactFile(filePath,ext){
 const spec=ALLOWED_ARTIFACT_TYPES[ext]
 if(!spec)throw problem(400,'unsupportedArtifactType')
 const st=fs.statSync(filePath)
 if(!st.isFile())throw problem(400,'invalidFile')
 if(st.size<=0||st.size>MAX_ARTIFACT_BYTES)throw problem(400,'fileTooLarge')

 const fd=fs.openSync(filePath,'r')
 try{
  const headLen=Math.min(st.size,65536)
  const head=Buffer.alloc(headLen)
  if(headLen>0)fs.readSync(fd,head,0,headLen,0)
  if(spec.mime==='image/png'){
   if(head.length<24||head.readUInt32BE(0)!==0x89504e47||head.readUInt32BE(4)!==0x0d0a1a0a){
    throw problem(400,'invalidFile')
   }
  }else if(spec.mime==='image/jpeg'){
   if(head.length<4||head[0]!==0xff||head[1]!==0xd8)throw problem(400,'invalidFile')
  }else if(spec.mime==='application/pdf'){
   if(head.length<5||head.toString('ascii',0,5)!=='%PDF-')throw problem(400,'invalidFile')
  }else if(spec.kind==='text'){
   if(head.includes(0))throw problem(400,'invalidFile')
  }
 }finally{fs.closeSync(fd)}
 return {spec,size:st.size}
}

export function checkArtifactTextSafety(filePath){
 const raw=fs.readFileSync(filePath,'utf8')
 for(const p of SENSITIVE_CONTENT_PATTERNS){
  if(p.re.test(raw))return {safe:false,reason:p.code}
 }
 return {safe:true,reason:''}
}

function rowToArtifact(r){
 if(!r)return null
 const now=Date.now()
 return {
  artifactId:r.artifact_id,
  pairId:r.pair_id,
  taskId:r.task_id||'',
  collabId:r.collab_id||'',
  originDevice:r.origin_device||'',
  source:r.source||'manual',
  displayName:r.display_name,
  mimeType:r.mime_type,
  kind:r.kind,
  previewable:!!r.previewable,
  saveOnly:r.kind==='pdf',
  size:r.size,
  sha256:r.sha256,
  version:r.version,
  project:r.project||'',
  fileVerification:r.file_verification||'verified',
  acceptanceStatus:r.acceptance_status||'unassessed',
  createdAt:r.created_at,
  expiresAt:r.expires_at,
  expired:r.expires_at>0&&r.expires_at<=now,
  revoked:!!r.revoked
 }
}

export function createArtifactStore(dir,{shareChecker=null}={}){
 const artDir=path.join(dir,'artifacts')
 const db=new DatabaseSync(path.join(dir,'artifacts.sqlite'))
 db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=3000;')
 db.exec(`
  CREATE TABLE IF NOT EXISTS artifacts (
   artifact_id TEXT PRIMARY KEY,
   pair_id TEXT NOT NULL,
   task_id TEXT NOT NULL DEFAULT '',
   collab_id TEXT NOT NULL DEFAULT '',
   origin_device TEXT NOT NULL DEFAULT '',
   source TEXT NOT NULL DEFAULT 'manual',
   display_name TEXT NOT NULL,
   mime_type TEXT NOT NULL,
   kind TEXT NOT NULL,
   previewable INTEGER NOT NULL DEFAULT 0,
   size INTEGER NOT NULL,
   sha256 TEXT NOT NULL,
   version INTEGER NOT NULL DEFAULT 1,
   project TEXT NOT NULL DEFAULT '',
   file_verification TEXT NOT NULL DEFAULT 'verified',
   acceptance_status TEXT NOT NULL DEFAULT 'unassessed',
   blob_name TEXT NOT NULL,
   created_at INTEGER NOT NULL,
   expires_at INTEGER NOT NULL,
   revoked INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_art_pair_task ON artifacts(pair_id, task_id, collab_id, revoked);
 `)
 // F07: Idempotent migration for existing databases lacking origin_device
 try{db.exec("ALTER TABLE artifacts ADD COLUMN origin_device TEXT NOT NULL DEFAULT ''")}catch{}

 let isClosed=false
 const blobPath=name=>path.join(artDir,path.basename(name))

 function totalUsedBytes(){
  const row=db.prepare('SELECT COALESCE(SUM(size),0) AS total FROM artifacts WHERE revoked=0').get()
  return Number(row?.total||0)
 }

 function publishArtifact({
  pairId,sourcePath,displayName='',taskId='',collabId='',originDevice='',source='manual',
  project='',acceptanceStatus='unassessed',assessmentOutputHash='',ttlMs=DEFAULT_ARTIFACT_TTL_MS,
  replaceArtifactId='',requireBinding=false
 }){
  if(isClosed)throw problem(503,'unavailable')
  if(!pairId)throw problem(400,'invalid')
  if(requireBinding&&!String(taskId||'').trim()&&!String(collabId||'').trim()){
   throw problem(400,'bindingRequired')
  }
  if(!sourcePath||!path.isAbsolute(sourcePath)||!fs.existsSync(sourcePath))throw problem(404,'missing')
  const name=sanitizeDisplayName(displayName||path.basename(sourcePath))
  const ext=path.extname(name).toLowerCase()
  const {spec,size}=inspectArtifactFile(sourcePath,ext)

  if(spec.kind==='text'){
   const safety=typeof shareChecker==='function'?shareChecker(sourcePath):checkArtifactTextSafety(sourcePath)
   if(!safety||!safety.safe){
    throw problem(400,'redactionRequired',{reason:safety?.reason||'sensitive_content'})
   }
  }

  const used=totalUsedBytes()
  if(used+size>MAX_ARTIFACT_QUOTA_BYTES)throw problem(507,'quotaExceeded')

  const now=Date.now()
  const sha256=sha256File(sourcePath)
  // F08: Only permit 'accepted' when explicit assessmentOutputHash matches this artifact's verified sha256!
  const cleanAssessHash=typeof assessmentOutputHash==='string'&&VALID_SHA.test(assessmentOutputHash.trim())?assessmentOutputHash.trim().toLowerCase():''
  let safeAccept='unassessed'
  if(acceptanceStatus==='rejected')safeAccept='rejected'
  else if(acceptanceStatus==='accepted'&&cleanAssessHash&&cleanAssessHash===sha256)safeAccept='accepted'
  const safeSource=source==='orchestration'?'orchestration':'manual'
  const safeOrigin=String(originDevice||'').trim().slice(0,40)
  const exp=now+Math.max(60000,Math.min(Number(ttlMs)||DEFAULT_ARTIFACT_TTL_MS,30*24*3600*1000))

  // Create immutable copy first before recording metadata
  let artifactId=replaceArtifactId&&VALID_ARTIFACT_ID.test(replaceArtifactId)?replaceArtifactId:randomBytes(12).toString('hex')
  let nextVer=1
  let oldBlob=''
  if(replaceArtifactId){
   const prev=db.prepare('SELECT * FROM artifacts WHERE artifact_id=?').get(artifactId)
   if(prev&&prev.pair_id===pairId){
    nextVer=(prev.version||1)+1
    oldBlob=prev.blob_name
   }else{
    artifactId=randomBytes(12).toString('hex')
   }
  }
  const blobName=`${artifactId}-v${nextVer}${ext}`
  fs.mkdirSync(artDir,{recursive:true})
  const dest=blobPath(blobName)
  const tmp=dest+'.tmp'
  fs.copyFileSync(sourcePath,tmp)
  const copySha=sha256File(tmp)
  if(copySha!==sha256){
   try{fs.unlinkSync(tmp)}catch{}
   throw problem(500,'checksum')
  }
  fs.renameSync(tmp,dest)

  db.prepare(`
   INSERT OR REPLACE INTO artifacts (
    artifact_id, pair_id, task_id, collab_id, origin_device, source, display_name, mime_type, kind,
    previewable, size, sha256, version, project, file_verification, acceptance_status,
    blob_name, created_at, expires_at, revoked
   ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified', ?, ?, ?, ?, 0)
  `).run(
   artifactId,pairId,String(taskId||'').slice(0,80),String(collabId||'').slice(0,80),
   safeOrigin,safeSource,name,spec.mime,spec.kind,spec.previewable?1:0,size,sha256,nextVer,
   String(project||'').slice(0,80),safeAccept,blobName,now,exp
  )
  if(oldBlob&&oldBlob!==blobName){
   try{fs.unlinkSync(blobPath(oldBlob))}catch{}
  }
  return rowToArtifact(db.prepare('SELECT * FROM artifacts WHERE artifact_id=?').get(artifactId))
 }

 function rebindArtifact({artifactId,pairId,taskId='',collabId='',originDevice='',project=''}){
  if(isClosed)throw problem(503,'unavailable')
  if(!artifactId||!VALID_ARTIFACT_ID.test(artifactId)||!pairId)throw problem(400,'invalid')
  const tid=String(taskId||'').trim().slice(0,80)
  const cid=String(collabId||'').trim().slice(0,80)
  if(!tid&&!cid)throw problem(400,'bindingRequired')
  const row=db.prepare('SELECT * FROM artifacts WHERE artifact_id=?').get(artifactId)
  if(!row||row.pair_id!==pairId||row.revoked)throw problem(404,'missing')
  const nextProj=String(project||row.project||'').trim().slice(0,80)
  const nextOrigin=String(originDevice||row.origin_device||'').trim().slice(0,40)
  db.prepare('UPDATE artifacts SET task_id=?, collab_id=?, origin_device=?, project=? WHERE artifact_id=? AND pair_id=?')
   .run(tid,cid,nextOrigin,nextProj,artifactId,pairId)
  return rowToArtifact(db.prepare('SELECT * FROM artifacts WHERE artifact_id=?').get(artifactId))
 }

 function listArtifacts({pairId,taskId='',collabId='',originDevice='',allowLegacyUnscopedOrigin=false,allowedProjects=null}={}){
  if(isClosed||!pairId)return []
  const now=Date.now()
  let rows
  if(taskId){
   rows=db.prepare('SELECT * FROM artifacts WHERE pair_id=? AND task_id=? AND revoked=0 AND expires_at>? ORDER BY created_at DESC LIMIT 100').all(pairId,taskId,now)
  }else if(collabId){
   rows=db.prepare('SELECT * FROM artifacts WHERE pair_id=? AND collab_id=? AND revoked=0 AND expires_at>? ORDER BY created_at DESC LIMIT 100').all(pairId,collabId,now)
  }else{
   rows=db.prepare('SELECT * FROM artifacts WHERE pair_id=? AND revoked=0 AND expires_at>? ORDER BY created_at DESC LIMIT 100').all(pairId,now)
  }
  let out=rows.map(rowToArtifact)
  // F07: Composite (originDevice, collabId) scoping — never leak across same-ID origins!
  if(collabId&&originDevice){
   const wantOrig=String(originDevice).trim().toLowerCase()
   out=out.filter(a=>{
    const ao=String(a.originDevice||'').trim().toLowerCase()
    if(ao)return ao===wantOrig
    return !!allowLegacyUnscopedOrigin
   })
  }
  // F03: When project scope is restricted, STRICTLY reject unbound / empty-project artifacts!
  if(Array.isArray(allowedProjects)&&allowedProjects.length){
   const allowSet=new Set(allowedProjects.map(p=>String(p||'').trim().toLowerCase()).filter(Boolean))
   out=out.filter(a=>!!a.project&&allowSet.has(a.project.toLowerCase()))
  }
  return out
 }

 function loadAuthorizedRow({pairId,artifactId,taskId='',collabId='',originDevice='',allowLegacyUnscopedOrigin=true,allowedProjects=null}){
  if(isClosed)throw problem(503,'unavailable')
  if(!artifactId||!VALID_ARTIFACT_ID.test(artifactId))throw problem(400,'invalid')
  const row=db.prepare('SELECT * FROM artifacts WHERE artifact_id=?').get(artifactId)
  if(!row)throw problem(404,'missing')
  if(row.pair_id!==pairId)throw problem(403,'forbidden')
  if(row.revoked)throw problem(403,'artifactRevoked')
  if(row.expires_at>0&&row.expires_at<=Date.now())throw problem(410,'expired')
  // Prevent cross-task, cross-origin, or unbound access when caller scopes by taskId or (originDevice, collabId)!
  if(taskId&&row.task_id!==taskId)throw problem(403,'forbidden')
  if(collabId&&row.collab_id!==collabId)throw problem(403,'forbidden')
  if(collabId&&originDevice){
   const ro=String(row.origin_device||'').trim().toLowerCase()
   const wo=String(originDevice).trim().toLowerCase()
   if(ro){
    if(ro!==wo)throw problem(403,'forbidden')
   }else if(!allowLegacyUnscopedOrigin){
    throw problem(403,'forbidden')
   }
  }
  // F03: When project scope is restricted, reject empty/unattributed projects as well!
  if(Array.isArray(allowedProjects)&&allowedProjects.length){
   const allowSet=new Set(allowedProjects.map(p=>String(p||'').trim().toLowerCase()).filter(Boolean))
   if(!row.project||!allowSet.has(row.project.toLowerCase()))throw problem(403,'projectOutOfScope')
  }
  const fp=blobPath(row.blob_name)
  if(!fs.existsSync(fp))throw problem(404,'missing')
  const st=fs.statSync(fp)
  if(st.size!==row.size)throw problem(409,'artifactChanged')
  const liveSha=sha256File(fp)
  if(liveSha!==row.sha256)throw problem(409,'artifactChanged')
  return {row,fp}
 }

 // F04 + W5: Live authorization, version, SHA-256, origin uniqueness, and expiry verification before reusing cache or saving to SAF!
 function verifyArtifactAccess({
  pairId,artifactId,expectedVersion=0,expectedSha256='',taskId='',collabId='',originDevice='',allowLegacyUnscopedOrigin=true,allowedProjects=null
 }){
  const {row}=loadAuthorizedRow({pairId,artifactId,taskId,collabId,originDevice,allowLegacyUnscopedOrigin,allowedProjects})
  if(expectedVersion&&Number(expectedVersion)!==row.version){
   throw problem(409,'artifactChanged',{version:row.version,sha256:row.sha256})
  }
  if(expectedSha256&&VALID_SHA.test(expectedSha256)&&expectedSha256.toLowerCase()!==row.sha256){
   throw problem(409,'artifactChanged',{version:row.version,sha256:row.sha256})
  }
  return {
   ok:true,
   artifactId:row.artifact_id,
   version:row.version,
   sha256:row.sha256,
   size:row.size,
   expiresAt:row.expires_at,
   taskId:row.task_id,
   collabId:row.collab_id,
   project:row.project
  }
 }

 function previewArtifact({pairId,artifactId,taskId='',collabId='',originDevice='',allowLegacyUnscopedOrigin=true,allowedProjects=null}){
  const {row,fp}=loadAuthorizedRow({pairId,artifactId,taskId,collabId,originDevice,allowLegacyUnscopedOrigin,allowedProjects})
  const meta=rowToArtifact(row)
  if(row.kind==='text'){
   const fd=fs.openSync(fp,'r')
   let buf
   try{
    const readLen=Math.min(row.size,MAX_TEXT_PREVIEW_BYTES)
    buf=Buffer.alloc(readLen)
    if(readLen>0)fs.readSync(fd,buf,0,readLen,0)
   }finally{fs.closeSync(fd)}
   const truncated=row.size>MAX_TEXT_PREVIEW_BYTES
   return {
    ...meta,
    text:buf.toString('utf8'),
    truncated,
    previewBytes:buf.length
   }
  }
  if(row.kind==='image'){
   if(row.size<=MAX_IMAGE_INLINE_PREVIEW_BYTES){
    const b64=fs.readFileSync(fp).toString('base64')
    return {
     ...meta,
     dataUrl:`data:${row.mime_type};base64,${b64}`,
     truncated:false
    }
   }
   return {
    ...meta,
    dataUrl:'',
    largeImage:true,
    note:'图片超过 2 MB，请直接下载后查看或另存'
   }
  }
  return {
   ...meta,
   previewable:false,
   saveOnly:true,
   note:'PDF 文件请校验下载后另存为查看'
  }
 }

 function readArtifactChunk({
  pairId,artifactId,offset=0,length=MAX_ARTIFACT_CHUNK_BYTES,
  expectedVersion=0,expectedSha256='',taskId='',collabId='',originDevice='',allowLegacyUnscopedOrigin=true,allowedProjects=null
 }){
  const {row,fp}=loadAuthorizedRow({pairId,artifactId,taskId,collabId,originDevice,allowLegacyUnscopedOrigin,allowedProjects})
  if(expectedVersion&&Number(expectedVersion)!==row.version){
   throw problem(409,'artifactChanged',{version:row.version,sha256:row.sha256})
  }
  if(expectedSha256&&VALID_SHA.test(expectedSha256)&&expectedSha256.toLowerCase()!==row.sha256){
   throw problem(409,'artifactChanged',{version:row.version,sha256:row.sha256})
  }
  const off=Number(offset)
  if(!Number.isSafeInteger(off)||off<0||off>row.size)throw problem(400,'offsetMismatch')
  const want=Math.max(1,Math.min(Number(length)||MAX_ARTIFACT_CHUNK_BYTES,MAX_ARTIFACT_CHUNK_BYTES))
  const readLen=Math.min(want,row.size-off)
  const buf=Buffer.alloc(readLen)
  if(readLen>0){
   const fd=fs.openSync(fp,'r')
   try{fs.readSync(fd,buf,0,readLen,off)}finally{fs.closeSync(fd)}
  }
  return {
   buffer:buf,
   offset:off,
   nextOffset:off+readLen,
   totalSize:row.size,
   eof:off+readLen>=row.size,
   sha256:row.sha256,
   version:row.version,
   mimeType:row.mime_type,
   displayName:row.display_name
  }
 }

 function revokeArtifact(artifactId){
  if(isClosed||!artifactId)return false
  const row=db.prepare('SELECT * FROM artifacts WHERE artifact_id=?').get(artifactId)
  if(!row)return false
  db.prepare('UPDATE artifacts SET revoked=1 WHERE artifact_id=?').run(artifactId)
  try{fs.unlinkSync(blobPath(row.blob_name))}catch{}
  return true
 }

 function revokePairArtifacts(pairId){
  if(isClosed||!pairId)return 0
  const rows=db.prepare('SELECT artifact_id, blob_name FROM artifacts WHERE pair_id=? AND revoked=0').all(pairId)
  for(const r of rows){
   db.prepare('UPDATE artifacts SET revoked=1 WHERE artifact_id=?').run(r.artifact_id)
   try{fs.unlinkSync(blobPath(r.blob_name))}catch{}
  }
  return rows.length
 }

 function pruneExpired(){
  if(isClosed)return 0
  const now=Date.now()
  const rows=db.prepare('SELECT artifact_id, blob_name FROM artifacts WHERE revoked=1 OR expires_at<=?').all(now)
  for(const r of rows){
   try{fs.unlinkSync(blobPath(r.blob_name))}catch{}
   db.prepare('DELETE FROM artifacts WHERE artifact_id=?').run(r.artifact_id)
  }
  return rows.length
 }

 const pruneTimer=setInterval(()=>{try{pruneExpired()}catch{}},30*60*1000).unref()

 return {
  publishArtifact,
  rebindArtifact,
  listArtifacts,
  previewArtifact,
  verifyArtifactAccess,
  readArtifactChunk,
  revokeArtifact,
  revokePairArtifacts,
  pruneExpired,
  close(){isClosed=true;clearInterval(pruneTimer);try{db.close()}catch{}}
 }
}
