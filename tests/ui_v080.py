"""Playwright E2E UI suite for AgentHub v0.8.0 (Pi Web monochrome UI, project grouping, collapsible process group, collapsible interaction pill, scroll-to-bottom, reconnect pill & wide split view)."""
import os
import pathlib
import sys
import time
from mimetypes import guess_type
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8')
ROOT = pathlib.Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'android' / 'assets'
SHOTS_DIR = os.environ.get('AGENTHUB_SHOTS_DIR', '').strip()


def route_assets(route):
    url = route.request.url
    if not url.startswith('https://app.local/'):
        return route.abort()
    rel = urlsplit(url).path.lstrip('/') or 'index.html'
    fp = ASSETS / rel
    if not fp.is_file():
        return route.abort()
    ct = (guess_type(rel)[0] or 'text/plain') + '; charset=utf-8'
    route.fulfill(status=200, content_type=ct, body=fp.read_bytes())


def make_mock_script(now_ms):
    return f"""
(() => {{
  const now = {now_ms};
  let savedPrefs = {{ theme: 'light', persistDraftsEncrypted: false, inboxGroupMode: 'time', sessions: {{ 'pc1|t-pin': {{ pinned: true }} }} }};
  window.__resolved = [];
  window.Hub = {{
    invoke(id, cmd, raw) {{
      const a = JSON.parse(raw || '{{}}');
      const reply = obj => setTimeout(() => window.reply(id, JSON.stringify(obj)), 0);
      if (cmd === 'appInfo') return reply({{ versionName: '0.8.0', versionCode: 34, canInstall: true, notifGranted: true }});
      if (cmd === 'getPrefs') return reply(savedPrefs);
      if (cmd === 'setPrefs') {{ savedPrefs = {{ ...savedPrefs, ...a }}; return reply({{ ok: true, writeGen: 1 }}); }}
      if (cmd === 'setTheme' || cmd === 'setActiveChat' || cmd === 'syncWatchedCollabs' || cmd === 'clearPendingOp') return reply({{ ok: true }});
      if (cmd === 'getPendingOps' || cmd === 'getUploads') return reply({{ items: [] }});
      if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true }});
      if (cmd === 'devices') return reply({{ devices: [
        {{ host: 'pc1', name: '笔记本', ip: 'hublenovo.example', mode: 'tunnel' }},
        {{ host: 'pc2', name: '办公机', ip: 'huboffice.example', mode: 'tunnel' }}
      ] }});
      if (cmd === 'list') {{
        if (a.host === 'pc2') {{
          return reply({{
            version: '0.8.0', apiVersion: 2, pairId: 'p2', control: true, upload: true, approve: true, collab: true,
            features: {{ tasks: true, piSelfTurnAbort: true }}, capabilities: ['Pi', 'Codex'], harnesses: [],
            rows: [
              {{ id: 't-off-1', kind: 'Pi', title: '防洪评价报告校核与脚本复算', workspace: '防洪评价', time: now - 120000, direct: true, busy: true }}
            ]
          }});
        }}
        return reply({{
          version: '0.8.0', apiVersion: 2, pairId: 'p1', control: true, upload: true, approve: true, collab: true,
          features: {{ tasks: true, piSelfTurnAbort: true }}, capabilities: ['Codex', 'Antigravity', 'Pi'], harnesses: [],
          rows: [
            {{ id: 't-pin', kind: 'Antigravity', title: 'AgentHub v0.8.0 Pi Web 风格改造', workspace: 'AgentHub', time: now - 30000, direct: true }},
            {{ id: 't-main', kind: 'Pi', title: '重构工具调用卡片与输入法兼容', workspace: 'AgentHub', time: now - 60000, direct: true }},
            {{ id: 't-other', kind: 'Codex', title: '清理本地缓存与编译配置', workspace: '工具脚本', time: now - 3600000, direct: true }}
          ]
        }});
      }}
      if (cmd === 'tasksSnapshot') {{
        if (a.host === 'pc2') {{
          return reply({{
            generation: 'g2', cursor: 2, permissions: {{ control: true, approve: true, collab: true }},
            tasks: [
              {{ taskId: 'tk-run', kind: 'Pi', threadId: 't-off-1', title: '防洪评价报告校核与脚本复算', workspace: '防洪评价', status: 'running', latestAction: 'bash python verify_pier.py --strict', startedAt: now - 18000, updatedAt: now - 1000 }}
            ],
            interactions: []
          }});
        }}
        return reply({{
          generation: 'g1', cursor: 5, permissions: {{ control: true, approve: true, collab: true }},
          tasks: [
            {{ taskId: 'tk-wait', kind: 'Codex', threadId: 't-main', title: '重构工具调用卡片与输入法兼容', workspace: 'AgentHub', status: 'waiting_input', latestAction: '等待你确认分组方案', startedAt: now - 40000, updatedAt: now - 2000 }},
            {{ taskId: 'tk-ver', kind: 'Pi', threadId: 't-pin', title: '检查左移门禁脚本输出', workspace: 'AgentHub', status: 'verify', latestAction: '服务曾重启，请核对结果', startedAt: now - 120000, updatedAt: now - 60000 }}
          ],
          interactions: [
            {{
              interactionId: 'int-q1', taskId: 'tk-wait', threadId: 't-main', kind: 'Pi', type: 'user_input',
              status: 'pending', version: 1, title: '确认界面分组默认值', expiresAt: now + 90000,
              summary: {{
                cwd: 'AgentHub',
                questions: [{{ id: 'q1', header: '布局偏好', question: '请选择默认会话列表视图或补充说明', isOther: true, options: [{{ label: '按时间流', description: '默认按最近活跃排序' }}, {{ label: '按项目分组', description: '按工作区折叠分组' }}] }}]
              }}
            }}
          ]
        }});
      }}
      if (cmd === 'history') {{
        return reply({{
          kind: 'Pi', title: '重构工具调用卡片与输入法兼容', control: true, approve: true, upload: true, direct: true,
          workspace: 'AgentHub', revision: 'rev-1',
          messages: [
            {{ role: 'user', text: '把 Pi Web 的工具折叠、中性配色和弹窗收起一起做进来，顺便确认测试全部通过。' }},
            {{
              role: 'assistant',
              thinking: '先核对 style.css 色彩变量\\n再检查 21 套 Playwright 回归用例的选择器约束',
              tools: [
                {{ name: 'read_file', detail: 'android/assets/style.css', ok: true, durationMs: 120 }},
                {{ name: 'read_file', detail: 'android/assets/hub.js', ok: true, durationMs: 180 }},
                {{ name: 'edit_file', detail: 'android/assets/style.css (+420/-390)', ok: true, durationMs: 310 }},
                {{ name: 'bash', detail: 'python tests/ui.py', ok: true, durationMs: 2450 }},
                {{ name: 'bash', detail: 'node --test tests/*.test.mjs', ok: true, durationMs: 4120 }}
              ],
              text: '已完成核心改造，关键点如下：\\n\\n```css\\n:root {{\\n  --canvas: #FFFFFF;\\n  --bg-panel: #F5F5F5;\\n  --accent: #245BCE;\\n}}\\n```\\n\\n- 采用中性单色画布与 1px 细线层级\\n- 多步已完成工具自动折叠为单行摘要\\n- 审批与提问弹窗支持一键收起到顶部' + '\\n\\n' + Array.from({{ length: 18 }}, (_, i) => `第 ${{i + 1}} 段：验证长对话滚动与悬浮回到底部按钮的可见性逻辑。`).join('\\n\\n')
            }}
          ]
        }});
      }}
      if (cmd === 'resolveInteraction') {{ window.__resolved.push(a); return reply({{ ok: true }}); }}
      if (cmd === 'options') {{
        if (a.part === 'models') return reply({{ models: [{{ id: 'm1', name: 'DeepSeek Flash', levels: ['low', 'medium', 'high'], defaultLevel: 'medium', default: true }}] }});
        return reply({{ projects: [{{ id: 'p1', name: 'AgentHub' }}] }});
      }}
      if (cmd === 'taskStream' || cmd === 'stream') return;
      return reply({{ ok: true }});
    }}
  }};
}})();
"""


def test_v080_pi_web_overhaul():
    now_ms = int(time.time() * 1000)
    shots = pathlib.Path(SHOTS_DIR) if SHOTS_DIR else None
    if shots:
        shots.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        try:
            # --- 1. Mobile 390x844: Time stream -> Project grouping toggle, Chat Pi Web UI, Collapsible Interaction Pill, Scroll-to-bottom ---
            p = browser.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
            p.route('**/*', route_assets)
            p.add_init_script(make_mock_script(now_ms))
            p.goto('https://app.local/index.html')
            p.wait_for_selector('#threads .threadCard', timeout=4000)
            assert p.evaluate('document.documentElement.scrollWidth') == 390

            # Default mode is Time stream ('时间')
            p.click('#compactExpandBtn')
            assert p.locator('#groupModeBtn').inner_text().strip() == '时间'
            assert p.locator('.projGroup').count() == 0
            if shots:
                p.screenshot(path=str(shots / '01-mobile-inbox-time.png'))

            # Toggle to Project grouping ('项目') -> Pinned section + collapsible workspace groups!
            p.click('#groupModeBtn')
            p.wait_for_selector('.projGroup', timeout=3000)
            assert p.locator('#groupModeBtn').inner_text().strip() == '项目'
            assert p.locator('.pinnedSectionLabel').count() == 1
            assert p.locator('.projGroup').count() >= 2
            if shots:
                p.screenshot(path=str(shots / '02-mobile-inbox-projects.png'))

            # Collapse a project group and expand again
            first_group = p.locator('.projGroup').first
            first_group.locator('.projGroupHead').click()
            assert 'collapsed' in (first_group.get_attribute('class') or '')
            first_group.locator('.projGroupHead').click()
            assert 'collapsed' not in (first_group.get_attribute('class') or '')

            # Switch to Tasks tab -> verify compact high-density cards & zero overflow
            p.click('#tasksBtn')
            p.wait_for_selector('#taskList .taskCard.urgent', timeout=3000)
            assert p.evaluate('document.documentElement.scrollWidth') == 390
            if shots:
                p.screenshot(path=str(shots / '03-mobile-tasks.png'))

            # Open chat with 5 completed tools + thinking preview + long markdown + pending question
            p.click('#inboxBtn')
            p.locator('.threadCard', has_text='重构工具调用卡片').click()
            p.wait_for_selector('#messages .toolGroupWrap.collapsed', timeout=3000)

            # Thinking block shows 1-line preview when collapsed
            preview_txt = p.locator('.thinkBox .thinkPreview').inner_text().strip()
            assert '21 套 Playwright' in preview_txt, f'Missing thinking 1-line preview: {preview_txt!r}'

            # Multi-tool process group (>=4 completed tools) starts collapsed, expands cleanly on click
            assert p.locator('.toolGroupToggle').inner_text().startswith('已执行 5 步工具调用')
            assert not p.locator('.toolGroupWrap .toolCard').first.is_visible()
            p.locator('.toolGroupToggle').click()
            assert p.locator('.toolGroupWrap .toolCard').first.is_visible()
            assert p.locator('.toolGroupWrap .toolCard').count() == 5

            # Scroll up -> floating #scrollBottomBtn appears; click scrolls smoothly to bottom
            p.evaluate("() => { const m = document.getElementById('messages'); m.scrollTop = 0; m.dispatchEvent(new Event('scroll')); }")
            p.locator('#scrollBottomBtn').wait_for(state='visible', timeout=2000)
            if shots:
                p.screenshot(path=str(shots / '04-mobile-chat-light.png'))
            p.click('#scrollBottomBtn')
            p.wait_for_function("() => { const m = document.getElementById('messages'); return (m.scrollHeight - m.scrollTop - m.clientHeight) < 80; }", timeout=3000)

            # Open pending question sheet, type partial answer, COLLAPSE to top floating pill, then EXPAND & verify draft preserved!
            p.locator('#chatPendingBtn').click()
            p.wait_for_selector('#sheetBody .qInput', timeout=3000)
            p.fill('#sheetBody .qInput', '自定义补充回答')
            p.locator('#sheetAction', has_text='收起').click()
            p.locator('#sheetVeil').wait_for(state='hidden', timeout=2000)
            p.locator('#collapsedInterBar').wait_for(state='visible', timeout=2000)

            # Switch to Dark mode to verify neutral #1A1A1A dark palette + collapsed pill
            p.evaluate("() => { prefs.theme = 'dark'; applyTheme(); }")
            p.wait_for_timeout(120)
            assert p.evaluate("() => getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim().toUpperCase()") == '#1A1A1A'
            if shots:
                p.screenshot(path=str(shots / '05-mobile-chat-dark-pill.png'))

            # Expand collapsed interaction -> typed draft MUST be restored & old sheetState timer disposed!
            p.click('#collapsedInterBtn')
            p.wait_for_selector('#sheetBody .qInput', timeout=2000)
            assert p.input_value('#sheetBody .qInput') == '自定义补充回答', 'Collapsed interaction lost partial answer!'
            p.locator('#sheetBody .allowOnceBtn').click()
            p.wait_for_function("() => window.__resolved.length === 1 && window.__resolved[0].answers.q1[0] === '自定义补充回答'", timeout=3000)
            assert p.locator('#collapsedInterBar').is_hidden()

            # Native Android keyboardChanged hook toggles data-keyboard-open cleanly & is NOT clobbered by visualViewport resize!
            p.evaluate("() => { window.keyboardChanged(true); window.visualViewport && window.visualViewport.dispatchEvent(new Event('resize')); }")
            assert p.evaluate("() => document.documentElement.dataset.keyboardOpen") == '1'
            p.evaluate("() => window.keyboardChanged(false)")
            assert p.evaluate("() => document.documentElement.dataset.keyboardOpen") == '0'

            # Reconnect pill check + dark-mode contrast token check
            p.evaluate("() => { showNetPill('reconnecting', '正在重连 笔记本…'); }")
            p.locator('#netPill').wait_for(state='visible', timeout=2000)
            p.evaluate("() => { showNetPill('ok', '笔记本 已恢复连接'); }")
            assert 'ok' in (p.locator('#netPill').get_attribute('class') or '')
            assert p.evaluate("() => getComputedStyle(document.documentElement).getPropertyValue('--ok-contrast').trim().toUpperCase()") == '#062814'
            p.close()
            print('  [PASS] v0.8.0 Mobile: project grouping, 1-line thinking preview, 5-tool process collapse, scroll-to-bottom, collapsible interaction pill, keyboardChanged & neutral dark theme')

            # --- 2. Desktop 1280x800: True Pi Web 2-pane split view (#home sidebar + #chat right pane simultaneously visible!) ---
            dpage = browser.new_page(viewport={'width': 1280, 'height': 800})
            dpage.route('**/*', route_assets)
            dpage.add_init_script(make_mock_script(now_ms))
            dpage.goto('https://app.local/index.html')
            dpage.wait_for_selector('#threads .threadCard', timeout=4000)
            assert dpage.evaluate("() => document.body.classList.contains('splitView')"), 'Desktop >=960px did not enter splitView!'
            assert dpage.locator('#home').is_visible() and dpage.locator('#splitEmpty').is_visible()
            assert dpage.evaluate('document.documentElement.scrollWidth') == 1280

            # Click a thread -> BOTH #home sidebar (with .activeRow!) AND #chat right pane are visible side-by-side!
            dpage.locator('.threadCard', has_text='重构工具调用卡片').click()
            dpage.wait_for_selector('#messages .userBubble', timeout=3000)
            assert dpage.locator('#home').is_visible() and dpage.locator('#chat').is_visible()
            assert dpage.locator('#splitEmpty').is_hidden()
            assert dpage.locator('#threads .threadRow.activeRow').count() == 1
            assert dpage.locator('#chat .back').is_hidden(), 'Redundant back chevron should be hidden in desktop split view'
            assert dpage.evaluate('document.documentElement.scrollWidth') == 1280
            if shots:
                dpage.screenshot(path=str(shots / '06-desktop-split-light.png'))

            # Switch left sidebar to Tasks tab while keeping right chat open -> Tasks sidebar MUST stay live!
            dpage.click('#tasksBtn')
            dpage.wait_for_selector('#taskList .taskCard.urgent', timeout=3000)
            dpage.locator('#taskList .taskCard button', has_text='打开原会话').first.click()
            dpage.wait_for_selector('#chat:not([hidden])', timeout=3000)
            assert dpage.evaluate("() => isTasksVisible() === true"), 'Tasks sidebar must remain tracked as visible while chatting in split view!'
            dpage.close()
            print('  [PASS] v0.8.0 Desktop 1280x800: true 2-pane split view with activeRow, live tasks sidebar & zero overflow')

        finally:
            browser.close()
    print('UI v0.8.0 full E2E suite PASSED (Pi Web palette, project grouping, process collapse, thinking preview, scroll pill, collapsible approval, desktop split)')


if __name__ == '__main__':
    test_v080_pi_web_overhaul()
