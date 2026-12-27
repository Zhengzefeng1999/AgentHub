"""Playwright E2E UI suite for AgentHub v0.7.12 (Real-device input box reliability fixes)."""
import pathlib
import sys
import time
from mimetypes import guess_type
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8')
ROOT = pathlib.Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'android' / 'assets'
MAIN_JAVA = ROOT / 'android' / 'src' / 'Main.java'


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


def test_v0712_input_reliability():
    # Static native contract check: Main.java restores WebView focus & insets on create/resume/windowFocus
    main_src = MAIN_JAVA.read_text(encoding='utf-8')
    assert 'web.requestFocus();' in main_src, 'Main.java missing web.requestFocus()'
    assert 'onWindowFocusChanged(boolean hasFocus)' in main_src, 'Main.java missing onWindowFocusChanged focus recovery'
    assert 'rootView.requestApplyInsets();' in main_src, 'Main.java missing rootView.requestApplyInsets() in onResume'

    now_ms = int(time.time() * 1000)
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        try:
            # --- Case 1: Cold-start deep link (d.control undefined) + transient /list timeout + read-only visual state ---
            p1 = browser.new_page(viewport={'width': 412, 'height': 915})
            p1.route('**/*', route_assets)
            p1.add_init_script(f"""
(() => {{
  const now = {now_ms};
  window.__listMode = 'hang';
  window.__historyMode = 'hang';
  window.__releaseList = null;
  window.__releaseHistory = null;
  window.Hub = {{
    invoke(id, cmd, raw) {{
      const a = JSON.parse(raw || '{{}}');
      const reply = obj => setTimeout(() => window.reply(id, JSON.stringify(obj)), 0);
      if (cmd === 'appInfo') return reply({{ versionName: '0.7.12', versionCode: 33, canInstall: true, notifGranted: true }});
      if (cmd === 'getPrefs') return reply({{ theme: 'light', persistDraftsEncrypted: false }});
      if (cmd === 'setPrefs') return reply({{ ok: true, writeGen: 1 }});
      if (cmd === 'setTheme' || cmd === 'setActiveChat' || cmd === 'syncWatchedCollabs' || cmd === 'clearPendingOp') return reply({{ ok: true }});
      if (cmd === 'getPendingOps' || cmd === 'getUploads') return reply({{ items: [] }});
      if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true }});
      // Real native Main.java devices() omits `control`!
      if (cmd === 'devices') return reply({{ devices: [
        {{ host: 'pc1', name: '笔记本', ip: '127.0.0.1', mode: 'tunnel' }},
        {{ host: 'pc-ro', name: '只读机', ip: '127.0.0.2', mode: 'tunnel' }}
      ] }});
      if (cmd === 'list') {{
        if (a.host === 'pc-ro') {{
          return reply({{
            version: '0.7.12', apiVersion: 2, pairId: 'pro', control: false, upload: false, collab: false,
            features: {{ tasks: true }}, capabilities: ['Codex'], harnesses: [],
            rows: [{{ id: 'thr-ro', kind: 'Codex', title: '只读会话', time: now, direct: true }}]
          }});
        }}
        if (window.__listMode === 'hang') {{
          window.__releaseList = () => reply({{
            version: '0.7.12', apiVersion: 2, pairId: 'p1', control: true, upload: true, collab: true,
            features: {{ tasks: true }}, capabilities: ['Codex', 'Pi'], harnesses: [],
            rows: [{{ id: 'thr-1', kind: 'Codex', title: '可写会话', time: now, direct: true }}]
          }});
          return;
        }}
        if (window.__listMode === 'timeout') return reply({{ error: 'timeout' }});
        return reply({{
          version: '0.7.12', apiVersion: 2, pairId: 'p1', control: true, upload: true, collab: true,
          features: {{ tasks: true }}, capabilities: ['Codex', 'Pi'], harnesses: [],
          rows: [{{ id: 'thr-1', kind: 'Codex', title: '可写会话', time: now, direct: true }}]
        }});
      }}
      if (cmd === 'history') {{
        if (a.host === 'pc-ro') {{
          return reply({{ kind: 'Codex', title: '只读会话', control: false, direct: true, revision: 'r-ro', messages: [] }});
        }}
        if (window.__historyMode === 'hang') {{
          window.__releaseHistory = () => reply({{ kind: 'Codex', title: '可写会话', control: true, direct: true, revision: 'r1', messages: [] }});
          return;
        }}
        return reply({{ kind: 'Codex', title: '可写会话', control: true, direct: true, revision: 'r1', messages: [] }});
      }}
      if (cmd === 'tasksSnapshot') return reply({{ generation: 'g1', cursor: 1, tasks: [], interactions: [] }});
      if (cmd === 'taskStream' || cmd === 'stream') return;
      return reply({{ ok: true }});
    }}
  }};
}})();
""")
            p1.goto('https://app.local/index.html')
            p1.wait_for_function("() => typeof window.openDeepLink === 'function' && devices.length === 2")
            # Deep link into pc1 chat BEFORE /list or /history ever resolves (d.control is undefined!)
            p1.evaluate("() => window.openDeepLink(JSON.stringify({ host: 'pc1', threadId: 'thr-1', kind: 'Codex' }))")
            p1.wait_for_selector('#chat:not([hidden])')
            assert not p1.locator('#message').is_disabled(), 'Cold-start deep link disabled #message before /list & /history returned!'
            assert p1.locator('#send').is_disabled(), '#send must remain disabled before permissions & revision arrive'
            p1.fill('#message', '冷启动立刻就能打字')
            assert p1.input_value('#message') == '冷启动立刻就能打字'

            # Verify #send SVG DOM node is NOT recreated across keystrokes!
            p1.evaluate("() => { window.__sendSvgBefore = document.querySelector('#send svg'); }")
            p1.locator('#message').type('abc', delay=10)
            same_svg = p1.evaluate("() => window.__sendSvgBefore && document.querySelector('#send svg') === window.__sendSvgBefore")
            assert same_svg, '#send SVG DOM node was recreated on keystroke (causes Android WebView IME thrashing)!'

            # Resolve /list + /history, then trigger transient /list timeout -> d.control MUST stay true & #message enabled!
            p1.evaluate("() => { window.__listMode = 'ok'; window.__releaseList && window.__releaseList(); window.__releaseHistory && window.__releaseHistory(); }")
            p1.wait_for_function("() => !document.getElementById('send').disabled")
            p1.evaluate("() => { window.__listMode = 'timeout'; refresh(); }")
            p1.wait_for_function("() => devices[0].error === 'timeout'")
            assert p1.evaluate("() => devices[0].control === true"), 'Transient /list timeout wiped d.control to false!'
            assert not p1.locator('#message').is_disabled(), 'Transient /list timeout disabled #message!'

            # Open confirmed read-only device -> #message MUST be disabled with .readonlyBox & clear placeholder!
            p1.click('#chat .back')
            p1.locator('#threads .threadCard', has_text='只读会话').click()
            p1.wait_for_function("() => document.getElementById('message').disabled === true")
            assert p1.evaluate("() => document.querySelector('.composerBox').classList.contains('readonlyBox')")
            assert '只读' in p1.evaluate("() => document.getElementById('message').placeholder")
            p1.close()
            print('  [PASS] v0.7.12 Case 1: cold-start/timeout never disables #message, zero #send SVG thrash, read-only styled clearly')

            # --- Case 2: Chinese IME composition during slow openNewForm auto-project-selection + stuck imeComposing auto-heal ---
            p2 = browser.new_page(viewport={'width': 412, 'height': 915})
            p2.route('**/*', route_assets)
            p2.add_init_script(f"""
(() => {{
  const now = {now_ms};
  window.__releaseProjects = null;
  window.Hub = {{
    invoke(id, cmd, raw) {{
      const a = JSON.parse(raw || '{{}}');
      const reply = obj => setTimeout(() => window.reply(id, JSON.stringify(obj)), 0);
      if (cmd === 'appInfo') return reply({{ versionName: '0.7.12', versionCode: 33, canInstall: true, notifGranted: true }});
      if (cmd === 'getPrefs') return reply({{ theme: 'light', persistDraftsEncrypted: false }});
      if (cmd === 'setPrefs') return reply({{ ok: true, writeGen: 1 }});
      if (cmd === 'setTheme' || cmd === 'setActiveChat' || cmd === 'syncWatchedCollabs' || cmd === 'clearPendingOp') return reply({{ ok: true }});
      if (cmd === 'getPendingOps' || cmd === 'getUploads') return reply({{ items: [] }});
      if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true }});
      if (cmd === 'devices') return reply({{ devices: [{{ host: 'pc1', name: '笔记本', ip: '127.0.0.1', mode: 'tunnel' }}] }});
      if (cmd === 'list') return reply({{
        version: '0.7.12', apiVersion: 2, pairId: 'p1', control: true, upload: true, collab: true,
        features: {{ tasks: true }}, capabilities: ['Codex'], harnesses: [],
        rows: [{{ id: 'thr-0', kind: 'Codex', title: 'Init', time: now, direct: true }}]
      }});
      if (cmd === 'options') {{
        if (a.part === 'projects') {{
          // Hold projects so user starts Chinese IME typing while projects load!
          window.__releaseProjects = () => reply({{ projects: [{{ id: 'proj-only', name: '唯一工作区' }}] }});
          return;
        }}
        if (a.part === 'models') return reply({{ models: [{{ id: 'm1', name: 'Model One', levels: [], default: true }}] }});
      }}
      if (cmd === 'tasksSnapshot') return reply({{ generation: 'g1', cursor: 1, tasks: [], interactions: [] }});
      if (cmd === 'taskStream' || cmd === 'stream') return;
      return reply({{ ok: true }});
    }}
  }};
}})();
""")
            p2.goto('https://app.local/index.html')
            p2.wait_for_selector('#threads .threadCard')
            p2.click('#plus')
            p2.wait_for_function("() => !!window.__releaseProjects")

            # Simulate user actively composing Chinese in #message BEFORE projects arrive!
            p2.evaluate("""() => {
              const ta = document.getElementById('message');
              ta.focus();
              ta.dispatchEvent(new CompositionEvent('compositionstart', { data: '' }));
              ta.value = '你好世界';
              ta.dispatchEvent(new InputEvent('input', { isComposing: true, data: '你好世界' }));
            }""")
            # Now auto-project selection resolves while imeComposing === true!
            p2.evaluate("() => window.__releaseProjects()")
            p2.wait_for_function("() => document.getElementById('projectName').textContent === '唯一工作区'")
            assert p2.input_value('#message') == '你好世界', f"IME text wiped during auto-project selection! got={p2.input_value('#message')!r}"

            # Now simulate Android IME dropping compositionend (imeComposing stuck true!) -> next non-composing input MUST auto-heal!
            p2.evaluate("""() => {
              const ta = document.getElementById('message');
              ta.value = '你好世界续写';
              ta.dispatchEvent(new InputEvent('input', { isComposing: false, data: '续写' }));
            }""")
            assert p2.evaluate("() => imeComposing === false"), 'Stuck imeComposing failed to auto-heal on InputEvent(isComposing=false)!'
            assert p2.evaluate("() => currentDraft(selected)?.text === '你好世界续写'"), 'Healed input did not save to DraftManager!'

            # Leave and re-open -> healed draft MUST persist intact!
            p2.click('#chat .back')
            p2.click('#plus')
            p2.wait_for_function("() => !!window.__releaseProjects")
            p2.evaluate("() => window.__releaseProjects()")
            p2.wait_for_function("() => document.getElementById('message').value === '你好世界续写'")

            # Blind-review P1 regression guard: Cross-chat deep link while imeComposing===true MUST NOT leak text into Chat B!
            p2.evaluate("""() => {
              const ta = document.getElementById('message');
              ta.focus();
              ta.dispatchEvent(new CompositionEvent('compositionstart', { data: '' }));
              ta.value = '只属于表单A的拼音草稿';
              window.openDeepLink(JSON.stringify({ host: 'pc1', threadId: 'thr-0', kind: 'Codex' }));
            }""")
            p2.wait_for_function("() => selected && !selected.new && selected.r.id === 'thr-0'")
            assert p2.input_value('#message') == '', f"Cross-chat leak during imeComposing! got={p2.input_value('#message')!r}"
            assert p2.evaluate("() => imeComposing === false"), 'prepareChat failed to reset imeComposing on view switch!'
            p2.close()
            print('  [PASS] v0.7.12 Case 2: Chinese IME text preserved across auto-project load, stuck imeComposing auto-heals, zero cross-chat leak')

        finally:
            browser.close()
    print('UI v0.7.12 E2E suite PASSED (cold-start/timeout input, zero SVG thrash, read-only cue, IME & auto-heal, Main.java focus)')


if __name__ == '__main__':
    test_v0712_input_reliability()
