import {execFile,spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import {resolveSafePath} from './workspace-files.mjs'

export const MAX_PDF_BYTES=20*1024*1024
export const MAX_DOCX_BYTES=10*1024*1024
export const MAX_AUDIO_BYTES=12*1024*1024
export const MAX_AUDIO_CHUNK_BYTES=512*1024
const MAX_INFLATE_BYTES=2*1024*1024
const MAX_DOCX_BLOCKS=600

export const AUDIO_MIME={
 '.mp3':'audio/mpeg',
 '.wav':'audio/wav',
 '.ogg':'audio/ogg',
 '.m4a':'audio/mp4',
 '.aac':'audio/aac',
 '.flac':'audio/flac',
 '.webm':'audio/webm'
}

export const DEFAULT_PREVIEW_FEATURES={
 pdfPreview:true,
 audioPreview:true,
 docxPreview:true
}

function err(status,message){
 return Object.assign(Error(message),{status})
}

function readBoundedFile(fullPath,maxBytes){
 let fd
 try{fd=fs.openSync(fullPath,'r')}catch(e){
  if(e?.code==='ENOENT')throw err(404,'missing')
  throw err(403,'pathDenied')
 }
 try{
  const st=fs.fstatSync(fd)
  if(!st.isFile())throw err(400,'notFile')
  const meta={size:st.size,mtimeMs:Math.round(st.mtimeMs||0),fileVersion:`${st.size}:${Math.round(st.mtimeMs||0)}`}
  if(st.size>maxBytes){
   return {tooLarge:true,buf:null,...meta}
  }
  const buf=Buffer.alloc(st.size)
  let off=0
  while(off<st.size){
   const n=fs.readSync(fd,buf,off,st.size-off,off)
   if(n<=0)break
   off+=n
  }
  return {tooLarge:false,buf:off===buf.length?buf:buf.subarray(0,off),...meta}
 }finally{fs.closeSync(fd)}
}

function stripDangerousText(s){
 return String(s||'')
  .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,'')
  .replace(/\r\n?/g,'\n')
}

// PDFium reads only the already-authorized bytes. The HTTP path never blocks
// the event loop waiting for a renderer. Keep the sync entry for local callers.
function renderer(page){
 const tools=process.env.AGENTHUB_TOOLS||(fs.existsSync('D:\\Tools\\AgentHub')?'D:\\Tools\\AgentHub':path.join(process.env.LOCALAPPDATA||'','AgentHubTools'))
 const exe=process.platform==='win32'?path.join(tools,'python','Scripts','python.exe'):'python3'
 const args=['-I',fileURLToPath(new URL('./pdf-page.py',import.meta.url)),String(Number.isSafeInteger(page)?page:1)]
 const options={timeout:10000,windowsHide:true,maxBuffer:5*1024*1024,encoding:'utf8'}
 return {exe,args,options}
}

function pdfResponse(meta,stdout,error){
 let page
 if(!error)try{page=JSON.parse(stdout)}catch{}
 if(!page?.imageBase64){
  const code=page?.error||'pdfUnavailable'
  const message=code==='pdfUnavailable'?'PDF 预览组件不可用，请在电脑端运行 prepare.ps1 后重试':
   code==='fileTooLarge'?'本页过大，请使用原文件查看':'无法渲染此 PDF，请检查原文件'
  return {...meta,ok:false,error:code,message}
 }
 const text=stripDangerousText(page.text||'')
 return {...meta,...page,text,ok:true,hasText:!!text.trim()}
}

let pdfWorkers=0
function renderPage(meta,buf,page,asyncMode){
 const {exe,args,options}=renderer(page)
 if(!asyncMode){
  const result=spawnSync(exe,args,{...options,input:buf})
  return pdfResponse(meta,result.stdout,result.error||result.status)
 }
 return new Promise(resolve=>{
  pdfWorkers++
  const done=(err,stdout)=>{
   pdfWorkers--
   resolve(pdfResponse(meta,stdout,err))
  }
  let proc
  try{proc=execFile(exe,args,options,done)}catch(err){done(err);return}
  proc.stdin.on('error',()=>{}) // a missing or stopped renderer is handled by done
  proc.stdin.end(buf)
 })
}

export function previewPdfPage(rootDir,rawRel,{page=1,maxFileBytes=MAX_PDF_BYTES,asyncMode=false}={}){
 if(asyncMode&&pdfWorkers>=2)return {ok:false,format:'pdf',error:'busy',message:'PDF 预览繁忙，请稍后重试'}
 const {fullPath,relPath}=resolveSafePath(rootDir,rawRel)
 if(!relPath)throw err(400,'notFile')
 const name=path.basename(fullPath)
 const loaded=readBoundedFile(fullPath,Math.min(MAX_PDF_BYTES,Number(maxFileBytes)||MAX_PDF_BYTES))
 if(loaded.tooLarge){
  return {
   ok:false,format:'pdf',error:'fileTooLarge',
   message:`PDF 体积超过 ${Math.round(MAX_PDF_BYTES/1024/1024)} MB 上限，暂不支持直接预览`,
   name,relPath,size:loaded.size,mtimeMs:loaded.mtimeMs,fileVersion:loaded.fileVersion
  }
 }
 const buf=loaded.buf
 if(!buf||buf.length<12||buf.subarray(0,5).toString('ascii')!=='%PDF-'){
  return {
   ok:false,format:'pdf',error:'corruptFile',
   message:'PDF 文件头无效或文件已损坏',
   name,relPath,size:loaded.size,mtimeMs:loaded.mtimeMs,fileVersion:loaded.fileVersion
  }
 }
 const latin=buf.toString('latin1')
 if(!latin.includes('%%EOF')&&!latin.includes('endobj')){
  return {
   ok:false,format:'pdf',error:'corruptFile',
   message:'PDF 结构不完整或已截断',
   name,relPath,size:loaded.size,mtimeMs:loaded.mtimeMs,fileVersion:loaded.fileVersion
  }
 }
 if(/\/Encrypt\s+(?:\d+\s+\d+\s+R|<<)/.test(latin)){
  return {
   ok:false,format:'pdf',error:'encryptedFile',
   message:'此 PDF 已加密保护，暂不支持手机端预览',
   name,relPath,size:loaded.size,mtimeMs:loaded.mtimeMs,fileVersion:loaded.fileVersion
  }
 }

 return renderPage({name,relPath,format:'pdf',size:loaded.size,mtimeMs:loaded.mtimeMs,fileVersion:loaded.fileVersion},buf,page,asyncMode)
}

// === DOCX PURE-NODE BOUNDED ZIP + XML TEXT/STRUCTURE EXTRACTOR (ZERO XXE / ZERO MACROS / ZERO EXTERNAL LINKS) ===
function readZipEntryFromBuffer(buf,wantName){
 // Find End of Central Directory (0x06054b50) scanning backwards max 65557 bytes
 const minPos=Math.max(0,buf.length-65557)
 let eocd=-1
 for(let p=buf.length-22;p>=minPos;p--){
  if(buf.readUInt32LE(p)===0x06054b50){eocd=p;break}
 }
 if(eocd<0)return {corrupt:true}
 const totalEntries=buf.readUInt16LE(eocd+10)
 const cdSize=buf.readUInt32LE(eocd+12)
 const cdOffset=buf.readUInt32LE(eocd+16)
 if(cdOffset+cdSize>buf.length||totalEntries>2000)return {corrupt:true}

 let pos=cdOffset
 let hasEncryption=false
 let foundEntry=null
 for(let i=0;i<totalEntries&&pos+46<=cdOffset+cdSize;i++){
  if(buf.readUInt32LE(pos)!==0x02014b50)return {corrupt:true}
  const gpFlag=buf.readUInt16LE(pos+8)
  const method=buf.readUInt16LE(pos+10)
  const compSize=buf.readUInt32LE(pos+20)
  const uncompSize=buf.readUInt32LE(pos+24)
  const nameLen=buf.readUInt16LE(pos+28)
  const extraLen=buf.readUInt16LE(pos+30)
  const commentLen=buf.readUInt16LE(pos+32)
  const localOff=buf.readUInt32LE(pos+42)
  const entryName=buf.subarray(pos+46,pos+46+nameLen).toString('utf8')
  pos+=46+nameLen+extraLen+commentLen
  if(/encryptioninfo|encryptedpackage/i.test(entryName))hasEncryption=true
  if(entryName===wantName){
   if((gpFlag&1)!==0)return {encrypted:true}
   foundEntry={method,compSize,uncompSize,localOff}
  }
 }
 if(hasEncryption)return {encrypted:true}
 if(!foundEntry)return {missingEntry:true}
 if(foundEntry.uncompSize>MAX_INFLATE_BYTES)return {tooLarge:true}
 const lo=foundEntry.localOff
 if(lo+30>buf.length||buf.readUInt32LE(lo)!==0x04034b50)return {corrupt:true}
 const lNameLen=buf.readUInt16LE(lo+26)
 const lExtraLen=buf.readUInt16LE(lo+28)
 const dataStart=lo+30+lNameLen+lExtraLen
 const dataEnd=dataStart+foundEntry.compSize
 if(dataEnd>buf.length)return {corrupt:true}
 const rawData=buf.subarray(dataStart,dataEnd)
 if(foundEntry.method===0){
  return {ok:true,data:rawData.subarray(0,MAX_INFLATE_BYTES)}
 }
 if(foundEntry.method===8){
  try{
   const out=zlib.inflateRawSync(rawData,{maxOutputLength:MAX_INFLATE_BYTES})
   return {ok:true,data:out}
  }catch{return {corrupt:true}}
 }
 return {corrupt:true}
}

function safeCodePoint(cp){
 // M5: Guard against out-of-range or invalid Unicode scalar values (prevents uncaught RangeError on corrupt/crafted DOCX!)
 if(!Number.isInteger(cp)||cp<0||cp>0x10ffff||(cp>=0xd800&&cp<=0xdfff))return ''
 try{return String.fromCodePoint(cp)}catch{return ''}
}

function decodeXmlEntities(s){
 return String(s||'')
  .replace(/&#x([0-9a-fA-F]{1,8});/g,(_,h)=>safeCodePoint(parseInt(h,16)))
  .replace(/&#(\d{1,10});/g,(_,d)=>safeCodePoint(parseInt(d,10)))
  .replace(/&lt;/g,'<')
  .replace(/&gt;/g,'>')
  .replace(/&quot;/g,'"')
  .replace(/&apos;/g,"'")
  .replace(/&amp;/g,'&')
}

function extractParagraphText(pXml){
 const parts=[]
 const re=/<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>/g
 let m
 while((m=re.exec(pXml))!==null){
  if(m[1]!==undefined)parts.push(decodeXmlEntities(m[1]))
  else if(m[0].startsWith('<w:tab'))parts.push('\t')
  else parts.push('\n')
 }
 return stripDangerousText(parts.join('')).trim()
}

export function parseDocxXmlBlocks(xmlStr){
 const xml=String(xmlStr||'')
 // Strict anti-XXE guard: refuse DOCTYPE / ENTITY declarations!
 if(/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml))return {xxeBlocked:true,blocks:[]}
 const bodyMatch=xml.match(/<w:body\b[^>]*>([\s\S]*?)<\/w:body>/)
 const body=bodyMatch?bodyMatch[1]:xml
 const blocks=[]
 let truncated=false
 // Tokenize top-level tables and paragraphs in document order
 const tokenRe=/<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>|<w:p\b[^>]*>[\s\S]*?<\/w:p>/g
 let m
 while((m=tokenRe.exec(body))!==null){
  if(blocks.length>=MAX_DOCX_BLOCKS){truncated=true;break}
  const chunk=m[0]
  if(chunk.startsWith('<w:tbl')){
   const rows=[]
   const trRe=/<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g
   let tr
   while((tr=trRe.exec(chunk))!==null&&rows.length<80){
    const cells=[]
    const tcRe=/<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g
    let tc
    while((tc=tcRe.exec(tr[1]))!==null&&cells.length<20){
     const pTexts=[]
     const pRe=/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g
     let pm
     while((pm=pRe.exec(tc[1]))!==null){
      const t=extractParagraphText(pm[0])
      if(t)pTexts.push(t)
     }
     cells.push(pTexts.join('\n'))
    }
    if(cells.length)rows.push(cells)
   }
   if(rows.length)blocks.push({type:'table',rows})
  }else{
   const text=extractParagraphText(chunk)
   if(!text)continue
   const hMatch=chunk.match(/<w:pStyle\b[^>]*w:val="(?:Heading|Title)(\d?)"/i)
   if(hMatch){
    const lvl=Math.max(1,Math.min(4,parseInt(hMatch[1],10)||1))
    blocks.push({type:'heading',level:lvl,text})
   }else{
    blocks.push({type:'paragraph',text})
   }
  }
 }
 return {xxeBlocked:false,blocks,truncated}
}

export function previewDocx(rootDir,rawRel,{maxFileBytes=MAX_DOCX_BYTES}={}){
 const {fullPath,relPath}=resolveSafePath(rootDir,rawRel)
 if(!relPath)throw err(400,'notFile')
 const name=path.basename(fullPath)
 const loaded=readBoundedFile(fullPath,Math.min(MAX_DOCX_BYTES,Number(maxFileBytes)||MAX_DOCX_BYTES))
 if(loaded.tooLarge){
  return {
   ok:false,format:'docx',error:'fileTooLarge',
   message:`DOCX 体积超过 ${Math.round(MAX_DOCX_BYTES/1024/1024)} MB 上限，暂不支持直接预览`,
   name,relPath,size:loaded.size,mtimeMs:loaded.mtimeMs,fileVersion:loaded.fileVersion
  }
 }
 const buf=loaded.buf
 if(!buf||buf.length<8){
  return {ok:false,format:'docx',error:'corruptFile',message:'DOCX 文件为空或已损坏',name,relPath,size:loaded.size,mtimeMs:loaded.mtimeMs,fileVersion:loaded.fileVersion}
 }
 // Encrypted Office OLE2 compound file magic: D0 CF 11 E0 A1 B1 1A E1
 if(buf[0]===0xd0&&buf[1]===0xcf&&buf[2]===0x11&&buf[3]===0xe0){
  return {ok:false,format:'docx',error:'encryptedFile',message:'此 DOCX 已加密，暂不支持手机端预览',name,relPath,size:loaded.size,mtimeMs:loaded.mtimeMs,fileVersion:loaded.fileVersion}
 }
 if(buf[0]!==0x50||buf[1]!==0x4b){
  return {ok:false,format:'docx',error:'corruptFile',message:'DOCX 文件格式无效或已损坏',name,relPath,size:loaded.size,mtimeMs:loaded.mtimeMs,fileVersion:loaded.fileVersion}
 }
 const zipRes=readZipEntryFromBuffer(buf,'word/document.xml')
 if(zipRes.encrypted){
  return {ok:false,format:'docx',error:'encryptedFile',message:'此 DOCX 已加密，暂不支持手机端预览',name,relPath,size:loaded.size,mtimeMs:loaded.mtimeMs,fileVersion:loaded.fileVersion}
 }
 if(zipRes.tooLarge){
  return {ok:false,format:'docx',error:'fileTooLarge',message:'DOCX 正文解压体积超过安全上限，暂不支持直接预览',name,relPath,size:loaded.size,mtimeMs:loaded.mtimeMs,fileVersion:loaded.fileVersion}
 }
 if(!zipRes.ok||!zipRes.data){
  return {ok:false,format:'docx',error:'corruptFile',message:'DOCX 压缩结构损坏或缺少 word/document.xml',name,relPath,size:loaded.size,mtimeMs:loaded.mtimeMs,fileVersion:loaded.fileVersion}
 }
 let parsed
 try{
  parsed=parseDocxXmlBlocks(zipRes.data.toString('utf8'))
 }catch{
  return {ok:false,format:'docx',error:'corruptFile',message:'DOCX 正文 XML 解析失败或已损坏',name,relPath,size:loaded.size,mtimeMs:loaded.mtimeMs,fileVersion:loaded.fileVersion}
 }
 if(parsed.xxeBlocked){
  return {ok:false,format:'docx',error:'corruptFile',message:'DOCX 包含不安全的 XML 外部实体声明，已拒绝预览',name,relPath,size:loaded.size,mtimeMs:loaded.mtimeMs,fileVersion:loaded.fileVersion}
 }
 return {
  ok:true,
  format:'docx',
  name,
  relPath,
  blocks:parsed.blocks,
  truncated:!!parsed.truncated,
  size:loaded.size,
  mtimeMs:loaded.mtimeMs,
  fileVersion:loaded.fileVersion
 }
}

// === AUDIO MAGIC-BYTE VALIDATED BOUNDED CHUNKED STREAMING ===
function hasValidAudioMagic(ext,hdr){
 if(!hdr||hdr.length<4)return false
 if(ext==='.wav')return hdr.length>=12&&hdr.subarray(0,4).toString('ascii')==='RIFF'&&hdr.subarray(8,12).toString('ascii')==='WAVE'
 if(ext==='.ogg')return hdr.subarray(0,4).toString('ascii')==='OggS'
 if(ext==='.flac')return hdr.subarray(0,4).toString('ascii')==='fLaC'
 if(ext==='.mp3')return hdr.subarray(0,3).toString('ascii')==='ID3'||(hdr[0]===0xff&&(hdr[1]&0xe0)===0xe0)
 if(ext==='.m4a')return hdr.length>=8&&hdr.subarray(4,8).toString('ascii')==='ftyp'
 if(ext==='.aac')return (hdr[0]===0xff&&(hdr[1]&0xf0)===0xf0)||hdr.subarray(0,4).toString('ascii')==='ADIF'
 if(ext==='.webm')return hdr[0]===0x1a&&hdr[1]===0x45&&hdr[2]===0xdf&&hdr[3]===0xa3
 return false
}

export function previewAudioChunk(rootDir,rawRel,{offset=0,chunkBytes=MAX_AUDIO_CHUNK_BYTES,maxFileBytes=MAX_AUDIO_BYTES}={}){
 const {fullPath,relPath}=resolveSafePath(rootDir,rawRel)
 if(!relPath)throw err(400,'notFile')
 const name=path.basename(fullPath)
 const ext=path.extname(name).toLowerCase()
 const mimeType=AUDIO_MIME[ext]
 if(!mimeType)throw err(400,'unsupportedFile')

 let fd
 try{fd=fs.openSync(fullPath,'r')}catch(e){
  if(e?.code==='ENOENT')throw err(404,'missing')
  throw err(403,'pathDenied')
 }
 try{
  const st=fs.fstatSync(fd)
  if(!st.isFile())throw err(400,'notFile')
  const meta={size:st.size,mtimeMs:Math.round(st.mtimeMs||0),fileVersion:`${st.size}:${Math.round(st.mtimeMs||0)}`}
  const limit=Math.min(MAX_AUDIO_BYTES,Number(maxFileBytes)||MAX_AUDIO_BYTES)
  if(st.size>limit){
   return {ok:false,format:'audio',error:'fileTooLarge',message:`音频体积超过 ${Math.round(limit/1024/1024)} MB 上限，暂不支持在线播放`,name,relPath,mimeType,...meta}
  }
  const hdr=Buffer.alloc(Math.min(16,st.size))
  if(hdr.length>0)fs.readSync(fd,hdr,0,hdr.length,0)
  if(!hasValidAudioMagic(ext,hdr)){
   return {ok:false,format:'audio',error:'corruptFile',message:'音频文件头无效或已损坏',name,relPath,mimeType,...meta}
  }
  const start=Math.max(0,Math.min(st.size,Number.isSafeInteger(offset)?offset:0))
  const want=Math.max(1024,Math.min(MAX_AUDIO_CHUNK_BYTES,Number(chunkBytes)||MAX_AUDIO_CHUNK_BYTES))
  const toRead=Math.min(want,st.size-start)
  const buf=Buffer.alloc(toRead)
  let readDone=0
  while(readDone<toRead){
   const n=fs.readSync(fd,buf,readDone,toRead-readDone,start+readDone)
   if(n<=0)break
   readDone+=n
  }
  const actual=readDone===buf.length?buf:buf.subarray(0,readDone)
  const nextOffset=start+actual.length
  return {
   ok:true,
   format:'audio',
   name,
   relPath,
   mimeType,
   offset:start,
   nextOffset,
   eof:nextOffset>=st.size,
   totalSize:st.size,
   mtimeMs:meta.mtimeMs,
   fileVersion:meta.fileVersion,
   base64Chunk:actual.toString('base64')
  }
 }finally{fs.closeSync(fd)}
}
