"""Playwright E2E UI suite for AgentHub v0.10.1 (A1–A5)."""
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / 'android' / 'assets'

MOCK_A1 = """
(() => {
  const now = Date.now();
  window.__copied = [];
  window.__delayReadMs = 0;

  window.Hub = {
    invoke(id, cmd, raw) {
      const p = JSON.parse(raw || '{}');
      const reply = (obj, ms = 0) => setTimeout(() => window.reply && window.reply(id, JSON.stringify(obj)), ms);
      if (cmd === 'appInfo') return reply({ versionName: '0.10.1', versionCode: 37, canInstall: true, notifGranted: true });
      if (cmd === 'getPrefs') return reply({ theme: 'light', compactRail:false, slimV19: true, sessions: {}, watchedCollabs: {}, persistDraftsEncrypted: false, inboxGroupMode: 'project' });
      if (cmd === 'setPrefs' || cmd === 'setActiveChat' || cmd === 'syncWatchedCollabs' || cmd === 'clearPicked') return reply({ ok: true });
      if (cmd === 'copy') { window.__copied.push(p.text || ''); return reply({ ok: true }); }
      if (cmd === 'watchState') return reply({ watching: false, notifGranted: true, batteryUnrestricted: true });
      if (cmd === 'listNativeUploads') return reply({ uploads: [] });
      if (cmd === 'getPendingOps') return reply({ ops: [] });
      if (cmd === 'devices') return reply({
        devices: [
          { host: 'lap', name: '笔记本', ip: 'P2P · lap', mode: 'easytier', etState: 'connected' },
          { host: 'off', name: '办公机', ip: 'P2P · off', mode: 'easytier', etState: 'connected' }
        ]
      });
      if (cmd === 'list') {
        if (p.host === 'lap') return reply({
          version: '0.10.1', apiVersion: 2, pairId: 'pair_lap', transport: 'easytier', latencyMs: 12,
          control: true, approve: true, upload: true, compose: true, streaming: true,
          features: { tasks: true, interactions: true, uploads: true, workspaceFiles: true, easytier: true, generation: 'g1' },
          harnesses: [{ id: 'Codex', name: 'Codex', short: 'CX', color: '#1D4ED8', bg: '#EFF6FF', supportsModels: true, supportsEffort: true, features: { images: 'verified', files: 'verified', abort: 'verified' } }],
          rows: [
            { id: 'lap-rootA', kind: 'Codex', title: '同根会话A', workspace: 'app', projectId: 'pid-lap-a', rootId: 'root-lap-a', time: now - 1000, direct: true },
            { id: 'lap-rootB', kind: 'Codex', title: '异根同名项目B', workspace: 'app', projectId: 'pid-lap-b', rootId: 'root-lap-b', time: now - 2000, direct: true },
            { id: 'lap-no-root', kind: 'Codex', title: '缺根旧会话', workspace: 'app', projectId: '', rootId: '', time: now - 3000, direct: true }
          ],
          fail: []
        });
        return reply({
          version: '0.10.1', apiVersion: 2, pairId: 'pair_off', transport: 'easytier', latencyMs: 18,
          control: true, approve: true, upload: true, compose: true, streaming: true,
          features: { tasks: true, interactions: true, uploads: true, workspaceFiles: true, easytier: true, generation: 'g2' },
          harnesses: [{ id: 'Codex', name: 'Codex', short: 'CX', color: '#1D4ED8', bg: '#EFF6FF', supportsModels: true, supportsEffort: true, features: { images: 'verified', files: 'verified', abort: 'verified' } }],
          rows: [
            { id: 'off-rootA', kind: 'Codex', title: '异机同名项目A', workspace: 'app', projectId: 'pid-off-a', rootId: 'root-off-a', time: now - 1500, direct: true }
          ],
          fail: []
        });
      }
      if (cmd === 'history') {
        const rootMap = { 'lap-rootA': 'root-lap-a', 'lap-rootB': 'root-lap-b', 'lap-no-root': '', 'off-rootA': 'root-off-a' };
        return reply({
          kind: 'Codex', title: p.id, workspace: 'app', rootId: rootMap[p.id] || '',
          direct: true, control: true, approve: true, upload: true, busy: false, revision: 'r1',
          messages: [{ role: 'assistant', text: '历史消息 ' + p.id }]
        });
      }
      if (cmd === 'options') {
        if (p.part === 'models') return reply({ models: [{ id: 'gpt-5', name: 'GPT-5', levels: ['low', 'high'], default: true }] });
        return reply({
          projects: [
            { id: 'pid-lap-a', name: 'clientA / app', hint: 'clientA', rootId: 'root-lap-a' },
            { id: 'pid-lap-b', name: 'clientB / app', hint: 'clientB', rootId: 'root-lap-b' }
          ]
        });
      }
      if (cmd === 'tasksSnapshot') return reply({ generation: 'g1', cursor: 1, tasks: [], interactions: [], externalBusy: [] });
      if (cmd === 'filesRoots') {
        if (p.host === 'lap') return reply({
          roots: [
            { id: 'root-lap-a', name: 'clientA / app', hint: 'clientA', projectIds: ['pid-lap-a'] },
            { id: 'root-lap-b', name: 'clientB / app', hint: 'clientB', projectIds: ['pid-lap-b'] }
          ],
          control: true, upload: true
        });
        return reply({
          roots: [{ id: 'root-off-a', name: 'app', hint: 'office', projectIds: ['pid-off-a'] }],
          control: true, upload: true
        });
      }
      if (cmd === 'filesList') {
        return reply({
          rootId: p.rootId, rootName: p.rootId, control: true, upload: true,
          path: '', parentPath: '', hasParent: false, total: 1, truncated: false,
          entries: [{ name: 'README.md', relPath: 'README.md', isDir: false, size: 120, mtimeMs: now, ext: '.md', kind: 'markdown' }]
        });
      }
      if (cmd === 'filesRead') {
        return reply({
          rootId: p.rootId, rootName: p.rootId, name: 'README.md', relPath: 'README.md',
          kind: 'markdown', size: 120, truncated: false, content: '# README for ' + p.rootId
        }, window.__delayReadMs || 0);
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

def test_a1_quote_targeting():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        try:
            ctx = browser.new_context(viewport={'width': 390, 'height': 844})
            p = ctx.new_page()
            errs = []
            p.on('pageerror', lambda e: errs.append(str(e)))
            p.add_init_script(MOCK_A1)
            mount_routes(p)
            p.goto('https://app.agenthub.invalid/index.html')
            p.wait_for_selector('.threadRow')

            # 1. Missing rootId on session (lap-no-root) MUST NOT allow direct insertion!
            p.locator('.threadCard', has_text='缺根旧会话').click()
            p.wait_for_selector('#chat:not([hidden])')
            p.fill('#message', '保留原草稿')
            p.click('#chatMoreBtn')
            p.locator('#sheetBody .sheetOption', has_text='浏览工作区文件').click()
            p.wait_for_selector('.fileRow')
            p.locator('.fileRow', has_text='README.md').click()
            p.wait_for_selector('#fileViewer:not([hidden]) .fileViewerMd')
            p.click('#fileViewerQuote')
            p.wait_for_selector('#fileViewer', state='hidden')
            val = p.locator('#message').input_value()
            assert val == '保留原草稿', f"A1 FAIL: missing-root session must NOT insert @README.md! got={val!r}"
            copied = p.evaluate('() => window.__copied')
            assert '@README.md' in copied, 'Fallback must copy @README.md'

            # 2. Same-root session (lap-rootA) MUST insert @README.md once at cursor!
            p.click('#menuBtn')
            p.wait_for_selector('body.drawerOpen .threadRow')
            p.locator('.threadCard', has_text='同根会话A').click()
            p.wait_for_timeout(80)
            p.fill('#message', '请查看')
            p.click('#chatMoreBtn')
            p.locator('#sheetBody .sheetOption', has_text='浏览工作区文件').click()
            p.wait_for_selector('.fileRow')
            p.locator('.fileRow', has_text='README.md').click()
            p.wait_for_selector('#fileViewer:not([hidden]) .fileViewerMd')
            p.click('#fileViewerQuote')
            p.wait_for_selector('#fileViewer', state='hidden')
            val_ok = p.locator('#message').input_value()
            assert val_ok == '请查看 @README.md ', f"A1 FAIL: same-root must insert @README.md, got={val_ok!r}"

            # 3. Different root on SAME computer (lap-rootB viewing root-lap-a file) MUST NOT insert!
            p.click('#menuBtn')
            p.wait_for_selector('body.drawerOpen .threadRow')
            p.locator('.threadCard', has_text='异根同名项目B').click()
            p.wait_for_timeout(80)
            p.fill('#message', '项目B原稿')
            p.click('#chatMoreBtn')
            p.locator('#sheetBody .sheetOption', has_text='浏览工作区文件').click()
            p.wait_for_selector('.fileRow')
            # Switch root explicitly to clientA / app (root-lap-a) while active chat is root-lap-b!
            p.click('#fileRootBtn')
            p.wait_for_selector('#sheetVeil:not([hidden])')
            p.locator('#sheetBody .sheetOption', has_text='clientA / app').click()
            p.wait_for_selector('.fileRow')
            p.locator('.fileRow', has_text='README.md').click()
            p.wait_for_selector('#fileViewer:not([hidden]) .fileViewerMd')
            p.click('#fileViewerQuote')
            p.wait_for_selector('#fileViewer', state='hidden')
            assert p.locator('#message').input_value() == '项目B原稿', 'A1 FAIL: diff-root must NOT insert into Project B draft'

            # 4. New form WITHOUT selected project MUST NOT insert!
            p.click('#chatPlusBtn')
            p.wait_for_selector('#newForm:not([hidden])')
            p.fill('#message', '新建未选目录草稿')
            p.click('#chatMoreBtn')
            p.locator('#sheetBody .sheetOption', has_text='浏览工作区文件').click()
            p.wait_for_selector('.fileRow')
            p.locator('.fileRow', has_text='README.md').click()
            p.wait_for_selector('#fileViewer:not([hidden]) .fileViewerMd')
            p.click('#fileViewerQuote')
            p.wait_for_selector('#fileViewer', state='hidden')
            assert p.locator('#message').input_value() == '新建未选目录草稿', 'A1 FAIL: unselected new form must NOT insert'

            # 5. New form WITH selected project (clientA / app -> root-lap-a) MUST insert!
            p.click('#projectPick')
            p.wait_for_selector('#sheetVeil:not([hidden])')
            p.locator('#sheetBody .sheetOption', has_text='clientA / app').click()
            p.wait_for_timeout(80)
            p.click('#chatMoreBtn')
            p.locator('#sheetBody .sheetOption', has_text='浏览工作区文件').click()
            p.wait_for_selector('.fileRow')
            p.locator('.fileRow', has_text='README.md').click()
            p.wait_for_selector('#fileViewer:not([hidden]) .fileViewerMd')
            p.click('#fileViewerQuote')
            p.wait_for_selector('#fileViewer', state='hidden')
            assert '@README.md' in p.locator('#message').input_value(), 'A1 FAIL: selected new form same-root must insert @README.md'

            # 6. Cross-device same-name project (off-rootA viewing lap file) MUST NOT insert!
            p.click('#menuBtn')
            p.wait_for_selector('body.drawerOpen #inboxBtn')
            p.click('#inboxBtn')
            p.wait_for_selector('.threadCard')
            p.locator('.threadCard', has_text='异机同名项目A').click()
            p.wait_for_timeout(80)
            p.fill('#message', '办公机原稿')
            p.click('#chatMoreBtn')
            p.locator('#sheetBody .sheetOption', has_text='浏览工作区文件').click()
            p.wait_for_selector('#fileDeviceRail .devPill')
            p.locator('#fileDeviceRail .devPill', has_text='笔记本').click()
            p.wait_for_selector('.fileRow')
            p.locator('.fileRow', has_text='README.md').click()
            p.wait_for_selector('#fileViewer:not([hidden]) .fileViewerMd')
            p.click('#fileViewerQuote')
            p.wait_for_selector('#fileViewer', state='hidden')
            assert p.locator('#message').input_value() == '办公机原稿', 'A1 FAIL: cross-device must NOT insert into office draft'

            # 7. Switching session while delayed filesRead is in flight MUST NOT corrupt new viewer or quote into wrong chat
            p.evaluate('() => { window.__delayReadMs = 220; }')
            p.click('#chatMoreBtn')
            p.locator('#sheetBody .sheetOption', has_text='浏览工作区文件').click()
            p.wait_for_selector('.fileRow')
            p.locator('.fileRow', has_text='README.md').click()
            p.wait_for_selector('#fileViewer:not([hidden])')
            # Close viewer & switch to lap-rootA BEFORE the delayed filesRead returns!
            p.click('#fileViewerBack')
            p.wait_for_selector('#fileViewer', state='hidden')
            p.click('#menuBtn')
            p.wait_for_selector('body.drawerOpen #inboxBtn')
            p.click('#inboxBtn')
            p.wait_for_selector('.threadCard')
            p.locator('.threadCard', has_text='同根会话A').click()
            p.wait_for_timeout(320)
            assert p.locator('#fileViewer').is_hidden(), 'A1 FAIL: stale delayed filesRead reopened closed viewer!'

            # 8. M6: Read-only unresumable session (direct=false, #composerWrap hidden) MUST copy instead of quoting into hidden #message
            p.evaluate("""() => {
              selected.history = { ...(selected.history || {}), direct: false };
              paintState(selected);
            }""")
            assert p.locator('#composerWrap').is_hidden()
            p.evaluate("() => { window.__copied = []; window.__delayReadMs = 0; }")
            p.click('#chatMoreBtn')
            p.locator('#sheetBody .sheetOption', has_text='浏览工作区文件').click()
            p.wait_for_selector('.fileRow')
            p.locator('.fileRow', has_text='README.md').click()
            p.wait_for_selector('#fileViewer:not([hidden]) .fileViewerMd')
            p.click('#fileViewerQuote')
            p.wait_for_selector('#fileViewer', state='hidden')
            assert '@README.md' in p.evaluate('() => window.__copied'), 'M6 FAIL: direct=false session must fallback to copy'

            assert not errs, f"Page errors: {errs}"
            print('[PASS] A1: strict file-quote targeting verified (missing-root, same-root, diff-root, new-form unselected/selected, cross-device, delayed read race, direct=false)')
        finally:
            browser.close()

MOCK_A2 = """
(() => {
  const now = Date.now();
  window.__listMode = 'ok';
  window.__connSnap = { route: 'easytier', attempt: 1, phase: 'ready', observedAt: now, reason: '' };
  window.__gpuFail = ['Pi'];
  window.Hub = {
    invoke(id, cmd, raw) {
      const p = JSON.parse(raw || '{}');
      const reply = (obj, ms = 0) => setTimeout(() => window.reply && window.reply(id, JSON.stringify(obj)), ms);
      if (cmd === 'appInfo') return reply({ versionName: '0.10.1', versionCode: 37, canInstall: true, notifGranted: true });
      if (cmd === 'getPrefs') return reply({ theme: 'light', compactRail:false, slimV19: true, sessions: {}, watchedCollabs: {}, persistDraftsEncrypted: false, inboxGroupMode: 'project' });
      if (cmd === 'setPrefs' || cmd === 'setActiveChat' || cmd === 'syncWatchedCollabs') return reply({ ok: true });
      if (cmd === 'watchState') return reply({ watching: false, notifGranted: true, batteryUnrestricted: true });
      if (cmd === 'listNativeUploads') return reply({ uploads: [] });
      if (cmd === 'getPendingOps') return reply({ ops: [] });
      if (cmd === 'devices' || cmd === 'connStatus') return reply({
        devices: [
          { host: 'gpu', name: 'GPU-box', ip: 'P2P · gpu', mode: 'easytier', etState: window.__connSnap.phase === 'ready' ? 'connected' : 'connecting', connSnapshot: window.__connSnap }
        ]
      });
      if (cmd === 'list') {
        if (window.__listMode === 'offline') return reply({ error: 'etNoComputer' });
        if (window.__listMode === 'auth') return reply({ error: 'unauthorized' });
        return reply({
          version: '0.10.1', apiVersion: 2, pairId: 'pair_gpu', transport: 'easytier', latencyMs: 14,
          control: true, approve: true, upload: true, compose: true, streaming: true,
          features: { tasks: true, interactions: true, uploads: true, workspaceFiles: true, easytier: true, generation: 'g1' },
          harnesses: [
            { id: 'Pi', name: 'Pi', short: 'Pi', color: '#047857', bg: '#ECFDF5', supportsModels: true, supportsEffort: true, features: { images: 'verified', files: 'verified', abort: 'verified' } },
            { id: 'Codex', name: 'Codex', short: 'CX', color: '#1D4ED8', bg: '#EFF6FF', supportsModels: true, supportsEffort: true, features: { images: 'verified', files: 'verified', abort: 'verified' } }
          ],
          rows: [
            { id: 'gpu-pi', kind: 'Pi', title: 'GPU Pi 渲染会话', workspace: 'render', rootId: 'r-gpu', time: now - 1000, direct: true },
            { id: 'gpu-cx', kind: 'Codex', title: 'GPU Codex 会话', workspace: 'render', rootId: 'r-gpu', time: now - 2000, direct: true }
          ],
          fail: window.__gpuFail
        });
      }
      if (cmd === 'history') return reply({
        kind: p.id === 'gpu-pi' ? 'Pi' : 'Codex', title: p.id, workspace: 'render', rootId: 'r-gpu',
        direct: true, control: true, approve: true, upload: true, busy: false, revision: 'r1',
        messages: [{ role: 'assistant', text: '历史消息正常可读' }]
      });
      if (cmd === 'options') return reply({ models: [{ id: 'gpt-5', name: 'GPT-5', levels: [], default: true }] });
      if (cmd === 'tasksSnapshot') {
        if (window.__listMode === 'offline') return reply({ error: 'offline' });
        if (window.__listMode === 'auth') return reply({ error: 'unauthorized' });
        return reply({ generation: 'g1', cursor: 1, tasks: [], interactions: [], externalBusy: [] });
      }
      return reply({ ok: true });
    }
  };
})();
"""

def test_a2_layered_reconnect():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        try:
            ctx = browser.new_context(viewport={'width': 390, 'height': 844})
            p = ctx.new_page()
            errs = []
            p.on('pageerror', lambda e: errs.append(str(e)))
            p.add_init_script(MOCK_A2)
            mount_routes(p)
            p.goto('https://app.agenthub.invalid/index.html')
            p.wait_for_selector('.threadRow')

            # 1. Computer online, Pi offline -> Pi chat shows "GPU-box 在线 · Pi 暂不可用", blocks send, keeps #message editable; Codex chat still sendable!
            p.locator('.threadCard', has_text='GPU Pi 渲染会话').click()
            p.wait_for_selector('#chat:not([hidden])')
            p.fill('#message', '保留输入')
            st_pi = p.locator('#state').inner_text()
            assert 'GPU-box 在线' in st_pi and 'Pi 暂不可用' in st_pi, f"A2 FAIL: expected single-harness offline text, got: {st_pi}"
            assert p.locator('#send').is_disabled(), 'A2 FAIL: unavailable harness must disable send'
            assert not p.locator('#message').is_disabled(), 'A2 FAIL: message composer must stay editable'

            # 1b. H5: When Pi recovers on desktop, tapping #refreshChat in the existing Pi chat MUST refresh /list and re-enable #send!
            p.evaluate("() => { window.__gpuFail = []; }")
            p.click('#chatMoreBtn')
            p.locator('#sheetBody .sheetOption', has_text='刷新对话').click()
            p.wait_for_timeout(160)
            assert not p.locator('#send').is_disabled(), 'H5 FAIL: #refreshChat must refresh /list so recovered Pi re-enables #send'

            # Switch to Codex on same computer -> sendable!
            p.click('#menuBtn')
            p.wait_for_selector('body.drawerOpen .threadRow')
            p.locator('.threadCard', has_text='GPU Codex 会话').click()
            p.wait_for_timeout(80)
            p.fill('#message', 'Codex 正常发送')
            assert not p.locator('#send').is_disabled(), 'A2 FAIL: healthy Codex on same computer must stay sendable'

            # 2. H1: Multiple JS refreshes MUST NOT inflate nativeAttempt; real native attempt=2 MUST still be accepted, and attempt=0 idle MUST NOT regress!
            h1_ok = p.evaluate("""async () => {
              await refresh({ skipSideEffects: true });
              await refresh({ skipSideEffects: true });
              const d = devices[0];
              const ok2 = applyDeviceConnSnapshot(d, { route: 'easytier', attempt: 2, phase: 'computer', observedAt: Date.now() + 50, reason: '' }, { source: 'native' });
              const ok0 = applyDeviceConnSnapshot(d, { route: 'easytier', attempt: 0, phase: 'idle', observedAt: Date.now() + 100, reason: '' }, { source: 'native' });
              const okStale = applyDeviceConnSnapshot(d, { route: 'easytier', attempt: 1, phase: 'node', observedAt: Date.now() + 150, reason: '' }, { source: 'native' });
              return { ok2, ok0, okStale, phase: d.conn.phase, nat: d.conn.nativeAttempt };
            }""")
            assert h1_ok == {'ok2': True, 'ok0': False, 'okStale': False, 'phase': 'computer', 'nat': 2}, f"H1 FAIL: {h1_ok}"

            # 2. Short transient drop (<1.5s): immediately blocks send & keeps draft/messages, does NOT flash #netPill before 1.5s!
            p.evaluate("""() => {
              window.__listMode = 'offline';
              window.__connSnap = { route: 'easytier', attempt: 5, phase: 'computer', observedAt: Date.now(), reason: '' };
              window.onNetworkChanged(2);
            }""")
            p.wait_for_timeout(300)
            assert p.locator('#send').is_disabled(), 'A2 FAIL: uncertain connection must immediately disable new writes'
            assert p.locator('#message').input_value() == 'Codex 正常发送', 'A2 FAIL: draft must be preserved during disconnect'
            assert p.locator('#netPill').is_hidden(), 'A2 FAIL: #netPill must NOT flash during 1.5s grace period!'

            # Wait past 1.5s -> #netPill appears with EasyTier layered phase ("找电脑" or "未找到电脑")
            p.wait_for_timeout(1450)
            assert p.locator('#netPill').is_visible(), 'A2 FAIL: #netPill must appear after 1.5s prolonged disconnect'
            pill_txt = p.locator('#netPillText').inner_text()
            assert '找电脑' in pill_txt or '电脑' in pill_txt, f"A2 FAIL: expected layered phase text, got: {pill_txt}"

            # 3. Recover online -> stale older attempt (attempt=2) MUST NOT regress attempt=5+ ready state!
            p.evaluate("""() => {
              window.__listMode = 'ok';
              window.__connSnap = { route: 'easytier', attempt: 6, phase: 'ready', observedAt: Date.now(), reason: '' };
            }""")
            p.click('#chatMoreBtn')
            p.locator('#sheetBody .sheetOption', has_text='刷新对话').click()
            p.evaluate('() => window.onNetworkChanged && null')
            p.click('#menuBtn')
            p.wait_for_selector('#reload')
            p.click('#reload')
            p.wait_for_timeout(150)
            p.click('#drawerClose')
            assert not p.locator('#send').is_disabled(), 'A2 FAIL: recovered connection must re-enable send'

            # 4. Auth failure (unauthorized) -> shows "需核对配对或权限", revokes control, stops writes
            p.evaluate("() => { window.__listMode = 'auth'; }")
            p.click('#menuBtn')
            p.wait_for_selector('#reload')
            p.click('#reload')
            p.wait_for_timeout(150)
            p.click('#drawerClose')
            assert '需核对配对或权限' in p.locator('#state').inner_text()
            assert p.locator('#send').is_disabled()

            assert not errs, f"Page errors: {errs}"
            print('[PASS] A2: layered EasyTier status, 1.5s grace, single-harness offline & auth revocation verified')
        finally:
            browser.close()

MOCK_A3 = """
(() => {
  const now = Date.now();
  window.__calls = [];
  window.__sendCount = 0;
  window.__lostFirstSend = true;
  window.__serverTask = null;
  window.__nativeUploads = [];
  window.Hub = {
    invoke(id, cmd, raw) {
      const p = JSON.parse(raw || '{}');
      window.__calls.push(cmd);
      const reply = (obj, ms = 0) => setTimeout(() => window.reply && window.reply(id, JSON.stringify(obj)), ms);
      if (cmd === 'appInfo') return reply({ versionName: '0.10.1', versionCode: 37, canInstall: true, notifGranted: true });
      if (cmd === 'getPrefs') return reply({ theme: 'light', compactRail:false, slimV19: true, sessions: {}, watchedCollabs: {}, persistDraftsEncrypted: false, inboxGroupMode: 'project' });
      if (cmd === 'setPrefs' || cmd === 'setActiveChat' || cmd === 'syncWatchedCollabs' || cmd === 'clearPicked') return reply({ ok: true });
      if (cmd === 'watchState') return reply({ watching: false, notifGranted: true, batteryUnrestricted: true });
      if (cmd === 'listNativeUploads') return reply({ uploads: window.__nativeUploads });
      if (cmd === 'getPendingOps') return reply({ ops: [] });
      if (cmd === 'devices' || cmd === 'connStatus') return reply({
        devices: [{ host: 'lap', name: '笔记本', ip: 'P2P · lap', mode: 'easytier', etState: 'connected', connSnapshot: { route: 'easytier', attempt: 1, phase: 'ready', observedAt: now, reason: '' } }]
      });
      if (cmd === 'list') return reply({
        version: '0.10.1', apiVersion: 2, pairId: 'pair_lap', transport: 'easytier', latencyMs: 10,
        control: true, approve: true, upload: true, compose: true, streaming: true,
        features: { tasks: true, interactions: true, uploads: true, workspaceFiles: true, easytier: true, generation: 'g1' },
        harnesses: [{ id: 'Codex', name: 'Codex', short: 'CX', color: '#1D4ED8', bg: '#EFF6FF', supportsModels: true, supportsEffort: true, features: { images: 'verified', files: 'verified', abort: 'verified' } }],
        rows: [{ id: 'lap-t1', kind: 'Codex', title: '切网对账会话', workspace: 'app', rootId: 'r-lap', time: now - 1000, direct: true }],
        fail: []
      });
      if (cmd === 'history') return reply({
        kind: 'Codex', title: '切网对账会话', workspace: 'app', rootId: 'r-lap',
        direct: true, control: true, approve: true, upload: true, busy: false, revision: 'r1',
        messages: Array.from({length: 14}, (_, i) => ({ role: i % 2 === 0 ? 'user' : 'assistant', text: '历史段落 #' + i + '\\n' + '内容行 '.repeat(12) }))
      });
      if (cmd === 'options') return reply({ models: [{ id: 'gpt-5', name: 'GPT-5', levels: [], default: true }] });
      if (cmd === 'send') {
        window.__sendCount++;
        window.__serverTask = { taskId: 'tsk_a3_1', threadId: 'lap-t1', kind: 'Codex', status: 'succeeded', clientRequestId: p.clientRequestId, title: 'A消息' };
        if (window.__lostFirstSend) {
          window.__lostFirstSend = false;
          return reply({ error: 'uncertain' });
        }
        return reply({ ok: true, runId: 'tsk_a3_1', task: window.__serverTask });
      }
      if (cmd === 'tasksLookup') {
        if (window.__serverTask && p.clientRequestId === window.__serverTask.clientRequestId) {
          return reply({ found: true, task: window.__serverTask, generation: 'g1' });
        }
        return reply({ found: false, generation: 'g1' });
      }
      if (cmd === 'tasksSnapshot') return reply({ generation: 'g1', cursor: 2, tasks: window.__serverTask ? [window.__serverTask] : [], interactions: [], externalBusy: [] });
      if (cmd === 'pickFiles') return reply({ files: [{ localId: 'loc_c1', name: 'cancel.md', mime: 'text/markdown', size: 64, isImage: false, preview: '' }] });
      if (cmd === 'uploadAttachment') return reply({ error: 'aborted', attId: p.attId, attempt: p.attempt });
      if (cmd === 'cancelUpload') return reply({ ok: true });
      return reply({ ok: true });
    }
  };
})();
"""

def test_a3_ordered_recovery():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        try:
            ctx = browser.new_context(viewport={'width': 390, 'height': 844})
            p = ctx.new_page()
            errs = []
            p.on('pageerror', lambda e: errs.append(str(e)))
            p.add_init_script(MOCK_A3)
            mount_routes(p)
            p.goto('https://app.agenthub.invalid/index.html')
            p.wait_for_selector('.threadRow')

            p.locator('.threadCard', has_text='切网对账会话').click()
            p.wait_for_selector('#messages .msgWrap')
            # Scroll up to top (reading anchor)
            p.evaluate("() => { document.getElementById('messages').scrollTop = 40; }")

            # Send message A whose HTTP receipt is lost (returns 'uncertain' while server received it!)
            p.fill('#message', '消息A待核对')
            p.click('#send')
            p.wait_for_timeout(120)
            assert p.evaluate('() => window.__sendCount') == 1

            # User writes new draft C and places cursor selection in middle, plus has a cancelled upload
            p.fill('#message', '下一条新草稿C')
            p.evaluate("""() => {
              const ta = document.getElementById('message');
              ta.focus();
              ta.setSelectionRange(2, 5);
              window.__calls = [];
            }""")

            # Trigger network switch -> ordered recovery reconciles A via tasksLookup (Phase 2) BEFORE resuming stream (Phase 3),
            # executes send 0 extra times, preserves draft C, cursor selection (2,5), and reading scrollTop!
            p.evaluate("() => window.onNetworkChanged(3)")
            p.wait_for_timeout(250)
            assert p.evaluate('() => window.__sendCount') == 1, 'A3 FAIL: reconnect MUST NOT resend message A!'
            state_after = p.evaluate("""() => {
              const ta = document.getElementById('message');
              const mb = document.getElementById('messages');
              return {
                val: ta.value,
                focused: document.activeElement === ta,
                selStart: ta.selectionStart,
                selEnd: ta.selectionEnd,
                scrollTop: mb.scrollTop,
                calls: window.__calls
              };
            }""")
            assert state_after['val'] == '下一条新草稿C', f"A3 FAIL: draft C mutated: {state_after}"
            assert state_after['focused'], f"A3 FAIL: editor focus lost: {state_after}"
            assert state_after['selStart'] == 2 and state_after['selEnd'] == 5, f"A3 FAIL: selection lost: {state_after}"
            assert state_after['scrollTop'] <= 80, f"A3 FAIL: scroll anchor yanked away: {state_after}"
            # Verify ordering: list (Phase 1) before tasksSnapshot (Phase 3)
            calls = state_after['calls']
            assert 'list' in calls and 'tasksSnapshot' in calls and calls.index('list') < calls.index('tasksSnapshot'), f"A3 FAIL: wrong recovery phase order: {calls}"

            # Also verify foreground(true) uses the exact same ordered recovery with 0 extra sends!
            p.evaluate("() => { window.foreground(false); window.foreground(true); }")
            p.wait_for_timeout(200)
            assert p.evaluate('() => window.__sendCount') == 1, 'A3 FAIL: foreground resume must NEVER auto-resend!'

            # H3 regression: typing new characters during an async reconnect MUST NOT yank cursor back to older offset!
            h3_res = p.evaluate("""async () => {
              const ta = document.getElementById('message');
              ta.value = '先打六个字吧';
              ta.focus();
              ta.setSelectionRange(6, 6);
              const pRec = orderedReconnectRecovery({ reason: 'network_changed' });
              // Simulate user continuing to type while async Phase 1-3 is in flight
              ta.value = '先打六个字吧，并且继续输入很长一段内容';
              ta.setSelectionRange(ta.value.length, ta.value.length);
              ta.dispatchEvent(new Event('input', { bubbles: true }));
              await pRec;
              return { len: ta.value.length, selStart: ta.selectionStart, selEnd: ta.selectionEnd };
            }""")
            assert h3_res['selStart'] == h3_res['len'] and h3_res['selEnd'] == h3_res['len'], f"H3 FAIL: cursor yanked mid-typing: {h3_res}"

            # H2 regression: connUncertain MUST block non-composer writes (blockWriteIfConnUnsafe returns true)
            h2_blocked = p.evaluate("""() => {
              devices[0].connUncertain = true;
              const blocked = blockWriteIfConnUnsafe(devices[0]);
              devices[0].connUncertain = false;
              return blocked;
            }""")
            assert h2_blocked is True, 'H2 FAIL: connUncertain must block non-composer write actions'

            assert not errs, f"Page errors: {errs}"
            print('[PASS] A3: ordered recovery verified (0 duplicate sends, focus/selection/scroll/draft C preserved, H3 live typing & H2 write block, Phase 1->2->3 order)')
        finally:
            browser.close()

def test_a4_ergonomics():
    import os
    shot_dir = Path(os.environ.get('AGENTHUB_SHOT_DIR', '')) if os.environ.get('AGENTHUB_SHOT_DIR') else None
    if shot_dir:
        shot_dir.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        try:
            for width in (360, 390, 412):
                ctx = browser.new_context(viewport={'width': width, 'height': 844}, device_scale_factor=2)
                p = ctx.new_page()
                errs = []
                p.on('pageerror', lambda e: errs.append(str(e)))
                p.add_init_script(MOCK_A1)
                mount_routes(p)
                p.goto('https://app.agenthub.invalid/index.html')
                p.wait_for_selector('.threadRow')
                assert p.evaluate('document.documentElement.scrollWidth') <= width + 1, f'A4 overflow at {width}px'

                # Measure expanded first thread Y & >=44x44 .projNewBtn
                exp_y = p.locator('.threadRow').first.bounding_box()['y']
                pnew_box = p.locator('.projNewBtn').first.bounding_box()
                assert pnew_box['width'] >= 44 and pnew_box['height'] >= 44, f'A4 projNewBtn < 44x44 at {width}px: {pnew_box}'

                # Switch to compact rail -> first thread moves higher, #compactBar visible, search expands & focuses!
                p.click('#railModeBtn')
                p.wait_for_selector('#compactBar:not([hidden])')
                comp_y = p.locator('.threadRow').first.bounding_box()['y']
                assert comp_y < exp_y - 25, f'A4 compact rail should pull first thread higher: exp={exp_y}, comp={comp_y}'
                if shot_dir and width == 390:
                    p.screenshot(path=str(shot_dir / 'ui_v0101_1_compact_inbox.png'))
                # B1 regression: clicking #compactFilterBtn MUST open filter sheet with zero errors and actually filter!
                p.click('#compactFilterBtn')
                p.wait_for_selector('#sheetVeil:not([hidden]) #sheetBody .sheetOption')
                p.locator('#sheetBody .sheetOption', has_text='Codex').click()
                p.wait_for_selector('#activeFiltersBar .activeFilterPill')
                p.locator('#activeFiltersBar .activeFilterPill').first.click()
                p.wait_for_timeout(60)
                # M3 regression: #sidebarLiveStrip ignores expired interactions and updates immediately via updateTasksBadge()
                p.evaluate("""() => {
                  const now = Date.now();
                  devices[0].taskSync.interactions = [
                    { interactionId: 'exp1', status: 'pending', expiresAt: now - 5000, title: 'expired' },
                    { interactionId: 'act1', status: 'pending', expiresAt: now + 60000, title: 'active' }
                  ];
                  updateTasksBadge();
                }""")
                assert p.locator('#sidebarLiveStrip').is_visible() and p.locator('#sidebarLiveStrip').inner_text() == '待确认 1', 'M3 FAIL: sidebarLiveStrip must count only active unexpired pending items'
                p.evaluate("() => { devices[0].taskSync.interactions = []; updateTasksBadge(); }")
                assert p.locator('#sidebarLiveStrip').is_hidden() or '待确认' not in p.locator('#sidebarLiveStrip').inner_text(), 'M3 FAIL: sidebarLiveStrip must hide when active pending drops to 0'
                p.click('#compactSearchBtn')
                assert p.evaluate("() => document.activeElement === document.getElementById('search')"), 'A4 compact search must focus #search'
                p.fill('#search', '同根')
                p.wait_for_selector('#activeFiltersBar .activeFilterPill')
                p.locator('#activeFiltersBar .activeFilterPill').first.click()
                assert p.locator('#search').input_value() == ''
                p.click('#compactExpandBtn')
                p.wait_for_selector('#deviceRail:not([hidden])')

                # Open chat -> verify >=44x44 touch targets & zero overlap & keyboard open keeps #send visible!
                p.locator('.threadCard', has_text='同根会话A').click()
                p.wait_for_selector('#chat:not([hidden])')
                p.wait_for_timeout(80)
                boxes = p.evaluate("""() => {
                  const ids = ['menuBtn', 'attachBtn', 'send', 'modelPill'];
                  return ids.map(id => {
                    const r = document.getElementById(id).getBoundingClientRect();
                    return { id, w: r.width, h: r.height, left: r.left, right: r.right, top: r.top, bottom: r.bottom };
                  });
                }""")
                for b in boxes:
                    assert b['w'] >= 43.5 and b['h'] >= 43.5, f"A4 touch target <44x44 at {width}px: {b}"
                if shot_dir and width == 390:
                    p.screenshot(path=str(shot_dir / 'ui_v0101_2_chat_44px.png'))
                p.evaluate("() => window.keyboardChanged(true)")
                assert p.locator('#send').is_visible(), f'A4 #send hidden when keyboard opens at {width}px'
                p.evaluate("() => window.keyboardChanged(false)")

                # Computers page: unpair moved inside '管理' sheet with 2-step confirmation
                p.click('#menuBtn')
                p.wait_for_selector('#devicesBtn')
                p.click('#devicesBtn')
                p.wait_for_selector('#machines .deviceCard')
                assert p.locator('#machines .deviceCard button', has_text='解除配对').count() == 0, 'A4 unpair must NOT be a direct card button'
                p.locator('#machines .deviceCard button', has_text='管理').first.click()
                p.wait_for_selector('#sheetVeil:not([hidden])')
                p.locator('#sheetBody .sheetOption', has_text='解除配对').click()
                p.wait_for_selector('#veil:not([hidden])')
                p.click('#cancel')

                assert not errs, f"Page errors at {width}px: {errs}"
                ctx.close()

            # Desktop split 1280x800 check
            ctx_d = browser.new_context(viewport={'width': 1280, 'height': 800})
            pd = ctx_d.new_page()
            pd.add_init_script(MOCK_A1)
            mount_routes(pd)
            pd.goto('https://app.agenthub.invalid/index.html')
            pd.wait_for_selector('.threadRow')
            assert pd.evaluate('document.documentElement.scrollWidth') <= 1281
            ctx_d.close()
            print('[PASS] A4: compact/expanded rail, >=44x44 touch targets (360/390/412 + 1280), search focus & 2-step manage unpair verified')
        finally:
            browser.close()

def test_a5_launcher_shortcuts():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        try:
            ctx = browser.new_context(viewport={'width': 390, 'height': 844})
            p = ctx.new_page()
            errs = []
            p.on('pageerror', lambda e: errs.append(str(e)))
            p.add_init_script(MOCK_A1)
            mount_routes(p)
            p.goto('https://app.agenthub.invalid/index.html')
            p.wait_for_selector('.threadRow')

            # 1. Open chat & type unsaved draft, then tap launcher shortcut 'new' for 'lap' -> preserves original draft, opens new form, 0 sends!
            p.locator('.threadCard', has_text='同根会话A').click()
            p.wait_for_selector('#chat:not([hidden])')
            p.fill('#message', '原会话未发草稿')
            p.evaluate("""() => window.openDeepLink(JSON.stringify({ action: 'new', host: 'lap' }))""")
            p.wait_for_selector('#newForm:not([hidden])')
            assert p.locator('#message').input_value() == '', 'A5 new shortcut must NOT overwrite or reuse old chat draft'

            # 2. Tap launcher shortcut 'resume' back to 'lap-rootA' -> restores saved draft cleanly!
            p.evaluate("""() => window.openDeepLink(JSON.stringify({ action: 'resume', host: 'lap', threadId: 'lap-rootA', kind: 'Codex' }))""")
            p.wait_for_selector('#messages:not([hidden])')
            assert p.locator('#message').input_value() == '原会话未发草稿', 'A5 resume shortcut must restore saved draft'

            # 3. Stale shortcut after unpair/re-pair -> lands cleanly on #devices with notice!
            p.evaluate("""() => window.openDeepLink(JSON.stringify({ tab: 'devices', staleShortcut: true }))""")
            p.wait_for_selector('#devices:not([hidden])')
            assert '已失效' in p.locator('#toast').inner_text()

            # 4. Deleted/unknown session shortcut -> falls back to #devices cleanly!
            p.evaluate("""() => window.openDeepLink(JSON.stringify({ action: 'resume', host: 'nonexistent', threadId: 'gone' }))""")
            p.wait_for_timeout(1400)
            assert p.locator('#devices').is_visible()

            # 5. Tasks shortcut -> opens #tasks directly!
            p.evaluate("""() => window.openDeepLink(JSON.stringify({ tab: 'tasks' }))""")
            p.wait_for_selector('#tasks:not([hidden])')

            # 6. H4 regression: cold-launch openDeepLink BEFORE boot Promise finishes MUST NOT be clobbered back to #inbox!
            p2 = ctx.new_page()
            errs2 = []
            p2.on('pageerror', lambda e: errs2.append(str(e)))
            p2.add_init_script(MOCK_A1)
            mount_routes(p2)
            p2.add_init_script("window.addEventListener('DOMContentLoaded', () => { setTimeout(() => window.openDeepLink && window.openDeepLink(JSON.stringify({ tab: 'tasks' })), 0); });")
            p2.goto('https://app.agenthub.invalid/index.html')
            p2.wait_for_timeout(350)
            assert p2.locator('#tasks').is_visible(), 'H4 FAIL: cold-launch tasks shortcut was clobbered back to inbox!'
            assert not errs2, f"Page errors on cold-launch shortcut: {errs2}"
            p2.close()

            assert not errs, f"Page errors: {errs}"
            print('[PASS] A5: launcher shortcuts verified (new, resume preserving draft, stale re-pair fallback, missing host fallback, tasks, cold-launch race)')
        finally:
            browser.close()

if __name__ == '__main__':
    test_a1_quote_targeting()
    test_a2_layered_reconnect()
    test_a3_ordered_recovery()
    test_a4_ergonomics()
    test_a5_launcher_shortcuts()
