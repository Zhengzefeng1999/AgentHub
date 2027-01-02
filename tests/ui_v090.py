"""Playwright E2E UI suite for AgentHub v0.9.0:
- True Pi Web Unified Workspace UI Skeleton (zero bottom 3-tab bar, top segmented switcher)
- Default project-grouped tree with per-project '+' quick-new button
- Live attention strip inside sidebar (#sidebarLiveStrip) + responsive chat top bar (#menuBtn, #chatTasksPill, #chatPlusBtn)
- Mobile slide-over drawer over live chat (#sidebarBackdrop + body.drawerOpen) preserving draft
- pi-web-android single-column Computers card deck (#machines.machinesGrid) with EasyTier P2P ('P2P 直连') badge
- AH3- manual pairing flow + Desktop >=860px persistent sidebar split view
"""
import os, pathlib, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
ASSETS = ROOT / 'android' / 'assets'
SHOTS_DIR = os.environ.get('AGENTHUB_SHOTS_DIR', '').strip()


def route_assets(route):
    url = route.request.url
    for name, ctype in [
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
            route.fulfill(status=200, content_type=ctype, body=(ASSETS / name).read_bytes())
            return
    route.abort()


def make_mock_script(now_ms):
    return f"""
(() => {{
  const now = {now_ms};
  window.__pairedCodes = [];
  let devices = [
    {{ host: 'et:et_0123456789abcdef', name: '笔记本', ip: 'P2P · et_0123456789abcdef', mode: 'easytier', etState: 'connected' }},
    {{ host: 'cf:huboffice.example.com', name: '办公机', ip: 'huboffice.example.com', mode: 'tunnel' }},
    {{ host: '100.64.0.9', name: 'GPU-box', ip: '100.64.0.9', mode: 'tailscale' }}
  ];
  window.Hub = {{
    invoke(id, cmd, raw) {{
      const a = JSON.parse(raw || '{{}}');
      const reply = obj => setTimeout(() => window.reply(id, JSON.stringify(obj)), 0);
      if (cmd === 'appInfo') return reply({{ versionName: '0.9.0', versionCode: 35, canInstall: true, notifGranted: true }});
      if (cmd === 'getPrefs') return reply({{
        theme: 'light',
        persistDraftsEncrypted: false,
        sessions: {{ 'et:et_0123456789abcdef|t-pin': {{ pinned: true }} }}
      }});
      if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true, sdkInt: 35 }});
      if (cmd === 'devices') return reply({{ devices }});
      if (cmd === 'pair') {{
        window.__pairedCodes.push(a.value);
        if (String(a.value || '').startsWith('AH3-')) {{
          devices = [...devices, {{ host: 'et:et_fedcba9876543210', name: '家里台式机', ip: 'P2P · et_fedcba9876543210', mode: 'easytier', etState: 'connected' }}];
          return reply({{ devices }});
        }}
        return reply({{ error: 'invalidPair' }});
      }}
      if (cmd === 'list') {{
        if (a.host === 'et:et_0123456789abcdef') {{
          return reply({{
            version: '0.9.0', apiVersion: 2, pairId: 'p1', transport: 'easytier', latencyMs: 18,
            control: true, upload: true, approve: true, collab: true, artifacts: true,
            features: {{ diagnostics: true, easytier: true }},
            capabilities: ['Codex', 'Antigravity', 'Pi'],
            rows: [
              {{ id: 't-pin', kind: 'Antigravity', title: 'AgentHub v0.9.0 EasyTier 与 Pi Web 骨架重构', workspace: 'AgentHub', projectId: 'proj-ah', time: now - 25000, direct: true }},
              {{ id: 't-chat', kind: 'Pi', title: '无域名 P2P 打洞与证书指纹校验验证', workspace: 'AgentHub', projectId: 'proj-ah', time: now - 90000, direct: true, busy: true }},
              {{ id: 't-hydro', kind: 'Codex', title: '防洪评价断面糙率复核与水力学批算', workspace: '上鹰高速防洪评价', projectId: 'proj-hydro', time: now - 240000, direct: true }}
            ]
          }});
        }}
        if (a.host === 'cf:huboffice.example.com') {{
          return reply({{
            version: '0.9.0', apiVersion: 2, pairId: 'p2', transport: 'tunnel', latencyMs: 62,
            control: true, upload: true, approve: false, collab: true,
            features: {{ diagnostics: true }},
            capabilities: ['Codex', 'Pi'],
            rows: [
              {{ id: 't-off', kind: 'Pi', title: '院内规范库检索与引用校核', workspace: '上鹰高速防洪评价', projectId: 'proj-hydro', time: now - 360000, direct: true }}
            ]
          }});
        }}
        return reply({{
          version: '0.9.0', apiVersion: 2, pairId: 'p3', transport: 'tailscale', latencyMs: 34,
          control: true, upload: false, approve: false, collab: false,
          features: {{ diagnostics: true }},
          capabilities: ['Pi', 'DeepSeek'],
          rows: [
            {{ id: 't-gpu', kind: 'Pi', title: 'Blender 旋转镜头离线渲染与帧验收', workspace: '三维科普短片', projectId: 'proj-3d', time: now - 520000, direct: true }}
          ]
        }});
      }}
      if (cmd === 'options') {{
        if (a.part === 'projects') {{
          return reply({{ projects: [
            {{ id: 'proj-ah', name: 'AgentHub', hint: 'D:/工作/AgentHub' }},
            {{ id: 'proj-hydro', name: '上鹰高速防洪评价', hint: 'D:/项目/防洪' }}
          ] }});
        }}
        return reply({{ models: [{{ id: 'gemini-pro', name: 'Gemini Pro', default: true, levels: ['low', 'medium', 'high'], defaultLevel: 'medium' }}] }});
      }}
      if (cmd === 'history') {{
        return reply({{
          kind: 'Pi', title: '无域名 P2P 打洞与证书指纹校验验证', workspace: 'AgentHub', projectId: 'proj-ah',
          control: true, direct: true, revision: 'rev-1', busy: false,
          messages: [
            {{ role: 'user', text: '测试 EasyTier 无 TUN 打洞并验证 SHA-256 证书指纹。' }},
            {{
              role: 'assistant',
              thinking: '1. 检查 EasyTier no_tun 配置\\n2. 核对 10.177.170.1:43729 端口转发\\n3. 校验 TLS 证书指纹并运行全量测试通过。',
              tools: [
                {{ name: 'read_file', detail: 'desktop/easytier.mjs', durationMs: 120, ok: true }},
                {{ name: 'bash', detail: 'node --test tests/v090.test.mjs', durationMs: 2150, ok: true }}
              ],
              text: 'EasyTier P2P 直连链路已就绪：\\n\\n- **零 Cloudflare / 零域名**：通过内置 `easytier-core` 与 `libeasytier_android_jni.so` 自动打洞直连。\\n- **零 VPN 槽位**：全程 `no_tun = true`，不影响手机已有梯子。\\n- **严格防冒充**：转发通道内仍走 TLS 1.2+ 与 `et.crt` SHA-256 证书指纹钉扎。'
            }}
          ]
        }});
      }}
      if (cmd === 'tasksSnapshot') {{
        if (a.host === 'et:et_0123456789abcdef') {{
          return reply({{
            generation: 'g1', cursor: 5,
            tasks: [{{ taskId: 'tk-1', kind: 'Pi', title: '无域名 P2P 打洞与证书指纹校验验证', workspace: 'AgentHub', threadId: 't-chat', status: 'running', startedAt: now - 15000, updatedAt: now - 1000, latestAction: '正在运行端到端验证…' }}],
            pendingInteractions: [{{
              interactionId: 'int-1', taskId: 'tk-1', threadId: 't-chat', kind: 'Pi', type: 'approval', status: 'pending', version: 1,
              title: '确认发布 v0.9.0', expiresAt: now + 180000,
              summary: {{ allowMobileApprove: true, command: 'git tag v0.9.0', risk: '打标并部署' }}
            }}],
            verifyInteractions: [],
            interactionMeta: {{ complete: true, pendingComplete: true, verifyComplete: true }}
          }});
        }}
        return reply({{ generation: 'g2', cursor: 1, tasks: [], pendingInteractions: [], verifyInteractions: [], interactionMeta: {{ complete: true, pendingComplete: true, verifyComplete: true }} }});
      }}
      if (cmd === 'collabList') return reply({{ state: 'ok', items: [], total: 0, hasMore: false }});
      if (cmd === 'quota') return reply({{ updatedAt: now, pools: [] }});
      if (cmd === 'taskStream' || cmd === 'stream' || cmd === 'stopStream') return;
      return reply({{ ok: true }});
    }}
  }};
}})();
"""


def test_v090_unified_workspace():
    now_ms = int(time.time() * 1000)
    shots = pathlib.Path(SHOTS_DIR) if SHOTS_DIR else None
    if shots:
        shots.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        try:
            # 1. Mobile 390x844
            p = browser.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
            p.route('**/*', route_assets)
            p.add_init_script(make_mock_script(now_ms))
            p.goto('https://app.local/index.html')
            p.wait_for_selector('#threads .threadCard', timeout=4000)

            # Verify ZERO bottom tabBar & compact top .sidebarNav exists!
            assert p.locator('.tabBar').count() == 0, 'Old bottom .tabBar must be removed in v0.9.0!'
            assert p.locator('.sidebarNav').is_visible(), 'Top segmented .sidebarNav must be visible!'
            assert p.locator('#groupModeBtn').inner_text().strip() == '项目'
            assert p.locator('.projGroup').count() >= 2
            assert p.locator('.projNewBtn').count() >= 2, 'Per-project + quick-new buttons must render in project tree!'
            p.wait_for_selector('#sidebarLiveStrip:not([hidden])', timeout=3000)
            assert '待确认' in p.locator('#sidebarLiveText').inner_text()
            assert p.evaluate('document.documentElement.scrollWidth') == 390
            if shots:
                p.screenshot(path=str(shots / '01-mobile-project-tree.png'))

            # Clicking per-project '+' opens newForm pre-bound to that exact project!
            p.locator('.projGroup', has_text='上鹰高速防洪评价').locator('.projNewBtn').click()
            p.wait_for_selector('#newForm:not([hidden])', timeout=3000)
            p.wait_for_function("() => document.getElementById('projectName').textContent === '上鹰高速防洪评价'", timeout=3000)

            # Open slide-over drawer via #menuBtn (☰) on mobile -> preserves chat behind frosted backdrop!
            p.fill('#message', '保留的草稿内容')
            p.click('#menuBtn')
            p.wait_for_function("() => document.body.classList.contains('drawerOpen')", timeout=2000)
            assert p.locator('#sidebarBackdrop').is_visible()
            assert p.locator('#home').is_visible() and p.locator('#chat').is_visible()

            # Tap backdrop -> closes drawer & keeps draft intact!
            p.click('#sidebarBackdrop', position={'x': 370, 'y': 400})
            p.wait_for_function("() => !document.body.classList.contains('drawerOpen')", timeout=2000)
            assert p.input_value('#message') == '保留的草稿内容'

            # Open drawer & click an active chat -> verifies responsive top bar + #chatTasksPill + #chatPlusBtn!
            p.click('#menuBtn')
            p.locator('#threads .threadCard', has_text='无域名 P2P 打洞').click()
            p.wait_for_selector('#messages .userBubble', timeout=3000)
            assert not p.evaluate("() => document.body.classList.contains('drawerOpen')")
            header_h = p.evaluate("() => document.querySelector('.chatHeader').getBoundingClientRect().height")
            assert header_h <= 64, f'Chat header should stay single-row in v0.19+, got {header_h}'
            assert p.locator('#title').bounding_box()['width'] >= 170
            assert p.locator('#chatMoreBtn').is_visible()
            assert p.locator('#chatTasksPill').is_visible()
            assert p.locator('#chatPlusBtn').is_visible()
            assert p.evaluate('document.documentElement.scrollWidth') == 390
            if shots:
                p.screenshot(path=str(shots / '02-mobile-chat-topbar.png'))

            # Capture slide-over drawer over live chat (wait for 140ms slide-in transition to complete!)
            p.click('#menuBtn')
            p.wait_for_function("() => document.body.classList.contains('drawerOpen')", timeout=2000)
            p.wait_for_timeout(240)
            if shots:
                p.screenshot(path=str(shots / '03-mobile-drawer-open.png'))

            # Switch to Computers card deck (#devices) -> single-column grid + P2P 直连 / Cloudflare / Tailscale badges!
            p.click('#devicesBtn')
            p.wait_for_selector('#machines .deviceCard', timeout=3000)
            assert not p.evaluate("() => document.body.classList.contains('drawerOpen')")
            assert p.locator('#machines .deviceCard').count() == 3
            assert p.locator('#machines .modeBadge.et', has_text='EasyTier').count() == 1
            cols = p.evaluate("() => getComputedStyle(document.getElementById('machines')).gridTemplateColumns.split(' ').length")
            assert cols == 1, f'Expected single-column Computers card grid on 390px mobile, got {cols}'
            assert p.evaluate('document.documentElement.scrollWidth') == 390
            if shots:
                p.screenshot(path=str(shots / '04-mobile-computers-grid.png'))

            # Test AH3- EasyTier manual pairing flow
            p.click('#addDevice')
            p.wait_for_selector('#connect:not([hidden])', timeout=2000)
            p.click('#paste')
            p.fill('#paircode', 'AH3-mock-p2p-payload')
            p.click('#pair')
            p.wait_for_selector('#threads .threadCard', timeout=3000)
            assert p.evaluate("() => window.__pairedCodes[0] === 'AH3-mock-p2p-payload'")
            p.click('#devicesBtn')
            p.wait_for_function("() => document.querySelectorAll('#machines .deviceCard').length === 4", timeout=3000)

            # Dark mode chat screenshot
            p.click('#inboxBtn')
            p.locator('#threads .threadCard', has_text='无域名 P2P 打洞').click()
            p.wait_for_selector('#messages .userBubble', timeout=3000)
            p.evaluate("() => { prefs.theme = 'dark'; applyTheme(); }")
            p.wait_for_timeout(120)
            if shots:
                p.screenshot(path=str(shots / '05-mobile-chat-dark.png'))
            p.close()

            # 2. Desktop 1280x800 persistent Pi Web sidebar + workspace canvas!
            dp = browser.new_page(viewport={'width': 1280, 'height': 800})
            dp.route('**/*', route_assets)
            dp.add_init_script(make_mock_script(now_ms))
            dp.goto('https://app.local/index.html')
            dp.wait_for_selector('#threads .threadCard', timeout=4000)
            assert dp.evaluate("() => document.body.classList.contains('splitView')")
            assert dp.locator('.tabBar').count() == 0
            assert dp.locator('#splitNewBtn').is_visible()
            dp.locator('#threads .threadCard', has_text='无域名 P2P 打洞').click()
            dp.wait_for_selector('#messages .userBubble', timeout=3000)
            assert dp.locator('#home').is_visible() and dp.locator('#chat').is_visible()
            assert dp.locator('#menuBtn').is_hidden()
            assert dp.evaluate('document.documentElement.scrollWidth') == 1280
            if shots:
                dp.screenshot(path=str(shots / '06-desktop-split-workspace.png'))
            dp.close()
        finally:
            browser.close()
    print('UI v0.9.0 full E2E suite PASSED (Pi Web unified workspace, slide-over drawer, project + buttons, mobile Computers deck, AH3 EasyTier pairing)')


if __name__ == '__main__':
    test_v090_unified_workspace()
