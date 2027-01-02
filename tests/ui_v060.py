from playwright.sync_api import sync_playwright
from pathlib import Path
import json

base = Path(__file__).resolve().parents[1] / 'android/assets'

mock = r"""
const computers = [
  {name:'笔记本', host:'cf:hub-pc1.example.com', ip:'hub-pc1.example.com', mode:'tunnel'},
  {name:'办公机', host:'cf:hub-pc2.example.com', ip:'hub-pc2.example.com', mode:'tunnel'},
  {name:'GPU-box', host:'cf:hub-pc3.example.com', ip:'hub-pc3.example.com', mode:'tunnel'}
];
window.resolvedCalls = [];
window.watchCalls = [];
window.uploadCalls = [];
window.cancelUploadCalls = [];
window.lookupCalls = 0;
window.sendCalls = 0;
window.themeSet = [];
window.mockPrefs = {theme:'auto', sessions:{}};
window.mockWatch = {watching:false, notifGranted:false, stopReason:''};

const now = Date.now();
window.Hub = {
  invoke: (id, op, raw) => {
    const p = JSON.parse(raw || '{}');
    const done = obj => setTimeout(() => window.reply && window.reply(id, JSON.stringify(obj)), 12);
    if (op === 'appInfo') return done({versionName:'0.6.0', versionCode:12, canInstall:true, hasCachedApk:false, notifGranted:window.mockWatch.notifGranted, watching:window.mockWatch.watching});
    if (op === 'watchState') return done(window.mockWatch);
    if (op === 'requestNotifPermission') { window.mockWatch.notifGranted = true; return done({granted:true}); }
    if (op === 'startWatch') { window.mockWatch.watching = true; window.watchCalls.push('start'); return done(window.mockWatch); }
    if (op === 'stopWatch') { window.mockWatch.watching = false; window.watchCalls.push('stop'); return done(window.mockWatch); }
    if (op === 'getPrefs') return done(window.mockPrefs);
    if (op === 'setPrefs') { window.mockPrefs = p; return done({ok:true}); }
    if (op === 'setTheme') { window.themeSet.push(p.mode); return done({ok:true}); }
    if (op === 'setActiveChat' || op === 'clearPicked') return done({ok:true});
    if (op === 'copy') return done({ok:true});
    if (op === 'stopStream' || op === 'taskStream') return;
    if (op === 'stream') {
      setTimeout(() => window.streamData && window.streamData(id, JSON.stringify({seq:1, type:'delta', delta:'OK'})), 20);
      setTimeout(() => window.streamData && window.streamData(id, JSON.stringify({seq:2, type:'done'})), 40);
      setTimeout(() => window.streamDone && window.streamDone(id, 'eof'), 50);
      return;
    }
    if (op === 'devices') return done({devices: computers});
    if (op === 'quota') return done({updatedAt:now, pools:[{provider:'Codex', usedPct:35, window:'5h', updatedAt:now}]});
    if (op === 'list') {
      const isLaptop = p.host.includes('pc1');
      const isOffice = p.host.includes('pc2');
      const harnesses = [
        {id:'Codex', name:'Codex', short:'CX', color:'#1D4ED8', bg:'#EFF6FF', desc:'App Server 直连', supportsModels:true, supportsEffort:true, features:{approvals:'verified', userInput:'verified', images:'verified', files:'verified', abort:'verified'}},
        {id:'Pi', name:'Pi', short:'Pi', color:'#047857', bg:'#ECFDF5', desc:'Pi Web 实时流', supportsModels:true, supportsEffort:true, features:{approvals:'verified', userInput:'verified', images:'verified', files:'unsupported', abort:'verified'}},
        {id:'ClaudeCode', name:'Claude Code', short:'CC', color:'#C2410C', bg:'#FFF7ED', desc:'Stream-JSON', supportsModels:true, supportsEffort:true, features:{approvals:'unsupported', userInput:'unsupported', images:'unsupported', files:'unsupported', abort:'verified'}}
      ];
      return done({
        version:'0.6.0', apiVersion:2, compose:true, streaming:true,
        control:true, approve:isLaptop, upload:isLaptop,
        permissions:{control:true, approve:isLaptop, upload:isLaptop},
        features:{tasks:true, interactions:true, uploads:true, quota:true},
        transport:'tunnel', latencyMs:48, fail:[],
        capabilities: harnesses.map(h=>h.id), harnesses,
        rows:[
          {id:p.host+'-s1', kind:isOffice?'Pi':'Codex', title:(isLaptop?'笔记本核心任务':isOffice?'办公机 Pi 调研':'GPU 渲染任务'), workspace:'AgentHub', time:now - (isLaptop?1000:isOffice?2000:3000), direct:true, busy:isLaptop}
        ]
      });
    }
    if (op === 'tasksSnapshot') {
      if (p.host.includes('pc3')) {
        // Simulate slow/timeout 3rd PC — must NOT block pc1 & pc2!
        setTimeout(() => window.reply && window.reply(id, JSON.stringify({error:'timeout'})), 180);
        return;
      }
      if (p.host.includes('pc1')) {
        return done({
          generation:'gen1', cursor:5,
          permissions:{control:true, approve:true, upload:true},
          tasks:[
            {taskId:'tk1', kind:'Codex', threadId:'cf:hub-pc1.example.com-s1', title:'笔记本核心任务', workspace:'AgentHub', status:'waiting_approval', latestAction:'等待你审批确认', startedAt:now-25000, updatedAt:now-1000},
            {taskId:'tk_ver', kind:'Codex', threadId:'cf:hub-pc1.example.com-s1', title:'重启前任务', workspace:'AgentHub', status:'verify', latestAction:'服务已重启，请核对原会话结果', startedAt:now-90000, updatedAt:now-30000}
          ],
          interactions:[
            {interactionId:'int_cmd_1', taskId:'tk1', threadId:'cf:hub-pc1.example.com-s1', kind:'Codex', type:'approval_command', title:'Codex 请求执行命令', summary:{command:'git status --short', cwd:'D:\\AgentHub', reason:'检查工作区状态', risk:'执行本地命令', truncated:false, scopeUnclear:false, allowMobileApprove:true, singleUseOnly:true}, status:'pending', version:1, expiresAt:now+110000}
          ],
          externalBusy:[{threadId:'ext_1', kind:'Codex', title:'桌面端外部会话', workspace:'AgentHub', updatedAt:now-4000, source:'external'}]
        });
      }
      return done({
        generation:'gen2', cursor:3,
        permissions:{control:true, approve:false, upload:false},
        tasks:[
          {taskId:'tk2', kind:'Pi', threadId:'cf:hub-pc2.example.com-s1', title:'办公机 Pi 调研', workspace:'AgentHub', status:'running', latestAction:'正在检索资料…', startedAt:now-15000, updatedAt:now-2000}
        ],
        interactions:[
          {interactionId:'int_q_1', taskId:'tk2', threadId:'cf:hub-pc2.example.com-s1', kind:'Pi', type:'user_input', title:'Pi 需要你的选择', summary:{questions:[{id:'q1', header:'输出格式', question:'请选择报告格式', isOther:true, options:[{label:'Markdown', description:'轻量文本'}, {label:'HTML', description:'可打印报告'}]}]}, status:'pending', version:1, expiresAt:now+100000}
        ],
        externalBusy:[]
      });
    }
    if (op === 'resolveInteraction') {
      window.resolvedCalls.push(p);
      return done({ok:true, outcome:'ok', interaction:{interactionId:p.interactionId, status:p.action==='approve'?'approved':'answered'}});
    }
    if (op === 'pickImages') {
      return done({files:[{localId:'loc_img1', name:'shot_测试.png', mime:'image/png', size:42000, isImage:true, preview:''}]});
    }
    if (op === 'uploadAttachment') {
      window.uploadCalls.push(p);
      setTimeout(() => window.uploadProgress && window.uploadProgress(JSON.stringify({localId:p.localId, uploadId:'up_001', pct:50})), 15);
      setTimeout(() => window.reply && window.reply(id, JSON.stringify({ok:true, localId:p.localId, uploadId:'up_001', isImage:true})), 35);
      return;
    }
    if (op === 'cancelUpload') { window.cancelUploadCalls.push(p); return done({ok:true}); }
    if (op === 'options') {
      return done(p.part === 'projects' ? {projects:[{id:'p1', name:'AgentHub', hint:'D:\\'}]} : {models:[{id:'gpt-5', name:'GPT-5', levels:['low','high'], defaultLevel:'high', default:true}]});
    }
    if (op === 'history') {
      return done({control:true, approve:p.host.includes('pc1'), upload:p.host.includes('pc1'), direct:true, workspace:'AgentHub', projectId:'p1', revision:'rev1', messages:[{role:'user', text:'开始测试'}, {role:'assistant', thinking:'分析中', tools:[{name:'bash', detail:'ls', ok:true, durationMs:320}], text:'完成！\n\n```js\nconsole.log(1)\n```'}]});
    }
    if (op === 'send' || op === 'create') {
      window.sendCalls++;
      if (p.text === 'DROP_RECEIPT') return done({error:'uncertain'});
      return done({ok:true, runId:'r_live', row:{id:p.host+'-s1', kind:p.kind, title:p.text, workspace:'AgentHub', time:Date.now(), direct:true}});
    }
    if (op === 'tasksLookup') {
      window.lookupCalls++;
      return done({found:true, task:{taskId:'r_recovered', status:'running'}, row:{id:p.host+'-s1', kind:'Codex', title:'恢复任务', workspace:'AgentHub', time:Date.now(), direct:true}});
    }
    return done({ok:true});
  }
};
"""

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for w, h in [(320, 720), (360, 740), (390, 844), (412, 915), (900, 760)]:
        page = browser.new_page(viewport={'width': w, 'height': h})
        page.add_init_script(mock)
        page.goto((base / 'index.html').as_uri())
        page.locator('.threadCard').first.wait_for(timeout=4000)
        assert page.evaluate('document.documentElement.scrollWidth') == w, f'overflow at inbox {w}'

        # 3-tab nav & live tasks badge count (2 pending + 2 running = 4)
        page.locator('#tasksBadge').wait_for(state='visible', timeout=4000)
        assert int(page.locator('#tasksBadge').inner_text()) >= 3

        # Switch to Tasks tab: verify 2 healthy devices render while 3rd slow device shows isolated error
        page.locator('#tasksBtn').click()
        page.locator('#taskList .taskCard.urgent').first.wait_for(timeout=4000)
        assert page.evaluate('document.documentElement.scrollWidth') == w, f'overflow at tasks {w}'
        assert page.locator('#taskList', has_text='Codex 请求执行命令').count() == 1
        assert page.locator('#taskList', has_text='待核实').count() >= 1
        assert page.locator('#taskList', has_text='外部运行中').count() >= 1
        page.wait_for_timeout(240)
        assert page.locator('#taskList', has_text='GPU-box 同步异常').count() == 1

        # M2: Notification permission banner visible when denied -> click watchToggle requests perm & starts watch
        assert page.locator('#notifBanner').is_visible()
        page.locator('#watchToggle').click()
        page.wait_for_function("() => window.watchCalls.includes('start')", timeout=3000)
        page.locator('#watchToggle.on').wait_for(timeout=3000)
        assert page.locator('#watchToggle.on').count() == 1

        if w == 390:
            # M3: Open approval sheet -> verify single-use Allow button & submit
            page.locator('#taskList .taskCard.urgent button.approveBtn').first.click()
            page.locator('#sheetBody .interCode', has_text='git status --short').wait_for(timeout=2000)
            page.locator('#sheetBody .allowOnceBtn').click()
            page.wait_for_function("() => window.resolvedCalls.length === 1 && window.resolvedCalls[0].action === 'approve'", timeout=3000)

            # M3: Open structured user_input sheet -> select option & submit answer
            page.locator('#taskList .taskCard.urgent', has_text='Pi 需要你的选择').locator('button.approveBtn').click()
            page.locator('#sheetBody .sheetOption', has_text='Markdown').click()
            page.locator('#sheetBody .allowOnceBtn', has_text='提交回答').click()
            page.wait_for_function("() => window.resolvedCalls.length === 2 && window.resolvedCalls[1].action === 'answer'", timeout=3000)

            # M2: Deep-link jump from notification directly to original chat
            page.evaluate("() => window.openDeepLink(JSON.stringify({host:'cf:hub-pc1.example.com', threadId:'cf:hub-pc1.example.com-s1', taskId:'tk1'}))")
            page.locator('#messages .userBubble', has_text='开始测试').wait_for(timeout=3000)

            # M4: Pick image attachment -> upload completes -> preview chip appears
            page.locator('#attachBtn').click()
            page.locator('#sheetBody .sheetOption', has_text='选择截图').click()
            page.locator('#attTray .attChip', has_text='已就绪').wait_for(timeout=3000)
            assert page.evaluate("() => window.uploadCalls.length === 1")

            # M1: Dropped receipt ('uncertain') automatically calls tasksLookup and recovers task without double submit!
            page.locator('#message').fill('DROP_RECEIPT')
            page.locator('#send').click()
            page.wait_for_function("() => window.lookupCalls === 1 && window.sendCalls === 1", timeout=3000)

            # M4: Switch target device in New Session cancels/clears prior attachments
            page.locator('#chat .back').click()
            page.locator('#plus').click()
            page.locator('#sheetBody .sheetOption', has_text='笔记本').click()
            page.locator('#projectName', has_text='AgentHub').wait_for(timeout=3000)
            page.locator('#attachBtn').click()
            page.locator('#sheetBody .sheetOption', has_text='选择截图').click()
            page.locator('#attTray .attChip', has_text='已就绪').wait_for(timeout=3000)
            page.click('#deviceCards .currentDevice')
            page.locator('#deviceCards .selectChip', has_text='办公机').click()
            page.wait_for_timeout(120)
            assert not page.locator('#attTray').is_visible()
            # 0.7.5 P1: Switching back to original device restores its valid attachment reference without moving it to Office!
            page.click('#deviceCards .currentDevice')
            page.locator('#deviceCards .selectChip', has_text='笔记本').click()
            page.locator('#attTray .attChip', has_text='已就绪').wait_for(timeout=3000)
            page.locator('#attTray .attChip .attDel').click()
            page.wait_for_function("() => window.cancelUploadCalls.length >= 1", timeout=3000)
            assert not page.locator('#attTray').is_visible()

            # P1: Session management (pin + favorite + local rename + archive & restore)
            page.locator('#chat .back').click()
            page.locator('#inboxBtn').click()
            page.locator('.threadRow .threadMoreBtn').first.click()
            page.locator('#sheetBody .sheetOption', has_text='置顶会话').click()
            assert page.locator('.tag.pinTag').count() == 1
            page.locator('.threadRow .threadMoreBtn').first.click()
            page.locator('#sheetBody .sheetOption', has_text='归档会话').click()
            assert page.locator('.threadCard').count() == 2
            page.click('#compactExpandBtn')
            page.locator('#viewFilterBtn').click()
            page.locator('#sheetBody .sheetOption', has_text='已归档 / 已隐藏').click()
            assert page.locator('.threadCard').count() == 1

            # P1: Dark mode toggle + large font (130%) + landscape overflow check
            page.locator('#devicesBtn').click()
            page.locator('#devicesSettingsBtn').click()
            page.locator('#themeSeg button[data-theme-opt="dark"]').click()
            assert page.evaluate("document.documentElement.dataset.theme") == 'dark'
            assert page.evaluate("window.themeSet.includes('dark')")
            page.locator('.deviceCard', has_text='笔记本').locator('.deviceManage').click()
            page.locator('#sheetBody .quotaMini', has_text='Codex: 已用 35%').wait_for(state='visible')
            page.evaluate("closeSheet()")
            page.evaluate("document.documentElement.style.fontSize = '130%'")
            assert page.evaluate('document.documentElement.scrollWidth') <= w
            page.set_viewport_size({'width': 844, 'height': 390})
            page.wait_for_timeout(100)
            assert page.evaluate('document.documentElement.scrollWidth') <= 844

        page.close()
        print('UI 0.6.0 full E2E passed for width', w)
    browser.close()
