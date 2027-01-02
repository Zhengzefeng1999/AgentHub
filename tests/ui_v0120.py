"""Playwright E2E UI suite for AgentHub v0.12.0 (C1 message search & anchor locate)."""
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / 'android' / 'assets'

MOCK_0120 = """
(() => {
  const now = Date.now();
  window.__msgSearchTimeoutMs = 450;
  window.__searchCalls = [];
  window.__contextCalls = [];
  window.__extraMsgCount = 0;
  window.__gitFileVer = '120:1700000001000';
  window.__gitIsRepo = true;
  window.__fileStatPollMs = 120;
  window.__fileStatCalls = 0;
  window.__pdfFileVer = '1024:1';
  window.__pdfPage2Text = 'PDF 第二页原始正文内容';
  window.__compactVerified = false;
  window.__compactCalls = 0;
  window.__delayCompactMs = 0;
  window.__queueVerified = false;
  window.__steerVerified = false;
  window.__busyChat = false;
  window.__activeTurn = { instanceId: 'inst-1', turnId: 'turn-1' };
  window.__enqueueCalls = [];
  window.__cancelOutcome = 'verify';
  window.__statusOutcome = 'executed';
  window.__steerOutcome = 'ok';

  // Build 150 messages for lap-cx-1; last 100 are m-51..m-150, while m-1 and m-50 are older!
  const recent100 = [];
  for (let i = 51; i <= 150; i++) {
    recent100.push({
      id: 'm-' + i,
      role: i % 2 === 0 ? 'assistant' : 'user',
      text: i === 150 ? '相似锚点关键词 第150条最新结论' : ('常规历史记录第 ' + i + ' 条内容 ' + '填充 '.repeat(12))
    });
  }

  window.Hub = {
    invoke(id, cmd, raw) {
      const p = JSON.parse(raw || '{}');
      const reply = (obj, ms = 0) => setTimeout(() => window.reply && window.reply(id, JSON.stringify(obj)), ms);
      if (cmd === 'appInfo') return reply({ versionName: '0.12.0', versionCode: 39, canInstall: true, notifGranted: true });
      if (cmd === 'getPrefs') return reply({ theme: 'light', compactRail:false, slimV19: true, sessions: {}, watchedCollabs: {}, persistDraftsEncrypted: false, inboxGroupMode: 'project' });
      if (cmd === 'setPrefs' || cmd === 'setActiveChat' || cmd === 'syncWatchedCollabs' || cmd === 'clearPicked') return reply({ ok: true });
      if (cmd === 'copy') return reply({ ok: true });
      if (cmd === 'watchState') return reply({ watching: false, notifGranted: true, batteryUnrestricted: true });
      if (cmd === 'listNativeUploads' || cmd === 'getUploads') return reply({ items: [], uploads: [] });
      if (cmd === 'getPendingOps') return reply({ items: [], ops: [] });
      if (cmd === 'devices' || cmd === 'connStatus') return reply({
        devices: [
          { host: 'lap', name: '笔记本', ip: 'P2P · lap', mode: 'easytier', etState: 'connected', connSnapshot: { route: 'easytier', attempt: 1, phase: 'ready', observedAt: now, reason: '' } },
          { host: 'off', name: '办公机', ip: 'P2P · off', mode: 'easytier', etState: 'connected', connSnapshot: { route: 'easytier', attempt: 1, phase: 'ready', observedAt: now, reason: '' } },
          { host: 'gpu', name: 'GPU-box', ip: 'P2P · gpu', mode: 'easytier', etState: 'offline', connSnapshot: { route: 'easytier', attempt: 1, phase: 'offline', observedAt: now, reason: 'offline' } }
        ]
      });
      if (cmd === 'list') {
        if (p.host === 'gpu') return reply({ error: 'offline' });
        const byHost = {
          lap: {
            pairId: 'pair_lap',
            harnesses: [{ id: 'Codex', name: 'Codex', short: 'CX', color: '#1D4ED8', bg: '#EFF6FF', supportsModels: true, supportsEffort: true, features: { images: 'verified', files: 'verified', abort: 'verified', nativeCompact: window.__compactVerified ? 'verified' : 'unsupported', queue: window.__queueVerified ? 'verified' : 'unsupported', steer: window.__steerVerified ? 'verified' : 'unsupported' } }],
            rows: [{ id: 'lap-cx-1', kind: 'Codex', title: '笔记本核心算法', workspace: 'app', projectId: 'pid-lap-a', rootId: 'root-lap-a', time: now - 1000, direct: true }]
          },
          off: {
            pairId: 'pair_off',
            harnesses: [{ id: 'Codex', name: 'Codex', short: 'CX', color: '#1D4ED8', bg: '#EFF6FF', supportsModels: true, supportsEffort: true, features: { images: 'verified', files: 'verified', abort: 'verified' } }],
            rows: [{ id: 'off-cx-1', kind: 'Codex', title: '办公机规范核查', workspace: 'app', projectId: 'pid-off-a', rootId: 'root-off-a', time: now - 1500, direct: true }]
          }
        };
        const cfg = byHost[p.host] || byHost.lap;
        return reply({
          version: '0.12.0', apiVersion: 2, pairId: cfg.pairId, transport: 'easytier', latencyMs: 12,
          control: true, approve: true, upload: true, compose: true, streaming: true,
          features: { tasks: true, interactions: true, uploads: true, workspaceFiles: true, easytier: true, messageSearch: true, gitDiff: true, fileStat: true, pdfPreview: true, audioPreview: true, docxPreview: true, generation: 'g-' + p.host },
          harnesses: cfg.harnesses, rows: cfg.rows, fail: []
        });
      }
      if (cmd === 'searchMessages') {
        window.__searchCalls.push(p);
        // Simulate slow office PC timing out on keyword '相似锚点关键词' while laptop responds fast!
        if (p.host === 'off' && p.query === '相似锚点关键词') {
          return reply({ ok: true, query: p.query, hits: [{ threadId: 'off-cx-1', kind: 'Codex', title: '迟到污染结果', messageId: 'm-late', role: 'assistant', time: now, snippet: 'STALE_POLLUTION', matchStart: 0, matchEnd: 5 }], hasMore: false, coverage: 'complete', scannedSessions: 1 }, 900);
        }
        // Simulate stale old keyword arriving slowly after user switches to new keyword
        if (p.query === '旧关键词') {
          return reply({ ok: true, query: p.query, hits: [{ threadId: 'lap-cx-1', kind: 'Codex', title: '旧词会话', messageId: 'm-old-kw', role: 'assistant', time: now, snippet: 'STALE_OLD_KEYWORD_HIT', matchStart: 0, matchEnd: 5 }], hasMore: false, coverage: 'complete', scannedSessions: 1 }, 300);
        }
        if (p.query === '新关键词') {
          return reply({ ok: true, query: p.query, hits: [{ threadId: 'lap-cx-1', kind: 'Codex', title: '笔记本核心算法', messageId: 'm-150', role: 'assistant', time: now, snippet: 'FRESH_NEW_KEYWORD_HIT', matchStart: 0, matchEnd: 5, revision: 'rev-150' }], hasMore: false, coverage: 'complete', scannedSessions: 1 }, 20);
        }
        if (p.query === '绝对不存在的词') {
          return reply({ ok: true, query: p.query, hits: [], hasMore: false, coverage: 'complete', scannedSessions: 1 }, 10);
        }
        if (p.host === 'lap' && p.query === '相似锚点关键词') {
          return reply({
            ok: true, query: p.query,
            hits: [
              { threadId: 'lap-cx-1', kind: 'Codex', title: '笔记本核心算法', workspace: 'app', projectId: 'pid-lap-a', rootId: 'root-lap-a', messageId: 'm-150', role: 'assistant', time: now - 1000, messageIndex: 149, totalMessages: 150, snippet: '相似锚点关键词 第150条最新结论', matchStart: 0, matchEnd: 7, partialHistory: false, canLoadContext: true, revision: 'rev-150' },
              { threadId: 'lap-cx-1', kind: 'Codex', title: '笔记本核心算法', workspace: 'app', projectId: 'pid-lap-a', rootId: 'root-lap-a', messageId: 'm-1', role: 'user', time: now - 90000, messageIndex: 0, totalMessages: 150, snippet: '相似锚点关键词 第1条远古消息', matchStart: 0, matchEnd: 7, partialHistory: false, canLoadContext: true, revision: 'rev-150' },
              { threadId: 'lap-cx-1', kind: 'Codex', title: '笔记本核心算法', workspace: 'app', projectId: 'pid-lap-a', rootId: 'root-lap-a', messageId: 'm-missing', role: 'assistant', time: now - 50000, messageIndex: 49, totalMessages: 150, snippet: '相似锚点关键词 已失联片段', matchStart: 0, matchEnd: 7, partialHistory: true, canLoadContext: false, revision: 'rev-150' }
            ],
            hasMore: false, coverage: 'complete', scannedSessions: 1, totalAuthorizedSessions: 1
          }, 20);
        }
        return reply({ ok: true, query: p.query, hits: [], hasMore: false, coverage: 'complete', scannedSessions: 1 }, 10);
      }
      if (cmd === 'history') {
        const msgs = recent100.slice();
        for (let k = 1; k <= window.__extraMsgCount; k++) {
          msgs.push({ id: 'm-new-' + k, role: 'assistant', text: '新到达的实时消息 #' + k });
        }
        if (window.__appendFailedUserMsg) {
          msgs.push({ id: 'm-user-fail-1', role: 'user', text: window.__appendFailedUserMsg, time: now + 10 });
        }
        return reply({
          kind: 'Codex', title: '笔记本核心算法', workspace: 'app', projectId: 'pid-lap-a', rootId: 'root-lap-a',
          direct: true, control: true, approve: true, upload: true, busy: !!window.__busyChat,
          activeTurn: window.__busyChat ? window.__activeTurn : null,
          sessionInfo: { model: 'gpt-5', effort: 'high', elapsedMs: 12400, contextTokens: null, contextWindow: null, costUsd: null },
          revision: 'rev-150-' + window.__extraMsgCount + (window.__appendFailedUserMsg ? '-f' : ''), partial: true, messages: msgs
        });
      }
      if (cmd === 'historyContext') {
        window.__contextCalls.push(p);
        if (p.messageId === 'm-1') {
          return reply({
            ok: true, found: true, threadId: p.id, messageId: 'm-1', anchorIndex: 0, windowStart: 0, windowEnd: 3, totalMessages: 150,
            hasOlder: false, hasNewer: true, partial: false, revision: 'rev-150',
            messages: [
              { id: 'm-1', role: 'user', text: '相似锚点关键词 第1条远古消息' },
              { id: 'm-2', role: 'assistant', text: '第2条回复上下文' },
              { id: 'm-3', role: 'user', text: '第3条追问上下文' }
            ]
          });
        }
        return reply({ ok: true, found: false, threadId: p.id, messageId: p.messageId, partial: true, reason: 'partial_history', messages: [] });
      }
      if (cmd === 'options') {
        if (p.part === 'models') return reply({ models: [{ id: 'gpt-5', name: 'GPT-5', levels: ['high'], defaultLevel: 'high', default: true }] });
        return reply({ projects: [{ id: 'pid-lap-a', name: 'app', rootId: 'root-lap-a' }] });
      }
      if (cmd === 'tasksSnapshot') {
        return reply({
          generation: 'g-' + p.host, cursor: 1, tasks: [],
          interactions: [{ interactionId: 'int-exp-1', taskId: 'tsk-1', threadId: 'lap-cx-1', kind: 'Codex', type: 'approval', status: 'expired', version: 2, expiresAt: now - 5000 }],
          externalBusy: []
        });
      }
      if (cmd === 'compact') {
        window.__compactCalls++;
        if (!window.__compactVerified) return reply({ error: 'unsupported' });
        return reply({ ok: true, threadId: p.id, beforeTokens: 12000, afterTokens: 3200, summary: '已压缩 73%' }, window.__delayCompactMs || 0);
      }
      if (cmd === 'queueEnqueue') {
        window.__enqueueCalls.push(p);
        if (!window.__queueVerified) return reply({ error: 'unsupported' });
        return reply({ ok: true, item: { queueItemId: 'qi-ui-' + window.__enqueueCalls.length, threadId: p.id, status: 'queued', instanceId: 'inst-1', turnId: 'turn-1' } });
      }
      if (cmd === 'queueCancel') {
        return reply({ ok: window.__cancelOutcome !== 'verify', outcome: window.__cancelOutcome, item: { queueItemId: p.queueItemId, status: window.__cancelOutcome } });
      }
      if (cmd === 'queueStatus') {
        if (p.id && !p.queueItemId && !p.clientRequestId) {
          return reply({ ok: true, items: window.__hydratedQueueItems || [] });
        }
        return reply({ ok: true, found: true, item: { queueItemId: p.queueItemId || 'qi-promoted-1', clientRequestId: p.clientRequestId || 'cid-1', status: window.__statusOutcome, text: '已恢复排队项' } });
      }
      if (cmd === 'steerTurn') {
        if (window.__steerOutcome !== 'ok') return reply({ error: window.__steerOutcome });
        return reply({ ok: true, steered: true });
      }
      if (cmd === 'filesRoots') {
        return reply({ roots: [{ id: 'root-lap-a', name: 'app', projectIds: ['pid-lap-a'] }], control: true, upload: true });
      }
      if (cmd === 'filesList') {
        return reply({
          rootId: p.rootId, rootName: 'app', path: '', hasParent: false, parentPath: '',
          entries: [
            { name: 'app.js', relPath: 'app.js', isDir: false, size: 120, mtimeMs: now, ext: '.js', kind: 'text' },
            { name: 'report.pdf', relPath: 'report.pdf', isDir: false, size: 1024, mtimeMs: now, ext: '.pdf', kind: 'pdf' },
            { name: 'bad.docx', relPath: 'bad.docx', isDir: false, size: 512, mtimeMs: now, ext: '.docx', kind: 'docx' },
            { name: 'voice.wav', relPath: 'voice.wav', isDir: false, size: 64, mtimeMs: now, ext: '.wav', kind: 'audio' },
            { name: 'evil.html', relPath: 'evil.html', isDir: false, size: 200, mtimeMs: now, ext: '.html', kind: 'html' }
          ]
        });
      }
      if (cmd === 'filesRead') {
        if (p.path === 'evil.html') {
          return reply({
            rootId: p.rootId, name: 'evil.html', relPath: 'evil.html', ext: '.html', kind: 'html', size: 200, mtimeMs: now,
            content: '<h1>Safe Title</h1><a href="https://evil.example/phish">ext</a><img src="https://evil.example/track.png"><script>alert(1)</script>'
          });
        }
        return reply({ rootId: p.rootId, name: p.path, relPath: p.path, ext: '.js', kind: 'text', size: 120, mtimeMs: now, content: 'console.log(1)' });
      }
      if (cmd === 'filesStat') {
        window.__fileStatCalls++;
        return reply({ ok: true, name: p.path, relPath: p.path, size: 1024, mtimeMs: now, fileVersion: window.__pdfFileVer });
      }
      if (cmd === 'filesPreview') {
        if (p.format === 'pdf') {
          const pg = p.page || 1;
          return reply({
            ok: true, format: 'pdf', name: 'report.pdf', relPath: p.path, page: pg, totalPages: 2,
            text: pg === 1 ? 'PDF 第一页总览内容' : window.__pdfPage2Text,
            hasText: true, pageTruncated: false, size: 1024, mtimeMs: now, fileVersion: window.__pdfFileVer
          });
        }
        if (p.format === 'docx') {
          return reply({ ok: false, format: 'docx', error: 'corruptFile', message: 'DOCX 压缩结构损坏或缺少 word/document.xml' });
        }
        if (p.format === 'audio') {
          // Minimal valid 44-byte silent WAV base64
          const wavB64 = 'UklGRiwAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQgAAACAgICAgICA';
          return reply({
            ok: true, format: 'audio', name: 'voice.wav', relPath: p.path, mimeType: 'audio/wav',
            offset: 0, nextOffset: 52, eof: true, totalSize: 52, mtimeMs: now, fileVersion: '52:1',
            base64Chunk: wavB64
          });
        }
        return reply({ ok: false, error: 'unsupportedFile' });
      }
      if (cmd === 'filesGitSummary') {
        if (!window.__gitIsRepo) return reply({ ok: true, available: true, isRepo: false, reason: 'not_git_repo', observedAt: now, files: [] });
        return reply({
          ok: true, available: true, isRepo: true, branch: 'main', baselineSha: 'abcdef1234567890', baselineShort: 'abcdef1',
          observedAt: now, attribution: 'workspace', attributionLabel: '工作区改动', truncated: false,
          files: [
            { relPath: 'src/app.js', status: 'modified', staged: false, unstaged: true, isBinary: false, additions: 2, deletions: 1, size: 120, mtimeMs: now, fileVersion: window.__gitFileVer },
            { relPath: 'assets/logo.png', status: 'added', staged: true, unstaged: false, isBinary: true, additions: 0, deletions: 0, size: 4096, mtimeMs: now, fileVersion: '4096:1' }
          ]
        });
      }
      if (cmd === 'filesGitDiff') {
        if (p.path === 'assets/logo.png') {
          return reply({ ok: true, available: true, isRepo: true, relPath: p.path, status: 'added', branch: 'main', baselineShort: 'abcdef1', observedAt: now, fileVersion: '4096:1', isBinary: true, truncated: false, hunks: [] });
        }
        return reply({
          ok: true, available: true, isRepo: true, relPath: p.path, status: 'modified', staged: false, unstaged: true, branch: 'main', baselineShort: 'abcdef1',
          observedAt: now, fileVersion: window.__gitFileVer, isBinary: false, truncated: false,
          hunks: [{
            index: 0, header: '@@ -1,2 +1,3 @@', oldStart: 1, oldLines: 2, newStart: 1, newLines: 3,
            lines: [
              { type: 'ctx', oldNo: 1, newNo: 1, text: 'const a = 1;' },
              { type: 'del', oldNo: 2, newNo: null, text: 'const b = 2;' },
              { type: 'add', oldNo: null, newNo: 2, text: 'const b = 42;' }
            ],
            raw: '@@ -1,2 +1,3 @@\\n const a = 1;\\n-const b = 2;\\n+const b = 42;'
          }]
        });
      }
      if (cmd === 'send') {
        window.__sends = window.__sends || [];
        window.__sends.push(p);
        if (window.__failNextSendWith404) {
          window.__appendFailedUserMsg = p.text;
          return reply({ ok: true, runId: 'run-fail-404' });
        }
        return reply({ ok: true, runId: 'run-1' });
      }
      if (cmd === 'stream') {
        if (p.runId === 'run-fail-404') {
          setTimeout(() => {
            window.streamData && window.streamData(id, JSON.stringify({
              type: 'error',
              error: 'model',
              detail: '[not-enough-retry] provider returned error: 404: {"code":"model_not_found"}'
            }));
          }, 30);
          return;
        }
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
    page.route('https://app.agenthub.invalid/**', handle_route)


def test_c1_message_search_ui():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={'width': 412, 'height': 915})
        page.add_init_script(MOCK_0120)
        mount_routes(page)
        page.goto('https://app.agenthub.invalid/index.html', wait_until='networkidle')
        page.wait_for_selector('#threads .threadCard')

        # 1. Toggle 「搜消息」 mode (default scope = laptop only!)
        page.click('#msgSearchModeBtn')
        page.wait_for_selector('#msgSearchScopeBar:not([hidden])')
        chips = page.locator('#msgSearchScopeBar .msgScopeChip')
        assert chips.count() == 3, f'Expected 3 device chips, got {chips.count()}'
        assert chips.nth(0).get_attribute('aria-pressed') == 'true', 'Laptop should be selected by default'
        assert chips.nth(1).get_attribute('aria-pressed') == 'false', 'Office should not be selected by default'

        # 2. Explicitly enable Office (slow/timeout) and GPU-box (offline) too
        chips.nth(1).click()
        chips.nth(2).click()
        page.fill('#search', '相似锚点关键词')
        page.wait_for_selector('[data-hit-msg-id="m-1"]')
        # Wait past office timeout (450ms) and even past late response (900ms) -> laptop stays intact, office timed out cleanly, GPU offline!
        page.wait_for_timeout(1050)
        off_text = page.locator('[data-search-host="off"]').inner_text()
        gpu_text = page.locator('[data-search-host="gpu"]').inner_text()
        assert '超时' in off_text and 'STALE_POLLUTION' not in off_text, f'Office timeout/stale check failed: {off_text}'
        assert '离线' in gpu_text, f'GPU offline distinction failed: {gpu_text}'

        # 3. Stale-keyword guard: type old keyword then quickly switch to new keyword -> old late reply MUST NOT pollute!
        page.fill('#search', '旧关键词')
        page.wait_for_timeout(260)
        page.fill('#search', '新关键词')
        page.wait_for_selector('#msgSearchResults:has-text("FRESH_NEW_KEYWORD_HIT")')
        page.wait_for_timeout(400)
        res_txt = page.locator('#msgSearchResults').inner_text()
        assert 'FRESH_NEW_KEYWORD_HIT' in res_txt and 'STALE_OLD_KEYWORD_HIT' not in res_txt, f'Stale keyword polluted UI: {res_txt}'

        # 4. True zero-hits display
        page.fill('#search', '绝对不存在的词')
        page.wait_for_selector('#msgSearchResults:has-text("未找到匹配消息")')

        # 5. Locate hit #1 (outside last 100) -> on-demand historyContext loads m-1 and shows context banner!
        page.fill('#search', '相似锚点关键词')
        page.wait_for_selector('[data-hit-msg-id="m-1"]')
        page.locator('[data-hit-msg-id="m-1"] button:has-text("定位")').click()
        page.wait_for_selector('#contextJumpBanner:not([hidden])')
        banner_txt = page.locator('#contextJumpBanner').inner_text()
        assert '第 1 / 150 条' in banner_txt, f'Expected context banner position, got: {banner_txt}'
        assert page.locator('[data-msg-id="m-1"]').count() == 1, 'Expected m-1 rendered from historyContext!'

        # 6. Incoming new message while in context view -> unread counter updates WITHOUT yanking back to latest!
        page.evaluate('window.__extraMsgCount = 2')
        page.click('#chatMoreBtn')
        page.locator('#sheetBody .sheetOption', has_text='刷新对话').click()
        page.wait_for_timeout(120)
        assert page.locator('[data-msg-id="m-1"]').count() == 1, 'Context view should stay anchored until user clicks return!'
        unread_txt = page.locator('#scrollUnreadBadge').inner_text()
        assert '条新消息' in unread_txt, f'Expected unread new message counter, got: {unread_txt}'
        page.click('#contextJumpReturnBtn')
        page.wait_for_selector('[data-msg-id="m-new-2"]')
        assert page.locator('#contextJumpBanner').is_hidden(), 'Context banner should hide after returning to latest'

        # 7. Failed locate (m-missing) -> preserves snippet in banner, NEVER jumps to identical-text m-150!
        page.click('#menuBtn')
        page.wait_for_selector('[data-hit-msg-id="m-missing"]')
        page.locator('[data-hit-msg-id="m-missing"] button:has-text("定位")').click()
        page.wait_for_selector('#contextJumpBanner:not([hidden])')
        fb_txt = page.locator('#contextJumpBanner').inner_text()
        assert '暂无法定位原位置' in fb_txt and '已失联片段' in fb_txt, f'Expected locate fallback snippet banner, got: {fb_txt}'
        assert page.locator('[data-msg-id="m-150"].msgLocatePulse').count() == 0, 'Must NEVER jump to identical-text m-150!'

        # 8. Quote directly from search result hit (B3+B1 integration):
        # Because session received 2 new messages (rev-150-2 !== hit rev-150), B1 version-drift gate blocks send until verified!
        page.click('#menuBtn')
        page.wait_for_selector('[data-hit-msg-id="m-1"]')
        page.locator('[data-hit-msg-id="m-1"] button:has-text("引用")').click()
        page.wait_for_selector('#quoteTray .quoteChip.warn')
        tray_txt = page.locator('#quoteTray').inner_text()
        assert '笔记本核心算法' in tray_txt, f'Quote chip must show source session title, got: {tray_txt}'
        page.fill('#message', '请复核这条远古结论')
        assert page.locator('#send').is_disabled(), 'Send must stay disabled while search-hit quote revision drifted from live session'
        # User inspects and confirms snapshot via B1 sheet -> send unlocks and delivers exact excerpt!
        page.locator('#quoteTray .quoteChip.warn button:has-text("核对")').click()
        page.wait_for_selector('button:has-text("核对并保留原快照")')
        page.click('button:has-text("核对并保留原快照")')
        page.wait_for_timeout(80)
        assert not page.locator('#send').is_disabled(), 'Send must unlock after confirming quote snapshot'
        page.click('#send')
        page.wait_for_timeout(120)
        sends = page.evaluate('window.__sends || []')
        assert len(sends) == 1, f'Expected 1 send with search-hit quote, got {len(sends)}'
        assert '第1条远古消息' in sends[0]['text'] and '请复核这条远古结论' in sends[0]['text'], f'Unexpected send text: {sends[0]["text"]}'

        browser.close()
    print('ui_v0120 C1 passed!')


def test_c2_git_diff_ui():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={'width': 412, 'height': 915})
        page.add_init_script(MOCK_0120)
        mount_routes(page)
        page.goto('https://app.agenthub.invalid/index.html', wait_until='networkidle')
        page.wait_for_selector('#threads .threadCard')
        # Open chat first so we can test quoting a Git diff hunk directly into composer!
        page.click('#threads .threadCard')
        page.wait_for_selector('#messages .msgWrap')

        # Open Files tab via chatFilesBtn -> switch to 「改动」
        page.click('#chatMoreBtn')
        page.locator('#sheetBody .sheetOption', has_text='浏览工作区文件').click()
        page.wait_for_selector('#fileTabChanges')
        page.click('#fileTabChanges')
        page.wait_for_selector('[data-git-rel-path="src/app.js"]')
        meta_txt = page.locator('#gitMetaBar').inner_text()
        assert '工作区改动' in meta_txt and 'abcdef1' in meta_txt, f'Expected honest workspace attribution + baseline, got: {meta_txt}'

        # Open binary file -> verify binary notice
        page.click('[data-git-rel-path="assets/logo.png"]')
        page.wait_for_selector('#fileViewer:not([hidden])')
        # The shell opens before filesGitDiff resolves. Require actual rendered content.
        page.locator('#fileViewerBody .emptyState', has_text='二进制改动').wait_for(state='visible', timeout=5000)
        assert '二进制改动' in page.locator('#fileViewerBody').inner_text()
        page.click('#fileViewerBack')

        # Open modified text file -> quote diff hunk via B1!
        page.click('#chatMoreBtn')
        page.locator('#sheetBody .sheetOption', has_text='浏览工作区文件').click()
        page.wait_for_selector('[data-git-rel-path="src/app.js"]')
        page.click('[data-git-rel-path="src/app.js"]')
        page.wait_for_selector('.gitDiffHunk button:has-text("引用此差异段")')
        assert 'const b = 42;' in page.locator('#fileViewerBody').inner_text()
        page.locator('.gitDiffHunk button:has-text("引用此差异段")').click()
        page.wait_for_selector('#quoteTray:not([hidden])')
        assert 'src/app.js' in page.locator('#quoteTray').inner_text()

        # Simulate file updating on disk -> refresh Git summary -> B1 version-drift gate blocks silent send!
        page.evaluate('window.__gitFileVer = "128:1700000099000"')
        page.click('#chatMoreBtn')
        page.locator('#sheetBody .sheetOption', has_text='浏览工作区文件').click()
        page.wait_for_selector('#fileRefreshBtn')
        page.click('#fileRefreshBtn')
        page.wait_for_timeout(120)
        page.click('#drawerClose')
        page.wait_for_selector('#quoteTray .quoteChip.warn')
        page.fill('#message', '请看这段改动')
        assert page.locator('#send').is_disabled(), 'Send must be blocked after quoted diff file changed on disk!'

        # Non-Git repo degrades gracefully while normal file browse still works!
        page.evaluate('window.__gitIsRepo = false')
        page.click('#chatMoreBtn')
        page.locator('#sheetBody .sheetOption', has_text='浏览工作区文件').click()
        page.click('#fileRefreshBtn')
        page.wait_for_selector('#gitFileList:has-text("不是 Git 仓库")')
        page.click('#gitFileList button:has-text("返回文件浏览")')
        page.wait_for_selector('#fileList .fileRow')

        browser.close()
    print('ui_v0120 C2 passed!')


def test_c3_file_preview_and_refresh_ui():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={'width': 412, 'height': 915})
        page.add_init_script(MOCK_0120)
        mount_routes(page)
        page.goto('https://app.agenthub.invalid/index.html', wait_until='networkidle')
        page.wait_for_selector('#threads .threadCard')
        page.click('#threads .threadCard')
        page.wait_for_selector('#messages .msgWrap')
        page.fill('#message', '保留未发送草稿文本')

        # 1. Open evil.html -> Chinese buttons (源码 / 预览), external href/img/script stripped!
        page.click('#chatMoreBtn')
        page.locator('#sheetBody .sheetOption', has_text='浏览工作区文件').click()
        page.wait_for_selector('.fileRow:has-text("evil.html")')
        page.locator('.fileRow:has-text("evil.html")').click()
        page.wait_for_selector('#fileViewer:not([hidden]) iframe.htmlPreviewFrame')
        assert page.locator('#fileModeSource').inner_text().strip() == '源码'
        assert page.locator('#fileModePreview').inner_text().strip() == '预览'
        srcdoc = page.locator('iframe.htmlPreviewFrame').get_attribute('srcdoc') or ''
        assert 'evil.example' not in srcdoc and '<script' not in srcdoc, f'Malicious external link/script leaked: {srcdoc}'
        page.click('#fileViewerBack')

        # 2. Corrupt DOCX shows explicit error
        page.click('#chatMoreBtn')
        page.locator('#sheetBody .sheetOption', has_text='浏览工作区文件').click()
        page.locator('.fileRow:has-text("bad.docx")').click()
        page.wait_for_selector('#fileViewerBody:has-text("DOCX 压缩结构损坏")')
        page.click('#fileViewerBack')

        # 3. Audio preview loads bounded chunk into <audio controls> with seekable media element
        page.click('#chatMoreBtn')
        page.locator('#sheetBody .sheetOption', has_text='浏览工作区文件').click()
        page.locator('.fileRow:has-text("voice.wav")').click()
        page.wait_for_selector('audio.audioPlayerEl')
        aud_src = page.locator('audio.audioPlayerEl').get_attribute('src') or ''
        assert aud_src.startswith('blob:'), f'Expected local blob URL for audio, got {aud_src}'
        page.click('#fileViewerBack')

        # 4. PDF preview: page 1 -> page 2 -> zoom 125% -> file updates on PC -> prompt appears -> refresh preserves page 2 & zoom 125% & draft!
        page.click('#chatMoreBtn')
        page.locator('#sheetBody .sheetOption', has_text='浏览工作区文件').click()
        page.locator('.fileRow:has-text("report.pdf")').click()
        page.wait_for_selector('.pdfPageSheet:has-text("PDF 第一页总览内容")')
        page.locator('.pdfToolbar button:has-text("下一页")').click()
        page.wait_for_selector('.pdfPageSheet:has-text("PDF 第二页原始正文内容")')
        page.locator('.pdfToolbar button[aria-label="放大"]').click()
        assert '125%' in page.locator('.pdfZoomLabel').inner_text()

        # File updated on PC -> foreground poll detects & prompts
        page.evaluate('() => { window.__pdfFileVer = "2048:2"; window.__pdfPage2Text = "PDF 第二页更新后的内容"; }')
        page.wait_for_selector('#fileRefreshPrompt:not([hidden])')
        page.click('#fileRefreshNowBtn')
        page.wait_for_selector('.pdfPageSheet:has-text("PDF 第二页更新后的内容")')
        assert '第 2 / 2 页' in page.locator('.pdfPageLabel').inner_text(), 'Manual refresh must preserve PDF page!'
        assert '125%' in page.locator('.pdfZoomLabel').inner_text(), 'Manual refresh must preserve PDF zoom!'

        # 5. Backgrounding (foreground(false)) MUST stop file version polling immediately!
        page.evaluate('window.foreground(false)')
        calls_after_bg = page.evaluate('window.__fileStatCalls')
        page.wait_for_timeout(320)
        assert page.evaluate('window.__fileStatCalls') == calls_after_bg, 'File version polling must STOP when backgrounded!'

        # Close viewer -> draft preserved untouched!
        page.evaluate('window.foreground(true)')
        page.click('#fileViewerBack')
        calls_after_close = page.evaluate('window.__fileStatCalls')
        page.wait_for_timeout(300)
        assert page.evaluate('window.__fileStatCalls') == calls_after_close, 'File version polling must STOP after closing viewer!'
        assert page.locator('#message').input_value() == '保留未发送草稿文本', 'Preview & refresh must never lose chat draft!'

        browser.close()
    print('ui_v0120 C3 passed!')


def test_c4_session_info_compact_and_notifications_ui():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={'width': 412, 'height': 915})
        page.add_init_script(MOCK_0120)
        mount_routes(page)
        page.goto('https://app.agenthub.invalid/index.html', wait_until='networkidle')
        page.wait_for_selector('#threads .threadCard')
        page.click('#threads .threadCard')
        page.wait_for_selector('#chatMoreBtn:not([hidden])')

        # 1. Session inspector: unavailable cost & context MUST show 「未知」, NEVER $0 or 0!
        page.click('#chatMoreBtn')
        page.locator('#sheetBody .sheetOption', has_text='会话信息与上下文').click()
        page.wait_for_selector('#sheetVeil:not([hidden]) .infoMetricGrid')
        sheet_txt = page.locator('#sheetBody').inner_text()
        assert 'gpt-5' in sheet_txt and '未知' in sheet_txt, f'Expected model + 未知, got: {sheet_txt}'
        assert '$0' not in sheet_txt, f'Must NEVER display $0 for unknown cost: {sheet_txt}'
        assert '暂未验证原生压缩' in sheet_txt and page.locator('#sheetBody button:has-text("压缩当前会话上下文")').count() == 0
        page.keyboard.press('Escape')
        page.evaluate('closeSheet()')

        # 2. Enable verified nativeCompact -> 2-step confirmation + locks writes while in progress!
        page.evaluate('() => { window.__compactVerified = true; window.__delayCompactMs = 260; }')
        page.click('#menuBtn')
        page.click('#reload')
        page.wait_for_timeout(120)
        page.click('#drawerClose')
        page.fill('#message', '压缩期间禁止发送')
        page.click('#chatMoreBtn')
        page.locator('#sheetBody .sheetOption', has_text='会话信息与上下文').click()
        page.wait_for_selector('#sheetBody button:has-text("压缩当前会话上下文")')
        page.click('#sheetBody button:has-text("压缩当前会话上下文")')
        page.wait_for_selector('#veil:not([hidden]) #confirm')
        page.click('#confirm')
        page.wait_for_timeout(60)
        assert page.locator('#send').is_disabled(), 'Send must be locked while native compaction is in progress!'
        page.wait_for_timeout(280)
        assert page.evaluate('window.__compactCalls') == 1

        # 3. Expired approval notification -> opens read-only outcome sheet ONLY (zero approve/decline buttons!)
        page.evaluate('window.openDeepLink(JSON.stringify({ host: "lap", interactionId: "int-exp-1", threadId: "lap-cx-1" }))')
        page.wait_for_selector('#sheetVeil:not([hidden])')
        exp_txt = page.locator('#sheetBody').inner_text()
        assert '已过期' in exp_txt and page.locator('#sheetBody .allowOnceBtn').count() == 0, f'Expired approval must be read-only: {exp_txt}'
        page.evaluate('closeSheet()')

        # 4. Stale/unpaired notification -> routes to devices page with zero message leakage!
        page.evaluate('window.openDeepLink(JSON.stringify({ tab: "devices", staleNotification: true }))')
        page.wait_for_selector('#devices:not([hidden])')

        browser.close()
    print('ui_v0120 C4 passed!')


def test_c5_queue_and_x3_x4_ui():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={'width': 412, 'height': 915})
        page.add_init_script(MOCK_0120)
        mount_routes(page)
        page.goto('https://app.agenthub.invalid/index.html', wait_until='networkidle')
        page.wait_for_selector('#threads .threadCard')

        # Make session busy with unverified queue/steer first -> ONLY 「暂存追问」 enabled!
        page.evaluate('() => { window.__busyChat = true; }')
        page.click('#threads .threadCard')
        page.wait_for_selector('#followUpBar:not([hidden])')
        assert page.locator('[data-followup-mode="draft"]').is_enabled()
        assert page.locator('[data-followup-mode="queue"]').count()==0, 'Unverified queue MUST stay closed!'
        assert page.locator('[data-followup-mode="steer"]').count()==0, 'Unverified steer MUST stay closed!'

        # Enable verified queue & steer -> refresh capabilities
        page.evaluate('() => { window.__queueVerified = true; window.__steerVerified = true; }')
        page.click('#menuBtn')
        page.click('#reload')
        page.wait_for_timeout(120)
        page.click('#drawerClose')
        page.click('#chatMoreBtn')
        page.locator('#sheetBody .sheetOption', has_text='刷新对话').click()
        page.wait_for_timeout(120)
        assert page.locator('[data-followup-mode="queue"]').is_enabled()
        assert page.locator('[data-followup-mode="steer"]').is_enabled()

        # 1. Enqueue native follow-up -> appears in #nativeQueueList
        page.click('[data-followup-mode="queue"]')
        page.fill('#message', '下一轮请做端到端回归')
        page.click('#nativeQueueSubmitBtn')
        page.wait_for_selector('[data-queue-item-id="qi-ui-1"]')

        # 2. Cancel race returns 'verify' -> card shows 待核对 and disables duplicate cancel!
        page.locator('[data-queue-item-id="qi-ui-1"] button:has-text("取消排队")').click()
        page.wait_for_selector('[data-queue-item-id="qi-ui-1"].verify')
        assert page.locator('[data-queue-item-id="qi-ui-1"] button:has-text("取消排队")').count() == 0, 'verify state must disable duplicate cancel'
        assert page.locator('[data-queue-item-id="qi-ui-1"] button:has-text("核对状态")').count() == 1

        # 3. Turn capability toggle OFF while status is still unknown ('verify') -> existing item MUST STILL remain visible & reconcilable!
        page.evaluate('() => { window.__queueVerified = false; window.__statusOutcome = "verify"; }')
        page.click('#menuBtn')
        page.click('#reload')
        page.wait_for_timeout(120)
        page.click('#drawerClose')
        assert page.locator('[data-queue-item-id="qi-ui-1"]').is_visible(), 'Existing queue item must stay visible when capability turns off!'
        # Now target confirms execution -> clicking 核对状态 settles to 已执行!
        page.evaluate('() => { window.__statusOutcome = "executed"; }')
        page.locator('[data-queue-item-id="qi-ui-1"] button:has-text("核对状态")').click()
        page.wait_for_selector('[data-queue-item-id="qi-ui-1"]:has-text("已执行")')

        # 4. Steer current turn rejected with turn_changed -> returns text cleanly to local draft (zero extra enqueue!)
        page.evaluate('() => { window.__steerOutcome = "turn_changed"; }')
        page.click('[data-followup-mode="steer"]')
        page.fill('#message', '补充当前轮内容保留草稿')
        page.click('#nativeSteerSubmitBtn')
        page.wait_for_timeout(120)
        assert page.locator('#message').input_value() == '补充当前轮内容保留草稿', 'Rejected steer must preserve text in local draft!'
        assert len(page.evaluate('window.__enqueueCalls')) == 1, 'Rejected steer must NEVER convert to next-turn enqueue!'

        # 5. G5 H3 regression: reopening session hydrates server-persisted native queue items even when capability toggle is OFF!
        page.evaluate('() => { window.__hydratedQueueItems = [{ queueItemId: "qi-hydrated-1", clientRequestId: "cid-hyd-1", threadId: "lap-cx-1", kind: "Codex", status: "verify", text: "重启后仍可见的排队项" }]; }')
        page.click('#menuBtn')
        page.click('#threads .threadCard')
        page.wait_for_selector('[data-queue-item-id="qi-hydrated-1"]')
        assert '重启后仍可见的排队项' in page.locator('[data-queue-item-id="qi-hydrated-1"]').inner_text()

        browser.close()
    print('ui_v0120 C5 + X4 + G5 UI passed!')


def test_v0121_failed_after_accepted_visibility():
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={'width': 412, 'height': 915})
        page.add_init_script(MOCK_0120)
        mount_routes(page)
        page.goto('https://app.agenthub.invalid/index.html', wait_until='networkidle')
        page.wait_for_selector('#threads .threadCard')
        page.click('#threads .threadCard')
        page.wait_for_selector('#messages .msgWrap')

        # 1. Exact Xiaomi 15 bug repro: send accepted -> user msg written to history -> provider fails with 404 model_not_found!
        page.evaluate('() => { window.__failNextSendWith404 = true; }')
        page.fill('#message', '再查下看？')
        page.click('#send')
        page.wait_for_selector('.subCard.failed')
        card_txt = page.locator('.subCard.failed').inner_text()
        assert '执行失败（模型不可用）' in card_txt, f'Expected failed status label, got: {card_txt}'
        assert 'model_not_found' in card_txt, f'Expected 404 model_not_found detail in card, got: {card_txt}'
        assert page.locator('.subCard.accepted').count() == 0, 'Failed run must NOT remain green accepted!'
        # Must NOT duplicate user bubble when history already persisted the user message!
        user_bubbles_with_text = page.locator('#messages .userBubble', has_text='再查下看？').count()
        assert user_bubbles_with_text == 1, f'Expected 1 user bubble without duplication, got {user_bubbles_with_text}'
        assert page.locator('.subCard.failed button:has-text("切换模型")').count() == 1
        assert page.locator('.subCard.failed button:has-text("作为新消息重试")').count() == 1

        # 2. Dismissing removes the failed card cleanly
        page.locator('.subCard.failed button:has-text("移除")').click()
        page.wait_for_timeout(80)
        assert page.locator('.subCard.failed').count() == 0

        # 3. Mobile slide-over drawer #searchRow buttons must NEVER overflow past #home right edge!
        page.click('#menuBtn')
        page.wait_for_selector('body.drawerOpen #searchRow')
        page.wait_for_timeout(160)
        drawer = page.locator('#home').bounding_box()
        assert not page.evaluate("() => document.getElementById('home').scrollWidth > document.getElementById('home').clientWidth + 1"), 'Drawer horizontal overflow!'
        for sel in ['#search', '#msgSearchModeBtn', '#groupModeBtn', '#viewFilterBtn', '#railModeBtn']:
            bb = page.locator(sel).bounding_box()
            assert bb is not None and bb['x'] + bb['width'] <= drawer['x'] + drawer['width'] + 1, f'{sel} overflowed drawer right edge: {bb} vs {drawer}'

        browser.close()
    print('ui_v0120 v0.12.1 failed-after-accepted visibility passed!')


if __name__ == '__main__':
    test_c1_message_search_ui()
    test_c2_git_diff_ui()
    test_c3_file_preview_and_refresh_ui()
    test_c4_session_info_compact_and_notifications_ui()
    test_c5_queue_and_x3_x4_ui()
    test_v0121_failed_after_accepted_visibility()
