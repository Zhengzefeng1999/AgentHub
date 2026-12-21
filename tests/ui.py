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
        version: '0.5.0', compose: true, streaming: true, control: true, fail: [],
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
        : {models:[{id:'m1', name:'DeepSeek V4.1', subtitle:'Pi', levels:['low','high'], defaultLevel:'high', default:true}]};
    }
    if (op === 'send' || op === 'create') { window.writes++; a = {ok:true, runId:'r1', row:{id:'live1', kind:p.kind, title:p.text, time:Date.now(), direct:true, workspace:'工作'}}; }
    setTimeout(() => reply(id, JSON.stringify(a)), 20);
  }
};
"""

with sync_playwright() as pw:
    b = pw.chromium.launch()
    for w, h in [(360, 740), (390, 844), (900, 760)]:
        p = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=2 if w == 390 else 1)
        p.add_init_script(mock)
        p.goto((base / 'index.html').as_uri())
        p.locator('.threadCard').first.wait_for(timeout=4000)
        assert p.evaluate('document.documentElement.scrollWidth') == w
        # Verify device rail shows All + 3 devices
        assert p.locator('#deviceRail .devPill').count() == 4
        # Verify update banner appears for v0.4.1
        p.locator('#updateBanner').wait_for(state='visible', timeout=3000)
        if w == 390 and os.getenv('HUB_SHOTS'):
            p.screenshot(path=str(Path(os.environ['HUB_SHOTS']) / 'inbox-040.png'))

        # Filter to GPU-box via device rail
        p.locator('#deviceRail .devPill').get_by_text('GPU-box').click()
        assert p.locator('.threadCard').count() == 1

        # Open Devices page and verify OTA + 3 device cards + capability tags
        p.locator('#devicesBtn').click()
        assert p.locator('.deviceCard').count() == 3
        if w == 390 and os.getenv('HUB_SHOTS'):
            p.screenshot(path=str(Path(os.environ['HUB_SHOTS']) / 'devices-040.png'))

        # Trigger OTA download check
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

        p.close()
        print('UI 0.5.0 test ok for width', w)
    b.close()
