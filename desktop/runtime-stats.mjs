// Metrics are local to the pair. Never persist prompts, model output or tool arguments.
const valid=n=>Number.isSafeInteger(n)&&n>=0
const label=s=>typeof s==='string'?s.trim().slice(0,180):''
const day=86400000

export function measureRun({meter,now=()=>performance.now()}){
 const started=now(),tools=new Set()
 let model='',provider='',effort='',firstMs=null,anonymous=0,contextTokens=null,contextWindow=null
 let calls=0,input=0,output=0,lastCall=false
 function record(type,v){
  if(type==='delta'&&firstMs===null&&typeof v==='string'&&v.trim())firstMs=Math.max(0,Math.round(now()-started))
  if(type==='tool_start'){
   if(v?.toolId)tools.add(v.toolId)
   else anonymous++
  }
  if(type!=='usage'&&type!=='parameters')return
  if(v?.confirmed===false||!v)return
  if((label(v.model)&&model&&model!==label(v.model))||(label(v.provider)&&provider&&provider!==label(v.provider))){
   contextWindow=null
   contextTokens=null
   provider=''
  }
  if(label(v.model))model=label(v.model)
  if(label(v.provider))provider=label(v.provider)
  if(label(v.effort))effort=label(v.effort)
  if(valid(v.contextWindow)&&v.contextWindow>0)contextWindow=v.contextWindow
  if(type==='usage'){
   contextTokens=valid(v.contextTokens)?v.contextTokens:null
   if(v.lastCall){
    // Codex reports a replaceable last-invocation snapshot, not a turn delta.
    lastCall=true
    calls=1
    input=valid(v.input)?v.input:null
    output=valid(v.output)?v.output:null
   }else if(v.invocation){
    calls++
    input=valid(v.input)&&input!==null?input+v.input:null
    output=valid(v.output)&&output!==null?output+v.output:null
   }
  }
 }
 function read(){
  return {model,provider,effort,firstMs,tools:tools.size+anonymous,
   elapsedMs:Math.max(0,Math.round(now()-started)),contextTokens,contextWindow,
   lastCall,input:calls?input:null,output:calls?output:null,...meter.totals()}
 }
 return {record,read}
}

const median=arr=>{
 const sorted=arr.filter(Number.isFinite).sort((a,b)=>a-b)
 if(!sorted.length)return null
 const m=sorted.length>>1
 return sorted.length%2?sorted[m]:(sorted[m-1]+sorted[m])/2
}
export function summarize(rows){
 const groups=new Map()
 for(const r of rows){
  const key=JSON.stringify([r.kind,r.provider,r.model,r.effort])
  if(!groups.has(key))groups.set(key,[])
  groups.get(key).push(r)
 }
 return [...groups.values()].map(items=>{
  const {kind,model,provider,effort}=items[0]
  const good=items.filter(r=>r.status==='done')
  return {kind,model,provider,effort,total:items.length,success:good.length,
   failed:items.filter(r=>r.status==='error').length,aborted:items.filter(r=>r.status==='aborted').length,
   measured:good.filter(r=>Number.isFinite(r.avgTps)).length,
   avgTps:median(good.map(r=>r.avgTps)),firstMs:median(good.map(r=>r.firstMs)),
   elapsedMs:median(good.map(r=>r.elapsedMs))}
 }).sort((a,b)=>b.total-a.total)
}

export function runStore(db){
 db.exec('CREATE TABLE IF NOT EXISTS run_stats(id TEXT PRIMARY KEY,pair TEXT,thread TEXT,project TEXT,at INTEGER,data TEXT)')
 db.exec('CREATE INDEX IF NOT EXISTS run_stats_window ON run_stats(pair,at DESC)')
 function sample(run){
  return {kind:run.kind,status:run.status,at:run.finishedAt||run.createdAt,...run.metrics.read()}
 }
 function save(run){
  const at=run.finishedAt
  if(!at||run.status==='running')return
  db.prepare('INSERT OR IGNORE INTO run_stats VALUES (?,?,?,?,?,?)')
    .run(run.id,run.pairId,run.threadId,run.statsProject||'',at,JSON.stringify(sample(run)))
  db.prepare('DELETE FROM run_stats WHERE at<? OR rowid IN (SELECT rowid FROM run_stats ORDER BY at DESC,rowid DESC LIMIT -1 OFFSET 1000)').run(at-30*day)
 }
 function report(d,{days,threadId},runs,visibleThreads=null){
  const window=[1,7,30].includes(days)?days:7
  const allowed=d.allowedProjects?.length?new Set(d.allowedProjects.map(x=>x.toLowerCase())):null
  const visible=(thread,project)=>(!threadId||thread===threadId)&&(!allowed||
   (visibleThreads?visibleThreads.has(thread):!!project&&allowed.has(project.toLowerCase())))
  const all=db.prepare('SELECT thread,project,data FROM run_stats WHERE pair=? AND at>=? ORDER BY at DESC,rowid DESC LIMIT 1000')
    .all(d.pairId,Date.now()-window*day)
  const rows=all.filter(r=>visible(r.thread,r.project)).map(r=>JSON.parse(r.data))
  const current=[]
  for(const r of runs.values()){
   if(r.pairId===d.pairId&&r.status==='running'&&visible(r.threadId,r.statsProject))current.push(sample(r))
  }
  return {pairId:d.pairId,days:window,count:rows.length,groups:summarize(rows),recent:rows.slice(0,10),current}
 }
 return {save,report}
}
