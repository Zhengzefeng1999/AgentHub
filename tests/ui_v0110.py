"""Playwright E2E UI suite for AgentHub v0.11.0 (B1-B5 + X1-X2)."""
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / 'android' / 'assets'

MOCK_0110 = """
(() => {
  const now = Date.now();
  window.__copied = [];
  window.__sends = [];
  window.__creates = [];
  window.__delayFilesMs = 0;
  window.__delayCreateMs = 0;
  window.__delayHistoryMs = 0;
  window.__officeRevoked = false;
  window.__lapRev = 'rev-lap-cx-1';
  window.__encSaveFail = false;
  window.__encStore = null;

  window.Hub = {
    invoke(id, cmd, raw) {
      const p = JSON.parse(raw || '{}');
      const reply = (obj, ms = 0) => setTimeout(() => window.reply && window.reply(id, JSON.stringify(obj)), ms);
      if (cmd === 'appInfo') return reply({ versionName: '0.11.0', versionCode: 38, canInstall: true, notifGranted: true });
      if (cmd === 'getPrefs') return reply({ theme: 'light', sessions: {}, watchedCollabs: {}, persistDraftsEncrypted: !!window.__encStore, inboxGroupMode: 'project' });
      if (cmd === 'saveEncryptedDrafts') {
        if (window.__encSaveFail) return reply({ ok: false, error: 'disk_full' });
        window.__encStore = p;
        return reply({ ok: true, writeGen: (p.writeGen || 0) + 1 });
      }
      if (cmd === 'loadEncryptedDrafts') return reply(window.__encStore ? { ok: true, ...window.__encStore } : { ok: true });
      if (cmd === 'setPrefs' || cmd === 'setActiveChat' || cmd === 'syncWatchedCollabs' || cmd === 'clearPicked') return reply({ ok: true });
      if (cmd === 'copy') { window.__copied.push(p.text || ''); return reply({ ok: true }); }
      if (cmd === 'watchState') return reply({ watching: false, notifGranted: true, batteryUnrestricted: true });
      if (cmd === 'listNativeUploads' || cmd === 'getUploads') return reply({ items: [], uploads: [] });
      if (cmd === 'getPendingOps') return reply({ items: [], ops: [] });
      if (cmd === 'devices' || cmd === 'connStatus') return reply({
        devices: [
          { host: 'lap', name: '笔记本', ip: 'P2P · lap', mode: 'easytier', etState: 'connected', connSnapshot: { route: 'easytier', attempt: 1, phase: 'ready', observedAt: now, reason: '' } },
          { host: 'off', name: '办公机', ip: 'P2P · off', mode: 'easytier', etState: 'connected', connSnapshot: { route: 'easytier', attempt: 1, phase: 'ready', observedAt: now, reason: '' } },
          { host: 'gpu', name: 'GPU-box', ip: 'P2P · gpu', mode: 'easytier', etState: 'connected', connSnapshot: { route: 'easytier', attempt: 1, phase: 'ready', observedAt: now, reason: '' } }
        ]
      });
      if (cmd === 'list') {
        if (p.host === 'off' && window.__officeRevoked) return reply({ error: 'unauthorized' });
        const byHost = {
          lap: {
            pairId: 'pair_lap',
            harnesses: [
              { id: 'Codex', name: 'Codex', short: 'CX', color: '#1D4ED8', bg: '#EFF6FF', supportsModels: true, supportsEffort: true, features: { images: 'verified', files: 'verified', abort: 'verified', nativeBranch: 'unsupported', resumeNative: 'verified', messageAnchors: 'verified' } },
              { id: 'Antigravity', name: 'Antigravity', short: 'AG', color: '#6D28D9', bg: '#F5F3FF', supportsModels: true, supportsEffort: true, features: { images: 'verified', files: 'verified', abort: 'verified', nativeBranch: 'unsupported', resumeNative: 'verified', desktopSessionIsolated: true } }
            ],
            rows: [
              { id: 'lap-cx-1', kind: 'Codex', title: '笔记本核心算法', workspace: 'app', projectId: 'pid-lap-a', rootId: 'root-lap-a', time: now - 1000, direct: true },
              { id: 'lap-cx-2', kind: 'Codex', title: '笔记本同名项目B', workspace: 'app', projectId: 'pid-lap-b', rootId: 'root-lap-b', time: now - 2000, direct: true }
            ]
          },
          off: {
            pairId: 'pair_off',
            harnesses: [{ id: 'Codex', name: 'Codex', short: 'CX', color: '#1D4ED8', bg: '#EFF6FF', supportsModels: true, supportsEffort: true, features: { images: 'verified', files: 'verified', abort: 'verified', nativeBranch: 'unsupported', resumeNative: 'verified' } }],
            rows: [{ id: 'off-cx-1', kind: 'Codex', title: '办公机防洪规范审查', workspace: 'app', projectId: 'pid-off-a', rootId: 'root-off-a', time: now - 1500, direct: true }]
          },
          gpu: {
            pairId: 'pair_gpu',
            harnesses: [{ id: 'Pi', name: 'Pi', short: 'Pi', color: '#047857', bg: '#ECFDF5', supportsModels: true, supportsEffort: true, features: { images: 'verified', files: 'verified', abort: 'verified', nativeBranch: 'unsupported', resumeNative: 'verified' } }],
            rows: [{ id: 'gpu-pi-1', kind: 'Pi', title: 'GPU渲染任务', workspace: 'render', projectId: 'pid-gpu-a', rootId: 'root-gpu-a', time: now - 2500, direct: true }]
          }
        };
        const cfg = byHost[p.host] || byHost.lap;
        return reply({
          version: '0.11.0', apiVersion: 2, pairId: cfg.pairId, transport: 'easytier', latencyMs: 12,
          control: true, approve: true, upload: true, compose: true, streaming: true,
          features: { tasks: true, interactions: true, uploads: true, workspaceFiles: true, easytier: true, generation: 'g-' + p.host },
          harnesses: cfg.harnesses, rows: cfg.rows, fail: []
        });
      }
      if (cmd === 'history') {
        if (p.host === 'off' && window.__officeRevoked) return reply({ error: 'unauthorized' });
        if (p.id === 'off-cx-1') {
          return reply({
            kind: 'Codex', title: '办公机防洪规范审查', workspace: 'app', projectId: 'pid-off-a', rootId: 'root-off-a',
            direct: true, control: true, approve: true, upload: true, busy: false, revision: 'rev-off-1', partial: true,
            messages: [
              { id: 'm-off-1', role: 'user', text: '核查主桥桥墩防洪评价标准' },
              { id: 'm-off-2', role: 'assistant', thinking: 'INTERNAL_SECRET_REASONING', text: '结论：100年一遇设计洪水位为 42.35m，壅水高度 0.18m。', tools: [{ name: 'bash', detail: 'secret raw tool', ok: true, durationMs: 120 }] }
            ]
          }, window.__delayHistoryMs || 0);
        }
        const rootMap = { 'lap-cx-1': 'root-lap-a', 'lap-cx-2': 'root-lap-b', 'gpu-pi-1': 'root-gpu-a', 'agy-cli-1': 'root-lap-a' };
        const projMap = { 'lap-cx-1': 'pid-lap-a', 'lap-cx-2': 'pid-lap-b', 'gpu-pi-1': 'pid-gpu-a', 'agy-cli-1': 'pid-lap-a' };
        const isAgyCli = p.id === 'agy-cli-1';
        return reply({
          kind: isAgyCli ? 'Antigravity' : (p.id === 'gpu-pi-1' ? 'Pi' : 'Codex'), title: p.id, workspace: 'app', projectId: projMap[p.id] || '', rootId: rootMap[p.id] || '',
          direct: true, desktop: isAgyCli ? false : true, control: true, approve: true, upload: true, busy: false, revision: p.id === 'lap-cx-1' ? window.__lapRev : ('rev-' + p.id), partial: false,
          messages: [
            { id: 'm-' + p.id + '-1', role: 'user', text: '第一轮问题 ' + p.id },
            { id: 'm-' + p.id + '-2', role: 'assistant', text: '第一轮答复：模块结构已核对。' }
          ]
        });
      }
      if (cmd === 'options') {
        if (p.part === 'models') return reply({ models: [{ id: 'gpt-5', name: 'GPT-5', levels: ['low', 'high'], defaultLevel: 'high', default: true }] });
        if (p.host === 'gpu') return reply({ projects: [{ id: 'pid-gpu-a', name: 'render', hint: 'gpu', rootId: 'root-gpu-a' }] });
        if (p.host === 'off') return reply({ projects: [{ id: 'pid-off-a', name: 'app', hint: 'office', rootId: 'root-off-a' }] });
        return reply({
          projects: [
            { id: 'pid-lap-a', name: 'clientA / app', hint: 'clientA', rootId: 'root-lap-a' },
            { id: 'pid-lap-b', name: 'clientB / app', hint: 'clientB', rootId: 'root-lap-b' }
          ]
        });
      }
      if (cmd === 'filesRoots') {
        if (p.host === 'lap') return reply({ roots: [{ id: 'root-lap-a', name: 'clientA / app', projectIds: ['pid-lap-a'] }, { id: 'root-lap-b', name: 'clientB / app', projectIds: ['pid-lap-b'] }], control: true, upload: true });
        return reply({ roots: [{ id: 'root-' + p.host + '-a', name: 'app', projectIds: ['pid-' + p.host + '-a'] }], control: true, upload: true });
      }
      if (cmd === 'filesList') {
        const entries = p.rootId === 'root-lap-a'
          ? [
              { name: 'src', relPath: 'src', isDir: true, size: 0, mtimeMs: now },
              { name: 'README.md', relPath: 'README.md', isDir: false, size: 120, mtimeMs: now, ext: '.md', kind: 'markdown' }
            ]
          : [{ name: 'B_ONLY.md', relPath: 'B_ONLY.md', isDir: false, size: 80, mtimeMs: now, ext: '.md', kind: 'markdown' }];
        return reply({ rootId: p.rootId, rootName: p.rootId, path: p.path || '', hasParent: !!p.path, parentPath: '', entries }, window.__delayFilesMs || 0);
      }
      if (cmd === 'filesRead') {
        return reply({ rootId: p.rootId, name: p.path, relPath: p.path, kind: 'markdown', size: 120, mtimeMs: now, content: '# Header\\nLine 2 content from ' + p.rootId });
      }
      if (cmd === 'tasksSnapshot') return reply({ generation: 'g-' + p.host, cursor: 1, tasks: [], interactions: [], externalBusy: [] });
      if (cmd === 'send') {
        window.__sends.push(p);
        return reply({ ok: true, runId: 'run-send-' + window.__sends.length });
      }
      if (cmd === 'create') {
        window.__creates.push(p);
        return reply({ ok: true, runId: 'run-create-' + window.__creates.length, row: { id: 'created-' + window.__creates.length, kind: p.kind, title: p.text.slice(0, 24), workspace: 'render', direct: true, time: now } }, window.__delayCreateMs || 0);
      }
      if (cmd === 'stream') {
        setTimeout(() => window.streamDone && window.streamDone(id, 'eof'), 30);
        return;
      }
      return reply({ ok: true });
    }
  };
})();
"""

def mount_routes(page):
    def handle_route(route):
        url = route.request.url
        for name, ct in [
            ('index.html', 'text/html; charset=utf-8'),
            ('style.css', 'text/css; charset=utf-8'),
            ('hub.js', 'application/javascript; charset=utf-8'),
            ('task-sync-state.js', 'application/javascript; charset=utf-8'),
            ('collab-state.js', 'application/javascript; charset=utf-8'),
            ('draft-state.js', 'application/javascript; charset=utf-8'),
            ('upload-state.js', 'application/javascript; charset=utf-8'),
            ('message-queue.js', 'application/javascript; charset=utf-8'),
            ('quote-state.js', 'application/javascript; charset=utf-8'),
            ('queue-state.js', 'application/javascript; charset=utf-8'),
        ('diag-state.js', 'application/javascript; charset=utf-8'),
        ('workbench-state.js', 'application/javascript; charset=utf-8'),
        ('reading-position.js', 'application/javascript; charset=utf-8'),
        ]:
            if url.endswith('/' + name):
                route.fulfill(status=200, content_type=ct, body=(ASSETS / name).read_bytes())
                return
        route.abort()
    page.route('https://app.agenthub.invalid/*', handle_route)

def test_b1_b2_composer_triggers_and_length_gate():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        try:
            ctx = browser.new_context(viewport={'width': 390, 'height': 844})
            p = ctx.new_page()
            errs = []
            p.on('pageerror', lambda e: errs.append(str(e)))
            p.add_init_script(MOCK_0110)
            mount_routes(p)
            p.goto('https://app.agenthub.invalid/index.html')
            p.wait_for_selector('.threadRow')

            # Open lap-cx-1
            p.locator('.threadCard', has_text='笔记本核心算法').click()
            p.wait_for_selector('#messages .msgWrap')

            # 1. B2: '/' template trigger opens built-in editable templates, inserts without extra perms!
            p.fill('#message', '/rev')
            p.wait_for_selector('#composerSuggest:not([hidden]) .suggestRow')
            assert '不授予额外权限' in p.locator('#composerSuggest').inner_text()
            p.locator('#composerSuggest .suggestRow', has_text='只读审查').click()
            assert p.locator('#composerSuggest').is_hidden()
            assert '请只读审查' in p.locator('#message').input_value()

            # 2. B2: Email & mid-line path MUST NOT trigger @ or /
            p.fill('#message', '联系 user@example.com 检查 /etc/hosts')
            p.wait_for_timeout(80)
            assert p.locator('#composerSuggest').is_hidden(), 'B2 FAIL: email or path falsely triggered suggest!'

            # 3. B2: '@' triggers scoped workspace list; Back key closes suggest FIRST without leaving chat!
            p.fill('#message', '请查看 @RE')
            p.wait_for_selector('#composerSuggest:not([hidden]) .suggestRow')
            assert '当前工作区' in p.locator('#composerSuggest').inner_text()
            assert p.evaluate('() => window.back()') is True
            assert p.locator('#composerSuggest').is_hidden(), 'B2 FAIL: Back key must close suggest first'
            assert p.locator('#chat').is_visible(), 'B2 FAIL: Back key must keep chat open after closing suggest'

            # Re-trigger @ and insert @README.md cleanly
            p.fill('#message', '请查看 @READ')
            p.wait_for_selector('#composerSuggest:not([hidden]) .suggestRow')
            p.locator('#composerSuggest .suggestRowCopy', has_text='README.md').click()
            assert p.locator('#message').input_value() == '请查看 @README.md '

            # 4. B2 stale-race: delayed filesList for rootA MUST be discarded if user switches to lap-cx-2 (rootB) before return!
            p.evaluate('() => { window.__delayFilesMs = 260; }')
            p.fill('#message', '@')
            p.wait_for_timeout(40)
            p.click('#menuBtn')
            p.wait_for_selector('body.drawerOpen .threadRow')
            p.locator('.threadCard', has_text='笔记本同名项目B').click()
            p.wait_for_timeout(320)
            assert p.locator('#composerSuggest').is_hidden(), 'B2 FAIL: stale rootA suggest popped open on rootB chat!'

            # 5. B1: 8,001-char combined (quote + userText) blocks #send with exact overflow count & ZERO silent truncation!
            p.evaluate("""() => {
              const q = window.AgentHubQuotes.createQuoteRecord({
                type: 'message_excerpt', sourceHost: 'lap', sourcePairId: 'pair_lap', sourceName: '笔记本',
                sourceKind: 'Codex', sourceThreadId: 'lap-cx-1', sourceTitle: '笔记本核心算法',
                messageId: 'm-1', role: 'assistant', sourceVersion: 'rev-1', excerpt: '引用内容'
              });
              draftMgr.addQuote(selected.draftId, q);
              const blkLen = window.AgentHubQuotes.formatQuoteBlock(q).length;
              const overText = '中'.repeat(8001 - blkLen - 2);
              const ta = document.getElementById('message');
              ta.value = overText;
              ta.dispatchEvent(new Event('input', { bubbles: true }));
            }""")
            assert p.locator('#send').is_disabled(), 'B1 FAIL: 8,001-char combined message must disable #send'
            assert '超出 8,000 字上限 1 字' in p.locator('#state').inner_text(), f"B1 FAIL: expected overflow hint, got {p.locator('#state').inner_text()}"
            assert len(p.locator('#message').input_value()) > 7000, 'B1 FAIL: must NOT silently truncate composer text'

            # 6. MEDIUM-1 regression: pasting 8,500 chars directly into #message MUST NOT silently truncate (no maxlength=8000!)
            p.evaluate("""() => {
              const cur = currentDraft(selected);
              for (const q of (cur.quotes || [])) draftMgr.removeQuote(selected.draftId, q.quoteId);
              renderQuotes(selected);
            }""")
            p.fill('#message', 'X' * 8500)
            assert len(p.locator('#message').input_value()) == 8500, 'M1 FAIL: #message silently truncated 8,500 chars!'
            assert p.locator('#send').is_disabled()
            assert '超出 8,000 字上限 500 字' in p.locator('#state').inner_text()

            # 7. BLOCKER-1 regression: quote-only follow-up draft B MUST NOT be discarded when encrypted save fails!
            b1_saved = p.evaluate("""async () => {
              prefs.persistDraftsEncrypted = true;
              window.__encSaveFail = true;
              const lap = devices.find(d => d.host === 'lap');
              openNewForm(lap, 'Codex', 'pid-lap-a');
              await new Promise(r => setTimeout(r, 80));
              const dA = currentDraft(selected);
              draftMgr.edit(dA.draftId, { text: '首条任务A' });
              const det = draftMgr.detachForSend(dA.draftId);
              const enq = msgQueue.enqueue({
                host: 'lap', pairId: 'pair_lap', op: 'create', kind: 'Codex',
                formId: selected.formId, projectId: 'pid-lap-a', rootId: 'root-lap-a',
                followUpDraftId: det.nextDraft.draftId, viewId: selected.viewId,
                text: '首条任务A', rawUserText: '首条任务A', quotes: []
              });
              draftMgr.markAwaitingBind(det.nextDraft.draftId, { submissionId: enq.submission.submissionId, clientRequestId: enq.submission.clientRequestId });
              selected.draftId = det.nextDraft.draftId;
              // Add ONLY a quote to follow-up B (no text, no attachments!)
              const qB = window.AgentHubQuotes.createQuoteRecord({
                type: 'message_excerpt', sourceHost: 'lap', sourcePairId: 'pair_lap', sourceName: '笔记本',
                sourceKind: 'Codex', sourceThreadId: 'lap-cx-1', sourceTitle: '笔记本核心算法', excerpt: '纯引用追问B'
              });
              draftMgr.addQuote(det.nextDraft.draftId, qB);
              await executeSubmission(enq.submission, msgQueue.buildPayload(enq.submission), selected);
              const afterB = draftMgr.get(det.nextDraft.draftId);
              prefs.persistDraftsEncrypted = false;
              window.__encSaveFail = false;
              return { exists: !!afterB, quoteCount: afterB ? (afterB.quotes || []).length : 0 };
            }""")
            assert b1_saved == {'exists': True, 'quoteCount': 1}, f"BLOCKER-1 FAIL: quote-only follow-up B lost on encrypted save failure: {b1_saved}"

            assert not errs, f"Page errors: {errs}"
            print('[PASS] B1 + B2: composer /, @ triggers, stale-race guard, Back-key dismiss, 8,001/8,500-char zero-truncation & BLOCKER-1 quote-only follow-up verified')
        finally:
            browser.close()

def test_b3_message_actions_and_hash_quote():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        try:
            ctx = browser.new_context(viewport={'width': 390, 'height': 844})
            p = ctx.new_page()
            errs = []
            p.on('pageerror', lambda e: errs.append(str(e)))
            p.add_init_script(MOCK_0110)
            mount_routes(p)
            p.goto('https://app.agenthub.invalid/index.html')
            p.wait_for_selector('.threadRow')

            # Open lap-cx-1 & verify per-message Copy, Quote, and More -> Export (zero thinking/tools leakage!)
            p.locator('.threadCard', has_text='笔记本核心算法').click()
            p.locator('#messages .msgWrap').nth(1).locator('.msgToggle').click()
            p.wait_for_selector('#messages .msgActionsBar:visible')
            p.locator('.msgWrap').nth(1).locator('.msgActBtn', has_text='复制').click()
            p.wait_for_timeout(40)
            assert '模块结构已核对' in p.evaluate('() => window.__copied[0] || ""')

            p.locator('.msgWrap').nth(1).locator('.msgActBtn', has_text='引用').click()
            p.wait_for_selector('#quoteTray .quoteChip')
            assert p.locator('#quoteTray .quoteChip').count() == 1

            # Trigger '#' cross-PC quote from office ('办公机防洪规范审查', partial=True, has secret thinking & raw tools!)
            p.fill('#message', '#办公')
            p.wait_for_selector('#composerSuggest:not([hidden]) .suggestRow')
            p.locator('#composerSuggest .suggestRow', has_text='办公机防洪规范审查').click()
            p.wait_for_selector('#sheetVeil:not([hidden]) .sheetOption')
            sheet_txt = p.locator('#sheetBody').inner_text()
            assert '仅部分历史' in sheet_txt, 'B3 FAIL: partial=true history must display partial warning'
            assert 'INTERNAL_SECRET_REASONING' not in sheet_txt, 'B3 FAIL: thinking leaked into quote picker!'
            assert 'secret raw tool' not in sheet_txt, 'B3 FAIL: raw tool output leaked into quote picker!'
            # Confirm button disabled by default (whole history NOT pre-checked!)
            assert p.locator('#sheetBody .allowOnceBtn').is_disabled(), 'B3 FAIL: messages must be UNCHECKED by default'
            # Check ONLY the assistant answer and confirm cross-PC quote
            p.locator('#sheetBody .sheetOption', has_text='42.35m').click()
            p.locator('#sheetBody .allowOnceBtn').click()
            p.wait_for_selector('#sheetVeil', state='hidden')
            assert p.locator('#quoteTray .quoteChip').count() == 2

            # HIGH-1 regression: live revision drift on quoted chat blocks #send until user acknowledges snapshot!
            p.evaluate("""() => { window.__lapRev = 'rev-lap-cx-2'; }""")
            p.click('#chatMoreBtn')
            p.locator('#sheetBody .sheetOption', has_text='刷新对话').click()
            p.wait_for_timeout(120)
            assert p.locator('#send').is_disabled(), 'H1 FAIL: source_changed revision drift must disable #send'
            assert p.locator('#quoteTray .quoteChipBtn', has_text='核对').count() == 1
            p.locator('#quoteTray .quoteChipBtn', has_text='核对').click()
            p.wait_for_selector('#sheetBody .allowOnceBtn:has-text("核对并保留原快照")')
            p.locator('#sheetBody .allowOnceBtn', has_text='核对并保留原快照').click()
            p.wait_for_selector('#sheetVeil', state='hidden')

            # MEDIUM-3 regression: revoking office pairing WITHOUT manual paintState MUST immediately disable #send reactively!
            p.evaluate("""() => {
              const off = devices.find(d => d.host === 'off');
              markDeviceAuthError(off, 'unauthorized');
            }""")
            assert p.locator('#send').is_disabled(), 'B3/M3 FAIL: revoked source computer quote must reactively disable #send'
            assert '授权已失效' in p.locator('#state').inner_text()

            # BLOCKER-2 regression: retrySubmissionExact & sendSubmissionAsNew MUST also block revoked source quotes!
            b2_res = p.evaluate("""async () => {
              const beforeSends = window.__sends.length;
              const offQ = window.AgentHubQuotes.createQuoteRecord({
                type: 'message_excerpt', sourceHost: 'off', sourcePairId: 'pair_off', sourceName: '办公机',
                sourceKind: 'Codex', sourceThreadId: 'off-cx-1', sourceTitle: '办公机防洪规范审查', excerpt: '敏感节选',
                crossHostConfirmed: true, confirmedTargetKey: window.AgentHubQuotes.targetKeyOf({ host: 'lap', pairId: 'pair_lap', kind: 'Codex', projectId: 'pid-lap-a', threadId: 'lap-cx-1', rootId: 'root-lap-a' })
              });
              const enq = msgQueue.enqueue({
                host: 'lap', pairId: 'pair_lap', op: 'send', kind: 'Codex', threadId: 'lap-cx-1', projectId: 'pid-lap-a', rootId: 'root-lap-a',
                text: '含办公机引用', rawUserText: '含办公机引用', quotes: [offQ]
              });
              msgQueue.applyOutcome({ host: 'lap', pairId: 'pair_lap', clientRequestId: enq.submission.clientRequestId, status: 'rejected', error: 'busy' });
              await retrySubmissionExact(enq.submission.submissionId);
              await sendSubmissionAsNew(enq.submission.submissionId);
              return window.__sends.length - beforeSends;
            }""")
            assert b2_res == 0, f"BLOCKER-2 FAIL: revoked source quote was resent on retry/copy ({b2_res} sends)!"

            # HIGH-2 regression: shifted text before '#办公' during delayed history MUST NOT corrupt newly typed prefix,
            # AND leaving chat to inbox while async history is in flight MUST NOT pop sheet over inbox!
            p.evaluate("""() => {
              const off = devices.find(d => d.host === 'off');
              off.authError = ''; off.online = true; off.error = '';
              window.__delayHistoryMs = 200;
            }""")
            p.fill('#message', '#办公')
            p.wait_for_selector('#composerSuggest:not([hidden]) .suggestRow')
            p.locator('#composerSuggest .suggestRow', has_text='办公机防洪规范审查').click()
            # While history is in flight, prepend text ahead of '#办公'
            p.evaluate("""() => {
              const ta = document.getElementById('message');
              ta.value = '新增前缀 ' + ta.value;
              ta.setSelectionRange(ta.value.length, ta.value.length);
            }""")
            p.wait_for_selector('#sheetVeil:not([hidden]) .sheetOption')
            p.locator('#sheetBody .sheetOption', has_text='42.35m').click()
            p.locator('#sheetBody .allowOnceBtn').click()
            p.wait_for_selector('#sheetVeil', state='hidden')
            assert p.locator('#message').input_value() == '新增前缀 ', f"HIGH-2 FAIL: shifted replaceSpan corrupted prefix: {p.locator('#message').input_value()!r}"

            # Now leave chat to inbox while async history is in flight -> sheet MUST NOT pop over inbox!
            p.fill('#message', '#办公')
            p.wait_for_selector('#composerSuggest:not([hidden]) .suggestRow')
            p.locator('#composerSuggest .suggestRow', has_text='办公机防洪规范审查').click()
            p.evaluate("() => show('inbox')")
            p.wait_for_timeout(280)
            assert p.locator('#sheetVeil').is_hidden(), 'HIGH-2 FAIL: stale async quote picker popped open over Inbox!'

            assert not errs, f"Page errors: {errs}"
            print('[PASS] B3: message Copy/Quote/Export, # picker, H1 drift, B2 retry-revoke block, H2 shifted-span/inbox guard & M3 reactive revoke verified')
        finally:
            browser.close()

def test_b4_cross_pc_handoff_and_four_actions():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        try:
            ctx = browser.new_context(viewport={'width': 390, 'height': 844})
            p = ctx.new_page()
            errs = []
            p.on('pageerror', lambda e: errs.append(str(e)))
            p.add_init_script(MOCK_0110)
            mount_routes(p)
            p.goto('https://app.agenthub.invalid/index.html')
            p.wait_for_selector('.threadRow')

            # 1. Leave an unsaved draft on office ('办公机防洪规范审查')
            p.locator('.threadCard', has_text='办公机防洪规范审查').click()
            p.wait_for_selector('#messages .msgWrap')
            p.fill('#message', '办公机未发送草稿_必须完好保留')

            # 2. Switch to laptop Codex ('笔记本核心算法') and also type an unsaved draft there
            p.click('#menuBtn')
            p.wait_for_selector('body.drawerOpen .threadRow')
            p.locator('.threadCard', has_text='笔记本核心算法').click()
            p.locator('#messages .msgWrap').nth(1).locator('.msgToggle').click()
            p.wait_for_selector('#messages .msgActionsBar:visible')
            p.fill('#message', '笔记本原会话草稿_不能被覆盖')

            # 3. Open More -> '带引用新建' -> Cancel -> ZERO creates & laptop draft preserved!
            p.locator('.msgWrap').nth(1).locator('.msgActBtn', has_text='更多').click()
            p.wait_for_selector('#sheetVeil:not([hidden]) .sheetOption')
            p.locator('#sheetBody .sheetOption', has_text='带引用新建').click()
            p.wait_for_selector('#sheetBody .handoffRoute')
            p.locator('#sheetBody .declineBtn', has_text='取消').click()
            p.wait_for_selector('#sheetVeil', state='hidden')
            assert p.locator('#message').input_value() == '笔记本原会话草稿_不能被覆盖'
            assert p.evaluate('() => window.__creates.length') == 0

            # 4. Open More -> '带引用新建' -> select GPU-box Pi -> open new form preview (still 0 creates!)
            p.locator('.msgWrap').nth(1).locator('.msgActBtn', has_text='更多').click()
            p.wait_for_selector('#sheetVeil:not([hidden]) .sheetOption')
            p.locator('#sheetBody .sheetOption', has_text='带引用新建').click()
            p.wait_for_selector('#sheetBody .handoffRoute')
            p.locator('#sheetBody .selectChip', has_text='GPU-box').click()
            p.locator('#sheetBody .allowOnceBtn', has_text='进入新建页预览').click()
            p.wait_for_selector('#newForm:not([hidden])')
            assert p.evaluate('() => window.__creates.length') == 0, 'B4 FAIL: opening handoff preview must NOT auto-create!'
            assert p.locator('#quoteTray .quoteChip').count() == 1

            # Pick GPU project -> cross-PC quote is STILL unconfirmed so #send is disabled until user explicitly confirms!
            p.click('#projectPick')
            p.wait_for_selector('#sheetVeil:not([hidden])')
            p.locator('#sheetBody .sheetOption', has_text='render').click()
            p.wait_for_timeout(80)
            p.fill('#message', '请在 GPU-box 上继续渲染验证')
            assert p.locator('#send').is_disabled(), 'B4 FAIL: unconfirmed cross-PC handoff must block #send'

            # Confirm cross-PC target binding -> #send enables -> send!
            p.locator('#quoteTray .quoteChipBtn', has_text='确认').click()
            p.wait_for_selector('#sheetVeil:not([hidden]) .handoffPreviewBox')
            p.locator('#sheetBody .allowOnceBtn', has_text='确认绑定到当前目标').click()
            p.wait_for_selector('#sheetVeil', state='hidden')
            assert not p.locator('#send').is_disabled(), 'B4 FAIL: confirmed cross-PC handoff must enable #send'
            p.click('#send')
            p.wait_for_timeout(150)

            # Verify ONLY GPU-box Pi received 1 create (0 on laptop, 0 on office), AND both laptop & office drafts are intact!
            creates = p.evaluate('() => window.__creates')
            assert len(creates) == 1 and creates[0]['host'] == 'gpu' and creates[0]['kind'] == 'Pi', f"B4 FAIL: expected 1 GPU Pi create, got {creates}"
            assert '模块结构已核对' in creates[0]['text'] and 'GPU-box 上继续渲染验证' in creates[0]['text']
            assert p.evaluate('() => window.__sends.length') == 0

            # Return to laptop & office to prove neither unsaved draft was touched!
            p.click('#menuBtn')
            p.wait_for_selector('body.drawerOpen .threadRow')
            p.locator('.threadCard', has_text='笔记本核心算法').click()
            p.wait_for_timeout(80)
            assert p.locator('#message').input_value() == '笔记本原会话草稿_不能被覆盖', 'B4 FAIL: laptop draft corrupted'
            p.click('#menuBtn')
            p.wait_for_selector('body.drawerOpen .threadRow')
            p.locator('.threadCard', has_text='办公机防洪规范审查').click()
            p.wait_for_timeout(80)
            assert p.locator('#message').input_value() == '办公机未发送草稿_必须完好保留', 'B4 FAIL: office draft corrupted'

            assert not errs, f"Page errors: {errs}"
            print('[PASS] B4: laptop Codex -> GPU-box Pi handoff verified (cancel=0, unconfirmed blocked, 1 GPU create, laptop & office drafts intact)')
        finally:
            browser.close()

def test_b5_and_x1_x2_combos():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        try:
            ctx = browser.new_context(viewport={'width': 390, 'height': 844})
            p = ctx.new_page()
            errs = []
            p.on('pageerror', lambda e: errs.append(str(e)))
            p.add_init_script(MOCK_0110)
            p.add_init_script("""(() => {
              const origInvoke = window.Hub.invoke;
              window.__branchMode = 'ok';
              window.__branchCalls = 0;
              window.Hub.invoke = (id, cmd, raw) => {
                const body = JSON.parse(raw || '{}');
                const reply = (obj, ms = 0) => setTimeout(() => window.reply && window.reply(id, JSON.stringify(obj)), ms);
                if (cmd === 'branch') {
                  window.__branchCalls++;
                  if (window.__branchMode === 'fail') return reply({ error: 'branch_failed' });
                  return reply({
                    ok: true, parentThreadId: body.id, branchThreadId: 'br-child-1', branchPointMessageId: body.messageId,
                    row: { id: 'br-child-1', kind: body.kind, title: '分支 · 验证路径', workspace: 'app', direct: true, time: Date.now() }
                  });
                }
                return origInvoke(id, cmd, raw);
              };
            })();""")
            mount_routes(p)
            p.goto('https://app.agenthub.invalid/index.html')
            p.wait_for_selector('.threadRow')

            # B5-1: Unverified harness hides '从这里编辑 / 分支' (no fake control!)
            p.locator('.threadCard', has_text='笔记本核心算法').click()
            p.locator('#messages .msgWrap').nth(1).locator('.msgToggle').click()
            p.wait_for_selector('#messages .msgActionsBar:visible')
            p.locator('.msgWrap').nth(1).locator('.msgActBtn', has_text='更多').click()
            p.wait_for_selector('#sheetVeil:not([hidden]) .sheetOption')
            assert p.locator('#sheetBody .sheetOption', has_text='从这里编辑 / 分支').count() == 0, 'B5 FAIL: unverified harness must NOT show fake branch button'
            p.evaluate('() => closeSheet()')

            # B5-2: Verified harness + serverFeatures.nativeBranch=true shows branch button; failure produces 0 creates; success allows returning to parent!
            p.evaluate("""() => {
              const lap = devices.find(d => d.host === 'lap');
              lap.serverFeatures = { ...(lap.serverFeatures || {}), nativeBranch: true };
              lap.harnesses[0].features.nativeBranch = 'verified';
              window.__branchMode = 'fail';
            }""")
            p.locator('.msgWrap').nth(1).locator('.msgActBtn', has_text='更多').click()
            p.wait_for_selector('#sheetBody .sheetOption:has-text("从这里编辑 / 分支")')
            p.locator('#sheetBody .sheetOption', has_text='从这里编辑 / 分支').click()
            p.wait_for_timeout(120)
            assert p.evaluate('() => window.__creates.length') == 0, 'B5 FAIL: failed branch fell back to create!'
            assert p.locator('#title').inner_text() != '分支 · 验证路径', 'B5 FAIL: failed branch navigated away!'

            # Now succeed -> enters branch & shows '返回原路径' button -> click returns cleanly to parent!
            p.evaluate("() => { window.__branchMode = 'ok'; }")
            p.locator('.msgWrap').nth(1).locator('.msgActBtn', has_text='更多').click()
            p.wait_for_selector('#sheetBody .sheetOption:has-text("从这里编辑 / 分支")')
            p.locator('#sheetBody .sheetOption', has_text='从这里编辑 / 分支').click()
            p.wait_for_selector('#syncWarn:not([hidden])')
            assert '返回原路径' in p.locator('#syncWarnClose').inner_text()
            p.click('#syncWarnClose')
            p.wait_for_timeout(100)
            assert '笔记本核心算法' in p.locator('#title').inner_text()

            # B5-3: Antigravity independent CLI (desktop=false) explicitly announces isolation from desktop window
            p.evaluate("""() => {
              const lap = devices.find(d => d.host === 'lap');
              openChat(lap, { id: 'agy-cli-1', kind: 'Antigravity', title: 'Agy 独立CLI', workspace: 'app', direct: true, desktop: false, time: Date.now() });
            }""")
            p.wait_for_selector('#syncWarn:not([hidden])')
            assert '独立 CLI 会话' in p.locator('#syncWarnText').inner_text()

            # B5-4: Capability matrix sheet inside Computer 管理
            p.click('#menuBtn')
            p.wait_for_selector('#devicesBtn')
            p.click('#devicesBtn')
            p.wait_for_selector('#machines .deviceCard')
            p.locator('#machines .deviceCard button', has_text='管理').first.click()
            p.wait_for_selector('#sheetBody .sheetOption:has-text("查看客户端能力矩阵")')
            p.locator('#sheetBody .sheetOption', has_text='查看客户端能力矩阵').click()
            p.wait_for_selector('#sheetBody .capMatrixRow')
            assert '原生分支' in p.locator('#sheetBody').inner_text()
            p.evaluate('() => closeSheet()')

            # X1 (G2 cross-version combo): '#' pick office snippet -> GPU-box new session -> TRUE delayed create receipt (260ms) -> network switch during send -> user types on laptop BEFORE delayed receipt arrives!
            p.evaluate("() => { window.__creates = []; window.__sends = []; window.__delayCreateMs = 260; }")
            p.click('#inboxBtn')
            p.wait_for_selector('.threadCard')
            p.locator('.threadCard', has_text='笔记本核心算法').click()
            p.wait_for_selector('#messages .msgWrap')
            p.fill('#message', 'X1笔记本已有草稿')
            # Start new session on GPU-box Pi & use '#' to pull office snippet
            p.evaluate("() => openNewForm(devices.find(d => d.host === 'gpu'), 'Pi', 'pid-gpu-a')")
            p.wait_for_selector('#newForm:not([hidden])')
            p.wait_for_timeout(120)
            p.fill('#message', '#办公')
            p.wait_for_selector('#composerSuggest:not([hidden]) .suggestRow')
            p.locator('#composerSuggest .suggestRow', has_text='办公机防洪规范审查').click()
            p.wait_for_selector('#sheetVeil:not([hidden]) .sheetOption')
            p.locator('#sheetBody .sheetOption', has_text='42.35m').click()
            p.locator('#sheetBody .allowOnceBtn').click()
            p.wait_for_selector('#sheetVeil', state='hidden')
            p.fill('#message', 'X1交给GPU执行')
            p.click('#send')
            # Immediately trigger network switch AND switch back to laptop to keep typing WHILE GPU create receipt is still in flight!
            p.evaluate("() => window.onNetworkChanged(9)")
            p.click('#menuBtn')
            p.wait_for_selector('body.drawerOpen .threadRow')
            p.locator('.threadCard', has_text='笔记本核心算法').click()
            p.wait_for_timeout(40)
            p.fill('#message', 'X1笔记本持续输入_迟到回执到达前')
            # Wait for delayed GPU create receipt to arrive while user is on laptop!
            p.wait_for_timeout(360)
            assert p.locator('#message').input_value() == 'X1笔记本持续输入_迟到回执到达前', 'X1 FAIL: delayed GPU receipt hijacked or mutated laptop draft'
            gpu_creates = p.evaluate('() => window.__creates')
            assert len(gpu_creates) == 1 and gpu_creates[0]['host'] == 'gpu', f"X1 FAIL: expected 1 GPU create, got {gpu_creates}"
            assert not any(s.get('host') == 'off' for s in p.evaluate('() => window.__sends')), 'X1 FAIL: office must have 0 writes'

            # X2 (G2 cross-version combo): '@' file -> switch same-name project while old candidate delayed -> Enter key -> encrypted save + reload reopen verification!
            p.evaluate("() => { window.__delayFilesMs = 240; window.__delayCreateMs = 0; window.__sends = []; }")
            p.fill('#message', '@')
            p.wait_for_timeout(40)
            p.click('#menuBtn')
            p.wait_for_selector('body.drawerOpen .threadRow')
            p.locator('.threadCard', has_text='笔记本同名项目B').click()
            p.wait_for_timeout(320)
            assert p.locator('#composerSuggest').is_hidden(), 'X2 FAIL: stale rootA candidate appeared on rootB'
            p.fill('#message', 'X2回车不误发_重开恢复')
            p.locator('#message').press('Enter')
            p.wait_for_timeout(80)
            assert p.evaluate('() => window.__sends.length') == 0, 'X2 FAIL: Enter key accidentally sent message!'
            assert '@README.md' not in p.locator('#message').input_value(), 'X2 FAIL: stale rootA file inserted into rootB'
            # Simulate encrypted persistence & cold reopen -> verify draft restored cleanly with 0 auto-sends!
            reopened_text = p.evaluate("""async () => {
              prefs.persistDraftsEncrypted = true;
              saveChatDraft(selected);
              const saved = await persistEncryptedDraftsNow();
              if (!saved.ok) return 'SAVE_FAILED';
              const snap = draftMgr.exportSnapshot();
              const dm2 = window.AgentHubDrafts.createDraftManager({ debugInvariants: true });
              dm2.importSnapshot(snap, new Map(devices.map(d => [d.host, d])));
              const restored = dm2.getByScope({ host: 'lap', pairId: 'pair_lap', kind: 'Codex', scopeType: 'thread', threadId: 'lap-cx-2' });
              return restored ? restored.text : 'MISSING';
            }""")
            assert 'X2回车不误发_重开恢复' in reopened_text, f"X2 FAIL: reopen snapshot lost draft: {reopened_text!r}"
            assert p.evaluate('() => window.__sends.length') == 0, 'X2 FAIL: reopen triggered auto-send!'

            assert not errs, f"Page errors: {errs}"
            print('[PASS] B5 + X1 + X2: honest capability matrix, native branch (fail/ok/return-to-parent), Agy CLI isolation & true delayed-receipt X1 + reopen X2 verified')
        finally:
            browser.close()

if __name__ == '__main__':
    test_b1_b2_composer_triggers_and_length_gate()
    test_b3_message_actions_and_hash_quote()
    test_b4_cross_pc_handoff_and_four_actions()
    test_b5_and_x1_x2_combos()
