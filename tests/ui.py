from playwright.sync_api import sync_playwright
from pathlib import Path
import os

base = Path(__file__).resolve().parents[1] / 'android/assets'
mock = r"""
const computers = [
  {name:'笔记本', host:'cf:hub-pc1.example.com', ip:'hub-pc1.example.com', mode:'tunnel'},
  {name:'办公机', host:'cf:hub-pc2.example.com', ip:'hub-pc2.example.com', mode:'tunnel'},
  {name:'GPU-box', host:'cf:hub-pc3.example.com', ip:'hub-pc3.example.com', mode:'tunnel'}
];
const content = [
  {host:'cf:hub-pc1.example.com', title:'AgentHub 0.5.0 自定义 Harness', kind:'ClaudeCode', workspace:'AgentHub', direct:true, busy:false},
  {host:'cf:hub-pc1.example.com', title:'OpenCode 会话测试', kind:'OpenCode', workspace:'workspace', direct:true, busy:false},
  {host:'cf:hub-pc2.example.com', title:'Kimi Code 办公机任务', kind:'KimiCode', workspace:'docs', direct:true, busy:false},
  {host:'cf:hub-pc3.example.com', title:'批量渲染示例任务', kind:'Pi', workspace:'render', direct:true, busy:true},
  {host:'cf:hub-pc1.example.com', title:'Antigravity 桌面续聊示例', kind:'Antigravity', workspace:'workspace', direct:true, desktop:true, busy:false}
];
window.writes = 0;
window.copied = '';
window.otaCalled = false;
window.Hub = {
  invoke: (id, op, raw) => {
    const p = JSON.parse(raw);
    if (op === 'appInfo') {
      setTimeout(() => reply(id, JSON.stringify({versionName:'0.4.0', versionCode:4, canInstall:true, hasCachedApk:false})), 10);
      return;
    }
    if (op === 'downloadUpdate') {
      window.otaCalled = true;
      setTimeout(() => window.updateProgress && window.updateProgress(50), 20);
      setTimeout(() => window.updateProgress && window.updateProgress(100), 40);
      setTimeout(() => reply(id, JSON.stringify({ok:true})), 60);
      return;
    }
    if (op === 'copy') { window.copied = p.text; setTimeout(() => reply(id, JSON.stringify({ok:true})), 10); return; }
    if (op === 'stopStream') return;
    if (op === 'stream') {
      const evs = [
        {seq:1, type:'bound', row:{id:'live1', kind:'Pi', title:'测试流式', time:Date.now(), direct:true, workspace:'工作'}},
        {seq:2, type:'thinking', delta:'分析问题中…'},
        {seq:3, type:'delta', delta:'回复 **成功**！\n\n```py\nprint(1)\n```'},
        {seq:4, type:'done', row:{id:'live1', kind:'Pi', title:'测试流式', time:Date.now(), direct:true, workspace:'工作'}}
      ];
      evs.forEach((ev, idx) => setTimeout(() => window.streamData && window.streamData(id, JSON.stringify(ev)), 30*(idx+1)));
      setTimeout(() => window.streamDone && window.streamDone(id, 'eof'), 160);
      return;
    }
    let a = {devices: computers};
    if (op === 'list') {
      const isLaptop = p.host.includes('pc1');
      const isOffice = p.host.includes('pc2');
      const harnesses = isLaptop ? [
        {id:'Codex',name:'Codex',short:'CX',color:'#1D4ED8',bg:'#EFF6FF',desc:'App Server 直连',supportsModels:true,supportsEffort:true},
        {id:'Antigravity',name:'Antigravity',short:'AG',color:'#6D28D9',bg:'#F5F3FF',desc:'ACP 原生直连',supportsModels:true,supportsEffort:true},
        {id:'Pi',name:'Pi',short:'Pi',color:'#047857',bg:'#ECFDF5',desc:'Pi Web 实时流',supportsModels:true,supportsEffort:true},
        {id:'ClaudeCode',name:'Claude Code',short:'CC',color:'#C2410C',bg:'#FFF7ED',desc:'Stream-JSON 直连',supportsModels:true,supportsEffort:true},
        {id:'OpenCode',name:'OpenCode',short:'OC',color:'#0F766E',bg:'#F0FDFA',desc:'ACP 原生直连',supportsModels:true,supportsEffort:false},
        {id:'DeepSeek',name:'DeepSeek',short:'DS',color:'#2563EB',bg:'#EFF6FF',desc:'DSH Headless 流',supportsModels:false,supportsEffort:false}
      ] : isOffice ? [
        {id:'Pi',name:'Pi',short:'Pi',color:'#047857',bg:'#ECFDF5',desc:'Pi Web 实时流',supportsModels:true,supportsEffort:true},
        {id:'KimiCode',name:'Kimi Code',short:'KM',color:'#4F46E5',bg:'#EEF2FF',desc:'ACP 自定义直连',supportsModels:true,supportsEffort:false},
        {id:'Zcode',name:'Zcode',short:'ZC',color:'#0284C7',bg:'#E0F2FE',desc:'CLI 流式自定义',supportsModels:false,supportsEffort:false}
      ] : [
        {id:'Pi',name:'Pi',short:'Pi',color:'#047857',bg:'#ECFDF5',desc:'Pi Web 实时流',supportsModels:true,supportsEffort:true}
      ];
      a = {
        pairId: 'binding-'+p.host, version: '0.5.0', compose: true, streaming: true, control: true, fail: [],
        features: {piSelfTurnAbort: true},
        transport: 'tunnel', latencyMs: isLaptop ? 62 : 84,
        capabilities: harnesses.map(h => h.id),
        harnesses,
        update: isLaptop ? {version:'0.5.0', code:10, sha256:'a'.repeat(64), size:330000} : null,
        rows: content.filter(c => c.host === p.host).map((c, i) => ({...c, id: p.host+'-'+i, time: Date.now() - i * 300000, projectId: 'p1'}))
      };
    }
    if (op === 'history') {
      const isAgy = String(p.id||'').endsWith('-2') || String(p.id||'').includes('pc1');
      a = {control:true, direct:true, desktop:isAgy, workspace:'工作', projectId:'p1', revision:'rev1', messages:[{role:'user', text:'你好'}, {role:'assistant', thinking:'思考中', text:'我是 **AgentHub 0.4.5**'}]};
    }
    if (op === 'options') {
      a = p.part === 'projects'
        ? {projects:[{id:'p1', name:'工作', hint:'D:\\'}]}
        : {models:[{id:'m1', name:'DeepSeek V4.1', subtitle:'Pi', levels:['low','high'], defaultLevel:'high', default:true},{id:'plain',name:'Plain',levels:[]}]};
    }
    if (op === 'send' || op === 'create') { window.writes++; a = {ok:true, runId:'r1', row:{id:'live1', kind:p.kind, title:p.text, time:Date.now(), direct:true, workspace:'工作'}}; }
    setTimeout(() => reply(id, JSON.stringify(a)), 20);
  }
};
"""

with sync_playwright() as pw:
    b = pw.chromium.launch()
    for w, h in [(320, 720), (360, 740), (390, 844), (412, 915), (900, 760)]:
        p = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=2 if w == 390 else 1)
        p.add_init_script(mock)
        p.goto((base / 'index.html').as_uri())
        p.locator('.threadCard').first.wait_for(timeout=4000)
        assert p.evaluate('document.documentElement.scrollWidth') == w
        p.click('#compactExpandBtn')
        # Verify device rail shows All + 3 devices
        assert p.locator('#deviceRail .devPill').count() == 4
        # Verify update banner appears for v0.4.1
        p.locator('#updateBanner').wait_for(state='visible', timeout=3000)
        if w == 390 and os.getenv('HUB_SHOTS'):
            p.screenshot(path=str(Path(os.environ['HUB_SHOTS']) / 'inbox-051.png'))
            p.evaluate("""()=>{
             appMeta.versionCode=11;detectUpdate()
             machineFilter=devices[0].host;filter='Pi'
             devices[0].rows.push({...devices[0].rows[0],kind:'Pi',title:'修复流式会话断线重连',workspace:'AgentHub'})
             render()
            }""")
            p.screenshot(path=str(Path(os.environ['HUB_SHOTS']) / 'harness-051.png'))
            p.evaluate("devices[0].rows.pop();machineFilter='';filter='';appMeta.versionCode=4;detectUpdate();render()")

        p.wait_for_function("devices.every(d=>d.online)")
        assert p.evaluate("""()=>{
          const r=[...document.querySelectorAll('#tabs button')].map(b=>{
           const range=document.createRange();range.selectNodeContents(b);return range.getBoundingClientRect()
          })
          return r.length>=7&&r.every((v,i)=>!i||r[i-1].right<=v.left)
        }""")
        assert p.evaluate("deviceHarnesses({online:true,capabilities:[],harnesses:[]}).length") == 0
        p.locator('#allTools').click()
        p.locator('#sheetSearch').fill('kimi')
        p.locator('#sheetBody button').click()
        assert p.locator('.threadCard').count()==1
        p.locator('#plus').click()
        p.locator("#projectName",has_text="工作").wait_for(timeout=2400)
        assert p.evaluate("[selected.d.name,selected.r.kind]")==['办公机','KimiCode']
        p.locator('#modelPill').click()
        p.locator('#sheetBody button', has_text='Plain').click()
        assert not p.locator('#effortPill').is_visible()
        p.locator('#chat .back').click()
        p.locator('#tabs button',has_text='全部').click()
        # Filter to GPU-box via device rail
        p.locator('#deviceRail .devPill').get_by_text('GPU-box').click()
        assert p.locator('.threadCard').count() == 1

        # Open Devices page and verify OTA + 3 device cards + capability tags
        p.locator('#devicesBtn').click()
        assert p.locator('.deviceCard').count() == 3
        if w == 390 and os.getenv('HUB_SHOTS'):
            p.screenshot(path=str(Path(os.environ['HUB_SHOTS']) / 'devices-051.png'))

        # Trigger OTA download check (inside v0.19.0 Settings drawer)
        p.locator('#devicesSettingsBtn').click()
        p.locator('#otaBtn').click()
        p.wait_for_function('window.otaCalled === true', timeout=3000)

        # New session on office PC -> dynamically renders Pi + Kimi Code + Zcode
        p.locator('.deviceCard').nth(1).locator('.newHereBtn').click()
        p.locator('#newForm').wait_for(state='visible', timeout=3000)
        assert p.locator('.kindCard').count() == 3
        assert p.locator('.kindCard', has_text='Kimi Code').count() == 1
        assert p.locator('.kindCard', has_text='Zcode').count() == 1

        # Open Antigravity desktop session and verify sync warning banner + dismiss
        p.locator('#chat .back').click()
        p.locator('#inboxBtn').click()
        p.locator('#deviceRail .devPill').first.click()
        assert p.locator('#tabs button', has_text='Claude Code').count() == 1
        assert p.locator('#tabs button', has_text='Kimi Code').count() == 1
        p.locator('.threadCard', has_text='Antigravity 桌面续聊示例').click()
        p.locator('#syncWarn').wait_for(state='visible', timeout=3000)
        p.locator('#syncWarnClose').click()
        p.locator('#syncWarn').wait_for(state='hidden', timeout=2000)

        if w == 390:
            p.evaluate("""()=>{
             const old=Hub.invoke
             window.after=[]
             Hub.invoke=(id,op,raw)=>{
              if(op==='stream'){after.push(JSON.parse(raw).afterSeq);return}
              if(op==='create'){reply(id,JSON.stringify({ok:true,runId:'pending'}));return}
              if(op==='abort'){reply(id,JSON.stringify({ok:true,stopped:false}));return}
              old(id,op,raw)
             }
             devices[0].serverFeatures={...(devices[0].serverFeatures||{}),piSelfTurnAbort:true}
             startNewChat({host:devices[0].host,kind:'Pi'})
            }""")
            p.locator("#projectName",has_text="工作").wait_for(timeout=2500)
            p.locator('#message').fill('这条草稿要保留')
            p.locator('#send').click()
            p.evaluate("streamData(activeStream.streamId,JSON.stringify({seq:1,type:'error',error:'model'}))")
            assert p.locator('#newForm').is_visible()
            assert p.locator('#message').input_value()=='这条草稿要保留'
            assert p.evaluate("selected.project.id")=='p1'
            p.locator('#send').click()
            p.evaluate("""()=>{
             const send=ev=>streamData(activeStream.streamId,JSON.stringify(ev))
             send({seq:1,type:'bound',row:{id:'ok',kind:'Pi',title:'demo'}})
             send({seq:2,type:'turn_binding',turnScopedAbort:true})
             send({seq:3,type:'delta',delta:'已经接收'})
             foreground(false);streamDone(activeStream.streamId,'offline');foreground(true)
             send({seq:3,type:'delta',delta:'已经接收'})
             send({seq:4,type:'delta',delta:'完毕'})
            }""")
            assert p.evaluate("after.at(-1)")==3
            assert p.evaluate("selected.live.text")=='已经接收完毕'
            p.locator('#send').click()
            assert '未确认' in p.locator('#toast').inner_text()
            p.evaluate("streamDone(activeStream.streamId,'certificate')")
            assert p.evaluate("!activeStream&&selected.error==='certificate'")
            # Delayed events from one computer cannot affect another's transcript.
            p.evaluate("""()=>{
              const oldId=seq
              openChat(devices[1],devices[1].rows[0])
              streamData(oldId,JSON.stringify({seq:4,type:'delta',delta:'STALE'}))
            }""")
            p.locator("#messages .userBubble").first.wait_for(timeout=2400)
            assert 'STALE' not in p.locator('#messages').inner_text()
            p.evaluate("""async()=>{
             show('inbox')
             // A certificate failure must survive ordinary refresh. Verify with the stored pair first.
             await refresh()
             if(devices[0].authError!=='certificate'||devices[0].online)throw Error('lost certificate lock')
             await verifyCertificate(devices[0])
             if(!devices[0].online||devices[0].authError)throw Error('failed to revalidate')
             const old=Hub.invoke
             Hub.invoke=(id,op,raw)=>{
              if(op==='list'&&JSON.parse(raw).host.includes('pc2')){
               setTimeout(()=>reply(id,JSON.stringify({error:'timeout'})),240)
              }else old(id,op,raw)
             }
             await refresh()
            }""")
            observed = p.evaluate("""()=>({
              fast:devices[0].online?'ok':'failed',
              slow:devices[1].error,
              merged:document.querySelectorAll('.threadCard').length,
              retained:[...document.querySelectorAll('.threadMeta')].some(x=>x.textContent.includes('笔记本')),
              visible:!by('issues').hidden&&by('issues').textContent.includes('超时')
            })""")
            assert observed==dict(fast='ok',slow='timeout',merged=4,retained=True,visible=True),observed
            print('Synthetic multi-device checks', observed)
            p.evaluate("""()=>{
              for(const d of devices)d.online=false
              otaState.downloading=false;otaState.needPermission=false
              detectUpdate()
            }""")
            assert '无法检查更新' in p.locator('#otaTitle').text_content()
        p.close()
        print('UI 0.5.1 test ok for width', w)
    b.close()
