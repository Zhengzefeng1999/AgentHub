from playwright.sync_api import sync_playwright
from pathlib import Path

base = Path(__file__).resolve().parents[1] / 'android/assets'

mock = r"""
const now = Date.now();
const computers = [
  {name:'笔记本', host:'cf:pc1.example.com', ip:'pc1.example.com', mode:'tunnel'},
  {name:'办公机', host:'cf:pc2.example.com', ip:'pc2.example.com', mode:'tunnel'}
];
const allRowsPc1 = Array.from({length: 85}, (_, i) => ({
  id: 'pc1-row-' + String(i).padStart(3, '0'),
  kind: i === 84 ? 'Pi' : 'Codex',
  title: '原始标题 ' + i,
  workspace: 'ws',
  time: now - i * 1000,
  direct: true,
  busy: false
}));
window.resolvePayloads = [];
window.uploadCalls = [];
window.lookupCalls = [];
window.clearedPending = [];
window.startWatchMode = 'fail';
window.uploadAttempt = 0;

window.Hub = {
  invoke: (id, op, raw) => {
    const p = JSON.parse(raw || '{}');
    const done = obj => setTimeout(() => window.reply && window.reply(id, JSON.stringify(obj)), 10);
    if (op === 'appInfo') return done({versionName:'0.6.1', versionCode:13, canInstall:true, notifGranted:true, watching:false});
    if (op === 'watchState') return done({watching:false, notifGranted:true, stopReason:''});
    if (op === 'startWatch') {
      if (window.startWatchMode === 'fail') return done({ok:false, watching:false, error:'watchStartFailed'});
      return done({ok:true, watching:true});
    }
    if (op === 'stopWatch') return done({ok:true, watching:false});
    if (op === 'getPrefs') return done({
      theme:'light',
      sessions:{'cf:pc1.example.com|pc1-row-084':{favorite:true, alias:'秘密目标别名'}}
    });
    if (op === 'setPrefs' || op === 'setTheme' || op === 'setActiveChat' || op === 'clearPicked' || op === 'cancelUpload') return done({ok:true});
    if (op === 'getPendingOps') return done({items:[
      {host:'cf:pc1.example.com', clientRequestId:'11111111-1111-4111-8111-111111111111', op:'send', kind:'Codex', threadId:'pc1-row-000', title:'未确认1', at:now-5000},
      {host:'cf:pc2.example.com', clientRequestId:'22222222-2222-4222-8222-222222222222', op:'send', kind:'Pi', threadId:'pc2-row-000', title:'未确认2', at:now-4000}
    ]});
    if (op === 'clearPendingOp') { window.clearedPending.push(p); return done({ok:true}); }
    if (op === 'tasksLookup') {
      window.lookupCalls.push(p);
      if (p.taskId === 'tk_offlist_pi') return done({found:true, task:{taskId:'tk_offlist_pi', kind:'Pi', threadId:'offlist-pi-1', title:'列表外 Pi 会话', status:'succeeded'}});
      return done({found:true, task:{taskId:'rec_'+p.clientRequestId.slice(0,4), kind:'Codex', threadId:'pc1-row-000', title:'已恢复', status:'succeeded'}});
    }
    if (op === 'devices') return done({devices: computers});
    if (op === 'stopStream' || op === 'taskStream' || op === 'stream') return;
    if (op === 'list') {
      const src = p.host.includes('pc1') ? allRowsPc1 : [{id:'pc2-row-000', kind:'Pi', title:'办公机任务', workspace:'ws', time:now, direct:true, busy:false}];
      let out = src;
      if (Array.isArray(p.ids)) out = src.filter(r => p.ids.includes(r.id));
      else if (p.q) out = src.filter(r => r.title.toLowerCase().includes(p.q.toLowerCase()));
      else out = src.slice(0, 80);
      return done({
        version:'0.6.1', apiVersion:2, pairId: p.host.includes('pc1') ? 'pair1' : 'pair2',
        compose:true, streaming:true, control:true, approve:true, upload:true,
        permissions:{control:true, approve:true, upload:true},
        transport:'tunnel', fail:[],
        capabilities:['Codex','Pi'],
        harnesses:[
          {id:'Codex', name:'Codex', short:'CX', color:'#1D4ED8', bg:'#EFF6FF', desc:'App Server', supportsModels:true, supportsEffort:true, features:{approvals:'verified', userInput:'verified', images:'verified', files:'verified', abort:'verified'}},
          {id:'Pi', name:'Pi', short:'Pi', color:'#047857', bg:'#ECFDF5', desc:'Pi Web', supportsModels:true, supportsEffort:true, features:{approvals:'unverified', userInput:'unverified', images:'verified', files:'unsupported', abort:'verified'}}
        ],
        rows: out
      });
    }
    if (op === 'tasksSnapshot') {
      if (p.host.includes('pc1')) {
        return done({
          generation:'genA', cursor:5, pairId:'pair1',
          permissions:{control:true, approve:true, upload:true},
          tasks:[{taskId:'tk1', kind:'Codex', threadId:'pc1-row-000', title:'主任务', workspace:'ws', status:'running', latestAction:'执行中', startedAt:now-5000, updatedAt:now-1000}],
          interactions:[
            {interactionId:'int_trunc', taskId:'tk1', threadId:'pc1-row-000', kind:'Codex', type:'approval_command', title:'超长命令审批', summary:{command:'echo ...[已截断]', actions:['run script'], networkHost:'example.com', truncated:true, allowMobileApprove:false, risk:'执行命令'}, status:'pending', version:1, expiresAt:now+100000},
            {interactionId:'int_q', taskId:'tk1', threadId:'pc1-row-000', kind:'Codex', type:'user_input', title:'敏感输入', summary:{questions:[{id:'q1', header:'口令', question:'输入口令或选预设', isSecret:true, isOther:true, options:[{label:'预设A', description:''}]}]}, status:'pending', version:1, expiresAt:now+100000}
          ],
          externalBusy:[]
        });
      }
      return done({generation:'genB', cursor:1, pairId:'pair2', permissions:{control:true, approve:true, upload:true}, tasks:[], interactions:[], externalBusy:[]});
    }
    if (op === 'resolveInteraction') { window.resolvePayloads.push(p); return done({ok:true, outcome:'ok'}); }
    if (op === 'pickImages') return done({files:[{localId:'loc_r5', name:'resume.png', mime:'image/png', size:600000, isImage:true, preview:''}]});
    if (op === 'uploadAttachment') {
      window.uploadCalls.push(p);
      window.uploadAttempt++;
      if (window.uploadAttempt === 1) return done({error:'offline', uploadId:'up_resume_77', offset:524288});
      return done({ok:true, localId:p.localId, uploadId:p.uploadId || 'up_resume_77', isImage:true});
    }
    if (op === 'history') {
      if (p.id === 'offlist-pi-no-kind') return done({kind:'Pi', title:'历史修正的 Pi 会话', control:true, approve:true, upload:true, direct:true, workspace:'ws', revision:'rev1', messages:[{role:'user', text:'hello pi'}]});
      return done({kind:'Codex', title:'原始标题 0', control:true, approve:true, upload:true, direct:true, workspace:'ws', revision:'rev1', messages:[{role:'user', text:'hi'}]});
    }
    if (op === 'options') return done(p.part === 'projects' ? {projects:[{id:'p1', name:'ws'}]} : {models:[{id:'m1', name:'M1', levels:[], default:true}]});
    return done({ok:true});
  }
};
"""

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={'width': 390, 'height': 844})
    page.add_init_script(mock)
    page.goto((base / 'index.html').as_uri())
    page.locator('.threadCard').first.wait_for(timeout=4000)

    # R1: Verify genReqId() emits pure 36-char UUID v4 compatible with 0.5.1
    uid = page.evaluate("() => genReqId()")
    assert len(uid) == 36 and all(c in '0123456789abcdef-' for c in uid), f'bad uuid: {uid}'

    # R3: Verify startup reconciled BOTH pending ops across 2 devices!
    page.wait_for_function("() => window.clearedPending.length === 2", timeout=3000)

    # A4: Item #85 (index 84) is favorited & has local alias '秘密目标别名' -> verify favorite filter & alias search survive server refresh!
    page.click('#compactExpandBtn')
    page.locator('#viewFilterBtn').click()
    page.locator('#sheetBody .sheetOption', has_text='仅看收藏').click()
    page.locator('.threadCard', has_text='秘密目标别名').wait_for(timeout=3000)
    page.locator('#viewFilterBtn').click()
    page.locator('#sheetBody .sheetOption', has_text='全部会话').click()
    page.locator('#search').fill('秘密目标别名')
    page.wait_for_timeout(350)
    assert page.locator('.threadCard', has_text='秘密目标别名').count() == 1, 'A4 local alias search lost after refresh!'
    page.locator('#search').fill('')

    # S4: Deliver cursor 6 task_finished event, then late cursor 5 snapshot -> task MUST stay succeeded!
    page.locator('#tasksBtn').click()
    page.locator('#taskList .taskCard.urgent').first.wait_for(timeout=3000)
    page.evaluate("""() => {
      const d = devices[0];
      applyTaskEventToDevice(d, {cursor: 6, generation: 'genA', type: 'task_finished', payload: {task: {taskId: 'tk1', kind: 'Codex', threadId: 'pc1-row-000', title: '主任务', status: 'succeeded', latestAction: '已完成'}}});
      applyTaskEventToDevice(d, {type: 'snapshot', snapshot: {generation: 'genA', cursor: 5, pairId: 'pair1', tasks: [{taskId: 'tk1', kind: 'Codex', threadId: 'pc1-row-000', title: '主任务', status: 'running', latestAction: '旧运行中'}], interactions: [], externalBusy: []}});
    }""")
    st = page.evaluate("() => devices[0].taskSync.tasks.find(t => t.taskId === 'tk1').status")
    assert st == 'succeeded', f'S4 failed: stale snapshot reverted task to {st}'

    # A1: Failed startWatch MUST NOT claim watching=true and MUST keep page task streams alive!
    page.locator('#watchToggle').click()
    page.wait_for_timeout(150)
    assert page.locator('#watchToggle.on').count() == 0, 'A1 failed: watchToggle shows on after failure'
    assert page.evaluate("() => taskStreams.size > 0"), 'A1 failed: page taskStreams were killed despite startWatch failure'

    # R2: Truncated approval shows actions + networkHost and DISABLES allow button
    page.locator('#taskList .taskCard.urgent', has_text='超长命令审批').locator('button.approveBtn').click()
    page.locator('#sheetBody', has_text='example.com').wait_for(timeout=2000)
    assert page.locator('#sheetBody .allowOnceBtn').is_disabled(), 'R2 failed: truncated approval still allows mobile approve!'
    assert '请回电脑确认' in page.locator('#sheetBody .allowOnceBtn').inner_text()
    page.locator('#sheetVeil').click(position={'x': 10, 'y': 10})

    # S2: Type secret -> clear input -> submit -> answers MUST be empty {}, NOT stale value!
    page.locator('#taskList .taskCard.urgent', has_text='敏感输入').locator('button.approveBtn').click()
    page.locator('#sheetBody .qInput').fill('OLD-SECRET-123')
    page.locator('#sheetBody .qInput').fill('')
    page.locator('#sheetBody .allowOnceBtn', has_text='提交回答').click()
    page.wait_for_function("() => window.resolvePayloads.length === 1", timeout=3000)
    page.locator('#sheetVeil').wait_for(state='hidden', timeout=3000)
    assert page.evaluate("() => Object.keys(window.resolvePayloads[0].answers || {}).length === 0"), 'S2 failed: cleared input still submitted old answer!'

    # S2 cancel: select option then click cancel -> MUST NOT include answers key!
    # Resolve refreshes the snapshot. Inject the next synthetic prompt only once
    # that read has completed, otherwise the old fixture invalidates it mid-click.
    page.wait_for_function("() => devices.every(d=>!d.taskSync.inflightSnaps?.size)", timeout=3000)
    # The sheet checks the current task snapshot before submitting, including cancellation.
    page.evaluate("() => { const inter = {interactionId:'int_q2', taskId:'tk1', kind:'Codex', type:'user_input', title:'取消测试', summary:{questions:[{id:'q1', header:'H', question:'Q', isOther:true, options:[{label:'Opt1', description:''}]}]}, status:'pending', version:1, expiresAt:Date.now()+90000}; devices[0].taskSync.interactions.push(inter); openInteractionSheet(devices[0], inter) }")
    page.locator('#sheetBody .sheetOption', has_text='Opt1').click()
    page.locator('#sheetBody .declineBtn').click()
    page.wait_for_function("() => window.resolvePayloads.length === 2", timeout=3000)
    assert page.evaluate("() => window.resolvePayloads[1].action === 'cancel' && window.resolvePayloads[1].answers === undefined"), 'S2 cancel leaked answers!'

    # A2: Deep-link to off-list session with NO kind -> locks until /history returns kind='Pi', NEVER shows Codex!
    page.evaluate("() => window.openDeepLink(JSON.stringify({host:'cf:pc1.example.com', threadId:'offlist-pi-no-kind'}))")
    page.locator('#from', has_text='Pi').wait_for(timeout=3000)
    assert 'Codex' not in page.locator('#from').inner_text(), 'A2 failed: off-list Pi session mislabeled as Codex'

    # R5: Interrupted attachment upload preserves uploadId & clicking '续传' passes same uploadId back to native!
    page.locator('#attachBtn').click()
    page.locator('#sheetBody .sheetOption', has_text='选择截图').click()
    page.locator('#attTray .attRetry', has_text='续传').wait_for(timeout=3000)
    page.locator('#attTray .attRetry').click()
    page.locator('#attTray .attChip', has_text='已就绪').wait_for(timeout=3000)
    assert page.evaluate("() => window.uploadCalls.length === 2 && window.uploadCalls[1].uploadId === 'up_resume_77'"), 'R5 failed: resume did not pass original uploadId'

    browser.close()
    print('ALL v0.6.1 UI AUDIT REGRESSION TESTS (S2, S4, R1, R2, R3, R5, A1, A2, A4) PASSED!')
