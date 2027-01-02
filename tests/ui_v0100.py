"""Playwright E2E UI suite for AgentHub v0.10.0:
1. Mobile Markdown 6-column Chinese table: crisp single-line headers, horizontal scroll inside .tableWrap, zero vertical 1-char stacking, zero page overflow
2. Pi attachment unlock (actualModel: '*') for BOTH images and documents (MD/JSON/PDF/Office)
3. Workspace File Browser ('文件' tab + chat header folder shortcut) & In-App Document Viewer:
   - Markdown Preview + Source toggle + '@' quote into active chat composer
   - HTML sandboxed Preview (<iframe sandbox=""> with <script> / onerror stripped) + Source toggle
   - Direct file upload into current workspace folder
   - Desktop split-pane file viewer keeping left sidebar visible
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / 'android' / 'assets'
SHOT_DIR = Path(os.environ.get('AGENTHUB_SHOT_DIR', '')) if os.environ.get('AGENTHUB_SHOT_DIR') else None

MOCK_BRIDGE = """
(() => {
  const now = Date.now();
  const filesByDir = {
    '': [
      { name: 'docs', relPath: 'docs', isDir: true, size: 0, mtimeMs: now, ext: '', kind: 'dir' },
      { name: '目录说明.md', relPath: '目录说明.md', isDir: false, size: 1840, mtimeMs: now, ext: '.md', kind: 'markdown' },
      { name: 'report.html', relPath: 'report.html', isDir: false, size: 920, mtimeMs: now, ext: '.html', kind: 'html' },
      { name: 'statusline-command.py', relPath: 'statusline-command.py', isDir: false, size: 420, mtimeMs: now, ext: '.py', kind: 'text' }
    ],
    'docs': [
      { name: 'design.md', relPath: 'docs/design.md', isDir: false, size: 640, mtimeMs: now, ext: '.md', kind: 'markdown' }
    ]
  };
  const fileContents = {
    '目录说明.md': {
      kind: 'markdown', name: '目录说明.md', relPath: '目录说明.md', size: 1840, truncated: false,
      content: '# D 盘目录说明\\n\\n> 整理日期：2026-12-18（本轮只做移动归档与分类）\\n\\n## 先看这里（常用入口）\\n\\n| 目录 | 用途 | 备注 |\\n| --- | --- | --- |\\n| `工作/` | 工作项目、报告、评审、代码仓库 | 核心活跃 |\\n| `视频制作/` | 视频项目，按主题分目录 | 含索引 |\\n| `downloads/` | 浏览器下载目录，已按类型归档 | 自动整理 |'
    },
    'report.html': {
      kind: 'html', name: 'report.html', relPath: 'report.html', size: 920, truncated: false,
      content: '<html><head><style>@import url("https://evil.example/a.css");</style></head><body><h1 style="background:url(https://evil.example/bg.png)">防洪评价简报</h1><p>安全渲染测试</p><template><script>window.__pwn=3</script></template><svg><use href="#loop"/></svg><script>window.__pwn=1;alert(1)</script><img src="https://evil.example/x.png" onerror="window.__pwn=2"></body></html>'
    },
    'statusline-command.py': {
      kind: 'text', name: 'statusline-command.py', relPath: 'statusline-command.py', size: 420, truncated: false,
      content: 'def render_status():\\n    return "AgentHub v0.10.0 OK"\\n'
    }
  };

  window.__uploadedToWorkspace = [];
  window.__cancelledUploads = [];
  window.__clearedPicked = [];
  window.__copied = [];

  window.Hub = {
    invoke(id, cmd, raw) {
      const p = JSON.parse(raw || '{}');
      const reply = (obj) => setTimeout(() => window.reply && window.reply(id, JSON.stringify(obj)), 0);
      if (cmd === 'appInfo') return reply({ versionName: '0.10.0', versionCode: 36, canInstall: true, notifGranted: true });
      if (cmd === 'getPrefs') return reply({ theme: 'light', sessions: {}, watchedCollabs: {}, persistDraftsEncrypted: false, inboxGroupMode: 'project' });
      if (cmd === 'setPrefs' || cmd === 'setActiveChat' || cmd === 'syncWatchedCollabs') return reply({ ok: true });
      if (cmd === 'clearPicked') { window.__clearedPicked.push(p.localId || ''); return reply({ ok: true }); }
      if (cmd === 'cancelUpload') { window.__cancelledUploads.push(p); return reply({ ok: true }); }
      if (cmd === 'copy') { window.__copied.push(p.text || ''); return reply({ ok: true }); }
      if (cmd === 'watchState') return reply({ watching: false, notifGranted: true, batteryUnrestricted: true });
      if (cmd === 'listNativeUploads') return reply({ uploads: [] });
      if (cmd === 'getPendingOps') return reply({ ops: [] });
      if (cmd === 'devices') return reply({
        devices: [
          { host: 'office', name: '办公机', ip: 'P2P · et_office', mode: 'easytier', etState: 'connected' }
        ]
      });
      if (cmd === 'list') return reply({
        version: '0.10.0', apiVersion: 2, pairId: 'p1', transport: 'easytier', latencyMs: 16,
        control: true, approve: true, upload: true, compose: true, streaming: true,
        features: { tasks: true, interactions: true, uploads: true, workspaceFiles: true, easytier: true, generation: 'g1' },
        harnesses: [
          {
            id: 'Pi', name: 'Pi', short: 'Pi', color: '#047857', bg: '#ECFDF5', desc: 'Pi Web 实时流',
            supportsModels: true, supportsEffort: true,
            features: {
              approvals: 'verified', userInput: 'verified', images: 'verified', files: 'verified', abort: 'verified',
              details: {
                images: { status: 'verified', actualModel: '*', model: '*', source: 'auto-live-pi' },
                files: { status: 'verified', actualModel: '*', model: '*', source: 'auto-live-pi' }
              }
            }
          }
        ],
        rows: [
          { id: 't-pi', kind: 'Pi', title: '查下 landocshare 最近半个月活跃记录', workspace: 'repositories', projectId: 'proj-repo', rootId: 'root-repo', time: now - 15000, direct: true }
        ],
        fail: []
      });
      if (cmd === 'history') return reply({
        kind: 'Pi', title: '查下 landocshare 最近半个月活跃记录', workspace: 'repositories', rootId: 'root-repo',
        direct: true, control: true, approve: true, upload: true, busy: false, revision: 'rev-1',
        messages: [
          { role: 'user', text: '查下最近半个月活跃同事统计表' },
          {
            role: 'assistant',
            text: '统计结果如下：\\n\\n| 姓名 | 部门 | 首次使用（首次登录） | 最近活跃 | 当前版本（中心登记） | 备注 |\\n| --- | --- | --- | --- | --- | --- |\\n| 郑泽锋（你） | 防洪减灾所 | 11-30 07:58 | 12-28 14:12 | 1.3.8（办公机）/ 1.3.7 | 两台设备 |\\n| 石平平 | 河湖所 | 12-07 10:06 | 12-28 14:17 | **1.3.7** | 库在中心在线 |\\n| 李弦 | 防洪减灾所 | 12-07 11:03 | 12-28 14:18 | **1.3.7** | 库在中心在线 |'
          }
        ]
      });
      if (cmd === 'options') {
        if (p.part === 'models') return reply({ models: [{ id: 'anthropic::claude-sonnet-4', name: 'Claude Sonnet 4', levels: ['low', 'high'], default: true }] });
        return reply({ projects: [{ id: 'proj-repo', name: 'repositories', hint: 'D:' }] });
      }
      if (cmd === 'tasksSnapshot') return reply({ generation: 'g1', cursor: 1, tasks: [], interactions: [], externalBusy: [] });
      if (cmd === 'pickFiles') return reply({
        files: [{ localId: 'loc_md_1', name: 'notes.md', mime: 'text/markdown', size: 128, isImage: false, preview: '' }]
      });
      if (cmd === 'uploadAttachment') return reply({
        ok: true, uploadId: 'u_0100_1', sha256: 'a'.repeat(64), offset: 128, size: 128, expiresAt: now + 1800000
      });
      if (cmd === 'filesRoots') return reply({
        roots: [{ id: 'root-repo', name: 'repositories', hint: 'D:' }, { id: 'root-work', name: '工作', hint: 'D:' }],
        control: true, upload: true
      });
      if (cmd === 'filesList') {
        const entries = filesByDir[p.path || ''] || [];
        return reply({
          rootId: p.rootId, rootName: 'repositories', control: true, upload: true,
          path: p.path || '', parentPath: '', hasParent: !!(p.path), total: entries.length, truncated: false,
          entries
        });
      }
      if (cmd === 'filesRead') {
        const doc = fileContents[p.path];
        if (!doc) return reply({ error: 'missing' });
        return reply({ rootId: p.rootId, rootName: 'repositories', ...doc });
      }
      if (cmd === 'filesSaveUpload') {
        window.__uploadedToWorkspace.push(p);
        filesByDir[''].push({ name: p.filename, relPath: p.filename, isDir: false, size: 128, mtimeMs: now, ext: '.md', kind: 'markdown' });
        return reply({ ok: true, name: p.filename, relPath: p.filename, size: 128 });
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

def main():
    if SHOT_DIR:
        SHOT_DIR.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        try:
            ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
            p = ctx.new_page()
            errs = []
            p.on('pageerror', lambda e: errs.append(str(e)))
            p.add_init_script(MOCK_BRIDGE)
            mount_routes(p)
            p.goto('https://app.agenthub.invalid/index.html')
            p.wait_for_selector('.threadRow')

            # 1. Open Pi chat and verify crisp mobile Markdown table rendering!
            p.locator('.threadCard').first.click()
            p.wait_for_selector('.tableWrap table')
            p.wait_for_timeout(150)

            tbl_metrics = p.evaluate("""() => {
              const wrap = document.querySelector('.tableWrap');
              const ths = [...document.querySelectorAll('.tableWrap th')].map(th => ({
                text: th.textContent.trim(),
                h: th.getBoundingClientRect().height,
                w: th.getBoundingClientRect().width
              }));
              const appOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;
              return {
                wrapScrollW: wrap.scrollWidth,
                wrapClientW: wrap.clientWidth,
                scrollable: wrap.dataset.scrollable,
                ths,
                appOverflow
              };
            }""")
            assert not tbl_metrics['appOverflow'], f"Page must not horizontally overflow! {tbl_metrics}"
            assert tbl_metrics['wrapScrollW'] > tbl_metrics['wrapClientW'] + 20, f"6-col table must scroll horizontally: {tbl_metrics}"
            assert tbl_metrics['scrollable'] == '1', f"Scroll hint must activate on wide table: {tbl_metrics}"
            for th in tbl_metrics['ths']:
                assert th['h'] < 44, f"Table header '{th['text']}' wrapped vertically (h={th['h']}px)!"
            if SHOT_DIR:
                p.screenshot(path=str(SHOT_DIR / 'ui_v0100_1_mobile_table.png'))

            # 2. Tap #attachBtn on Pi chat — MUST open picker sheet with BOTH image & file options (NOT blocked toast!)
            p.click('#attachBtn')
            p.wait_for_selector('#sheetVeil:not([hidden])')
            sheet_text = p.locator('#sheetBody').inner_text()
            assert '选择截图 / 照片' in sheet_text, f"Pi image option missing: {sheet_text}"
            assert '选择文档 / 文件' in sheet_text, f"Pi document option missing: {sheet_text}"
            # Pick a markdown file & verify upload succeeds into attachment tray
            p.locator('#sheetBody .sheetOption').nth(1).click()
            p.wait_for_selector('#attTray .attChip')
            assert 'notes.md' in p.locator('#attTray').inner_text()

            # 3. Tap #chatMoreBtn -> '浏览工作区文件' opens slide-over drawer directly to '文件' tab!
            p.click('#chatMoreBtn')
            p.locator('#sheetBody .sheetOption', has_text='浏览工作区文件').click()
            p.wait_for_selector('body.drawerOpen #files:not([hidden])')
            p.wait_for_selector('.fileRow')
            p.wait_for_timeout(240)
            drawer_box = p.evaluate("() => document.getElementById('home').getBoundingClientRect().toJSON()")
            assert abs(drawer_box['left']) < 1, f"Slide-over drawer did not settle at left=0: {drawer_box}"
            file_list_text = p.locator('#fileList').inner_text()
            assert '目录说明.md' in file_list_text
            assert 'report.html' in file_list_text
            if SHOT_DIR:
                p.screenshot(path=str(SHOT_DIR / 'ui_v0100_2_files_drawer.png'))

            # 4. Upload file directly into current workspace directory & verify H3 native record cleanup!
            p.click('#fileUploadBtn')
            p.wait_for_timeout(150)
            up_list = p.evaluate('() => window.__uploadedToWorkspace')
            cancel_list = p.evaluate('() => window.__cancelledUploads')
            cleared_list = p.evaluate('() => window.__clearedPicked')
            assert len(up_list) == 1 and up_list[0]['filename'] == 'notes.md', f"Direct workspace upload failed: {up_list}"
            assert any(c.get('attId', '').startswith('wsup_') and c.get('uploadId') == '' for c in cancel_list), f"H3 native upload record not cleaned up: {cancel_list}"
            assert 'loc_md_1' in cleared_list, f"H3 picked file not cleared: {cleared_list}"

            # 5. Open 目录说明.md -> Preview mode renders headings & table; Source toggle shows raw MD; '@' quotes into chat!
            p.locator('.fileRow', has_text='目录说明.md').click()
            p.wait_for_selector('#fileViewer:not([hidden]) .fileViewerMd table')
            assert p.locator('#fileModePreview').evaluate('el => el.classList.contains("on")')
            if SHOT_DIR:
                p.screenshot(path=str(SHOT_DIR / 'ui_v0100_3_md_preview.png'))
            p.click('#fileModeSource')
            p.wait_for_selector('#fileViewerBody .fileSourcePre')
            assert '# D 盘目录说明' in p.locator('#fileViewerBody .fileSourcePre').inner_text()
            p.click('#fileViewerQuote')
            p.wait_for_selector('#fileViewer', state='hidden')
            assert '@目录说明.md' in p.locator('#message').input_value()

            # 6. Open report.html -> Sandboxed <iframe sandbox=""> with <script> & onerror stripped!
            p.click('#chatMoreBtn')
            p.locator('#sheetBody .sheetOption', has_text='浏览工作区文件').click()
            p.wait_for_selector('.fileRow')
            p.locator('.fileRow', has_text='report.html').click()
            p.wait_for_selector('#fileViewer:not([hidden]) iframe.htmlPreviewFrame')
            html_check = p.evaluate("""() => {
              const ifr = document.querySelector('iframe.htmlPreviewFrame');
              return {
                sandbox: ifr.getAttribute('sandbox'),
                srcdoc: ifr.getAttribute('srcdoc') || '',
                pwn: window.__pwn || 0
              };
            }""")
            assert html_check['sandbox'] == '', f"HTML preview iframe must have strict empty sandbox: {html_check}"
            assert '<script' not in html_check['srcdoc'].lower(), 'script tags must be stripped from srcdoc'
            assert '<template' not in html_check['srcdoc'].lower(), 'template tags must be stripped from srcdoc (M1)'
            assert '<svg' not in html_check['srcdoc'].lower(), 'svg tags must be stripped from srcdoc (M1)'
            assert '@import' not in html_check['srcdoc'].lower(), '@import style must be stripped from srcdoc (M1)'
            assert 'onerror' not in html_check['srcdoc'].lower(), 'event handlers must be stripped from srcdoc'
            assert 'evil.example' not in html_check['srcdoc'].lower(), 'external URLs must be stripped from srcdoc'
            assert '防洪评价简报' in html_check['srcdoc']
            assert html_check['pwn'] == 0
            if SHOT_DIR:
                p.screenshot(path=str(SHOT_DIR / 'ui_v0100_4_html_preview.png'))
            p.click('#fileViewerBack')
            p.wait_for_selector('#fileViewer', state='hidden')

            # 7. Desktop split-pane mode (1280x800): opening a file keeps left sidebar visible & renders viewer on right
            p.set_viewport_size({'width': 1280, 'height': 800})
            p.wait_for_timeout(120)
            p.click('#chatMoreBtn')
            p.locator('#sheetBody .sheetOption', has_text='浏览工作区文件').click()
            p.wait_for_selector('#files:not([hidden]) .fileRow')
            p.locator('.fileRow', has_text='目录说明.md').click()
            p.wait_for_selector('#fileViewer:not([hidden]) .fileViewerMd')
            split_box = p.evaluate("""() => ({
              homeW: document.getElementById('home').getBoundingClientRect().width,
              fvLeft: document.getElementById('fileViewer').getBoundingClientRect().left,
              fvW: document.getElementById('fileViewer').getBoundingClientRect().width
            })""")
            assert split_box['homeW'] >= 280 and split_box['fvLeft'] >= 280 and split_box['fvW'] >= 700, f"Desktop split fileViewer broken: {split_box}"
            if SHOT_DIR:
                p.screenshot(path=str(SHOT_DIR / 'ui_v0100_5_desktop_split_fileviewer.png'))

            assert not errs, f"Page errors: {errs}"
            print('UI v0.10.0 full E2E suite PASSED (crisp mobile tables, Pi attachments, workspace file browser, MD/HTML sandboxed viewer, @ quote, desktop split)')
        finally:
            browser.close()

if __name__ == '__main__':
    main()
