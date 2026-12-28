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
const MAX_PDF_PAGE_CHARS=64*1024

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

// === PDF BOUNDED STRUCTURAL PAGE EXTRACTOR (ZERO EXTERNAL RESOURCES / ZERO SHELL EXEC) ===
function decodePdfLiteralString(raw){
 let out=''
 for(let i=0;i<raw.length;i++){
  const ch=raw[i]
  if(ch==='\\'&&i+1<raw.length){
   const nx=raw[++i]
   if(nx==='n')out+='\n'
   else if(nx==='r')out+='\r'
   else if(nx==='t')out+='\t'
   else if(nx==='b')out+='\b'
   else if(nx==='f')out+='\f'
   else if(nx==='('||nx===')'||nx==='\\')out+=nx
   else if(/[0-7]/.test(nx)){
    let oct=nx
    if(i+1<raw.length&&/[0-7]/.test(raw[i+1]))oct+=raw[++i]
    if(i+1<raw.length&&/[0-7]/.test(raw[i+1]))oct+=raw[++i]
    out+=String.fromCharCode(parseInt(oct,8))
   }else if(nx==='\n'||nx==='\r'){
    if(nx==='\r'&&raw[i+1]==='\n')i++
   }else out+=nx
  }else{
   out+=ch
  }
 }
 return out
}

function decodePdfHexString(hex){
 const clean=String(hex||'').replace(/\s+/g,'')
 const padded=clean.length%2===1?clean+'0':clean
 if(!/^[0-9a-fA-F]*$/.test(padded))return ''
 const buf=Buffer.from(padded,'hex')
 if(buf.length>=2&&buf[0]===0xfe&&buf[1]===0xff){
  // UTF-16BE BOM
  let out=''
  for(let i=2;i+1<buf.length;i+=2)out+=String.fromCharCode((buf[i]<<8)|buf[i+1])
  return out
 }
 return buf.toString('latin1')
}

function extractTextFromPdfStream(streamText){
 const chunks=[]
 // Match parenthesized literals followed by Tj or inside [...] TJ
 let i=0
 const s=String(streamText||'')
 while(i<s.length&&chunks.length<4000){
  const idxParen=s.indexOf('(',i)
  const idxHex=s.indexOf('<',i)
  let next=-1,kind=''
  if(idxParen>=0&&(idxHex<0||idxParen<idxHex)){next=idxParen;kind='paren'}
  else if(idxHex>=0){next=idxHex;kind='hex'}
  else break
  if(kind==='paren'){
   let j=next+1,depth=1,raw=''
   while(j<s.length&&depth>0){
    const c=s[j]
    if(c==='\\'&&j+1<s.length){raw+=c+s[j+1];j+=2;continue}
    if(c==='(')depth++
    else if(c===')'){depth--;if(depth===0){j++;break}}
    raw+=c;j++
   }
   // Check if followed shortly by Tj / ' / " / TJ
   const tail=s.slice(j,j+24)
   if(/^\s*(?:Tj|'|"|\][\s\d.-]*TJ)/i.test(tail)||/^\s*[\d.-]+\s*\(/.test(tail)){
    const decoded=decodePdfLiteralString(raw)
    if(decoded.trim())chunks.push(decoded)
   }
   i=j
  }else{
   if(s[next+1]==='<'){i=next+2;continue} // dict << ... >>
   const end=s.indexOf('>',next+1)
   if(end<0)break
   const tail=s.slice(end+1,end+24)
   if(/^\s*(?:Tj|'|"|\][\s\d.-]*TJ)/i.test(tail)){
    const decoded=decodePdfHexString(s.slice(next+1,end))
    if(decoded.trim())chunks.push(decoded)
   }
   i=end+1
  }
 }
 return stripDangerousText(chunks.join(' ').replace(/\s{2,}/g,' ').trim())
}

function parsePdfObjects(buf){
 const latin=buf.toString('latin1')
 const objMap=new Map()
 const objRe=/(\d+)\s+(\d+)\s+obj\b/g
 let m
 while((m=objRe.exec(latin))!==null){
  const objNum=parseInt(m[1],10)
  const startBody=m.index+m[0].length
  const endIdx=latin.indexOf('endobj',startBody)
  if(endIdx<0)break
  const bodyStr=latin.slice(startBody,endIdx)
  let streamBuf=null
  const stMatch=/stream\r?\n/.exec(bodyStr)
  if(stMatch){
   const absStreamStart=startBody+stMatch.index+stMatch[0].length
   const endStreamIdx=latin.indexOf('endstream',absStreamStart)
   if(endStreamIdx>=absStreamStart&&endStreamIdx<=endIdx){
    streamBuf=buf.subarray(absStreamStart,endStreamIdx)
   }
  }
  objMap.set(objNum,{num:objNum,dict:stMatch?bodyStr.slice(0,stMatch.index):bodyStr,streamBuf})
  objRe.lastIndex=endIdx+6
 }
 return objMap
}

function decompressPdfStream(obj){
 if(!obj?.streamBuf)return ''
 const dict=obj.dict||''
 if(/\/Filter\s*(?:\[\s*)?\/FlateDecode\b/.test(dict)){
  try{
   const inflated=zlib.inflateSync(obj.streamBuf,{maxOutputLength:MAX_INFLATE_BYTES})
   return inflated.toString('latin1')
  }catch{return ''}
 }
 return obj.streamBuf.subarray(0,MAX_INFLATE_BYTES).toString('latin1')
}

export function previewPdfPage(rootDir,rawRel,{page=1,maxFileBytes=MAX_PDF_BYTES}={}){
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

 const objMap=parsePdfObjects(buf)
 const pageObjs=[]
 for(const obj of objMap.values()){
  if(/\/Type\s*\/Page\b(?!s)/.test(obj.dict)){
   pageObjs.push(obj)
  }
 }
 if(!pageObjs.length){
  return {
   ok:false,format:'pdf',error:'corruptFile',
   message:'未能从 PDF 中解析出有效页面',
   name,relPath,size:loaded.size,mtimeMs:loaded.mtimeMs,fileVersion:loaded.fileVersion
  }
 }
 const totalPages=pageObjs.length
 const targetPage=Math.max(1,Math.min(totalPages,Number.isInteger(page)?page:1))
 const pageObj=pageObjs[targetPage-1]

 // Resolve /Contents N 0 R or /Contents [N 0 R ...]
 const contentRefs=[]
 const arrMatch=pageObj.dict.match(/\/Contents\s*\[([^\]]+)\]/)
 if(arrMatch){
  const refRe=/(\d+)\s+\d+\s+R/g
  let rm
  while((rm=refRe.exec(arrMatch[1]))!==null)contentRefs.push(parseInt(rm[1],10))
 }else{
  const singleMatch=pageObj.dict.match(/\/Contents\s+(\d+)\s+\d+\s+R/)
  if(singleMatch)contentRefs.push(parseInt(singleMatch[1],10))
 }
 const parts=[]
 for(const refNum of contentRefs.slice(0,16)){
  const cObj=objMap.get(refNum)
  if(!cObj)continue
  const rawStream=decompressPdfStream(cObj)
  if(rawStream){
   const txt=extractTextFromPdfStream(rawStream)
   if(txt)parts.push(txt)
  }
 }
 let pageText=parts.join('\n\n')
 let pageTruncated=false
 if(pageText.length>MAX_PDF_PAGE_CHARS){
  pageText=pageText.slice(0,MAX_PDF_PAGE_CHARS)
  pageTruncated=true
 }
 return {
  ok:true,
  format:'pdf',
  name,
  relPath,
  page:targetPage,
  totalPages,
  text:pageText,
  hasText:!!pageText.trim(),
  pageTruncated,
  size:loaded.size,
  mtimeMs:loaded.mtimeMs,
  fileVersion:loaded.fileVersion
 }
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
