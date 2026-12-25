import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent / "android" / "assets"


def run():
    now_ms = int(time.time() * 1000)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 412, "height": 915})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))

        page.add_init_script(f"""
        (() => {{
          const NOW = {now_ms};
          window.__abortCalls = [];
          window.__abortOutcome = 'aborted';
          window.Hub = {{
            invoke(id, cmd, raw) {{
              const args = JSON.parse(raw || '{{}}');
              const reply = (obj, ms = 10) => setTimeout(() => window.reply(id, JSON.stringify(obj)), ms);
              if (cmd === 'appInfo') return reply({{ versionName: '0.7.6', versionCode: 27, canInstall: true, hasCachedApk: false, notifGranted: true, watching: false }});
              if (cmd === 'watchState') return reply({{ watching: false, notifGranted: true, batteryUnrestricted: true, stopReason: '' }});
              if (cmd === 'getPrefs') return reply({{ theme: 'light', sessions: {{}}, watchedCollabs: {{}} }});
              if (cmd === 'getUploads') return reply({{ items: [] }});
              if (cmd === 'getPendingOps') return reply({{ items: [] }});
              if (cmd === 'devices') return reply({{
                devices: [
                  {{ host: 'cf:new', name: '新版电脑', ip: 'new.example', mode: 'tunnel', control: true, approve: true, upload: true }},
                  {{ host: 'cf:old', name: '旧版电脑', ip: 'old.example', mode: 'tunnel', control: true, approve: true, upload: true }}
                ]
              }});
              if (cmd === 'list') {{
                const isOld = args.host === 'cf:old';
                return reply({{
                  version: isOld ? '0.7.4' : '0.7.6',
                  apiVersion: 2,
                  pairId: isOld ? 'pair-old' : 'pair-new',
                  control: true, approve: true, upload: true, streaming: true,
                  features: isOld ? {{ tasks: true }} : {{ tasks: true, turnAbort: true, piTurnAbort: true }},
                  capabilities: ['Codex', 'Pi'],
                  harnesses: [
                    {{ id: 'Codex', name: 'Codex', protocol: 'codex', color: '#2563EB', bg: '#EFF6FF', supportsModels: true, supportsEffort: true }},
                    {{ id: 'Pi', name: 'Pi', protocol: 'pi', color: '#059669', bg: '#ECFDF5', supportsModels: true, supportsEffort: true }}
                  ],
                  rows: isOld ? [
                    {{ id: 'old-ext-codex', kind: 'Codex', title: '旧服务端外部Codex', time: NOW, busy: true, direct: true, workspace: 'W' }}
                  ] : [
                    {{ id: 'ext-uncontrollable', kind: 'Codex', title: '桌面端私管道Codex', time: NOW, busy: true, direct: true, workspace: 'W' }},
                    {{ id: 'ext-controllable', kind: 'Codex', title: '共享实例可控Codex', time: NOW - 10, busy: true, direct: true, workspace: 'W' }},
                    {{ id: 'ext-pi', kind: 'Pi', title: '运行中Pi任务', time: NOW - 20, busy: true, direct: true, workspace: 'W' }}
                  ]
                }});
              }}
              if (cmd === 'history') {{
                if (args.id === 'ext-uncontrollable') {{
                  return reply({{
                    kind: 'Codex', title: '桌面端私管道Codex', control: true, busy: true, direct: true, revision: 'r1',
                    runSource: 'external_desktop', canAbort: false, abortReason: 'desktop_private_stdio', abortRef: '',
                    messages: [{{ role: 'user', text: '桌面启动的任务' }}]
                  }});
                }}
                if (args.id === 'ext-controllable') {{
                  return reply({{
                    kind: 'Codex', title: '共享实例可控Codex', control: true, busy: true, direct: true, revision: 'r2',
                    runSource: 'external_codex_runtime', canAbort: true, abortReason: '', abortRef: 'abr_test_turn1',
                    messages: [{{ role: 'user', text: '可控任务' }}, {{ role: 'assistant', text: '', tools: [{{ name: 'bash', detail: 'sleep 30', ok: true, running: true, startedAt: NOW - 4000, durationMs: 0 }}] }}]
                  }});
                }}
                if (args.id === 'ext-pi') {{
                  return reply({{
                    kind: 'Pi', title: '运行中Pi任务', control: true, busy: true, direct: true, revision: 'r3',
                    runSource: 'external_pi_runtime', canAbort: true, abortReason: '', abortRef: 'abr_pi_1',
                    messages: [{{ role: 'user', text: 'Pi 跑测试' }}]
                  }});
                }}
                // Old <0.7.6 server omits canAbort/runSource completely
                return reply({{
                  kind: 'Codex', title: '旧服务端外部Codex', control: true, busy: true, direct: true, revision: 'r-old',
                  messages: [{{ role: 'user', text: '旧服务端任务' }}]
                }});
              }}
              if (cmd === 'abort') {{
                window.__abortCalls.push(args);
                const out = window.__abortOutcome;
                return reply({{ ok: out === 'aborted' || out === 'already_completed', outcome: out, confirmed: out !== 'unconfirmed', stopped: out === 'aborted', stale: out === 'turn_changed' }}, 30);
              }}
              if (cmd === 'abortStatus') {{
                return reply({{ found: true, outcome: 'aborted', confirmed: true, stopped: true }}, 20);
              }}
              if (cmd === 'tasksSnapshot') return reply({{ tasks: [], interactions: [], externalBusy: [], cursor: 1, generation: 'g1' }});
              if (cmd === 'options') return reply({{ models: [], projects: [] }});
              return reply({{ ok: true }});
            }}
          }};
        }})();
        """)

        page.goto(f"file:///{ROOT.as_posix()}/index.html")
        page.wait_for_selector(".threadCard")

        # 1. 76-04: Uncontrollable external Codex Desktop task -> stop button disabled, clear message, #message STILL editable, ZERO /abort sent!
        page.locator(".threadCard", has_text="桌面端私管道Codex").click()
        page.wait_for_selector("#send.disabledStop")
        assert page.locator("#send").is_disabled(), "76-04 failed: uncontrollable external Codex must disable stop button"
        assert "此任务由电脑端运行，请在电脑端中止" in page.locator("#state").inner_text()
        assert not page.locator("#message").is_disabled(), "76-05 failed: #message must stay editable while desktop task runs"
        page.fill("#message", "等待期间先写下一条草稿")
        assert page.input_value("#message") == "等待期间先写下一条草稿"
        assert page.evaluate("() => window.__abortCalls.length") == 0
        print("  [PASS] 76-04a: uncontrollable Codex desktop task disables stop, explains reason & keeps #message editable")

        # 2. 76-04 (mixed-version): New phone on OLD <0.7.6 server -> external Codex ALSO disables stop button conservatively!
        page.click("#chat .back")
        page.locator(".threadCard", has_text="旧服务端外部Codex").click()
        page.wait_for_selector("#send.disabledStop")
        assert page.locator("#send").is_disabled(), "76-04 mixed-version failed: old server external Codex must disable stop"
        assert "此任务由电脑端运行，请在电脑端中止" in page.locator("#state").inner_text()
        print("  [PASS] 76-04b: mixed-version old server conservatively disables blind external Codex stop")

        # 3. 76-01 / 76-02 / 76-05: Controllable shared-instance Codex sends exact abortRef + actionId, handles aborted / already_completed / turn_changed!
        page.click("#chat .back")
        page.locator(".threadCard", has_text="共享实例可控Codex").click()
        page.wait_for_selector(".toolCard.running")
        assert not page.locator("#send").is_disabled()
        page.click("#send")
        page.wait_for_function("() => window.__abortCalls.length === 1", timeout=3000)
        call0 = page.evaluate("() => window.__abortCalls[0]")
        assert call0.get("abortRef") == "abr_test_turn1" and call0.get("actionId"), f"Expected abortRef & actionId, got {call0}"
        page.wait_for_function("() => document.getElementById('state').textContent.includes('已中止')", timeout=3000)

        # Test natural completion outcome -> shows "任务已完成" (NOT "已中止")!
        page.evaluate("() => { window.__abortOutcome = 'already_completed'; }")
        page.click("#send")
        page.wait_for_function("() => document.getElementById('state').textContent.includes('任务已完成')", timeout=3000)

        # Test stale turn_changed -> shows "任务轮次已变化，未影响新一轮"!
        page.evaluate("() => { window.__abortOutcome = 'turn_changed'; }")
        page.click("#send")
        page.wait_for_function("() => document.getElementById('state').textContent.includes('任务轮次已变化')", timeout=3000)
        print("  [PASS] 76-01/76-02/76-05: controllable Codex sends abortRef+actionId and separates aborted/already_completed/turn_changed")

        # 4. 76-05: External Pi retains full abort capability + waiting-for-model indicator from v0.7.4!
        page.click("#chat .back")
        page.locator(".threadCard", has_text="运行中Pi任务").click()
        page.wait_for_selector(".liveWaitWrap")
        assert not page.locator("#send").is_disabled(), "76-05 failed: external Pi abort regressed"
        page.evaluate("() => { window.__abortOutcome = 'aborted'; }")
        page.click("#send")
        page.wait_for_function("() => window.__abortCalls.length === 4 && window.__abortCalls[3].abortRef === 'abr_pi_1'", timeout=3000)
        print("  [PASS] 76-05: Pi abort & v0.7.4 waiting-for-model indicator preserved intact")

        assert not errors, f"Page errors: {errors}"
        browser.close()
        print("UI v0.7.6 full E2E suite PASSED (76-01 through 76-05)")


if __name__ == "__main__":
    run()
