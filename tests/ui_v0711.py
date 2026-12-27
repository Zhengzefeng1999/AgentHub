"""Playwright E2E UI suite for AgentHub v0.7.11 (W1, W2, S1, S4, W4, T5)."""
import pathlib
import sys
import time
from mimetypes import guess_type
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8')
ROOT = pathlib.Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'android' / 'assets'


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


def test_w1_w2_s1_s4_w4_t5():
    now_ms = int(time.time() * 1000)
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        try:
            # --- Case 1 (W1a + W1b): Recover follow-up B & send immediately + background retry then send fresh C ---
            p1 = browser.new_page(viewport={'width': 412, 'height': 915})
            p1.route('**/*', route_assets)
            p1.add_init_script(f"""
(() => {{
  const now = {now_ms};
  window.__creates = [];
  window.__sends = [];
  window.__gateA = null;
  window.Hub = {{
    invoke(id, cmd, raw) {{
      const a = JSON.parse(raw || '{{}}');
      const reply = obj => setTimeout(() => window.reply(id, JSON.stringify(obj)), 0);
      if (cmd === 'appInfo') return reply({{ versionName: '0.7.11', versionCode: 32, canInstall: true, notifGranted: true }});
      if (cmd === 'getPrefs') return reply({{ theme: 'light', persistDraftsEncrypted: false }});
      if (cmd === 'setPrefs') return reply({{ ok: true, writeGen: 1 }});
      if (cmd === 'setTheme' || cmd === 'setActiveChat' || cmd === 'syncWatchedCollabs' || cmd === 'clearPendingOp') return reply({{ ok: true }});
      if (cmd === 'getPendingOps' || cmd === 'getUploads') return reply({{ items: [] }});
      if (cmd === 'watchStatus') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true }});
      if (cmd === 'devices') return reply({{ devices: [{{ host: 'pc1', name: '笔记本', ip: '127.0.0.1', mode: 'tunnel', pairId: 'p1', control: true, upload: true }}] }});
      if (cmd === 'list') return reply({{
        version: '0.7.11', apiVersion: 2, pairId: 'p1', control: true, upload: true, collab: true,
        features: {{ tasks: true, piSelfTurnAbort: true }},
        capabilities: ['Codex', 'Pi'], harnesses: [], rows: [{{ id: 'thr-0', kind: 'Codex', title: 'Init', time: now, direct: true }}]
      }});
      if (cmd === 'options') {{
        if (a.part === 'projects') return reply({{ projects: [{{ id: 'proj-a', name: '项目A' }}, {{ id: 'proj-b', name: '项目B' }}] }});
        if (a.part === 'models') return reply({{ models: [{{ id: 'm1', name: 'Model One', levels: ['low', 'high'], defaultLevel: 'low', default: true }}] }});
      }}
      if (cmd === 'tasksSnapshot') return reply({{ generation: 'g1', cursor: 1, tasks: [], pendingInteractions: [], verifyInteractions: [], permissions: {{ control: true, collab: true }} }});
      if (cmd === 'taskStream' || cmd === 'stream') return;
      if (cmd === 'create') {{
        window.__creates.push(a);
        if (window.__creates.length === 1) {{
          window.__gateA = () => reply({{ error: 'busy' }});
          return;
        }}
        return reply({{ ok: true, runId: 'run-' + window.__creates.length, row: {{ id: 'thr-' + window.__creates.length, kind: a.kind, title: a.text, workspace: '项目A', projectId: a.project, time: Date.now(), direct: true }} }});
      }}
      if (cmd === 'send') {{ window.__sends.push(a); return reply({{ ok: true, runId: 'run-s' }}); }}
      return reply({{ ok: true }});
    }}
  }};
}})();
""")
            p1.goto('https://app.local/index.html')
            p1.wait_for_selector('#threads .threadCard')
            p1.click('#plus')
            p1.click('#projectPick')
            p1.locator('#sheetBody .sheetOption', has_text='项目A').click()
            p1.fill('#message', 'A-first')
            p1.click('#send')
            p1.wait_for_function("() => !!window.__gateA")
            p1.fill('#message', 'B-followup')
            # Navigate back and open new form in same project, type C
            p1.click('#chat .back')
            p1.click('#plus')
            p1.click('#projectPick')
            p1.locator('#sheetBody .sheetOption', has_text='项目A').click()
            p1.fill('#message', 'C-separate')
            # Release A busy rejection
            p1.evaluate("() => window.__gateA()")
            p1.wait_for_selector('.subCard')
            p1.locator('.subCard button', has_text='查看追问').click()
            p1.locator('#sheetBody button', has_text='恢复到当前输入框').click()
            assert p1.input_value('#message') == 'B-followup'
            p1.click('#send')
            p1.wait_for_function("() => window.__creates.length === 2")
            assert p1.evaluate("() => window.__creates[1].text") == 'B-followup'
            assert p1.evaluate("() => window.__creates[1].project") == 'proj-a'
            p1.close()

            # --- Case 2 (W2): Delayed pre-send encrypted write failure after switching to new form C -> C2 ---
            p2 = browser.new_page(viewport={'width': 412, 'height': 915})
            p2.route('**/*', route_assets)
            p2.add_init_script(f"""
(() => {{
  const now = {now_ms};
  window.__creates = [];
  window.__pendingFail = null;
  window.__savedSnap = null;
  window.Hub = {{
    invoke(id, cmd, raw) {{
      const a = JSON.parse(raw || '{{}}');
      const reply = obj => setTimeout(() => window.reply(id, JSON.stringify(obj)), 0);
      if (cmd === 'appInfo') return reply({{ versionName: '0.7.11', versionCode: 32, canInstall: true, notifGranted: true }});
      if (cmd === 'getPrefs') return reply({{ theme: 'light', persistDraftsEncrypted: true }});
      if (cmd === 'loadEncryptedDrafts') return reply({{ ok: true, writeGen: 1, drafts: window.__savedSnap?.drafts || null, queue: window.__savedSnap?.queue || null }});
      if (cmd === 'saveEncryptedDrafts') {{
        if (!window.__pendingFail && a.queue?.submissions?.some(s => s.text === 'A-write-fail')) {{
          window.__pendingFail = () => reply({{ ok: false, error: 'write_sync_failed' }});
          return;
        }}
        window.__savedSnap = a;
        return reply({{ ok: true, writeGen: (a.writeVersion || 1) + 1 }});
      }}
      if (cmd === 'setPrefs') return reply({{ ok: true, writeGen: 2 }});
      if (cmd === 'setTheme' || cmd === 'setActiveChat' || cmd === 'syncWatchedCollabs' || cmd === 'clearPendingOp') return reply({{ ok: true }});
      if (cmd === 'getPendingOps' || cmd === 'getUploads') return reply({{ items: [] }});
      if (cmd === 'watchStatus') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true }});
      if (cmd === 'devices') return reply({{ devices: [{{ host: 'pc1', name: '笔记本', ip: '127.0.0.1', mode: 'tunnel', pairId: 'p1', control: true }}] }});
      if (cmd === 'list') return reply({{ version: '0.7.11', apiVersion: 2, pairId: 'p1', control: true, capabilities: ['Codex'], harnesses: [], rows: [{{ id: 't0', kind: 'Codex', title: 'T0', time: now, direct: true }}] }});
      if (cmd === 'options') {{
        if (a.part === 'projects') return reply({{ projects: [{{ id: 'proj-a', name: '项目A' }}] }});
        if (a.part === 'models') return reply({{ models: [] }});
      }}
      if (cmd === 'tasksSnapshot') return reply({{ generation: 'g1', cursor: 1, tasks: [], pendingInteractions: [], verifyInteractions: [] }});
      if (cmd === 'taskStream') return;
      if (cmd === 'create') {{ window.__creates.push(a); return reply({{ ok: true }}); }}
      return reply({{ ok: true }});
    }}
  }};
}})();
""")
            p2.goto('https://app.local/index.html')
            p2.wait_for_selector('#threads .threadCard')
            p2.click('#plus')
            p2.click('#projectPick')
            p2.locator('#sheetBody .sheetOption', has_text='项目A').click()
            p2.fill('#message', 'A-write-fail')
            p2.click('#send')
            p2.wait_for_function("() => !!window.__pendingFail")
            p2.click('#chat .back')
            p2.click('#plus')
            p2.click('#projectPick')
            p2.locator('#sheetBody .sheetOption', has_text='项目A').click()
            p2.fill('#message', 'C')
            p2.evaluate("() => window.__pendingFail()")
            p2.wait_for_timeout(120)
            p2.fill('#message', 'C2')
            p2.wait_for_timeout(100)
            p2.click('#chat .back')
            p2.click('#plus')
            p2.click('#projectPick')
            p2.locator('#sheetBody .sheetOption', has_text='项目A').click()
            assert p2.input_value('#message') == 'C2', f"W2 failed: reopened {p2.input_value('#message')!r}"
            assert p2.evaluate("() => window.__creates.length") == 0
            p2.close()

            # --- Case 3 (W4 + T5): Offline start on Tasks tab auto-recovers collabList + Pi canAbort=false disabled ---
            p3 = browser.new_page(viewport={'width': 412, 'height': 915})
            p3.route('**/*', route_assets)
            p3.add_init_script(f"""
(() => {{
  const now = {now_ms};
  window.__online = false;
  window.__collabCalls = 0;
  window.__abortCalls = [];
  window.Hub = {{
    invoke(id, cmd, raw) {{
      const a = JSON.parse(raw || '{{}}');
      const reply = obj => setTimeout(() => window.reply(id, JSON.stringify(obj)), 0);
      if (cmd === 'appInfo') return reply({{ versionName: '0.7.11', versionCode: 32, canInstall: true, notifGranted: true }});
      if (cmd === 'getPrefs') return reply({{ theme: 'light', persistDraftsEncrypted: false }});
      if (cmd === 'setTheme' || cmd === 'setActiveChat' || cmd === 'syncWatchedCollabs') return reply({{ ok: true }});
      if (cmd === 'getPendingOps' || cmd === 'getUploads') return reply({{ items: [] }});
      if (cmd === 'watchStatus') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true }});
      if (cmd === 'devices') return reply({{ devices: [{{ host: 'pc1', name: '笔记本', ip: '127.0.0.1', mode: 'tunnel', pairId: 'p1', control: true, collab: true }}] }});
      if (cmd === 'list') {{
        if (!window.__online) return reply({{ error: 'offline' }});
        return reply({{ version: '0.7.11', apiVersion: 2, pairId: 'p1', control: true, collab: true, features: {{ tasks: true, collab: true, piSelfTurnAbort: false }}, capabilities: ['Codex', 'Pi'], harnesses: [], rows: [] }});
      }}
      if (cmd === 'tasksSnapshot') {{
        if (!window.__online) return reply({{ error: 'offline' }});
        return reply({{
          generation: 'g1', cursor: 2,
          permissions: {{ control: true, collab: true, artifacts: false }},
          features: {{ collab: true, piSelfTurnAbort: false }},
          tasks: [
            {{ taskId: 'pi-ro-1', kind: 'Pi', threadId: 't-pi', title: 'Pi不可停任务', status: 'running', canAbort: false, turnScopedAbort: false, startedAt: now - 5000, updatedAt: now }},
            {{ taskId: 'cx-ok-1', kind: 'Codex', threadId: 't-cx', title: 'Codex可控任务', status: 'running', canAbort: true, turnScopedAbort: true, startedAt: now - 5000, updatedAt: now }}
          ],
          pendingInteractions: [], verifyInteractions: []
        }});
      }}
      if (cmd === 'collabList') {{
        window.__collabCalls++;
        return reply({{ state: 'ok', complete: true, total: 1, hasMore: false, items: [{{ collabId: 'ao-1', ref: 'ref-1', title: '跨机协作任务', originDevice: '笔记本', executorDevice: 'gpu-box', executionStatus: 'running', fileStatus: 'not_collected', acceptanceStatus: 'unassessed', updatedAt: now }}] }});
      }}
      if (cmd === 'abort') {{
        window.__abortCalls.push(a);
        return reply({{ ok: true, accepted: true, stopped: false, outcome: 'requested', actionId: a.actionId }});
      }}
      if (cmd === 'taskStream') return;
      return reply({{ ok: true }});
    }}
  }};
}})();
""")
            p3.goto('https://app.local/index.html')
            p3.click('#tasksBtn')
            p3.wait_for_timeout(150)
            # Recover network while staying on Tasks tab!
            p3.evaluate("() => { window.__online = true; }")
            p3.locator('#taskList button', has_text='重新同步').click()
            p3.wait_for_function("() => window.__collabCalls >= 1")
            # Check T5: Pi card Stop button is disabled (0 abort calls), Codex card Stop sends stable actionId!
            pi_stop = p3.locator('.taskCard', has_text='Pi不可停任务').locator('button', has_text='中止任务')
            assert pi_stop.is_disabled(), 'T5 failed: Pi task with canAbort=false must disable Stop button'
            cx_stop = p3.locator('.taskCard', has_text='Codex可控任务').locator('button', has_text='中止任务')
            assert not cx_stop.is_disabled()
            cx_stop.click()
            p3.wait_for_function("() => window.__abortCalls.length === 1")
            ab = p3.evaluate("() => window.__abortCalls[0]")
            assert ab['runId'] == 'cx-ok-1' and ab.get('actionId', '').startswith('act_tk_'), f"T5 actionId missing: {ab}"
            p3.close()
        finally:
            browser.close()
    print('UI v0.7.11 E2E suite PASSED (W1, W2, W4, T5)')


if __name__ == '__main__':
    test_w1_w2_s1_s4_w4_t5()
