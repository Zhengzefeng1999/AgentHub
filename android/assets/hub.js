'use strict'
const by=id=>document.getElementById(id)
const icons={
 refresh:'M20 10a8 8 0 1 0-1 6M20 4v6h-6',
 add:'M5 12h14M12 5v14',
 scan:'M3 9V4h6M15 4h6v5M3 15v5h6M15 20h6v-5M4 12h16',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
 inbox:'M4 4h16v13h-9l-5 4v-4H4ZM8 9h8m-8 4h5',
 pc:'M3 4h18v13H3ZM8 21h8m-4-4v4',
 back:'M15 5l-7 7 7 7',
 send:'M5 11l7-7 7 7m-7-7v16',
 stop:'M7 7h10v10H7Z',
 chevron:'M6 9l6 6 6-6',
 spark:'M12 3l2.2 6.2L20 12l-5.8 2.8L12 21l-2.2-6.2L4 12l5.8-2.8Z',
 check:'M5 13l4 4L19 7',
 Codex:'M9 5L3 12l6 7M15 5l6 7-6 7M14 9l-4 6',
 Antigravity:'M2 18C9 17 8 5 12 5s3 12 10 13M8 16h8',
 Pi:'M4 8q1-3 5-2h11M10 6L7 19m9-13v10q0 4 4 2'
}
function el(tag,cls,text){
 const e=document.createElement(tag)
 if(cls)e.className=cls
 if(text!=null)e.textContent=text
 return e
}
function icon(name){
 const ns='http://www.w3.org/2000/svg',s=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path')
 s.setAttribute('viewBox','0 0 24 24');p.setAttribute('d',icons[name]||icons.pc)
 for(const [k,v] of Object.entries({fill:'none',stroke:'currentColor','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round'}))p.setAttribute(k,v)
 s.append(p);return s
}
document.querySelectorAll('[data-icon]').forEach(n=>n.prepend(icon(n.dataset.icon)))

const errors={
 upgrade:'请先更新电脑端服务到 0.4.0',
 model:'所选模型或思考强度不可用，请重新选择',
 project:'工作区不可用，请刷新后重选',
 offline:'无法连接电脑，请检查电脑端服务与网络',
 timeout:'连接或读取超时，网络波动请稍后重试',
 dns:'域名解析失败，请检查手机网络连接',
 checksum:'安装包校验未通过，已自动取消安装',
 rateLimited:'配对失败次数过多，请 5 分钟后再试',
 unauthorized:'配对已撤销，请重新连接电脑',
 invalidPair:'配对码无效或已过期，请在电脑端重新生成',
 busy:'该会话正在生成中，请等待本轮结束',
 changed:'会话有新变化，已自动刷新',
 unsupported:'该工具无法接续此记录，请另建会话',
 quota:'该客户端当前已触发额度限制，请稍后重试或切换其他客户端',
 invalid:'消息格式不支持或超出长度限制',
 duplicate:'请勿重复发送相同消息',
 uncertain:'任务结果待核实，请先检查历史，避免重复发送',
 piUnavailable:'Pi Web 服务暂不可用',
 certificate:'证书指纹异常，请核对电脑后重新配对',
 readonly:'电脑端仅授予只读查看权限',
 missing:'该会话已不存在，请刷新列表',
 failed:'生成未完成，请查看电脑端客户端状态',
 aborted:'当前任务已中止',
 protocol:'本机接口调用失败，请检查客户端登录状态',
 unavailable:'暂时无法读取该客户端数据'
}

const effortNames={
 off:'关闭',none:'无',minimal:'极简',low:'低',medium:'中',high:'高',xhigh:'超高',max:'最大',ultra:'极限'
}
const defaultHarnesses={
 Codex:{id:'Codex',name:'Codex',short:'CX',color:'#1D4ED8',bg:'#EFF6FF',desc:'App Server 直连',supportsModels:true,supportsEffort:true},
 Antigravity:{id:'Antigravity',name:'Antigravity',short:'AG',color:'#6D28D9',bg:'#F5F3FF',desc:'ACP 原生直连',supportsModels:true,supportsEffort:true},
 Pi:{id:'Pi',name:'Pi',short:'Pi',color:'#047857',bg:'#ECFDF5',desc:'Pi Web 实时流',supportsModels:true,supportsEffort:true},
 ClaudeCode:{id:'ClaudeCode',name:'Claude Code',short:'CC',color:'#C2410C',bg:'#FFF7ED',desc:'Stream-JSON 直连',supportsModels:true,supportsEffort:true},
 OpenCode:{id:'OpenCode',name:'OpenCode',short:'OC',color:'#0F766E',bg:'#F0FDFA',desc:'ACP 原生直连',supportsModels:true,supportsEffort:false},
 DeepSeek:{id:'DeepSeek',name:'DeepSeek',short:'DS',color:'#2563EB',bg:'#EFF6FF',desc:'DSH Headless 流',supportsModels:false,supportsEffort:false}
}
function deviceHarnesses(d){
 if(d?.harnesses?.length)return d.harnesses
 const caps=Array.isArray(d?.capabilities)?d.capabilities:(!Array.isArray(d?.harnesses)&&d?.online?['Codex','Antigravity','Pi']:[])
 return caps.map(id=>defaultHarnesses[id]||{id,name:id,short:id.slice(0,2).toUpperCase(),color:'#1D4ED8',bg:'#EFF6FF',desc:'自定义直连',supportsModels:true,supportsEffort:false})
}
function harnessMeta(id,d){
 if(d){
  const hit=deviceHarnesses(d).find(h=>h.id===id)
  if(hit)return hit
 }
 for(const dev of devices){
  const hit=deviceHarnesses(dev).find(h=>h.id===id)
  if(hit)return hit
 }
 return defaultHarnesses[id]||{id:id||'CLI',name:id||'CLI',short:String(id||'CL').slice(0,2).toUpperCase(),color:'#334155',bg:'#F1F5F9',desc:'自定义直连',supportsModels:false,supportsEffort:false}
}

let seq=0,pending=new Map(),toastTimer,confirmFn=null,active=true,view='connect'
let devices=[],selected=null,filter='',machineFilter='',limit=60,prev='inbox',pairing=false
let activeStream=null,retryTimer
let sheetClose=null
let appMeta={versionName:'0.5.1',versionCode:11,canInstall:true,hasCachedApk:false}
let otaState={checking:false,downloading:false,pct:0,needPermission:false,available:null} // available: {host,deviceName,version,code,sha256,size}

function call(op,args={}){
 return new Promise(resolve=>{
  const id=++seq
  pending.set(id,resolve)
  Hub.invoke(id,op,JSON.stringify(args))
 })
}
window.reply=(id,v)=>{
 if(pending.has(id)){
  const cb=pending.get(id);pending.delete(id)
  try{cb(JSON.parse(v))}catch{cb({error:'offline'})}
 }
}
window.notice=text=>{
 clearTimeout(toastTimer)
 const t=by('toast')
 t.hidden=false;t.textContent=text
 toastTimer=setTimeout(()=>t.hidden=true,3200)
}
window.updateProgress=pct=>{
 otaState.pct=Number(pct)||0
 renderOta()
}
function ask(title,detail,action,fn){
 by('question').textContent=title;by('detail').textContent=detail;by('confirm').textContent=action
 by('veil').hidden=false;confirmFn=fn
}
by('confirm').onclick=()=>{const f=confirmFn;confirmFn=null;by('veil').hidden=true;if(f)f()}
by('cancel').onclick=()=>{confirmFn=null;by('veil').hidden=true}

// === IN-APP OTA UPDATE ===
function detectUpdate(){
 let best=null
 for(const d of devices){
  if(!d.online||!d.update||typeof d.update.code!=='number')continue
  if(d.update.code>appMeta.versionCode){
   if(!best||d.update.code>best.code)best={...d.update,host:d.host,deviceName:d.name}
  }
 }
 otaState.available=best
 renderOta()
}

function renderOta(){
 by('appVersionTag').textContent='v'+appMeta.versionName
 const banner=by('updateBanner'),card=by('otaCard'),title=by('otaTitle'),sub=by('otaSub'),btn=by('otaBtn')
 const pw=by('otaProgressWrap'),bar=by('otaBar'),pct=by('otaPct')
 const avail=otaState.available

 if(avail&&!otaState.downloading){
  banner.hidden=false
  by('updateBannerTitle').textContent=`发现新版本 v${avail.version}`
  by('updateBannerSub').textContent=`来自「${avail.deviceName}」· ${(avail.size/1024).toFixed(0)} KB · 校验安装包后交给系统安装`
  by('updateBannerBtn').textContent=otaState.needPermission?'继续安装':'一键更新'
 }else{
  banner.hidden=true
 }

 card.className='otaCard'+(avail?' hasUpdate':'')
 pw.hidden=!otaState.downloading
 if(otaState.downloading){
  bar.style.width=otaState.pct+'%'
  pct.textContent=otaState.pct+'%'
  title.textContent=`正在下载 v${avail?.version||''}…`
  sub.textContent='下载完成后将自动校验 SHA-256 并调起系统安装'
  btn.textContent='下载中';btn.disabled=true
  return
 }
 btn.disabled=otaState.checking
 if(otaState.needPermission){
  title.textContent=`安装包 v${avail?.version||''} 已就绪`
  sub.textContent='已开启「允许安装未知应用」权限后，点击右侧立即安装'
  btn.textContent='立即安装'
 }else if(avail){
  title.textContent=`发现新版本 v${avail.version}（当前 v${appMeta.versionName}）`
  sub.textContent=`来自「${avail.deviceName}」· 大小 ${(avail.size/1024).toFixed(0)} KB · 免扫码直装`
  btn.textContent='下载并更新'
 }else{
  title.textContent=!devices.some(d=>d.online&&d.update)?'无法检查更新':`当前已是最新 v${appMeta.versionName}`
  sub.textContent=otaState.checking?'正在向已连接电脑查询最新版本…':'电脑端有新版本时会自动提示，点击可手动复查'
  btn.textContent=otaState.checking?'检查中…':'检查更新'
 }
}

async function triggerOta(){
 if(otaState.downloading||otaState.checking)return
 if(otaState.needPermission){
  const r=await call('installCached',{})
  if(r.ok){otaState.needPermission=false;renderOta()}
  else notice('请重新下载安装包')
  return
 }
 if(!otaState.available){
  otaState.checking=true;renderOta()
  await refresh()
  otaState.checking=false;detectUpdate()
  if(!otaState.available)notice(!devices.some(d=>d.online&&d.update)?'无法检查更新，请检查电脑连接':`当前 v${appMeta.versionName} 已是最新`)
  return
 }
 const target=otaState.available
 otaState.downloading=true;otaState.pct=0;renderOta()
 const r=await call('downloadUpdate',{host:target.host,sha256:target.sha256||''})
 otaState.downloading=false
 if(r.ok&&r.needPermission){
  otaState.needPermission=true
  notice('请在系统设置中允许 AgentHub 安装应用，返回后点「立即安装」')
 }else if(r.ok){
  otaState.needPermission=false
  notice('已校验通过，正在调起系统安装')
 }else{
  notice(errors[r.error]||'下载更新失败，请重试')
 }
 renderOta()
}
by('otaBtn').onclick=by('updateBannerBtn').onclick=triggerOta

// === BOTTOM SHEET ===
function openSheet({title,actionText,onAction,searchable,renderItems}){
 by('sheetTitle').textContent=title
 const act=by('sheetAction')
 if(actionText){act.hidden=false;act.textContent=actionText;act.onclick=onAction}
 else{act.hidden=true;act.onclick=null}
 const sw=by('sheetSearchWrap'),si=by('sheetSearch')
 sw.hidden=!searchable;si.value=''
 const draw=()=>renderItems(by('sheetBody'),si.value.trim().toLowerCase())
 si.oninput=draw
 draw()
 by('sheetVeil').hidden=false
 sheetClose=()=>{by('sheetVeil').hidden=true;sheetClose=null}
}
function closeSheet(){if(sheetClose)sheetClose()}
by('sheetVeil').onclick=e=>{if(e.target===by('sheetVeil'))closeSheet()}

// === SAFE DOM MARKDOWN RENDERER ===
function renderInline(parent,text){
 const rx=/(`[^`\n]+`|\*\*[^*\n]+?\*\*|~~[^~\n]+?~~|\*[^*\n]+?\*)/g
 let last=0,m
 while((m=rx.exec(text))!==null){
  if(m.index>last)parent.append(document.createTextNode(text.slice(last,m.index)))
  const tok=m[0]
  if(tok.startsWith('`'))parent.append(el('code','inlineCode',tok.slice(1,-1)))
  else if(tok.startsWith('**'))parent.append(el('strong','',tok.slice(2,-2)))
  else if(tok.startsWith('~~'))parent.append(el('del','',tok.slice(2,-2)))
  else if(tok.startsWith('*'))parent.append(el('em','',tok.slice(1,-1)))
  last=m.index+tok.length
 }
 if(last<text.length)parent.append(document.createTextNode(text.slice(last)))
}

function renderMarkdown(container,raw,withCursor=false){
 container.textContent=''
 const src=String(raw||'').replace(/\r\n?/g,'\n')
 if(!src){
  if(withCursor){const p=el('p');p.append(el('span','cursor'));container.append(p)}
  return
 }
 const lines=src.split('\n')
 let i=0
 while(i<lines.length){
  const line=lines[i]
  const fence=line.match(/^```([a-zA-Z0-9_+#.-]*)\s*$/)
  if(fence){
   const lang=fence[1]||'code'
   const buf=[];i++
   while(i<lines.length&&!/^```\s*$/.test(lines[i])){buf.push(lines[i]);i++}
   if(i<lines.length)i++
   const codeText=buf.join('\n')
   const box=el('div','codeBlock'),head=el('div','codeHead')
   const copyBtn=el('button','copyCodeBtn','复制')
   copyBtn.type='button'
   copyBtn.onclick=async()=>{await call('copy',{text:codeText});notice('已复制代码')}
   head.append(el('span','codeLang',lang),copyBtn)
   box.append(head,el('pre','codePre',codeText));container.append(box)
   continue
  }
  if(!line.trim()){i++;continue}
  const hm=line.match(/^(#{1,3})\s+(.+)$/)
  if(hm){const h=el('h'+hm[1].length);renderInline(h,hm[2]);container.append(h);i++;continue}
  if(/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line)){container.append(el('hr'));i++;continue}
  if(/^>\s?/.test(line)){
   const q=el('blockquote'),ql=[]
   while(i<lines.length&&/^>\s?/.test(lines[i])){ql.push(lines[i].replace(/^>\s?/,''));i++}
   renderInline(q,ql.join('\n'));container.append(q);continue
  }
  if(line.includes('|')&&i+1<lines.length&&/^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i+1])){
   const splitRow=r=>r.trim().replace(/^\|/,'').replace(/\|$/,'').split('|').map(c=>c.trim())
   const headers=splitRow(line);i+=2
   const wrap=el('div','tableWrap'),tbl=el('table'),thead=el('thead'),tr=el('tr')
   for(const h of headers){const th=el('th');renderInline(th,h);tr.append(th)}
   thead.append(tr);tbl.append(thead)
   const tbody=el('tbody')
   while(i<lines.length&&lines[i].includes('|')&&lines[i].trim()){
    const row=el('tr')
    for(const c of splitRow(lines[i])){const td=el('td');renderInline(td,c);row.append(td)}
    tbody.append(row);i++
   }
   tbl.append(tbody);wrap.append(tbl);container.append(wrap);continue
  }
  if(/^\s*[-*+]\s+/.test(line)){
   const ul=el('ul')
   while(i<lines.length&&/^\s*[-*+]\s+/.test(lines[i])){const li=el('li');renderInline(li,lines[i].replace(/^\s*[-*+]\s+/,''));ul.append(li);i++}
   container.append(ul);continue
  }
  if(/^\s*\d+\.\s+/.test(line)){
   const ol=el('ol')
   while(i<lines.length&&/^\s*\d+\.\s+/.test(lines[i])){const li=el('li');renderInline(li,lines[i].replace(/^\s*\d+\.\s+/,''));ol.append(li);i++}
   container.append(ol);continue
  }
  const pLines=[]
  while(i<lines.length&&lines[i].trim()&&!/^(```|#{1,3}\s|>\s?|[-*+]\s|\d+\.\s|(-{3,}|\*{3,})\s*$)/.test(lines[i])){pLines.push(lines[i]);i++}
  const p=el('p')
  pLines.forEach((pl,idx)=>{if(idx>0)p.append(document.createElement('br'));renderInline(p,pl)})
  container.append(p)
 }
 if(withCursor){
  const lastEl=container.lastElementChild
  if(lastEl&&['P','LI','H1','H2','H3','BLOCKQUOTE'].includes(lastEl.tagName))lastEl.append(el('span','cursor'))
  else container.append(el('span','cursor'))
 }
}

// === NAVIGATION & VIEWS ===
function stopLiveStream(){
 clearTimeout(retryTimer)
 if(!activeStream)return
 try{Hub.invoke(0,'stopStream',JSON.stringify({streamId:activeStream.streamId}))}catch{}
 activeStream=null
}

function show(v){
 closeSheet()
 if(v==='connect'&&['inbox','devices'].includes(view))prev=view
 if(v!=='chat')stopLiveStream()
 view=v
 by('home').hidden=!['devices','inbox'].includes(v)
 for(const s of ['chat','connect','inbox','devices'])by(s).hidden=v!==s
 for(const s of ['inbox','devices'])by(s+'Btn').className=v===s?'on':''
 if(v!=='chat'){selected=null;by('messages').textContent='';by('message').value='';autoGrow()}
 if(v==='connect'){by('pairError').textContent='';by('manual').hidden=true;by('paircode').value=''}
}

window.back=()=>{
 if(!by('veil').hidden){by('cancel').click();return true}
 if(sheetClose){closeSheet();return true}
 if(view==='inbox')return false
 if(view==='connect'){show(prev||'inbox');return true}
 if(view==='chat'&&by('message').value.trim()){
  ask('离开当前页？','输入框中未发送的文字将被清空。','离开',()=>show('inbox'))
  return true
 }
 show('inbox')
 return true
}
document.querySelectorAll('.back').forEach(b=>b.onclick=()=>window.back())
by('addDevice').onclick=()=>show('connect')
by('devicesBtn').onclick=by('summary').onclick=()=>{show('devices');renderDevices();renderOta()}
by('inboxBtn').onclick=()=>show('inbox')
by('paste').onclick=()=>{by('manual').hidden=!by('manual').hidden;if(!by('manual').hidden)by('paircode').focus()}
by('scan').onclick=()=>Hub.invoke(0,'scan','{}')
by('pair').onclick=()=>window.pairWith(by('paircode').value)

window.pairWith=async value=>{
 if(pairing)return
 pairing=true;by('pairError').textContent='正在验证电脑并建立加密绑定…'
 const r=await call('pair',{value});pairing=false
 if(r.error){by('pairError').textContent=errors[r.error]||'配对失败';return}
 by('paircode').value='';setDevices(r.devices);notice('电脑已连接')
}

function setDevices(list){
 devices=list.map(d=>({...d,rows:[],loading:true,modelCache:{},capabilities:[],harnesses:[]}))
 machineFilter=''
 filter='';by('search').value=''
 by('connect').querySelector('.back').hidden=false
 show(devices.length?'inbox':'connect')
 render();refresh()
}

let queryTimer
function reset(){
 limit=60;by('threads').scrollTop=0;render()
 clearTimeout(queryTimer)
 queryTimer=setTimeout(refresh,220)
}
by('search').oninput=reset

function badge(k,d){
 const meta=harnessMeta(k,d)
 const a=el('div','badge '+(icons[k]?k:'customBadge'))
 a.style.color=meta.color
 a.style.backgroundColor=meta.bg
 if(icons[k])a.append(icon(k))
 else a.append(el('span','badgeGlyph',meta.short||meta.name.slice(0,2).toUpperCase()))
 return a
}
function when(t){
 if(!t)return ''
 const delta=(Date.now()-t)/60000,d=new Date(t)
 if(delta<1)return '刚刚'
 if(delta<60)return Math.floor(delta)+' 分钟前'
 if(d.toDateString()===new Date().toDateString())return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')
 return (d.getFullYear()!==new Date().getFullYear()?d.getFullYear()+'/':'')+(d.getMonth()+1)+'/'+d.getDate()
}

function renderDeviceRail(){
 const rail=by('deviceRail')
 if(!devices.length){rail.hidden=true;return}
 rail.hidden=false
 const offset=rail.scrollLeft
 rail.textContent=''
 const onlineCount=devices.filter(d=>d.online).length
 const allBtn=el('button','devPill'+(machineFilter===''?' on':''))
 allBtn.type='button'
 allBtn.append(document.createTextNode('全部电脑'),el('span','pillCount',`${onlineCount}/${devices.length}`))
 allBtn.onclick=()=>{machineFilter='';reset()}
 rail.append(allBtn)

 for(const d of devices){
  const hasBusy=d.rows.some(r=>r.busy||r.runId)
  const b=el('button','devPill'+(machineFilter===d.host?' on':''))
  b.type='button'
  b.append(el('span','dot '+(d.online?'live':''),d.name))
  if(hasBusy)b.append(el('span','busyDot'))
  b.onclick=()=>{machineFilter=d.host;reset()}
  rail.append(b)
 }
 rail.scrollLeft=offset
}

function renderTabs(){
 const tabsBox=by('tabs')
 const map=new Map()
 for(const d of devices){
  if(machineFilter&&machineFilter!==d.host)continue
  for(const h of deviceHarnesses(d)){if(!map.has(h.id))map.set(h.id,h)}
  for(const r of d.rows){if(!map.has(r.kind))map.set(r.kind,harnessMeta(r.kind,d))}
 }
 const offset=tabsBox.scrollLeft
 const changed=tabsBox.dataset.current!==filter
 tabsBox.dataset.current=filter
 tabsBox.textContent=''
 const allBtn=el('button',filter===''?'on':'','全部')
 allBtn.type='button'
 allBtn.onclick=()=>{filter='';reset()}
 tabsBox.append(allBtn)
 for(const h of map.values()){
  const on=filter===h.id
  const b=el('button',on?'on':'',h.name)
  b.type='button'
  if(on){b.style.backgroundColor=h.color;b.style.color='#FFFFFF'}
  b.onclick=()=>{filter=h.id;reset()}
  tabsBox.append(b)
 }
 tabsBox.scrollLeft=offset
 const updateFade=()=>tabsBox.classList.toggle('overflow',tabsBox.scrollWidth>tabsBox.scrollLeft+tabsBox.clientWidth+2)
 tabsBox.onscroll=updateFade
 if(changed)tabsBox.querySelector('.on')?.scrollIntoView({inline:'nearest',block:'nearest'})
 updateFade()
 by('allTools').onclick=()=>openSheet({
  title:'全部工具',searchable:true,
  renderItems(box,q){
   box.textContent=''
   for(const h of [{id:'',name:'全部'},...map.values()]){
    if(q&&!(h.name+' '+h.id).toLowerCase().includes(q))continue
    const b=el('button','sheetOption'+(filter===h.id?' on':''),h.name)
    b.onclick=()=>{filter=h.id;closeSheet();reset()}
    box.append(b)
   }
  }
 })
}

function render(){
 const q=by('search').value.toLowerCase().trim()
 const online=devices.filter(d=>d.online).length
 by('summary').textContent=online+' / '+devices.length+' 台在线'
 by('summary').className='statusPill'+(online?' live':'')
 renderDeviceRail()
 renderTabs()
 const rows=[],issues=[]
 for(const d of devices){
  if(machineFilter&&machineFilter!==d.host)continue
  if(d.error)issues.push(d.name+'：'+(errors[d.error]||'连接异常'))
  if(d.fail&&d.fail.length)issues.push(d.name+'：'+d.fail.map(id=>harnessMeta(id,d).name).join('、')+' 暂不可用')
  for(const r of d.rows){
   if(filter&&r.kind!==filter)continue
   const hName=harnessMeta(r.kind,d).name
   if(q&&!(d.name+' '+r.title+' '+r.kind+' '+hName+' '+(r.workspace||'')).toLowerCase().includes(q))continue
   rows.push({r,d})
  }
 }
 const ib=by('issues')
 ib.hidden=!issues.length;ib.textContent=issues.join(' · ')
 rows.sort((a,b)=>b.r.time-a.r.time)
 const list=by('threads'),frag=document.createDocumentFragment(),scroll=list.scrollTop
 for(const {r,d} of rows.slice(0,limit)){
  const card=el('button','threadCard'),body=el('div','threadBody'),top=el('div','threadTop'),meta=el('div','threadMeta')
  card.type='button'
  top.append(el('span','topic',r.title),el('time','threadTime',when(r.time)))
  meta.append(el('span','',d.name+' · '+harnessMeta(r.kind,d).name))
  if(r.workspace)meta.append(el('span','tag',r.workspace))
  if(r.busy||r.runId)meta.append(el('span','tag liveTag','生成中'))
  else if(r.direct===false)meta.append(el('span','tag roTag','只读记录'))
  body.append(top,meta);card.append(badge(r.kind,d),body)
  card.onclick=()=>openChat(d,r)
  frag.append(card)
 }
 const remaining=rows.length-limit+devices.reduce((n,d)=>n+((!machineFilter||machineFilter===d.host)&&d.query===queryKey()?d.remaining||0:0),0)
 if(remaining>0){
  const more=el('button','moreBtn','再加载 '+Math.min(60,remaining)+' 条 · 剩余 '+remaining+' 条');more.type='button'
  more.onclick=()=>{limit+=60;render();refresh()};frag.append(more)
 }
 if(!rows.length){
  const empty=el('div','emptyState',!devices.length?'还没有绑定电脑':devices.some(d=>d.loading)?'正在读取各设备会话…':issues.length?'请检查电脑在线状态后重试':'没有找到匹配的会话')
  if(!devices.length){
   const btn=el('button','primaryBtn','去添加电脑');btn.type='button';btn.style.marginTop='16px';btn.style.maxWidth='220px'
   btn.onclick=()=>show('connect')
   empty.append(document.createElement('br'),btn)
  }
  frag.append(empty)
 }
 list.textContent='';list.append(frag);list.scrollTop=scroll
 if(view==='devices')renderDevices()
}

function renderDevices(){
 const box=by('machines');box.textContent=''
 for(const d of devices){
  const card=el('div','deviceCard'),h=el('div','deviceHead'),ic=el('div','deviceIcon'),cp=el('div','deviceCopy'),act=el('div','deviceActions')
  ic.append(icon('pc'))
  const titleRow=el('div','deviceTitleRow')
  const isCf=d.mode==='tunnel'||d.transport==='tunnel'
  titleRow.append(el('div','deviceName',d.name),el('span','modeBadge'+(isCf?'':' ts'),isCf?'Cloudflare 隧道':'Tailscale'))
  const lat=d.online&&typeof d.latencyMs==='number'?` · ${d.latencyMs}ms`:''
  cp.append(titleRow,el('div','deviceSub dot '+(d.online?'live':''),d.online?`在线${lat} · ${d.control?'可直连发送':'只读'} · ${d.rows.length} 条会话`:d.loading?'正在连接…':errors[d.error]||'离线'))
  h.append(ic,cp)

  const hs=deviceHarnesses(d)
  const capRow=el('div','capRow')
  for(const h of hs){
   const tag=el('span','capTag',h.name)
   tag.style.color=h.color;tag.style.backgroundColor=h.bg
   capRow.append(tag)
  }

  const browse=el('button','','查看会话'),newHere=el('button','newHereBtn','在此新建'),forget=el('button','dangerBtn','解除配对')
  browse.type=newHere.type=forget.type='button'
  browse.onclick=()=>{machineFilter=d.host;filter='';by('search').value='';show('inbox');reset()}
  newHere.disabled=!d.online||!d.control
  newHere.onclick=()=>startNewChat({host:d.host})
  forget.onclick=()=>ask('解除与「'+d.name+'」的配对？','手机将清除此电脑的连接凭据，电脑端原有对话不受影响。','解除配对',async()=>{
   const r=await call('forget',{host:d.host})
   if(r.devices){setDevices(r.devices);notice(r.remote?'已解除配对':'本机已移除，请在电脑端撤销授权')}
  })
  act.append(browse,newHere,forget)
  card.append(h)
  if(hs.length)card.append(capRow)
  card.append(el('div','deviceIp',d.ip+(d.version?'  ·  服务端 v'+d.version:'')),act)
  box.append(card)
 }
}

function queryKey(){return JSON.stringify([filter,by('search').value.trim().toLowerCase()])}
async function refresh(){
 const key=queryKey(),kind=filter,q=by('search').value.trim().toLowerCase(),wanted=limit
 await Promise.all(devices.map(async d=>{
  const request=d.request=(d.request||0)+1
  const params={host:d.host,kind,q:d.name.toLowerCase().includes(q)?'':q,limit:Math.max(80,Math.min(wanted,300))}
  const rows=new Map()
  let r
  do{
   r=await call('list',params)
   if(d.request!==request||key!==queryKey())return
   for(const row of r.rows||[])rows.set(row.id,row)
   if(!r.before||!r.rows?.length||JSON.stringify(r.before)===JSON.stringify(params.before))break
   params.before=r.before
  }while(rows.size<wanted)
  d.query=key;d.remaining=r.remaining||0
  d.loading=false;d.online=!r.error;d.error=r.error;d.fail=r.fail
  d.rows=[...rows.values()];d.control=r.control;d.compose=r.compose;d.streaming=!!r.streaming
  d.version=r.version||'';d.transport=r.transport||d.mode||'tailscale'
  d.capabilities=r.capabilities
  d.harnesses=r.harnesses
  d.update=r.update||null
  if(typeof r.latencyMs==='number')d.latencyMs=r.latencyMs
  render()
 }))
 detectUpdate()
}
by('reload').onclick=async()=>{await refresh();notice('已刷新全部设备状态')}

// === MODEL & EFFORT PICKER ===
async function ensureModels(s,force=false){
 const cacheKey=s.r.kind
 if(!force&&s.d.modelCache?.[cacheKey]?.length)return s.d.modelCache[cacheKey]
 const res=await call('options',{host:s.d.host,kind:s.r.kind,part:'models',force})
 if(Array.isArray(res.models)){
  const norm=res.models.map(m=>typeof m==='string'?{id:m,name:m,levels:[],defaultLevel:''}:m)
  s.d.modelCache=s.d.modelCache||{}
  if(force&&s===selected){
   const id=s.modelObj?.id,prior=s.effort
   s.defaultLevels=norm.find(m=>m.default)?.levels||[]
   s.modelObj=norm.find(m=>m.id===id)||null
   if(!levelsFor(s).includes(prior)||id&&!s.modelObj)s.effort=''
   if((id&&!s.modelObj)||(prior&&!s.effort))notice('模型或档位已失效，请重新选择')
   updateParamPills(s);paintState(s)
  }
  s.d.modelCache[cacheKey]=norm
  return norm
 }
 return null
}

function levelsFor(s){
 return s.modelObj?(s.modelObj.levels||[]):(s.defaultLevels||[])
}

function updateParamPills(s){
 const mp=by('modelPill'),ep=by('effortPill'),ml=by('modelLabel'),elbl=by('effortLabel')
 const meta=s?harnessMeta(s.r.kind,s.d):null
 if(!s||!s.d.control||(s.history&&s.history.direct===false)||(meta&&meta.supportsModels===false&&!meta.supportsEffort)){by('paramBar').hidden=true;return}
 by('paramBar').hidden=false
 mp.hidden=meta?.supportsModels===false
 const m=s.modelObj
 ml.textContent=m?m.name:'沿用默认模型'
 mp.className='paramPill'+(m?' selected':'')
 const levels=levelsFor(s)
 if(levels.length){
  ep.hidden=false
  const eff=s.effort||''
  elbl.textContent=eff?('思考: '+(effortNames[eff]||eff)):'思考强度: 默认'
  ep.className='paramPill effortPill'+(eff?' selected':'')
 }else{ep.hidden=true}
}

by('modelPill').onclick=async()=>{
 const s=selected
 if(!s||s.streaming||s.picking)return
 s.picking=true;paintState(s)
 const models=await ensureModels(s,false)
 s.picking=false
 if(s!==selected)return
 paintState(s)
 if(!models?.length){notice(errors.model);return}
 const openList=(list)=>{
  openSheet({
   title:`选择 ${s.r.kind} 模型`,
   actionText:'刷新',
   searchable:list.length>6,
   onAction:async()=>{
    notice('正在刷新模型列表…')
    const sheet=sheetClose
    const fresh=await ensureModels(s,true)
    if(s!==selected||sheet!==sheetClose)return
    if(!fresh?.length)closeSheet()
    if(fresh?.length)openList(fresh)
    else notice(errors.model)
   },
   renderItems(box,q){
    box.textContent=''
    const addOpt=(m)=>{
     const activeOpt=(!m&&!s.modelObj)||(m&&s.modelObj?.id===m.id)
     const b=el('button','sheetOption'+(activeOpt?' on':''))
     const cp=el('div','sheetOptCopy')
     const name=m?m.name:'沿用客户端默认模型'
     const sub=m?[m.subtitle,m.default?'当前默认':m.recommended?'推荐配置':m.static?'静态候选':'',m.levels?.length?`支持 ${m.levels.length} 档思考强度`:''].filter(Boolean).join(' · '):'不覆盖电脑端当前设置'
     cp.append(el('span','sheetOptName',name),el('span','sheetOptSub',sub))
     const ck=el('div','sheetCheck');if(activeOpt)ck.append(icon('check'))
     b.append(cp,ck)
     b.onclick=()=>{
      s.modelObj=m
      if(m?.levels?.length){if(!m.levels.includes(s.effort))s.effort=m.levels.includes(m.defaultLevel)?m.defaultLevel:''}
      else s.effort=''
      updateParamPills(s);paintState(s);closeSheet()
     }
     box.append(b)
    }
    if(!q)addOpt(null)
    for(const m of list){
     if(q&&!(m.name+' '+(m.subtitle||'')+' '+m.id).toLowerCase().includes(q))continue
     addOpt(m)
    }
   }
  })
 }
 openList(models)
}

by('effortPill').onclick=()=>{
 const s=selected
 if(!s||s.streaming)return
 const levels=levelsFor(s)
 if(!levels.length)return
 openSheet({
  title:'思考强度',
  renderItems(box){
   box.textContent=''
   const grid=el('div','effortGrid')
   for(const lv of (s.modelObj?.requiresLevel?levels:['', ...levels])){
    const b=el('button','effortCard'+(s.effort===lv?' on':''))
    b.type='button'
    b.append(el('strong','',lv?(effortNames[lv]||lv):'默认'),el('small','',lv||'auto'))
    b.onclick=()=>{s.effort=lv;updateParamPills(s);paintState(s);closeSheet()}
    grid.append(b)
   }
   box.append(grid)
  }
 })
}

// === CHAT & NEW SESSION ===
function autoGrow(){
 const ta=by('message')
 ta.style.height='auto'
 ta.style.height=Math.min(126,Math.max(34,ta.scrollHeight))+'px'
}
by('message').oninput=()=>{autoGrow();if(selected){selected.receipt='';paintState(selected)}}

function isAgyDesktop(s){
 return !!(s&&!s.new&&s.r?.kind==='Antigravity'&&s.r.desktop!==false&&s.history?.desktop!==false)
}
function updateSyncWarn(s){
 const box=by('syncWarn')
 if(!box)return
 if(isAgyDesktop(s)&&!s.syncWarnDismissed&&s.history?.direct!==false){
  by('syncWarnText').textContent='Antigravity 桌面会话：电脑端已打开此会话时不会实时刷新，请勿双端交替发消息；手机续聊后回电脑请先重启 Antigravity 再发，以免覆盖记录。'
  box.hidden=false
 }else{
  box.hidden=true
 }
}
by('syncWarnClose').onclick=()=>{if(selected){selected.syncWarnDismissed=true;updateSyncWarn(selected)}}

function prepareChat(s){
 stopLiveStream()
 show('chat')
 selected=s
 by('title').textContent=s.new?'新建会话':s.r.title
 by('from').textContent=[s.d.name,harnessMeta(s.r.kind,s.d).name,s.r.workspace,s.parameters].filter(Boolean).join(' · ')
 by('newForm').hidden=!s.new
 by('messages').hidden=!!s.new
 by('strip').hidden=true;by('strip').textContent=''
 by('syncWarn').hidden=true
 by('messages').textContent=''
 by('desktopBanner').hidden=true
 by('composerWrap').hidden=false
 by('message').placeholder=s.new?'输入第一条消息，开启实时流式对话…':'发消息到这条会话…'
 by('liveBadge').hidden=true
 updateParamPills(s)
 updateSyncWarn(s)
 paintState(s)
 if(s.d.online&&s.d.control&&s.r.direct!==false&&harnessMeta(s.r.kind,s.d).supportsModels!==false){
  ensureModels(s,false).then(models=>{
   if(s!==selected||!models?.length)return
   const def=models.find(m=>m.default)
   s.defaultLevels=def?.levels||[]
   updateParamPills(s)
  })
 }
}

function openChat(d,r){
 by('message').value='';autoGrow()
 const s={d,r,modelObj:null,effort:'',defaultLevels:[],streaming:false,live:null}
 prepareChat(s)
 poll(true)
}

const workspaceChoices=new Map()
const workspaceKey=s=>JSON.stringify([s.d.host,s.r.kind])
function availableKinds(d){
 if(!d?.online||!d.control||d.compose===false)return []
 return deviceHarnesses(d).filter(h=>!d.fail?.includes(h.id))
}
function startNewChat(pref={}){
 if(!devices.length){show('connect');return}
 const host=pref.host||machineFilter,kind=pref.kind??(pref.host?'':filter)
 const candidates=devices.filter(d=>(!host||d.host===host)&&availableKinds(d).some(h=>!kind||h.id===kind))
 if(!candidates.length){notice('没有支持该工具的在线可写电脑，请检查设备或筛选条件');return}
 const choose=d=>{
  closeSheet()
  by('message').value='';autoGrow()
  openNewForm(d,kind||availableKinds(d)[0]?.id,pref.projectId||'')
 }
 if(candidates.length===1){choose(candidates[0]);return}
 openSheet({title:'选择执行电脑',renderItems(box){
  box.textContent=''
  for(const d of candidates){
   const b=el('button','sheetOption',d.name)
   b.onclick=()=>choose(d)
   box.append(b)
  }
 }})
}
by('plus').onclick=()=>startNewChat()

async function openNewForm(d,kind,preferredProjectId=''){
 const chosenKind=kind
 const s={new:true,d,r:{kind:chosenKind,direct:true},loading:true,projects:[],project:null,modelObj:null,effort:'',defaultLevels:[]}
 prepareChat(s)
 renderDeviceCards(s)
 renderKindCards(s)
 by('projectName').textContent='正在读取工作区…'
 by('projectHint').textContent=''
 s.error=!d.online?'offline':!d.control?'readonly':!availableKinds(d).some(h=>h.id===chosenKind)?'unavailable':''
 paintState(s)
 if(s.error){s.loading=false;by('projectName').textContent='请在此电脑上重新选择可用工具';paintState(s);return}
 const v=await call('options',{host:d.host,kind:chosenKind,part:'projects'})
 if(s!==selected)return
 s.loading=false
 s.error=v.error||(!v.projects?.length?'project':'')
 s.projects=v.projects||[]
 const wanted=preferredProjectId||workspaceChoices.get(workspaceKey(s))
 s.project=s.projects.find(p=>p.id===wanted)||(!wanted&&s.projects.length===1?s.projects[0]:null)
 updateProjectCard(s)
 paintState(s)
}

function renderDeviceCards(s){
 const box=by('deviceCards');box.textContent=''
 for(const d of devices){
  const b=el('button','selectChip'+(d.host===s.d.host?' on':''))
  b.type='button'
  b.append(el('span','dot '+(d.online?'live':''),d.name))
  b.disabled=!availableKinds(d).length
  b.onclick=()=>{if(d.host!==s.d.host)openNewForm(d,s.r.kind)}
  box.append(b)
 }
}

function renderKindCards(s){
 const box=by('kindCards');box.textContent=''
 const list=availableKinds(s.d)
 for(const h of list){
  const on=s.r.kind===h.id
  const b=el('button','kindCard'+(on?' on':''))
  b.type='button'
  if(on){b.style.borderColor=h.color;b.style.backgroundColor=h.bg}
  b.append(badge(h.id,s.d),el('strong','',h.name),el('small','',h.desc||'直连会话'))
  b.onclick=()=>{if(h.id!==s.r.kind)openNewForm(s.d,h.id)}
  box.append(b)
 }
}

function updateProjectCard(s){
 if(s.project){
  by('projectName').textContent=s.project.name
  by('projectHint').textContent=s.project.hint?`位于 ${s.project.hint} 目录`:'电脑本地工作区'
 }else{
  by('projectName').textContent=s.projects.length?'请选择工作区':'暂无可用工作区'
  by('projectHint').textContent=''
 }
}

by('projectPick').onclick=()=>{
 const s=selected
 if(!s||!s.new||!s.projects?.length||s.streaming)return
 openSheet({
  title:'选择工作区目录',
  searchable:s.projects.length>6,
  renderItems(box,q){
   box.textContent=''
   for(const p of s.projects){
    if(q&&!(p.name+' '+(p.hint||'')).toLowerCase().includes(q))continue
    const on=s.project?.id===p.id
    const b=el('button','sheetOption'+(on?' on':''))
    const cp=el('div','sheetOptCopy')
    cp.append(el('span','sheetOptName',p.name),el('span','sheetOptSub',p.hint?`上级目录：${p.hint}`:'本地目录'))
    const ck=el('div','sheetCheck');if(on)ck.append(icon('check'))
    b.append(cp,ck)
    b.onclick=()=>{s.project=p;workspaceChoices.set(workspaceKey(s),p.id);updateProjectCard(s);paintState(s);closeSheet()}
    box.append(b)
   }
  }
 })
}

// === RENDER MESSAGES & LIVE STREAMING ===
function buildThinkBox(thinkingText,isStreaming,defaultOpen=false){
 const box=el('div','thinkBox'+(isStreaming?' streaming':'')+(defaultOpen?' open':''))
 const btn=el('button','thinkToggle');btn.type='button'
 const left=el('div','thinkToggleLeft')
 left.append(el('span','thinkDot'),el('span','thinkTitle',isStreaming?'正在思考…':'思考过程'))
 const arr=icon('chevron');arr.classList.add('thinkToggleArrow')
 btn.append(left,arr)
 const body=el('div','thinkBody',thinkingText)
 body.hidden=!defaultOpen
 btn.onclick=()=>{const open=box.classList.toggle('open');body.hidden=!open}
 box.append(btn,body)
 return {box,titleEl:left.lastChild,bodyEl:body}
}

function fmtDur(ms){
 const s=Math.max(0,ms)/1000
 if(s<60)return s<10?s.toFixed(1)+'s':Math.round(s)+'s'
 const m=Math.floor(s/60),rem=Math.floor(s%60)
 return `${String(m).padStart(2,'0')}:${String(rem).padStart(2,'0')}`
}

function buildToolCard(t){
 const running=!!t.running
 const elapsed=running?Math.max(0,Date.now()-(t.startedAt||Date.now())):(t.durationMs||0)
 const slow=running&&elapsed>=30000
 const cls='toolCard'+(running?(slow?' running slow':' running'):(t.ok===false?' err':''))
 const card=el('button',cls);card.type='button'
 const row=el('div','toolRow')
 const ic=el('span','toolIcon',running?'•':(t.ok===false?'✕':'✓'))
 const nm=el('span','toolName',t.name||'tool')
 const dt=el('span','toolDetail',t.detail||'')
 const dur=el('span','toolDur',elapsed>0||running?fmtDur(elapsed):'完成')
 if(running)dur.dataset.startedAt=String(t.startedAt||Date.now())
 row.append(ic,nm,dt,dur)
 card.append(row)
 card.onclick=()=>card.classList.toggle('expanded')
 return card
}

function renderToolsInto(container,tools){
 container.textContent=''
 if(!tools?.length){container.hidden=true;return}
 container.hidden=false
 for(const t of tools)container.append(buildToolCard(t))
}

function renderMessages(s){
 const box=by('messages')
 const stick=box.scrollHeight-box.scrollTop-box.clientHeight<120||!s.renderedOnce
 const prevScroll=box.scrollTop
 box.textContent=''
 for(const m of (s.history?.messages||[])){
  const wrap=el('div','msgWrap'+(m.role==='user'?' userWrap':''))
  if(m.role==='user'){
   wrap.append(el('div','userBubble',m.text))
  }else{
   const head=el('div','asstHead')
   head.append(badge(s.r.kind,s.d),el('span','asstName',harnessMeta(s.r.kind,s.d).name))
   wrap.append(head)
   if(m.thinking)wrap.append(buildThinkBox(m.thinking,false,false).box)
   if(m.tools?.length){
    const tl=el('div','toolList')
    renderToolsInto(tl,m.tools)
    wrap.append(tl)
   }
   if(m.text){const md=el('div','md');renderMarkdown(md,m.text,false);wrap.append(md)}
  }
  box.append(wrap)
 }
 if(s.partial){
  const part=el('div','msgWrap')
  part.append(el('span','asstStatus','未完成 · 已接收片段'))
  const md=el('div','md');renderMarkdown(md,s.partial,false)
  part.append(md);box.append(part)
 }
 if(s.live){
  if(s.live.userText){
   const uWrap=el('div','msgWrap userWrap')
   uWrap.append(el('div','userBubble',s.live.userText))
   box.append(uWrap)
  }
  const aWrap=el('div','msgWrap')
  const head=el('div','asstHead')
  head.append(badge(s.r.kind,s.d),el('span','asstName',harnessMeta(s.r.kind,s.d).name))
  const st=el('span','asstStatus',s.live.status||'正在生成…')
  head.append(st);aWrap.append(head)

  let thinkUI=null
  if(s.live.thinking){
   thinkUI=buildThinkBox(s.live.thinking,true,s.live.thinkOpen!==false)
   thinkUI.box.querySelector('.thinkToggle').onclick=()=>{
    const open=thinkUI.box.classList.toggle('open')
    thinkUI.bodyEl.hidden=!open;s.live.thinkOpen=open
   }
   aWrap.append(thinkUI.box)
  }
  const toolEl=el('div','toolList')
  renderToolsInto(toolEl,s.live.tools)
  aWrap.append(toolEl)
  const md=el('div','md');renderMarkdown(md,s.live.text,true);aWrap.append(md)
  box.append(aWrap)
  s.liveDom={wrap:aWrap,statusEl:st,thinkUI,toolEl,mdEl:md}
 }else{s.liveDom=null}
 s.renderedOnce=true
 box.scrollTop=stick?box.scrollHeight:prevScroll
}

function updateLiveDom(s){
 if(s.frame)return
 s.frame=setTimeout(()=>{
  s.frame=null
  if(selected===s&&s.streaming)flushLive(s)
 },64)
}

function flushLive(s){
 if(!s||!s.live)return
 const box=by('messages')
 const stick=box.scrollHeight-box.scrollTop-box.clientHeight<140
 if(!s.liveDom){renderMessages(s);return}
 const {wrap,statusEl,toolEl,mdEl}=s.liveDom
 statusEl.textContent=s.live.status||'正在生成…'
 if(s.live.thinking){
  if(!s.liveDom.thinkUI){
   const ui=buildThinkBox(s.live.thinking,true,s.live.thinkOpen!==false)
   ui.box.querySelector('.thinkToggle').onclick=()=>{
    const open=ui.box.classList.toggle('open')
    ui.bodyEl.hidden=!open;s.live.thinkOpen=open
   }
   wrap.insertBefore(ui.box,toolEl);s.liveDom.thinkUI=ui
  }else{
   s.liveDom.thinkUI.bodyEl.textContent=s.live.thinking
   if(s.live.thinkOpen!==false)s.liveDom.thinkUI.bodyEl.scrollTop=s.liveDom.thinkUI.bodyEl.scrollHeight
  }
 }
 if(s.toolsDirty){renderToolsInto(toolEl,s.live.tools);s.toolsDirty=false}
 if(s.textDirty){renderMarkdown(mdEl,s.live.text,true);s.textDirty=false}
 if(stick)box.scrollTop=box.scrollHeight
}

function attachStream(s,runId){
 stopLiveStream()
 if(s.runId!==runId)s.lastSeq=0
 const afterSeq=s.lastSeq||0
 const streamId=++seq
 activeStream={streamId,runId,host:s.d.host}
 s.streaming=true;s.runId=runId
 by('liveBadge').hidden=false;by('liveBadge').textContent='实时流连接中'
 paintState(s)
 Hub.invoke(streamId,'stream',JSON.stringify({host:s.d.host,runId,afterSeq}))
}

window.streamData=(streamId,raw)=>{
 if(!activeStream||activeStream.streamId!==streamId||!selected)return
 let ev;try{ev=JSON.parse(raw)}catch{return}
 const s=selected
 if(s.runId!==activeStream.runId||s.d.host!==activeStream.host)return
 if(typeof ev.seq==='number'){
  if(ev.seq<=s.lastSeq)return
  s.lastSeq=ev.seq
 }
 if(ev.type==='tool_start'||ev.type==='tool_end')s.toolsDirty=true
 if(ev.type==='delta')s.textDirty=true
 if(!s.live)s.live={userText:'',thinking:'',text:'',tools:[],status:'正在生成…',thinkOpen:true}
 by('liveBadge').hidden=false;by('liveBadge').textContent='● 实时流式'

 if(ev.type==='parameters'){
  s.parameters=[ev.model,ev.effort].filter(Boolean).join(' · ')
  if(s.parameters)by('from').textContent=[s.d.name,harnessMeta(s.r.kind,s.d).name,s.r.workspace,s.parameters].filter(Boolean).join(' · ')
  return
 }
 if(ev.type==='gap'){
  s.live.text='';s.live.thinking='';s.live.tools=[]
  s.live.status='仅显示近期片段，结束后同步历史'
  s.receipt=s.live.status
  renderMessages(s)
 }
 if((ev.type==='bound'||ev.type==='gap')&&ev.row){
  s.new=false;s.draft='';s.r={...s.r,...ev.row}
  by('newForm').hidden=true;by('messages').hidden=false
  by('title').textContent=s.r.title
  by('from').textContent=[s.d.name,harnessMeta(s.r.kind,s.d).name,s.r.workspace,s.parameters].filter(Boolean).join(' · ')
  renderMessages(s)
 }else if(ev.type==='status'){
  s.live.status=ev.text;updateLiveDom(s)
 }else if(ev.type==='tool_start'){
  s.live.tools=s.live.tools||[]
  const exist=s.live.tools.find(t=>t.toolId&&t.toolId===ev.toolId)
  if(!exist)s.live.tools.push({toolId:ev.toolId,name:ev.name,detail:ev.detail,startedAt:ev.startedAt||Date.now(),running:true,ok:true,durationMs:0})
  s.live.status=`运行工具：${ev.name}`
  updateLiveDom(s)
 }else if(ev.type==='tool_end'){
  s.live.tools=s.live.tools||[]
  const hit=s.live.tools.find(t=>t.toolId&&t.toolId===ev.toolId)||s.live.tools.find(t=>t.running&&t.name===ev.name)
  if(hit){hit.running=false;hit.ok=ev.ok!==false;hit.durationMs=ev.durationMs||Math.max(0,Date.now()-(hit.startedAt||Date.now()))}
  else s.live.tools.push({toolId:ev.toolId,name:ev.name,detail:'',running:false,ok:ev.ok!==false,durationMs:ev.durationMs||0})
  updateLiveDom(s)
 }else if(ev.type==='thinking'&&ev.delta){
  s.live.thinking+=ev.delta
  if(!s.live.text)s.live.status='思考中…'
  updateLiveDom(s)
 }else if(ev.type==='delta'&&ev.delta){
  if(!s.live.text&&s.live.thinking&&s.live.thinkOpen!==false){
   s.live.thinkOpen=false
   if(s.liveDom?.thinkUI){
    s.liveDom.thinkUI.box.classList.remove('open','streaming')
    s.liveDom.thinkUI.bodyEl.hidden=true
    s.liveDom.thinkUI.titleEl.textContent='思考过程'
   }
  }
  s.live.status='正在回复…';s.live.text+=ev.delta;updateLiveDom(s)
 }else if(ev.type==='done'||ev.type==='aborted'||ev.type==='error'){
  if(ev.row)s.r={...s.r,...ev.row}
  finishStream(s,ev.type==='error'?ev.error||'failed':ev.type==='aborted'?'aborted':'')
  return
 }
 if(!['thinking','delta'].includes(ev.type))paintState(s)
}

function finishStream(s,reason){
 stopLiveStream()
 clearTimeout(s.frame);s.frame=null
 s.streaming=false;s.aborting=false;s.runId=null
 by('liveBadge').hidden=true
 const msg=reason?(errors[reason]||'生成中断，请核对历史记录'):''
 s.receipt=msg
 if(msg)notice(msg)
 if(s.new){
  if(reason==='certificate'||reason==='unauthorized')s.error=reason
  by('message').value=s.draft??s.live?.userText??''
  by('title').textContent='新建会话'
  by('newForm').hidden=false;by('messages').hidden=true
  by('messages').textContent=''
  s.live=null;s.liveDom=null;autoGrow()
 }else{
  // Preserve incomplete text until a newer, authoritative transcript arrives.
  if(reason&&s.live){
   s.live.status=msg
   s.partial=s.live.text||''
   for(const tool of s.live.tools||[])tool.running=false
   flushLive(s)
  }
  s.live=null;s.liveDom=null
  if(s.history)s.history.revision=''
  if(reason==='certificate'||reason==='unauthorized')s.error=reason
  else poll(true)
 }
 paintState(s)
 if(reason!=='certificate'&&reason!=='unauthorized')refresh()
}

window.streamDone=(streamId,reason)=>{
 if(!activeStream||activeStream.streamId!==streamId)return
 activeStream=null
 const s=selected
 if(!s?.streaming)return
 if(['missing','unauthorized','certificate'].includes(reason)){
  finishStream(s,reason==='missing'?'uncertain':reason)
  return
 }
 by('liveBadge').textContent='重连中…'
 clearTimeout(retryTimer)
 if(active)retryTimer=setTimeout(()=>{
  if(selected===s&&s.streaming&&s.runId&&active&&!activeStream)attachStream(s,s.runId)
 },1400)
}

function paintState(s){
 if(!s)return
 const v=s.history||{}
 const isDesktopRO=!s.new&&v.direct===false
 updateSyncWarn(s)
 by('desktopBanner').hidden=!isDesktopRO
 by('composerWrap').hidden=isDesktopRO
 if(isDesktopRO)return

 const isRunning=!!(s.streaming||(!s.new&&v.busy))
 const locked=!!(s.streaming||s.picking||s.aborting)
 const needsLevel=s.modelObj?.requiresLevel&&!s.effort
 const can=s.new?(!!s.project&&!s.loading&&availableKinds(s.d).some(h=>h.id===s.r.kind)):!!(v.control&&!v.busy&&v.revision)
 by('message').disabled=!!s.streaming||!(s.new?s.d.control:v.control)

 const btn=by('send')
 const canStop=isRunning&&s.d.control&&!s.aborting&&(!s.streaming||!!s.runId)
 btn.className='sendBtn'+(isRunning?' stopMode':'')
 btn.setAttribute('aria-label',isRunning?'中止会话':'发送')
 btn.replaceChildren(icon(isRunning?'stop':'send'))
 btn.disabled=isRunning?!canStop:(!can||needsLevel||locked||!!s.error||!by('message').value.trim())

 by('modelPill').disabled=locked||!!s.loading||!s.d.control
 by('effortPill').disabled=locked||!!s.loading||!s.d.control
 by('refreshChat').disabled=!!s.picking||!!s.aborting

 by('state').textContent=s.error?(errors[s.error]||'读取失败')
  :s.aborting?'正在中止当前任务…'
  :s.streaming?'实时流式接收中 · 点右侧红色方块可随时中止'
  :s.picking?'正在加载可用模型…'
  :s.loading?'正在读取工作区…'
  :needsLevel?'请为这个模型选择思考强度'
  :s.receipt||(s.new?`直连 ${s.d.name} · ${harnessMeta(s.r.kind,s.d).name}，发送即创建并流式输出`:!v.control?'电脑端仅授予只读权限':v.busy?'电脑端正在执行任务 · 点右侧红色方块可中止':isAgyDesktop(s)?'Antigravity 桌面会话 · 手机续聊后回电脑请先重启桌面端，防覆盖':'直连模式 · 不会打断电脑前台窗口与草稿')
}

async function poll(force=false){
 const s=selected
 if(!s||s.new||s.reading||s.streaming||(s.error==='certificate'&&!force))return
 const ticket=s.reading=++seq
 const v=await call('history',{host:s.d.host,id:s.r.id})
 if(s!==selected||ticket!==s.reading)return
 s.reading=false
 s.error=v.error
 if(v.error){
  if(v.error==='unauthorized'){by('messages').textContent='';s.history=null}
  paintState(s);return
 }
 if(v.workspace){
  s.r.workspace=v.workspace;s.r.projectId=v.projectId
  by('from').textContent=[s.d.name,harnessMeta(s.r.kind,s.d).name,s.r.workspace,s.parameters].filter(Boolean).join(' · ')
 }
 const changed=!s.history||v.revision!==s.history.revision
 const last=v.messages?.at(-1)
 if(s.partial&&last?.role==='assistant'&&last.text?.includes(s.partial.trim()))s.partial=''
 s.history=v
 if(s.aborting&&!v.busy&&!v.runId){s.aborting=false;s.receipt='任务已结束'}
 if(changed){
  const strip=by('strip')
  const tip=v.partial?'仅展示近期可读取的消息记录':v.messages.length?'':'暂无可显示的文字记录'
  strip.hidden=!tip;strip.textContent=tip
  if(!s.streaming)renderMessages(s)
 }
 if(v.runId&&!s.streaming){
  s.live={userText:'',thinking:'',text:'',tools:[],status:'已重新连接实时流…',thinkOpen:true}
  renderMessages(s);attachStream(s,v.runId)
 }
 updateParamPills(s);paintState(s)
}

by('forkDirect').onclick=()=>{
 const s=selected
 if(!s)return
 startNewChat({host:s.d.host,kind:s.r.kind,projectId:s.r.projectId||s.history?.projectId||''})
}

by('refreshChat').onclick=async()=>{
 if(!selected)return
 if(selected.new){
  const s=selected;await refresh()
  if(selected===s&&!s.streaming)openNewForm(s.d,s.r.kind,s.project?.id||'')
 }else poll(true)
}

by('send').onclick=async()=>{
 const s=selected
 if(!s)return
 const isRunning=!!(s.streaming||(!s.new&&s.history?.busy))
 if(isRunning){
  if(s.aborting)return
  s.aborting=true;paintState(s)
  notice('正在中止当前任务…')
  const runId=s.runId||''
  const r=await call('abort',{host:s.d.host,id:s.r.id||'',runId})
  if(s!==selected||runId!==(s.runId||''))return
  if(r.stopped||r.accepted){
   s.receipt=r.stopped?'任务已停止':'已请求中止，等待电脑确认'
   notice(s.receipt)
   if(!s.streaming)poll(true)
  }else{
   s.aborting=false
   s.receipt=errors[r.error]||'电脑未确认中止，任务可能仍在运行'
   notice(s.receipt)
   if(!s.streaming)poll(true)
  }
  paintState(s);return
 }
 const text=by('message').value.trim()
 if(!text||s.streaming||s.error||by('send').disabled)return
 const model=s.modelObj?.id||'',effort=s.effort||'',revision=s.history?.revision||'',isNew=!!s.new
 s.parameters='';s.partial=''
 s.draft=by('message').value
 by('message').value='';autoGrow()
 s.reading=false;s.streaming=true;s.receipt=''
 s.live={userText:text,thinking:'',text:'',tools:[],status:isNew?'正在发起新会话…':'正在发送…',thinkOpen:true}
 if(isNew){
  by('newForm').hidden=true;by('messages').hidden=false
  by('title').textContent=text.slice(0,30)
  by('from').textContent=[s.d.name,harnessMeta(s.r.kind,s.d).name,s.project?.name].filter(Boolean).join(' · ')
 }
 renderMessages(s);paintState(s)

 const payload=isNew
  ?{host:s.d.host,kind:s.r.kind,project:s.project.id,model,effort,text}
  :{host:s.d.host,kind:s.r.kind,id:s.r.id,revision,model,effort,text}
 const r=await call(isNew?'create':'send',payload)
 if(s!==selected)return

 if(r.ok&&r.runId){
  if(isNew&&r.row){
   s.new=false;s.r={...s.r,...r.row}
   by('title').textContent=s.r.title
   by('from').textContent=[s.d.name,harnessMeta(s.r.kind,s.d).name,s.r.workspace,s.parameters].filter(Boolean).join(' · ')
  }
  attachStream(s,r.runId);refresh()
 }else if(r.ok){
  s.streaming=false;s.live=null;s.liveDom=null
  if(isNew&&r.row){openChat(s.d,r.row);refresh();return}
  s.receipt='已提交，等待更新';poll(true)
 }else{
  if(!isNew){by('message').value=s.draft;autoGrow();s.live=null;renderMessages(s)}
  finishStream(s,r.error||'failed')
 }
}

window.foreground=v=>{
 active=v
 if(v&&devices.length){
  if(selected){
   if(selected.streaming&&selected.runId&&!activeStream)attachStream(selected,selected.runId)
   else poll()
  }else refresh()
 }
}

setInterval(()=>{
 if(!active||!selected)return
 document.querySelectorAll('.toolDur[data-started-at]').forEach(el=>{
  const start=Number(el.dataset.startedAt)||Date.now()
  const elapsed=Math.max(0,Date.now()-start)
  el.textContent=fmtDur(elapsed)
  const card=el.closest('.toolCard')
  if(card&&elapsed>=30000)card.classList.add('slow')
 })
},500)
setInterval(()=>{if(active&&selected&&!selected.new&&!selected.streaming)poll()},5000)
setInterval(()=>{if(active&&['inbox','devices'].includes(view))refresh()},12000)

Promise.all([call('appInfo'),call('devices')]).then(([info,dev])=>{
 if(info&&info.versionName)appMeta=info
 renderOta()
 setDevices(dev.devices||[])
})
