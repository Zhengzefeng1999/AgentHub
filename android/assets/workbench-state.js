// Local navigation only. Never persist row titles, paths, drafts or model data here.
;(function(root){
 'use strict'
 const valid=x=>typeof x==='string'&&x.trim().length>0&&x.length<=1024
 const fields=['host','pairId','kind','threadId']
 const key=r=>JSON.stringify(fields.map(k=>r[k]))
 function clean(r){
  if(!r||!fields.every(k=>valid(r[k])))return null
  return Object.fromEntries(fields.map(k=>[k,r[k]]))
 }
 function restore(value){
  const rows=[],seen=new Set()
  if(value?.v!==1||!Array.isArray(value.rows))return rows
  for(const raw of value.rows){
   const r=clean(raw)
   if(!r||seen.has(key(r)))continue
   rows.push(r)
   seen.add(key(r))
   if(rows.length===20)break
  }
  return rows
 }
 function visit(rows,r){
  return restore({v:1,rows:[r,...rows]})
 }
 function prune(rows,devices){
  // Cold boot may not have a confirmed pairing until the first authenticated list.
  return rows.filter(r=>devices.some(d=>d.host===r.host&&(!d.pairId||d.pairId===r.pairId)))
 }
 function editable(d){
  return !!(d&&!d.inBackup&&!d.archivedConflict&&!d.awaitingBind&&
   (d.text?.trim()||d.attachmentIds?.length||d.quotes?.length))
 }
 function sameDraft(a,b){
  return !!(a&&b&&[...fields,'scopeType','draftId','projectId','formId'].every(k=>a[k]===b[k]))
 }
 function pending(s){
  return !!s&&!s.dismissed&&(s.status==='checking'||s.status==='verify'||(s.status==='accepted'&&(s.boundStatus==='pending_bind'||s.taskStatus==='verify')))
 }
 function matches(groups,kind,id,effort){
  if(!valid(id)||!Array.isArray(groups))return []
  let provider='',model=id
  if(kind==='Pi'){
   const parts=id.split('::')
   if(parts.length!==2||!parts.every(valid))return []
   ;[provider,model]=parts
  }
  return groups.filter(g=>g&&g.kind===kind&&g.provider===provider&&g.model===model&&(!effort||g.effort===effort))
 }
 function metrics(g){
  const first=Number.isFinite(g.firstMs)?(g.firstMs/1000).toFixed(2)+' 秒':'—'
  const speed=g.measured>0&&Number.isFinite(g.avgTps)?'约 '+g.avgTps.toFixed(1)+' t/s':'—'
  return '首字 '+first+' · '+speed+' · 测速 '+(g.measured||0)+' 次'+(g.measured>0&&g.measured<3?'（样本少）':'')
 }
 // Stateful guard for navigation across async lookups. A newer intent supersedes all older ones.
 function navigation(){
  let sequence=0
  return {begin(){const ticket=++sequence;return ()=>ticket===sequence},cancel(){sequence++}}
 }
 const api={key,restore,visit,prune,editable,sameDraft,pending,matches,metrics,navigation}
 if(typeof module!=='undefined'&&module.exports)module.exports=api
 else root.AgentHubWorkbench=api
})(globalThis)
