import fs from 'node:fs'
import path from 'node:path'
import {randomBytes,createHash} from 'node:crypto'

export const MAX_FILES_PER_MSG=5
export const MAX_FILE_BYTES=10*1024*1024
export const MAX_MSG_TOTAL_BYTES=25*1024*1024
export const MAX_CHUNK_BYTES=512*1024
export const MAX_QUOTA_BYTES=200*1024*1024
export const UPLOAD_TTL_MS=30*60*1000
const MAX_IMAGE_DIM=12000

const ALLOWED_TYPES={
 'image/jpeg':{exts:['.jpg','.jpeg'],isImage:true,defaultExt:'.jpg',kind:'image'},
 'image/png':{exts:['.png'],isImage:true,defaultExt:'.png',kind:'image'},
 'image/webp':{exts:['.webp'],isImage:true,defaultExt:'.webp',kind:'image'},
 'text/plain':{exts:['.txt','.log','.ini','.cfg','.conf','.toml','.env_example'],isImage:false,defaultExt:'.txt',kind:'text'},
 'text/markdown':{exts:['.md','.markdown'],isImage:false,defaultExt:'.md',kind:'text'},
 'application/pdf':{exts:['.pdf'],isImage:false,defaultExt:'.pdf',kind:'pdf'},
 'application/json':{exts:['.json','.jsonl'],isImage:false,defaultExt:'.json',kind:'text'},
 'text/csv':{exts:['.csv','.tsv'],isImage:false,defaultExt:'.csv',kind:'text'},
 'text/html':{exts:['.html','.htm'],isImage:false,defaultExt:'.html',kind:'text'},
 'application/xml':{exts:['.xml'],isImage:false,defaultExt:'.xml',kind:'text'},
 'text/xml':{exts:['.xml'],isImage:false,defaultExt:'.xml',kind:'text'},
 'application/yaml':{exts:['.yaml','.yml'],isImage:false,defaultExt:'.yaml',kind:'text'},
 'text/yaml':{exts:['.yaml','.yml'],isImage:false,defaultExt:'.yaml',kind:'text'},
 'text/x-python':{exts:['.py'],isImage:false,defaultExt:'.py',kind:'text'},
 'text/javascript':{exts:['.js','.mjs','.cjs'],isImage:false,defaultExt:'.js',kind:'text'},
 'application/javascript':{exts:['.js','.mjs','.cjs'],isImage:false,defaultExt:'.js',kind:'text'},
 'text/typescript':{exts:['.ts','.tsx','.jsx'],isImage:false,defaultExt:'.ts',kind:'text'},
 'text/css':{exts:['.css','.scss'],isImage:false,defaultExt:'.css',kind:'text'},
 'application/sql':{exts:['.sql'],isImage:false,defaultExt:'.sql',kind:'text'},
 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':{exts:['.docx'],isImage:false,defaultExt:'.docx',kind:'zip'},
 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':{exts:['.xlsx'],isImage:false,defaultExt:'.xlsx',kind:'zip'},
 'application/vnd.openxmlformats-officedocument.presentationml.presentation':{exts:['.pptx'],isImage:false,defaultExt:'.pptx',kind:'zip'},
 'application/zip':{exts:['.zip'],isImage:false,defaultExt:'.zip',kind:'zip'}
}

const EXT_TO_MIME={
 '.jpg':'image/jpeg','.jpeg':'image/jpeg',
 '.png':'image/png',
 '.webp':'image/webp',
 '.txt':'text/plain','.log':'text/plain','.ini':'text/plain','.cfg':'text/plain','.conf':'text/plain','.toml':'text/plain',
 '.md':'text/markdown','.markdown':'text/markdown',
 '.pdf':'application/pdf',
 '.json':'application/json','.jsonl':'application/json',
 '.csv':'text/csv','.tsv':'text/csv',
 '.html':'text/html','.htm':'text/html',
 '.xml':'application/xml',
 '.yaml':'application/yaml','.yml':'application/yaml',
 '.py':'text/x-python',
 '.js':'text/javascript','.mjs':'text/javascript','.cjs':'text/javascript',
 '.ts':'text/typescript','.tsx':'text/typescript','.jsx':'text/typescript',
 '.css':'text/css','.scss':'text/css',
 '.sql':'application/sql',
 '.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
 '.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
 '.pptx':'application/vnd.openxmlformats-officedocument.presentationml.presentation',
 '.zip':'application/zip'
}

const VALID_ID=/^[a-f0-9]{24}$/
const VALID_SHA=/^[a-f0-9]{64}$/

export function allowedExtensionsForMime(mimeType){
 const spec=ALLOWED_TYPES[String(mimeType||'').trim().toLowerCase().split(';')[0]]
 return spec?spec.exts:[]
}

function sanitizeFilename(raw){
 const base=path.basename(String(raw||'file').replace(/[\\/\x00-\x1f\x7f:*?"<>|]/g,'_')).trim()
 return (base||'file').slice(0,120)
}

function parsePngDims(buf){
 if(buf.length<24)return null
 if(buf.readUInt32BE(0)!==0x89504e47||buf.readUInt32BE(4)!==0x0d0a1a0a)return null
 return {width:buf.readUInt32BE(16),height:buf.readUInt32BE(20)}
}

function parseJpegDims(buf){
 if(buf.length<4||buf[0]!==0xff||buf[1]!==0xd8)return null
 let i=2
 while(i+4<buf.length){
  if(buf[i]!==0xff){i++;continue}
  const marker=buf[i+1]
  i+=2
  if(marker===0xd8||marker===0xd9||marker===0x01||(marker>=0xd0&&marker<=0xd7))continue
  if(i+2>buf.length)break
  const len=buf.readUInt16BE(i)
  if(len<2||i+len>buf.length)break
  if((marker>=0xc0&&marker<=0xc3)||(marker>=0xc5&&marker<=0xc7)||(marker>=0xc9&&marker<=0xcb)||(marker>=0xcd&&marker<=0xcf)){
   if(len>=7)return {height:buf.readUInt16BE(i+3),width:buf.readUInt16BE(i+5)}
  }
  i+=len
 }
 return {width:0,height:0}
}

function parseWebpDims(buf){
 if(buf.length<30)return null
 if(buf.toString('ascii',0,4)!=='RIFF'||buf.toString('ascii',8,12)!=='WEBP')return null
 const tag=buf.toString('ascii',12,16)
 if(tag==='VP8X'&&buf.length>=30){
  const w=1+(buf[24]|(buf[25]<<8)|(buf[26]<<16))
  const h=1+(buf[27]|(buf[28]<<8)|(buf[29]<<16))
  return {width:w,height:h}
 }
 if(tag==='VP8 '&&buf.length>=30){
  return {width:buf.readUInt16LE(26)&0x3fff,height:buf.readUInt16LE(28)&0x3fff}
 }
 if(tag==='VP8L'&&buf.length>=25){
  const bits=buf.readUInt32LE(21)
  return {width:(bits&0x3fff)+1,height:((bits>>14)&0x3fff)+1}
 }
 return {width:0,height:0}
}

function inspectContent(filePath,mimeType){
 const fd=fs.openSync(filePath,'r')
 try{
  const head=Buffer.alloc(Math.min(65536,fs.fstatSync(fd).size))
  if(head.length>0)fs.readSync(fd,head,0,head.length,0)
  if(mimeType==='image/png'){
   const d=parsePngDims(head)
   if(!d)throw Object.assign(Error('invalidFile'),{status:400})
   if(d.width<=0||d.height<=0||d.width>MAX_IMAGE_DIM||d.height>MAX_IMAGE_DIM)throw Object.assign(Error('imageTooLarge'),{status:400})
   return d
  }
  if(mimeType==='image/jpeg'){
   const d=parseJpegDims(head)
   if(!d)throw Object.assign(Error('invalidFile'),{status:400})
   if(d.width>MAX_IMAGE_DIM||d.height>MAX_IMAGE_DIM)throw Object.assign(Error('imageTooLarge'),{status:400})
   return d
  }
  if(mimeType==='image/webp'){
   const d=parseWebpDims(head)
   if(!d)throw Object.assign(Error('invalidFile'),{status:400})
   if(d.width>MAX_IMAGE_DIM||d.height>MAX_IMAGE_DIM)throw Object.assign(Error('imageTooLarge'),{status:400})
   return d
  }
  if(mimeType==='application/pdf'){
   if(head.length<5||head.toString('ascii',0,5)!=='%PDF-')throw Object.assign(Error('invalidFile'),{status:400})
   return {width:0,height:0}
  }
  const spec=ALLOWED_TYPES[mimeType]
  if(spec?.kind==='zip'){
   // ZIP / OOXML magic bytes: PK\x03\x04 (local file header) or PK\x05\x06 (empty zip)
   const isPk=head.length>=4&&head[0]===0x50&&head[1]===0x4b&&((head[2]===0x03&&head[3]===0x04)||(head[2]===0x05&&head[3]===0x06))
   if(!isPk)throw Object.assign(Error('invalidFile'),{status:400})
   return {width:0,height:0}
  }
  // Text / code / structured docs: reject obvious binary NUL bytes
  if(head.includes(0))throw Object.assign(Error('invalidFile'),{status:400})
  return {width:0,height:0}
 }finally{fs.closeSync(fd)}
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

export function createUploadManager(dir){
 const root=path.join(dir,'uploads')
 const records=new Map() // uploadId -> meta

 // Clean any orphaned files from prior run on startup if uploads dir already exists
 try{
  if(fs.existsSync(root)){
   for(const fn of fs.readdirSync(root)){
    const full=path.join(root,fn)
    try{
     const st=fs.statSync(full)
     if(st.isFile()&&Date.now()-st.mtimeMs>UPLOAD_TTL_MS)fs.unlinkSync(full)
    }catch{}
   }
  }
 }catch{}

 function totalUsedBytes(){
  let sum=0
  for(const r of records.values())sum+=(r.received||r.size||0)
  return sum
 }

 function checkDiskSpace(needBytes){
  try{
   const st=fs.statfsSync(root)
   const free=Number(st.bavail)*Number(st.bsize)
   if(Number.isFinite(free)&&free<needBytes+64*1024*1024)return false
  }catch{}
  return true
 }

 function removeRecord(uploadId){
  const rec=records.get(uploadId)
  if(!rec)return
  records.delete(uploadId)
  for(const f of [rec.partPath,rec.finalPath]){
   if(f)try{fs.unlinkSync(f)}catch{}
  }
 }

 function cleanupExpired(){
  const now=Date.now()
  for(const [id,rec] of records){
   if(rec.boundTaskId)continue
   if(rec.expiresAt<=now)removeRecord(id)
  }
 }

 function initUpload({pairId,filename,mimeType,size,sha256}){
  cleanupExpired()
  const safeName=sanitizeFilename(filename)
  const ext=path.extname(safeName).toLowerCase()
  let mime=String(mimeType||'').trim().toLowerCase().split(';')[0]
  if((!ALLOWED_TYPES[mime]||mime==='application/octet-stream'||mime==='text/plain')&&EXT_TO_MIME[ext])mime=EXT_TO_MIME[ext]
  const spec=ALLOWED_TYPES[mime]
  if(!spec)throw Object.assign(Error('unsupportedFile'),{status:400})
  // B4: Strict extension allowlist — NEVER exempt text/plain from spec.exts check (blocks .bat/.cmd/.vbs/.hta/.svg)!
  if(ext&&!spec.exts.includes(ext))throw Object.assign(Error('unsupportedFile'),{status:400})
  if(!Number.isInteger(size)||size<=0||size>MAX_FILE_BYTES)throw Object.assign(Error('fileTooLarge'),{status:413})
  const wantSha=String(sha256||'').toLowerCase()
  if(!VALID_SHA.test(wantSha))throw Object.assign(Error('invalid'),{status:400})
  if(totalUsedBytes()+size>MAX_QUOTA_BYTES)throw Object.assign(Error('quotaExceeded'),{status:507})
  fs.mkdirSync(root,{recursive:true,mode:0o700})
  if(!checkDiskSpace(size))throw Object.assign(Error('diskFull'),{status:507})

  const uploadId=randomBytes(12).toString('hex')
  const finalExt=spec.exts.includes(ext)?ext:spec.defaultExt
  const partPath=path.join(root,uploadId+'.part')
  const finalPath=path.join(root,uploadId+finalExt)
  fs.writeFileSync(partPath,Buffer.alloc(0),{mode:0o600})
  const now=Date.now()
  const rec={
   uploadId,pairId,
   filename:safeName,
   mimeType:mime,
   isImage:spec.isImage,
   size,sha256:wantSha,
   received:0,
   state:'uploading',
   partPath,finalPath,
   width:0,height:0,
   createdAt:now,
   expiresAt:now+UPLOAD_TTL_MS,
   boundTaskId:''
  }
  records.set(uploadId,rec)
  return {uploadId,chunkSize:MAX_CHUNK_BYTES,offset:0,expiresAt:rec.expiresAt}
 }

 function getRec(pairId,uploadId){
  if(!VALID_ID.test(String(uploadId||'')))throw Object.assign(Error('invalid'),{status:400})
  const rec=records.get(uploadId)
  if(!rec)throw Object.assign(Error('missing'),{status:404})
  if(rec.pairId!==pairId)throw Object.assign(Error('unauthorized'),{status:403})
  if(!rec.boundTaskId&&rec.expiresAt<=Date.now()){
   removeRecord(uploadId)
   throw Object.assign(Error('expired'),{status:410})
  }
  return rec
 }

 function statusUpload({pairId,uploadId}){
  const rec=getRec(pairId,uploadId)
  return {
   uploadId:rec.uploadId,state:rec.state,offset:rec.received,size:rec.size,
   sha256:rec.sha256,filename:rec.filename,mimeType:rec.mimeType,isImage:rec.isImage,expiresAt:rec.expiresAt
  }
 }

 function appendChunk({pairId,uploadId,offset,buffer}){
  const rec=getRec(pairId,uploadId)
  if(rec.state!=='uploading')throw Object.assign(Error('invalid'),{status:409})
  if(!Buffer.isBuffer(buffer)||buffer.length===0||buffer.length>MAX_CHUNK_BYTES)throw Object.assign(Error('invalid'),{status:400})
  if(!Number.isInteger(offset)||offset<0)throw Object.assign(Error('invalid'),{status:400})
  // Idempotent retry if client re-sent already received chunk at exact previous offset
  if(offset<rec.received){
   return {uploadId:rec.uploadId,offset:rec.received,size:rec.size,resync:true}
  }
  if(offset!==rec.received)throw Object.assign(Error('offsetMismatch'),{status:409})
  if(rec.received+buffer.length>rec.size)throw Object.assign(Error('fileTooLarge'),{status:413})
  fs.appendFileSync(rec.partPath,buffer)
  rec.received+=buffer.length
  rec.expiresAt=Date.now()+UPLOAD_TTL_MS
  return {uploadId:rec.uploadId,offset:rec.received,size:rec.size}
 }

 function finishUpload({pairId,uploadId}){
  const rec=getRec(pairId,uploadId)
  if(rec.state==='ready'){
   return {
    uploadId:rec.uploadId,filename:rec.filename,mimeType:rec.mimeType,
    size:rec.size,sha256:rec.sha256,isImage:rec.isImage,width:rec.width,height:rec.height,expiresAt:rec.expiresAt
   }
  }
  if(rec.received!==rec.size)throw Object.assign(Error('incomplete'),{status:409})
  const actualSha=sha256File(rec.partPath)
  if(actualSha!==rec.sha256){
   removeRecord(uploadId)
   throw Object.assign(Error('checksum'),{status:400})
  }
  try{
   const dims=inspectContent(rec.partPath,rec.mimeType)
   rec.width=dims.width||0
   rec.height=dims.height||0
  }catch(e){
   removeRecord(uploadId)
   throw e
  }
  fs.renameSync(rec.partPath,rec.finalPath)
  rec.state='ready'
  rec.expiresAt=Date.now()+UPLOAD_TTL_MS
  return {
   uploadId:rec.uploadId,filename:rec.filename,mimeType:rec.mimeType,
   size:rec.size,sha256:rec.sha256,isImage:rec.isImage,width:rec.width,height:rec.height,expiresAt:rec.expiresAt
  }
 }

 function cancelUpload({pairId,uploadId}){
  if(!VALID_ID.test(String(uploadId||'')))return {ok:true}
  const rec=records.get(uploadId)
  if(!rec)return {ok:true}
  if(rec.pairId!==pairId)throw Object.assign(Error('unauthorized'),{status:403})
  if(rec.boundTaskId)throw Object.assign(Error('busy'),{status:409})
  removeRecord(uploadId)
  return {ok:true}
 }

 function validateAttachments({pairId,uploadIds}){
  cleanupExpired()
  if(!Array.isArray(uploadIds)||!uploadIds.length)return []
  if(uploadIds.length>MAX_FILES_PER_MSG)throw Object.assign(Error('tooManyFiles'),{status:400})
  const seen=new Set()
  const out=[]
  let total=0
  for(const rawId of uploadIds){
   const id=String(rawId||'')
   if(seen.has(id))continue
   seen.add(id)
   const rec=getRec(pairId,id)
   if(rec.state!=='ready'||!fs.existsSync(rec.finalPath))throw Object.assign(Error('attachmentNotReady'),{status:409})
   total+=rec.size
   if(total>MAX_MSG_TOTAL_BYTES)throw Object.assign(Error('fileTooLarge'),{status:413})
   out.push({
    uploadId:rec.uploadId,
    filename:rec.filename,
    mimeType:rec.mimeType,
    size:rec.size,
    sha256:rec.sha256,
    isImage:rec.isImage,
    width:rec.width,
    height:rec.height,
    filePath:rec.finalPath
   })
  }
  return out
 }

 function bindToTask(uploadIds,taskId){
  for(const id of uploadIds||[]){
   const rec=records.get(id)
   if(rec)rec.boundTaskId=taskId
  }
 }

 function releaseTask(taskId){
  const now=Date.now()
  for(const [id,rec] of records){
   if(rec.boundTaskId===taskId){
    rec.boundTaskId=''
    // Keep briefly (60s) in case of immediate inspection, then expire/clean
    rec.expiresAt=now+60000
   }
  }
 }

 function invalidatePair(pairId){
  for(const [id,rec] of [...records]){
   if(rec.pairId===pairId&&!rec.boundTaskId)removeRecord(id)
  }
 }

 const timer=setInterval(cleanupExpired,60000).unref()

 function peekDigests({pairId,uploadIds}){
  if(!Array.isArray(uploadIds)||!uploadIds.length)return {foundAll:true,digests:[]}
  const seen=new Set(),digests=[]
  let foundAll=true
  for(const rawId of uploadIds){
   const id=String(rawId||'')
   if(!id||seen.has(id))continue
   seen.add(id)
   const rec=records.get(id)
   if(rec&&rec.pairId===pairId&&rec.sha256)digests.push(rec.sha256)
   else foundAll=false
  }
  return {foundAll,digests}
 }

 return {
  initUpload,
  statusUpload,
  appendChunk,
  finishUpload,
  cancelUpload,
  validateAttachments,
  peekDigests,
  bindToTask,
  releaseTask,
  invalidatePair,
  cleanupExpired,
  close(){clearInterval(timer)}
 }
}
